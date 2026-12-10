import { SOURCE_IDS, SOURCES } from './sources/index.ts';
import type { Registrations, Store } from './store.ts';
import type { DateString, Reading, SignId, SourceId } from './types.ts';

const at = (hour: number, minute = 0) => hour * 60 + minute;

export const FETCH_FROM = at(5);
export const POST_AT = at(9);
export const DEADLINE = at(13);
/** 마감 직후의 마지막 시도를 놓치지 않기 위한 여유. TICK 간격보다 커야 한다. */
const GRACE = 15;
export const TICK_MS = 5 * 60_000;

export interface SchedulerDeps {
  store: Store;
  registrations: Registrations;
  getReading: (source: SourceId, date: DateString) => Promise<Reading | null>;
  /** 순위 메시지를 올리고 ts 를 돌려준다. */
  postRanking: (reading: Reading) => Promise<string>;
  postDetail: (reading: Reading, threadTs: string) => Promise<void>;
  /** 한 사람에게 그 별자리의 운세를 DM으로 보낸다. */
  deliver: (user: string, reading: Reading, sign: SignId) => Promise<void>;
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
  if (!deps.store.get(date, source).threadPosted) await publish(deps, source, date, minutes);
  if (deps.store.get(date, source).threadPosted) await deliver(deps, source, date);
}

async function publish(deps: SchedulerDeps, source: SourceId, date: DateString, minutes: number) {
  const { store } = deps;
  const state = store.get(date, source);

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
  store.update(date, source, { reading, postedTs, undelivered: deps.registrations.users() });
  await deps.postDetail(reading, postedTs);
  // 번역 실패는 원문으로 올렸더라도 알려야 하므로 남겨 둔다.
  store.update(date, source, { threadPosted: true, ...(reading.translated && { error: undefined }) });
}

async function deliver(deps: SchedulerDeps, source: SourceId, date: DateString) {
  const { store, registrations } = deps;
  const { reading, undelivered } = store.get(date, source);
  if (!reading || !undelivered?.length) return;

  const remaining = new Set(undelivered);
  const failures: string[] = [];
  for (const user of undelivered) {
    // 게시 뒤에 해지했으면 보내지 않는다.
    const sign = registrations.get(user);
    try {
      if (sign) await deps.deliver(user, reading, sign);
    } catch (error) {
      console.error(`[${source}] ${user} 배달 실패`, error);
      failures.push(`${user}: ${String(error)}`);
      continue;
    }
    // 중간에 재시작해도 다시 보내지 않도록 한 명마다 저장한다.
    remaining.delete(user);
    store.update(date, source, { undelivered: [...remaining] });
  }
  store.update(date, source, {
    deliveryError: failures.length ? `배달 실패 ${failures.length}명 (${failures.join(', ')})` : undefined,
  });
}

async function alertIfBroken(deps: SchedulerDeps, source: SourceId, date: DateString, minutes: number) {
  const { error, deliveryError, alerted } = deps.store.get(date, source);
  const errors = [error, deliveryError].filter(Boolean).join(' / ');
  if (minutes < DEADLINE || !errors || alerted) return;
  try {
    await deps.alert(`⚠️ ${SOURCES[source].name} ${date} 처리 중 오류: ${errors}`);
    deps.store.update(date, source, { alerted: true });
  } catch (alertError) {
    console.error('관리자 알림 실패', alertError);
  }
}
