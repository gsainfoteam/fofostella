import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseGogo } from '../src/sources/gogo.ts';
import { parseOhaasa } from '../src/sources/ohaasa.ts';

const fixture = (name: string) => readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8');
const ohaasa = fixture('ohaasa.json');
const gogo = fixture('gogo.html');

test('오하아사: 순위와 행운의 아이템', () => {
  const ranking = parseOhaasa(ohaasa, '2026-12-10')!;
  assert.equal(ranking.fortunes.length, 12);
  assert.deepEqual(ranking.fortunes[0], {
    sign: 'gemini',
    rank: 1,
    text: 'テスト文1の一行目 テスト文1の二行目',
    luckyItem: 'テスト品1',
  });
});

test('고고별자리: 순위, 행운 정보, 점수', () => {
  const ranking = parseGogo(gogo, '2026-12-10')!;
  assert.equal(ranking.fortunes.length, 12);
  const [first, second] = ranking.fortunes;
  assert.equal(first.sign, 'aquarius');
  assert.equal(first.luckyColor, 'テスト色1');
  assert.equal(first.luckyItem, 'テスト鍵1');
  assert.deepEqual(second.scores, { money: 5, love: 4, work: 5, health: 4 });
});

test('다른 날짜의 데이터는 아직 없는 것으로 본다', () => {
  assert.equal(parseOhaasa(ohaasa, '2026-12-11'), null);
  assert.equal(parseGogo(gogo, '2026-12-11'), null);
});

test('구조가 바뀌면 오류', () => {
  assert.throws(() => parseGogo('<html></html>', '2026-12-10'));
  assert.throws(() => parseGogo(gogo.replaceAll('class="read"', 'class="x"'), '2026-12-10'));
  assert.throws(() => parseOhaasa('{}', '2026-12-10'));
});
