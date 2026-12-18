// ストア用の進んだセーブを、言語ごとに作る (ゲームのコードを rolldown で束ねて node で動かす。tools/tests/run.mjs と同じやり方)。
//   node tools/store/save.mjs ja            標準出力に JSON
//   import { buildSave } from './save.mjs'  capture.mjs から使う
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { repoRoot, here, storeRoot } from './lib.mjs';

const outDir = path.join(storeRoot, '_tools', 'save-bundle');

let bundled = null;
/** make_save.ts を束ねて、できたファイルの場所を返す (1 プロセスにつき 1 回)。 */
async function bundle() {
  if (bundled) return bundled;
  const req = createRequire(path.join(repoRoot, 'noop.js'));
  const { rolldown } = await import(pathToFileURL(req.resolve('rolldown')).href);
  mkdirSync(outDir, { recursive: true });
  const b = await rolldown({
    input: path.join(here, 'make_save.ts'),
    platform: 'node',
    resolve: { alias: { phaser: path.join(repoRoot, 'tools', 'tests', 'phaser_stub.mjs') } },
    external: [/^firebase(\/|$)/],
    logLevel: 'silent',
    transform: { define: { 'import.meta.env': '({ MODE: "test", DEV: false, PROD: false, BASE_URL: "/" })' } },
  });
  const file = path.join(outDir, 'make_save.mjs');
  await b.write({ file, format: 'esm' });
  await b.close();
  bundled = file;
  return file;
}

/** 言語 `lang` の進んだセーブ (JSON 文字列)。`nowMs` はゲームの時計の「いま」。 */
export async function buildSave(lang, nowMs) {
  const file = await bundle();
  const run = spawnSync(process.execPath, ['--import', pathToFileURL(path.join(here, 'node_env.mjs')).href, file], {
    encoding: 'utf8',
    env: { ...process.env, STORE_LANG: lang, STORE_NOW: String(nowMs) },
    maxBuffer: 64 * 1024 * 1024,
  });
  if (run.status !== 0) throw new Error(`セーブを作れませんでした (${lang}):\n${run.stderr}`);
  return run.stdout;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const lang = process.argv[2] ?? 'ja';
  const now = new Date(process.argv[3] ?? '2026-12-07T12:00:00').getTime();
  process.stdout.write(await buildSave(lang, now));
}
