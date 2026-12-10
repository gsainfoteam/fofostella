import bolt from '@slack/bolt';
import { setTimeout as sleep } from 'node:timers/promises';
import { llmConfig, required } from './config.ts';
import { reply } from './commands.ts';
import type { Message, Request } from './commands.ts';
import { openCookie, PICK_ACTION } from './cookie.ts';
import { detailMessage, rankingMessage, signMessage } from './messages.ts';
import { createReadings } from './readings.ts';
import { tick, TICK_MS } from './scheduler.ts';
import type { SchedulerDeps } from './scheduler.ts';
import { fetchRanking } from './sources/index.ts';
import { Cookies, Registrations, Store } from './store.ts';
import { kstNow } from './time.ts';
import { translate } from './translate.ts';

const llm = llmConfig();
const channel = required('SLACK_CHANNEL_ID');
const admin = process.env.ADMIN_SLACK_USER_ID;
const dataDir = process.env.DATA_DIR || 'data';
const store = new Store(dataDir);
const registrations = new Registrations(dataDir);
const cookies = new Cookies(dataDir);
const getReading = createReadings({ store, fetchRanking, translate: (r) => translate(r, llm) });

const app = new bolt.App({
  token: required('SLACK_BOT_TOKEN'),
  appToken: required('SLACK_APP_TOKEN'),
  socketMode: true,
});

const replyTo = (request: Omit<Request, 'date'>) =>
  reply({ ...request, date: kstNow().date }, { store, registrations, cookies, getReading });

const body = (message: Message) => (typeof message === 'string' ? { text: message } : message);

app.event('app_mention', async ({ event, say }) => {
  if (!event.user) return;
  const thread_ts = event.thread_ts ?? event.ts;
  for (const message of await replyTo({ text: event.text, user: event.user, surface: 'mention' })) {
    await say({ ...body(message), thread_ts, unfurl_links: false });
  }
});

// slack-manifest.yaml 의 slash_commands 와 맞춘다.
app.command(/^\/(fofostella|포포스텔라|운세|포춘쿠키)$/, async ({ command, ack, respond }) => {
  await ack();
  const text = command.command === '/포춘쿠키' ? '포춘쿠키' : command.text;
  for (const message of await replyTo({ text, user: command.user_id, surface: 'slash' })) {
    await respond({ ...body(message), response_type: 'ephemeral', unfurl_links: false });
  }
});

app.message(async ({ message, say }) => {
  // 봇이 보낸 DM과 수정·삭제 이벤트에는 답하지 않는다.
  if (message.channel_type !== 'im' || message.subtype !== undefined || message.bot_id) return;
  const thread_ts = message.thread_ts;
  for (const answer of await replyTo({ text: message.text ?? '', user: message.user, surface: 'dm' })) {
    await say({ ...body(answer), thread_ts, unfurl_links: false });
  }
});

app.action<bolt.BlockButtonAction>(PICK_ACTION, async ({ ack, action, body: payload, respond }) => {
  await ack();
  await openCookie(
    // action_id 는 cookie_pick_1..3, value 는 쿠키를 부른 사람.
    { user: payload.user.id, owner: action.value!, pick: Number(action.action_id.at(-1)), date: kstNow().date },
    {
      cookies,
      async show(message) {
        await respond({ ...message, replace_original: true });
      },
      async whisper(text) {
        const thread_ts = payload.message?.thread_ts;
        await respond({ text, thread_ts, response_type: 'ephemeral', replace_original: false });
      },
      wait: (ms) => sleep(ms),
      random: Math.random,
    },
  );
});

const deps: SchedulerDeps = {
  store,
  registrations,
  getReading,
  async postRanking(reading) {
    const res = await app.client.chat.postMessage({ channel, text: rankingMessage(reading), unfurl_links: false });
    return res.ts!;
  },
  async postDetail(reading, thread_ts) {
    await app.client.chat.postMessage({ channel, thread_ts, text: detailMessage(reading), unfurl_links: false });
  },
  async deliver(user, reading, sign) {
    await app.client.chat.postMessage({ channel: user, text: signMessage(reading, sign), unfurl_links: false });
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
