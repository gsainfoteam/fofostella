import { SIGNS } from '../types.ts';
import type { DateString, Fortune, Ranking, SourceId } from '../types.ts';

/** 12별자리와 1~12위가 빠짐없이 있는지 확인한다. 어긋나면 사이트 구조가 바뀐 것이다. */
export function toRanking(source: SourceId, date: DateString, fortunes: Fortune[]): Ranking {
  const sorted = [...fortunes].sort((a, b) => a.rank - b.rank);
  const complete =
    sorted.length === SIGNS.length &&
    sorted.every((f, i) => f.rank === i + 1 && f.text !== '') &&
    new Set(sorted.map((f) => f.sign)).size === SIGNS.length;
  if (!complete) throw new Error(`${source}: 순위 데이터가 불완전합니다 (${sorted.length}건)`);
  return { source, date, fortunes: sorted };
}
