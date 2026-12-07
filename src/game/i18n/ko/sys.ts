import type { Part } from '../types';

// 한국어 (Korean) messages: sys.* — the same keys as ja/sys.ts (copy en/sys.ts and translate; keep every {placeholder}).
// Typed Partial: a typo or an extra key is a compile error, a key not written yet shows in English. See docs/I18N.md.
export const sys: Partial<Part<'sys'>> = {
  // Dialogs.ts
  'sys.dialog.deckName': '덱 이름',
  'sys.dialog.typeHere': '여기에 입력',
  'sys.dialog.enterText': '내용을 입력하세요',
  // RewardTiles.ts
  'sys.reward.gearStars': '장비 ★{rarity}',
  // MovieOverlay.ts
  'sys.movie.tapToSkip': '탭하여 건너뛰기',
  // SaveSystem.ts
  'sys.deck.name': '덱 {i}',
  'sys.deck.first': '덱 1',
  'sys.defaultPlayerName': '플레이어',
  // manual (label tables that are read where they are drawn)
  'sys.class.warrior': '전사',
  'sys.class.mage': '마법사',
  'sys.class.archer': '궁수',
  'sys.class.tank': '수호자',
  'sys.class.healer': '치유사',
  'sys.slot.weapon': '무기',
  'sys.slot.armor': '방어구',
  'sys.slot.accessory': '장신구',
  'sys.good.gems': '마정석',
  'sys.good.gold': '골드',
  'sys.good.stamina': '스태미나',
  'sys.good.phaseMaterials': '페이즈 소재',
  'sys.good.skillEssence': '스킬 정수',
  'sys.badge.allianceCoin': '동맹 코인',
  'sys.badge.allianceCoinGlyph': '맹',
  'sys.badge.player': '플레이어',
  'sys.badge.expGlyph': '경',
  'sys.badge.essenceGlyph': '정',
  // ui/format.ts
  'sys.time.justNow': '방금',
  'sys.time.minutesAgo': '{n}분 전',
  'sys.time.hoursAgo': '{n}시간 전',
  'sys.time.daysAgo': '{n}일 전',
  'sys.time.daysLeft': '{n}일 남음',
  'sys.time.hoursLeft': '{n}시간 남음',
  'sys.time.minutesLeft': '{n}분 남음',
  'sys.time.days': '{n}일',
  'sys.time.hours': '{n}시간',
  'sys.time.hoursMinutes': '{h}시간 {m}분',
  'sys.time.minutes': '{n}분',
  'sys.time.seconds': '{n}초',
  'sys.time.minutesSeconds': '{m}분 {s}초',
  // data/events.ts, data/campaigns.ts
  'sys.event.range': '{from} ~ {to}',
  'sys.event.from': '{from} ~',
  'sys.event.until': '{to}까지',
  'sys.event.always': '상시 진행',
  'sys.campaign.gold': '골드',
  'sys.campaign.exp': '경험치',
  'sys.campaign.drop': '소재 드롭',
  'sys.campaign.stamina': '스태미나 소비',
  'sys.campaign.idle': '방치 보상',
  'sys.campaign.half': '{name} 절반',
  'sys.campaign.times': '{name} ×{mul}',
};
