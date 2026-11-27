import type { Part } from '../types';

// 한국어 (Korean) messages: common.* — the same keys as ja/common.ts (copy en/common.ts and translate; keep every {placeholder}).
// Typed Partial: a typo or an extra key is a compile error, a key not written yet shows in English. See docs/I18N.md.
export const common: Partial<Part<'common'>> = {
  'common.close': '닫기',
  'common.claim': '받기',
  'common.claimed': '수령 완료',
  'common.confirm': '확인',
  'common.back': '뒤로',
  'common.cancel': '취소',
  'common.delete': '삭제',
  'common.change': '변경',
  'common.register': '등록',
  'common.release': '해제',
  'common.send': '전송',
  'common.skip': '건너뛰기',
  'common.next': '다음',
  'common.details': '상세',
  'common.yes': '예',
  'common.no': '아니요',
  'common.ok': '확인',
};
