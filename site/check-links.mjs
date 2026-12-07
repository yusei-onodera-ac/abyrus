// Checks the built site (site/dist) the way a crawler and a visitor would meet it. Node standard library only.
//
//   node site/build.mjs && node site/check-links.mjs        exit 1 when anything below fails
//
//   - every internal link (a href, img src, stylesheet, icon, og:image) points at a file that exists, and every #fragment at an id that exists
//   - every page's canonical and hreflang alternates exist, and the alternates are reciprocal (if A lists B, B lists A)
//   - sitemap.xml lists every page (not 404 / the root redirector) and every URL in it exists
//   - nothing is loaded from another site (no external img / script / stylesheet / font / css url()): links to other sites are plain <a>
//   - no leftover {{token}}, "undefined" or "[object Object]" in a page; every page has a title, a description, a lang and one h1
//   - every file under assets/ is 300 KB or smaller
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), 'dist');
if (!existsSync(dist)) {
  console.error('check-links: site/dist does not exist. Run: node site/build.mjs');
  process.exit(1);
}

const errors = [];
const fail = (where, msg) => errors.push(`${where}: ${msg}`);
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const files = walk(dist);
const rel = (f) => path.relative(dist, f).split(path.sep).join('/');
const htmlFiles = files.filter((f) => f.endsWith('.html'));
const read = (f) => readFileSync(f, 'utf8');

/** The file a site path ("/ja/terms/", "/assets/x.jpg?v=1") is served from, or null. */
function fileOf(urlPath) {
  const clean = decodeURIComponent(urlPath.split('#')[0].split('?')[0]);
  const target = clean.endsWith('/') ? `${clean}index.html` : clean;
  const file = path.join(dist, ...target.split('/').filter(Boolean));
  if (existsSync(file) && statSync(file).isFile()) return file;
  if (!path.extname(target)) {
    const dir = path.join(dist, ...target.split('/').filter(Boolean), 'index.html');
    if (existsSync(dir)) return dir;
  }
  return null;
}

const idsCache = new Map();
const idsOf = (file) => {
  if (!idsCache.has(file)) idsCache.set(file, new Set([...read(file).matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])));
  return idsCache.get(file);
};

const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([\w:-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
const unescapeHtml = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

// the origin the pages were built for: the root page's canonical
const rootHtml = read(path.join(dist, 'index.html'));
const origin = (/<link rel="canonical" href="([^"]+?)\/?"/.exec(rootHtml) ?? [])[1];
if (!origin) fail('index.html', 'no canonical link (cannot tell the site origin)');

/** Checks one URL found in `page`. `kind`: 'link' (an <a>, may be external) or 'load' (a resource: must be on this site). */
function checkUrl(page, raw, kind) {
  const url = unescapeHtml(raw.trim());
  if (!url || url.startsWith('mailto:') || url.startsWith('tel:')) return;
  if (/^https?:\/\//.test(url)) {
    if (origin && (url === origin || url.startsWith(`${origin}/`))) {
      const local = url.slice(origin.length) || '/';
      if (!fileOf(local)) fail(page, `${kind}: ${url} does not exist in dist`);
      else if (url.includes('#')) checkFragment(page, local);
      return;
    }
    if (kind === 'load') fail(page, `loads a resource from another site: ${url}`);
    else if (!url.startsWith('https://')) fail(page, `link to another site is not https: ${url}`);
    return;
  }
  if (url.startsWith('//')) return fail(page, `protocol-relative URL: ${url}`);
  if (url === '#') return fail(page, 'a link that goes nowhere (href="#")');
  let target;
  if (url.startsWith('#')) target = `/${page.replace(/index\.html$/, '')}${url}`;
  else if (url.startsWith('/')) target = url;
  else target = `/${path.posix.join(path.posix.dirname(page), url)}`;
  if (!fileOf(target)) return fail(page, `${kind}: ${url} does not exist in dist`);
  if (target.includes('#')) checkFragment(page, target);
}
function checkFragment(page, target) {
  const file = fileOf(target);
  const frag = decodeURIComponent(target.split('#')[1] ?? '');
  if (file && frag && file.endsWith('.html') && !idsOf(file).has(frag)) fail(page, `#${frag} is not an id in ${rel(file)}`);
}

const alternates = new Map(); // page -> Map(hreflang -> path)
for (const file of htmlFiles) {
  const page = rel(file);
  const html = read(file);
  // --- links and resources
  for (const m of html.matchAll(/<a\s[^>]*?href="([^"]*)"[^>]*>/g)) checkUrl(page, m[1], 'link');
  for (const m of html.matchAll(/<(img|source|script|iframe|video|audio)\s[^>]*?src="([^"]*)"/g)) checkUrl(page, m[2], 'load');
  for (const m of html.matchAll(/<link\s[^>]*>/g)) {
    const a = attrs(m[0]);
    if (!a.href) continue;
    if (a.rel === 'canonical' || a.rel === 'alternate') continue; // (checked below)
    checkUrl(page, a.href, 'load');
  }
  for (const m of html.matchAll(/<meta\s[^>]*property="og:image"[^>]*content="([^"]*)"/g)) checkUrl(page, m[1], 'load');
  if (/<script[^>]*\ssrc=/.test(html)) fail(page, 'has an external <script src>');
  if (/@import|url\(\s*['"]?https?:/.test(html)) fail(page, 'loads CSS or fonts from another site');
  // --- canonical and hreflang
  const canonical = (/<link rel="canonical" href="([^"]+)"/.exec(html) ?? [])[1];
  const isRoot = page === 'index.html';
  const is404 = page === '404.html';
  if (!is404) {
    if (!canonical) fail(page, 'no canonical link');
    else if (origin && !canonical.startsWith(`${origin}/`)) fail(page, `canonical is not on the site origin: ${canonical}`);
    else if (!fileOf(canonical.slice(origin.length))) fail(page, `canonical does not exist: ${canonical}`);
    else if (!isRoot && fileOf(canonical.slice(origin.length)) !== file) fail(page, `canonical points at another page: ${canonical}`);
  }
  const alts = new Map();
  for (const m of html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)) {
    const local = origin && m[2].startsWith(`${origin}/`) ? m[2].slice(origin.length) : null;
    if (!local) fail(page, `hreflang ${m[1]} is not on the site origin: ${m[2]}`);
    else if (!fileOf(local)) fail(page, `hreflang ${m[1]} target does not exist: ${m[2]}`);
    else alts.set(m[1], local);
  }
  alternates.set(page, alts);
  // --- page sanity
  if (!is404 && !isRoot) {
    if (!/<title>[^<]+<\/title>/.test(html)) fail(page, 'no <title>');
    if (!/<meta name="description" content="[^"]+"/.test(html)) fail(page, 'no meta description');
    if ((html.match(/<h1[\s>]/g) ?? []).length !== 1) fail(page, `has ${(html.match(/<h1[\s>]/g) ?? []).length} <h1> (want exactly 1)`);
  }
  if (!/<html lang="[^"]+"/.test(html)) fail(page, 'no lang on <html>');
  if (!/<meta name="viewport"/.test(html)) fail(page, 'no viewport meta');
  for (const m of html.matchAll(/<img\s[^>]*>/g)) if (!/\salt="/.test(m[0])) fail(page, `an image with no alt attribute: ${m[0].slice(0, 80)}`);
  const visible = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
  if (/\{\{[^}]*\}\}/.test(visible)) fail(page, `leftover token: ${/\{\{[^}]*\}\}/.exec(visible)[0]}`);
  if (/>[^<]*(undefined|\[object Object\]|NaN%)[^<]*</.test(visible)) fail(page, 'the page shows "undefined", "[object Object]" or "NaN%"');
}

// reciprocal hreflang: if A lists B (in another language), B lists A
for (const [page, alts] of alternates) {
  for (const [lang, local] of alts) {
    if (lang === 'x-default') continue; // (the top page's x-default is the language chooser at /, which lists no page back)
    const other = fileOf(local);
    if (!other || other === path.join(dist, page)) continue;
    const back = alternates.get(rel(other));
    const here = `/${page.replace(/index\.html$/, '')}`;
    if (back && ![...back.values()].includes(here)) fail(page, `hreflang ${lang} -> ${local}, but that page does not list this one back`);
  }
}

// sitemap
const sitemapFile = path.join(dist, 'sitemap.xml');
if (!existsSync(sitemapFile)) fail('sitemap.xml', 'missing');
else {
  const xml = read(sitemapFile);
  const listed = new Set();
  for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const local = origin && m[1].startsWith(`${origin}/`) ? m[1].slice(origin.length) : null;
    if (!local || !fileOf(local)) fail('sitemap.xml', `<loc> does not exist: ${m[1]}`);
    else listed.add(fileOf(local));
  }
  for (const m of xml.matchAll(/<xhtml:link[^>]*href="([^"]+)"/g)) {
    const local = origin && m[1].startsWith(`${origin}/`) ? m[1].slice(origin.length) : null;
    if (!local || !fileOf(local)) fail('sitemap.xml', `alternate link does not exist: ${m[1]}`);
  }
  for (const file of htmlFiles) {
    const page = rel(file);
    if (page === 'index.html' || page === '404.html') continue;
    if (!listed.has(file)) fail('sitemap.xml', `does not list ${page}`);
  }
}
if (!existsSync(path.join(dist, 'robots.txt'))) fail('robots.txt', 'missing');

// images and other assets: 300 KB at most each
const LIMIT = 300 * 1024;
for (const f of files.filter((x) => rel(x).startsWith('assets/'))) {
  const size = statSync(f).size;
  if (size > LIMIT) fail(rel(f), `${(size / 1024).toFixed(0)} KB (the limit is 300 KB)`);
}
// the stylesheet loads nothing from outside
const css = read(path.join(dist, 'style.css'));
if (/@import|url\(\s*['"]?(https?:)?\/\//.test(css)) fail('style.css', 'loads something from another site');
for (const m of css.matchAll(/url\(\s*['"]?([^)'"]+)/g)) if (!m[1].startsWith('data:') && !fileOf(m[1])) fail('style.css', `url(${m[1]}) does not exist`);

const pageCount = htmlFiles.length;
if (errors.length) {
  console.error(`check-links: ${errors.length} problem(s) in ${pageCount} pages:`);
  for (const e of errors.slice(0, 80)) console.error(`  - ${e}`);
  if (errors.length > 80) console.error(`  ... and ${errors.length - 80} more`);
  process.exit(1);
}
console.log(`check-links: ok - ${pageCount} pages, ${files.length} files (links, fragments, canonical, hreflang, sitemap, no external loads, assets <= 300 KB)`);
