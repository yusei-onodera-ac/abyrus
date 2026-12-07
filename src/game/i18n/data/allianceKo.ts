import type { DataTexts } from '../dataTexts';

/** 한국어 (Korean) of the alliance's data: data/alliance.ts (the raid bosses' descriptions - their names come from the regions' -, the donation
 *  kinds, the war's rank bands, the alliance shop, and the made-up alliances, members and chat lines of the offline world) and
 *  data/socialSeed.ts (the placeholder friends and chat lines of a new save). Words: 레이드 보스, 동맹전, 조력자, 동맹 코인, 기부 ... as in the
 *  screens (docs/I18N.md). A made-up alliance's name is "prefix suffix" (`alliance.sim.allianceName`, joined by a space). A member's name is the
 *  katakana of the Japanese written in Hangul (long vowels are not written). The lines are the polite 합니다체 / 해요체 of a chat. */
const SIM_ALLIANCE_PREFIX = ['푸른 달', '홍련', '백은', '흑철', '금사자', '별먼지', '질풍', '짙은 녹음', '뇌명', '얼음 칼날', '새벽', '동틀 녘', '비취 폭풍', '열화', '은빛 늑대', '천공'];
const SIM_ALLIANCE_SUFFIX = ['동맹', '기사단', '연합', '모임', '무리', '부대'];
const SIM_NAMES = [
  '아키라', '사쿠야', '레오', '미사키', '타쿠미', '하루카', '유토', '나기', '시온', '카나타', '료', '아야네', '케이', '모에', '진', '히나타', '소타', '미레이', '다이키', '코코로',
  '토야', '루나', '하야테', '이오리', '마히로', '츠바사', '카에데', '리쿠', '세나', '요시노', '가쿠', '노조미', '테츠', '유즈', '슌', '아카리', '코', '미코토', '히카루', '나츠키',
];
const SIM_DESCRIPTIONS = [
  '매일 보스에 도전하는 느긋한 동맹입니다.',
  '초보자도 환영합니다. 기부는 무리 없는 범위에서.',
  '동맹전 상위를 노리고 있습니다!',
  '주말에는 다 같이 보스를 쓰러뜨려요.',
  '조력자를 빌려주고 빌리며 서로 돕습니다.',
  '느슨하게, 오래, 즐겁게.',
  '강함은 묻지 않습니다. 의욕 있는 분 대환영.',
  '매일 접속할 수 있는 분을 모집 중입니다.',
];
const SIM_CHAT_LINES = [
  '잘 부탁드립니다!',
  '보스, 남은 HP가 어느 정도예요?',
  '기부했어요~',
  '오늘 몫의 보스, 도전하고 올게요.',
  '조력자 빌렸어요. 고마워요!',
  '수고하셨습니다!',
  '동맹전, 상태 좋네요.',
  '페이즈 소재, 상점에서 샀어요.',
  '보스, 거의 다 됐어요! 다 같이 힘내요.',
  '아까 보스전에서 치명타가 3번 터졌어요:star:',
];
const SIM_HELP_LINES = ['보스가 너무 강해요……도와주세요!', '마을에 습격이 왔어요. 도와주세요!'];

/** `{ '<kind>.<n>': { text } }` for a list, n counted from 0 as in the Japanese list (data/alliance.ts, `simWords`). */
const listed = (kind: string, list: string[]): Record<string, Record<string, string>> => Object.fromEntries(list.map((text, i) => [`${kind}.${i}`, { text }]));

export const allianceKo: DataTexts = {
  // the weekly boss: the name is the region boss's (worldKo.ts), the description is here
  allianceBoss: {
    raid_forest: { description: '길 잃은 숲을 지배하는 붉은 뿔의 큰사슴. 돌진은 방패째 짓뭉갠다.' },
    raid_wasteland: { description: '모래먼지 밑바닥에 사는 여왕 전갈. 독 꼬리가 진형을 무너뜨린다.' },
    raid_frostpeak: { description: '얼어붙은 산의 왕, 백은의 호랑이. 일격이 묵직하다.' },
    raid_ruins: { description: '오래된 유적에서 잠든 뼈의 용. 긴 싸움이 될 것이다.' },
    raid_twilight: { description: '어둠을 달리는 큰 늑대. 그 속도를 따라갈 수 있을까.' },
  },
  allianceDonation: {
    gold: { label: '골드' },
    materials: { label: '소재' },
    gems: { label: '마정석' },
  },
  // the rank bands of the war's rewards, by "<from>-<to>"
  allianceWar: {
    '1-1': { label: '1위' },
    '2-2': { label: '2위' },
    '3-3': { label: '3위' },
    '4-6': { label: '4~6위' },
    '7-10': { label: '7~10위' },
    '11-20': { label: '11~20위' },
  },
  allianceShop: {
    phase: { name: '페이즈 소재 ×1' },
    equip: { name: '장비 강화 소재 ×100' },
    exp_m: { name: '경험치 소재(중) ×3' },
    exp_l: { name: '경험치 소재(대) ×3' },
    gems: { name: '마정석 ×30' },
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
    K7M4RN2X: { name: '린' },
    H3QWT9BC: { name: '카이' },
    P6ZD8FJY: { name: '미오' },
    C2VGX5LE: { name: '소라' },
  },
  seedChat: {
    '0': { senderName: '운영진', text: '전체 채팅에 오신 것을 환영합니다! 다 함께 즐겁게 놀아요:star:' },
    '1': { senderName: '운영진', text: '비방이나 민폐 행위는 삼가 주세요.' },
    '2': { senderName: '린', text: '친구가 되어 줘서 고마워! 잘 부탁해:smile:' },
  },
};
