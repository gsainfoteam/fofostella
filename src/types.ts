export const SIGNS = [
  { id: 'aries', ko: '양자리', ja: 'おひつじ座' },
  { id: 'taurus', ko: '황소자리', ja: 'おうし座' },
  { id: 'gemini', ko: '쌍둥이자리', ja: 'ふたご座' },
  { id: 'cancer', ko: '게자리', ja: 'かに座' },
  { id: 'leo', ko: '사자자리', ja: 'しし座' },
  { id: 'virgo', ko: '처녀자리', ja: 'おとめ座' },
  { id: 'libra', ko: '천칭자리', ja: 'てんびん座' },
  { id: 'scorpio', ko: '전갈자리', ja: 'さそり座' },
  { id: 'sagittarius', ko: '사수자리', ja: 'いて座' },
  { id: 'capricorn', ko: '염소자리', ja: 'やぎ座' },
  { id: 'aquarius', ko: '물병자리', ja: 'みずがめ座' },
  { id: 'pisces', ko: '물고기자리', ja: 'うお座' },
] as const;

export type SignId = (typeof SIGNS)[number]['id'];
export type SourceId = 'ohaasa' | 'gogo' | 'chiikawa';

/** YYYY-MM-DD (일본과 한국은 같은 시간대) */
export type DateString = string;

export interface Fortune {
  sign: SignId;
  rank: number;
  text: string;
  luckyItem: string;
  luckyColor?: string;
  /** 행운의 포인트, 인물, 메뉴 (치이카와만) */
  luckyPoint?: string;
  luckyPerson?: string;
  luckyMenu?: string;
  /** 부문별 점수 (고고별자리만) */
  scores?: { money: number; love: number; work: number; health: number };
}

/** 한 출처의 하루치 순위. fortunes 는 1위부터. */
export interface Ranking {
  source: SourceId;
  date: DateString;
  fortunes: Fortune[];
}

export interface Reading extends Ranking {
  /** false 면 text 등이 일본어 원문 */
  translated: boolean;
}
