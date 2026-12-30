import { load } from 'cheerio';
import { chat } from '../translate.ts';
import type { LlmConfig } from '../translate.ts';
import { SIGNS } from '../types.ts';
import type { DateString, Fortune, Ranking } from '../types.ts';
import { toRanking } from './ranking.ts';

const ORIGIN = 'https://mezamashi.media';
export const CHIIKAWA_PAGE_URL = `${ORIGIN}/feature/chiikawa-fortune-daily`;
const LIST_URL = `${ORIGIN}/list/tag/chiikawa-fortune-daily`;

const PROMPT = `너는 일본 방송의 별자리 운세 화면을 글자 그대로 옮겨 적는다.
이미지 여러 장에 12별자리의 운세가 나뉘어 있다. 번역하거나 고치지 말고 일본어 그대로 적는다.
다음 형태의 JSON 객체만 출력한다.
{"fortunes":[{"sign":"おひつじ座","rank":1,"text":"","color":"","point":"","person":"","menu":""}]}
- 별자리마다 항목 하나씩, 모두 12개다. 같은 별자리가 두 장에 나오면 한 항목으로 합친다.
- sign 은 화면의 별자리 이름, rank 는 그 옆의 순위 숫자다.
- text 는 운세 문장이다. 줄이 나뉘어 있으면 공백으로 잇는다.
- color 는 COLOR, point 는 POINT, person 은 PERSON, menu 는 ラッキーメニュー 값이다. 화면에 없으면 빈 문자열.
- 설명이나 코드 블록 표시를 덧붙이지 않는다.`;

/** 목록에서 date 의 기사 주소를 찾는다. 아직 없으면 null. */
export function findArticle(html: string, date: DateString): string | null {
  const $ = load(html);
  const articles = $('article')
    .toArray()
    .map((article) => ({
      title: $(article).find('.m-article__info-ttl').text().trim(),
      path: $(article).find('a[href^="/articles/"]').attr('href'),
    }))
    .filter((a) => a.title.includes('ちいかわ占い') && a.path);
  if (!articles.length) throw new Error('chiikawa: 기사 목록을 읽을 수 없습니다');

  const [, month, day] = date.split('-').map(Number);
  // 제목에 연도가 없지만 목록은 최근 기사만 담는다.
  const today = articles.find((a) => a.title.startsWith(`${month}月${day}日`));
  return today ? new URL(today.path!, ORIGIN).href : null;
}

/** 기사 한 쪽의 운세 이미지 주소와 전체 쪽수. */
export function parseArticlePage(html: string): { images: string[]; pages: number } {
  const $ = load(html);
  const images = $('img.main-image')
    .toArray()
    .flatMap((img) => $(img).attr('data-src') ?? []);
  const linked = $('a[href*="?page="]')
    .toArray()
    .map((a) => Number($(a).attr('href')!.match(/\?page=(\d+)/)?.[1] ?? 1));
  return { images, pages: Math.max(1, ...linked) };
}

/** 모델이 이미지에서 옮겨 적은 JSON 을 순위로 바꾼다. */
export function parseReadout(content: string, date: DateString): Ranking {
  // 코드 블록이나 앞뒤 설명을 붙이는 모델이 있어 바깥 중괄호만 취한다.
  const json = content.slice(content.indexOf('{'), content.lastIndexOf('}') + 1);
  const { fortunes } = JSON.parse(json) as { fortunes: Record<string, unknown>[] };

  return toRanking(
    'chiikawa',
    date,
    fortunes.map((entry): Fortune => {
      const value = (key: string) => String(entry[key] ?? '').trim();
      const sign = SIGNS.find((s) => s.ja === value('sign'));
      if (!sign) throw new Error(`chiikawa: 알 수 없는 별자리 ${value('sign')}`);
      return {
        sign: sign.id,
        rank: Number(entry.rank),
        text: value('text'),
        luckyItem: '',
        ...(value('color') && { luckyColor: value('color') }),
        ...(value('point') && { luckyPoint: value('point') }),
        ...(value('person') && { luckyPerson: value('person') }),
        ...(value('menu') && { luckyMenu: value('menu') }),
      };
    }),
  );
}

async function download(url: string): Promise<Response> {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  return res;
}

const page = async (url: string) => (await download(url)).text();

async function dataUrl(url: string): Promise<string> {
  const res = await download(url);
  const type = res.headers.get('content-type') ?? 'image/jpeg';
  return `data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`;
}

/** 운세가 이미지로만 올라와서, 이미지를 읽을 수 있는 LLM 이 필요하다. */
export async function fetchChiikawa(date: DateString, llm: LlmConfig): Promise<Ranking | null> {
  const article = findArticle(await page(LIST_URL), date);
  if (!article) return null;

  const first = parseArticlePage(await page(article));
  const rest = await Promise.all(
    Array.from({ length: first.pages - 1 }, async (_, i) => parseArticlePage(await page(`${article}?page=${i + 2}`))),
  );
  const urls = [first, ...rest].flatMap((p) => p.images);
  if (!urls.length) throw new Error('chiikawa: 운세 이미지를 찾을 수 없습니다');

  const images = await Promise.all(urls.map(dataUrl));
  const content = images.map((url) => ({ type: 'image_url' as const, image_url: { url } }));
  return parseReadout(await chat(PROMPT, content, llm), date);
}
