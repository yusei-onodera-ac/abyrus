#!/usr/bin/env node
// App Store 掲載文の検査: docs/store-listing/<locale>.md の各欄の長さと決まりごとを確かめる。Node の標準機能だけで動く (npm install 不要)。
//
//   node tools/check/store_listing.mjs                 5 言語すべてと審査用メモを検査 (失敗なら終了コード 1)
//   node tools/check/store_listing.mjs --locale=ko     1 言語だけ
//   node tools/check/store_listing.mjs --strict        【運営者名】などの未記入の欄 (WARN) も失敗にする (提出の直前に)
//   node tools/check/store_listing.mjs --print=ja      ja の各欄を、{SITE_ORIGIN} を置き換えて、貼る形で出す (検査もする)
//   SITE_ORIGIN=https://example.com node tools/check/store_listing.mjs --print=ja
//
// 文書の形 (docs/store-listing/<locale>.md): 欄ごとに `## <キー>` の見出しと、そのすぐ下の ```text のコードブロック。
// コードブロックの中身 (前後の改行を除く) が、App Store Connect に貼る文字そのもの。キーは下の FIELDS と、`iap/<ゲームの商品 ID>/name|description`。
//
// 上限の出どころ (どれも Apple の公式ドキュメント。2026-12-07 に読んだ。docs/STORE_LISTING.md「確かめたこと」):
//   アプリ名 2〜30 字 / サブタイトル 30 字 (App Store Connect Help「App information」)
//   プロモーション用テキスト 170 字 / 説明 4000 字 / 新機能 4000 字 / キーワード「100 バイト」(各語は 2 文字より長く、名前と重複しない)
//     / App Review の Notes「4000 バイト」(Help「Platform version information」)
//   アプリ内課金: 表示名 2〜30 字 / 説明 45 字以内 (Help「In-app purchase information」)
// 数え方: 字数は「コードポイント」と「UTF-16 の長さ」の大きい方 (App Store Connect がどちらで数えるかは未確認。このゲームの文字は
//   BMP だけなので、2 つは同じになる)。キーワードは公式の書き方どおり UTF-8 の bytes (日本語・韓国語・中国語は 1 字 3 bytes) で見る。
//   字数なら入る長い案は `keywords_long` に別に書き、こちらは字数 (100) だけを見る (ASC が字数で数えると分かったら使う)。

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const dir = path.join(root, 'docs', 'store-listing');

/** サイトの origin。仮 (綴りは未確認)。文書では `{SITE_ORIGIN}/…` と書く。ここ 1 か所だけ、環境変数 SITE_ORIGIN で上書きできる。 */
const SITE_ORIGIN = (process.env.SITE_ORIGIN ?? 'https://abyrus.com').replace(/\/+$/, '');

const LOCALES = ['ja', 'en-US', 'ko', 'zh-Hans', 'zh-Hant'];
/** ロケール -> サイトの言語フォルダ (`{SITE_ORIGIN}/<folder>/privacy/`) */
const SITE_FOLDER = { ja: 'ja', 'en-US': 'en', ko: 'ko', 'zh-Hans': 'zh-hans', 'zh-Hant': 'zh-hant' };

/** ゲームの商品 ID 11 品 (feature/payments-storekit の src/game/data/storeProducts.ts の STORE_PRODUCTS と同じ。それが main に入ったら、そちらと突き合わせる) */
const PRODUCT_IDS = ['pack-starter', 'pack-limited', 'pack-weekly', 'pack-daily', 'gems-50', 'gems-160', 'gems-330', 'gems-850', 'gems-1800', 'gems-3800', 'premium-pass'];
const GEM_AMOUNTS = { 'gems-50': 50, 'gems-160': 160, 'gems-330': 330, 'gems-850': 850, 'gems-1800': 1800, 'gems-3800': 3800 };

/** 欄ごとの上限 */
const FIELDS = {
  name: { required: true, min: 2, maxChars: 30 },
  subtitle: { required: true, maxChars: 30 },
  promotional_text: { required: true, maxChars: 170 },
  description: { required: true, maxChars: 4000 },
  keywords: { required: true, maxBytes: 100 },
  keywords_long: { required: false, maxChars: 100 },
  whats_new: { required: true, maxChars: 4000 },
  support_url: { required: true, url: true },
  marketing_url: { required: true, url: true },
  privacy_url: { required: true, url: true },
  copyright: { required: true },
};
const IAP = { name: { min: 2, maxChars: 30 }, description: { maxChars: 45 } };
const REVIEW_NOTES_MAX_BYTES = 4000;

// ------------------------------------------------------------------------------------------------ 読み込み

/** `## <key>` の下の最初のコードブロックを、key -> 中身 (前後の改行なし) に。 */
function parseSections(text, file, problems) {
  const out = new Map();
  let key = null;
  let inFence = false;
  let got = false;
  let buf = [];
  for (const line of text.split(/\r?\n/)) {
    if (!inFence) {
      const h = /^##\s+(\S+)\s*$/.exec(line);
      if (h) {
        key = h[1];
        got = false;
        continue;
      }
      if (key && !got && /^```/.test(line)) {
        inFence = true;
        buf = [];
      }
    } else if (/^```\s*$/.test(line)) {
      inFence = false;
      got = true;
      if (out.has(key)) problems.push(['ERROR', file, key, 'この見出しが 2 回ある']);
      out.set(key, buf.join('\n'));
    } else {
      buf.push(line);
    }
  }
  if (inFence) problems.push(['ERROR', file, key ?? '?', 'コードブロックが閉じていない']);
  return out;
}

const countOf = (s) => ({ chars: Math.max([...s].length, s.length), bytes: Buffer.byteLength(s, 'utf8') });

// ------------------------------------------------------------------------------------------------ 決まりごと (全欄)

const ANY_JAPANESE = /[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]/;
const KANA = /[\u3040-\u309f\u30a0-\u30ff\uff66-\uff9f]/;
const KANJI = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;
const HANGUL = /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/;

/** 大きい数字を縮めた書き方 (万 億 亿 萬 兆 만 억 조、10K 3M 2B): このゲームは、どの言語でも全桁。 */
const ABBREVIATED_NUMBER = /\d[\d,.]*\s?(?:万|億|亿|萬|兆|만|억|조)|\d[\d,.]*\s?[KMB]\b/;

/** 誇大な言い方 (No.1・世界一 など)。ストアの審査で問題になりうる。 */
const SUPERLATIVE =
  /No\.?\s?1\b|NO\.?\s?1\b|#\s?1\b|ナンバー\s?(?:ワン|1)|世界一|日本一|業界(?:初|No|最)|史上(?:最|初)|最高峰|第一名|第1名|全球第一|榜首|最强|最強|1위|국내\s?1|(?:^|\W)the\s+best\b|\bbest[- ]in[- ]class\b|\b(?:world|industry)'?s?\s+(?:first|best|#1)\b/i;

/** 他社・他作品の名前 (キーワードにも説明にも入れない)。小さな見張りで、完全な一覧ではない。 */
const OTHER_NAMES =
  /ポケモン|Pokemon|Pokémon|原神|Genshin|パズドラ|モンスト|ウマ娘|FGO|Fate\/|ドラクエ|Dragon Quest|ファイナルファンタジー|Final Fantasy|ブルーアーカイブ|Blue Archive|Honkai|Clash of|Supercell|Nintendo|任天堂|Sony\b|Google|Android|Facebook|Twitter|Instagram|TikTok/i;

/** 値段・通貨の書き込み (アプリ内課金の名前には入れない)。 */
const PRICE_IN_TEXT = /[¥￥$€£₩]|\d\s?(?:円|JPY|USD|KRW|원|元|NT\$|HK\$)|\b(?:yen|dollars?|usd)\b/i;

/** 言語ごとの、使わない語と、使う語 (docs/I18N.md 5 章の用語集)。 */
const TERMS = {
  ja: { forbid: [], require: [/召喚/, /放置報酬/] },
  'en-US': { forbid: [/gacha/i, /ガチャ/], require: [/\bSummon/, /Idle Rewards/] },
  ko: { forbid: [/가챠/, /뽑기/, /gacha/i, /ガチャ/], keywordOk: [/가챠/], require: [/소환/, /방치 보상/] },
  'zh-Hans': { forbid: [/抽卡/, /扭蛋/, /gacha/i, /ガチャ/], keywordOk: [/抽卡/], require: [/召唤/, /挂机奖励/] },
  'zh-Hant': { forbid: [/抽卡/, /扭蛋/, /轉蛋/, /gacha/i, /ガチャ/], keywordOk: [/抽卡/], require: [/召喚/, /掛機獎勵/] },
};
/** Opening lines of the description: the random-item disclosure and how to check the rates (UK ad rules, Korea, Taiwan: docs/STORE_COMPLIANCE.md C1/A1/B1). Each regex is the marker for that language. */
const DISCLOSURE_HEAD_CHARS = 200;
const DISCLOSURE = {
  ja: { disclosure: /\u30e9\u30f3\u30c0\u30e0[^\u3002]*\u8cfc\u5165/, ratesNote: /\u78ba\u7387[^\u3002]*\u516c\u5f0f\u30b5\u30a4\u30c8/ },
  'en-US': { disclosure: /random[- ]item purchases/i, ratesNote: /rates[^.]*official website/i },
  ko: { disclosure: /\ud655\ub960\ud615 \uc544\uc774\ud15c \ud3ec\ud568/, ratesNote: /\ud655\ub960[^.]*\uacf5\uc2dd \uc6f9\uc0ac\uc774\ud2b8/ },
  'zh-Hans': { disclosure: /\u968f\u673a\u9053\u5177/, ratesNote: /\u6982\u7387[^\u3002]*\u5b98\u65b9\u7f51\u7ad9/ },
  'zh-Hant': { disclosure: /\u96a8\u6a5f\u9053\u5177/, ratesNote: /\u6a5f\u7387[^\u3002]*\u5b98\u65b9\u7db2\u7ad9/ },
};
/** 英語・韓国語の本文に残ってはいけない文字。 */
function scriptProblem(locale, text) {
  if (locale === 'en-US' && ANY_JAPANESE.test(text.replace(/[★×–—·・「」『』]/g, ''))) return '日本語の文字が残っている';
  if (locale === 'ko' && (KANA.test(text) || KANJI.test(text))) return 'かな・漢字が残っている (韓国語はハングルで書く)';
  if ((locale === 'zh-Hans' || locale === 'zh-Hant') && KANA.test(text)) return 'かなが残っている';
  if (locale === 'ja' && HANGUL.test(text)) return 'ハングルが入っている';
  return null;
}

// ------------------------------------------------------------------------------------------------ 検査

/** @returns {Array<[string, string, string, string]>} [重さ, ファイル, 欄, 内容] */
function checkLocale(locale) {
  const file = `docs/store-listing/${locale}.md`;
  const problems = [];
  const rows = [];
  const full = path.join(dir, `${locale}.md`);
  if (!existsSync(full)) return { problems: [['ERROR', file, '-', 'ファイルがない']], rows, fields: new Map() };
  const fields = parseSections(readFileSync(full, 'utf8'), file, problems);
  const add = (level, key, msg) => problems.push([level, file, key, msg]);
  const terms = TERMS[locale];

  for (const [key, spec] of Object.entries(FIELDS)) {
    const text = fields.get(key);
    if (text === undefined) {
      if (spec.required) add('ERROR', key, '欄がない');
      continue;
    }
    const n = countOf(text);
    let limit = '';
    if (spec.maxChars !== undefined) {
      limit = `${n.chars}/${spec.maxChars} 字`;
      if (n.chars > spec.maxChars) add('ERROR', key, `${n.chars} 字で、上限 ${spec.maxChars} 字を超えている`);
    }
    if (spec.min !== undefined && n.chars < spec.min) add('ERROR', key, `${n.chars} 字で、下限 ${spec.min} 字に足りない`);
    if (text.trim() === '') add('ERROR', key, '空');
    if (text !== text.trim()) add('ERROR', key, '前後に空白・改行がある');
    if (key === 'keywords') {
      limit = `${n.bytes}/${spec.maxBytes} bytes (${n.chars} 字)`;
      if (n.bytes > spec.maxBytes) add('ERROR', key, `${n.bytes} bytes で、公式の上限 ${spec.maxBytes} bytes を超えている (字数なら ${n.chars} 字。字数で入る案は keywords_long へ)`);
    }
    if (key === 'keywords_long') limit = `${n.chars}/${spec.maxChars} 字 (${n.bytes} bytes。公式は bytes なので、ASC が字数で数えると分かるまで使わない)`;
    if (key === 'keywords' || key === 'keywords_long') {
      checkKeywords(key, text, fields, add);
      // 検索のための語 (ガチャ / 가챠 / 抽卡) は、キーワード欄にだけ入れてよい (ユーザーが 2026-12-18 に決めた)。説明文・名前には入れない
      for (const re of terms.forbid) if (!(terms.keywordOk || []).some((ok) => ok.source === re.source) && re.test(text)) add('ERROR', key, `使わない語 ${re} が入っている (docs/I18N.md 5 章)`);
    }
    if (spec.url) checkUrl(locale, key, text, add);
    rows.push([key, limit || `${n.chars} 字`]);
    if (key !== 'keywords' && key !== 'keywords_long' && !spec.url) checkText(locale, key, text, terms, add);
    if (key !== 'keywords' && key !== 'keywords_long' && !spec.url && key !== 'copyright') {
      for (const re of terms.forbid) if (re.test(text)) add('ERROR', key, `使わない語 ${re} が入っている (docs/I18N.md 5 章)`);
    }
  }
  // 説明には、用語集の語が入っていること
  const desc = fields.get('description');
  if (desc !== undefined) for (const re of terms.require) if (!re.test(desc)) add('WARN', 'description', `用語集の語 ${re} が説明に入っていない`);
  // 説明の冒頭 (「続きを読む」の前) に、ランダムアイテムの購入を含む旨と、確率の確かめ方 (英国の広告規制・韓国・台湾。docs/STORE_COMPLIANCE.md C1・A1・B1)
  if (desc !== undefined) {
    const head = desc.slice(0, DISCLOSURE_HEAD_CHARS);
    const need = DISCLOSURE[locale];
    if (!need.disclosure.test(head)) add('ERROR', 'description', `冒頭 ${DISCLOSURE_HEAD_CHARS} 字に「ランダムアイテムの購入を含む」の開示 ${need.disclosure} がない`);
    if (!need.ratesNote.test(head)) add('ERROR', 'description', `冒頭 ${DISCLOSURE_HEAD_CHARS} 字に「確率はゲーム内と公式サイトで確認できる」の一文 ${need.ratesNote} がない`);
  }

  // アプリ内課金
  for (const id of PRODUCT_IDS) {
    for (const [what, spec] of Object.entries(IAP)) {
      const key = `iap/${id}/${what}`;
      const text = fields.get(key);
      if (text === undefined) {
        add('ERROR', key, '欄がない');
        continue;
      }
      const n = countOf(text);
      rows.push([key, `${n.chars}/${spec.maxChars} 字`]);
      if (n.chars > spec.maxChars) add('ERROR', key, `${n.chars} 字で、上限 ${spec.maxChars} 字を超えている`);
      if (spec.min !== undefined && n.chars < spec.min) add('ERROR', key, `${n.chars} 字で、下限 ${spec.min} 字に足りない`);
      if (text !== text.trim() || text.trim() === '') add('ERROR', key, '空、または前後に空白・改行がある');
      if (what === 'name' && PRICE_IN_TEXT.test(text)) add('ERROR', key, '名前に値段・通貨が入っている');
      if (ABBREVIATED_NUMBER.test(text)) add('ERROR', key, `大きい数字を縮めている (${ABBREVIATED_NUMBER.exec(text)[0]})`);
      if (OTHER_NAMES.test(text) || SUPERLATIVE.test(text)) add('ERROR', key, '他社名・誇大な表現');
      const sp = scriptProblem(locale, text);
      if (sp) add('ERROR', key, sp);
      for (const re of terms.forbid) if (re.test(text)) add('ERROR', key, `使わない語 ${re} が入っている`);
    }
  }
  for (const key of fields.keys()) {
    const m = /^iap\/([^/]+)\/(name|description)$/.exec(key);
    const known = key in FIELDS || (m && PRODUCT_IDS.includes(m[1]));
    if (!known) add('WARN', key, '知らない欄 (検査していない)');
  }
  checkIapAgainstGame(locale, fields, add);
  return { problems, rows, fields };
}

function checkText(locale, key, text, terms, add) {
  // (著作権表記は、運営者の名前が入る 1 つの欄: どの言語の文字でもよい)
  const sp = key === 'copyright' ? null : scriptProblem(locale, text);
  if (sp) add('ERROR', key, sp);
  const big = ABBREVIATED_NUMBER.exec(text);
  if (big) add('ERROR', key, `大きい数字を縮めている (${big[0]})`);
  const sup = SUPERLATIVE.exec(text);
  if (sup) add('ERROR', key, `誇大な表現の疑い (${sup[0].trim()})`);
  const other = OTHER_NAMES.exec(text);
  if (other) add('ERROR', key, `他社・他作品の名前 (${other[0]})`);
  if (/\{SITE_ORIGIN\}|【|\[Operator/.test(text) && key !== 'copyright') add('WARN', key, '未記入の欄 (【】・{SITE_ORIGIN}) が残っている');
  if (key === 'copyright' && /【|\[Operator/.test(text)) add('WARN', key, '運営者名が未記入 (【運営者名】)');
}

function checkKeywords(key, text, fields, add) {
  if (/\s/.test(text)) add('ERROR', key, '空白・改行が入っている (カンマ区切り・空白なし)');
  const words = text.split(',');
  if (words.some((w) => w === '')) add('ERROR', key, '空の語がある (カンマの連続・先頭・末尾)');
  const seen = new Set();
  for (const w of words) {
    const lw = w.toLowerCase();
    if (seen.has(lw)) add('ERROR', key, `同じ語が 2 回ある (${w})`);
    seen.add(lw);
    if ([...w].length <= 2) add('WARN', key, `「${w}」は 2 文字以下 (公式は「2 文字より長い」。CJK で効くか未確認)`);
    if (OTHER_NAMES.test(w)) add('ERROR', key, `他社・他作品の名前 (${w})`);
  }
  // 名前・サブタイトルと重複しないこと (どちらも検索の対象になる)
  const against = [fields.get('name') ?? '', fields.get('subtitle') ?? ''].join(' ').toLowerCase();
  for (const w of words) {
    if (w && against.includes(w.toLowerCase())) add('WARN', key, `「${w}」は名前かサブタイトルにもある (重複)`);
  }
  if (ABBREVIATED_NUMBER.test(text)) add('ERROR', key, '大きい数字を縮めている');
}

function checkUrl(locale, key, text, add) {
  const folder = SITE_FOLDER[locale];
  const want = { support_url: `{SITE_ORIGIN}/${folder}/support/`, marketing_url: `{SITE_ORIGIN}/${folder}/`, privacy_url: `{SITE_ORIGIN}/${folder}/privacy/` }[key];
  if (!/^(?:\{SITE_ORIGIN\}|https:\/\/)\S*$/.test(text)) add('ERROR', key, 'URL は {SITE_ORIGIN}/… か https://… で、プロトコルまで書く (公式)');
  else if (want && text !== want) add('WARN', key, `決めた形は ${want}`);
  if (/\s/.test(text)) add('ERROR', key, 'URL に空白がある');
}

/** アプリ内課金の名前が、ゲーム内のショップの名前と同じか (ja は data/shop.ts、他は i18n/data/shop*.ts)。魔晶石は「名前 ×数」。 */
function checkIapAgainstGame(locale, fields, add) {
  const src = {
    ja: ['src/game/data/shop.ts', 'src/game/data/premium.ts'],
    'en-US': ['src/game/i18n/data/shopEn.ts'],
    ko: ['src/game/i18n/data/shopKo.ts'],
    'zh-Hans': ['src/game/i18n/data/shopZhHans.ts'],
    'zh-Hant': ['src/game/i18n/data/shopZhHant.ts'],
  }[locale];
  const files = src.map((f) => path.join(root, f));
  if (!files.every(existsSync)) return;
  const text = files.map((f) => readFileSync(f, 'utf8')).join('\n');
  const q = `(?:'((?:[^'\\\\]|\\\\.)*)'|"((?:[^"\\\\]|\\\\.)*)")`;
  const nameOf = (id) => {
    const re =
      locale === 'ja'
        ? new RegExp(`id:\\s*'${id}',\\s*name:\\s*${q}`)
        : new RegExp(`['"]?${id}['"]?:\\s*\\{\\s*name:\\s*${q}`);
    const m = re.exec(text);
    return m ? (m[1] ?? m[2]) : undefined;
  };
  const passName = locale === 'ja' ? (/productId: 'premium-pass',\s*name: '([^']*)'/.exec(text) ?? [])[1] : (/pass:\s*\{\s*name:\s*'([^']*)'/.exec(text) ?? [])[1];
  for (const id of PRODUCT_IDS) {
    const key = `iap/${id}/name`;
    const got = fields.get(key);
    if (got === undefined) continue;
    let base = id === 'premium-pass' ? passName : nameOf(id);
    if (base === undefined) {
      add('WARN', key, 'ゲーム内の名前をソースから読めなかった (突き合わせていない)');
      continue;
    }
    const want = id in GEM_AMOUNTS ? `${base} ×${GEM_AMOUNTS[id].toLocaleString('en-US')}` : base;
    if (got !== want) add('ERROR', key, `ゲーム内のショップの名前と違う: 「${got}」 / ゲーム内「${want}」`);
  }
}

/** 審査用メモ (英語)。 */
function checkReviewNotes() {
  const file = 'docs/store-listing/review-notes.md';
  const problems = [];
  const full = path.join(dir, 'review-notes.md');
  if (!existsSync(full)) return { problems: [['ERROR', file, '-', 'ファイルがない']], rows: [] };
  const fields = parseSections(readFileSync(full, 'utf8'), file, problems);
  const text = fields.get('notes');
  const rows = [];
  if (text === undefined) {
    problems.push(['ERROR', file, 'notes', '欄がない']);
    return { problems, rows };
  }
  const n = countOf(text);
  rows.push(['notes', `${n.bytes}/${REVIEW_NOTES_MAX_BYTES} bytes (${n.chars} 字)`]);
  if (n.bytes > REVIEW_NOTES_MAX_BYTES) problems.push(['ERROR', file, 'notes', `${n.bytes} bytes で、公式の上限 ${REVIEW_NOTES_MAX_BYTES} bytes を超えている`]);
  if (ANY_JAPANESE.test(text.replace(/[★×–—·]/g, ''))) problems.push(['ERROR', file, 'notes', '英語で書く欄に日本語が入っている']);
  if (/\{SITE_ORIGIN\}|\[TODO|【/.test(text)) problems.push(['WARN', file, 'notes', '未記入の印 ({SITE_ORIGIN} / [TODO) が残っている (実装済みの機能から、1 つずつ外す)']);
  if (/gacha/i.test(text)) problems.push(['ERROR', file, 'notes', '"gacha" は使わない (Summon)']);
  return { problems, rows };
}

// ------------------------------------------------------------------------------------------------ 出力

const args = process.argv.slice(2);
const opt = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const only = opt('locale');
const printLocale = opt('print');
const strict = args.includes('--strict');
const targets = only ? [only] : printLocale ? [printLocale] : LOCALES;
if (targets.some((l) => !LOCALES.includes(l))) {
  console.error(`知らないロケール: ${targets.join(',')} (使えるのは ${LOCALES.join(' ')})`);
  process.exit(2);
}

let errors = 0;
let warns = 0;
const report = (problems) => {
  for (const [level, file, key, msg] of problems) {
    if (level === 'ERROR' || (strict && level === 'WARN')) errors++;
    else warns++;
    console.log(`  ${level === 'ERROR' ? 'ERROR' : 'WARN '} ${file} [${key}] ${msg}`);
  }
};

for (const locale of targets) {
  const { problems, rows, fields } = checkLocale(locale);
  console.log(`\n== ${locale} ==`);
  for (const [key, limit] of rows.filter(([k]) => !k.startsWith('iap/'))) console.log(`  ${key.padEnd(18)} ${limit}`);
  const iap = rows.filter(([k]) => k.startsWith('iap/'));
  const iapOver = iap.filter(([k]) => problems.some(([, , pk]) => pk === k)).length;
  console.log(`  アプリ内課金 ${iap.length} 欄 (名前・説明)  問題のある欄 ${iapOver}`);
  report(problems);
  if (printLocale) {
    console.log('\n--------- 貼る文字 ---------');
    for (const [key, value] of fields) {
      console.log(`\n## ${key}\n${value.replaceAll('{SITE_ORIGIN}', SITE_ORIGIN)}`);
    }
  }
}
if (!only && !printLocale) {
  const { problems, rows } = checkReviewNotes();
  console.log('\n== 審査用メモ (review-notes.md) ==');
  for (const [key, limit] of rows) console.log(`  ${key.padEnd(18)} ${limit}`);
  report(problems);
  // 5 言語の著作権表記は同じ文字 (App Store Connect では、バージョンに 1 つ)
  const copyrights = new Set(LOCALES.map((l) => checkLocale(l).fields.get('copyright')).filter((c) => c !== undefined));
  if (copyrights.size > 1) {
    console.log('  ERROR 著作権表記 (copyright) が言語ごとに違う: 1 つにそろえる');
    errors++;
  }
}
console.log(`\n${errors ? 'NG' : 'OK'}: ERROR ${errors}${strict ? ' (--strict: WARN も数える)' : ''}、WARN ${warns}`);
process.exit(errors ? 1 : 0);
