import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { parseCommand } from '../src/commands.ts';
import type { BlockMessage } from '../src/cookie.ts';
import { CARDS, parseState, pickCard, screenQuestion, spreadMessage, tarotIdle } from '../src/tarot.ts';
import type { TarotState } from '../src/tarot.ts';

const start: TarotState = { owner: 'U1', question: '이직해도 될까?', drawn: [] };

function setup() {
  const shown: BlockMessage[] = [];
  const deps = {
    async show(message: BlockMessage) {
      shown.push(message);
    },
    read: async (_: TarotState) => '풀이입니다',
    async wait() {},
    random: () => 0,
  };
  const buttons = () =>
    shown.at(-1)!.blocks.flatMap((b) => (b.type === 'actions' ? b.elements : [])) as {
      action_id: string;
      value: string;
    }[];
  const pick = (spot: number | undefined, state = parseState(buttons()[0].value)) =>
    pickCard({ state, spot, key: 'ts' }, deps);
  return { deps, shown, buttons, pick };
}

test('명령 해석: 타로 뒤의 말은 질문이다', () => {
  assert.deepEqual(parseCommand('<@U1> 타로 오늘 포춘쿠키  등록해도 될까'), {
    kind: 'tarot',
    question: '오늘 포춘쿠키 등록해도 될까',
  });
  assert.deepEqual(parseCommand('타로 '), { kind: 'tarot', question: '' });
});

test('세 장을 차례로 뽑으면 풀이가 붙는다. 카드는 겹치지 않는다', async () => {
  const { pick, shown, buttons } = setup();
  await pick(4, start);
  assert.match(JSON.stringify(shown[0]), /pick-4\.gif/);
  assert.doesNotMatch(JSON.stringify(shown[0]), /flip-|card-/);
  assert.match(JSON.stringify(shown[1]), /flip-00r\.gif/);
  assert.match(JSON.stringify(shown[2]), /shuffle\.gif/);
  assert.equal(buttons().length, 7);
  await pick(4);
  const before = shown.length;
  await pick(7);
  assert.equal(shown.length - before, 4);
  const result = JSON.stringify(shown.at(-1));
  for (const file of ['card-00r', 'card-01r', 'card-02r']) assert.match(result, new RegExp(file));
  assert.match(result, /풀이입니다/);
  assert.equal(buttons().length, 0);
});

test('풀이에 실패하면 같은 카드로 다시 받는다', async () => {
  const { pick, deps, shown, buttons } = setup();
  deps.read = async () => {
    throw new Error('LLM');
  };
  await pick(1, start);
  await pick(2);
  await pick(3);
  const [retry] = buttons();
  assert.equal(retry.action_id, 'tarot_retry');
  let asked: TarotState | undefined;
  deps.read = async (state) => {
    asked = state;
    return '다시 읽음';
  };
  await pick(undefined);
  assert.deepEqual(asked, parseState(retry.value));
  assert.match(JSON.stringify(shown.at(-1)), /다시 읽음/);
});

test('처리 중에 다시 누르면 무시한다', async () => {
  const { pick, shown } = setup();
  await Promise.all([pick(1, start), pick(2, start)]);
  assert.equal(shown.length, 3);
});

test('종료는 진행 중인 타로가 끝날 때까지 기다린다', async () => {
  const { pick, deps, shown } = setup();
  const gate = Promise.withResolvers<void>();
  deps.wait = () => gate.promise;
  const picking = pick(1, start);
  let idle = false;
  const waiting = tarotIdle().then(() => (idle = true));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(idle, false);
  gate.resolve();
  await waiting;
  assert.equal(shown.length, 3);
  await picking;
});

test('버튼 value 는 슬랙 한도(2,000자)를 넘지 않는다', () => {
  const drawn = [76, 77].map((card) => ({ card, reversed: false }));
  const message = spreadMessage({ owner: 'U'.repeat(11), question: '&amp;'.repeat(200).slice(0, 1000), drawn });
  const actions = message.blocks.find((b) => b.type === 'actions')!;
  assert.ok((actions.elements[0] as { value: string }).value.length <= 2000);
});

test('카드마다 그림이 저장소에 있다', () => {
  assert.equal(CARDS.length, 78);
  assert.equal(new Set(CARDS.map(([name]) => name)).size, 78);
  const files = ['shuffle.gif', ...[1, 2, 3, 4, 5, 6, 7].map((spot) => `pick-${spot}.gif`)];
  for (const i of CARDS.keys()) {
    const id = String(i).padStart(2, '0');
    for (const dir of ['u', 'r']) files.push(`flip-${id}${dir}.gif`, `card-${id}${dir}.png`);
  }
  for (const file of files) assert.ok(existsSync(new URL(`../assets/tarot/${file}`, import.meta.url)), file);
});

test('질문 검수: NO 만 거르고, 검수가 실패하면 통과시킨다', async () => {
  const config = { baseUrl: 'http://127.0.0.1:1', apiKey: 'k', model: 'm' };
  const original = globalThis.fetch;
  const answer = (content: string) => {
    globalThis.fetch = (async () => Response.json({ choices: [{ message: { content } }] })) as typeof fetch;
  };
  try {
    answer('NO');
    assert.equal(await screenQuestion('WFQ가 FCFS보다 선호되는 이유가 뭘까?', config), false);
    answer('OK');
    assert.equal(await screenQuestion('이직해도 될까?', config), true);
    assert.equal(await screenQuestion('', config), true);
    globalThis.fetch = (async () => new Response('err', { status: 500 })) as typeof fetch;
    assert.equal(await screenQuestion('이직해도 될까?', config), true);
  } finally {
    globalThis.fetch = original;
  }
});
