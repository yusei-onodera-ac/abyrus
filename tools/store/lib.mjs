// tools/store の共通部品: 出力先、puppeteer-core の見つけ方、開発サーバーの起動、Chrome の起動。
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const here = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.resolve(here, '..', '..');

/** 言語の並び (src/game/i18n/languages.ts と同じコード)。 */
export const LANGS = ['ja', 'en', 'ko', 'zh-Hans', 'zh-Hant'];

/** 出力先 (リポジトリの外)。STORE_OUT で変えられる。 */
export const storeRoot = process.env.STORE_OUT ?? path.join(os.homedir(), 'Documents', 'abyrus-store');
/** puppeteer-core を入れる場所 (リポジトリの外: リポジトリの package.json を変えない)。STORE_TOOLS で変えられる。 */
export const toolsDir = process.env.STORE_TOOLS ?? path.join(storeRoot, '_tools');
/** 撮ったままの画面 (720x1280 のキャンバス、deviceScaleFactor 2 なので 1440x2560)。 */
export const rawDir = path.join(storeRoot, 'raw');
export const shotsDir = path.join(storeRoot, 'screenshots');

export const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';

/** puppeteer-core を toolsDir から読む。 */
export function loadPuppeteer() {
  const req = createRequire(path.join(toolsDir, 'noop.js'));
  try {
    return req('puppeteer-core');
  } catch {
    console.error(`puppeteer-core が ${toolsDir} に入っていません。次を実行してください:\n  mkdir -p "${toolsDir}" && cd "${toolsDir}" && npm init -y && PUPPETEER_SKIP_DOWNLOAD=1 npm install puppeteer-core`);
    process.exit(1);
  }
}

/** Chrome を起動する (ソフトウェア GL。ウィンドウは出さない)。 */
export async function launchChrome(puppeteer, extraArgs = []) {
  if (!existsSync(CHROME)) throw new Error(`Chrome が見つかりません: ${CHROME} (CHROME_PATH で指定できます)`);
  return puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    // 起動直後のゲームは重く (描画 3fps ほど)、ページへの問い合わせが何分も待たされることがある
    protocolTimeout: 900_000,
    // 自分の Chrome だと分かるように、プロファイルの置き場所を決めておく (後始末で見分ける)
    userDataDir: path.join(storeRoot, '_tools', `chrome-profile-${process.pid}`),
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--hide-scrollbars', '--force-color-profile=srgb', ...extraArgs],
  });
}

/**
 * ゲームの開発サーバーをこのプロセスの中で起動する (別プロセスを残さないので、ポートを握ったままにならない)。
 * - 最適化キャッシュ (cacheDir) は node_modules の外: node_modules はメインのチェックアウトへのジャンクションで、
 *   そこへ書くとメインの開発サーバーと衝突する。
 * - HMR とファイル監視は切る (編集で画面が勝手にリロードされない)。
 * 返り値の close() で止める。
 */
export async function startDevServer({ port = 5199 } = {}) {
  const req = createRequire(path.join(repoRoot, 'noop.js'));
  const viteEntry = req.resolve('vite');
  const { createServer } = await import(pathToFileURL(viteEntry).href);
  const server = await createServer({
    root: repoRoot,
    configFile: path.join(repoRoot, 'vite.config.ts'),
    cacheDir: path.join(storeRoot, '_tools', 'vite-cache'),
    logLevel: 'warn',
    clearScreen: false,
    server: { port, strictPort: true, host: '127.0.0.1', hmr: false, watch: null, fs: { strict: false } },
  });
  await server.listen();
  return {
    url: `http://127.0.0.1:${port}`,
    close: async () => {
      await server.close();
    },
  };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
