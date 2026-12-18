/**
 * 禁止語のフィルタと、通報の乱用の印 (Firestore のトリガー)。設計と運営の手順は docs/MODERATION.md。
 *
 *   同盟チャットの作成     本文か送り主の名前に禁止語 -> `hidden: true` (ゲームは hidden を出さない)
 *   名前の書き込み         users.name / members.name / requests.name / infiniteModeScores.playerName / alliances.leaderName に
 *                         禁止語 -> 既定の名前 ("Player4821" など。当たった語の言語に合わせる) に置き換える
 *   同盟の名前・説明       名前 -> 「同盟 + 4桁」などに置き換え (allianceNames・対抗戦の行も揃える)。説明 -> 空に
 *   通報の作成             同じ人の、同じ相手・同じ発言への二重通報 -> status 'duplicate'、24時間に30件を超える -> 'flood'
 *
 * 語の一覧: `config/moderation` ({ words: { ja, en, ko, zh } }。運営が管理画面で編集) があれば、それだけを使う。文書が無い、
 * または words が壊れているときは、同梱の初期値 (moderationWords.ts) を使う。60秒キャッシュ。
 * フィルタ本体 (moderationFilter.ts / moderationWords.ts) は、ゲーム側 (src/game/moderation/) の写し: 直接は直さない。
 *
 * ハンドラは (db, 照合器, …) を引数に取る関数で、onDocumentCreated / onDocumentWritten は、薄い包み (makeModerationTriggers)。
 * 包みは、index.ts が setGlobalOptions (地域) のあとで呼ぶ。
 */
import { FieldValue, Timestamp, type DocumentData, type DocumentReference, type Firestore } from 'firebase-admin/firestore';
import * as logger from 'firebase-functions/logger';
import { onDocumentCreated, onDocumentWritten } from 'firebase-functions/v2/firestore';
import { weekId } from './constants';
import { createMatcher, defaultNameFor, parseWordLists, type Matcher, type WordLanguage } from './moderationFilter';
import { INITIAL_WORDS } from './moderationWords';

// ---------------------------------------------------------------------------------------------- 語の一覧

const MATCHER_TTL_MS = 60_000;
const matcherCache = new WeakMap<Firestore, { at: number; matcher: Matcher }>();
const initialMatcher = createMatcher(INITIAL_WORDS);

/** 試験用: キャッシュを捨てる。 */
export function resetMatcherCache(db: Firestore): void {
  matcherCache.delete(db);
}

/**
 * 照合器を返す。`config/moderation` を読む (60秒キャッシュ)。読めないときは、前に読めたものがあればそれ、なければ初期値。
 * (一覧が読めないことで、検査を止めない。)
 */
export async function loadMatcher(db: Firestore, now = Date.now()): Promise<Matcher> {
  const cached = matcherCache.get(db);
  if (cached && now - cached.at < MATCHER_TTL_MS) return cached.matcher;
  try {
    const snap = await db.doc('config/moderation').get();
    let matcher = initialMatcher;
    if (snap.exists) {
      const words = snap.data()?.words;
      if (words && typeof words === 'object' && !Array.isArray(words)) matcher = createMatcher(parseWordLists(words));
      else logger.warn('config/moderation の words が壊れています。初期値を使います');
    }
    matcherCache.set(db, { at: now, matcher });
    return matcher;
  } catch (err) {
    logger.error('config/moderation を読めません', err);
    return cached?.matcher ?? initialMatcher;
  }
}

// ---------------------------------------------------------------------------------------------- 小さな道具

const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);
const millisOf = (v: unknown): number => {
  const t = v as Timestamp | null | undefined;
  return t && typeof t.toMillis === 'function' ? t.toMillis() : typeof v === 'number' ? v : 0;
};

/** 文字列から、同じ入力なら同じになる、0 以上の整数 (FNV-1a)。同じ人の名前が、どこでも同じ置き換えになるように。 */
export function seedOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** 名前の重複判定に使う形 (src/game/alliance/OnlineAllianceBackend.ts の nameKey() と同じ)。 */
export function nameKey(name: string): string {
  return name.trim().normalize('NFKC').toLowerCase().replace(/\//g, '_');
}

/** 同盟名を置き換えるときの、言語ごとの頭の言葉 (10字以内に収まる短いもの)。 */
export const ALLIANCE_NAME_STEM: Record<WordLanguage, string> = { ja: '同盟', en: 'Team', ko: '동맹', zh: '同盟' };

export function allianceNameFor(language: WordLanguage, seed: number): string {
  return `${ALLIANCE_NAME_STEM[language]}${String(Math.abs(Math.floor(seed)) % 10000).padStart(4, '0')}`;
}

// ---------------------------------------------------------------------------------------------- チャット

export type ChatModeration = 'hidden' | 'ok' | 'skipped';

/** 同盟チャットの1件。本文か送り主の名前に禁止語があれば、hidden にする。system と、すでに hidden のものは見ない。 */
export async function moderateChat(db: Firestore, matcher: Matcher, allianceId: string, messageId: string, data: DocumentData | undefined): Promise<ChatModeration> {
  if (!data) return 'skipped';
  const kind = str(data.kind);
  if ((kind !== 'text' && kind !== 'help') || data.hidden === true) return 'skipped';
  const hit = matcher.find(str(data.text)) ?? matcher.find(str(data.senderName));
  if (!hit) return 'ok';
  try {
    await db.doc(`alliances/${allianceId}/chat/${messageId}`).update({ hidden: true, hiddenReason: 'filter', hiddenAt: FieldValue.serverTimestamp() });
  } catch (err) {
    // 書き込みの前に、消された (同盟の解散・本人の退会)。隠す必要はもうない。
    if ((err as { code?: number | string } | null)?.code === 5 || (err as { code?: number | string } | null)?.code === 'not-found') return 'skipped';
    throw err;
  }
  logger.info('チャットを隠しました', { allianceId, messageId, language: hit.language });
  return 'hidden';
}

// ---------------------------------------------------------------------------------------------- 名前

/** 文書の名前の欄 (`field`) に禁止語があれば、既定の名前に置き換える。置き換えた名前 (なければ null)。値が変わるときだけ書く。 */
export async function moderateNameField(matcher: Matcher, ref: DocumentReference, data: DocumentData | undefined, field: string, seedKey: string): Promise<string | null> {
  const value = data?.[field];
  if (typeof value !== 'string' || !value) return null;
  const hit = matcher.find(value);
  if (!hit) return null;
  const replacement = defaultNameFor(hit.language, seedOf(seedKey));
  if (replacement === value) return null;
  await ref.update({ [field]: replacement });
  logger.info('名前を置き換えました', { path: ref.path, field, language: hit.language });
  return replacement;
}

export interface AllianceModeration {
  leaderName: string | null;
  description: boolean;
  name: string | null;
}

/** 同盟の文書。leaderName (名前) と description (説明) は、その場で直し、name (同盟名) は、重複のない置き換えの名前にする。 */
export async function moderateAlliance(db: Firestore, matcher: Matcher, allianceId: string, data: DocumentData | undefined, now = Date.now()): Promise<AllianceModeration> {
  const result: AllianceModeration = { leaderName: null, description: false, name: null };
  if (!data) return result;
  const ref = db.doc(`alliances/${allianceId}`);
  const patch: DocumentData = {};
  const leaderHit = matcher.find(str(data.leaderName));
  if (leaderHit) {
    result.leaderName = defaultNameFor(leaderHit.language, seedOf(str(data.leaderAuth) || allianceId));
    patch.leaderName = result.leaderName;
  }
  if (matcher.find(str(data.description))) {
    result.description = true;
    patch.description = '';
  }
  if (Object.keys(patch).length > 0) {
    try {
      await ref.update(patch);
    } catch (err) {
      if ((err as { code?: number | string } | null)?.code !== 5) throw err;
      // 同盟が、もう無い (書けていない)。変えたと答えないよう、何も変えなかった結果を返す。
      return { leaderName: null, description: false, name: null };
    }
  }
  const nameHit = matcher.find(str(data.name));
  if (nameHit) result.name = await renameAlliance(db, matcher, allianceId, nameHit.language, now);
  return result;
}

/** 同盟名を、「同盟1234」のような名前にする。`allianceNames` を、古い名前から新しい名前に動かし、対抗戦の行の名前も揃える。 */
async function renameAlliance(db: Firestore, matcher: Matcher, allianceId: string, language: WordLanguage, now: number): Promise<string | null> {
  const ref = db.doc(`alliances/${allianceId}`);
  const start = seedOf(allianceId);
  for (let attempt = 0; attempt < 6; attempt++) {
    const candidate = allianceNameFor(language, start + attempt);
    const key = nameKey(candidate);
    const outcome = await db.runTransaction(async (t) => {
      const alliance = await t.get(ref);
      if (!alliance.exists) return 'gone' as const;
      // (読んでいる間に、直された)
      if (!matcher.find(str(alliance.get('name')))) return 'fixed' as const;
      const oldKey = str(alliance.get('nameLower'));
      const newRef = db.doc(`allianceNames/${key}`);
      const oldRef = oldKey ? db.doc(`allianceNames/${oldKey}`) : null;
      const [taken, old] = await Promise.all([t.get(newRef), oldRef ? t.get(oldRef) : Promise.resolve(null)]);
      if (taken.exists && taken.get('allianceId') !== allianceId) return 'taken' as const;
      t.update(ref, { name: candidate, nameLower: key, updatedAt: FieldValue.serverTimestamp() });
      t.set(newRef, { allianceId });
      if (oldRef && oldKey !== key && old?.exists && old.get('allianceId') === allianceId) t.delete(oldRef);
      return 'renamed' as const;
    });
    if (outcome === 'taken') continue;
    if (outcome !== 'renamed') return null;
    const entry = db.doc(`seasons/${weekId(now)}/entries/${allianceId}`);
    if ((await entry.get()).exists) await entry.update({ name: candidate });
    logger.info('同盟名を置き換えました', { allianceId, language });
    return candidate;
  }
  logger.error('同盟名の置き換えが、重なりました', { allianceId });
  return null;
}

// ---------------------------------------------------------------------------------------------- 通報

export const REPORT_FLOOD_LIMIT = 30;
export const REPORT_FLOOD_WINDOW_MS = 24 * 3_600_000;
/** 1人の、通報を数える範囲 (この数を超えて遡らない)。 */
const REPORT_LOOKBACK = 200;

export type ReportFlag = 'duplicate' | 'flood' | 'ok' | 'skipped';

/**
 * 通報の1件を、乱用かどうか見て、status を変える (open のときだけ)。
 *   duplicate  同じ reporterUid が、同じ (targetUid, kind, messageId) を、すでに通報している
 *   flood      同じ reporterUid の、過去24時間の通報 (この1件を含む) が、30件を超えた
 * 「すでに」は、作成の時刻がより早い (同じなら ID が小さい) もの。同時に出した2件が、互いを重複と数えないように。
 */
export async function flagReport(db: Firestore, reportId: string, data: DocumentData | undefined): Promise<ReportFlag> {
  if (!data || data.status !== 'open') return 'skipped';
  const reporter = str(data.reporterUid);
  if (!reporter) return 'skipped';
  const mine = millisOf(data.createdAt) || Date.now();
  const snap = await db.collection('reports').where('reporterUid', '==', reporter).orderBy('createdAt', 'desc').limit(REPORT_LOOKBACK).get();
  const earlier = snap.docs.filter((d) => {
    if (d.id === reportId) return false;
    const at = millisOf(d.get('createdAt'));
    return at < mine || (at === mine && d.id < reportId);
  });
  const sameThing = earlier.some((d) => d.get('targetUid') === data.targetUid && d.get('kind') === data.kind && str(d.get('messageId')) === str(data.messageId));
  let flag: ReportFlag = 'ok';
  let note = '';
  if (sameThing) {
    flag = 'duplicate';
    note = '同じ人が、同じ相手・同じ発言を、すでに通報しています。';
  } else if (earlier.filter((d) => mine - millisOf(d.get('createdAt')) <= REPORT_FLOOD_WINDOW_MS).length + 1 > REPORT_FLOOD_LIMIT) {
    flag = 'flood';
    note = `24時間に ${REPORT_FLOOD_LIMIT} 件を超える通報です。`;
  }
  if (flag === 'ok') return flag;
  await db.doc(`reports/${reportId}`).update({ status: flag, statusNote: note });
  logger.warn('通報に印を付けました', { reportId, flag });
  return flag;
}

// ---------------------------------------------------------------------------------------------- トリガー

/** トリガーの包み。index.ts が、setGlobalOptions のあとで呼んで、名前を付けて export する。 */
export function makeModerationTriggers(db: Firestore) {
  return {
    chat: onDocumentCreated('alliances/{allianceId}/chat/{messageId}', async (event) => {
      const matcher = await loadMatcher(db);
      await moderateChat(db, matcher, event.params.allianceId, event.params.messageId, event.data?.data());
    }),
    user: onDocumentWritten('users/{authUid}', async (event) => {
      const after = event.data?.after;
      if (!after?.exists) return;
      await moderateNameField(await loadMatcher(db), after.ref, after.data(), 'name', event.params.authUid);
    }),
    member: onDocumentWritten('alliances/{allianceId}/members/{memberAuth}', async (event) => {
      const after = event.data?.after;
      if (!after?.exists || after.get('accountDeleted') === true) return;
      await moderateNameField(await loadMatcher(db), after.ref, after.data(), 'name', event.params.memberAuth);
    }),
    request: onDocumentWritten('alliances/{allianceId}/requests/{requestAuth}', async (event) => {
      const after = event.data?.after;
      if (!after?.exists) return;
      await moderateNameField(await loadMatcher(db), after.ref, after.data(), 'name', event.params.requestAuth);
    }),
    score: onDocumentWritten('infiniteModeScores/{entryId}', async (event) => {
      const after = event.data?.after;
      if (!after?.exists) return;
      await moderateNameField(await loadMatcher(db), after.ref, after.data(), 'playerName', event.params.entryId);
    }),
    alliance: onDocumentWritten('alliances/{allianceId}', async (event) => {
      const after = event.data?.after;
      if (!after?.exists) return;
      await moderateAlliance(db, await loadMatcher(db), event.params.allianceId, after.data());
    }),
    report: onDocumentCreated('reports/{reportId}', async (event) => {
      await flagReport(db, event.params.reportId, event.data?.data());
    }),
  };
}
