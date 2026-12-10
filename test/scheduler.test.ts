import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseMention, replyToMention } from '../src/mention.ts';
import { createReadings } from '../src/readings.ts';
import { tick } from '../src/scheduler.ts';
import { parseOhaasa } from '../src/sources/ohaasa.ts';
import { Store } from '../src/store.ts';
import { applyTranslation } from '../src/translate.ts';

const date = '2026-12-10';
const ranking = parseOhaasa(readFileSync(new URL('fixtures/ohaasa.json', import.meta.url), 'utf8'), date)!;
const at = (hour: number, minute = 0) => ({ date, minutes: hour * 60 + minute });

/** 오하아사만 데이터가 있는 봇 */
function setup({ translationFails = false, threadFailures = 0, fetchError = false } = {}) {
  const log: string[] = [];
  const store = new Store(mkdtempSync(join(tmpdir(), 'ohaasa-')));
  const getReading = createReadings({
    store,
    async fetchRanking(source) {
      if (source !== 'ohaasa') return null;
      if (fetchError) throw new Error('boom');
      return ranking;
    },
    async translate(r) {
      if (translationFails) throw new Error('LLM down');
      return r.fortunes;
    },
  });
  const deps = {
    store,
    getReading,
    async postRanking(r: { translated: boolean }) {
      log.push(`ranking:${r.translated}`);
      return '1.0';
    },
    async postDetail() {
      if (threadFailures-- > 0) throw new Error('slack');
      log.push('detail');
    },
    async alert() {
      log.push('alert');
    },
  };
  return { deps, log };
}

test('09:00 전에는 올리지 않고, 올린 뒤에는 다시 올리지 않는다', async () => {
  const { deps, log } = setup();
  await tick(deps, at(8, 55));
  assert.deepEqual(log, []);
  await tick(deps, at(9));
  await tick(deps, at(9, 5));
  await tick(deps, at(13));
  assert.deepEqual(log, ['ranking:true', 'detail']);
});

test('번역 실패는 13:00까지 기다렸다가 원문으로 올리고 알린다', async () => {
  const { deps, log } = setup({ translationFails: true });
  await tick(deps, at(12, 55));
  assert.deepEqual(log, []);
  await tick(deps, at(13));
  await tick(deps, at(13, 5));
  assert.deepEqual(log, ['ranking:false', 'detail', 'alert']);
});

test('스레드만 실패하면 스레드만 다시 올린다', async () => {
  const { deps, log } = setup({ threadFailures: 1 });
  await tick(deps, at(9));
  await tick(deps, at(9, 5));
  assert.deepEqual(log, ['ranking:true', 'detail']);
});

test('오류는 마감 때 한 번만 알리고, 마감 후에는 아무것도 하지 않는다', async () => {
  const { deps, log } = setup({ fetchError: true });
  await tick(deps, at(11));
  assert.deepEqual(log, []);
  await tick(deps, at(13));
  await tick(deps, at(13, 5));
  await tick(deps, at(20));
  assert.deepEqual(log, ['alert']);
});

test('멘션 해석과 응답', async () => {
  assert.equal(parseMention('<@U1>'), 'all');
  assert.equal(parseMention('<@U1> 물병자리 알려줘'), 'aquarius');
  assert.equal(parseMention('<@U1> 물고기'), 'pisces');
  assert.equal(parseMention('<@U1> 안녕'), null);
  const { deps } = setup();
  const [reply, ...rest] = await replyToMention('<@U1> 쌍둥이', date, deps.getReading);
  assert.match(reply, /1위 쌍둥이자리/);
  assert.equal(rest.length, 0);
});

test('번역 응답: 코드 블록은 허용하고 누락은 거부한다', () => {
  const body = Object.fromEntries(ranking.fortunes.map((f) => [f.sign, ['문구', '아이템', '']]));
  const result = applyTranslation(ranking.fortunes, '```json\n' + JSON.stringify(body) + '\n```');
  assert.equal(result[0].text, '문구');
  delete body.aries;
  assert.throws(() => applyTranslation(ranking.fortunes, JSON.stringify(body)));
});

test('재시도에 성공하면 이전 오류는 알리지 않는다', async () => {
  const { deps, log } = setup({ threadFailures: 1 });
  await tick(deps, at(9));
  await tick(deps, at(9, 5));
  await tick(deps, at(13));
  assert.deepEqual(log, ['ranking:true', 'detail']);
});
