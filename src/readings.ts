import type { Store } from './store.ts';
import type { DateString, Fortune, Ranking, Reading, SourceId } from './types.ts';

export interface ReadingDeps {
  store: Store;
  fetchRanking: (source: SourceId, date: DateString) => Promise<Ranking | null>;
  translate: (ranking: Ranking) => Promise<Fortune[]>;
}

/**
 * 하루치 운세를 가져와 번역한다. 번역에 성공한 것만 번역본으로 저장하고,
 * 실패하면 원문(translated: false)을 돌려주며 다음 호출에서 다시 번역한다.
 * 스케줄러와 멘션이 동시에 불러도 한 번만 처리한다.
 */
export function createReadings({ store, fetchRanking, translate }: ReadingDeps) {
  const pending = new Map<string, Promise<Reading | null>>();

  async function load(source: SourceId, date: DateString): Promise<Reading | null> {
    const cached = store.get(date, source).reading;
    if (cached?.translated) return cached;

    const ranking = cached ?? (await fetchRanking(source, date));
    if (!ranking) return null;

    let reading: Reading;
    try {
      reading = { ...ranking, fortunes: await translate(ranking), translated: true };
      store.update(date, source, { reading, error: undefined });
    } catch (error) {
      console.error(`[${source}] 번역 실패`, error);
      reading = { ...ranking, translated: false };
      store.update(date, source, { reading, error: `번역 실패: ${String(error)}` });
    }
    return reading;
  }

  return function getReading(source: SourceId, date: DateString): Promise<Reading | null> {
    const key = `${date}:${source}`;
    let job = pending.get(key);
    if (!job) {
      job = load(source, date).finally(() => pending.delete(key));
      pending.set(key, job);
    }
    return job;
  };
}
