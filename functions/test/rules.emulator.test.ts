/**
 * firestore.rules の、審査対応の節 (通報・運営による停止・禁止語の設定・お問い合わせ・チャットの停止・users の削除禁止) の試験。
 * Firestore のエミュレーターに、ルールを読ませて、REST で、サインイン済みの人 (署名なしの JWT。エミュレーターは受け付ける) として書く・読む。
 * 本番には、つながらない (プロジェクト ID は demo- で始まる)。
 *   実行: cd functions && npm run test:emulator   (ルールは、firebase.json の firestore.rules)
 * 下準備 (管理者・停止・同盟・メンバー) は Admin SDK (ルールの外) で書く。
 */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { initializeApp } from 'firebase-admin/app';
import { Timestamp, getFirestore, type Firestore } from 'firebase-admin/firestore';

const PROJECT = 'demo-abyrus-moderation';
const host = process.env.FIRESTORE_EMULATOR_HOST;
const skip = host ? false : 'FIRESTORE_EMULATOR_HOST が無い (npm run test:emulator で走らせる)';
const ROOT = `projects/${PROJECT}/databases/(default)/documents`;
const ENDPOINT = `http://${host}/v1/${ROOT}`;

let db: Firestore;
let counter = 0;
const unique = (label: string): string => `${label}${Date.now().toString(36)}${(counter++).toString(36)}`;

before(() => {
  if (skip) return;
  db = getFirestore(initializeApp({ projectId: PROJECT }, 'rules-test'));
});
after(async () => {
  if (!skip) await db.terminate();
});

// ---------------------------------------------------------------------------------------------- REST の道具

type Fields = Record<string, unknown>;

function toValue(v: unknown): Record<string, unknown> {
  if (v === null) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
  const o = v as Record<string, unknown>;
  if (typeof o.__timestamp === 'number') return { timestampValue: new Date(o.__timestamp).toISOString() };
  return { mapValue: { fields: Object.fromEntries(Object.entries(o).map(([k, x]) => [k, toValue(x)])) } };
}

/** サインイン済みの人の、署名なしの JWT (Firestore のエミュレーターが受け付ける形)。 */
function tokenFor(uid: string): string {
  const b64 = (o: unknown): string => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  return `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ iss: `https://securetoken.google.com/${PROJECT}`, aud: PROJECT, sub: uid, user_id: uid, auth_time: now, iat: now, exp: now + 3600, firebase: { identities: {}, sign_in_provider: 'anonymous' } })}.`;
}

interface Write {
  path: string;
  /** 作る・更新する中身。`{ __timestamp: ms }` は時刻、`SERVER` は、サーバーの時刻 (request.time)。 */
  set?: Fields;
  /** サーバーの時刻 (request.time) にする項目名。 */
  now?: string[];
  /** 更新するときの、項目 (これ以外は触らない)。 */
  mask?: string[];
  delete?: true;
  /** 作成だけ (すでにあれば失敗) */
  create?: true;
}

async function commit(uid: string | null, writes: Write[]): Promise<{ ok: boolean; status: number; body: string }> {
  const body = {
    writes: writes.map((w) => {
      const name = `${ROOT}/${w.path}`;
      if (w.delete) return { delete: name };
      const fields = Object.fromEntries(Object.entries(w.set ?? {}).map(([k, v]) => [k, toValue(v)]));
      return {
        update: { name, fields },
        ...(w.mask ? { updateMask: { fieldPaths: w.mask } } : {}),
        ...(w.now && w.now.length > 0 ? { updateTransforms: w.now.map((f) => ({ fieldPath: f, setToServerValue: 'REQUEST_TIME' })) } : {}),
        ...(w.create ? { currentDocument: { exists: false } } : {}),
      };
    }),
  };
  const res = await fetch(`${ENDPOINT}:commit`, { method: 'POST', headers: { 'content-type': 'application/json', ...(uid ? { authorization: `Bearer ${tokenFor(uid)}` } : {}) }, body: JSON.stringify(body) });
  const text = await res.text();
  return { ok: res.ok, status: res.status, body: text };
}

async function get(uid: string | null, path: string): Promise<{ ok: boolean; status: number }> {
  const res = await fetch(`${ENDPOINT}/${path}`, { headers: uid ? { authorization: `Bearer ${tokenFor(uid)}` } : {} });
  await res.text();
  // 404 (文書が無い) は、ルールを通った印: 断られたのは 403。
  return { ok: res.ok || res.status === 404, status: res.status };
}

const allowed = async (p: Promise<{ ok: boolean; status: number; body?: string }>, label: string): Promise<void> => {
  const r = await p;
  assert.ok(r.ok, `${label}: 許されるはずが ${r.status} ${r.body ?? ''}`);
};
const denied = async (p: Promise<{ ok: boolean; status: number; body?: string }>, label: string): Promise<void> => {
  const r = await p;
  assert.equal(r.status, 403, `${label}: 断られるはずが ${r.status} ${r.body ?? ''}`);
};

const makeAdmin = async (uid: string): Promise<void> => void (await db.doc(`admins/${uid}`).set({ at: Timestamp.now() }));

// ---------------------------------------------------------------------------------------------- 通報

describe('reports', { skip }, () => {
  const valid = (me: string): Fields => ({ reporterUid: me, targetUid: 'someone-else', kind: 'chat', allianceId: 'a1', messageId: 'm1', textSnapshot: 'ひどいことば', reason: 'abuse', status: 'open' });
  const create = (me: string | null, over: Fields = {}, drop: string[] = []): ReturnType<typeof commit> => {
    const set = { ...valid(me ?? 'x'), ...over };
    for (const k of drop) delete set[k];
    return commit(me, [{ path: `reports/${unique('r')}`, set, now: ['createdAt'], create: true }]);
  };

  test('サインイン済みが、決まった形で作れる (allianceId・messageId は null でもよい。NPC の uid でもよい)', async () => {
    const me = unique('u');
    await allowed(create(me), '通常');
    await allowed(create(me, { kind: 'playerName', allianceId: null, messageId: null, textSnapshot: '' }), 'プレイヤー名 (null)');
    await allowed(create(me, { targetUid: 'npc:friend-3', kind: 'chat', allianceId: null, messageId: 'npc-msg-1' }), 'NPC');
    for (const kind of ['chat', 'playerName', 'allianceName', 'allianceDescription']) await allowed(create(me, { kind }), `kind=${kind}`);
    for (const reason of ['abuse', 'sexual', 'spam', 'hate', 'cheat', 'other']) await allowed(create(me, { reason }), `reason=${reason}`);
  });

  test('サインインしていない・他人の名前・自分自身・形の違いは断る', async () => {
    const me = unique('u');
    await denied(create(null), 'サインインなし');
    await denied(create(me, { reporterUid: 'someone-else' }), '他人の名前で通報');
    await denied(create(me, { targetUid: me }), '自分自身');
    await denied(create(me, { targetUid: '' }), '空の相手');
    await denied(create(me, { targetUid: 'x'.repeat(129) }), '長すぎる相手');
    await denied(create(me, { kind: 'dm' }), '知らない種類');
    await denied(create(me, { reason: 'because' }), '知らない理由');
    await denied(create(me, { textSnapshot: 'あ'.repeat(201) }), '201字');
    await allowed(create(me, { textSnapshot: 'あ'.repeat(200) }), '200字');
    await denied(create(me, { status: 'resolved' }), 'status が open でない');
    await denied(create(me, { extra: 1 }), '余計な項目');
    await denied(create(me, {}, ['reason']), '項目が足りない');
    await denied(create(me, { allianceId: 'x'.repeat(65) }), 'allianceId が長すぎる');
    await denied(create(me, { messageId: '' }), 'messageId が空');
    await denied(commit(me, [{ path: `reports/${unique('r')}`, set: { ...valid(me), createdAt: { __timestamp: Date.now() - 86_400_000 } }, create: true }]), 'createdAt が request.time でない');
  });

  test('読み・更新・削除は、管理者だけ (本人でも読めない)', async () => {
    const me = unique('u');
    const admin = unique('admin');
    await makeAdmin(admin);
    const id = unique('r');
    await allowed(commit(me, [{ path: `reports/${id}`, set: valid(me), now: ['createdAt'], create: true }]), '作る');
    await denied(get(me, `reports/${id}`), '本人が読む');
    await denied(get(null, `reports/${id}`), '匿名が読む');
    await allowed(get(admin, `reports/${id}`), '管理者が読む');
    await denied(commit(me, [{ path: `reports/${id}`, set: { status: 'resolved' }, mask: ['status'] }]), '本人が更新');
    await denied(commit(me, [{ path: `reports/${id}`, delete: true }]), '本人が削除');
    await allowed(commit(admin, [{ path: `reports/${id}`, set: { status: 'resolved' }, mask: ['status'] }]), '管理者が更新');
    await allowed(commit(admin, [{ path: `reports/${id}`, delete: true }]), '管理者が削除');
  });
});

// ---------------------------------------------------------------------------------------------- moderation/{uid}

describe('moderation', { skip }, () => {
  test('本人は自分の分だけ読める。他人・匿名は読めない。管理者は読める', async () => {
    const me = unique('u');
    const other = unique('u');
    const admin = unique('admin');
    await makeAdmin(admin);
    await db.doc(`moderation/${me}`).set({ banned: true, note: '内部のメモ', updatedAt: Timestamp.now() });
    await allowed(get(me, `moderation/${me}`), '本人');
    await denied(get(other, `moderation/${me}`), '他人');
    await denied(get(null, `moderation/${me}`), '匿名');
    await allowed(get(admin, `moderation/${me}`), '管理者');
    // 文書が無いとき: 本人は「ない」と分かる (404)。他人は断られる (403)
    assert.equal((await get(me, `moderation/${unique('none')}`)).status, 403);
    assert.equal((await get(other, `moderation/${other}`)).status, 404);
  });

  test('書けるのは管理者だけ。形も見る', async () => {
    const me = unique('u');
    const admin = unique('admin');
    await makeAdmin(admin);
    await denied(commit(me, [{ path: `moderation/${me}`, set: { banned: false } }]), '本人が自分を解除');
    await denied(commit(me, [{ path: `moderation/${unique('u')}`, set: { banned: true } }]), '本人が他人を停止');
    await allowed(commit(admin, [{ path: `moderation/${me}`, set: { banned: true, note: 'メモ', chatBannedUntil: { __timestamp: Date.now() + 3_600_000 } } }]), '管理者が書く');
    await denied(commit(admin, [{ path: `moderation/${me}`, set: { banned: 'yes' } }]), 'banned が真偽でない');
    await denied(commit(admin, [{ path: `moderation/${me}`, set: { chatBannedUntil: 12345 } }]), 'chatBannedUntil が時刻でない');
    await denied(commit(admin, [{ path: `moderation/${me}`, set: { banned: true, extra: 1 } }]), '余計な項目');
    await denied(commit(admin, [{ path: `moderation/${me}`, set: { note: 'あ'.repeat(501) } }]), 'note が長すぎる');
    await denied(commit(me, [{ path: `moderation/${me}`, delete: true }]), '本人が削除');
    await allowed(commit(admin, [{ path: `moderation/${me}`, delete: true }]), '管理者が削除');
  });
});

// ---------------------------------------------------------------------------------------------- config/moderation

describe('config/moderation', { skip }, () => {
  test('サインイン済みが読める。匿名は読めない。書くのは管理者だけで、形を見る', async () => {
    const me = unique('u');
    const admin = unique('admin');
    await makeAdmin(admin);
    await denied(commit(me, [{ path: 'config/moderation', set: { words: { en: ['x'] } } }]), '本人が書く');
    await allowed(commit(admin, [{ path: 'config/moderation', set: { words: { ja: ['あ'], en: ['x'], ko: [], zh: [] } }, now: ['updatedAt'] }]), '管理者が書く');
    await allowed(get(me, 'config/moderation'), 'サインイン済みが読む');
    await denied(get(null, 'config/moderation'), '匿名が読む');
    await denied(commit(admin, [{ path: 'config/moderation', set: { words: { fr: ['x'] } } }]), '知らない言語');
    await denied(commit(admin, [{ path: 'config/moderation', set: { words: 'oops' } }]), 'words が map でない');
    await denied(commit(admin, [{ path: 'config/moderation', set: { words: { en: 'x' } } }]), '語が list でない');
    await denied(commit(admin, [{ path: 'config/moderation', set: { words: { en: Array.from({ length: 5001 }, (_, i) => `w${i}`) } } }]), '5001語');
    await denied(commit(admin, [{ path: 'config/moderation', set: { words: {}, extra: 1 } }]), '余計な項目');
    await allowed(commit(admin, [{ path: 'config/moderation', set: { words: {} } }]), '空でもよい');
  });

  test('ほかの config は、これまでどおり (maintenance / premium は誰でも読める。未知のものは管理者だけ)', async () => {
    const me = unique('u');
    const admin = unique('admin');
    await makeAdmin(admin);
    await allowed(get(null, 'config/maintenance'), 'maintenance (匿名)');
    await allowed(get(null, 'config/premium'), 'premium (匿名)');
    await denied(get(me, 'config/other'), 'ほかの config を本人が読む');
    await allowed(get(admin, 'config/other'), 'ほかの config を管理者が読む');
    await denied(commit(me, [{ path: 'config/moderation', set: { words: {} } }]), '本人が moderation を書く (config/{docId} の管理者の節に、すり抜けない)');
  });
});

// ---------------------------------------------------------------------------------------------- inquiries / bugReports

describe('inquiries / bugReports', { skip }, () => {
  const valid = (me: string, kind: 'inquiry' | 'bug'): Fields => ({ kind, category: 'other', body: '困っています', contact: '', lang: 'ja', appVersion: '1.0.0', environment: 'iOS 18', uid: me, status: 'open' });
  const send = (me: string | null, col: string, kind: 'inquiry' | 'bug', over: Fields = {}, drop: string[] = []): ReturnType<typeof commit> => {
    const set = { ...valid(me ?? 'x', kind), ...over };
    for (const k of drop) delete set[k];
    return commit(me, [{ path: `${col}/${unique('q')}`, set, now: ['createdAt'], create: true }]);
  };

  test('決まった形で送れる。任意の項目 (category / contact / environment) は、無くても null でもよい', async () => {
    const me = unique('u');
    await allowed(send(me, 'inquiries', 'inquiry'), 'お問い合わせ');
    await allowed(send(me, 'bugReports', 'bug'), '不具合');
    await allowed(send(me, 'inquiries', 'inquiry', {}, ['category', 'contact', 'environment']), '任意の項目なし');
    await allowed(send(me, 'inquiries', 'inquiry', { category: null, contact: null, environment: null }), '任意の項目が null');
    for (const lang of ['ja', 'en', 'ko', 'zh-Hans', 'zh-Hant']) await allowed(send(me, 'inquiries', 'inquiry', { lang }), `lang=${lang}`);
  });

  test('形・長さ・相手の違いは断る', async () => {
    const me = unique('u');
    await denied(send(null, 'inquiries', 'inquiry'), 'サインインなし');
    await denied(send(me, 'inquiries', 'bug'), 'inquiries に kind=bug');
    await denied(send(me, 'bugReports', 'inquiry'), 'bugReports に kind=inquiry');
    await denied(send(me, 'inquiries', 'inquiry', { uid: 'someone-else' }), '他人の uid');
    await denied(send(me, 'inquiries', 'inquiry', { body: '' }), '本文が空');
    await allowed(send(me, 'inquiries', 'inquiry', { body: 'あ'.repeat(1000) }), '本文 1000字');
    await denied(send(me, 'inquiries', 'inquiry', { body: 'あ'.repeat(1001) }), '本文 1001字');
    await denied(send(me, 'inquiries', 'inquiry', { contact: 'x'.repeat(201) }), '連絡先が長すぎる');
    await denied(send(me, 'inquiries', 'inquiry', { lang: 'fr' }), '知らない言語');
    await denied(send(me, 'inquiries', 'inquiry', { appVersion: '' }), 'appVersion が空');
    await denied(send(me, 'inquiries', 'inquiry', { environment: 'x'.repeat(401) }), 'environment が長すぎる');
    await denied(send(me, 'inquiries', 'inquiry', { status: 'closed' }), 'status が open でない');
    await denied(send(me, 'inquiries', 'inquiry', { extra: 1 }), '余計な項目');
    await denied(send(me, 'inquiries', 'inquiry', {}, ['lang']), '必須の項目がない');
    await denied(commit(me, [{ path: `inquiries/${unique('q')}`, set: { ...valid(me, 'inquiry'), createdAt: { __timestamp: Date.now() } }, create: true }]), 'createdAt が request.time でない');
  });

  test('読み・更新・削除は管理者だけ', async () => {
    const me = unique('u');
    const admin = unique('admin');
    await makeAdmin(admin);
    const id = unique('q');
    await allowed(commit(me, [{ path: `inquiries/${id}`, set: valid(me, 'inquiry'), now: ['createdAt'], create: true }]), '作る');
    await denied(get(me, `inquiries/${id}`), '本人が読む');
    await denied(commit(me, [{ path: `inquiries/${id}`, set: { status: 'closed' }, mask: ['status'] }]), '本人が更新');
    await denied(commit(me, [{ path: `inquiries/${id}`, delete: true }]), '本人が削除');
    await allowed(get(admin, `inquiries/${id}`), '管理者が読む');
    await allowed(commit(admin, [{ path: `inquiries/${id}`, set: { status: 'closed' }, mask: ['status'] }]), '管理者が更新');
  });
});

// ---------------------------------------------------------------------------------------------- 停止中は、チャットと同盟の名前・説明を書けない

describe('運営による停止', { skip }, () => {
  /** 同盟とメンバー (同盟長 / 一般) と users を、Admin SDK で作る。 */
  async function seed(): Promise<{ allianceId: string; leader: string; member: string }> {
    const allianceId = unique('al');
    const leader = unique('lead');
    const member = unique('mem');
    const now = Timestamp.now();
    await db.doc(`alliances/${allianceId}`).set({ name: 'テスト', nameLower: `t${allianceId}`, emblem: 1, description: '説明', level: 1, exp: 0, memberCount: 2, memberMax: 20, joinPolicy: 'open', minPlayerLevel: 0, leaderName: 'L', leaderAuth: leader, weekPoints: 0, power: 0, league: 'bronze', createdAt: now, updatedAt: now });
    for (const [uid, role] of [[leader, 'leader'], [member, 'member']] as const) {
      await db.doc(`users/${uid}`).set({ playerId: uid.slice(-8).padStart(8, '0'), name: uid, level: 1, power: 0, allianceId, updatedAt: now });
      await db.doc(`alliances/${allianceId}/members/${uid}`).set({ playerId: uid.slice(-8).padStart(8, '0'), name: uid, level: 1, power: 0, role, contribution: 0, weekContribution: 0, coins: 0, lastActiveAt: now, joinedAt: now });
    }
    return { allianceId, leader, member };
  }
  const playerIdOf = async (uid: string): Promise<string> => (await db.doc(`users/${uid}`).get()).get('playerId');
  const say = async (allianceId: string, uid: string, extra: Fields = {}, text = 'こんにちは'): ReturnType<typeof commit> =>
    commit(uid, [{ path: `alliances/${allianceId}/chat/${unique('m')}`, set: { kind: 'text', senderAuth: uid, senderPlayerId: await playerIdOf(uid), senderName: 'Taro', text, ...extra }, now: ['sentAt'], create: true }]);

  test('停止されていなければ、書ける。hidden を自分で付けることはできない', async () => {
    const { allianceId, member } = await seed();
    await allowed(say(allianceId, member), '通常');
    await denied(say(allianceId, member, { hidden: true }), 'hidden を自分で付ける');
    await denied(say(allianceId, member, { hidden: false }), 'hidden: false も付けられない');
  });

  test('banned、または chatBannedUntil が未来の間は、チャットを書けない。過ぎれば書ける。解除すれば書ける', async () => {
    const { allianceId, member } = await seed();
    await db.doc(`moderation/${member}`).set({ banned: true });
    await denied(say(allianceId, member), 'banned');
    await db.doc(`moderation/${member}`).set({ banned: false, chatBannedUntil: Timestamp.fromMillis(Date.now() + 3_600_000) });
    await denied(say(allianceId, member), 'chatBannedUntil が未来');
    await db.doc(`moderation/${member}`).set({ chatBannedUntil: Timestamp.fromMillis(Date.now() - 1000) });
    await allowed(say(allianceId, member), 'chatBannedUntil が過去');
    await db.doc(`moderation/${member}`).set({ note: 'メモだけ' });
    await allowed(say(allianceId, member), '項目が無い (停止なし)');
    await db.doc(`moderation/${member}`).delete();
    await allowed(say(allianceId, member), '文書なし');
  });

  test('停止されたのは、その人だけ。ほかの人は書ける', async () => {
    const { allianceId, leader, member } = await seed();
    await db.doc(`moderation/${member}`).set({ banned: true });
    await allowed(say(allianceId, leader), '同盟長 (停止されていない)');
  });

  test('停止中でも、救援への返事 (update) など、文字を書かない操作は、これまでどおり', async () => {
    const { allianceId, member, leader } = await seed();
    const msg = unique('help');
    await db.doc(`alliances/${allianceId}/chat/${msg}`).set({ kind: 'help', senderAuth: leader, senderPlayerId: 'x', senderName: 'L', text: 'たすけて', sentAt: Timestamp.now(), help: { what: 'raid', open: true, helpers: [] } });
    await db.doc(`moderation/${member}`).set({ banned: true });
    await allowed(commit(member, [{ path: `alliances/${allianceId}/chat/${msg}`, set: { help: { what: 'raid', open: true, helpers: [{ name: 'Mem' }] } }, mask: ['help'] }]), '返事');
  });

  test('管理者は、発言の hidden だけを書ける (隠す・戻す)。本文など、ほかの項目は、管理者でも書けない。メンバーは hidden を書けない', async () => {
    const { allianceId, leader, member } = await seed();
    const admin = unique('admin');
    const outsider = unique('out');
    await makeAdmin(admin);
    const msg = unique('m');
    const path = `alliances/${allianceId}/chat/${msg}`;
    await db.doc(path).set({ kind: 'text', senderAuth: member, senderPlayerId: await playerIdOf(member), senderName: 'Taro', text: 'ひどいことば', sentAt: Timestamp.now() });
    const write = (uid: string, set: Fields, mask: string[]): ReturnType<typeof commit> => commit(uid, [{ path, set, mask }]);
    // 管理者
    await allowed(write(admin, { hidden: true }, ['hidden']), '管理者が隠す');
    assert.equal((await db.doc(path).get()).get('hidden'), true);
    await allowed(write(admin, { hidden: false }, ['hidden']), '管理者が戻す');
    await allowed(write(admin, { hidden: true }, ['hidden']), '管理者がもう一度隠す');
    await denied(write(admin, { hidden: 'yes' }, ['hidden']), '真偽値でない');
    await denied(write(admin, { hidden: null }, ['hidden']), 'null');
    await denied(write(admin, { text: '書き換え' }, ['text']), '管理者でも、本文は書けない');
    await denied(write(admin, { hidden: true, text: '書き換え' }, ['hidden', 'text']), 'hidden と本文を一緒に');
    await denied(write(admin, { hidden: true, hiddenReason: 'admin' }, ['hidden', 'hiddenReason']), 'hiddenReason は、管理者は書けない (サーバーだけ)');
    await denied(write(admin, { senderName: 'X' }, ['senderName']), '送り主の名前');
    await denied(commit(admin, [{ path, delete: true }]), '管理者でも、消せない');
    assert.equal((await db.doc(path).get()).get('text'), 'ひどいことば');
    // メンバー (本人・同盟長・ほかのメンバー・部外者) は、hidden を書けない
    await denied(write(member, { hidden: false }, ['hidden']), '送った本人が、hidden を外す');
    await denied(write(leader, { hidden: true }, ['hidden']), '同盟長が hidden を書く');
    await denied(write(outsider, { hidden: true }, ['hidden']), '部外者が hidden を書く');
    await denied(write(member, { hidden: true }, ['hidden']), '送った本人が、hidden を書く');
    // hidden を、create の時点で付けることも、できない (これまでどおり)
    await denied(say(allianceId, member, { hidden: true }), 'create に hidden');
  });

  test('同盟の名前・説明は、停止中は変えられない (紋章は変えられる)。停止されていなければ、変えられる', async () => {
    const { allianceId, leader } = await seed();
    const path = `alliances/${allianceId}`;
    const alliance = (await db.doc(path).get()).data() as Record<string, unknown>;
    const change = (fields: Fields, mask: string[]): ReturnType<typeof commit> => commit(leader, [{ path, set: { ...fields }, mask, now: ['updatedAt'] }]);
    await allowed(change({ description: '新しい説明' }, ['description']), '停止なし: 説明');
    await db.doc(`moderation/${leader}`).set({ banned: true });
    await denied(change({ description: 'べつの説明' }, ['description']), '停止中: 説明');
    await denied(change({ name: '新名前', nameLower: '新名前' }, ['name', 'nameLower']), '停止中: 名前');
    await allowed(change({ emblem: 3 }, ['emblem']), '停止中: 紋章');
    assert.equal(alliance.joinPolicy, 'open');
    await allowed(change({ joinPolicy: 'invite' }, ['joinPolicy']), '停止中: 参加方式');
  });

  test('停止中は、同盟を作れない (名前の表も取れない)', async () => {
    const me = unique('u');
    const allianceId = unique('al');
    await db.doc(`users/${me}`).set({ playerId: me.slice(-8).padStart(8, '0'), name: me, level: 1, power: 0, allianceId: null, updatedAt: Timestamp.now() });
    const nameLower = `n${allianceId}`;
    const create = (): ReturnType<typeof commit> =>
      commit(me, [
        { path: `alliances/${allianceId}`, set: { name: 'テスト', nameLower, emblem: 1, description: '', level: 1, exp: 0, memberCount: 1, memberMax: 20, joinPolicy: 'open', minPlayerLevel: 0, leaderName: 'L', leaderAuth: me, weekPoints: 0, power: 0, league: 'bronze' }, now: ['createdAt', 'updatedAt'], create: true },
        { path: `alliances/${allianceId}/members/${me}`, set: { playerId: me.slice(-8).padStart(8, '0'), name: 'L', level: 1, power: 0, role: 'leader', contribution: 0, weekContribution: 0, coins: 0, helper: null }, now: ['joinedAt', 'lastActiveAt'], create: true },
        { path: `allianceNames/${nameLower}`, set: { allianceId }, create: true },
      ]);
    await db.doc(`moderation/${me}`).set({ banned: true });
    await denied(create(), '停止中');
    await db.doc(`moderation/${me}`).delete();
    await allowed(create(), '停止されていない (この形で、作れること)');
  });
});

// ---------------------------------------------------------------------------------------------- users の削除は、クライアントから禁止

describe('users', { skip }, () => {
  test('users/{uid} は、本人でも、クライアントからは消せない (消すのは Cloud Functions の deleteAccount)', async () => {
    const me = unique('u');
    await db.doc(`users/${me}`).set({ playerId: me.slice(-8).padStart(8, '0'), name: me, level: 1, power: 0, allianceId: null, updatedAt: Timestamp.now() });
    await denied(commit(me, [{ path: `users/${me}`, delete: true }]), '本人が削除');
    await allowed(get(me, `users/${me}`), '本人が読む (ほかのルールは、そのまま)');
  });
});
