import type { DataTexts } from '../dataTexts';

/** 한국어 (Korean) of data/shop.ts (products), premium.ts and gachaBanners.ts (the four permanent banners; the limited ones come from
 *  data/schedule.ts with the events). Words as in the glossary of docs/I18N.md: 마정석, 골드, 스태미나, 페이즈 소재, 경험치 소재, 스킬 정수, 소환. */
export const shopKo: DataTexts = {
  shop: {
    'pack-starter': { name: '초보자 팩', description: '첫 모험을 강력하게 뒷받침해 주는, 1회 한정 알뜰 세트.', badge: '첫 구매 한정' },
    'pack-limited': { name: '럭셔리 팩', description: '기간 중 월 1회만 살 수 있는, 초특대 볼륨의 팩.', badge: '기간 한정' },
    'pack-weekly': { name: '위클리 팩', description: '주 1회, 한꺼번에 보충할 수 있는 기본 팩.' },
    'pack-daily': { name: '데일리 알뜰 팩', description: '매일 1회 살 수 있는, 조금 알뜰한 마정석과 스태미나.' },
    'pack-adventurer': { name: '모험가 응원 팩', description: '마정석으로 살 수 있는 팩. 골드와 소재와 스태미나를 한꺼번에.', badge: '마정석으로 구매' },
    'gems-50': { name: '마정석' },
    'gems-160': { name: '마정석' },
    'gems-330': { name: '마정석' },
    'gems-850': { name: '마정석' },
    'gems-1800': { name: '마정석', badge: '추천' },
    'gems-3800': { name: '마정석' },
    'gold-1000': { name: '골드' },
    'gold-6000': { name: '골드' },
    'gold-14000': { name: '골드' },
    'gold-80000': { name: '골드', badge: '추천' },
    'item-stamina-s': { name: '스태미나 회복약(소)', description: '스태미나를 10 회복한다.' },
    'item-stamina-m': { name: '스태미나 회복약(중)', description: '스태미나를 30 회복한다.' },
    'item-stamina-l': { name: '스태미나 회복약(대)', description: '스태미나를 50 회복한다.' },
    'item-phase-1': { name: '페이즈 소재', description: '영웅의 페이즈를 1단계 올릴 수 있는 소재.' },
    'item-phase-5': { name: '페이즈 소재 ×5', description: '페이즈 소재 묶음 구매.' },
    'item-exp-m': { name: '경험치 소재(중) ×5', description: '영웅에게 사용해 경험치 +5,000.' },
    'item-exp-l': { name: '경험치 소재(대) ×3', description: '영웅에게 사용해 경험치 +30,000.' },
    'item-exp-xl': { name: '경험치 소재(특대)', description: '영웅에게 사용해 경험치 +100,000.' },
    'item-skill-s': { name: '스킬 정수 ×300', description: '스킬 레벨업에 쓰는 소재.' },
    'item-skill-l': { name: '스킬 정수 ×1,000', description: '스킬 레벨업에 쓰는 소재 묶음 구매.' },
    'item-equip-s': { name: '장비 강화 소재 ×100', description: '장비 레벨업에 쓰는 소재.' },
    'item-equip-l': { name: '장비 강화 소재 ×500', description: '장비 레벨업에 쓰는 소재 묶음 구매.' },
  },
  premium: {
    pass: { name: '프리미엄 패스(30일간)' },
  },
  gachaBanner: {
    special: { title: '특별 소환', description: '신규 ★6 「무한의 황제 아이온」 등장!' },
    first: { title: '첫 소환', description: '30회째까지 ★4 이상이 반드시 나온다!', emblem: '첫' },
    'equip-standard': { title: '장비 소환', description: '무기·방어구·장신구를 얻을 수 있다', emblem: '장' },
    standard: { title: '일반 소환', description: '★5 이하의 모든 영웅이 출현 대상' },
  },
};
