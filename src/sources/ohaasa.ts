import { SIGNS } from '../types.ts';
import type { DateString, Ranking } from '../types.ts';
import { toRanking } from './ranking.ts';

export const OHAASA_DATA_URL = 'https://www.asahi.co.jp/data/ohaasa2020/horoscope.json';

interface Payload {
  onair_date: string;
  detail: { ranking_no: string; horoscope_st: string; horoscope_text: string }[];
}

/** date 의 데이터가 아직 없으면 null. */
export function parseOhaasa(body: string, date: DateString): Ranking | null {
  const payload = JSON.parse(body) as Payload[];
  if (!Array.isArray(payload) || !payload.every((p) => typeof p.onair_date === 'string')) {
    throw new Error('ohaasa: 알 수 없는 JSON 구조입니다');
  }
  const day = payload.find((p) => p.onair_date === date.replaceAll('-', ''));
  if (!day) return null;

  const fortunes = day.detail.map((d) => {
    const sign = SIGNS[Number(d.horoscope_st) - 1];
    if (!sign) throw new Error(`ohaasa: 알 수 없는 별자리 코드 ${d.horoscope_st}`);
    // 탭으로 구분된 문장들, 마지막 칸이 행운의 아이템
    const parts = d.horoscope_text.split('\t').map((s) => s.trim()).filter(Boolean);
    const luckyItem = parts.pop() ?? '';
    return { sign: sign.id, rank: Number(d.ranking_no), text: parts.join(' '), luckyItem };
  });
  return toRanking('ohaasa', date, fortunes);
}
