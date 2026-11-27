import type { DataTexts } from '../dataTexts';

/** 简体中文 of data/shop.ts (products), premium.ts and gachaBanners.ts (the four permanent banners; the limited ones come from
 *  data/schedule.ts with the events). */
export const shopZhHans: DataTexts = {
  shop: {
    'pack-starter': { name: '新手礼包', description: '助力首次冒险的限购一次的超值套组。', badge: '首次限定' },
    'pack-limited': { name: '豪华礼包', description: '活动期间每月仅可购买1次的超大分量礼包。', badge: '限时' },
    'pack-weekly': { name: '每周礼包', description: '每周可批量补充一次的经典礼包。' },
    'pack-daily': { name: '每日特惠礼包', description: '每天可购买1次，稍微划算的魔晶石和体力。' },
    'pack-adventurer': { name: '冒险者支援礼包', description: '可用魔晶石购买的礼包。金币、素材和体力一并奉上。', badge: '魔晶石购买' },
    'gems-50': { name: '魔晶石' },
    'gems-160': { name: '魔晶石' },
    'gems-330': { name: '魔晶石' },
    'gems-850': { name: '魔晶石' },
    'gems-1800': { name: '魔晶石', badge: '推荐' },
    'gems-3800': { name: '魔晶石' },
    'gold-1000': { name: '金币' },
    'gold-6000': { name: '金币' },
    'gold-14000': { name: '金币' },
    'gold-80000': { name: '金币', badge: '推荐' },
    'item-stamina-s': { name: '体力药水（小）', description: '恢复10点体力。' },
    'item-stamina-m': { name: '体力药水（中）', description: '恢复30点体力。' },
    'item-stamina-l': { name: '体力药水（大）', description: '恢复50点体力。' },
    'item-phase-1': { name: '阶段素材', description: '可将英雄的阶段提升1级的素材。' },
    'item-phase-5': { name: '阶段素材 ×5', description: '批量购买阶段素材。' },
    'item-exp-m': { name: '经验素材（中）×5', description: '对英雄使用，经验值+5,000。' },
    'item-exp-l': { name: '经验素材（大）×3', description: '对英雄使用，经验值+30,000。' },
    'item-exp-xl': { name: '经验素材（特大）', description: '对英雄使用，经验值+100,000。' },
    'item-skill-s': { name: '技能精华 ×300', description: '用于提升技能等级的素材。' },
    'item-skill-l': { name: '技能精华 ×1,000', description: '批量购买用于提升技能等级的素材。' },
    'item-equip-s': { name: '装备强化素材 ×100', description: '用于提升装备等级的素材。' },
    'item-equip-l': { name: '装备强化素材 ×500', description: '批量购买用于提升装备等级的素材。' },
  },
  premium: {
    pass: { name: '高级通行证（30天）' },
  },
  gachaBanner: {
    special: { title: '特别召唤', description: '全新★6「无限帝艾翁」登场！' },
    first: { title: '初次召唤', description: '30次以内必定出★4以上！', emblem: '初' },
    'equip-standard': { title: '装备召唤', description: '可获得武器·防具·饰品', emblem: '装' },
    standard: { title: '常规召唤', description: '★5及以下的全部英雄均可出现' },
  },
};
