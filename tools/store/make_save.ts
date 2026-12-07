// ストア用スクリーンショットの「進んだセーブ」を作る (tools/store/save.mjs が rolldown で束ねて、node で実行する)。
// ゲーム自身のコード (SaveSystem・VillageSystem・LocalAllianceBackend ...) でセーブを組み立てるので、ゲームで作れる状態だけになる。
// 入力は環境変数: STORE_LANG (ja en ko zh-Hans zh-Hant) と STORE_NOW (ゲームの時計の「いま」, epoch ms)。標準出力に JSON を出す。
import { SaveSystem, type SaveData, type PlacedBuilding, type Wanderer } from '../../src/game/systems/SaveSystem';
import { BigNumber } from '../../src/game/systems/BigNumber';
import { HERO_ROSTER, createHeroInstance } from '../../src/game/data/heroes';
import { isHeroReleased } from '../../src/game/data/heroRelease';
import { EQUIP_DEFS } from '../../src/game/data/equipment';
import { MAX_SKILL_SLOTS } from '../../src/game/data/skills';
import { VillageSystem } from '../../src/game/systems/VillageSystem';
import { AllianceService } from '../../src/game/alliance/AllianceService';
import { LocalAllianceBackend } from '../../src/game/alliance/LocalAllianceBackend';
import { setLanguage, isLanguage } from '../../src/game/i18n';
import { getBuilding, type BuildingKind } from '../../src/game/data/village';
import { staminaMaxFor } from '../../src/game/data/playerLevel';
import { allianceStaminaBonus } from '../../src/game/data/alliance';
import type { EquipSlot, HeroData } from '../../src/game/types';

const lang = process.env.STORE_LANG ?? 'ja';
if (!isLanguage(lang)) throw new Error(`unknown language: ${lang}`);
const NOW = Number(process.env.STORE_NOW);
if (!Number.isFinite(NOW)) throw new Error('STORE_NOW is required (epoch ms)');
setLanguage(lang, { persist: false });

const HOUR = 3600_000;
const save: SaveData = SaveSystem.createDefault();
save.settings.language = lang;

// ---- プレイヤー: 中盤 (Lv48、本編 74 面まで。キャラのレベルも 75 面に見合う 25〜45 前後: 強すぎると戦闘が一瞬で終わり、撮れない)。名前はゲームの初期値のまま (個人の名前は入れない)。
save.playerLevel = 48;
save.playerExp = 0;
save.stageProgress = 74;
save.gold = new BigNumber(2_486_350).toJSON();
save.gems = 6400;
save.skillEssence = 1240;
save.phaseMaterials = 42;
save.items = { exp_s: 180, exp_m: 64, exp_l: 12, exp_xl: 2, equip_essence: 340 };
save.staminaAt = NOW;
save.tutorial = { opening: true, step: 99, done: true, village: { step: 99, done: true }, rev: 1 };
save.storyFlags.regionIntro = save.storyFlags.regionIntro.map((_, i) => i <= 2);
save.storyFlags.regionOutro = save.storyFlags.regionOutro.map((_, i) => i <= 1);
// 今日のログインボーナスと朝夕の補給は受け取り済み (起動時のポップアップが出ない)。日付はゲームの時計の日。
const today = new Date(NOW);
const two = (n: number): string => String(n).padStart(2, '0');
const monthKey = `${today.getFullYear()}-${two(today.getMonth() + 1)}`;
save.loginBonus = { month: monthKey, claimed: Array.from({ length: today.getDate() }, (_, i) => i + 1) };
save.supply = { day: `${monthKey}-${two(today.getDate())}`, claimed: ['morning', 'evening'], bonus: true };
// 放置報酬は 6 時間半たまっている (受け取るボタンが生きた状態)
save.idle = { lastClaimAt: NOW - 6.5 * HOUR, adDay: '', adCount: 0 };
save.infiniteMode = { bestScore: 184_620, bestSurvivalSeconds: 412, bestEnemiesDefeated: 96, bestDifficultyReached: 14, totalRuns: 9 };

// ---- キャラ: 図鑑の大半 (★5 以上は 1 体を残して全員、★4 以下は半分ほど)。レベルは上から順に下げる。
const FEATURED = ['aion', 'phi', 'gauss', 'tau', 'aria', 'serafina', 'sigma', 'prime', 'astra'];
const released = HERO_ROSTER.filter((h) => isHeroReleased(h.id, NOW));
const byId = new Map(released.map((h) => [h.id, h]));
const owned: { id: string; level: number; phase: number }[] = [];
const featuredLevels: Record<string, [number, number]> = {
  aion: [44, 8],
  phi: [42, 7],
  gauss: [40, 6],
  tau: [38, 6],
  aria: [36, 6],
  serafina: [32, 4],
  sigma: [30, 4],
  prime: [28, 3],
  astra: [26, 3],
};
for (const id of FEATURED) if (byId.has(id)) owned.push({ id, level: featuredLevels[id][0], phase: featuredLevels[id][1] });
// 残りの ★5 (一体だけ持たない: 召喚で NEW が出る余地を残す)
const fives = released.filter((h) => h.rarity === 5 && !FEATURED.includes(h.id));
fives.slice(0, Math.max(0, fives.length - 3)).forEach((h, i) => owned.push({ id: h.id, level: 34 - ((i * 3) % 14), phase: 2 + (i % 3) }));
// ★4 以下: 決まった間隔で拾う (乱数は使わない)
released
  .filter((h) => h.rarity <= 4)
  .forEach((h, i) => {
    if (i % 2 === 0) owned.push({ id: h.id, level: Math.max(1, 30 - h.rarity * 3 - ((i * 5) % 13)), phase: h.rarity >= 4 ? 2 : 1 });
  });

const slotDefs: Record<EquipSlot, string> = { weapon: 'weapon-5-0', armor: 'armor-5-0', accessory: 'accessory-5-0' };
for (const slot of Object.keys(slotDefs) as EquipSlot[]) {
  const def = EQUIP_DEFS.find((d) => d.slot === slot && d.rarity === 5);
  if (def) slotDefs[slot] = def.id;
}
save.heroes = owned.map((o, i): HeroData => {
  const hero = createHeroInstance(o.id, `store-${i + 1}`, o.level, 0);
  hero.phase = Math.min(10, o.phase);
  hero.skillLevels = Array.from({ length: MAX_SKILL_SLOTS }, (_, s) => Math.max(1, Math.min(10, Math.floor(o.level / 12) - s)));
  // 主力は装備を着けている
  if (FEATURED.slice(0, 5).includes(o.id)) {
    for (const slot of Object.keys(slotDefs) as EquipSlot[]) hero.gear[slot] = { id: `store-gear-${i}-${slot}`, defId: slotDefs[slot], level: 22 + (i % 8) };
  }
  return hero;
});
const idOf = (heroId: string): string => save.heroes.find((h) => h.heroId === heroId)!.id;
// 編成: 前列 3 (盾・剣・剣)、後列 2 (魔法・回復)
const deckName = save.decks[0].name;
save.decks = [{ name: deckName, front: [idOf('gauss'), idOf('phi'), idOf('tau')], back: [idOf('aion'), idOf('aria')] }];
save.activeDeck = 0;
save.homeHeroId = idOf('aion');
// 特設ガチャの天井が近い (あと 1 回で ★5 以上が確定)。ゲームの普通の状態
save.gachaPity = { special: 39 };

// ---- 村: 城 Lv5、土地を 2 回拡張、建物は城が許す数まで。置き場所はゲームの findSpot で決める。
const village = save.village;
village.expansions = 2;
village.materials = { wood: 12_480, iron: 3_950, stone: 9_120 };
village.extraBuilders = 1;
village.milestones.gathered = 48_000;
const castle = village.buildings.find((b) => b.kind === 'castle')!;
castle.level = 5;
village.buildings = village.buildings.filter((b) => b.kind === 'castle');
village.nextId = 2;
// 城に近い順に、決まった並びで置く (大きい物から)
const plan: [BuildingKind, number, number][] = [
  ['market', 3, 1],
  ['shop', 3, 1],
  ['house', 6, 1],
  ['lumber', 1, 1],
  ['quarry', 1, 1],
  ['mine', 1, 1],
  ['gate', 1, 1],
  ['fountain', 1, 1],
  ['statue', 1, 1],
  ['tree', 6, 1],
  ['flowers', 5, 1],
];
let plan0 = 5;
for (const [kind, count] of plan) {
  const def = getBuilding(kind);
  for (let i = 0; i < count; i++) {
    const spot = VillageSystem.findSpot(save, kind, castle.x + 2, castle.y + 2, undefined, NOW);
    if (!spot) break;
    const level = def.decor ? 1 : Math.min(def.levels.length, 2 + ((i + plan0) % 3));
    const b: PlacedBuilding = { id: `b${village.nextId++}`, kind, x: spot.x, y: spot.y, level };
    village.buildings.push(b);
  }
  plan0 += 1;
}
// 1 つは強化の工事中 (進み具合の棒が見える)
const house = village.buildings.find((b) => b.kind === 'house' && b.level < getBuilding('house').levels.length);
if (house) house.upgrade = { startedAt: NOW - 25 * 60_000, seconds: 3600 };
// 宝箱と行商人が来ている
const chestSpot = VillageSystem.findSpot(save, 'flowers', castle.x - 1, castle.y + 5, undefined, NOW);
const merchantSpot = VillageSystem.findSpot(save, 'flowers', castle.x + 6, castle.y + 1, undefined, NOW);
const wanderers: Wanderer[] = [];
if (chestSpot) wanderers.push({ id: 'w1', kind: 'chest', x: chestSpot.x, y: chestSpot.y, expiresAt: NOW + 9 * HOUR, materials: { wood: 90, iron: 32, stone: 115 }, goldHours: 0 });
if (merchantSpot) wanderers.push({ id: 'w2', kind: 'merchant', x: merchantSpot.x, y: merchantSpot.y, expiresAt: NOW + 7 * HOUR, materials: { wood: 40, iron: 14, stone: 45 }, goldHours: 2 });
village.wanderers = { lastSpawnAt: NOW - 1 * HOUR, items: wanderers };
village.raid.nextAt = NOW + 5 * HOUR;

// ---- 同盟: ゲームの Local バックエンドで、募集中の同盟 (自由参加) に入る
const backend = new LocalAllianceBackend(() => save, { now: () => NOW });
const me = AllianceService.profile(save);
const found = await backend.search(me, { joinableOnly: true, limit: 40 });
if (!found.ok) throw new Error(`alliance search failed: ${found.message}`);
const target = found.value.filter((a) => a.joinPolicy === 'open').sort((a, b) => b.level - a.level || b.memberCount - a.memberCount)[0];
if (!target) throw new Error('no open alliance to join');
const joined = await backend.join(me, target.id);
if (!joined.ok) throw new Error(`alliance join failed: ${joined.message}`);

// スタミナは満タン (上限は、プレイヤーLv と同盟の恩恵で決まる)
const staminaMax = staminaMaxFor(save.playerLevel) + allianceStaminaBonus(save);
save.stamina = [staminaMax, staminaMax];

const out = SaveSystem.restoreFrom(JSON.parse(JSON.stringify(save)));
process.stdout.write(JSON.stringify(out));
