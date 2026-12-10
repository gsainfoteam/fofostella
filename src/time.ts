import type { DateString } from './types.ts';

const format = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

export function kstNow(now = new Date()): { date: DateString; minutes: number } {
  const [date, time] = format.format(now).split(' ');
  const [hour, minute] = time.split(':').map(Number);
  return { date, minutes: hour * 60 + minute };
}
