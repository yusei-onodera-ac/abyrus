/**
 * 禁止語のトリガーと、通報の乱用の印の試験。Firestore のエミュレーターを使う (本番には、つながらない: プロジェクト ID は demo- で始まる)。
 *   実行: cd functions && npm run test:emulator
 * ハンドラ (moderateChat / moderateNameField / moderateAlliance / flagReport) を、db と照合器を渡して直接呼ぶ (トリガーの包みは、薄い)。
 */
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { initializeApp } from 'firebase-admin/app';
import { Timestamp, getFirestore, type DocumentData, type Firestore } from 'firebase-admin/firestore';
import { weekId } from '../src/constants';
import { allianceNameFor, flagReport, loadMatcher, moderateAlliance, moderateChat, moderateNameField, nameKey, resetMatcherCache, seedOf } from '../src/moderation';
import { createMatcher, defaultNameFor } from '../src/moderationFilter';
import { INITIAL_WORDS } from '../src/moderationWords';

const PROJECT = 'demo-abyrus-moderation';
const host = process.env.FIRESTORE_EMULATOR_HOST;
const skip = host ? false : 'FIRESTORE_EMULATOR_HOST が無い (npm run test:emulator で走らせる)';

let db: Firestore;
let counter = 0;
const unique = (label: string): string => `${label}${Date.now().toString(36)}${(counter++).toString(36)}`;
const matcher = createMatcher(INITIAL_WORDS);
const WEEK = weekId(Date.now());

before(() => {
  if (skip) return;
  db = getFirestore(initializeApp({ projectId: PROJECT }, 'moderation-test'));
});
after(async () => {
  if (!skip) await db.terminate();
});

const read = async (path: string): Promise<DocumentData | undefined> => (await db.doc(path).get()).data();
const updateTimeOf = async (path: string): Promise<number> => (await db.doc(path).get()).updateTime?.toMillis() ?? 0;

// ---------------------------------------------------------------------------------------------- 語の一覧

describe('loadMatcher (config/moderation)', { skip }, () => {
  beforeEach(async () => {
    resetMatcherCache(db);
    await db.doc('config/moderation').delete();
  });
  after(async () => {
    if (!skip) await db.doc('config/moderation').delete();
  });

  test('文書が無ければ、同梱の初期値を使う', async () => {
    const m = await loadMatcher(db);
    assert.ok(m.find('fuck'));
    assert.ok(m.find('死ね'));
    assert.equal(m.find('hello'), null);
  });

  test('文書があれば、その一覧だけを使う (初期値は混ざらない)', async () => {
    await db.doc('config/moderation').set({ words: { ja: [], en: ['banana'], ko: [], zh: [] }, updatedAt: Timestamp.now() });
    const m = await loadMatcher(db);
    assert.ok(m.find('a banana split'));
    assert.equal(m.find('fuck'), null);
    assert.equal(m.find('死ね'), null);
  });

  test('すべて空の一覧も、そのまま使う (運営が、すべてを外した)', async () => {
    await db.doc('config/moderation').set({ words: { ja: [], en: [], ko: [], zh: [] } });
    assert.equal((await loadMatcher(db)).find('fuck'), null);
  });

  test('words が壊れている・無い文書は、初期値を使う', async () => {
    for (const broken of [{ words: 'oops' }, { words: ['a'] }, { words: null }, {}]) {
      resetMatcherCache(db);
      await db.doc('config/moderation').set(broken);
      assert.ok((await loadMatcher(db)).find('fuck'), JSON.stringify(broken));
    }
  });

  test('60秒は、キャッシュを使う。過ぎたら、読み直す', async () => {
    const t0 = 1_800_000_000_000;
    await db.doc('config/moderation').set({ words: { en: ['apple'] } });
    assert.ok((await loadMatcher(db, t0)).find('apple'));
    await db.doc('config/moderation').set({ words: { en: ['pear'] } });
    assert.ok((await loadMatcher(db, t0 + 59_000)).find('apple'), '59秒後は、前のまま');
    const later = await loadMatcher(db, t0 + 61_000);
    assert.ok(later.find('pear'));
    assert.equal(later.find('apple'), null);
  });
});

// ---------------------------------------------------------------------------------------------- チャット

describe('チャット', { skip }, () => {
  async function chat(data: DocumentData): Promise<{ allianceId: string; id: string }> {
    const allianceId = unique('al-');
    const id = unique('msg-');
    await db.doc(`alliances/${allianceId}/chat/${id}`).set(data);
    return { allianceId, id };
  }

  test('本文に禁止語 -> hidden になる (本文は、そのまま)', async () => {
    const m = await chat({ kind: 'text', senderAuth: 'u', senderName: 'Taro', text: 'お前は死ね' });
    assert.equal(await moderateChat(db, matcher, m.allianceId, m.id, (await db.doc(`alliances/${m.allianceId}/chat/${m.id}`).get()).data()), 'hidden');
    const after = await read(`alliances/${m.allianceId}/chat/${m.id}`);
    assert.equal(after?.hidden, true);
    assert.equal(after?.hiddenReason, 'filter');
    assert.ok(after?.hiddenAt);
    assert.equal(after?.text, 'お前は死ね');
  });

  test('送り主の名前に禁止語 -> hidden', async () => {
    const data = { kind: 'text', senderAuth: 'u', senderName: 'シネ fuck', text: 'こんにちは' };
    const m = await chat(data);
    assert.equal(await moderateChat(db, matcher, m.allianceId, m.id, data), 'hidden');
  });

  test('救援 (help) も見る', async () => {
    const data = { kind: 'help', senderAuth: 'u', senderName: 'Taro', text: 'fuck this boss', help: { what: 'raid', helpers: [], open: true } };
    const m = await chat(data);
    assert.equal(await moderateChat(db, matcher, m.allianceId, m.id, data), 'hidden');
  });

  test('命中しなければ、触らない', async () => {
    const data = { kind: 'text', senderAuth: 'u', senderName: 'Taro', text: 'ボスを倒そう! class pass' };
    const m = await chat(data);
    const before = await updateTimeOf(`alliances/${m.allianceId}/chat/${m.id}`);
    assert.equal(await moderateChat(db, matcher, m.allianceId, m.id, data), 'ok');
    assert.equal(await updateTimeOf(`alliances/${m.allianceId}/chat/${m.id}`), before);
    assert.equal((await read(`alliances/${m.allianceId}/chat/${m.id}`))?.hidden, undefined);
  });

  test('system と、すでに hidden のものは、見ない', async () => {
    const system = { kind: 'system', senderAuth: 'system', senderName: '同盟', text: 'fuck がボスを倒しました' };
    const a = await chat(system);
    assert.equal(await moderateChat(db, matcher, a.allianceId, a.id, system), 'skipped');
    assert.equal((await read(`alliances/${a.allianceId}/chat/${a.id}`))?.hidden, undefined);
    const hidden = { kind: 'text', senderAuth: 'u', senderName: 'x', text: 'fuck', hidden: true };
    const b = await chat(hidden);
    assert.equal(await moderateChat(db, matcher, b.allianceId, b.id, hidden), 'skipped');
  });

  test('隠す前に、文書が消えていても、失敗しない', async () => {
    const data = { kind: 'text', senderAuth: 'u', senderName: 'x', text: 'fuck' };
    assert.equal(await moderateChat(db, matcher, unique('al-'), unique('msg-'), data), 'skipped');
    assert.equal(await moderateChat(db, matcher, 'a', 'b', undefined), 'skipped');
  });
});

// ---------------------------------------------------------------------------------------------- 名前

describe('名前の置き換え', { skip }, () => {
  test('users.name に禁止語 -> 既定の名前 (言語は、当たった語に合わせる)。2回目は、何もしない', async () => {
    const uid = unique('u-');
    const path = `users/${uid}`;
    await db.doc(path).set({ playerId: 'ABCD2345', name: 'fuck you', level: 1 });
    const data = (await db.doc(path).get()).data();
    const replaced = await moderateNameField(matcher, db.doc(path), data, 'name', uid);
    assert.equal(replaced, defaultNameFor('en', seedOf(uid)));
    assert.match(replaced ?? '', /^Player\d{4}$/);
    const after = await read(path);
    assert.equal(after?.name, replaced);
    assert.equal(after?.level, 1, '名前以外は、変えない');
    const t = await updateTimeOf(path);
    assert.equal(await moderateNameField(matcher, db.doc(path), after, 'name', uid), null);
    assert.equal(await updateTimeOf(path), t, '値が変わらなければ、書かない');
  });

  test('言語ごとの名前 (ja / ko / zh)', async () => {
    const cases: [string, RegExp][] = [
      ['死ね太郎', /^プレイヤー\d{4}$/],
      ['씨발이', /^플레이어\d{4}$/],
      ['傻逼啊', /^玩家\d{4}$/],
    ];
    for (const [name, pattern] of cases) {
      const uid = unique('u-');
      await db.doc(`users/${uid}`).set({ name });
      const replaced = await moderateNameField(matcher, db.doc(`users/${uid}`), { name }, 'name', uid);
      assert.match(replaced ?? '', pattern);
    }
  });

  test('命中しなければ、触らない', async () => {
    const uid = unique('u-');
    await db.doc(`users/${uid}`).set({ name: 'タロウ' });
    const t = await updateTimeOf(`users/${uid}`);
    assert.equal(await moderateNameField(matcher, db.doc(`users/${uid}`), { name: 'タロウ' }, 'name', uid), null);
    assert.equal(await updateTimeOf(`users/${uid}`), t);
    assert.equal(await moderateNameField(matcher, db.doc(`users/${uid}`), { name: '' }, 'name', uid), null);
    assert.equal(await moderateNameField(matcher, db.doc(`users/${uid}`), {}, 'name', uid), null);
    assert.equal(await moderateNameField(matcher, db.doc(`users/${uid}`), { name: 5 }, 'name', uid), null);
  });

  test('同じ人の名前は、users・メンバー・申請・ランキングで、同じ置き換えになる (各トリガーの対象の欄)', async () => {
    const uid = unique('u-');
    const allianceId = unique('al-');
    const targets: [string, string][] = [
      [`users/${uid}`, 'name'],
      [`alliances/${allianceId}/members/${uid}`, 'name'],
      [`alliances/${allianceId}/requests/${uid}`, 'name'],
      [`infiniteModeScores/${uid}`, 'playerName'],
    ];
    const results = new Set<string>();
    for (const [path, field] of targets) {
      await db.doc(path).set({ [field]: 'cunt', other: 1 });
      const replaced = await moderateNameField(matcher, db.doc(path), { [field]: 'cunt' }, field, uid);
      assert.ok(replaced, path);
      results.add(replaced ?? '');
      assert.equal((await read(path))?.[field], replaced);
      assert.equal((await read(path))?.other, 1);
    }
    assert.equal(results.size, 1);
  });
});

// ---------------------------------------------------------------------------------------------- 同盟の名前・説明

describe('同盟の名前・説明', { skip }, () => {
  async function seedAlliance(id: string, over: DocumentData = {}): Promise<string> {
    const name = (over.name as string | undefined) ?? 'Clean Name';
    const key = nameKey(name);
    await db.doc(`alliances/${id}`).set({ name, nameLower: key, description: 'ふつうの説明', leaderName: 'Leader', leaderAuth: 'leader-uid', memberCount: 1, ...over, ...(over.name ? { nameLower: key } : {}) });
    await db.doc(`allianceNames/${key}`).set({ allianceId: id });
    await db.doc(`seasons/${WEEK}/entries/${id}`).set({ allianceId: id, name, points: 3 });
    return key;
  }

  test('同盟名に禁止語 -> 「Team + 4桁」に置き換え。名前の表と対抗戦の行も揃う', async () => {
    const id = unique('al-');
    const oldKey = await seedAlliance(id, { name: 'fuck club' });
    const result = await moderateAlliance(db, matcher, id, (await db.doc(`alliances/${id}`).get()).data());
    const expected = allianceNameFor('en', seedOf(id));
    assert.equal(result.name, expected);
    const alliance = await read(`alliances/${id}`);
    assert.equal(alliance?.name, expected);
    assert.equal(alliance?.nameLower, nameKey(expected));
    assert.equal(alliance?.description, 'ふつうの説明');
    assert.equal((await read(`allianceNames/${nameKey(expected)}`))?.allianceId, id);
    assert.equal((await db.doc(`allianceNames/${oldKey}`).get()).exists, false, '古い名前の表は、消える');
    assert.equal((await read(`seasons/${WEEK}/entries/${id}`))?.name, expected);
    assert.equal((await read(`seasons/${WEEK}/entries/${id}`))?.points, 3, '対抗戦の行の、ほかの欄は、そのまま');
    // 2回目 (置き換え後の文書で): 何もしない
    const t = await updateTimeOf(`alliances/${id}`);
    const again = await moderateAlliance(db, matcher, id, alliance);
    assert.deepEqual(again, { leaderName: null, description: false, name: null });
    assert.equal(await updateTimeOf(`alliances/${id}`), t);
  });

  test('説明の禁止語は、空にする。名前は、そのまま', async () => {
    const id = unique('al-');
    await seedAlliance(id, { description: 'みんな死ね' });
    const result = await moderateAlliance(db, matcher, id, (await db.doc(`alliances/${id}`).get()).data());
    assert.equal(result.description, true);
    assert.equal((await read(`alliances/${id}`))?.description, '');
    assert.equal((await read(`alliances/${id}`))?.name, 'Clean Name');
  });

  test('同盟長の名前 (leaderName) は、置き換える', async () => {
    const id = unique('al-');
    await seedAlliance(id, { leaderName: 'bitch', leaderAuth: 'L-1' });
    const result = await moderateAlliance(db, matcher, id, (await db.doc(`alliances/${id}`).get()).data());
    assert.equal(result.leaderName, defaultNameFor('en', seedOf('L-1')));
    assert.equal((await read(`alliances/${id}`))?.leaderName, result.leaderName);
  });

  test('置き換えの名前が、ほかの同盟に使われていたら、別の数でやり直す', async () => {
    const id = unique('al-');
    const oldKey = await seedAlliance(id, { name: 'shit squad' });
    const first = allianceNameFor('en', seedOf(id));
    await db.doc(`allianceNames/${nameKey(first)}`).set({ allianceId: 'another-alliance' });
    const result = await moderateAlliance(db, matcher, id, (await db.doc(`alliances/${id}`).get()).data());
    const second = allianceNameFor('en', seedOf(id) + 1);
    assert.equal(result.name, second);
    assert.notEqual(second, first);
    assert.equal((await read(`allianceNames/${nameKey(first)}`))?.allianceId, 'another-alliance', 'ほかの同盟の表は、触らない');
    assert.equal((await read(`allianceNames/${nameKey(second)}`))?.allianceId, id);
    assert.equal((await db.doc(`allianceNames/${oldKey}`).get()).exists, false);
  });

  test('古い名前の表が、ほかの同盟のものなら、消さない', async () => {
    const id = unique('al-');
    const oldKey = await seedAlliance(id, { name: 'cunt crew' });
    await db.doc(`allianceNames/${oldKey}`).set({ allianceId: 'someone-else' });
    await moderateAlliance(db, matcher, id, (await db.doc(`alliances/${id}`).get()).data());
    assert.equal((await read(`allianceNames/${oldKey}`))?.allianceId, 'someone-else');
  });

  test('対抗戦の行が無くても、失敗しない。消えた同盟も、失敗しない', async () => {
    const id = unique('al-');
    await seedAlliance(id, { name: 'whore squad' });
    await db.doc(`seasons/${WEEK}/entries/${id}`).delete();
    const result = await moderateAlliance(db, matcher, id, (await db.doc(`alliances/${id}`).get()).data());
    assert.ok(result.name);
    assert.equal((await db.doc(`seasons/${WEEK}/entries/${id}`).get()).exists, false);
    const gone = unique('al-');
    assert.deepEqual(await moderateAlliance(db, matcher, gone, { name: 'fuck', description: 'fuck', leaderName: 'fuck' }), { leaderName: null, description: false, name: null });
  });

  test('日本語の同盟名は「同盟 + 4桁」', async () => {
    const id = unique('al-');
    await seedAlliance(id, { name: '死ね同盟' });
    const result = await moderateAlliance(db, matcher, id, (await db.doc(`alliances/${id}`).get()).data());
    assert.match(result.name ?? '', /^同盟\d{4}$/);
  });
});

// ---------------------------------------------------------------------------------------------- 通報

describe('通報の乱用の印', { skip }, () => {
  const T0 = Date.now() - 3_600_000;
  async function report(reporter: string, over: DocumentData = {}, at = T0): Promise<{ id: string; data: DocumentData }> {
    const id = unique('r-');
    const data = { reporterUid: reporter, targetUid: 'victim-1', kind: 'chat', allianceId: 'a1', messageId: 'm1', textSnapshot: 'x', reason: 'abuse', createdAt: Timestamp.fromMillis(at), status: 'open', ...over };
    await db.doc(`reports/${id}`).set(data);
    return { id, data };
  }
  const statusOf = async (id: string): Promise<DocumentData | undefined> => read(`reports/${id}`);

  test('はじめての通報は、open のまま', async () => {
    const reporter = unique('rep-');
    const r = await report(reporter);
    assert.equal(await flagReport(db, r.id, r.data), 'ok');
    assert.equal((await statusOf(r.id))?.status, 'open');
  });

  test('同じ人が、同じ相手・同じ発言を、もう一度 -> duplicate (先のものは、open のまま)', async () => {
    const reporter = unique('rep-');
    const first = await report(reporter, {}, T0);
    const second = await report(reporter, {}, T0 + 5000);
    assert.equal(await flagReport(db, first.id, first.data), 'ok');
    assert.equal(await flagReport(db, second.id, second.data), 'duplicate');
    const after = await statusOf(second.id);
    assert.equal(after?.status, 'duplicate');
    assert.ok(after?.statusNote);
    assert.equal((await statusOf(first.id))?.status, 'open');
  });

  test('相手・種類・発言のどれかが違えば、重複ではない。別の人の通報も、数えない', async () => {
    const reporter = unique('rep-');
    await report(reporter, {}, T0);
    for (const over of [{ targetUid: 'victim-2' }, { messageId: 'm2' }, { kind: 'playerName', messageId: null }]) {
      const r = await report(reporter, over, T0 + 1000);
      assert.equal(await flagReport(db, r.id, r.data), 'ok', JSON.stringify(over));
    }
    const other = await report(unique('rep-'), {}, T0 + 2000);
    assert.equal(await flagReport(db, other.id, other.data), 'ok');
  });

  test('messageId が null 同士 (プレイヤー名の通報) も、同じ相手なら重複', async () => {
    const reporter = unique('rep-');
    const a = await report(reporter, { kind: 'playerName', messageId: null, allianceId: null }, T0);
    const b = await report(reporter, { kind: 'playerName', messageId: null, allianceId: null }, T0 + 1000);
    assert.equal(await flagReport(db, a.id, a.data), 'ok');
    assert.equal(await flagReport(db, b.id, b.data), 'duplicate');
  });

  test('同時に出した2件 (作成の時刻が同じ) は、片方だけが重複になる', async () => {
    const reporter = unique('rep-');
    const a = await report(reporter, {}, T0);
    const b = await report(reporter, {}, T0);
    const [fa, fb] = [await flagReport(db, a.id, a.data), await flagReport(db, b.id, b.data)];
    assert.deepEqual([fa, fb].sort(), ['duplicate', 'ok']);
  });

  test('24時間に 30 件を超える -> flood (30件目までは ok)', async () => {
    const reporter = unique('rep-');
    const now = Date.now();
    const batch = db.batch();
    for (let i = 0; i < 29; i++) {
      batch.set(db.doc(`reports/${unique('old-')}`), { reporterUid: reporter, targetUid: `victim-${i}`, kind: 'chat', messageId: `m${i}`, createdAt: Timestamp.fromMillis(now - 60_000 - i * 1000), status: 'open' });
    }
    await batch.commit();
    const thirtieth = await report(reporter, { targetUid: 'victim-x', messageId: 'mx' }, now - 30_000);
    assert.equal(await flagReport(db, thirtieth.id, thirtieth.data), 'ok', '30件目は ok');
    const thirtyFirst = await report(reporter, { targetUid: 'victim-y', messageId: 'my' }, now - 10_000);
    assert.equal(await flagReport(db, thirtyFirst.id, thirtyFirst.data), 'flood');
    const after = await statusOf(thirtyFirst.id);
    assert.equal(after?.status, 'flood');
    assert.ok(after?.statusNote);
  });

  test('24時間より前の通報は、数えない', async () => {
    const reporter = unique('rep-');
    const now = Date.now();
    const batch = db.batch();
    for (let i = 0; i < 40; i++) {
      batch.set(db.doc(`reports/${unique('old-')}`), { reporterUid: reporter, targetUid: `victim-${i}`, kind: 'chat', messageId: `m${i}`, createdAt: Timestamp.fromMillis(now - 25 * 3_600_000 - i * 1000), status: 'open' });
    }
    await batch.commit();
    const r = await report(reporter, { targetUid: 'fresh', messageId: 'fresh' }, now - 1000);
    assert.equal(await flagReport(db, r.id, r.data), 'ok');
  });

  test('open でないもの・作成者がないものは、見ない', async () => {
    const reporter = unique('rep-');
    const a = await report(reporter, { status: 'closed' });
    assert.equal(await flagReport(db, a.id, a.data), 'skipped');
    assert.equal(await flagReport(db, 'x', undefined), 'skipped');
    assert.equal(await flagReport(db, 'x', { status: 'open', reporterUid: '' }), 'skipped');
  });
});
