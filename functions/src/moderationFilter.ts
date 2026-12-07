// ※ 写し: src/game/moderation/filter.ts から、`node tools/moderation/sync.mjs` が作ったファイル。直接は直さない (元を直して、もう一度写す)。
/**
 * 禁止語の検査 (docs/MODERATION.md)。ユーザーが書く文字 (同盟チャット・プレイヤー名・同盟名・説明・ランキングの名前) に、
 * 運営が決めた語が入っているかを調べる。
 *
 * ※ このファイルは、ゲームと Cloud Functions で同じものを使う。functions/ は別のパッケージなので、ゲーム側のファイルを import
 *   できず、`functions/src/moderationFilter.ts` に、**先頭のコメントだけが違う写し**を置いている。直したら、
 *   `node tools/moderation/sync.mjs` で写す (`node tools/tests/run.mjs moderation` が、一致するかを見る)。
 *   この中では、何も import しない (どちらの tsconfig でも、そのまま通ること)。
 *
 * 照合のしかた:
 *   - 日本語・韓国語・中国語 (ja / ko / zh の語): 文字列を NFKC にそろえ、小文字にし、カタカナをひらがなにして、空白・記号・
 *     結合文字を取り除いたもの (`squash`) の中に、語 (同じ形にしたもの) が**含まれるか**。単語の切れ目が無い言語なので、部分一致。
 *     ただし韓国語は単語を空白で区切るので、短い語 (2字以下) は、空白を1つ残した形 (`spaced`) で見る
 *     (空白を取ると、「김 씨 발표」が「씨발」に当たるような、語をまたいだ誤爆が起きるため)。
 *   - 英語 (en の語): **単語の切れ目を見る**。文字と数字のまとまり (token) ごとに、語と同じ (または、s / ed / ing などを足した形) か。
 *     "class" は "ass" に当たらない。"f u c k" や "f.u.c.k" のように1字ずつ区切ったものと、"sh1t" "a55" のような数字に
 *     替えたもの (数字だけのまとまりは除く: "455" は当たらない) も見る。2語以上の句 ("kill yourself") は、続いた token として見る。
 *   - 当たったら、どの言語の、どの語かを返す。名前を置き換えるときの言葉は、これで決める (`defaultNameFor`)。
 */

export type WordLanguage = 'ja' | 'en' | 'ko' | 'zh';
export const WORD_LANGUAGES: readonly WordLanguage[] = ['ja', 'en', 'ko', 'zh'];
export type WordLists = Record<WordLanguage, string[]>;

export interface FilterHit {
  language: WordLanguage;
  /** 一覧にあった、そのままの形の語。 */
  word: string;
}

/** 1つの言語の一覧の、語の数と1語の長さの上限 (運営が入力を間違えても、検査が重くならないように)。 */
export const MAX_WORDS_PER_LANGUAGE = 5000;
export const MAX_WORD_LENGTH = 40;

export const emptyWordLists = (): WordLists => ({ ja: [], en: [], ko: [], zh: [] });

/** `config/moderation` の `words` (または、同じ形のもの) を、一覧にする。形が違う所は、空として読む。 */
export function parseWordLists(raw: unknown): WordLists {
  const lists = emptyWordLists();
  if (!raw || typeof raw !== 'object') return lists;
  for (const language of WORD_LANGUAGES) {
    const value = (raw as Record<string, unknown>)[language];
    if (!Array.isArray(value)) continue;
    const seen = new Set<string>();
    for (const item of value) {
      if (typeof item !== 'string') continue;
      const word = item.trim();
      if (!word || word.length > MAX_WORD_LENGTH || seen.has(word)) continue;
      seen.add(word);
      lists[language].push(word);
      if (lists[language].length >= MAX_WORDS_PER_LANGUAGE) break;
    }
  }
  return lists;
}

// ---------------------------------------------------------------------------------------------- 正規化

const KATAKANA = /[ァ-ヶ]/g;
// 空白・記号・句読点・制御文字・書式文字・結合文字 (濁点だけ浮いたもの・"f̶u̶c̶k̶" のような飾り)
const STRIP = /[\p{Z}\p{P}\p{S}\p{C}\p{M}]/gu;

const STRIP_KEEP_SPACE = /[\p{P}\p{S}\p{C}\p{M}]/gu;

function unify(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(KATAKANA, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

/** NFKC・小文字・カタカナ→ひらがな、のあと、空白・記号などを取り除いた文字列 (日本語・中国語と、韓国語の長い語の、部分一致に使う)。 */
export function squash(text: string): string {
  return unify(text).replace(STRIP, '');
}

/** `squash` と同じだが、語の間の空白は、1つ残す (韓国語の短い語の照合に使う)。 */
export function spaced(text: string): string {
  return unify(text).replace(/[\s\p{Z}]+/gu, ' ').replace(STRIP_KEEP_SPACE, '').trim();
}

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's', '!': 'i' };
const SUFFIXES = ['', 's', 'es', 'd', 'ed', 'er', 'ers', 'ing', 'y', 'ty'];

function tokenize(base: string, leet: boolean): string[] {
  let text = base;
  if (leet) {
    // 文字と数字・記号が混ざったまとまりだけを、読み替える (数字だけの "455" は、そのまま)
    text = text.replace(/[a-z0-9@$!]+/g, (run) => (/[a-z]/.test(run) && /[0-9@$!]/.test(run) ? run.replace(/[0-9@$!]/g, (c) => LEET[c] ?? c) : run));
  }
  const tokens = text.replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  // "f u c k" のように、1字ずつ区切られた並び (3つ以上) は、つなげたものも見る
  const out = [...tokens];
  let run = '';
  const flush = (): void => {
    if (run.length >= 3) out.push(run);
    run = '';
  };
  for (const token of tokens) {
    if (token.length === 1 && /[a-z]/.test(token)) run += token;
    else flush();
  }
  flush();
  return out;
}

/** 英語の検査に使う、token の並び (そのまま / 数字を文字に読み替えたもの) の2通り。 */
function latinTokenSets(text: string): string[][] {
  const base = text.normalize('NFKC').toLowerCase().replace(/\p{M}/gu, '');
  const plain = tokenize(base, false);
  const leet = tokenize(base, true);
  return leet.join(' ') === plain.join(' ') ? [plain] : [plain, leet];
}

function tokenMatches(token: string, word: string, last: boolean): boolean {
  if (token === word) return true;
  if (!last || !token.startsWith(word)) return false;
  return SUFFIXES.includes(token.slice(word.length));
}

function phraseMatches(tokens: string[], phrase: string[]): boolean {
  for (let i = 0; i + phrase.length <= tokens.length; i++) {
    let all = true;
    for (let j = 0; j < phrase.length; j++) {
      if (!tokenMatches(tokens[i + j], phrase[j], j === phrase.length - 1)) {
        all = false;
        break;
      }
    }
    if (all) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------------------------- 照合

export interface Matcher {
  /** 最初に当たった語 (なければ null)。 */
  find(text: string): FilterHit | null;
}

/** 一覧から、照合器を作る (語の正規化は、ここで1回だけ)。一覧を替えたら、作り直す。 */
export function createMatcher(lists: WordLists): Matcher {
  const cjk: { language: WordLanguage; word: string; key: string; short: boolean }[] = [];
  for (const language of ['ja', 'ko', 'zh'] as const) {
    for (const word of lists[language]) {
      const key = squash(word);
      if (key) cjk.push({ language, word, key, short: language === 'ko' && Array.from(key).length <= 2 });
    }
  }
  const latin: { word: string; phrase: string[] }[] = [];
  for (const word of lists.en) {
    const phrase = word.normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
    if (phrase.length > 0) latin.push({ word, phrase });
  }
  return {
    find(text: string): FilterHit | null {
      if (!text) return null;
      const squashed = squash(text);
      const withSpaces = cjk.some((e) => e.short) ? spaced(text) : '';
      if (squashed) for (const entry of cjk) if ((entry.short ? withSpaces : squashed).includes(entry.key)) return { language: entry.language, word: entry.word };
      if (latin.length > 0) {
        for (const tokens of latinTokenSets(text)) {
          for (const entry of latin) if (phraseMatches(tokens, entry.phrase)) return { language: 'en', word: entry.word };
        }
      }
      return null;
    },
  };
}

/** 一度きりの照合 (たくさん調べるときは、`createMatcher` を使い回す)。 */
export function findBannedWord(text: string, lists: WordLists): FilterHit | null {
  return createMatcher(lists).find(text);
}

export function containsBannedWord(text: string, lists: WordLists): boolean {
  return findBannedWord(text, lists) !== null;
}

// ---------------------------------------------------------------------------------------------- 置き換える名前

/** 名前を置き換えるときの、言語ごとの頭の言葉 (ゲームの `sys.defaultPlayerName` と同じ)。 */
export const DEFAULT_NAME_STEM: Record<WordLanguage, string> = { ja: 'プレイヤー', en: 'Player', ko: '플레이어', zh: '玩家' };

/** 名前に禁止語があったときの、置き換えの名前 ("Player4821")。`seed` は 0 以上の整数 (下4桁を使う)。24字に収まる。 */
export function defaultNameFor(language: WordLanguage, seed: number): string {
  const n = Math.abs(Math.floor(Number.isFinite(seed) ? seed : 0)) % 10000;
  return `${DEFAULT_NAME_STEM[language]}${String(n).padStart(4, '0')}`;
}
