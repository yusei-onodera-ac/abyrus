// ABYRUS official site: a static site made with nothing but Node's standard library (no dependencies).
//
//   node site/build.mjs            builds site/dist/ ; blanks (【…】) left in config.json are only warnings
//   node site/build.mjs --strict   the same, but exits 1 while any 【…】 is left in a page or in the config (use this before deploying)
//   node site/build.mjs --now=2026-12-07T12:00:00+09:00   pretend it is that moment (which gachas are "on" for the 召喚の確率 page)
//
// Everything about the operator lives in site/config.json (name, address, e-mail, dates, SITE_ORIGIN, ...). The pages are made from
//   site/content/<lang>/*.md   the text of each page (a small Markdown subset: see renderMarkdown) with {{tokens}} filled from config.json
//   site/content/<lang>/ui.json the words of the layout and the top page
//   site/content/<lang>/rates.json the words of the 召喚の確率 page; its numbers are NOT written anywhere: the page is made from the game's own data
//                               (src/game/data/gachaBanners.ts, src/game/systems/GachaSystem.ts) every time this script runs (needs the game's node_modules)
//   site/content/news.json      the お知らせ list of the top page
// Languages: ja en ko zh-hans zh-hant. zh-hant is generated from zh-hans (node site/tools/zh-hant.mjs); do not edit it by hand.
// See docs/SITE.md.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// The game's schedule ("2026-12-07T00:00:00") is a plain local time: read it as Japan time here, whatever machine builds the site.
process.env.TZ = 'Asia/Tokyo';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const strict = process.argv.includes('--strict');
const outDir = path.join(here, 'dist');
const nowArg = process.argv.find((a) => a.startsWith('--now='))?.slice(6) ?? process.env.SITE_NOW;
const buildTime = nowArg ? new Date(nowArg) : new Date();
if (Number.isNaN(buildTime.getTime())) throw new Error(`--now / SITE_NOW is not a date: ${nowArg}`);

// ------------------------------------------------------------------ constants

const ALL_LANGS = ['ja', 'en', 'ko', 'zh-hans', 'zh-hant'];
// (development: --only=ja builds just that language, for a quick look; never publish such a build)
const only = process.argv.find((x) => x.startsWith('--only='))?.slice(7).split(',');
export const LANGS = only ? ALL_LANGS.filter((l) => only.includes(l)) : ALL_LANGS;
const HTML_LANG = { ja: 'ja', en: 'en', ko: 'ko', 'zh-hans': 'zh-Hans', 'zh-hant': 'zh-Hant' };
const OG_LOCALE = { ja: 'ja_JP', en: 'en_US', ko: 'ko_KR', 'zh-hans': 'zh_CN', 'zh-hant': 'zh_TW' };
/** Pages every language has (id -> path under /<lang>/). 'funds' (資金決済法) is Japanese only. */
const COMMON_PAGES = ['terms', 'privacy', 'commerce', 'support'];
const PAGE_LANGS = { funds: ['ja'] };
/** Pages that are built from data, not from a Markdown file. */
const GENERATED_PAGES = ['rates'];
const BLANK = /【[^】<>\n]{1,80}】/g;
const hasBlank = (s) => /【[^】<>\n]{1,80}】/.test(String(s));

// ------------------------------------------------------------------ files

const read = (...p) => readFileSync(path.join(here, ...p), 'utf8').replace(/\r\n/g, '\n');
const readJson = (...p) => JSON.parse(read(...p));

function loadConfig() {
  // (--config=path or SITE_CONFIG: another config file, e.g. to try a filled-in one; the default is site/config.json)
  const custom = process.argv.find((x) => x.startsWith('--config='))?.slice(9) ?? process.env.SITE_CONFIG;
  const raw = custom ? JSON.parse(readFileSync(path.resolve(custom), 'utf8')) : readJson('config.json');
  const strip = (v) => {
    if (Array.isArray(v)) return v.map(strip);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([k]) => !k.startsWith('_')).map(([k, x]) => [k, strip(x)]));
    return v;
  };
  const cfg = strip(raw);
  if (typeof cfg.siteOrigin !== 'string') throw new Error('config.json: siteOrigin is missing');
  cfg.siteOrigin = cfg.siteOrigin.replace(/\/+$/, '');
  if (!/^(https?:\/\/[^/\s【]+|【[^】]*】)$/.test(cfg.siteOrigin)) throw new Error(`config.json: siteOrigin must look like https://example.com (got "${cfg.siteOrigin}")`);
  return cfg;
}

/** Flattens an object to dotted keys. A value that is an object with language keys ({ ja, en, default, ... }) is a per-language value. */
function flatten(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    const isLangMap = v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length > 0 && Object.keys(v).every((x) => LANGS.includes(x) || x === 'default');
    if (isLangMap || typeof v === 'string' || typeof v === 'number') out[key] = v;
    else if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v, key, out);
  }
  return out;
}

function parseFrontMatter(text) {
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  const meta = {};
  if (!m) return { meta, body: text };
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return { meta, body: text.slice(m[0].length) };
}

// ------------------------------------------------------------------ tokens

const problems = []; // errors that stop the build even without --strict (a typo in a token, a missing file)
let game = null; // the game's own data (see loadGame); null until loaded

function makeResolver(cfg, flat, lang, ui) {
  const pageIds = [...COMMON_PAGES, 'funds', ...GENERATED_PAGES];
  const pick = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v) : v[lang] ?? v.default ?? v.ja ?? v.en ?? Object.values(v)[0]);
  const onRequest = (kind) => ui.onRequest[kind].replaceAll('{{contact.email}}', pick(flat['contact.email']));
  return (key, where) => {
    if (key === 'site.origin') return cfg.siteOrigin;
    if (key === 'site.name') return cfg.siteName ?? 'ABYRUS';
    if (key === 'lang.code') return lang;
    // numbers that come from the game's own data (never typed into the text)
    if (key === 'game.premium.days') return game ? String(game.PREMIUM.durationDays) : problem(where, `{{${key}}}: the game's data could not be loaded`);
    if (key.startsWith('url.')) {
      const id = key.slice(4);
      if (id === 'home') return `/${lang}/`;
      if (!pageIds.includes(id) || !pageExists(id, lang)) return problem(where, `{{${key}}}: this page does not exist in ${lang}`);
      return `/${lang}/${id}/`;
    }
    if (key.startsWith('absurl.')) return cfg.siteOrigin + (key.slice(7) === 'home' ? `/${lang}/` : `/${lang}/${key.slice(7)}/`);
    if (key === 'operator.addressBlock') return pick(flat['operator.addressDisclosure'] ?? 'disclose') === 'on-request' ? onRequest('address') : pick(flat['operator.address']);
    if (key === 'operator.phoneBlock') return pick(flat['operator.phoneDisclosure'] ?? 'disclose') === 'on-request' ? onRequest('phone') : pick(flat['operator.phone']);
    if (key in flat) return pick(flat[key]);
    return problem(where, `unknown token {{${key}}}`);
  };
}

function problem(where, message) {
  problems.push(`${where}: ${message}`);
  return `{{?}}`;
}

function fill(text, resolve, where) {
  // (a token may sit inside a value that is itself a token, e.g. an on-request sentence with {{contact.email}}: resolve twice)
  let out = text;
  for (let i = 0; i < 2; i++) out = out.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_, key) => resolve(key, where));
  return out;
}

// ------------------------------------------------------------------ Markdown (a small subset)

const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const slug = (s) => s.toLowerCase().replace(/<[^>]+>/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'section';
const safeUrl = (u) => (/^(\/|#|https:\/\/|mailto:)/.test(u) ? u : '#');

function inline(text) {
  let s = escapeHtml(text);
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => {
    const external = /^https:\/\//.test(url);
    return `<a href="${safeUrl(url.replace(/&amp;/g, '&'))}"${external ? ' rel="noopener noreferrer" target="_blank"' : ''}>${label}</a>`;
  });
  // plain e-mail addresses become mailto: links (outside links and code)
  s = s
    .split(/(<a [^>]*>.*?<\/a>|<code>.*?<\/code>)/)
    .map((part, i) => (i % 2 ? part : part.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g, (m) => `<a href="mailto:${m}">${m}</a>`)))
    .join('');
  return s;
}

/** A list: top-level items (`mark` at column 0), indented "- " lines are a nested bullet list of the item above, other indented lines continue the item. */
function renderList(tag, lines, mark) {
  const items = [];
  for (const l of lines) {
    const top = !/^\s/.test(l) ? mark.exec(l) : null;
    const sub = /^\s{2,}[-*]\s+(.*)$/.exec(l);
    if (top) items.push({ text: top[1], sub: [] });
    else if (sub && items.length) items[items.length - 1].sub.push(sub[1]);
    else if (items.length) items[items.length - 1].text += `\n${l.trim()}`;
  }
  const li = (i) => `<li>${inline(i.text).replace(/\n/g, '<br>')}${i.sub.length ? `<ul>${i.sub.map((x) => `<li>${inline(x)}</li>`).join('')}</ul>` : ''}</li>`;
  return `<${tag}>${items.map(li).join('')}</${tag}>`;
}

/** Markdown subset: ## ### headings, paragraphs (a line break stays a line break), - and 1. lists, | tables |, > notes, --- rules, **bold**, `code`, [links](url). */
function renderMarkdown(src) {
  const blocks = src.split(/\n{2,}/);
  const html = [];
  const used = new Map();
  for (const raw of blocks) {
    const block = raw.replace(/^\n+|\n+$/g, '');
    if (!block.trim()) continue;
    const lines = block.split('\n');
    const head = /^(#{2,3})\s+(.+)$/.exec(lines[0]);
    if (head && lines.length === 1) {
      const level = head[1].length;
      let id = slug(head[2]);
      const n = (used.get(id) ?? 0) + 1;
      used.set(id, n);
      if (n > 1) id += `-${n}`;
      html.push(`<h${level} id="${id}">${inline(head[2])}</h${level}>`);
    } else if (/^---+$/.test(block.trim())) {
      html.push('<hr>');
    } else if (lines.every((l) => /^\s*[-*]\s+/.test(l) || /^\s{2,}\S/.test(l))) {
      html.push(renderList('ul', lines, /^[-*]\s+(.*)$/));
    } else if (lines.every((l) => /^\s*\d+[.)]\s+/.test(l) || /^\s{2,}\S/.test(l))) {
      html.push(renderList('ol', lines, /^\d+[.)]\s+(.*)$/));
    } else if (lines.length >= 2 && lines.every((l) => l.trim().startsWith('|'))) {
      const cells = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
      const header = cells(lines[0]);
      const sepOk = /^\|?[\s:|-]+\|?$/.test(lines[1]);
      const rows = lines.slice(sepOk ? 2 : 1).map(cells);
      // a table of 4+ columns stacks into one card per row on a narrow screen (each cell gets its column's name: see .stack in style.css)
      const stack = header.length >= 4;
      const cell = (c, i, r) => (i === 0 && header.length === 2 ? `<th scope="row">${inline(c)}</th>` : `<td${stack ? ` data-label="${escapeHtml(header[i] ?? '')}"` : ''}>${inline(c)}</td>`);
      html.push(
        `<div class="table-wrap${stack ? ' stack-wrap' : ''}"><table${stack ? ' class="stack"' : ''}><thead><tr>${header.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => cell(c, i, r)).join('')}</tr>`).join('')}</tbody></table></div>`,
      );
    } else if (lines.every((l) => l.startsWith('>'))) {
      html.push(`<aside class="note">${lines.map((l) => inline(l.replace(/^>\s?/, ''))).join('<br>')}</aside>`);
    } else {
      html.push(`<p>${lines.map((l) => inline(l)).join('<br>')}</p>`);
    }
  }
  return html.join('\n');
}

// ------------------------------------------------------------------ the game's data (for the 召喚の確率 page)

/** Bundles site/lib/game-source.ts (a list of re-exports from src/game) with rolldown, the game's own build tool, and imports the result:
 *  the gacha tables, the rates and the pools come from the very code the game rolls with. Phaser (pulled in by a long import chain, never
 *  used here) is stubbed, and import.meta.env (Vite's) is empty. */
async function loadGame() {
  let rolldown;
  try {
    ({ rolldown } = await import('rolldown'));
  } catch {
    problems.push("rolldown is not installed: run npm ci (or npm install) at the repository root first. The 召喚の確率 page is made from the game's own source (src/game), which needs the game's node_modules.");
    return null;
  }
  const dir = mkdtempSync(path.join(tmpdir(), 'abyrus-site-'));
  try {
    const stubPhaser = {
      name: 'stub-phaser',
      resolveId: (id) => (id === 'phaser' ? 'virtual:phaser-stub' : null),
      load: (id) => (id === 'virtual:phaser-stub' ? 'const p = new Proxy(function () {}, { get: () => p, apply: () => p, construct: () => p }); export default p;' : null),
    };
    const bundle = await rolldown({ input: path.join(here, 'lib', 'game-source.ts'), platform: 'node', logLevel: 'silent', plugins: [stubPhaser], transform: { define: { 'import.meta.env': '{}' } } });
    const file = path.join(dir, 'game.mjs');
    await bundle.write({ file, format: 'esm' });
    await bundle.close();
    return await import(pathToFileURL(file).href);
  } catch (e) {
    problems.push(`could not load the game's data (site/lib/game-source.ts): ${e instanceof Error ? e.message : e}`);
    return null;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// ------------------------------------------------------------------ site model

game = await loadGame();
const cfg = loadConfig();
const flat = flatten(cfg);
const news = existsSync(path.join(here, 'content', 'news.json')) ? readJson('content', 'news.json') : [];
const ui = {};
const pages = {}; // `${lang}/${id}` -> { meta, body }
for (const lang of LANGS) {
  const uiPath = path.join('content', lang, 'ui.json');
  if (!existsSync(path.join(here, uiPath))) {
    problems.push(`missing ${uiPath}${lang === 'zh-hant' ? ' (run: node site/tools/zh-hant.mjs)' : ''}`);
    continue;
  }
  ui[lang] = readJson(uiPath);
  for (const id of [...COMMON_PAGES, 'funds']) {
    if (PAGE_LANGS[id] && !PAGE_LANGS[id].includes(lang)) continue;
    const file = path.join('content', lang, `${id}.md`);
    if (!existsSync(path.join(here, file))) {
      if (id === 'funds') continue; // (optional: see below)
      problems.push(`missing ${file}${lang === 'zh-hant' ? ' (run: node site/tools/zh-hant.mjs)' : ''}`);
      continue;
    }
    pages[`${lang}/${id}`] = parseFrontMatter(read(file));
  }
  // The 資金決済法 page is optional (docs/SITE.md): to not publish it, delete content/ja/funds.md. The lines that link to it
  // ({{url.funds}}) then drop out of the other pages, so nothing points at a page that is not there.
  if (!(`${lang}/funds` in pages)) {
    for (const [key, page] of Object.entries(pages)) {
      if (key.startsWith(`${lang}/`)) page.body = page.body.split('\n').filter((line) => !line.includes('{{url.funds}}')).join('\n');
    }
  }
}
const rates = {}; // lang -> the words of the 召喚の確率 page (its numbers come from the game: buildRates)
for (const lang of LANGS) {
  const file = path.join('content', lang, 'rates.json');
  if (!existsSync(path.join(here, file))) {
    problems.push(`missing ${file}${lang === 'zh-hant' ? ' (run: node site/tools/zh-hant.mjs)' : ''}`);
    continue;
  }
  rates[lang] = readJson(file);
  pages[`${lang}/rates`] = { meta: { title: rates[lang].title }, body: '' };
}
function pageExists(id, lang) {
  return id === 'home' || `${lang}/${id}` in pages;
}
if (problems.length) fail();

// ------------------------------------------------------------------ layout

const css = read('static', 'style.css');
const cssHash = createHash('sha256').update(css).digest('hex').slice(0, 8);

function langSwitchLinks(lang, id) {
  return LANGS.map((l) => {
    const target = pageExists(id, l) ? id : pageExists('commerce', l) && id === 'funds' ? 'commerce' : 'home';
    const href = target === 'home' ? `/${l}/` : `/${l}/${target}/`;
    return { l, href, name: ui[l].langName, current: l === lang };
  });
}

function layout({ lang, id, title, description, body, footerCopy, blanks, extraHead = '', isHome = false }) {
  const t = ui[lang];
  const links = langSwitchLinks(lang, id);
  const here_ = `/${lang}/${id === 'home' ? '' : `${id}/`}`;
  const canonical = cfg.siteOrigin + here_;
  const alternates = LANGS.filter((l) => pageExists(id, l))
    .map((l) => `<link rel="alternate" hreflang="${HTML_LANG[l]}" href="${cfg.siteOrigin}/${l}/${id === 'home' ? '' : `${id}/`}">`)
    .join('\n    ');
  // x-default: the top page's is the language chooser at "/"; any other page's is the same page in English (Japanese for the Japan-only one)
  const xDefault = id === 'home' ? `${cfg.siteOrigin}/` : `${cfg.siteOrigin}/${pageExists(id, 'en') ? 'en' : 'ja'}/${id}/`;
  const navIds = ['home', 'rates', 'terms', 'privacy', 'commerce', 'support'];
  const nav = navIds.map((n) => `<a href="${n === 'home' ? `/${lang}/` : `/${lang}/${n}/`}"${n === id || (id === 'funds' && n === 'commerce') ? ' aria-current="page"' : ''}>${escapeHtml(t.nav[n])}</a>`).join('');
  const footLinks = [...COMMON_PAGES.slice(0, 3), 'rates', ...COMMON_PAGES.slice(3), ...(pageExists('funds', lang) ? ['funds'] : [])].map((n) => `<a href="/${lang}/${n}/">${escapeHtml(pages[`${lang}/${n}`].meta.title)}</a>`).join('');
  const langList = links.map((x) => (x.current ? `<span lang="${HTML_LANG[x.l]}" aria-current="true">${escapeHtml(x.name)}</span>` : `<a href="${x.href}" lang="${HTML_LANG[x.l]}" hreflang="${HTML_LANG[x.l]}">${escapeHtml(x.name)}</a>`)).join('');
  const currentName = ui[lang].langName;
  const banner = blanks > 0 ? `<div class="draft-banner" role="note">DRAFT: ${blanks} blank(s) 【 】 not filled in yet (site/config.json). Not for publishing.</div>` : '';
  return `<!doctype html>
<html lang="${HTML_LANG[lang]}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}">
    <meta name="theme-color" content="#0a0b12">${blanks > 0 ? '\n    <meta name="robots" content="noindex,nofollow">' : ''}
    <link rel="canonical" href="${canonical}">
    ${alternates}
    <link rel="alternate" hreflang="x-default" href="${xDefault}">
    <link rel="icon" type="image/svg+xml" href="/assets/favicon.svg">
    <meta property="og:type" content="website">
    <meta property="og:site_name" content="${escapeHtml(cfg.siteName ?? 'ABYRUS')}">
    <meta property="og:title" content="${escapeHtml(title)}">
    <meta property="og:description" content="${escapeHtml(description)}">
    <meta property="og:url" content="${canonical}">
    <meta property="og:locale" content="${OG_LOCALE[lang]}">
    <meta property="og:image" content="${cfg.siteOrigin}/assets/og.jpg">
    <meta name="twitter:card" content="summary_large_image">
    <link rel="stylesheet" href="/style.css?v=${cssHash}">${extraHead}
  </head>
  <body class="${isHome ? 'home' : 'doc'}">
    ${banner}
    <a class="skip" href="#main">${escapeHtml(t.skip)}</a>
    <header class="site-header">
      <div class="bar">
        <a class="brand" href="/${lang}/" aria-label="${escapeHtml(cfg.siteName ?? 'ABYRUS')}"><img src="/assets/logo.webp" alt="${escapeHtml(cfg.siteName ?? 'ABYRUS')}" width="104" height="69"></a>
        <details class="lang">
          <summary><span class="sr">${escapeHtml(t.language)}: </span>${escapeHtml(currentName)}</summary>
          <ul>${links.map((x) => `<li>${x.current ? `<span lang="${HTML_LANG[x.l]}" aria-current="true">${escapeHtml(x.name)}</span>` : `<a href="${x.href}" lang="${HTML_LANG[x.l]}" hreflang="${HTML_LANG[x.l]}">${escapeHtml(x.name)}</a>`}</li>`).join('')}</ul>
        </details>
      </div>
      <nav class="site-nav" aria-label="${escapeHtml(t.menu)}">${nav}</nav>
    </header>
    <main id="main">
${body}
    </main>
    <footer class="site-footer">
      <nav class="foot-links" aria-label="${escapeHtml(t.legalMenu)}">${footLinks}</nav>
      <p class="foot-lang" aria-label="${escapeHtml(t.language)}">${langList}</p>
      <p class="foot-copy">${footerCopy}</p>
    </footer>
  </body>
</html>
`;
}

// ------------------------------------------------------------------ pages

const written = []; // { file, url, lang, id, blanks }
const blankReport = new Map(); // file -> Set of blank texts

function emit(relFile, html, { lang, id, blanks }) {
  const file = path.join(outDir, relFile);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, html);
  written.push({ file: relFile, lang, id, blanks });
}

function blanksOf(html) {
  return [...html.matchAll(BLANK)].map((m) => m[0]);
}

function markBlanks(html) {
  return html.replace(BLANK, (m) => `<mark class="blank">${m}</mark>`);
}

function buildDoc(lang, id) {
  const { meta, body } = pages[`${lang}/${id}`];
  const t = ui[lang];
  const resolve = makeResolver(cfg, flat, lang, t);
  const where = `content/${lang}/${id}.md`;
  const text = fill(body, resolve, where);
  const title = fill(meta.title ?? id, resolve, where);
  const dates = `<p class="dates">${escapeHtml(t.page.enacted)}: ${escapeHtml(resolve('dates.enacted', where))}<span class="sep"> / </span>${escapeHtml(t.page.updated)}: ${escapeHtml(resolve('dates.updated', where))}</p>`;
  const content = `<article class="doc-page">
<h1>${escapeHtml(title)}</h1>
${meta.kind === 'legal' ? dates : ''}
${renderMarkdown(text)}
</article>`;
  const description = fill(meta.description ?? title, resolve, where);
  return finish(lang, id, { title: `${title} | ${cfg.siteName ?? 'ABYRUS'}`, description, body: content });
}

// ------------------------------------------------------------------ 召喚の確率: made from the game's data, no number is typed here

/** "0.500%": the same digits as the game's ガチャ詳細 (scenes/GachaDetailScene.ts, percent()): a small rate keeps more decimals. */
const percent = (rate) => `${(rate * 100).toFixed(rate < 0.01 ? 3 : rate < 0.1 ? 2 : 1)}%`;
const tpl = (text, vars) => String(text).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
const stamp = (iso) => String(iso).replace('T', ' ').slice(0, 16);
const near = (a, b) => Math.abs(a - b) < 1e-9;

/** What the gacha tab offers at the build time, in `lang` (names are read through the game's own i18n), as plain data. Also checks that the
 *  numbers hang together (every table adds up to 100%): a wrong page is worse than no page, so a mismatch stops the build. */
function gachaSnapshot(lang) {
  const now = buildTime.getTime();
  game.setLanguage(HTML_LANG[lang], { persist: false });
  game.applyHeroReleases(now);
  return game.getActiveGachaBanners(now).map((b) => {
    const equipment = b.kind === 'equipment';
    const rows = game.ratesOf(b).map((r) => ({ rarity: r.rarity, rate: r.rate }));
    const items = equipment
      ? rows.flatMap((row) => {
          const pieces = game.EQUIP_DEFS.filter((d) => d.rarity === row.rarity);
          return pieces.map((d) => ({ rarity: row.rarity, name: d.name, rate: row.rate / pieces.length, pickup: false }));
        })
      : game.heroRatesOf(b).map((h) => ({ rarity: h.def.rarity, name: h.def.name, rate: h.rate, pickup: h.pickup }));
    const pity = b.pity ? { at: b.pity.at, min: b.pity.minRarity, pickup: Boolean(b.pity.pickup) } : null;
    const picks = equipment ? [] : game.pickupHeroesOf(b).map((h) => ({ rarity: h.rarity, name: h.name }));
    const certain = pity?.pickup ? picks.filter((h) => h.rarity >= pity.min) : [];
    const snap = {
      id: b.id,
      title: b.title,
      description: b.description,
      startsAt: b.startsAt,
      endsAt: b.endsAt,
      equipment,
      single: game.costOf(b, 1),
      ten: game.costOf(b, 10),
      rows,
      items,
      pity,
      certain,
      tenMin: b.tenMin ?? null,
      picks,
      share: b.pickup ? b.pickup.share : null,
    };
    const where = `gacha "${b.id}" (${lang})`;
    if (!near(rows.reduce((n, r) => n + r.rate, 0), 1)) problem(where, 'the rarity rates do not add up to 100%');
    if (!near(items.reduce((n, i) => n + i.rate, 0), 1)) problem(where, 'the rates of the items do not add up to 100%');
    for (const row of rows) {
      const same = items.filter((i) => i.rarity === row.rarity);
      if (same.length === 0) problem(where, `★${row.rarity} has a rate but nothing in its pool`);
      if (!near(same.reduce((n, i) => n + i.rate, 0), row.rate)) problem(where, `the items of ★${row.rarity} do not add up to the rarity's rate`);
    }
    if (pity?.pickup && certain.length === 0) problem(where, 'a pickup 天井 with no pickup character of that star');
    return snap;
  });
}

function buildRates(lang) {
  const r = rates[lang];
  const t = ui[lang];
  const resolve = makeResolver(cfg, flat, lang, t);
  const where = `content/${lang}/rates.json`;
  const f = (x) => fill(x, resolve, where);
  const snap = gachaSnapshot(lang);
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(buildTime);
  const stars = (n) => '★'.repeat(n);
  const sep = r.listSep;
  const sections = snap.map((b) => {
    const period = b.endsAt ? (b.startsAt ? tpl(r.periodRange, { start: stamp(b.startsAt), end: stamp(b.endsAt) }) : tpl(r.periodEnd, { end: stamp(b.endsAt) })) : r.periodNone;
    const facts = [[r.labelKind, b.equipment ? r.kindEquip : r.kindHero], [r.labelPrice, tpl(r.price, { single: b.single, ten: b.ten })], [r.labelPeriod, period]];
    if (b.picks.length) {
      const byStar = [...new Set(b.picks.map((p) => p.rarity))].sort((a, c) => c - a).map((n) => `${stars(n)} ${b.picks.filter((p) => p.rarity === n).map((p) => p.name).join(sep)}`);
      facts.push([r.labelPickup, tpl(r.pickup, { share: Math.round(b.share * 100), names: byStar.join(' / ') })]);
    }
    if (b.pity) {
      const names = b.certain.map((c) => c.name).join(sep);
      facts.push([r.labelPity, tpl(b.pity.pickup ? r.pityPickup : r.pity, { at: b.pity.at, min: b.pity.min, names, each: b.certain.length ? percent(1 / b.certain.length) : '' })]);
    } else {
      facts.push([r.labelPity, r.pityNone]);
    }
    facts.push([r.labelTen, b.tenMin ? tpl(r.tenGuarantee, { min: b.tenMin }) : r.tenNone]);
    const factsHtml = facts.map(([k, v]) => `<li><strong>${escapeHtml(k)}</strong> ${escapeHtml(v)}</li>`).join('');
    const rarityRows = b.rows.map((row) => `<tr><th scope="row" class="stars r${row.rarity}">${stars(row.rarity)}</th><td class="num">${percent(row.rate)}</td><td class="num">${escapeHtml(tpl(b.equipment ? r.countGear : r.countHero, { count: b.items.filter((i) => i.rarity === row.rarity).length }))}</td></tr>`).join('');
    const ordered = [...b.items].sort((a, c) => c.rarity - a.rarity || Number(c.pickup) - Number(a.pickup));
    const itemRows = ordered.map((i) => `<tr><th scope="row" class="stars r${i.rarity}">${stars(i.rarity)}</th><td>${escapeHtml(i.name)}${i.pickup ? ` <span class="chip">${escapeHtml(r.chipPickup)}</span>` : ''}</td><td class="num">${percent(i.rate)}</td></tr>`).join('');
    const table = (caption, head, rowsHtml) => `<div class="table-wrap"><table><caption class="sr">${escapeHtml(caption)}</caption><thead><tr>${head.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>${rowsHtml}</tbody></table></div>`;
    return `<section class="banner" aria-labelledby="${b.id}">
<h2 id="${b.id}">${escapeHtml(b.title)}</h2>
<p>${escapeHtml(b.description)}</p>
<ul class="facts">${factsHtml}</ul>
<h3>${escapeHtml(r.rarityTitle)}</h3>
${table(r.rarityTitle, [r.thRarity, r.thRate, r.thCount], rarityRows)}
<h3>${escapeHtml(b.equipment ? r.eachTitleGear : r.eachTitleHero)}</h3>
${table(b.equipment ? r.eachTitleGear : r.eachTitleHero, [r.thRarity, b.equipment ? r.thGear : r.thHero, r.thRate], itemRows)}
</section>`;
  });
  const toc = snap.map((b) => `<li><a href="#${b.id}">${escapeHtml(b.title)}</a></li>`).join('');
  const body = `<article class="doc-page rates-page">
<h1>${escapeHtml(r.title)}</h1>
<p class="dates">${escapeHtml(r.asOf)}: ${date} (JST)</p>
${renderMarkdown(f(r.intro))}
<h2 id="how">${escapeHtml(r.rulesTitle)}</h2>
${renderMarkdown(f(r.rules))}
<h2 id="list">${escapeHtml(r.listTitle)}</h2>
<ul class="toc">${toc}</ul>
${sections.join('\n')}
</article>`;
  finish(lang, 'rates', { title: `${r.title} | ${cfg.siteName ?? 'ABYRUS'}`, description: f(r.description), body });
}

function finish(lang, id, parts) {
  // blanks are counted on everything the visitor reads (the body, the title, the footer), then the banner is added
  const footerText = fill(ui[lang].footer.copyright, makeResolver(cfg, flat, lang, ui[lang]), `content/${lang}/ui.json`);
  const found = blanksOf(parts.body + parts.title + parts.description + footerText);
  const html = layout({ lang, id, ...parts, blanks: found.length, body: markBlanks(parts.body), footerCopy: markBlanks(escapeHtml(footerText)) });
  const file = `${lang}/${id === 'home' ? '' : `${id}/`}index.html`;
  emit(file, html, { lang, id, blanks: found.length });
  if (found.length) blankReport.set(file, new Set(found));
}

function newsOf(lang) {
  return [...news]
    .filter((n) => n && n.date && (n[lang] || n.en || n.ja))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .slice(0, 5)
    .map((n) => ({ date: String(n.date), text: n[lang] || n.en || n.ja }));
}

function buildHome(lang) {
  const t = ui[lang];
  const h = t.home;
  const resolve = makeResolver(cfg, flat, lang, t);
  const where = `content/${lang}/ui.json`;
  const f = (s) => fill(s, resolve, where);
  const storeUrl = cfg.store?.appStoreUrl;
  const storeButton = storeUrl && !hasBlank(storeUrl)
    ? `<a class="store store-live" href="${escapeHtml(storeUrl)}" rel="noopener noreferrer"><span class="store-name">${escapeHtml(h.storeApple)}</span><span class="store-note">${escapeHtml(h.storeLive)}</span></a>`
    : `<span class="store store-soon" aria-disabled="true"><span class="store-name">${escapeHtml(h.storeApple)}</span><span class="store-note">${escapeHtml(h.storeSoon)}</span></span>`;
  const features = h.features
    .map((ft) => `<li class="feature"><img src="/assets/f-${ft.img}.jpg" alt="" width="480" height="300" loading="lazy"><div><h3>${escapeHtml(ft.title)}</h3><p>${escapeHtml(f(ft.text))}</p></div></li>`)
    .join('\n');
  const shots = Array.isArray(cfg.screenshots) && cfg.screenshots.length
    ? cfg.screenshots.map((s, i) => `<li class="shot"><img src="/assets/${escapeHtml(s)}" alt="${escapeHtml(h.shotAlt)} ${i + 1}" loading="lazy"></li>`).join('')
    : [1, 2, 3].map((n) => `<li class="shot shot-empty"><span class="shot-frame"><span class="shot-label">SCREENSHOT ${n}</span><span class="shot-note">${escapeHtml(h.shotsSoon)}</span></span></li>`).join('');
  const items = newsOf(lang);
  const newsHtml = items.length
    ? `<ul class="news">${items.map((n) => `<li><time datetime="${escapeHtml(n.date)}">${escapeHtml(n.date)}</time><span>${escapeHtml(n.text)}</span></li>`).join('')}</ul>`
    : `<p class="news-empty">${escapeHtml(h.newsEmpty)}</p>`;
  const notes = h.notes.map((n) => `<li>${escapeHtml(f(n))}</li>`).join('');
  const body = `<section class="hero">
  <div class="hero-text">
    <p class="eyebrow">${escapeHtml(h.eyebrow)}</p>
    <h1 class="hero-title"><span class="sr">${escapeHtml(cfg.siteName ?? 'ABYRUS')} </span>${escapeHtml(h.tagline)}</h1>
    <p class="lead">${escapeHtml(h.lead)}</p>
    <div class="stores">${storeButton}</div>
    <p class="hero-sub">${escapeHtml(f(h.platform))}</p>
    <p class="hero-note">${escapeHtml(h.randomNote)} <a href="/${lang}/rates/">${escapeHtml(h.ratesLink)}</a></p>
  </div>
  <div class="hero-art"><img src="/assets/hero.jpg" alt="${escapeHtml(h.heroAlt)}" width="640" height="1138" fetchpriority="high"></div>
</section>
<section class="block" aria-labelledby="h-features">
  <h2 id="h-features">${escapeHtml(h.featuresTitle)}</h2>
  <ul class="features">
${features}
  </ul>
</section>
<section class="block" aria-labelledby="h-shots">
  <h2 id="h-shots">${escapeHtml(h.shotsTitle)}</h2>
  <ul class="shots">${shots}</ul>
</section>
<section class="block two" aria-labelledby="h-news">
  <div>
    <h2 id="h-news">${escapeHtml(h.newsTitle)}</h2>
    ${newsHtml}
  </div>
  <div>
    <h2 id="h-notes">${escapeHtml(h.notesTitle)}</h2>
    <ul class="plain">${notes}</ul>
    <p class="links"><a href="/${lang}/support/">${escapeHtml(t.nav.support)}</a> / <a href="/${lang}/privacy/">${escapeHtml(t.nav.privacy)}</a> / <a href="/${lang}/terms/">${escapeHtml(t.nav.terms)}</a></p>
  </div>
</section>`;
  finish(lang, 'home', { title: `${cfg.siteName ?? 'ABYRUS'} | ${h.title}`, description: h.description, body, isHome: true });
}

// ------------------------------------------------------------------ static files, root page, 404, sitemap, robots

function writeStatic() {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  cpSync(path.join(here, 'assets'), path.join(outDir, 'assets'), { recursive: true });
  writeFileSync(path.join(outDir, 'style.css'), css);
}

function buildRoot() {
  const list = LANGS.map((l) => `<li><a href="/${l}/" lang="${HTML_LANG[l]}" hreflang="${HTML_LANG[l]}">${escapeHtml(ui[l].langName)}</a></li>`).join('');
  const alternates = LANGS.map((l) => `<link rel="alternate" hreflang="${HTML_LANG[l]}" href="${cfg.siteOrigin}/${l}/">`).join('\n    ');
  // Which language to open: the device's, in the order the browser prefers them. zh: Taiwan, Hong Kong, Macau and the Hant script -> zh-hant; any other zh -> zh-hans.
  const script = `(function () {
      var map = function (tag) {
        tag = String(tag || '').toLowerCase();
        if (tag.indexOf('ja') === 0) return 'ja';
        if (tag.indexOf('ko') === 0) return 'ko';
        if (tag.indexOf('zh') === 0) return /(^zh-(tw|hk|mo)\\b)|hant/.test(tag) ? 'zh-hant' : 'zh-hans';
        if (tag.indexOf('en') === 0) return 'en';
        return null;
      };
      var tags = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language]);
      var lang = 'en';
      for (var i = 0; i < tags.length; i++) { var m = map(tags[i]); if (m) { lang = m; break; } }
      location.replace('/' + lang + '/' + location.hash);
    })();`;
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(cfg.siteName ?? 'ABYRUS')}</title>
    <meta name="description" content="${escapeHtml((ui.en ?? ui[LANGS[0]]).home.description)}">
    <meta name="theme-color" content="#0a0b12">
    <link rel="canonical" href="${cfg.siteOrigin}/">
    ${alternates}
    <link rel="alternate" hreflang="x-default" href="${cfg.siteOrigin}/">
    <link rel="icon" type="image/svg+xml" href="/assets/favicon.svg">
    <meta property="og:type" content="website">
    <meta property="og:title" content="${escapeHtml(cfg.siteName ?? 'ABYRUS')}">
    <meta property="og:image" content="${cfg.siteOrigin}/assets/og.jpg">
    <meta name="twitter:card" content="summary_large_image">
    <link rel="stylesheet" href="/style.css?v=${cssHash}">
    <script>${script}</script>
  </head>
  <body class="root">
    <main id="main" class="root-main">
      <img class="root-logo" src="/assets/logo.webp" alt="${escapeHtml(cfg.siteName ?? 'ABYRUS')}" width="260" height="172">
      <p class="root-note">Choose your language / 言語を選んでください</p>
      <ul class="root-langs">${list}</ul>
    </main>
  </body>
</html>
`;
  writeFileSync(path.join(outDir, 'index.html'), html);
  written.push({ file: 'index.html', lang: '', id: 'root', blanks: 0 });
}

function build404() {
  const list = LANGS.map((l) => `<li><a href="/${l}/" lang="${HTML_LANG[l]}">${escapeHtml(ui[l].langName)}</a></li>`).join('');
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>404 | ${escapeHtml(cfg.siteName ?? 'ABYRUS')}</title>
    <meta name="robots" content="noindex">
    <meta name="theme-color" content="#0a0b12">
    <link rel="icon" type="image/svg+xml" href="/assets/favicon.svg">
    <link rel="stylesheet" href="/style.css?v=${cssHash}">
  </head>
  <body class="root">
    <main class="root-main">
      <img class="root-logo" src="/assets/logo.webp" alt="${escapeHtml(cfg.siteName ?? 'ABYRUS')}" width="260" height="172">
      <p class="root-note">404 - Page not found / ページが見つかりません</p>
      <ul class="root-langs">${list}</ul>
    </main>
  </body>
</html>
`;
  writeFileSync(path.join(outDir, '404.html'), html);
}

function buildSitemap(anyBlank) {
  const urls = written
    .filter((w) => w.id !== 'root')
    .map((w) => {
      const alts = LANGS.filter((l) => pageExists(w.id, l)).map((l) => `    <xhtml:link rel="alternate" hreflang="${HTML_LANG[l]}" href="${cfg.siteOrigin}/${l}/${w.id === 'home' ? '' : `${w.id}/`}"/>`).join('\n');
      return `  <url>\n    <loc>${cfg.siteOrigin}/${w.file.replace(/index\.html$/, '')}</loc>\n${alts}\n  </url>`;
    });
  writeFileSync(path.join(outDir, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join('\n')}\n</urlset>\n`);
  // While anything is still blank this is a draft: tell crawlers to stay away (the pages also carry noindex).
  writeFileSync(path.join(outDir, 'robots.txt'), anyBlank ? `# DRAFT build: blanks (【】) are left in site/config.json. Run \`node site/build.mjs --strict\` before publishing.\nUser-agent: *\nDisallow: /\n` : `User-agent: *\nAllow: /\n\nSitemap: ${cfg.siteOrigin}/sitemap.xml\n`);
}

// ------------------------------------------------------------------ run

function fail() {
  console.error(`site: ${problems.length} problem(s):`);
  for (const p of problems.slice(0, 40)) console.error(`  - ${p}`);
  process.exit(1);
}

writeStatic();
for (const lang of LANGS) {
  buildHome(lang);
  for (const id of [...COMMON_PAGES, 'funds']) if (`${lang}/${id}` in pages) buildDoc(lang, id);
  buildRates(lang);
}
buildRoot();
build404();
if (problems.length) fail();

const blankFiles = [...blankReport.entries()];
const configBlanks = Object.entries(flat).filter(([, v]) => (typeof v === 'object' ? Object.values(v).some(hasBlank) : hasBlank(v))).map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : v]);
buildSitemap(blankFiles.length > 0 || configBlanks.length > 0);

const pageCount = written.filter((w) => w.id !== 'root').length;
console.log(`site: built ${pageCount} pages in ${LANGS.length} languages -> site/dist/ (origin ${cfg.siteOrigin})`);
if (configBlanks.length) {
  console.log(`site: ${configBlanks.length} config value(s) still blank (site/config.json):`);
  for (const [k, v] of configBlanks) console.log(`  - ${k} = ${v}`);
}
if (blankFiles.length) {
  const total = blankFiles.reduce((n, [, s]) => n + s.size, 0);
  console.log(`site: ${blankFiles.length} page(s) still show a blank 【】 (${total} kinds in all). Those pages are built with noindex and robots.txt disallows everything.`);
}
console.log('site: URLs for App Store Connect (Japanese; replace /ja/ with /en/ /ko/ /zh-hans/ /zh-hant/ for the other languages):');
console.log(`  Privacy Policy URL : ${cfg.siteOrigin}/ja/privacy/`);
console.log(`  Support URL        : ${cfg.siteOrigin}/ja/support/`);
console.log(`  Marketing URL      : ${cfg.siteOrigin}/ja/`);
if (strict && (blankFiles.length > 0 || configBlanks.length > 0)) {
  console.error('site: --strict: blanks are left, so this is not ready to publish.');
  process.exit(1);
}
