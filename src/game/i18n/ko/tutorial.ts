import type { Part } from '../types';

// 한국어 (Korean) messages: tutorial.* — the same keys as ja/tutorial.ts (copy en/tutorial.ts and translate; keep every {placeholder}).
// Typed against ja/tutorial.ts: a missing or extra key is a compile error. See docs/I18N.md.
export const tutorial: Part<'tutorial'> = {
  // TutorialOverlay.ts
  'tutorial.overlay.tapGlow': '빛나는 곳을 눌러 주세요',
  'tutorial.overlay.reallySkip': '정말 건너뛸까요?',
  // TutorialDirector.ts
  'tutorial.done.village': '마을 튜토리얼 완료!',
  'tutorial.done.main': '튜토리얼 완료!',
  'tutorial.done.villageNote': '루리가: 마을 만들기, 힘내요!',
  'tutorial.done.mainNote': '루리가: 수고했어요! 앞으로도 잘 부탁해요.',
};
