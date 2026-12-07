/**
 * 同盟メンバーの文書の変化 (onMemberWritten) の、中身の判断。index.ts から切り出してあるのは、試験できるようにするため。
 */
import type { DocumentData } from 'firebase-admin/firestore';

const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);

/** 総合力 (power) の差。同盟の power に、足し引きする。 */
export function powerDelta(before: DocumentData | undefined, after: DocumentData | undefined): number {
  return num(after?.power) - num(before?.power);
}

/**
 * 同盟チャットに出すシステムメッセージ (なければ null)。
 *   できた      「○○さんが、同盟に加わりました。」
 *   消えた      「○○さんが、同盟を離れました。」 ただし、アカウントの削除 (accountDeleted: true。deleteAccount が、消す前に印を付け、
 *               名前も空にする) による削除では、出さない (名前を残さない)。
 */
export function memberEventMessage(before: DocumentData | undefined, after: DocumentData | undefined): string | null {
  if (!before && after) return `${str(after.name)}さんが、同盟に加わりました。`;
  if (before && !after) {
    if (before.accountDeleted === true) return null;
    return `${str(before.name)}さんが、同盟を離れました。`;
  }
  return null;
}
