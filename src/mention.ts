import { rankingMessage, signMessage } from './messages.ts';
import { SOURCE_IDS, SOURCES } from './sources/index.ts';
import { SIGNS } from './types.ts';
import type { DateString, Reading, SignId, SourceId } from './types.ts';

const HELP = '`@popostella` 는 오늘 순위를, `@popostella 물병자리` 는 그 별자리의 운세를 알려 드려요.';

/** 별자리 이름이 있으면 그 id, 아무 말도 없으면 'all', 알아들을 수 없으면 null. */
export function parseMention(text: string): SignId | 'all' | null {
  const query = text.replace(/<[^>]*>/g, '').replace(/\s+/g, '');
  if (query === '') return 'all';
  const sign = SIGNS.find((s) => query.includes(s.ko.replace('자리', '')) || query.includes(s.ja));
  if (sign) return sign.id;
  return /운세|순위|오늘/.test(query) ? 'all' : null;
}

export async function replyToMention(
  text: string,
  date: DateString,
  getReading: (source: SourceId, date: DateString) => Promise<Reading | null>,
): Promise<string[]> {
  const query = parseMention(text);
  if (!query) return [HELP];

  const results = await Promise.all(
    SOURCE_IDS.map(async (source) => {
      try {
        const reading = await getReading(source, date);
        if (!reading) return { source, message: null };
        return { source, message: query === 'all' ? rankingMessage(reading) : signMessage(reading, query) };
      } catch (error) {
        console.error(`[${source}] 멘션 처리 실패`, error);
        return { source, message: `${SOURCES[source].name} 운세를 가져오지 못했어요.` };
      }
    }),
  );
  const messages = results.flatMap((r) => (r.message ? [r.message] : []));
  return messages.length ? messages : ['오늘 운세는 아직 안 올라왔어요.'];
}
