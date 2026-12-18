// ストア用スクリーンショットの「撮影」: 実際のゲームを開発サーバーで動かし、ヘッドレス Chrome で 5 言語 x 6 画面を撮る。
//
//   node tools/store/capture.mjs                    全言語・全画面
//   node tools/store/capture.mjs --lang ja,en       言語を絞る
//   node tools/store/capture.mjs --shot home,battle 画面を絞る (SHOTS の id の頭: home hero summon battle village roster)
//
// 出力: <storeRoot>/raw/<lang>/NN_name.png (720x1280 のキャンバスを deviceScaleFactor 2 で撮ったまま = 1440x2560)。
// 画面は偽造しない。進んだセーブ (make_save.ts: ゲームのコードで作る) を入れて、ゲームの画面をそのまま撮る。
// 見て回る用に、開いたままの開発サーバーと Chrome へつなぐこともできる: STORE_WS=<Chrome の ws アドレス> STORE_URL=<開発サーバーの URL>。
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { LANGS, rawDir, loadPuppeteer, launchChrome, startDevServer, sleep } from './lib.mjs';
import { buildSave } from './save.mjs';
import { openGame, goScene, tap, shot } from './page.mjs';

/** ゲームの時計の「いま」: 毎回同じ日にする (開催中のガチャ・イベントがその日のものになる)。ブラウザ側は ?date= で同じ日の昼から進む。 */
export const GAME_DATE = '2026-12-07';
const NOW_MS = new Date(`${GAME_DATE}T12:00:00`).getTime();

const argv = process.argv.slice(2);
const flag = (name) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const langs = (flag('lang') ?? LANGS.join(',')).split(',').filter((l) => LANGS.includes(l));
const only = flag('shot')?.split(',');

const log = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);

/** 止めた時間を戻す。 */
const thaw = (page) => page.evaluate(() => window.__game.loop.wake());

/** 撮る画面の一覧: id はファイル名の元。run は page を受け取り、撮る直前の状態まで進めて、撮影する関数を呼ぶ。 */
const SHOTS = [
  {
    id: '01_home',
    async run(page, snap) {
      // 起動した画面 (ホーム) のまま。入場アニメーションが終わるのを待つ。
      await sleep(5000);
      await snap();
    },
  },
  {
    id: '02_hero',
    async run(page, snap) {
      // キャラ詳細: 持っているキャラ (store-2 = ファイ) の大きな絵
      await goScene(page, 'HeroDetail', { heroId: 'store-2', from: 'Home' });
      await sleep(5000);
      await snap();
    },
  },
  {
    id: '03_summon',
    async run(page, snap) {
      // 召喚の結果: 特設ガチャ (天井の手前にしてあるので、1 体目は ★5 以上) の 10 連を、ゲームの普通の手順で引く
      await goScene(page, 'Gacha', {});
      await sleep(3000);
      const pos = await page.evaluate(async () => {
        const m = await import('/src/game/data/gachaBanners.ts');
        const idx = m.getActiveGachaBanners().findIndex((b) => b.id === 'special');
        const scene = window.__game.scene.getScenes(true)[0];
        const card = scene.scroll.content.list[1 + idx];
        scene.scroll.scrollTo(card.y - 8);
        await new Promise((r) => setTimeout(r, 800));
        const buttons = card.list.filter((o) => o.constructor.name === 'Button');
        const maxY = Math.max(...buttons.map((b) => b.y));
        const ten = buttons.filter((b) => b.y === maxY).sort((a, b) => b.x - a.x)[0];
        const mt = ten.getWorldTransformMatrix();
        return { x: mt.tx, y: mt.ty };
      });
      await page.evaluate(() => window.__seedRandom(12345));
      await tap(page, pos.x, pos.y); // 10連ガチャ
      await sleep(1500);
      await tap(page, 360, 1010); // 魔晶石の山をタップ (ドラッグでもよい) → 魔法陣へ
      for (let i = 0; i < 90; i++) {
        await sleep(1000);
        const st = await page.evaluate(() => {
          const g = window.__game.scene.getScene('Gacha');
          return { pulling: g.pulling, modal: !!g.modal };
        });
        if (!st.pulling && st.modal) break;
        if (i >= 4 && i % 2 === 0) await tap(page, 360, 640); // 演出ムービーは、タップでスキップ
        if (i === 89) throw new Error('召喚の結果が出ませんでした');
      }
      // 10 枚のカードが出そろうのを待つ
      for (let k = 0; k < 120; k++) {
        const n = await page.evaluate(() => {
          const g = window.__game.scene.getScene('Gacha');
          const cards = g.modal.container.list.filter((o) => o.constructor.name === 'HeroCard');
          return { total: cards.length, done: cards.filter((c) => c.scale >= 0.999).length };
        });
        if (n.total >= 10 && n.done >= 10) break;
        await sleep(500);
      }
      await sleep(2500);
      await page.evaluate(() => window.__unseedRandom());
      await snap();
    },
  },
  {
    id: '04_battle',
    async run(page, snap) {
      // 戦闘中: 本編の 75 面 (蒼氷の山嶺 第15層) を、編成のまま戦わせる。戦闘は十数秒で終わり、ヒット演出の白い塗りつぶし (setTintFill) が
      // 写ると台無しなので、ゲームの描画の 1 コマごとに調べ、条件が揃ったそのコマで時間を止める (外から様子見すると、低い fps ではすり抜ける)。
      // 条件: 塗りつぶし中の絵がない / ダメージ数字が 3 つ以上出ていて、どれも 6 桁以下 / 敵が 3 体以上立っている / 味方は 5 人とも立っている / 敵のだれかが傷ついている。
      let found = false;
      for (let attempt = 1; attempt <= 5 && !found; attempt++) {
        await page.evaluate(() => {
          // 前の回の見張りを外す
          const old = window.__battleShot;
          if (old) old.scene.events.off('postupdate', old.hook);
          window.__battleShot = undefined;
        });
        await goScene(page, 'Battle', { stageIndex: 74 });
        // 新しい戦闘が始まる (まだ終わっていない) のを待つ
        for (let i = 0; i < 100; i++) {
          const ready = await page.evaluate(() => {
            const scene = window.__game.scene.getScene('Battle');
            return !!scene && !!scene.engine && !scene.engine.isOver() && scene.views.size >= 10;
          });
          if (ready) break;
          await sleep(200);
        }
        await page.evaluate(() => {
          const scene = window.__game.scene.getScene('Battle');
          const state = { frozen: false, scene, hook: null };
          state.hook = () => {
            if (state.frozen || !scene.engine || scene.engine.isOver()) return;
            const views = [...scene.views.values()];
            if (views.some((v) => v.sprite.active && v.sprite.isTinted)) return;
            const digits = scene.children.list.filter((o) => o.type === 'Text' && o.depth === 1000 && o.visible && /^[0-9,]+$/.test(o.text));
            // ★6 の全体攻撃の数字は 7 桁〜10 桁にもなって、画面いっぱいに出る (ふつうの攻撃は 3 桁)。それが出ているコマは避ける
            const popups = digits.some((o) => o.alpha > 0.02 && o.text.length > 7) ? 0 : digits.filter((o) => o.alpha > 0.7).length;
            const standing = (isPlayer) => views.filter((v) => v.unit.isPlayer === isPlayer && v.unit.alive && v.sprite.active && v.sprite.alpha > 0.95).length;
            const hurt = views.some((v) => !v.unit.isPlayer && v.unit.alive && v.unit.hp.lt(v.unit.maxHp));
            if (popups >= 3 && standing(false) >= 3 && standing(true) >= 5 && hurt) {
              state.frozen = true;
              window.__game.loop.sleep();
            }
          };
          scene.events.on('postupdate', state.hook);
          window.__battleShot = state;
        });
        for (let i = 0; i < 300; i++) {
          const st = await page.evaluate(() => {
            const scene = window.__game.scene.getScene('Battle');
            return { frozen: window.__battleShot.frozen, over: !scene || !scene.engine || scene.engine.isOver() };
          });
          if (st.frozen) {
            found = true;
            break;
          }
          if (st.over) break;
          await sleep(150);
        }
        if (!found) log(`  (戦闘: ${attempt} 回目は条件が揃わず終わったので、やり直します)`);
      }
      if (!found) throw new Error('戦闘中の絵が撮れませんでした (条件が揃わない)');
      await sleep(600);
      await snap();
      await thaw(page);
    },
  },
  {
    id: '05_village',
    async run(page, snap) {
      // 村: 全体が見えるところまで、ホイールで 2 段引く
      await goScene(page, 'Village', {});
      await sleep(4000);
      await page.mouse.move(360, 560);
      for (let i = 0; i < 2; i++) {
        await page.mouse.wheel({ deltaY: 120 });
        await sleep(700);
      }
      await sleep(2500);
      await snap();
    },
  },
  {
    id: '06_roster',
    async run(page, snap) {
      // 編成: 前衛 3・後衛 2 のデッキと、持っているキャラの一覧
      await goScene(page, 'Roster', {});
      await sleep(5000);
      await snap();
    },
  },
];

async function main() {
  const wanted = SHOTS.filter((s) => !only || only.some((o) => s.id.includes(o)));
  const puppeteer = loadPuppeteer();
  let server = null;
  let browser;
  let baseUrl = process.env.STORE_URL;
  if (process.env.STORE_WS) {
    browser = await puppeteer.connect({ browserWSEndpoint: process.env.STORE_WS, defaultViewport: null, protocolTimeout: 900_000 });
    log('開いたままの Chrome につなぎました');
  } else {
    server = await startDevServer({ port: Number(process.env.STORE_PORT ?? 5311) });
    baseUrl = server.url;
    browser = await launchChrome(puppeteer);
    log('開発サーバー', baseUrl, 'と Chrome を起動しました');
  }
  const cleanup = async () => {
    try {
      if (process.env.STORE_WS) browser.disconnect();
      else await browser.close();
    } catch {
      // (すでに閉じている)
    }
    if (server) await server.close();
  };
  process.on('SIGINT', () => void cleanup().then(() => process.exit(130)));
  try {
    for (const lang of langs) {
      const saveJson = await buildSave(lang, NOW_MS);
      log(`[${lang}] セーブを作りました (${Math.round(saveJson.length / 1024)} KB)。ゲームを開きます`);
      const page = await openGame(browser, baseUrl, { lang, saveJson, date: GAME_DATE, log });
      mkdirSync(path.join(rawDir, lang), { recursive: true });
      try {
        for (const s of wanted) {
          const file = path.join(rawDir, lang, `${s.id}.png`);
          await s.run(page, () => shot(page, file));
          log(`[${lang}] ${s.id}`);
        }
      } finally {
        await page.close();
      }
    }
  } finally {
    await cleanup();
  }
  log('撮影が終わりました:', rawDir);
}

await main();
process.exit(0);
