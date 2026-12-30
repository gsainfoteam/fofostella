import { SOURCES } from './sources/index.ts';
import { SIGNS } from './types.ts';
import type { Fortune, Reading, SignId } from './types.ts';

const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
export const signName = (id: SignId) => SIGNS.find((s) => s.id === id)!.ko;

const weekdays = ['일', '월', '화', '수', '목', '금', '토'];
function title(reading: Reading): string {
  const [year, month, day] = reading.date.split('-').map(Number);
  const weekday = weekdays[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  return `🔮 *${SOURCES[reading.source].name}* · ${month}월 ${day}일 (${weekday})`;
}

const untranslated = (reading: Reading) =>
  reading.translated ? [] : ['_번역에 실패해 상세 내용은 일본어 원문입니다._'];

export function rankingMessage(reading: Reading): string {
  return [
    title(reading),
    ...reading.fortunes.map((f) => `${f.rank}위 ${signName(f.sign)}`),
    `<${SOURCES[reading.source].pageUrl}|원문 보기>`,
    ...untranslated(reading),
  ].join('\n');
}

function fortuneBlock(f: Fortune): string {
  const lucky = [
    f.luckyColor && `행운의 색: ${escape(f.luckyColor)}`,
    f.luckyItem && `행운의 아이템: ${escape(f.luckyItem)}`,
    f.luckyPoint && `행운의 포인트: ${escape(f.luckyPoint)}`,
    f.luckyPerson && `행운의 인물: ${escape(f.luckyPerson)}`,
    f.luckyMenu && `행운의 메뉴: ${escape(f.luckyMenu)}`,
  ].filter(Boolean);
  const s = f.scores;
  return [
    `*${f.rank}위 ${signName(f.sign)}*`,
    escape(f.text),
    lucky.join(' · '),
    s && `금전 ${s.money} · 연애 ${s.love} · 일 ${s.work} · 건강 ${s.health} (5점 만점)`,
  ].filter(Boolean).join('\n');
}

export function detailMessage(reading: Reading): string {
  return reading.fortunes.map(fortuneBlock).join('\n\n');
}

export function signMessage(reading: Reading, sign: SignId): string {
  const fortune = reading.fortunes.find((f) => f.sign === sign)!;
  return [title(reading), ...untranslated(reading), fortuneBlock(fortune)].join('\n');
}
