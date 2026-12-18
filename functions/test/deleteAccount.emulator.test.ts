/**
 * アカウント削除 (deleteAccount) の試験。Firestore と Auth のエミュレーターを使う (本番には、つながらない: プロジェクト ID は demo- で始まる)。
 *   実行: cd functions && npm run test:emulator   (Java と firebase-tools が要る。 firebase emulators:exec が、エミュレーターを立てて、これを走らせる)
 *
 * 見ること: 同盟 (ふつうのメンバー・同盟長の引き継ぎ・1人きりの解散)、チャット・支援・招待・申請・playerIndex・ランキング・引き継ぎ・
 * 購入と通報の匿名化・moderation・users・Auth、他人のデータが残ること、冪等 (どの段で落ちても、もう一度で完了)、サインインなし、他人の uid。
 */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { Timestamp, getFirestore, type DocumentData, type Firestore } from 'firebase-admin/firestore';
import { deleteAccountData, handleDeleteAccount, makeDeleteAccount, type DeleteDeps, type DeleteStep } from '../src/accountDeletion';
import { weekId } from '../src/constants';

const PROJECT = 'demo-abyrus-moderation';
const host = process.env.FIRESTORE_EMULATOR_HOST;
const skip = host ? false : 'FIRESTORE_EMULATOR_HOST が無い (npm run test:emulator で走らせる)';

let app: App;
let db: Firestore;
let auth: Auth;
let deps: DeleteDeps;
let counter = 0;
const WEEK = weekId(Date.now());

/** 試験ごとに、重ならない ID (コレクショングループの検索は、全部の試験の文書を見るので)。 */
const unique = (label: string): string => `${label}${Date.now().toString(36)}${(counter++).toString(36)}`;

before(() => {
  if (skip) return;
  app = initializeApp({ projectId: PROJECT }, 'delete-account-test');
  db = getFirestore(app);
  auth = getAuth(app);
  deps = { db, auth };
});
after(async () => {
  if (!skip) await db.terminate();
});

// ---------------------------------------------------------------------------------------------- 文書の置き場

const exists = async (path: string): Promise<boolean> => (await db.doc(path).get()).exists;
const read = async (path: string): Promise<DocumentData | undefined> => (await db.doc(path).get()).data();
async function readAll(paths: string[]): Promise<Record<string, DocumentData | undefined>> {
  const out: Record<string, DocumentData | undefined> = {};
  for (const p of paths) out[p] = await read(p);
  return out;
}

interface MemberSeed {
  uid: string;
  role?: 'leader' | 'officer' | 'member';
  name?: string;
  contribution?: number;
  lastActiveAt?: number;
}

/** 同盟を作る: 同盟の文書・名前の表・対抗戦の行・今週のボス・メンバー (それぞれの daily / inbox / ダメージ / 受け取り / 1回ごとの記録 / 切符)。 */
async function makeAlliance(allianceId: string, members: MemberSeed[], playerIds: Record<string, string>): Promise<{ nameLower: string }> {
  const leader = members.find((m) => m.role === 'leader');
  const nameLower = `${allianceId}-name`;
  await db.doc(`alliances/${allianceId}`).set({
    name: `Alliance ${allianceId}`,
    nameLower,
    memberCount: members.length,
    leaderAuth: leader?.uid ?? '',
    leaderName: leader?.name ?? `m-${leader?.uid}`,
    power: 1000,
    level: 1,
    league: 'bronze',
  });
  await db.doc(`allianceNames/${nameLower}`).set({ allianceId });
  await db.doc(`seasons/${WEEK}/entries/${allianceId}`).set({ allianceId, name: `Alliance ${allianceId}`, points: 0 });
  await db.doc(`alliances/${allianceId}/raid/${WEEK}`).set({ weekId: WEEK, hp: 100, maxHp: 100 });
  for (const m of members) {
    const base = `alliances/${allianceId}/members/${m.uid}`;
    await db.doc(base).set({
      playerId: playerIds[m.uid],
      name: m.name ?? `m-${m.uid}`,
      level: 5,
      power: 100,
      role: m.role ?? 'member',
      contribution: m.contribution ?? 0,
      weekContribution: 0,
      lastActiveAt: Timestamp.fromMillis(m.lastActiveAt ?? Date.now()),
      joinedAt: Timestamp.now(),
    });
    await db.doc(`${base}/daily/2026-1-1`).set({ total: 1 });
    await db.doc(`${base}/inbox/i1`).set({ kind: 'stamina', amount: 10, fromAuth: 'someone-else', fromName: 'x' });
    await db.doc(`alliances/${allianceId}/raid/${WEEK}/damage/${m.uid}`).set({ damage: 5, name: m.name ?? `m-${m.uid}`, playerId: playerIds[m.uid] });
    await db.doc(`alliances/${allianceId}/raid/${WEEK}/claims/${m.uid}`).set({ rank: 1 });
    await db.doc(`alliances/${allianceId}/raid/${WEEK}/hits/h-${m.uid}`).set({ authUid: m.uid, damage: 5 });
    await db.doc(`alliances/${allianceId}/tickets/t-${m.uid}`).set({ authUid: m.uid, playerId: playerIds[m.uid], used: false });
    await db.doc(`alliances/${allianceId}/chat/c-${m.uid}`).set({ kind: 'text', senderAuth: m.uid, senderPlayerId: playerIds[m.uid], senderName: m.name ?? `m-${m.uid}`, text: `hello from ${m.uid}` });
  }
  return { nameLower };
}

/** 同盟の中にある、その人の文書 (消えるはずのもの)。 */
const allianceDocsOf = (allianceId: string, uid: string): string[] => [
  `alliances/${allianceId}/members/${uid}`,
  `alliances/${allianceId}/members/${uid}/daily/2026-1-1`,
  `alliances/${allianceId}/members/${uid}/inbox/i1`,
  `alliances/${allianceId}/raid/${WEEK}/damage/${uid}`,
  `alliances/${allianceId}/raid/${WEEK}/claims/${uid}`,
  `alliances/${allianceId}/raid/${WEEK}/hits/h-${uid}`,
  `alliances/${allianceId}/tickets/t-${uid}`,
  `alliances/${allianceId}/chat/c-${uid}`,
];

interface Account {
  uid: string;
  playerId: string;
  /** 消えるはずの文書 */
  gone: string[];
  /** 残るが、中身が変わる文書 (匿名化) */
  anonymized: { path: string; patch: DocumentData }[];
  /** そのまま残る文書 */
  kept: string[];
}

/** 同盟の外にある、その人のデータ (users・Auth・playerIndex・ランキング・引き継ぎ・購入・通報・moderation・申請・招待・古い同盟のチャット)。 */
async function seedAccount(uid: string, playerId: string, allianceId: string | null): Promise<Account> {
  await auth.createUser({ uid });
  const a2 = unique('a2-');
  const a3 = unique('a3-');
  const oldAlliance = unique('old-');
  const friend = unique('friend-');
  const code = unique('CODE').toUpperCase();
  const gone: string[] = [];
  const set = async (path: string, data: DocumentData, list: string[] = gone): Promise<void> => {
    await db.doc(path).set(data);
    list.push(path);
  };
  await set(`users/${uid}`, { playerId, name: `name-${uid}`, level: 5, power: 100, allianceId });
  await set(`users/${uid}/invites/inv1`, { allianceName: 'x', fromAuth: 'someone', fromName: 'x' });
  await set(`users/${uid}/requestsOut/${a2}`, {});
  // 申請: 控え (requestsOut) のある同盟と、控えのない同盟 (playerId で探す)
  await db.doc(`alliances/${a2}`).set({ name: 'a2', joinPolicy: 'approval', memberCount: 1 });
  await set(`alliances/${a2}/requests/${uid}`, { playerId, name: `name-${uid}`, status: 'pending' });
  await db.doc(`alliances/${a3}`).set({ name: 'a3', joinPolicy: 'approval', memberCount: 1 });
  await set(`alliances/${a3}/requests/${uid}`, { playerId, name: `name-${uid}`, status: 'pending' });
  // 本人が出した招待 (相手の users の下)
  await set(`users/${friend}/invites/inv-${uid}`, { allianceName: 'x', fromAuth: uid, fromName: `name-${uid}` });
  // 前に抜けた同盟 (メンバー文書は、もう無い) に残っている、本人の発言
  await set(`alliances/${oldAlliance}/chat/c-${uid}`, { kind: 'text', senderAuth: uid, senderPlayerId: playerId, senderName: `name-${uid}`, text: 'old' });
  await set(`playerIndex/${playerId}`, { authUid: uid });
  await set(`infiniteModeScores/${uid}`, { score: 10, playerName: `name-${uid}` });
  await set(`transfers/${code}`, { ownerUid: uid, ciphertext: 'x' });
  await set(`moderation/${uid}`, { banned: false, chatBannedUntil: null, note: '' });
  const anonymized: Account['anonymized'] = [];
  const purchase = `tx-${uid}`;
  await db.doc(`purchases/${purchase}`).set({ uid, productId: 'gems-160', environment: 'Sandbox' });
  anonymized.push({ path: `purchases/${purchase}`, patch: { uid: 'deleted', productId: 'gems-160', environment: 'Sandbox' } });
  await db.doc(`reports/r-${uid}`).set({ reporterUid: uid, targetUid: 'victim', kind: 'chat', status: 'open', textSnapshot: 'x' });
  anonymized.push({ path: `reports/r-${uid}`, patch: { reporterUid: 'deleted', targetUid: 'victim', status: 'open' } });
  const kept: string[] = [];
  await db.doc(`reports/rt-${uid}`).set({ reporterUid: 'someone', targetUid: uid, kind: 'chat', status: 'open', textSnapshot: 'bad' });
  kept.push(`reports/rt-${uid}`);
  if (allianceId) gone.push(...allianceDocsOf(allianceId, uid));
  return { uid, playerId, gone, anonymized, kept };
}

async function expectDeleted(account: Account): Promise<void> {
  for (const path of account.gone) assert.equal(await exists(path), false, `消えるはず: ${path}`);
  for (const a of account.anonymized) {
    const data = await read(a.path);
    assert.ok(data, `残るはず: ${a.path}`);
    for (const [k, v] of Object.entries(a.patch)) assert.deepEqual(data[k], v, `${a.path}.${k}`);
  }
  for (const path of account.kept) assert.equal(await exists(path), true, `そのまま残るはず: ${path}`);
  assert.equal(await exists(`users/${account.uid}`), false);
  await assert.rejects(auth.getUser(account.uid), (err: { code?: string }) => err.code === 'auth/user-not-found', 'Auth ユーザーが消える');
}

/** 他人 (other) の文書が、1つも変わっていないこと。 */
function untouchedPaths(account: Account): string[] {
  return [...account.gone, ...account.anonymized.map((a) => a.path), ...account.kept];
}

// ---------------------------------------------------------------------------------------------- 同盟

describe('同盟', { skip }, () => {
  test('ふつうのメンバーが抜ける: 自分の分だけ消え、人数が1減り、他人のものは残る', async () => {
    const [leader, me, other] = [unique('leader-'), unique('me-'), unique('other-')];
    const ids: Record<string, string> = { [leader]: unique('pl'), [me]: unique('pm'), [other]: unique('po') };
    const allianceId = unique('al-');
    await makeAlliance(allianceId, [{ uid: leader, role: 'leader' }, { uid: me }, { uid: other }], ids);
    const mine = await seedAccount(me, ids[me], allianceId);
    const theirs = await seedAccount(other, ids[other], allianceId);
    await seedAccount(leader, ids[leader], allianceId);
    // 他人の受け取り箱に入れた支援 (匿名化される)
    await db.doc(`alliances/${allianceId}/members/${other}/inbox/s-${me}`).set({ kind: 'stamina', amount: 10, fromAuth: me, fromName: `name-${me}` });
    const before = await readAll(untouchedPaths(theirs));
    const states: (DocumentData | undefined)[] = [];
    const stop = db.doc(`alliances/${allianceId}/members/${me}`).onSnapshot((s) => states.push(s.data()));

    const response = await handleDeleteAccount(deps, me);
    await new Promise((r) => setTimeout(r, 300));
    stop();
    assert.equal(response.ok, true);
    if (response.ok) {
      assert.equal(response.value.deleted.alliancesLeft, 1);
      assert.equal(response.value.deleted.chatMessages >= 2, true, '同盟と、前の同盟の、発言');
      assert.equal(response.value.deleted.authUser, 1);
    }
    await expectDeleted(mine);
    assert.equal((await read(`alliances/${allianceId}`))?.memberCount, 2);
    assert.equal((await read(`alliances/${allianceId}`))?.leaderAuth, leader);
    // 消す前に、名前を空にして、印を付けた (「離れました」のメッセージに、名前を残さない)
    assert.ok(states.some((s) => s?.accountDeleted === true && s.name === ''), '削除の前に、accountDeleted の印と空の名前の状態があった');
    assert.equal(states[states.length - 1], undefined);
    // 支援: 匿名化 (消さない)
    const support = await read(`alliances/${allianceId}/members/${other}/inbox/s-${me}`);
    assert.equal(support?.fromAuth, 'deleted');
    assert.equal(support?.fromName, '');
    assert.equal(support?.amount, 10);
    // 他人のものは、変わらない
    assert.deepEqual(await readAll(untouchedPaths(theirs)), before);
    assert.equal(await exists(`alliances/${allianceId}/members/${leader}`), true);
    assert.equal(await exists(`alliances/${allianceId}/chat/c-${other}`), true);
    assert.equal(await exists(`alliances/${allianceId}/raid/${WEEK}/damage/${other}`), true);
    assert.equal(await exists(`alliances/${allianceId}/raid/${WEEK}/hits/h-${other}`), true);
    assert.equal(await exists(`users/${other}`), true);
    assert.equal((await auth.getUser(other)).uid, other);
  });

  test('同盟長が抜ける: 幹部のうち最後に来た人に譲る (人数 -1・システムメッセージ・名前の表と対抗戦の行は残る)', async () => {
    const [leader, oldOfficer, newOfficer, rich] = [unique('l-'), unique('o1-'), unique('o2-'), unique('r-')];
    const ids: Record<string, string> = { [leader]: unique('pl'), [oldOfficer]: unique('p1'), [newOfficer]: unique('p2'), [rich]: unique('p3') };
    const allianceId = unique('al-');
    const now = Date.now();
    const { nameLower } = await makeAlliance(
      allianceId,
      [
        { uid: leader, role: 'leader', name: 'LeaderName' },
        { uid: oldOfficer, role: 'officer', name: 'OldOfficer', lastActiveAt: now - 5 * 86_400_000 },
        { uid: newOfficer, role: 'officer', name: 'NewOfficer', lastActiveAt: now - 1000 },
        { uid: rich, role: 'member', name: 'Rich', contribution: 99999 },
      ],
      ids,
    );
    const account = await seedAccount(leader, ids[leader], allianceId);
    const response = await handleDeleteAccount(deps, leader);
    assert.equal(response.ok, true);
    if (response.ok) assert.equal(response.value.deleted.allianceLeadersHandedOver, 1);
    await expectDeleted(account);
    const alliance = await read(`alliances/${allianceId}`);
    assert.equal(alliance?.leaderAuth, newOfficer);
    assert.equal(alliance?.leaderName, 'NewOfficer');
    assert.equal(alliance?.memberCount, 3);
    assert.equal((await read(`alliances/${allianceId}/members/${newOfficer}`))?.role, 'leader');
    assert.equal((await read(`alliances/${allianceId}/members/${oldOfficer}`))?.role, 'officer');
    assert.equal((await read(`alliances/${allianceId}/members/${rich}`))?.role, 'member');
    const chat = await db.collection(`alliances/${allianceId}/chat`).where('kind', '==', 'system').get();
    assert.equal(chat.size, 1);
    assert.match(chat.docs[0].get('text'), /NewOfficer/);
    assert.doesNotMatch(chat.docs[0].get('text'), /LeaderName/, '去る人の名前は、残さない');
    assert.equal(await exists(`allianceNames/${nameLower}`), true);
    assert.equal(await exists(`seasons/${WEEK}/entries/${allianceId}`), true);
  });

  test('幹部がいなければ、貢献が最大の人に譲る', async () => {
    const [leader, low, high] = [unique('l-'), unique('lo-'), unique('hi-')];
    const ids: Record<string, string> = { [leader]: unique('pl'), [low]: unique('p1'), [high]: unique('p2') };
    const allianceId = unique('al-');
    await makeAlliance(allianceId, [{ uid: leader, role: 'leader' }, { uid: low, contribution: 10 }, { uid: high, contribution: 500 }], ids);
    await seedAccount(leader, ids[leader], allianceId);
    assert.equal((await handleDeleteAccount(deps, leader)).ok, true);
    assert.equal((await read(`alliances/${allianceId}`))?.leaderAuth, high);
  });

  test('1人きりの同盟長が抜ける: 同盟を解散する (同盟・下のもの・名前の表・対抗戦の行が消え、ほかの同盟は残る)', async () => {
    const leader = unique('solo-');
    const ids: Record<string, string> = { [leader]: unique('pl') };
    const allianceId = unique('al-');
    const { nameLower } = await makeAlliance(allianceId, [{ uid: leader, role: 'leader' }], ids);
    const otherAlliance = unique('keep-');
    const otherLeader = unique('ol-');
    const { nameLower: otherName } = await makeAlliance(otherAlliance, [{ uid: otherLeader, role: 'leader' }], { [otherLeader]: unique('po') });
    const account = await seedAccount(leader, ids[leader], allianceId);
    const response = await handleDeleteAccount(deps, leader);
    assert.equal(response.ok, true);
    if (response.ok) assert.equal(response.value.deleted.alliancesDisbanded, 1);
    await expectDeleted(account);
    assert.equal(await exists(`alliances/${allianceId}`), false);
    assert.equal(await exists(`allianceNames/${nameLower}`), false);
    assert.equal(await exists(`seasons/${WEEK}/entries/${allianceId}`), false);
    assert.equal((await db.collection(`alliances/${allianceId}/members`).get()).size, 0);
    assert.equal((await db.collection(`alliances/${allianceId}/raid/${WEEK}/damage`).get()).size, 0);
    assert.equal(await exists(`alliances/${otherAlliance}`), true);
    assert.equal(await exists(`allianceNames/${otherName}`), true);
  });

  test('名前の表が、ほかの同盟のものなら、消さない', async () => {
    const leader = unique('solo-');
    const ids = { [leader]: unique('pl') };
    const allianceId = unique('al-');
    const { nameLower } = await makeAlliance(allianceId, [{ uid: leader, role: 'leader' }], ids);
    await db.doc(`allianceNames/${nameLower}`).set({ allianceId: 'somebody-else' });
    await seedAccount(leader, ids[leader], allianceId);
    assert.equal((await handleDeleteAccount(deps, leader)).ok, true);
    assert.equal((await read(`allianceNames/${nameLower}`))?.allianceId, 'somebody-else');
  });

  test('users に allianceId が無くても、メンバー文書から探して抜ける (playerId で探す)', async () => {
    const me = unique('me-');
    const leader = unique('l-');
    const ids = { [me]: unique('pm'), [leader]: unique('pl') };
    const allianceId = unique('al-');
    await makeAlliance(allianceId, [{ uid: leader, role: 'leader' }, { uid: me }], ids);
    const account = await seedAccount(me, ids[me], allianceId);
    await db.doc(`users/${me}`).update({ allianceId: null });
    assert.equal((await handleDeleteAccount(deps, me)).ok, true);
    await expectDeleted(account);
    assert.equal((await read(`alliances/${allianceId}`))?.memberCount, 1);
  });

  test('users の allianceId だけが残っていて、メンバー文書が無い (外された後) でも、失敗しない', async () => {
    const me = unique('me-');
    const account = await seedAccount(me, unique('pm'), null);
    const gone = unique('gone-');
    await db.doc(`alliances/${gone}`).set({ name: 'x', memberCount: 1, leaderAuth: 'somebody', leaderName: 'S' });
    await db.doc(`users/${me}`).update({ allianceId: gone });
    const response = await handleDeleteAccount(deps, me);
    assert.equal(response.ok, true);
    await expectDeleted(account);
    assert.equal((await read(`alliances/${gone}`))?.memberCount, 1, '人数は、1未満にしない・触らない');
  });

  test('同じ playerId を名乗る他人のメンバー文書は、消さない (文書の ID が、自分の uid のものだけ)', async () => {
    const me = unique('me-');
    const attacker = unique('att-');
    const leader = unique('l-');
    const shared = unique('shared');
    const leader2 = unique('l2-');
    const ids = { [me]: shared, [attacker]: shared, [leader]: unique('pl'), [leader2]: unique('pl2') };
    const allianceA = unique('al-');
    const allianceB = unique('al-');
    await makeAlliance(allianceA, [{ uid: leader, role: 'leader' }, { uid: me }], ids);
    await makeAlliance(allianceB, [{ uid: leader2, role: 'leader' }, { uid: attacker }], ids);
    await seedAccount(me, shared, allianceA);
    assert.equal((await handleDeleteAccount(deps, me)).ok, true);
    assert.equal(await exists(`alliances/${allianceB}/members/${attacker}`), true);
    assert.equal(await exists(`alliances/${allianceB}/raid/${WEEK}/damage/${attacker}`), true);
  });
});

// ---------------------------------------------------------------------------------------------- そのほかのデータ

describe('そのほかのデータ', { skip }, () => {
  test('同盟のないアカウント: users・Auth・playerIndex・ランキング・引き継ぎ・moderation・申請・招待・購入と通報', async () => {
    const me = unique('me-');
    const other = unique('other-');
    const account = await seedAccount(me, unique('pm'), null);
    const theirs = await seedAccount(other, unique('po'), null);
    const before = await readAll(untouchedPaths(theirs));
    const response = await handleDeleteAccount(deps, me);
    assert.equal(response.ok, true);
    if (response.ok) {
      const d = response.value.deleted;
      assert.equal(d.playerIndex, 1);
      assert.equal(d.score, 1);
      assert.equal(d.transfers, 1);
      assert.equal(d.moderation, 1);
      assert.equal(d.purchasesAnonymized, 1);
      assert.equal(d.reportsAnonymized, 1);
      assert.equal(d.invitesSent, 1);
      assert.equal(d.joinRequests, 2);
      assert.equal(d.user, 1);
    }
    await expectDeleted(account);
    assert.deepEqual(await readAll(untouchedPaths(theirs)), before, '他人の文書は、1つも変わらない');
    // 匿名化した記録に、削除の時刻が付く。本人が通報された記録は、そのまま
    assert.ok((await read(`purchases/tx-${me}`))?.deletedAt);
    assert.equal((await read(`reports/rt-${me}`))?.targetUid, me);
    assert.equal((await read(`reports/rt-${me}`))?.reporterUid, 'someone');
  });

  test('購入の記録は、別の uid の取引として残る (同じ取引を、新しいアカウントで再利用できない)', async () => {
    const me = unique('me-');
    await seedAccount(me, unique('pm'), null);
    assert.equal((await handleDeleteAccount(deps, me)).ok, true);
    const data = await read(`purchases/tx-${me}`);
    assert.equal(data?.uid, 'deleted');
    assert.notEqual(data?.uid, me);
  });

  test('Auth ユーザーがいなくても (すでに消えている)、成功する', async () => {
    const me = unique('me-');
    const account = await seedAccount(me, unique('pm'), null);
    await auth.deleteUser(me);
    const response = await handleDeleteAccount(deps, me);
    assert.equal(response.ok, true);
    if (response.ok) assert.equal(response.value.deleted.authUser, 0);
    assert.equal(await exists(`users/${me}`), false);
    assert.equal(await exists(account.gone[0]), false);
  });
});

// ---------------------------------------------------------------------------------------------- 冪等

const STEPS: DeleteStep[] = ['alliances', 'chat', 'requests', 'playerIndex', 'score', 'transfers', 'purchases', 'reports', 'moderation', 'user', 'auth'];

describe('冪等 (途中で落ちても、もう一度で完了する)', { skip }, () => {
  for (const failAt of STEPS) {
    test(`「${failAt}」の段で失敗 -> error。もう一度呼ぶと、完了する`, async () => {
      const [leader, me, other] = [unique('l-'), unique('me-'), unique('other-')];
      const ids: Record<string, string> = { [leader]: unique('pl'), [me]: unique('pm'), [other]: unique('po') };
      const allianceId = unique('al-');
      await makeAlliance(allianceId, [{ uid: leader, role: 'leader' }, { uid: me }, { uid: other }], ids);
      const account = await seedAccount(me, ids[me], allianceId);
      const theirs = await seedAccount(other, ids[other], allianceId);
      const before = await readAll(untouchedPaths(theirs));
      let calls = 0;
      const first = await handleDeleteAccount(deps, me, undefined, {
        onStep: (step) => {
          if (step === failAt && calls++ === 0) throw new Error(`わざと失敗: ${step}`);
        },
      });
      assert.equal(first.ok, false);
      if (!first.ok) assert.equal(first.reason, 'error');
      const second = await handleDeleteAccount(deps, me);
      assert.equal(second.ok, true);
      await expectDeleted(account);
      assert.equal((await read(`alliances/${allianceId}`))?.memberCount, 2, '人数は、1回だけ減る');
      assert.deepEqual(await readAll(untouchedPaths(theirs)), before);
    });
  }

  test('同盟長でも、「chat」の段の失敗のあと、もう一度で完了する (譲りは、1回だけ)', async () => {
    const [leader, next] = [unique('l-'), unique('n-')];
    const ids: Record<string, string> = { [leader]: unique('pl'), [next]: unique('pn') };
    const allianceId = unique('al-');
    await makeAlliance(allianceId, [{ uid: leader, role: 'leader' }, { uid: next, role: 'officer' }], ids);
    const account = await seedAccount(leader, ids[leader], allianceId);
    const first = await handleDeleteAccount(deps, leader, undefined, {
      onStep: (step) => {
        if (step === 'chat') throw new Error('わざと失敗');
      },
    });
    assert.equal(first.ok, false);
    assert.equal((await handleDeleteAccount(deps, leader)).ok, true);
    await expectDeleted(account);
    const system = await db.collection(`alliances/${allianceId}/chat`).where('kind', '==', 'system').get();
    assert.equal(system.size, 1, '同盟長の引き継ぎのメッセージは、1本だけ');
    assert.equal((await read(`alliances/${allianceId}`))?.leaderAuth, next);
  });

  test('Auth の削除だけが失敗しても、もう一度で完了する', async () => {
    const me = unique('me-');
    const account = await seedAccount(me, unique('pm'), null);
    let failed = false;
    const flaky: DeleteDeps = {
      db,
      auth: {
        deleteUser: async (uid) => {
          if (!failed) {
            failed = true;
            throw Object.assign(new Error('network'), { code: 'auth/internal-error' });
          }
          await auth.deleteUser(uid);
        },
      },
    };
    const first = await handleDeleteAccount(flaky, me);
    assert.equal(first.ok, false);
    assert.equal(await exists(`users/${me}`), false, 'Firestore のデータは、もう消えている');
    assert.equal((await auth.getUser(me)).uid, me, 'Auth ユーザーは、まだ残っている');
    assert.equal((await handleDeleteAccount(flaky, me)).ok, true);
    await expectDeleted(account);
  });

  test('2回続けて呼んでも、成功する (2回目は、何も消さない)', async () => {
    const me = unique('me-');
    await seedAccount(me, unique('pm'), null);
    assert.equal((await handleDeleteAccount(deps, me)).ok, true);
    const second = await handleDeleteAccount(deps, me);
    assert.equal(second.ok, true);
    if (second.ok) assert.deepEqual(Object.values(second.value.deleted).reduce((a, b) => a + b, 0), 0);
  });
});

// ---------------------------------------------------------------------------------------------- 呼び出し

describe('呼び出し', { skip }, () => {
  test('サインインなしは、not_signed_in で、何も消さない', async () => {
    const me = unique('me-');
    const account = await seedAccount(me, unique('pm'), null);
    const response = await handleDeleteAccount(deps, undefined);
    assert.deepEqual(response.ok, false);
    if (!response.ok) assert.equal(response.reason, 'not_signed_in');
    assert.equal(await exists(`users/${me}`), true);
    assert.equal((await auth.getUser(me)).uid, me);
    assert.equal(await exists(account.gone[1]), true);
  });

  test('他人の uid は消せない (引数で渡しても、無視される。消えるのは、呼んだ人の分だけ)', async () => {
    const [alice, bob] = [unique('alice-'), unique('bob-')];
    const a = await seedAccount(alice, unique('pa'), null);
    const b = await seedAccount(bob, unique('pb'), null);
    const before = await readAll(untouchedPaths(b));
    const response = await handleDeleteAccount(deps, alice, { uid: bob, userId: bob, target: bob });
    assert.equal(response.ok, true);
    await expectDeleted(a);
    assert.deepEqual(await readAll(untouchedPaths(b)), before);
    assert.equal((await auth.getUser(bob)).uid, bob);
  });

  test('deleteAccountData は、呼んだ uid のものだけを消す (ほかの uid の users は残る)', async () => {
    const [a, b] = [unique('a-'), unique('b-')];
    await seedAccount(a, unique('pa'), null);
    await seedAccount(b, unique('pb'), null);
    const counts = await deleteAccountData(deps, a);
    assert.equal(counts.user, 1);
    assert.equal(await exists(`users/${b}`), true);
  });

  test('callable (onCall の包み) は、request.auth.uid を使う', async () => {
    const [a, b] = [unique('a-'), unique('b-')];
    await seedAccount(a, unique('pa'), null);
    await seedAccount(b, unique('pb'), null);
    const fn = makeDeleteAccount(db, auth) as unknown as { run: (request: unknown) => Promise<{ ok: boolean }> };
    assert.equal(typeof fn.run, 'function');
    const signedOut = await fn.run({ data: { uid: b }, auth: undefined, rawRequest: {} });
    assert.equal(signedOut.ok, false);
    const done = await fn.run({ data: { uid: b }, auth: { uid: a, token: {} }, rawRequest: {} });
    assert.equal(done.ok, true);
    assert.equal(await exists(`users/${a}`), false);
    assert.equal(await exists(`users/${b}`), true);
  });
});
