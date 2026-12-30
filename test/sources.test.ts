import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { findArticle, parseArticlePage, parseReadout } from '../src/sources/chiikawa.ts';
import { parseGogo } from '../src/sources/gogo.ts';
import { parseOhaasa } from '../src/sources/ohaasa.ts';
import { applyTranslation } from '../src/translate.ts';
import { SIGNS } from '../src/types.ts';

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

const card = (path: string, title: string) =>
  `<article><a href="${path}"></a><div class="m-article__info-ttl">${title}</div></article>`;
const list = card('/articles/-/2', '12月10日(木)の「ちいかわ占い」') + card('/articles/-/1', '12月1日(火)の「ちいかわ占い」');

test('치이카와: 목록에서 그날 기사를 찾는다', () => {
  assert.equal(findArticle(list, '2026-12-10'), 'https://mezamashi.media/articles/-/2');
  assert.equal(findArticle(list, '2026-12-01'), 'https://mezamashi.media/articles/-/1');
  assert.equal(findArticle(list, '2026-12-11'), null);
  assert.throws(() => findArticle('<html></html>', '2026-12-10'));
});

test('치이카와: 기사에서 운세 이미지와 쪽수를 읽는다', () => {
  const html =
    '<img class="main-image lazy" data-src="https://example.com/1.jpg">' +
    '<img class="m-article__img" data-src="https://example.com/thumb.jpg">' +
    '<a href="/articles/-/2?page=2">2</a><a href="/articles/-/2?page=5">5</a>';
  assert.deepEqual(parseArticlePage(html), { images: ['https://example.com/1.jpg'], pages: 5 });
});

const readout = SIGNS.map((s, i) => ({
  sign: s.ja,
  rank: i + 1,
  text: '文',
  color: '色',
  point: i ? 'ポイント' : '',
  person: i ? '' : '人',
  menu: i === 11 ? 'カレー' : '',
}));

test('치이카와: 옮겨 적은 내용을 순위로 바꾸고 번역을 적용한다', () => {
  const { fortunes } = parseReadout(JSON.stringify({ fortunes: readout }), '2026-12-10');
  assert.deepEqual(fortunes[0], { sign: 'aries', rank: 1, text: '文', luckyItem: '', luckyColor: '色', luckyPerson: '人' });

  const output = Object.fromEntries(fortunes.map((f) => [f.sign, ['문구', '', '색', '포인트']]));
  output.aries = ['문구', '', '색', '사람'];
  output.pisces = ['문구', '', '색', '포인트', '카레'];
  const translated = applyTranslation(fortunes, JSON.stringify(output));
  assert.equal(translated[0].luckyPerson, '사람');
  assert.equal(translated[11].luckyPoint, '포인트');
  assert.equal(translated[11].luckyMenu, '카레');
});

test('치이카와: 빠진 별자리가 있으면 오류', () => {
  assert.throws(() => parseReadout(JSON.stringify({ fortunes: readout.slice(1) }), '2026-12-10'));
});
