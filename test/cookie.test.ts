import assert from 'node:assert/strict';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseCommand } from '../src/commands.ts';
import { choiceMessage, openCookie, openedMessage, SLIPS } from '../src/cookie.ts';
import type { BlockMessage } from '../src/cookie.ts';
import { Cookies } from '../src/store.ts';

const date = '2026-12-10';

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'cookie-'));
  const shown: BlockMessage[] = [];
  const whispers: string[] = [];
  const deps = {
    cookies: new Cookies(dir),
    async show(message: BlockMessage) {
      shown.push(message);
    },
    async whisper(text: string) {
      whispers.push(text);
    },
    async wait() {},
    random: () => 0,
  };
  const open = (pick: number, { user = 'U1', owner = 'U1', day = date } = {}) =>
    openCookie({ user, owner, pick, date: day }, deps);
  const images = () =>
    shown.map((m) => m.blocks.flatMap((b) => (b.type === 'image' && 'image_url' in b ? [b.image_url] : []))[0]);
  return { dir, deps, shown, whispers, open, images };
}

test('명령 해석: 포춘쿠키', () => {
  assert.deepEqual(parseCommand('<@U1> 포춘 쿠키'), { kind: 'cookie' });
});

test('깨지는 GIF를 보여준 뒤에 쪽지를 붙인다', async () => {
  const { open, shown, images, dir } = setup();
  await open(2);
  assert.match(images()[0], /crack-2\.gif$/);
  assert.doesNotMatch(JSON.stringify(shown[0]), new RegExp(SLIPS[0]));
  assert.match(images()[1], /open-2\.png$/);
  assert.match(shown[1].text, new RegExp(SLIPS[0]));
  assert.deepEqual(new Cookies(dir).get(date, 'U1'), { pick: 2, slip: SLIPS[0] });
});

test('하루에 한 번만 깐다. 날짜가 바뀌면 다시 깐다', async () => {
  const { open, deps, images } = setup();
  await open(2);
  deps.random = () => 0.5;
  await open(3);
  assert.equal(images().length, 3);
  assert.match(images()[2], /open-2\.png$/);
  await open(3, { day: '2026-12-11' });
  assert.equal(deps.cookies.get('2026-12-11', 'U1')?.pick, 3);
});

test('남의 쿠키는 깔 수 없다', async () => {
  const { open, shown, whispers, deps } = setup();
  await open(1, { user: 'U2' });
  assert.equal(shown.length, 0);
  assert.equal(whispers.length, 1);
  assert.equal(deps.cookies.get(date, 'U2'), undefined);
});

test('까는 중에 다시 누르면 무시한다', async () => {
  const { open, shown } = setup();
  await Promise.all([open(1), open(2)]);
  assert.equal(shown.length, 2);
});

test('메시지가 가리키는 그림이 저장소에 있다', () => {
  const messages = [choiceMessage('U1'), ...[1, 2, 3].map((pick) => openedMessage('U1', { pick, slip: 'x' }))];
  const files = messages.flatMap((m) =>
    m.blocks.flatMap((b) => (b.type === 'image' && 'image_url' in b ? [b.image_url.split('/').at(-1)!] : [])),
  );
  for (const file of [...files, 'crack-1.gif', 'crack-2.gif', 'crack-3.gif']) {
    assert.ok(existsSync(new URL(`../assets/fortune-cookie/${file}`, import.meta.url)), file);
  }
});

test('쪽지는 1,000개이고 겹치지 않는다', () => {
  assert.equal(SLIPS.length, 1000);
  assert.equal(new Set(SLIPS).size, SLIPS.length);
});
