import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DateString, Reading, SignId, SourceId } from './types.ts';

export interface DayState {
  reading?: Reading;
  /** 채널에 올린 순위 메시지의 ts. 있으면 게시한 것이다. */
  postedTs?: string;
  threadPosted?: boolean;
  /** 마감까지 마지막으로 난 오류. 단순 미갱신이면 비어 있다. */
  error?: string;
  /** 아직 배달하지 못한 사용자. 게시할 때의 등록자로 채운다. */
  undelivered?: string[];
  deliveryError?: string;
  alerted?: boolean;
}

const KEEP_DAYS = 14;

function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    // 파일이 깨졌는데 빈 상태로 시작하면 중복 게시하거나 등록을 잃으므로 멈춘다.
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return fallback;
  }
}

function writeJson(file: string, value: unknown): void {
  writeFileSync(`${file}.tmp`, JSON.stringify(value, null, 2));
  renameSync(`${file}.tmp`, file);
}

export class Store {
  #file: string;
  #days: Record<DateString, Partial<Record<SourceId, DayState>>>;

  constructor(dir: string) {
    mkdirSync(dir, { recursive: true });
    this.#file = join(dir, 'state.json');
    this.#days = readJson(this.#file, {});
  }

  get(date: DateString, source: SourceId): DayState {
    return this.#days[date]?.[source] ?? {};
  }

  update(date: DateString, source: SourceId, patch: Partial<DayState>): void {
    (this.#days[date] ??= {})[source] = { ...this.get(date, source), ...patch };
    for (const old of Object.keys(this.#days).sort().slice(0, -KEEP_DAYS)) delete this.#days[old];
    writeJson(this.#file, this.#days);
  }
}

export interface Draw {
  /** 고른 쿠키: 1, 2, 3 */
  pick: number;
  slip: string;
}

/** 오늘 깐 포춘쿠키. 날짜가 바뀌면 비운다. */
export class Cookies {
  #file: string;
  #day: { date: DateString; draws: Record<string, Draw> };

  constructor(dir: string) {
    mkdirSync(dir, { recursive: true });
    this.#file = join(dir, 'cookies.json');
    this.#day = readJson(this.#file, { date: '', draws: {} });
  }

  get(date: DateString, user: string): Draw | undefined {
    return this.#day.date === date ? this.#day.draws[user] : undefined;
  }

  set(date: DateString, user: string, draw: Draw): void {
    if (this.#day.date !== date) this.#day = { date, draws: {} };
    this.#day.draws[user] = draw;
    writeJson(this.#file, this.#day);
  }
}

/** 사용자별 등록한 별자리. 게시 기록과 달리 지우지 않는다. */
export class Registrations {
  #file: string;
  #signs: Record<string, SignId>;

  constructor(dir: string) {
    mkdirSync(dir, { recursive: true });
    this.#file = join(dir, 'registrations.json');
    this.#signs = readJson(this.#file, {});
  }

  get(user: string): SignId | undefined {
    return this.#signs[user];
  }

  users(): string[] {
    return Object.keys(this.#signs);
  }

  set(user: string, sign: SignId): void {
    this.#signs[user] = sign;
    writeJson(this.#file, this.#signs);
  }

  /** 등록이 있었으면 true. */
  delete(user: string): boolean {
    if (!(user in this.#signs)) return false;
    delete this.#signs[user];
    writeJson(this.#file, this.#signs);
    return true;
  }
}
