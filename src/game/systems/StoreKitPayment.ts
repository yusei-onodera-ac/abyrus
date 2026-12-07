import { STORE_PRODUCTS, gameProductIdOf, isRestorable, isStoreProduct, storeProductId } from '../data/storeProducts';
import type { PaidReceipt, PaymentGateway, PaymentRequest, PaymentResult, RestoreResult } from './PaymentSystem';

/**
 * The App Store gateway (StoreKit 2 through the Capacitor plugin @capgo/native-purchases): the part with the rules, with the plugin and
 * the server behind small interfaces so a test can stand in for them (tools/tests/payments.ts). The wiring to the real plugin, the
 * Firebase callable and the game's save is systems/NativeStore.ts. Design and the data flow: docs/PAYMENTS.md.
 *
 * The rules:
 *  - buy: the store takes the money -> the signed transaction (JWS) goes to the server (`verifyPurchase`) -> 'paid' -> the SCREEN hands the
 *    goods over and saves -> only then `receipt.finish()` tells the store it is done. Until finished, the store keeps offering the payment.
 *  - recovery: the payments the store still has unfinished (the app died after paying, or before the goods were saved; an Ask to Buy that was
 *    approved later) are picked up at launch and when the store announces them, checked by the server and handed over - the same way.
 *  - nothing is handed over twice: a transaction already in the save is only finished (PurchaseDelivery remembers the ids).
 *  - starting never waits for the store or the network: `start()` is called without `await`, and each step fails on its own.
 *  - restore (the 購入の復元 button, `restore()`): only the premium pass (a non-renewing subscription) can come back - consumables are used up
 *    and the store does not restore them. The store's current entitlement for the pass goes through the same server check and the same
 *    "remember the transaction id" as a purchase, but gives back only the period it paid for (from its own purchase date: no extra days, no
 *    join pack - that came with the purchase). A transaction the save already has is not applied again.
 *
 * ※ Not checked against a real device, the App Store or Apple's servers: the plugin's behaviour is read from its source (docs/PAYMENTS.md).
 */

// ---------------------------------------------------------------------------------------------------- the plugin (the parts used)

export interface StoreTransaction {
  /** StoreKit's transaction id (digits, as text). */
  transactionId: string;
  /** The store's product id (storeProductId of the game's). */
  productIdentifier: string;
  /** The signed transaction (StoreKit 2 JWS): what the server checks. */
  jwsRepresentation?: string;
  /** When it was bought (ISO 8601). Only read to pick the newest pass among the store's entitlements; the date that counts comes signed from the server. */
  purchaseDate?: string;
  /** Present on a transaction the store took back (a refund). */
  revocationDate?: string;
}

export interface StoreProductInfo {
  identifier: string;
  /** The price as the store writes it in the player's currency: "$4.99", "¥480". */
  priceString: string;
}

export interface StorePlugin {
  configure?(options: { autoFinishTransactions?: boolean }): Promise<void>;
  getProducts(options: { productIdentifiers: string[] }): Promise<{ products: StoreProductInfo[] }>;
  purchaseProduct(options: { productIdentifier: string; autoAcknowledgePurchases?: boolean }): Promise<StoreTransaction>;
  getUnfinishedTransactions(): Promise<{ transactions: StoreTransaction[] }>;
  finishTransaction(options: { transactionId: string }): Promise<void>;
  /** iOS: `AppStore.sync()` - asks the App Store for the player's purchases (may ask for the Apple ID). Resolves with nothing: the transactions are read with getPurchases. */
  restorePurchases(): Promise<void>;
  /** iOS: `onlyCurrentEntitlements: true` reads StoreKit's `Transaction.currentEntitlements` (the signed-in Apple ID's, newest transaction per product; no consumables), each with its signed transaction. */
  getPurchases(options?: { onlyCurrentEntitlements?: boolean }): Promise<{ purchases: StoreTransaction[] }>;
  addListener(event: 'transactionUpdated', listener: (transaction: StoreTransaction) => void): Promise<{ remove(): Promise<void> }>;
}

// ---------------------------------------------------------------------------------------------------- the server and the game's save

export type VerifyOutcome =
  /** The server says the transaction is real, this player's, and not used by anyone else. `purchaseDate` (ms) is the signed purchase time, when the server sends it. */
  | { status: 'ok'; purchaseDate?: number }
  /** The store took it back (a refund): nothing to hand over; the transaction is finished and forgotten. */
  | { status: 'revoked' }
  /** The server refused it (wrong app, a product it does not sell ...). Left unfinished: the money was taken, so it is not thrown away. */
  | { status: 'rejected'; reason: string }
  /** The server could not be asked, or had a hiccup: try again later. */
  | { status: 'retry' };

export interface PurchaseVerifier {
  /** Never rejects. */
  verify(productId: string, signedTransaction: string): Promise<VerifyOutcome>;
}

/** The server's reply (functions/src/purchases.ts) as a VerifyOutcome. Anything that is not a clear answer is 'retry'. */
export function outcomeOfResponse(data: unknown): VerifyOutcome {
  if (typeof data !== 'object' || data === null) return { status: 'retry' };
  const body = data as { ok?: unknown; reason?: unknown; value?: { purchaseDate?: unknown } | null };
  if (body.ok === true) {
    const date = body.value?.purchaseDate;
    return typeof date === 'number' && Number.isFinite(date) ? { status: 'ok', purchaseDate: date } : { status: 'ok' };
  }
  const reason = typeof body.reason === 'string' ? body.reason : '';
  if (reason === 'revoked') return { status: 'revoked' };
  if (reason === '' || reason === 'retry' || reason === 'error' || reason === 'not_signed_in') return { status: 'retry' };
  return { status: 'rejected', reason };
}

export interface StoreDelivery {
  isDelivered(transactionId: string): boolean;
  /** Hands the goods over and saves (and shows what came). 'not_ready' = there is no save to put them in yet (the game is still starting). */
  deliver(productId: string, transactionId: string): 'delivered' | 'duplicate' | 'unknown' | 'not_ready';
  /** Gives the premium pass's period back for a restored transaction (from `purchasedAt`, ms), remembers the id, saves. 'not_ready' = no save yet. */
  restorePass(transactionId: string, purchasedAt: number): PassRestoration | { kind: 'duplicate' } | { kind: 'unknown' } | { kind: 'not_ready' };
}

/** What handing a restored pass to the save came to (PurchaseDelivery.restore). */
export type PassRestoration =
  /** The pass now lasts until `expiresAt` (ms). */
  | { kind: 'restored'; expiresAt: number }
  /** The pass lasts at least as long already: nothing changed (the id is remembered now). */
  | { kind: 'current' }
  /** The 30 days it paid for are over: nothing to give back. */
  | { kind: 'expired' };

// ---------------------------------------------------------------------------------------------------- the gateway

export interface StoreGatewayDeps {
  plugin: StorePlugin;
  verifier: PurchaseVerifier;
  delivery: StoreDelivery;
  /** How long to wait before telling the store a payment is finished (ms). The save is written to the web view's storage at once, but the
   *  system flushes that to disk a moment later: finishing in the same breath could lose the goods if the app is killed right then. */
  finishDelayMs?: number;
  /** When to try again after the server could not be reached (ms; each retry waits for the next number, then it stops until the next launch). */
  retryDelaysMs?: number[];
  /** For tests. */
  wait?: (ms: number) => Promise<void>;
  schedule?: (callback: () => void, ms: number) => void;
}

const DEFAULT_FINISH_DELAY_MS = 3000;
const DEFAULT_RETRY_DELAYS_MS = [15_000, 60_000, 300_000];

const messageOf = (err: unknown): string => (err instanceof Error ? err.message : typeof err === 'object' && err !== null && 'message' in err ? String((err as { message: unknown }).message) : String(err));

export class StoreKitGateway implements PaymentGateway {
  readonly isTest = false;
  private readonly plugin: StorePlugin;
  private readonly verifier: PurchaseVerifier;
  private readonly delivery: StoreDelivery;
  private readonly finishDelayMs: number;
  private readonly retryDelays: number[];
  private readonly wait: (ms: number) => Promise<void>;
  private readonly schedule: (callback: () => void, ms: number) => void;

  /** Game product id -> the store's price text. */
  private prices = new Map<string, string>();
  /** Game product ids the store answered for. Only trusted once the store has answered at all. */
  private known = new Set<string>();
  private loaded = false;
  /** Transactions being handled right now (the listener and a recovery can meet the same one). */
  private busy = new Set<string>();
  private retryAttempt = 0;
  private retryScheduled = false;
  /** The restore in progress (a second tap on the button joins it instead of starting another). */
  private restoring: Promise<RestoreResult> | undefined;

  constructor(deps: StoreGatewayDeps) {
    this.plugin = deps.plugin;
    this.verifier = deps.verifier;
    this.delivery = deps.delivery;
    this.finishDelayMs = deps.finishDelayMs ?? DEFAULT_FINISH_DELAY_MS;
    this.retryDelays = deps.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
    this.wait = deps.wait ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.schedule = deps.schedule ?? ((callback, ms) => void setTimeout(callback, ms));
  }

  // --- prices ----------------------------------------------------------------

  priceOf(productId: string): string | undefined {
    return this.prices.get(productId);
  }

  canSell(productId: string): boolean {
    return isStoreProduct(productId) && (!this.loaded || this.known.has(productId));
  }

  /** Asks the store for the prices. Resolves true when a price is new. Never rejects. */
  async loadPrices(): Promise<boolean> {
    try {
      const { products } = await this.plugin.getProducts({ productIdentifiers: STORE_PRODUCTS.map((p) => storeProductId(p.gameId)) });
      const known = new Set<string>();
      let changed = false;
      for (const product of products ?? []) {
        const gameId = gameProductIdOf(product.identifier);
        if (!gameId || typeof product.priceString !== 'string' || product.priceString === '') continue;
        known.add(gameId);
        if (this.prices.get(gameId) !== product.priceString) {
          this.prices.set(gameId, product.priceString);
          changed = true;
        }
      }
      // (an empty answer is more likely a hiccup than "the store sells nothing": then every product stays buyable and the purchase itself says no)
      this.known = known;
      this.loaded = known.size > 0;
      return changed;
    } catch {
      return false;
    }
  }

  async refreshPrices(): Promise<boolean> {
    return this.loaded ? false : this.loadPrices();
  }

  // --- buying -----------------------------------------------------------------

  async purchase(request: PaymentRequest): Promise<PaymentResult> {
    const gameId = request.productId;
    if (!this.canSell(gameId)) return { status: 'unavailable' };
    let transaction: StoreTransaction;
    try {
      // autoAcknowledgePurchases false: the plugin must not finish it for us (finishing is ours, after the goods are saved)
      transaction = await this.plugin.purchaseProduct({ productIdentifier: storeProductId(gameId), autoAcknowledgePurchases: false });
    } catch (err) {
      return this.failureOf(err);
    }
    const id = transaction?.transactionId;
    const jws = transaction?.jwsRepresentation;
    if (!id || !jws) return { status: 'failed', message: 'no signed transaction' };

    this.busy.add(id);
    let outcome: VerifyOutcome;
    try {
      outcome = await this.verifier.verify(gameId, jws);
    } catch {
      outcome = { status: 'retry' };
    } finally {
      this.busy.delete(id);
    }
    if (outcome.status === 'ok') return { status: 'paid', receipt: this.receiptFor(id) };
    if (outcome.status === 'retry') {
      // The money was taken; the payment stays unfinished and is handed over when the server answers (see recover()).
      this.retryLater();
      return { status: 'later' };
    }
    if (outcome.status === 'revoked') {
      await this.finish(id);
      return { status: 'failed', message: 'revoked' };
    }
    return { status: 'failed', message: outcome.reason };
  }

  /** What the plugin said when the purchase did not go through (it rejects with a message: "User cancelled", "Transaction pending" ...). */
  private failureOf(err: unknown): PaymentResult {
    const message = messageOf(err);
    if (/cancel/i.test(message)) return { status: 'cancelled' };
    if (/pending/i.test(message)) return { status: 'pending' };
    if (/cannot find product|product not found/i.test(message)) return { status: 'unavailable' };
    return { status: 'failed', message };
  }

  private receiptFor(transactionId: string): PaidReceipt {
    return { transactionId, finish: () => this.finish(transactionId) };
  }

  /** Tells the store the payment is done (after the goods are saved, and a moment later - see finishDelayMs). Never rejects. */
  private async finish(transactionId: string): Promise<void> {
    try {
      if (this.finishDelayMs > 0) await this.wait(this.finishDelayMs);
      await this.plugin.finishTransaction({ transactionId });
    } catch {
      // not finished: the store offers it again at the next launch, where the save already knows it (nothing is given twice) and it is finished
    }
  }

  // --- payments the store still has -------------------------------------------------

  /** One payment from the store (found unfinished, or announced): check it with the server, hand it over, finish it. Never rejects. */
  async handle(transaction: StoreTransaction): Promise<void> {
    const id = transaction?.transactionId;
    if (!id || this.busy.has(id)) return;
    const gameId = gameProductIdOf(transaction.productIdentifier);
    if (!gameId) return; // not one of ours
    this.busy.add(id);
    try {
      if (this.delivery.isDelivered(id)) {
        // handed over and saved before the app died: only the finish is left (the server is not needed)
        await this.finish(id);
        return;
      }
      const jws = transaction.jwsRepresentation;
      if (!jws) return;
      const outcome = await this.verifier.verify(gameId, jws);
      if (outcome.status === 'revoked') {
        await this.finish(id);
      } else if (outcome.status === 'retry') {
        this.retryLater();
      } else if (outcome.status === 'ok') {
        const result = this.delivery.deliver(gameId, id);
        if (result === 'delivered' || result === 'duplicate') {
          this.retryAttempt = 0;
          await this.finish(id);
        } else if (result === 'not_ready') {
          this.retryLater();
        }
        // 'unknown': a product this game cannot hand over: left unfinished (nothing is thrown away)
      }
    } catch {
      // left as it is: the store offers it again
    } finally {
      this.busy.delete(id);
    }
  }

  /** Picks up every payment the store still has unfinished. Never rejects. */
  async recover(): Promise<void> {
    let transactions: StoreTransaction[];
    try {
      transactions = (await this.plugin.getUnfinishedTransactions()).transactions ?? [];
    } catch {
      return;
    }
    for (const transaction of transactions) await this.handle(transaction);
  }

  /** After the server could not be reached: look again in a while, a few times (then at the next launch). */
  private retryLater(): void {
    if (this.retryScheduled || this.retryAttempt >= this.retryDelays.length) return;
    const delay = this.retryDelays[this.retryAttempt++];
    this.retryScheduled = true;
    this.schedule(() => {
      this.retryScheduled = false;
      void this.recover();
    }, delay);
  }

  // --- restoring ---------------------------------------------------------------

  /**
   * 購入の復元. 1) the store syncs with the App Store (AppStore.sync: may ask for the Apple ID). 2) anything still unfinished is handled the
   * usual way (a payment the sync brought in is handed over in full, like a purchase). 3) the store's current entitlement for the pass
   * is checked by the server and, if the save does not have it, its period is given back. Never rejects. A second call while one runs
   * waits for that one.
   */
  restore(): Promise<RestoreResult> {
    this.restoring ??= this.runRestore().finally(() => {
      this.restoring = undefined;
    });
    return this.restoring;
  }

  private async runRestore(): Promise<RestoreResult> {
    try {
      await this.plugin.restorePurchases();
    } catch (err) {
      return /cancel/i.test(messageOf(err)) ? { status: 'cancelled' } : { status: 'failed', message: messageOf(err) };
    }
    await this.recover();
    let purchases: StoreTransaction[];
    try {
      purchases = (await this.plugin.getPurchases({ onlyCurrentEntitlements: true })).purchases ?? [];
    } catch (err) {
      return { status: 'failed', message: messageOf(err) };
    }
    // (only what can come back, and not what the store took back; consumables never appear here, but are ignored if they did)
    const passes = purchases.filter((p) => !!p?.transactionId && !p.revocationDate && isRestorable(gameProductIdOf(p.productIdentifier) ?? ''));
    if (passes.length === 0) return { status: 'nothing' };
    // (the store lists the newest transaction per product, so this is one; if it ever were more, the newest one is the one to give back)
    const time = (p: StoreTransaction): number => (p.purchaseDate ? Date.parse(p.purchaseDate) : NaN) || 0;
    const newest = passes.reduce((best, p) => (time(p) > time(best) ? p : best));
    return this.restorePass(newest);
  }

  private async restorePass(transaction: StoreTransaction): Promise<RestoreResult> {
    const id = transaction.transactionId;
    const gameId = gameProductIdOf(transaction.productIdentifier);
    if (!gameId) return { status: 'nothing' };
    if (this.busy.has(id)) return { status: 'later' }; // (the listener or a recovery has this one in hand right now)
    this.busy.add(id);
    try {
      if (this.delivery.isDelivered(id)) return { status: 'current' }; // (bought here, or restored before: the server is not needed)
      const jws = transaction.jwsRepresentation;
      if (!jws) return { status: 'failed', message: 'no signed transaction' };
      const outcome = await this.verifier.verify(gameId, jws);
      if (outcome.status === 'retry') return { status: 'later' };
      if (outcome.status === 'revoked') return { status: 'nothing' }; // (refunded: nothing to give back)
      if (outcome.status === 'rejected') return outcome.reason === 'used_by_other' ? { status: 'claimed' } : { status: 'failed', message: outcome.reason };
      // (the period is counted from the purchase time the server signed; without it nothing can be worked out)
      if (typeof outcome.purchaseDate !== 'number') return { status: 'failed', message: 'no purchase date' };
      const given = this.delivery.restorePass(id, outcome.purchaseDate);
      if (given.kind === 'not_ready') return { status: 'later' };
      if (given.kind === 'unknown') return { status: 'failed', message: 'not restorable' };
      if (given.kind === 'restored') return { status: 'restored', expiresAt: given.expiresAt };
      return { status: given.kind === 'expired' ? 'expired' : 'current' }; // ('duplicate' too: the save has it)
    } catch (err) {
      return { status: 'failed', message: messageOf(err) };
    } finally {
      this.busy.delete(id);
    }
  }

  // --- starting ----------------------------------------------------------------

  /**
   * The store's side of starting the game: listens for payments the store announces, then looks for unfinished ones and asks for the
   * prices. Call it WITHOUT await - the game must not wait for the store - and it never rejects; each step fails on its own.
   */
  async start(): Promise<void> {
    try {
      await this.plugin.addListener('transactionUpdated', (transaction) => void this.handle(transaction));
    } catch {
      // (without the listener an approval that comes later is found at the next launch instead)
    }
    try {
      // (the plugin must not finish payments by itself: capacitor.config.json says so too, which is what counts - it is read before the plugin listens)
      await this.plugin.configure?.({ autoFinishTransactions: false });
    } catch {
      // (an old plugin build without it)
    }
    await Promise.allSettled([this.loadPrices(), this.recover()]);
  }
}
