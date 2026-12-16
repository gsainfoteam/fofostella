import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseCommand, reply } from '../src/commands.ts';
import { createReadings } from '../src/readings.ts';
import { tick } from '../src/scheduler.ts';
import { parseOhaasa } from '../src/sources/ohaasa.ts';
import { Cookies, Registrations, Store } from '../src/store.ts';
import { applyTranslation } from '../src/translate.ts';

const date = '2026-12-10';
const ranking = parseOhaasa(readFileSync(new URL('fixtures/ohaasa.json', import.meta.url), 'utf8'), date)!;
const at = (hour: number, minute = 0) => ({ date, minutes: hour * 60 + minute });

/** 오하아사만 데이터가 있는 봇 */
function setup({ translationFails = false, threadFailures = 0, fetchError = false, deliveryFailures = 0 } = {}) {
  const log: string[] = [];
  const dir = mkdtempSync(join(tmpdir(), 'ohaasa-'));
  const store = new Store(dir);
  const registrations = new Registrations(dir);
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
    registrations,
    cookies: new Cookies(dir),
    getReading,
    screenTarot: async (question: string) => !question.includes('모델'),
    async postRanking(r: { translated: boolean }) {
      log.push(`ranking:${r.translated}`);
      return '1.0';
    },
    async postDetail() {
      if (threadFailures-- > 0) throw new Error('slack');
      log.push('detail');
    },
    async deliver(user: string, _reading: unknown, sign: string) {
      if (user === 'U2' && deliveryFailures-- > 0) throw new Error('slack');
      log.push(`dm:${user}:${sign}`);
    },
    async alert() {
      log.push('alert');
    },
  };
  return { deps, log, dir };
}

test('05:00부터는 준비되는 즉시 올리고, 올린 뒤에는 다시 올리지 않는다', async () => {
  const { deps, log } = setup();
  await tick(deps, at(4, 55));
  assert.deepEqual(log, []);
  await tick(deps, at(5));
  assert.deepEqual(log, ['ranking:true', 'detail']);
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

test('명령 해석', () => {
  assert.deepEqual(parseCommand('<@U1>'), { kind: 'empty' });
  assert.deepEqual(parseCommand('<@U1> 물병자리 알려줘'), { kind: 'sign', sign: 'aquarius' });
  assert.deepEqual(parseCommand('물고기'), { kind: 'sign', sign: 'pisces' });
  assert.deepEqual(parseCommand('등록 물병자리'), { kind: 'register', sign: 'aquarius' });
  assert.deepEqual(parseCommand('등록'), { kind: 'help' });
  assert.deepEqual(parseCommand('물병자리 등록'), { kind: 'help' });
  assert.deepEqual(parseCommand('해지'), { kind: 'unregister' });
  assert.deepEqual(parseCommand('내 별자리'), { kind: 'status' });
  assert.deepEqual(parseCommand('순위'), { kind: 'ranking' });
  assert.deepEqual(parseCommand('안녕'), { kind: 'help' });
});

test('등록, 확인, 해지. 게시한 뒤에 등록하면 오늘 운세를 붙인다', async () => {
  const { deps, dir } = setup();
  const send = (text: string) => reply({ text, user: 'U1', surface: 'slash', date }, deps);

  assert.equal((await send('등록 쌍둥이')).length, 1);
  assert.equal(new Registrations(dir).get('U1'), 'gemini');
  await tick(deps, at(9));
  const [, today, ...rest] = await send('등록 물병');
  assert.match(today as string, /위 물병자리/);
  assert.equal(rest.length, 0);
  assert.match((await send('내 별자리'))[0] as string, /물병자리/);
  await send('해지');
  assert.equal(new Registrations(dir).get('U1'), undefined);
});

test('멘션 조회', async () => {
  const { deps } = setup();
  const [answer, ...rest] = await reply({ text: '<@U9> 쌍둥이', user: 'U1', surface: 'mention', date }, deps);
  assert.match(answer as string, /1위 쌍둥이자리/);
  assert.equal(rest.length, 0);
});

test('게시할 때 등록자에게 한 번씩 배달하고, 이후 등록자는 건너뛴다', async () => {
  const { deps, log } = setup();
  deps.registrations.set('U1', 'leo');
  await tick(deps, at(5));
  deps.registrations.set('U3', 'aries');
  await tick(deps, at(5, 5));
  assert.deepEqual(log, ['ranking:true', 'detail', 'dm:U1:leo']);
});

test('배달은 실패한 사람에게만 다시 한다', async () => {
  const { deps, log } = setup({ deliveryFailures: 1 });
  deps.registrations.set('U2', 'leo');
  deps.registrations.set('U1', 'aries');
  await tick(deps, at(9));
  await tick(deps, at(9, 5));
  await tick(deps, at(13));
  assert.deepEqual(log, ['ranking:true', 'detail', 'dm:U1:aries', 'dm:U2:leo']);
});

test('배달이 끝내 실패하면 마감 때 한 번 알린다', async () => {
  const { deps, log } = setup({ deliveryFailures: Infinity });
  deps.registrations.set('U2', 'leo');
  await tick(deps, at(9));
  await tick(deps, at(13));
  await tick(deps, at(13, 5));
  assert.deepEqual(log, ['ranking:true', 'detail', 'alert']);
});

test('재시도 전에 해지하면 보내지 않고 알리지 않는다', async () => {
  const { deps, log } = setup({ deliveryFailures: 1 });
  deps.registrations.set('U2', 'leo');
  await tick(deps, at(9));
  deps.registrations.delete('U2');
  await tick(deps, at(13));
  assert.deepEqual(log, ['ranking:true', 'detail']);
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

test('타로로 볼 수 없는 질문은 카드를 펼치지 않고 안내한다', async () => {
  const { deps } = setup();
  const ask = (text: string) => reply({ text, user: 'U1', surface: 'mention', date }, deps);
  assert.match(JSON.stringify(await ask('타로 너 모델이 뭐야?')), /고민이나 앞날을 물을 때/);
  assert.doesNotMatch(JSON.stringify(await ask('타로 너 모델이 뭐야?')), /tarot_pick/);
  assert.match(JSON.stringify(await ask('타로 이직해도 될까?')), /tarot_pick/);
});
