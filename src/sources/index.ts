import type { DateString, Ranking, SourceId } from '../types.ts';
import { GOGO_PAGE_URL, parseGogo } from './gogo.ts';
import { OHAASA_DATA_URL, parseOhaasa } from './ohaasa.ts';

export const SOURCES: Record<SourceId, { name: string; pageUrl: string }> = {
  ohaasa: { name: '오하아사', pageUrl: 'https://www.asahi.co.jp/ohaasa/week/horoscope/' },
  gogo: { name: '고고별자리', pageUrl: GOGO_PAGE_URL },
};

export const SOURCE_IDS = Object.keys(SOURCES) as SourceId[];

async function get(url: string): Promise<string> {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  return res.text();
}

export async function fetchRanking(source: SourceId, date: DateString): Promise<Ranking | null> {
  return source === 'ohaasa'
    ? parseOhaasa(await get(OHAASA_DATA_URL), date)
    : parseGogo(await get(process.env.GOGO_FETCH_URL || GOGO_PAGE_URL), date);
}
