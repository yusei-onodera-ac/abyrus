// ストア用スクリーンショットの「仕上げ」: 撮ったままの画面 (raw/<言語>/NN_name.png) に、見出しと背景を付けて、App Store Connect に
// そのまま上げられる大きさの PNG にする。ゲームは起動しない (撮影は capture.mjs)。
//
//   node tools/store/compose.mjs                       全言語・全画面・全サイズ
//   node tools/store/compose.mjs --lang ja,en          言語を絞る
//   node tools/store/compose.mjs --shot home,battle    画面を絞る
//   node tools/store/compose.mjs --size large          サイズを絞る (large | medium)
//
// 出力: <storeRoot>/screenshots/<言語>/<サイズ名>/NN_name.png と、言語ごとの一覧 <言語>/contact_<言語>.png。
// 見出しは captions.json。文字は、ヘッドレス Chrome で HTML を描いて PNG にする (フォントは src/game/i18n/fonts.ts と同じ並び)。
// 出力の PNG はアルファ無しの RGB に書き直す (App Store Connect は「アルファチャンネルや透明部分を含められない」)。
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { LANGS, here, repoRoot, rawDir, shotsDir, loadPuppeteer, launchChrome } from './lib.mjs';

/**
 * 出すサイズ (iPhone のみ。iPad は、アプリが iPadOS に対応するときだけ要るので出さない)。
 * 出典: https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications
 *  - large (Dynamic Island の大きい画面: 6.9 インチ) 1320x2868。縦向き。ここに 1 組あれば、小さい画面へは自動で縮小される。
 *  - medium (Dynamic Island の標準の画面: 6.3 インチ) 1206x2622。必須の欄の側。念のため両方出す。
 */
export const SIZES = [
  { id: 'large', name: 'iphone-large-1320x2868', w: 1320, h: 2868 },
  { id: 'medium', name: 'iphone-medium-1206x2622', w: 1206, h: 2622 },
];

// ---- フォント: src/game/i18n/fonts.ts の 'sans' と同じ並び (Arial の次に、言語ごとの字形を出すフォント)
const SANS = {
  ja: '"Hiragino Kaku Gothic ProN", "Noto Sans JP"',
  en: '"Hiragino Kaku Gothic ProN", "Noto Sans JP"',
  ko: '"Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR"',
  'zh-Hans': '"PingFang SC", "Microsoft YaHei", "Noto Sans SC"',
  'zh-Hant': '"PingFang TC", "Microsoft JhengHei", "Noto Sans TC"',
};
/** この Windows で、見出しの字を実際に描くフォント (CDP で確かめる。Arial は太字で Arial Black になる)。ここに無いフォントで描かれたら、字形が違うので失敗にする。 */
const EXPECTED_FONTS = {
  ja: ['Arial', 'Arial Black', 'Noto Sans JP'],
  en: ['Arial', 'Arial Black'],
  ko: ['Arial', 'Arial Black', 'Malgun Gothic'],
  'zh-Hans': ['Arial', 'Arial Black', 'Microsoft YaHei'],
  // Chrome は、微軟正黑體 (Microsoft JhengHei の繁體字の名前) という名で答える
  'zh-Hant': ['Arial', 'Arial Black', 'Microsoft JhengHei', '微軟正黑體'],
};
const HTML_LANG = { ja: 'ja', en: 'en', ko: 'ko', 'zh-Hans': 'zh-Hans', 'zh-Hant': 'zh-Hant' };

// ---- 見出しの検査 (用語集 docs/I18N.md §5 とのずれを、書いた時点で止める)
/** 使わない語: ギルド・キャラクター (用語集: 同盟 / キャラ = Hero)。「ガチャ」は、英語・韓国語・中国語では使わない (日本語は、画面が「ガチャ」と出すので、合わせる)。 */
const FORBIDDEN = {
  ja: /ギルド|キャラクター/,
  en: /gacha|guild|character/i,
  ko: /가챠|뽑기|길드|캐릭터/,
  'zh-Hans': /抽卡|公会|角色/,
  'zh-Hant': /抽卡|公會|角色/,
};
/** 数の縮め書き (万/億/兆/K/M) の禁止: 数は全桁。 */
const ABBREV = /\d\s*[万億兆萬亿만억]|\d+\s?[KkMm]\b/;
/** その画面の見出しに入っていてほしい用語 (言語ごと。1 つでも含めば合格)。 */
const REQUIRED = {
  '01_home': { ja: ['放置報酬'], en: ['Idle Rewards'], ko: ['방치 보상'], 'zh-Hans': ['挂机奖励'], 'zh-Hant': ['掛機獎勵'] },
  '02_hero': { ja: ['キャラ'], en: ['hero'], ko: ['영웅'], 'zh-Hans': ['英雄'], 'zh-Hant': ['英雄'] },
  '03_summon': { ja: ['ガチャ', '召喚'], en: ['Summon'], ko: ['소환'], 'zh-Hans': ['召唤'], 'zh-Hant': ['召喚'] },
  '04_battle': { ja: ['キャラ'], en: ['hero'], ko: ['영웅'], 'zh-Hans': ['英雄'], 'zh-Hant': ['英雄'] },
  '05_village': { ja: ['村'], en: ['village'], ko: ['마을'], 'zh-Hans': ['村庄'], 'zh-Hant': ['村莊'] },
  '06_roster': { ja: ['前衛', '編成'], en: ['Front', 'Party'], ko: ['전위', '편성'], 'zh-Hans': ['前排', '编队'], 'zh-Hant': ['前排', '編隊'] },
};
/** 簡体字の見出しに繁體字だけの字が、繁體字の見出しに簡体字だけの字が混ざっていないか (字形違いの取り違え) */
const ONLY_HANT = '離開獎勵掛機個擴屬與強還戰組隊術邊來並過這為從點裡麼體總會對應當時';
const ONLY_HANS = '离开奖励挂个扩属与强还战组队术边来并过这为从点里么体总会对应当时';

function lintCaptions(cap) {
  const errors = [];
  for (const lang of LANGS) {
    for (const [id, lines] of Object.entries(cap.captions[lang] ?? {})) {
      const text = lines.join('');
      if (lines.length < 1 || lines.length > 2) errors.push(`${lang}/${id}: 行数は 1〜2 (いま ${lines.length})`);
      if (FORBIDDEN[lang].test(text)) errors.push(`${lang}/${id}: 用語集にない語 (${text})`);
      if (ABBREV.test(text)) errors.push(`${lang}/${id}: 数を縮めて書いている (${text})`);
      const need = REQUIRED[id]?.[lang];
      if (need && !need.some((w) => text.toLowerCase().includes(w.toLowerCase()))) errors.push(`${lang}/${id}: 用語 (${need.join(' / ')}) が入っていない (${text})`);
      if (lang === 'zh-Hans' && [...text].some((c) => ONLY_HANT.includes(c))) errors.push(`${lang}/${id}: 繁體字の字が混ざっている (${text})`);
      if (lang === 'zh-Hant' && [...text].some((c) => ONLY_HANS.includes(c))) errors.push(`${lang}/${id}: 簡体字の字が混ざっている (${text})`);
    }
    for (const id of cap.shots) if (!cap.captions[lang]?.[id]) errors.push(`${lang}/${id}: 見出しがない`);
  }
  if (errors.length) throw new Error('captions.json の検査に失敗:\n  ' + errors.join('\n  '));
}

/** fonts.ts とこのファイルの並びがずれていないか (どちらかだけ直した、を見つける) */
function checkFontsInSync() {
  const src = readFileSync(path.join(repoRoot, 'src', 'game', 'i18n', 'fonts.ts'), 'utf8');
  for (const [lang, stack] of Object.entries(SANS)) {
    if (!src.includes(stack)) throw new Error(`fonts.ts の ${lang} の sans が、compose.mjs の SANS と違います: ${stack}`);
  }
}

// ---- PNG: Chrome の PNG は RGBA。アルファを外した RGB に書き直す (App Store Connect はアルファを許さない)
function readChunks(buf) {
  if (buf.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('PNG ではありません');
  const chunks = [];
  for (let pos = 8; pos < buf.length; ) {
    const len = buf.readUInt32BE(pos);
    chunks.push({ type: buf.toString('ascii', pos + 4, pos + 8), data: buf.subarray(pos + 8, pos + 8 + len) });
    pos += 12 + len;
  }
  return chunks;
}

export function pngInfo(buf) {
  const ihdr = readChunks(buf).find((c) => c.type === 'IHDR').data;
  return { width: ihdr.readUInt32BE(0), height: ihdr.readUInt32BE(4), bitDepth: ihdr[8], colorType: ihdr[9], interlace: ihdr[12] };
}

export function decodePng(buf) {
  const chunks = readChunks(buf);
  const { width: w, height: h, bitDepth, colorType, interlace } = pngInfo(buf);
  if (bitDepth !== 8 || interlace !== 0 || (colorType !== 6 && colorType !== 2)) throw new Error(`想定外の PNG (depth ${bitDepth}, type ${colorType}, interlace ${interlace})`);
  const bpp = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(chunks.filter((c) => c.type === 'IDAT').map((c) => c.data)));
  const stride = w * bpp;
  const out = new Uint8Array(h * stride);
  // 行ごとに、フィルタの種類で内側のループを分ける (種類の判定を 1 バイトごとにしない)
  for (let y = 0; y < h; y++) {
    const ft = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const dst = y * stride;
    const up = dst - stride;
    switch (ft) {
      case 0:
        for (let x = 0; x < stride; x++) out[dst + x] = raw[src + x];
        break;
      case 1:
        for (let x = 0; x < bpp; x++) out[dst + x] = raw[src + x];
        for (let x = bpp; x < stride; x++) out[dst + x] = (raw[src + x] + out[dst + x - bpp]) & 255;
        break;
      case 2:
        for (let x = 0; x < stride; x++) out[dst + x] = (raw[src + x] + (y > 0 ? out[up + x] : 0)) & 255;
        break;
      case 3:
        for (let x = 0; x < stride; x++) out[dst + x] = (raw[src + x] + (((x >= bpp ? out[dst + x - bpp] : 0) + (y > 0 ? out[up + x] : 0)) >> 1)) & 255;
        break;
      case 4:
        for (let x = 0; x < stride; x++) {
          const a = x >= bpp ? out[dst + x - bpp] : 0;
          const b = y > 0 ? out[up + x] : 0;
          const c = x >= bpp && y > 0 ? out[up + x - bpp] : 0;
          const p = a + b - c;
          const pa = Math.abs(p - a);
          const pb = Math.abs(p - b);
          const pc = Math.abs(p - c);
          out[dst + x] = (raw[src + x] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
        }
        break;
      default:
        throw new Error(`知らないフィルタ ${ft}`);
    }
  }
  return { w, h, bpp, pixels: out };
}

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

/** RGBA (または RGB) の PNG を、アルファ無しの RGB PNG にする。透明な画素があれば、失敗にする。 */
export function toRgbPng(buf) {
  const { w, h, bpp, pixels } = decodePng(buf);
  const rowBytes = w * 3;
  const rows = new Uint8Array(h * (rowBytes + 1));
  const rgb = new Uint8Array(rowBytes);
  for (let y = 0; y < h; y++) {
    let s = y * w * bpp;
    for (let x = 0, o = 0; x < w; x++, s += bpp, o += 3) {
      if (bpp === 4 && pixels[s + 3] !== 255) throw new Error(`透明な画素があります (${x},${y})`);
      rgb[o] = pixels[s];
      rgb[o + 1] = pixels[s + 1];
      rgb[o + 2] = pixels[s + 2];
    }
    // フィルタは「左との差 (Sub)」にそろえる (ゲームの絵は横に似た色が続くので、よく縮む)
    const base = y * (rowBytes + 1);
    rows[base] = 1;
    for (let i = 0; i < 3; i++) rows[base + 1 + i] = rgb[i];
    for (let i = 3; i < rowBytes; i++) rows[base + 1 + i] = (rgb[i] - rgb[i - 3]) & 255;
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // ビット深度
  ihdr[9] = 2; // 色の種類 2 = RGB (アルファ無し)
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', ihdr),
    chunk('sRGB', Buffer.from([0])), // sRGB の画像だと明示する
    chunk('IDAT', zlib.deflateSync(rows, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---- 1 枚の絵 (HTML)
const dataUri = (buf) => `data:image/png;base64,${buf.toString('base64')}`;

/** 星屑 (決まった並び: 毎回同じ絵になる) */
function sparkles(w, h, seed) {
  let a = seed >>> 0;
  const rnd = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const dots = [];
  for (let i = 0; i < 46; i++) {
    const size = 3 + rnd() * 7;
    dots.push(`<i style="left:${(rnd() * w).toFixed(0)}px;top:${(rnd() * h).toFixed(0)}px;width:${size.toFixed(1)}px;height:${size.toFixed(1)}px;opacity:${(0.25 + rnd() * 0.55).toFixed(2)}"></i>`);
  }
  return dots.join('');
}

function pageHtml({ lang, lines, rawPng, size, index }) {
  const s = size.w / 1320; // 1320 幅で設計して、幅の比で拡縮
  const px = (n) => `${(n * s).toFixed(2)}px`;
  const screenW = 1150 * s;
  const screenH = (screenW * 16) / 9;
  const bottom = 100 * s;
  const screenTop = size.h - bottom - screenH;
  const screenLeft = (size.w - screenW) / 2;
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return `<!doctype html><html lang="${HTML_LANG[lang]}"><head><meta charset="utf-8"><style>
  *{margin:0;padding:0;box-sizing:border-box}
  html,body{width:${size.w}px;height:${size.h}px;overflow:hidden;background:#0a0b12}
  body{position:relative;font-family:Arial,${SANS[lang]},sans-serif;
    background:
      radial-gradient(ellipse ${px(1100)} ${px(760)} at 50% ${px(330)}, rgba(255,196,92,0.20), rgba(255,196,92,0) 70%),
      radial-gradient(ellipse ${px(1300)} ${px(1300)} at 88% 78%, rgba(86,64,204,0.42), rgba(86,64,204,0) 68%),
      radial-gradient(ellipse ${px(1100)} ${px(1100)} at 6% 96%, rgba(60,40,150,0.30), rgba(60,40,150,0) 70%),
      linear-gradient(180deg,#0a0b12 0%,#10112a 42%,#1b1950 100%)}
  .dots i{position:absolute;border-radius:50%;background:#ffd983;box-shadow:0 0 ${px(14)} rgba(255,205,110,.9)}
  .head{position:absolute;left:0;top:0;width:${size.w}px;height:${px(Math.round(screenTop / s - 10))};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${px(34)}}
  .orn{display:flex;align-items:center;gap:${px(18)}}
  .orn b{display:block;height:${px(4)};width:${px(150)};background:linear-gradient(90deg,rgba(231,185,95,0),#e7b95f)}
  .orn b.r{background:linear-gradient(270deg,rgba(231,185,95,0),#e7b95f)}
  .orn u{display:block;width:${px(20)};height:${px(20)};background:#f3cd7a;transform:rotate(45deg);box-shadow:0 0 ${px(18)} rgba(255,205,110,.8)}
  .cap{text-align:center;font-weight:800;line-height:1.24;letter-spacing:.015em;color:#fff6e2;text-shadow:0 ${px(4)} ${px(26)} rgba(0,0,0,.55)}
  .cap div{white-space:nowrap}
  .cap div:last-child{background:linear-gradient(180deg,#ffe49a 10%,#e9a93c 100%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;text-shadow:none;filter:drop-shadow(0 ${px(4)} ${px(14)} rgba(0,0,0,.5))}
  .screen{position:absolute;left:${screenLeft.toFixed(2)}px;top:${screenTop.toFixed(2)}px;width:${screenW.toFixed(2)}px;height:${screenH.toFixed(2)}px;border-radius:${px(50)};overflow:hidden;
    box-shadow:0 0 0 ${px(3)} rgba(231,185,95,.65),0 ${px(50)} ${px(140)} rgba(0,0,0,.7),0 0 ${px(130)} rgba(255,190,80,.24)}
  .screen img{display:block;width:100%;height:100%}
  </style></head><body>
  <div class="dots">${sparkles(size.w, size.h, 7000 + index)}</div>
  <div class="head"><div class="orn"><b></b><u></u><b class="r"></b></div><div class="cap" id="cap">${lines.map((l) => `<div>${esc(l)}</div>`).join('')}</div></div>
  <div class="screen"><img id="shot" src="${dataUri(rawPng)}"></div>
  </body></html>`;
}

/** 見出しの文字の大きさを、最も長い行が幅の 86% に収まるまで縮める。 (どの言語でも同じ大きさの上限から始める) */
async function fitCaption(page, size) {
  return page.evaluate(
    async (maxPx, availPx) => {
      await document.fonts.ready;
      await document.getElementById('shot').decode();
      const cap = document.getElementById('cap');
      let fs = maxPx;
      for (; fs > 20; fs -= 1) {
        cap.style.fontSize = `${fs}px`;
        const widest = Math.max(...[...cap.children].map((d) => d.scrollWidth));
        if (widest <= availPx) break;
      }
      cap.style.fontSize = `${fs}px`;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return fs;
    },
    Math.round(108 * (size.w / 1320)),
    Math.round(size.w * 0.86),
  );
}

/** 見出しの字を描いたフォントの一覧 (CDP)。期待のフォント以外で描かれていたら、字形が違うので失敗にする。 */
async function usedFonts(page, lang) {
  const cdp = await page.createCDPSession();
  try {
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
    const names = new Map();
    for (const sel of ['#cap > div:first-child', '#cap > div:last-child']) {
      const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: sel });
      const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
      for (const f of fonts) names.set(f.familyName, (names.get(f.familyName) ?? 0) + f.glyphCount);
    }
    const bad = [...names.keys()].filter((n) => !EXPECTED_FONTS[lang].includes(n));
    if (bad.length) throw new Error(`[${lang}] 見出しが想定外のフォントで描かれました: ${bad.join(', ')} (期待: ${EXPECTED_FONTS[lang].join(', ')})`);
    return [...names].map(([n, g]) => `${n}x${g}`).join(' ');
  } finally {
    await cdp.detach();
  }
}

// ---- 一覧 (言語ごとに 6 枚を並べた確認用の 1 枚)
function contactHtml(cards) {
  const w = 330;
  const gap = 36;
  const imgs = cards.map((b) => `<img src="${dataUri(b)}" style="width:${w}px;border-radius:18px">`).join('');
  const width = cards.length * w + (cards.length + 1) * gap;
  const height = Math.round((w * 2868) / 1320) + gap * 2;
  return { width, height, html: `<!doctype html><html><body style="margin:0;background:#07080e;display:flex;gap:${gap}px;padding:${gap}px;width:${width}px;height:${height}px;box-sizing:border-box;overflow:hidden">${imgs}</body></html>` };
}

// ---- 実行
const argv = process.argv.slice(2);
const flag = (name) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};

async function main() {
  const cap = JSON.parse(readFileSync(path.join(here, 'captions.json'), 'utf8'));
  lintCaptions(cap);
  checkFontsInSync();
  const langs = (flag('lang') ?? LANGS.join(',')).split(',').filter((l) => LANGS.includes(l));
  const onlyShots = flag('shot')?.split(',');
  const sizes = SIZES.filter((z) => !flag('size') || flag('size').split(',').includes(z.id));
  const shots = cap.shots.filter((id) => !onlyShots || onlyShots.some((o) => id.includes(o)));

  const puppeteer = loadPuppeteer();
  const browser = await launchChrome(puppeteer);
  let count = 0;
  try {
    const page = await browser.newPage();
    for (const lang of langs) {
      for (const size of sizes) {
        const dir = path.join(shotsDir, lang, size.name);
        mkdirSync(dir, { recursive: true });
        for (const id of shots) {
          const rawFile = path.join(rawDir, lang, `${id}.png`);
          let rawPng;
          try {
            rawPng = readFileSync(rawFile);
          } catch {
            throw new Error(`撮影済みの画面がありません: ${rawFile} (先に node tools/store/capture.mjs)`);
          }
          const info = pngInfo(rawPng);
          if (info.width !== 1440 || info.height !== 2560) throw new Error(`${rawFile} は 1440x2560 ではありません (${info.width}x${info.height})`);
          await page.setViewport({ width: size.w, height: size.h, deviceScaleFactor: 1 });
          await page.setContent(pageHtml({ lang, lines: cap.captions[lang][id], rawPng, size, index: cap.shots.indexOf(id) }), { waitUntil: 'load' });
          const fs = await fitCaption(page, size);
          const fonts = await usedFonts(page, lang);
          const shotBuf = Buffer.from(await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: size.w, height: size.h } }));
          const out = toRgbPng(shotBuf);
          const got = pngInfo(out);
          if (got.width !== size.w || got.height !== size.h || got.colorType !== 2 || got.bitDepth !== 8) throw new Error(`出力の形が想定と違います: ${JSON.stringify(got)}`);
          writeFileSync(path.join(dir, `${id}.png`), out);
          count++;
          console.log(`[${lang}] ${size.name}/${id}.png  文字 ${fs}px  フォント ${fonts}  ${(out.length / 1024).toFixed(0)} KB`);
        }
      }
      // 一覧は、大きいサイズの全画面が出そろっているとき作る (一部だけ作り直したときも、ディスクの絵から作り直す)
      const large = SIZES[0];
      const bigOnes = [];
      for (const id of cap.shots) {
        try {
          bigOnes.push(readFileSync(path.join(shotsDir, lang, large.name, `${id}.png`)));
        } catch {
          break;
        }
      }
      if (sizes.includes(large) && bigOnes.length === cap.shots.length) {
        const c = contactHtml(bigOnes);
        await page.setViewport({ width: c.width, height: c.height, deviceScaleFactor: 1 });
        await page.setContent(c.html, { waitUntil: 'load' });
        await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
        const buf = toRgbPng(Buffer.from(await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: c.width, height: c.height } })));
        writeFileSync(path.join(shotsDir, lang, `contact_${lang}.png`), buf);
        count++;
        console.log(`[${lang}] contact_${lang}.png`);
      }
    }
  } finally {
    await browser.close();
  }
  console.log(`仕上げが終わりました: ${count} ファイル → ${shotsDir}`);
}

// import されたとき (テストなど) は実行しない
if (process.argv[1]?.endsWith('compose.mjs')) {
  await main();
  process.exit(0);
}
