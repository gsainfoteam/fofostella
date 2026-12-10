import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DateString, Reading, SourceId } from './types.ts';

export interface DayState {
  reading?: Reading;
  /** 채널에 올린 순위 메시지의 ts. 있으면 게시한 것이다. */
  postedTs?: string;
  threadPosted?: boolean;
  /** 마감까지 마지막으로 난 오류. 단순 미갱신이면 비어 있다. */
  error?: string;
  alerted?: boolean;
}

const KEEP_DAYS = 14;

export class Store {
  #file: string;
  #days: Record<DateString, Partial<Record<SourceId, DayState>>>;

  constructor(dir: string) {
    mkdirSync(dir, { recursive: true });
    this.#file = join(dir, 'state.json');
    try {
      this.#days = JSON.parse(readFileSync(this.#file, 'utf8'));
    } catch (error) {
      // 파일이 깨졌는데 빈 상태로 시작하면 중복 게시하므로 멈춘다.
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      this.#days = {};
    }
  }

  get(date: DateString, source: SourceId): DayState {
    return this.#days[date]?.[source] ?? {};
  }

  update(date: DateString, source: SourceId, patch: Partial<DayState>): void {
    (this.#days[date] ??= {})[source] = { ...this.get(date, source), ...patch };
    for (const old of Object.keys(this.#days).sort().slice(0, -KEEP_DAYS)) delete this.#days[old];
    writeFileSync(`${this.#file}.tmp`, JSON.stringify(this.#days, null, 2));
    renameSync(`${this.#file}.tmp`, this.#file);
  }
}
