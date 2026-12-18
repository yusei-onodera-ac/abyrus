// ゲームのページを開いて、画面を行き来するための部品 (capture.mjs と、手で見て回るとき用)。
import { sleep } from './lib.mjs';

export const VIEW = { width: 720, height: 1280 };

/** ページが読み込まれる前に差し込む部品:
 *  - Vite の HMR の WebSocket を止める (画面の勝手なリロード対策)
 *  - Phaser.Game を包んで、できたゲームを window.__game に置く (Phaser 3.90 は Phaser.GAMES を持たない)
 *  - セーブ (localStorage) を最初から入れておく
 *  - Math.random を、必要なら決まった並びにする (window.__seedRandom(seed))。召喚の結果を毎回同じにするため */
function preload(saveJson) {
  window.WebSocket = class {
    constructor() {
      return { close() {}, send() {}, addEventListener() {}, removeEventListener() {}, readyState: 3 };
    }
  };
  let P;
  Object.defineProperty(window, 'Phaser', {
    configurable: true,
    get: () => P,
    set: (v) => {
      P = v;
      if (v && v.Game && !v.__wrapped) {
        v.__wrapped = true;
        v.Game = new Proxy(v.Game, {
          construct(target, args, newTarget) {
            const g = Reflect.construct(target, args, newTarget);
            window.__game = g;
            return g;
          },
        });
      }
    },
  });
  if (saveJson) localStorage.setItem('abyrus_save_v1', saveJson);
  const realRandom = Math.random;
  window.__realRandom = realRandom;
  window.__seedRandom = (seed) => {
    let a = seed >>> 0;
    Math.random = () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  window.__unseedRandom = () => {
    Math.random = realRandom;
  };
}

/** 新しいタブを作って、ゲームを開く。Home (または scene で指定した画面) が出るまで待つ。 */
export async function openGame(browser, baseUrl, { lang, saveJson, date, scene, data, query = '', log = () => {} }) {
  const page = await browser.newPage();
  await page.setViewport({ ...VIEW, deviceScaleFactor: 2 });
  await page.evaluateOnNewDocument(preload, saveJson ?? '');
  page.on('pageerror', (e) => log(`pageerror: ${String(e).slice(0, 300)}`));
  const q = new URLSearchParams();
  q.set('lang', lang);
  q.set('nomaint', '');
  if (date) q.set('date', date);
  if (scene) q.set('scene', scene);
  if (data) q.set('data', JSON.stringify(data));
  const url = `${baseUrl}/?${q.toString().replace('nomaint=', 'nomaint')}${query ? `&${query}` : ''}`;
  await page.goto(url, { waitUntil: 'load', timeout: 180000 });
  await waitScene(page, (k) => k !== 'Boot', 240000);
  return page;
}

/** 動いている画面のキー (複数なら並び)。 */
export async function activeScenes(page) {
  return page.evaluate(() => (window.__game ? window.__game.scene.getScenes(true).map((s) => s.scene.key) : []));
}

/** 動いている画面のキーが条件に合うまで待つ (key の配列の最初で判定)。 */
export async function waitScene(page, pred, timeout = 60000) {
  const t0 = Date.now();
  for (;;) {
    const keys = await activeScenes(page);
    if (keys.length > 0 && keys.every((k) => k !== 'Boot') && pred(keys[0], keys)) return keys;
    if (Date.now() - t0 > timeout) throw new Error(`画面が出ません (待ち ${timeout}ms, 今: ${JSON.stringify(keys)})`);
    await sleep(300);
  }
}

/** ゲームの中から画面を切り替える。動いている画面自身の scene.start なので、ゲームの普通の遷移と同じ。 */
export async function goScene(page, key, data = {}) {
  await page.evaluate(
    (k, d) => {
      const scenes = window.__game.scene.getScenes(true);
      scenes[0].scene.start(k, d);
    },
    key,
    data,
  );
  await waitScene(page, (k) => k === key, 60000);
}

/** ゲーム座標 (720x1280) でタップする。キャンバスが 1:1 なので、ページの座標と同じ。 */
export async function tap(page, x, y) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await sleep(60);
  await page.mouse.up();
}

/** キャンバスだけを撮る (720x1280 → deviceScaleFactor 2 で 1440x2560)。 */
export async function shot(page, file) {
  await page.screenshot({ path: file, clip: { x: 0, y: 0, ...VIEW }, type: 'png' });
}
