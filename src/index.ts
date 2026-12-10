import bolt from '@slack/bolt';
import { llmConfig, required } from './config.ts';
import { replyToMention } from './mention.ts';
import { detailMessage, rankingMessage } from './messages.ts';
import { createReadings } from './readings.ts';
import { tick, TICK_MS } from './scheduler.ts';
import type { SchedulerDeps } from './scheduler.ts';
import { fetchRanking } from './sources/index.ts';
import { Store } from './store.ts';
import { kstNow } from './time.ts';
import { translate } from './translate.ts';

const llm = llmConfig();
const channel = required('SLACK_CHANNEL_ID');
const admin = process.env.ADMIN_SLACK_USER_ID;
const store = new Store(process.env.DATA_DIR || 'data');
const getReading = createReadings({ store, fetchRanking, translate: (r) => translate(r, llm) });

const app = new bolt.App({
  token: required('SLACK_BOT_TOKEN'),
  appToken: required('SLACK_APP_TOKEN'),
  socketMode: true,
});

app.event('app_mention', async ({ event, say }) => {
  const thread_ts = event.thread_ts ?? event.ts;
  for (const text of await replyToMention(event.text, kstNow().date, getReading)) {
    await say({ text, thread_ts, unfurl_links: false });
  }
});

const deps: SchedulerDeps = {
  store,
  getReading,
  async postRanking(reading) {
    const res = await app.client.chat.postMessage({ channel, text: rankingMessage(reading), unfurl_links: false });
    return res.ts!;
  },
  async postDetail(reading, thread_ts) {
    await app.client.chat.postMessage({ channel, thread_ts, text: detailMessage(reading), unfurl_links: false });
  },
  async alert(text) {
    if (admin) await app.client.chat.postMessage({ channel: admin, text });
    else console.error(text);
  },
};

// 이전 실행이 끝난 뒤에 다음 실행을 예약해 겹치지 않게 한다.
async function run() {
  try {
    await tick(deps, kstNow());
  } catch (error) {
    console.error('스케줄 실행 실패', error);
  }
  setTimeout(run, TICK_MS);
}

await app.start();
console.log('포포스텔라 시작');
void run();
