import { SOURCE_IDS, SOURCES } from './sources/index.ts';
import type { Store } from './store.ts';
import type { DateString, Reading, SourceId } from './types.ts';

const at = (hour: number, minute = 0) => hour * 60 + minute;

export const FETCH_FROM = at(5);
export const POST_AT = at(9);
export const DEADLINE = at(13);
/** 마감 직후의 마지막 시도를 놓치지 않기 위한 여유. TICK 간격보다 커야 한다. */
const GRACE = 15;
export const TICK_MS = 5 * 60_000;

export interface SchedulerDeps {
  store: Store;
  getReading: (source: SourceId, date: DateString) => Promise<Reading | null>;
  /** 순위 메시지를 올리고 ts 를 돌려준다. */
  postRanking: (reading: Reading) => Promise<string>;
  postDetail: (reading: Reading, threadTs: string) => Promise<void>;
  alert: (text: string) => Promise<void>;
}

export async function tick(deps: SchedulerDeps, now: { date: DateString; minutes: number }) {
  const { date, minutes } = now;
  if (minutes < FETCH_FROM || minutes >= DEADLINE + GRACE) return;
  for (const source of SOURCE_IDS) {
    try {
      await handle(deps, source, date, minutes);
    } catch (error) {
      console.error(`[${source}] 처리 실패`, error);
      deps.store.update(date, source, { error: String(error) });
    }
    await alertIfBroken(deps, source, date, minutes);
  }
}

async function handle(deps: SchedulerDeps, source: SourceId, date: DateString, minutes: number) {
  const { store } = deps;
  const state = store.get(date, source);
  if (state.threadPosted) return;

  // 순위만 올라가고 상세가 실패한 경우: 상세만 다시 올린다.
  if (state.postedTs && state.reading) {
    await deps.postDetail(state.reading, state.postedTs);
    store.update(date, source, { threadPosted: true, ...(state.reading.translated && { error: undefined }) });
    return;
  }

  const reading = await deps.getReading(source, date);
  if (!reading) {
    store.update(date, source, { error: undefined });
    return;
  }
  if (minutes < POST_AT) return;
  // 번역이 안 됐으면 마감까지 기다렸다가 원문으로 올린다.
  if (!reading.translated && minutes < DEADLINE) return;

  const postedTs = await deps.postRanking(reading);
  store.update(date, source, { reading, postedTs });
  await deps.postDetail(reading, postedTs);
  // 번역 실패는 원문으로 올렸더라도 알려야 하므로 남겨 둔다.
  store.update(date, source, { threadPosted: true, ...(reading.translated && { error: undefined }) });
}

async function alertIfBroken(deps: SchedulerDeps, source: SourceId, date: DateString, minutes: number) {
  const { error, alerted } = deps.store.get(date, source);
  if (minutes < DEADLINE || !error || alerted) return;
  try {
    await deps.alert(`⚠️ ${SOURCES[source].name} ${date} 처리 중 오류: ${error}`);
    deps.store.update(date, source, { alerted: true });
  } catch (alertError) {
    console.error('관리자 알림 실패', alertError);
  }
}
