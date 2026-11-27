import type { DataTexts } from '../dataTexts';

/** 简体中文 of the alliance's data: data/alliance.ts (the raid bosses' descriptions - their names come from the regions' -, the donation
 *  kinds, the war's rank bands, the alliance shop, and the made-up alliances, members and chat lines of the offline world) and
 *  data/socialSeed.ts (the placeholder friends and chat lines of a new save). Words: 共斗首领, 同盟战, 助手, 同盟币, 概率UP ... as in the
 *  screens (docs/I18N.md). A made-up alliance's name is "prefix suffix" written together (`alliance.sim.allianceName`). A made-up member's
 *  name is a Japanese name in kanji (the way a Chinese reader sees one); the placeholder friends are the heroes of the same names. */
const SIM_ALLIANCE_PREFIX = ['苍月', '红莲', '白银', '黑铁', '金狮', '星屑', '疾风', '深绿', '雷鸣', '冰刃', '拂晓', '黎明', '翠岚', '烈火', '银狼', '天翔'];
const SIM_ALLIANCE_SUFFIX = ['同盟', '骑士团', '联合', '会', '团', '队'];
const SIM_NAMES = [
  '晃', '朔夜', '莱欧', '美咲', '匠', '遥', '悠人', '凪', '紫苑', '彼方', '凉', '彩音', '慧', '萌', '迅', '日向', '爽太', '美玲', '大树', '心',
  '冬夜', '露娜', '隼', '伊织', '真寻', '翼', '枫', '陆', '濑奈', '吉野', '岳', '希', '哲', '柚', '俊', '灯', '光', '命', '辉', '夏树',
];
const SIM_DESCRIPTIONS = [
  '每天挑战首领的悠闲同盟。',
  '欢迎新手。捐赠量力而行就好。',
  '我们以同盟战的前列为目标！',
  '周末，大家一起打倒首领吧。',
  '通过互借助手，互相帮助。',
  '轻松、长久、快乐。',
  '不问实力。有干劲的人，非常欢迎。',
  '招募每天都能登录的成员。',
];
const SIM_CHAT_LINES = [
  '请多关照！',
  '首领还剩多少HP？',
  '已捐赠～',
  '我去挑战今天的首领了。',
  '借用了你的助手，谢谢！',
  '大家辛苦了！',
  '同盟战，进展不错呢。',
  '阶段素材，在商店买到了哦。',
  '首领马上就倒了！大家一起加油！',
  '刚才的首领战，暴击了3次:star:',
];
const SIM_HELP_LINES = ['首领太强了……请帮帮我！', '村庄遭到袭击了。救救我！'];

/** `{ '<kind>.<n>': { text } }` for a list, n counted from 0 as in the Japanese list (data/alliance.ts, `simWords`). */
const listed = (kind: string, list: string[]): Record<string, Record<string, string>> => Object.fromEntries(list.map((text, i) => [`${kind}.${i}`, { text }]));

export const allianceZhHans: DataTexts = {
  // the weekly boss: the name is the region boss's (worldZhHans.ts), the description is here
  allianceBoss: {
    raid_forest: { description: '支配迷途森林的红角巨鹿。冲撞能连盾一起碾碎。' },
    raid_wasteland: { description: '栖息在沙尘深处的女王蝎。毒尾能打乱阵形。' },
    raid_frostpeak: { description: '冰封山岭之王，白银之虎。每一击都很沉重。' },
    raid_ruins: { description: '沉睡在古老遗迹中的骸骨之龙。这将是一场持久战。' },
    raid_twilight: { description: '奔驰在黑暗中的巨狼。你跟得上它的速度吗？' },
  },
  allianceDonation: {
    gold: { label: '金币' },
    materials: { label: '素材' },
    gems: { label: '魔晶石' },
  },
  // the rank bands of the war's rewards, by "<from>-<to>"
  allianceWar: {
    '1-1': { label: '第1名' },
    '2-2': { label: '第2名' },
    '3-3': { label: '第3名' },
    '4-6': { label: '第4-6名' },
    '7-10': { label: '第7-10名' },
    '11-20': { label: '第11-20名' },
  },
  allianceShop: {
    phase: { name: '阶段素材 ×1' },
    equip: { name: '装备强化素材 ×100' },
    exp_m: { name: '经验素材（中）×3' },
    exp_l: { name: '经验素材（大）×3' },
    gems: { name: '魔晶石 ×30' },
  },
  // the offline world's made-up alliances, members and chat
  allianceSim: {
    ...listed('prefix', SIM_ALLIANCE_PREFIX),
    ...listed('suffix', SIM_ALLIANCE_SUFFIX),
    ...listed('name', SIM_NAMES),
    ...listed('description', SIM_DESCRIPTIONS),
    ...listed('chat', SIM_CHAT_LINES),
    ...listed('help', SIM_HELP_LINES),
  },
  // data/socialSeed.ts: the people and chat lines a new save starts with (by friend id; chat lines by position)
  seedFriend: {
    K7M4RN2X: { name: '凛' },
    H3QWT9BC: { name: '凯' },
    P6ZD8FJY: { name: '澪' },
    C2VGX5LE: { name: '索拉' },
  },
  seedChat: {
    '0': { senderName: '运营团队', text: '欢迎来到全体聊天！大家一起开开心心地玩吧:star:' },
    '1': { senderName: '运营团队', text: '请勿进行诽谤中伤和骚扰他人的行为。' },
    '2': { senderName: '凛', text: '谢谢你成为我的好友！以后请多关照:smile:' },
  },
};
