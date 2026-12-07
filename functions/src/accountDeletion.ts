/**
 * アカウントの削除 (Apple 審査ガイドライン 5.1.1(v)): callable deleteAccount。仕様と、何を消し・残し・なぜは docs/MODERATION.md。
 *
 *   入力   なし (消せるのは、呼んだ本人 = request.auth.uid のものだけ。引数で uid は受けない)
 *   出力   { ok: true, value: { deleted: { ...件数 } } } か { ok: false, reason: 'not_signed_in' | 'error', message }
 *          (同盟の callable と同じ形)
 *
 * 流れ (冪等: 途中で落ちて、もう一度呼んでも、完了する。各段は「いまあるものを探して消す」だけで、状態を持たない。
 *       users/{uid} は、同盟を探す手がかり (allianceId・playerId) なので、後ろの方まで残す):
 *   alliances    同盟から抜ける。同盟長なら、残りのメンバーに譲る (1人きりなら解散)
 *   chat         同盟チャットの本人の発言を削除。他人の受け取り箱に入れた支援は匿名化
 *   requests     本人が出した招待を削除。参加申請を削除
 *   playerIndex  フレンドID の結びつき
 *   score        無限モードのランキング
 *   transfers    引き継ぎのデータ (本人が作ったもの)
 *   purchases    購入の記録は、uid を 'deleted' にして残す (返金対応・会計と、同じ取引の再利用を防ぐため)
 *   reports      本人が出した通報は、reporterUid を 'deleted' にして残す (本人が通報された記録は、そのまま)
 *   moderation   停止の記録
 *   user         users/{uid} と、その下 (招待・申請の控え)
 *   auth         Authentication のユーザー (もう無ければ、成功とみなす)
 *
 * ※未確認: デプロイしていない。エミュレーターと単体試験で確かめた (functions/test/deleteAccount.emulator.test.ts)。
 */
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, Timestamp, getFirestore, type DocumentData, type DocumentReference, type Firestore, type Query, type QueryDocumentSnapshot, type WriteBatch } from 'firebase-admin/firestore';
import * as logger from 'firebase-functions/logger';
import { onCall } from 'firebase-functions/v2/https';
import { weekId } from './constants';

export type DeleteReason = 'not_signed_in' | 'error';
export type DeleteStep = 'alliances' | 'chat' | 'requests' | 'playerIndex' | 'score' | 'transfers' | 'purchases' | 'reports' | 'moderation' | 'user' | 'auth';

/** 段ごとに消した・匿名化した件数 (あとで数が合うかを見るためと、画面に出す必要はない)。 */
export interface DeletedCounts {
  alliancesLeft: number;
  allianceLeadersHandedOver: number;
  alliancesDisbanded: number;
  chatMessages: number;
  supportsAnonymized: number;
  invitesSent: number;
  joinRequests: number;
  playerIndex: number;
  score: number;
  transfers: number;
  purchasesAnonymized: number;
  reportsAnonymized: number;
  moderation: number;
  user: number;
  authUser: number;
}

export type DeleteAccountResponse = { ok: true; value: { deleted: DeletedCounts } } | { ok: false; reason: DeleteReason; message: string };

export interface DeleteDeps {
  db: Firestore;
  auth: { deleteUser(uid: string): Promise<void> };
}

export interface DeleteHooks {
  /** 各段の前に呼ばれる (await される)。試験が、途中の段に失敗を差し込むのに使う。 */
  onStep?: (step: DeleteStep) => void | Promise<void>;
}

const failure = (reason: DeleteReason, message: string): DeleteAccountResponse => ({ ok: false, reason, message });

const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);
const millis = (v: unknown): number => {
  const t = v as Timestamp | null | undefined;
  return t && typeof t.toMillis === 'function' ? t.toMillis() : typeof v === 'number' ? v : 0;
};

const BATCH = 400;
/** 1つの検索で、取りに行く回数の上限 (BATCH × これ = 20,000 件)。 */
const MAX_ROUNDS = 50;

/** 検索の結果を、400 件ずつ処理する。処理した文書が、もう検索に当たらなくなる (消す・匿名化する) こと。 */
async function drain(query: Query, apply: (batch: WriteBatch, doc: QueryDocumentSnapshot) => boolean, db: Firestore): Promise<number> {
  let total = 0;
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const snap = await query.limit(BATCH).get();
    if (snap.empty) return total;
    const batch = db.batch();
    let n = 0;
    for (const doc of snap.docs) if (apply(batch, doc)) n++;
    if (n === 0) return total; // 何も変えない = 次も同じ結果で、終わらない
    await batch.commit();
    total += n;
    if (snap.size < BATCH) return total;
  }
  return total;
}

// ---------------------------------------------------------------------------------------------- ① 同盟

type LeaveOutcome = 'left' | 'handed_over' | 'disbanded' | 'none';

/** 次の同盟長: 幹部のうち最後にログインした人、いなければ、貢献が最大の人 (leaderHandover と同じ)。 */
export function pickNextLeader<T extends { id: string; get(field: string): unknown }>(others: T[]): T | undefined {
  const officers = others.filter((m) => m.get('role') === 'officer').sort((x, y) => millis(y.get('lastActiveAt')) - millis(x.get('lastActiveAt')));
  return officers[0] ?? [...others].sort((x, y) => num(y.get('contribution')) - num(x.get('contribution')))[0];
}

async function leaveAlliance(db: Firestore, uid: string, allianceId: string): Promise<LeaveOutcome> {
  const allianceRef = db.doc(`alliances/${allianceId}`);
  const memberRef = allianceRef.collection('members').doc(uid);
  const alliance = await allianceRef.get();
  if (!alliance.exists) {
    // 解散のあと (サブコレクションは、親の文書が消えても残ることがある)。
    await db.recursiveDelete(memberRef);
    return 'none';
  }
  const member = await memberRef.get();
  if (member.exists && member.get('accountDeleted') !== true) {
    // 先に、名前を空にして印を付ける (「○○さんが、同盟を離れました」に、名前を残さない: memberEvents.ts)。
    await memberRef.update({ accountDeleted: true, name: '' });
  }
  // 自分の下 (1日ごとの回数・受け取り箱ほか)、ボスの記録、切符。
  for (const collection of await memberRef.listCollections()) await db.recursiveDelete(collection);
  for (const week of await allianceRef.collection('raid').listDocuments()) {
    await Promise.all([week.collection('damage').doc(uid).delete(), week.collection('claims').doc(uid).delete()]);
    await drain(week.collection('hits').where('authUid', '==', uid), (batch, d) => (batch.delete(d.ref), true), db);
  }
  await drain(allianceRef.collection('tickets').where('authUid', '==', uid), (batch, d) => (batch.delete(d.ref), true), db);

  const outcome = await db.runTransaction(async (t) => {
    const [current, mine, members] = await Promise.all([t.get(allianceRef), t.get(memberRef), t.get(allianceRef.collection('members'))]);
    if (!current.exists) return 'none' as const;
    const others = members.docs.filter((m) => m.id !== uid);
    const wasLeader = (mine.exists && mine.get('role') === 'leader') || current.get('leaderAuth') === uid;
    if (wasLeader) {
      if (others.length === 0) return 'disband' as const;
      const next = pickNextLeader(others);
      if (!next) return 'disband' as const;
      const nextName = str(next.get('name'));
      if (mine.exists) t.delete(memberRef);
      t.update(next.ref, { role: 'leader' });
      t.update(allianceRef, { leaderAuth: next.id, leaderName: nextName, memberCount: Math.max(1, num(current.get('memberCount'), others.length + 1) - (mine.exists ? 1 : 0)), updatedAt: FieldValue.serverTimestamp() });
      t.set(allianceRef.collection('chat').doc(), { kind: 'system', senderAuth: 'system', senderPlayerId: 'system', senderName: '同盟', text: `同盟長が退会したため、${nextName}さんが、新しい同盟長になりました。`, sentAt: FieldValue.serverTimestamp() });
      return 'handed_over' as const;
    }
    if (!mine.exists) return 'none' as const;
    t.delete(memberRef);
    t.update(allianceRef, { memberCount: Math.max(1, num(current.get('memberCount'), others.length + 1) - 1), updatedAt: FieldValue.serverTimestamp() });
    return 'left' as const;
  });
  if (outcome !== 'disband') return outcome;

  // 1人きりの同盟長: 同盟を解散する (onAllianceDeleted と同じ後始末。重ねて動いても、害はない)。
  const nameLower = str(alliance.get('nameLower'));
  await db.recursiveDelete(allianceRef);
  if (nameLower) {
    const nameRef = db.doc(`allianceNames/${nameLower}`);
    const name = await nameRef.get();
    if (name.exists && name.get('allianceId') === allianceId) await nameRef.delete();
  }
  await db.doc(`seasons/${weekId(Date.now())}/entries/${allianceId}`).delete();
  return 'disbanded';
}

/** 自分が入っている同盟のID: users/{uid}.allianceId と、メンバー文書 (playerId で探す。文書のID = 自分の uid のものだけ)。 */
async function allianceIdsOf(db: Firestore, uid: string, user: DocumentData | undefined): Promise<string[]> {
  const ids = new Set<string>();
  const claimed = str(user?.allianceId);
  if (claimed) ids.add(claimed);
  const playerId = str(user?.playerId);
  if (playerId) {
    const snap = await db.collectionGroup('members').where('playerId', '==', playerId).get();
    // (フレンドID は、users 文書に、自分で書ける。ほかの人が同じ playerId を名乗っていても、その人のメンバー文書は、ID が違う)
    for (const doc of snap.docs) {
      if (doc.id !== uid) continue;
      const allianceId = doc.ref.parent.parent?.id;
      if (allianceId) ids.add(allianceId);
    }
  }
  return [...ids];
}

// ---------------------------------------------------------------------------------------------- 本体

/**
 * uid のデータを、すべて消す (仕様は、ファイルの先頭)。失敗したら throw する (もう一度呼べば、続きから完了する)。
 */
export async function deleteAccountData(deps: DeleteDeps, uid: string, hooks: DeleteHooks = {}): Promise<DeletedCounts> {
  const { db, auth } = deps;
  const step = async (name: DeleteStep): Promise<void> => {
    await hooks.onStep?.(name);
  };
  const counts: DeletedCounts = {
    alliancesLeft: 0,
    allianceLeadersHandedOver: 0,
    alliancesDisbanded: 0,
    chatMessages: 0,
    supportsAnonymized: 0,
    invitesSent: 0,
    joinRequests: 0,
    playerIndex: 0,
    score: 0,
    transfers: 0,
    purchasesAnonymized: 0,
    reportsAnonymized: 0,
    moderation: 0,
    user: 0,
    authUser: 0,
  };
  const userRef = db.doc(`users/${uid}`);
  const user = (await userRef.get()).data();
  const playerId = str(user?.playerId);

  await step('alliances');
  for (const allianceId of await allianceIdsOf(db, uid, user)) {
    const outcome = await leaveAlliance(db, uid, allianceId);
    if (outcome === 'left') counts.alliancesLeft++;
    else if (outcome === 'handed_over') counts.allianceLeadersHandedOver++;
    else if (outcome === 'disbanded') counts.alliancesDisbanded++;
  }

  await step('chat');
  counts.chatMessages = await drain(db.collectionGroup('chat').where('senderAuth', '==', uid), (batch, d) => (batch.delete(d.ref), true), db);
  counts.supportsAnonymized = await drain(db.collectionGroup('inbox').where('fromAuth', '==', uid), (batch, d) => (batch.update(d.ref, { fromName: '', fromAuth: 'deleted' }), true), db);

  await step('requests');
  counts.invitesSent = await drain(db.collectionGroup('invites').where('fromAuth', '==', uid), (batch, d) => (batch.delete(d.ref), true), db);
  const requestRefs = new Map<string, DocumentReference>();
  for (const out of await userRef.collection('requestsOut').listDocuments()) requestRefs.set(`alliances/${out.id}/requests/${uid}`, db.doc(`alliances/${out.id}/requests/${uid}`));
  if (playerId) {
    const snap = await db.collectionGroup('requests').where('playerId', '==', playerId).get();
    for (const doc of snap.docs) if (doc.id === uid) requestRefs.set(doc.ref.path, doc.ref);
  }
  for (const ref of requestRefs.values()) {
    if ((await ref.get()).exists) {
      await ref.delete();
      counts.joinRequests++;
    }
  }

  await step('playerIndex');
  counts.playerIndex = await drain(db.collection('playerIndex').where('authUid', '==', uid), (batch, d) => (batch.delete(d.ref), true), db);

  await step('score');
  const scoreRef = db.doc(`infiniteModeScores/${uid}`);
  if ((await scoreRef.get()).exists) {
    await scoreRef.delete();
    counts.score = 1;
  }

  await step('transfers');
  counts.transfers = await drain(db.collection('transfers').where('ownerUid', '==', uid), (batch, d) => (batch.delete(d.ref), true), db);

  await step('purchases');
  counts.purchasesAnonymized = await drain(db.collection('purchases').where('uid', '==', uid), (batch, d) => (batch.update(d.ref, { uid: 'deleted', deletedAt: FieldValue.serverTimestamp() }), true), db);

  await step('reports');
  counts.reportsAnonymized = await drain(db.collection('reports').where('reporterUid', '==', uid), (batch, d) => (batch.update(d.ref, { reporterUid: 'deleted' }), true), db);

  await step('moderation');
  const moderationRef = db.doc(`moderation/${uid}`);
  if ((await moderationRef.get()).exists) {
    await moderationRef.delete();
    counts.moderation = 1;
  }

  await step('user');
  if ((await userRef.get()).exists) counts.user = 1;
  await db.recursiveDelete(userRef);

  await step('auth');
  try {
    await auth.deleteUser(uid);
    counts.authUser = 1;
  } catch (err) {
    // もう無い (前の呼び出しで消えていた) なら、成功。
    if ((err as { code?: string } | null)?.code !== 'auth/user-not-found') throw err;
  }
  return counts;
}

/** 呼び出しの中身。onCall から切り離してあるので、試験は、エミュレーターの Firestore と Auth で、これを直接呼ぶ。 */
export async function handleDeleteAccount(deps: DeleteDeps, uid: string | undefined, _data?: unknown, hooks: DeleteHooks = {}): Promise<DeleteAccountResponse> {
  if (!uid) return failure('not_signed_in', 'サインインできていません。');
  try {
    const deleted = await deleteAccountData(deps, uid, hooks);
    logger.info('アカウントを削除しました', { deleted });
    return { ok: true, value: { deleted } };
  } catch (err) {
    logger.error('deleteAccount', err);
    return failure('error', 'うまくいきませんでした。もう一度ためしてください。');
  }
}

/**
 * callable deleteAccount を作る。index.ts が、setGlobalOptions (地域) のあとで呼ぶ
 * (import の順で、ここが先に動いて、地域が既定になるのを避けるため、関数そのものは index.ts で作る)。
 */
export function makeDeleteAccount(db: Firestore = getFirestore(), auth: DeleteDeps['auth'] = getAuth()) {
  return onCall({ timeoutSeconds: 300, memory: '512MiB' }, (request) => handleDeleteAccount({ db, auth }, request.auth?.uid, request.data));
}
