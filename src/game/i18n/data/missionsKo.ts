import type { DataTexts } from '../dataTexts';

/** 한국어 (Korean) of data/missions.ts (the titles; the tab names are in the translation tables), gifts.ts, mails.ts, notices.ts (the two written
 *  notices; the ones the year's calendar makes are the schedule's) and supply.ts. A gift or mail is copied into the save when it is delivered,
 *  so it keeps the language of that moment (docs/I18N.md). A mission's title stays under about 15 characters (one line of the list). The
 *  gifts, mails and notices are the polite 합니다체 of the operator ("운영진"). */
export const missionsKo: DataTexts = {
  mission: {
    // daily
    quest3: { title: '퀘스트 3회 클리어' },
    quest10: { title: '퀘스트 10회 클리어' },
    stamina50: { title: '스태미나 50 사용' },
    gacha1: { title: '소환 1회' },
    hero1: { title: '영웅 강화' },
    equip1: { title: '장비 강화' },
    idle1: { title: '방치 보상 받기' },
    infinite1: { title: '무한 모드 도전' },
    expedition2: { title: '원정 2회 귀환' },
    village1: { title: '마을 건설·강화 1회' },
    supply2: { title: '아침·저녁 보급 2회 수령' },
    // weekly
    w_quest30: { title: '퀘스트 30회 클리어' },
    w_quest80: { title: '퀘스트 80회 클리어' },
    w_stamina400: { title: '스태미나 400 사용' },
    w_gacha10: { title: '소환 10회' },
    w_hero10: { title: '영웅 10회 강화' },
    w_equip10: { title: '장비 10회 강화' },
    w_idle5: { title: '방치 보상 5회 수령' },
    w_infinite5: { title: '무한 모드 5회 도전' },
    w_expedition10: { title: '원정 10회 귀환' },
    w_village5: { title: '마을 건설·강화 5회' },
    w_supply10: { title: '아침·저녁 보급 10회 수령' },
    // achievements
    t_stage10: { title: '메인 스테이지 10 도달' },
    t_stage30: { title: '메인 스테이지 30 도달' },
    t_stage60: { title: '메인 스테이지 60 도달' },
    t_stage100: { title: '메인 스테이지 100 도달' },
    t_stage150: { title: '메인 스테이지 전부 진행' },
    t_quest10: { title: '퀘스트 합계 10회 클리어' },
    t_quest50: { title: '퀘스트 합계 50회 클리어' },
    t_quest150: { title: '퀘스트 합계 150회 클리어' },
    t_quest500: { title: '퀘스트 합계 500회 클리어' },
    t_level5: { title: '플레이어 Lv.5 달성' },
    t_level10: { title: '플레이어 Lv.10 달성' },
    t_level25: { title: '플레이어 Lv.25 달성' },
    t_level50: { title: '플레이어 Lv.50 달성' },
    t_gacha10: { title: '소환 합계 10회' },
    t_gacha50: { title: '소환 합계 50회' },
    t_gacha100: { title: '소환 합계 100회' },
    t_heroes5: { title: '영웅 5종 수집' },
    t_heroes15: { title: '영웅 15종 수집' },
    t_heroes30: { title: '영웅 30종 수집' },
    t_hero10: { title: '영웅 합계 10회 강화' },
    t_hero50: { title: '영웅 합계 50회 강화' },
    t_equip10: { title: '장비 합계 10회 강화' },
    t_equip50: { title: '장비 합계 50회 강화' },
    t_infinite1: { title: '무한 모드 첫 도전' },
    t_infinite10: { title: '무한 모드 합계 10회 도전' },
    t_idle7: { title: '방치 보상 합계 7회 수령' },
    t_idle30: { title: '방치 보상 합계 30회 수령' },
    t_expedition1: { title: '첫 원정 귀환' },
    t_expedition20: { title: '원정 합계 20회 귀환' },
    t_expedition100: { title: '원정 합계 100회 귀환' },
    t_supply30: { title: '아침·저녁 보급 합계 30회' },
    t_village1: { title: '마을 첫 건물 짓기' },
    t_village30: { title: '마을 건설·강화 총 30회' },
    t_village150: { title: '마을 건설·강화 총 150회' },
  },
  gift: {
    'welcome-gems': { title: '환영 기념', message: 'ABYRUS에 오신 것을 환영합니다! 소환으로 동료를 모아 보세요.' },
    'welcome-gold': { title: '모험 준비금', message: '장비와 성장에 사용해 주세요.' },
    'thanks-gems': { title: '이용해 주셔서 감사합니다', message: '감사의 마음입니다.' },
  },
  mail: {
    'welcome-mail': {
      title: 'ABYRUS에서 드리는 인사',
      body: '처음 뵙겠습니다. ABYRUS 운영진입니다.\n가입해 주셔서 감사합니다.\n\n선물함에 기념 선물을 준비했습니다. 꼭 받아 가 주세요.',
    },
    'tips-mail': {
      title: '처음 오신 분께',
      body: '편성 화면에서는 덱을 최대 5개까지 만들 수 있습니다.\n「자동 편성」을 사용하면 보유한 영웅을 강한 순서대로 자동으로 배치합니다.\n\n사용 중인 덱이 퀘스트와 무한 모드에 출격합니다.',
    },
  },
  notice: {
    'new-gacha': {
      title: '신규 소환 개최 안내',
      body: '신규 소환이 진행 중입니다.\n소환 화면에서 진행 중인 소환과 확률을 확인하실 수 있습니다.\n\n※기간은 각 소환의 제목에 표시되어 있습니다.',
    },
    welcome: {
      title: 'ABYRUS에 오신 것을 환영합니다',
      body: 'ABYRUS를 이용해 주셔서 감사합니다.\n\n퀘스트에서 경험치와 골드를 모으고, 소환으로 동료를 늘려, 나만의 편성을 만들어 보세요.\n\n공지·선물·우편은 홈 화면 오른쪽 위의 버튼에서 언제든지 확인할 수 있습니다.',
    },
  },
  supply: {
    morning: { name: '아침 보급' },
    evening: { name: '저녁 보급' },
  },
};
