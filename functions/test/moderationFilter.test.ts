/**
 * 禁止語フィルタ (エミュレーター不要。 実行: cd functions && npm test)。
 * フィルタ本体は、ゲーム側 (src/game/moderation/filter.ts) の写し (src/moderationFilter.ts)。ここでは、写しが、
 * 命中する・誤爆しない・正規化する・一覧の読み込みに強い・置き換えの名前が収まる、ことを見る。
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createMatcher, defaultNameFor, findBannedWord, parseWordLists, squash, spaced, WORD_LANGUAGES, type WordLists } from '../src/moderationFilter';
import { INITIAL_WORDS } from '../src/moderationWords';
import { memberEventMessage, powerDelta } from '../src/memberEvents';
import { allianceNameFor, nameKey, seedOf } from '../src/moderation';

const matcher = createMatcher(INITIAL_WORDS);
const hit = (text: string) => matcher.find(text);

describe('命中する', () => {
  test('日本語・英語・韓国語・中国語', () => {
    assert.equal(hit('お前なんか死ねよ')?.language, 'ja');
    assert.equal(hit('You are a FUCKING idiot')?.language, 'en');
    assert.equal(hit('이 씨발 뭐야')?.language, 'ko');
    assert.equal(hit('你这个傻逼')?.language, 'zh');
    assert.equal(hit('你這個賤人')?.language, 'zh');
  });
  test('英語の活用 (s / ed / ing)', () => {
    assert.ok(hit('bitches'));
    assert.ok(hit('he raped'));
    assert.ok(hit('shitty game'));
  });
  test('2語の句は、続いた token として', () => {
    assert.equal(hit('please kill yourself')?.word, 'kill yourself');
    assert.equal(hit('kill the boss'), null);
  });
});

describe('誤爆しない', () => {
  const clean = ['class', 'pass the assassin', 'Scunthorpe', 'cocktail', 'peacock', 'rapeseed', 'Maine Coon', 'bastard sword', '455', 'Lv.100 ボス', 'Player1234', 'プレイヤー1234', 'シネマ', 'フェラーリ', 'ファックス', 'ばかり', 'ホームラン', '김 씨 발표', '그러니 미안', '시발점', '妈妈的', '去死海', 'こんにちは'];
  for (const text of clean) {
    test(JSON.stringify(text), () => assert.equal(hit(text), null));
  }
});

describe('正規化', () => {
  test('全角・大文字・記号・空白', () => {
    assert.ok(hit('ｆｕｃｋ'), '全角');
    assert.ok(hit('FuCk'), '大文字');
    assert.ok(hit('f.u.c.k'), '記号で区切る');
    assert.ok(hit('f u c k'), '1字ずつ空白で区切る');
    assert.ok(hit('傻 逼'), '中国語の間の空白');
    assert.ok(hit('씨.발'), '韓国語の間の記号');
  });
  test('カタカナとひらがなは、同じ (一覧がカタカナ・ひらがなのどちらでも)', () => {
    assert.ok(hit('セックス'));
    assert.ok(hit('せっくす'));
    assert.ok(hit('ﾚｲﾌﾟ'), '半角カタカナ');
    assert.ok(hit('くそ野郎'));
    assert.ok(hit('クソやろう'));
  });
  test('数字に替えた綴り (文字が混ざったときだけ)', () => {
    assert.ok(hit('sh1t'));
    assert.ok(hit('b1tch'));
    assert.equal(hit('455'), null, '数字だけは、読み替えない');
  });
  test('韓国語の短い語は、語をまたがない (空白を取ると誤爆するため)', () => {
    assert.equal(hit('김 씨 발표'), null);
    assert.ok(hit('씨발'));
  });
});

describe('squash / spaced', () => {
  test('squash は、空白・記号・結合文字を取る', () => {
    assert.equal(squash('Ｆ ｕ.c-k！'), 'fuck');
    assert.equal(squash('ヴィ'), squash('ゔぃ'));
  });
  test('spaced は、空白を1つに畳んで残す', () => {
    assert.equal(spaced('씨   발!!'), '씨 발');
  });
});

describe('parseWordLists', () => {
  test('壊れた入力は、空の一覧', () => {
    for (const raw of [null, undefined, 5, 'x', [], { ja: 'x' }, { ja: [1, null, {}] }]) {
      const lists = parseWordLists(raw);
      for (const language of WORD_LANGUAGES) assert.deepEqual(lists[language], []);
    }
  });
  test('空白だけ・長すぎる・重複は捨てる。前後の空白は取る', () => {
    const lists = parseWordLists({ ja: [' 死ね ', '', '  ', 'x'.repeat(41), '死ね'], en: ['ok'] });
    assert.deepEqual(lists.ja, ['死ね']);
    assert.deepEqual(lists.en, ['ok']);
  });
  test('運営の一覧だけで照合できる (初期値は混ざらない)', () => {
    const only: WordLists = parseWordLists({ en: ['banana'] });
    assert.equal(findBannedWord('fuck', only), null);
    assert.equal(findBannedWord('a banana split', only)?.word, 'banana');
  });
});

describe('置き換えの名前', () => {
  test('どの言語も、24字以内で、禁止語に当たらない', () => {
    for (const language of WORD_LANGUAGES) {
      for (const seed of [0, 1, 9999, 10000, 123456789, -5, NaN]) {
        const name = defaultNameFor(language, seed);
        assert.ok(Array.from(name).length <= 24, name);
        assert.equal(hit(name), null, name);
      }
    }
    assert.equal(defaultNameFor('en', 4821), 'Player4821');
    assert.equal(defaultNameFor('ja', 7), 'プレイヤー0007');
  });
  test('同盟名の置き換えは、10字以内で、禁止語に当たらない', () => {
    for (const language of WORD_LANGUAGES) {
      const name = allianceNameFor(language, 31337);
      assert.ok(Array.from(name).length <= 10, name);
      assert.equal(hit(name), null, name);
    }
  });
  test('seedOf は、同じ入力で同じ数。nameKey は、ゲームの nameKey() と同じ形', () => {
    assert.equal(seedOf('abc'), seedOf('abc'));
    assert.notEqual(seedOf('abc'), seedOf('abd'));
    assert.equal(nameKey('  Ａbc/D '), 'abc_d');
  });
});

describe('初期の語の一覧', () => {
  test('どの語も、自分自身に当たる。日常の文には当たらない', () => {
    for (const language of WORD_LANGUAGES) {
      assert.ok(INITIAL_WORDS[language].length >= 40, `${language} は 40語以上`);
      for (const word of INITIAL_WORDS[language]) assert.ok(matcher.find(word), `${language}: ${word}`);
    }
    for (const text of ['今日はいい天気ですね', 'ボスを倒しました', 'Let us beat the raid boss together', '같이 레이드 가요', '一起打首领吧']) assert.equal(hit(text), null, text);
  });
});

describe('メンバーの出入り (memberEventMessage / powerDelta)', () => {
  test('加わった・離れた', () => {
    assert.equal(memberEventMessage(undefined, { name: 'リン' }), 'リンさんが、同盟に加わりました。');
    assert.equal(memberEventMessage({ name: 'リン' }, undefined), 'リンさんが、同盟を離れました。');
    assert.equal(memberEventMessage({ name: 'リン' }, { name: 'リン' }), null);
  });
  test('アカウントの削除による削除は、メッセージを出さない (名前を残さない)', () => {
    assert.equal(memberEventMessage({ name: '', accountDeleted: true }, undefined), null);
  });
  test('総合力の差', () => {
    assert.equal(powerDelta({ power: 100 }, { power: 130 }), 30);
    assert.equal(powerDelta({ power: 100 }, undefined), -100);
    assert.equal(powerDelta(undefined, { power: 50 }), 50);
  });
});
