// The site's Traditional Chinese (zh-hant, for Taiwan / Hong Kong / Macau) is not written by hand: it is made from the Simplified text
// (site/content/zh-hans) with OpenCC's s2twp (Simplified -> Traditional, Taiwan's characters and word choices), the same way the game's
// own zh-Hant is made (tools/i18n/zh-hant.mjs, which shares its text rules with this script: tools/i18n/zh-hant-lib.mjs).
//
//   node site/tools/zh-hant.mjs           reads site/content/zh-hans/*, writes site/content/zh-hant/*
//   node site/tools/zh-hant.mjs --check   changes nothing; exit 1 when a written file is not what the generator would write now
//                                         (the Simplified text changed and nobody ran it)
//
// Only runs of non-ASCII characters are converted, so {{tokens}}, URLs, digits and the Markdown marks come through byte for byte.
// Wording that is wrong for Taiwan goes in site/tools/zh-hant-overrides.json ({ words, files }), never in the generated files (the next run
// would overwrite it). `words` = a Simplified word -> the Traditional word to use wherever it occurs (before OpenCC); `files` =
// { "ui.json": { "langName": "繁體中文" } } puts a whole value in place of the converted one.
//
// Needs the devDependency opencc-js of the game (npm install at the repository root).
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..', '..');
const src = path.join(here, '..', 'content', 'zh-hans');
const dest = path.join(here, '..', 'content', 'zh-hant');
const check = process.argv.includes('--check');

const { convertText, checkStructure } = await import(pathToFileURL(path.join(repoRoot, 'tools', 'i18n', 'zh-hant-lib.mjs')).href);

let OpenCC = null;
try {
  OpenCC = createRequire(path.join(repoRoot, 'package.json'))('opencc-js');
} catch {
  // handled below
}
if (!OpenCC) {
  if (check) {
    console.log('site zh-hant: opencc-js is not installed (npm install at the repository root): the freshness check is skipped');
    process.exit(0);
  }
  console.error('site zh-hant: opencc-js is not installed. Run `npm install` at the repository root first (it is a devDependency of the game).');
  process.exit(1);
}
const convert = OpenCC.Converter({ from: 'cn', to: 'twp' });

const read = (f) => readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const gameWords = JSON.parse(read(path.join(repoRoot, 'tools', 'i18n', 'zh-hant-overrides.json'))).words ?? {};
const own = JSON.parse(read(path.join(here, 'zh-hant-overrides.json')));
const words = { ...gameWords, ...(own.words ?? {}) };
const fixed = own.files ?? {};
const problems = [];
const usedFixed = new Set();

const toHant = (text, where) => {
  const out = convertText(text, { convert, words });
  const bad = checkStructure(text, out);
  if (bad) problems.push(`${where}: ${bad.length > 300 ? `${bad.slice(0, 300)} ...` : bad} (the overrides must not add or drop ASCII: a Latin word cannot be put in)`);
  return out;
};

/** A JSON file: every string value is converted (keys are not), then the values named in overrides.files are put in. */
function convertJson(value, file, trail = []) {
  if (typeof value === 'string') {
    const key = trail.join('.');
    if (fixed[file] && key in fixed[file]) {
      usedFixed.add(`${file}:${key}`);
      return fixed[file][key];
    }
    return toHant(value, `${file}:${key}`);
  }
  if (Array.isArray(value)) return value.map((v, i) => convertJson(v, file, [...trail, i]));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, convertJson(v, file, [...trail, k])]));
  return value;
}

const produced = new Map(); // file name -> text
for (const name of readdirSync(src).sort()) {
  const text = read(path.join(src, name));
  if (name.endsWith('.json')) {
    produced.set(name, `${JSON.stringify(convertJson(JSON.parse(text), name), null, 2)}\n`);
  } else if (name.endsWith('.md')) {
    const out = toHant(text, name);
    // (a mark at the top, inside the front matter, that the file is generated)
    produced.set(name, out.replace(/^---\n/, '---\ngenerated: node site/tools/zh-hant.mjs (do not edit by hand)\n'));
  }
}
for (const key of Object.keys(fixed).flatMap((f) => Object.keys(fixed[f]).map((k) => `${f}:${k}`))) {
  if (!usedFixed.has(key)) problems.push(`overrides.files: "${key}" matched nothing in the Simplified text`);
}
if (problems.length) {
  console.error(`site zh-hant: ${problems.length} problem(s):`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}

const existing = existsSync(dest) ? readdirSync(dest) : [];
const stale = existing.filter((f) => !produced.has(f));
const diff = [...produced].filter(([name, text]) => !existsSync(path.join(dest, name)) || read(path.join(dest, name)) !== text).map(([name]) => name);

if (check) {
  if (diff.length || stale.length) {
    console.error(`site zh-hant: content/zh-hant is out of date (${[...diff, ...stale.map((s) => `${s} (stale)`)].join(', ')}). Run: node site/tools/zh-hant.mjs`);
    process.exit(1);
  }
  console.log(`site zh-hant: ${produced.size} files are up to date`);
} else {
  mkdirSync(dest, { recursive: true });
  for (const [name, text] of produced) writeFileSync(path.join(dest, name), text);
  for (const f of stale) rmSync(path.join(dest, f), { force: true });
  console.log(`site zh-hant: wrote ${produced.size} files to site/content/zh-hant (${diff.length} changed${stale.length ? `, ${stale.length} stale removed` : ''})`);
}
