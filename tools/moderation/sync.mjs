// 禁止語のフィルタ (src/game/moderation/) を、Cloud Functions (functions/src/) に写す。functions/ は別のパッケージで、
// ゲーム側のファイルを import できないため。写したファイルは、直接は直さない (ここで作り直す)。
//
//   node tools/moderation/sync.mjs           写す
//   node tools/moderation/sync.mjs --check   写しが古ければ、失敗にする (変えない)
//   node tools/moderation/sync.mjs --words   初期の語の一覧を JSON で出す (運営が、管理画面の config/moderation に貼る)
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const COPIES = [
  { from: 'src/game/moderation/filter.ts', to: 'functions/src/moderationFilter.ts' },
  { from: 'src/game/moderation/words.ts', to: 'functions/src/moderationWords.ts', rewrite: (text) => text.replace("from './filter'", "from './moderationFilter'") },
];

export function copyOf(entry) {
  const source = readFileSync(path.join(root, entry.from), 'utf8').replace(/\r\n/g, '\n');
  const body = entry.rewrite ? entry.rewrite(source) : source;
  return `// ※ 写し: ${entry.from} から、\`node tools/moderation/sync.mjs\` が作ったファイル。直接は直さない (元を直して、もう一度写す)。\n${body}`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--words')) {
    // words.ts は import type だけ持つので、型を外して読み込む (Node の型の取り除きに任せる)
    const mod = await import(new URL('../../src/game/moderation/words.ts', import.meta.url).href);
    console.log(JSON.stringify({ words: mod.INITIAL_WORDS }, null, 2));
  } else {
    const check = process.argv.includes('--check');
    let stale = 0;
    for (const entry of COPIES) {
      const want = copyOf(entry);
      const file = path.join(root, entry.to);
      let have = '';
      try {
        have = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
      } catch {
        // まだ無い
      }
      if (have === want) continue;
      stale++;
      if (check) console.log(`古い: ${entry.to}`);
      else {
        writeFileSync(file, want);
        console.log(`写した: ${entry.to}`);
      }
    }
    if (check && stale > 0) {
      console.log('node tools/moderation/sync.mjs で写してください');
      process.exit(1);
    }
    if (check) console.log('写しは、元と同じです');
  }
}
