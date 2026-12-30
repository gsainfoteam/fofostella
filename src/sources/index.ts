import type { LlmConfig } from '../translate.ts';
import type { DateString, Ranking, SourceId } from '../types.ts';
import { CHIIKAWA_PAGE_URL, fetchChiikawa } from './chiikawa.ts';
import { GOGO_PAGE_URL, parseGogo } from './gogo.ts';
import { OHAASA_DATA_URL, parseOhaasa } from './ohaasa.ts';

export const SOURCES: Record<SourceId, { name: string; pageUrl: string }> = {
  ohaasa: { name: '오하아사', pageUrl: 'https://www.asahi.co.jp/ohaasa/week/horoscope/' },
  gogo: { name: '고고별자리', pageUrl: GOGO_PAGE_URL },
  chiikawa: { name: '치이카와', pageUrl: CHIIKAWA_PAGE_URL },
};

export const SOURCE_IDS = Object.keys(SOURCES) as SourceId[];

async function get(url: string): Promise<string> {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  return res.text();
}

/** llm 은 이미지를 읽을 수 있어야 한다. 치이카와만 쓴다. */
export async function fetchRanking(source: SourceId, date: DateString, llm: LlmConfig): Promise<Ranking | null> {
  switch (source) {
    case 'ohaasa':
      return parseOhaasa(await get(OHAASA_DATA_URL), date);
    case 'gogo':
      return parseGogo(await get(process.env.GOGO_FETCH_URL || GOGO_PAGE_URL), date);
    case 'chiikawa':
      return fetchChiikawa(date, llm);
  }
}
