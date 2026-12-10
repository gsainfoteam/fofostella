// 슬랙 없이 오늘 올라갈 메시지를 출력한다. LLM 설정이 없으면 일본어 원문으로 보여준다.
import { llmConfig } from './config.ts';
import { detailMessage, rankingMessage } from './messages.ts';
import { fetchRanking, SOURCE_IDS } from './sources/index.ts';
import { kstNow } from './time.ts';
import { translate } from './translate.ts';

const { date } = kstNow();
for (const source of SOURCE_IDS) {
  const ranking = await fetchRanking(source, date);
  if (!ranking) {
    console.log(`[${source}] ${date} 데이터가 아직 없습니다.\n`);
    continue;
  }
  const reading = process.env.LLM_API_KEY
    ? { ...ranking, fortunes: await translate(ranking, llmConfig()), translated: true }
    : { ...ranking, translated: false };
  console.log(`${rankingMessage(reading)}\n\n${detailMessage(reading)}\n`);
}
