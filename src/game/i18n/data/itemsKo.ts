import type { DataTexts } from '../dataTexts';

/** 한국어 (Korean) of data/items.ts: the materials (name, the short form for narrow places, description). Same shape as itemsEn.ts.
 *  Terms follow the glossary in docs/I18N.md (경험치 소재, 장비 강화 소재). */
export const itemsKo: DataTexts = {
  item: {
    exp_s: { name: '경험치 소재(소)', short: '경험치(소)', description: '영웅에게 쓰면 경험치 +100.' },
    exp_m: { name: '경험치 소재(중)', short: '경험치(중)', description: '영웅에게 쓰면 경험치 +1,000.' },
    exp_l: { name: '경험치 소재(대)', short: '경험치(대)', description: '영웅에게 쓰면 경험치 +10,000.' },
    exp_xl: { name: '경험치 소재(특대)', short: '경험치(특대)', description: '영웅에게 쓰면 경험치 +100,000.' },
    equip_essence: { name: '장비 강화 소재', short: '강화 소재', description: '장비의 레벨 업에 쓴다. 장비를 분해하면 얻을 수 있다.' },
  },
};
