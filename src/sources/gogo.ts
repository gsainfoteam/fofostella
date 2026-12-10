import { load } from 'cheerio';
import { SIGNS } from '../types.ts';
import type { DateString, Ranking } from '../types.ts';
import { toRanking } from './ranking.ts';

export const GOGO_PAGE_URL = 'https://www.tv-asahi.co.jp/goodmorning/uranai/';

/** date 의 데이터가 아직 없으면 null. */
export function parseGogo(html: string, date: DateString): Ranking | null {
  const $ = load(html);

  const title = $('#ranking .ttl-area').first().text();
  const shown = title.match(/(\d{1,2})月(\d{1,2})日/);
  if (!shown) throw new Error('gogo: 날짜를 찾을 수 없습니다');
  const [, month, day] = date.split('-').map(Number);
  if (Number(shown[1]) !== month || Number(shown[2]) !== day) return null;

  const fortunes = $('#ranking .rank-box a').toArray().map((link) => {
    const name = $(link).find('span').text().trim();
    const sign = SIGNS.find((s) => s.ja === name);
    if (!sign) throw new Error(`gogo: 알 수 없는 별자리 ${name}`);
    const rank = Number($(link).find('img.rank').attr('src')?.match(/rank-(\d+)/)?.[1]);

    const box = $(`.seiza-box[id="${$(link).attr('data-label')}"]`);
    const after = (selector: string) => {
      const node = box.find(selector).get(0)?.nextSibling;
      return node && 'data' in node ? node.data.replace(/^[\s：:]+/, '').trim() : '';
    };
    const score = (kind: string) => box.find(`img.icon-${kind}`).length;

    return {
      sign: sign.id,
      rank,
      text: box.find('p.read').text().trim(),
      luckyColor: after('.lucky-color-txt'),
      luckyItem: after('.key-txt'),
      scores: { money: score('money'), love: score('love'), work: score('work'), health: score('health') },
    };
  });
  return toRanking('gogo', date, fortunes);
}
