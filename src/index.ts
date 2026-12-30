import bolt from '@slack/bolt';
import { setTimeout as sleep } from 'node:timers/promises';
import { llmConfig, required, visionConfig } from './config.ts';
import { reply } from './commands.ts';
import type { Message, Request } from './commands.ts';
import { openCookie, PICK_ACTION } from './cookie.ts';
import { detailMessage, rankingMessage, signMessage } from './messages.ts';
import { createReadings } from './readings.ts';
import { tick, TICK_MS } from './scheduler.ts';
import type { SchedulerDeps } from './scheduler.ts';
import { fetchRanking } from './sources/index.ts';
import {
  parseState,
  pickCard,
  questionModal,
  readTarot,
  REJECTED,
  screenQuestion,
  askMessage,
  spreadMessage,
  TAROT_ASK,
  TAROT_PICK,
  TAROT_START,
  TAROT_VIEW,
  tarotQuestion,
  tarotIdle,
  escapeText,
} from './tarot.ts';
import { Cookies, Registrations, Store } from './store.ts';
import { kstNow } from './time.ts';
import { translate } from './translate.ts';

const llm = llmConfig();
const vision = visionConfig();
const channel = required('SLACK_CHANNEL_ID');
const admin = process.env.ADMIN_SLACK_USER_ID;
const dataDir = process.env.DATA_DIR || 'data';
const store = new Store(dataDir);
const registrations = new Registrations(dataDir);
const cookies = new Cookies(dataDir);
const getReading = createReadings({
  store,
  fetchRanking: (source, date) => fetchRanking(source, date, vision),
  translate: (r) => translate(r, llm),
});

const app = new bolt.App({
  token: required('SLACK_BOT_TOKEN'),
  appToken: required('SLACK_APP_TOKEN'),
  socketMode: true,
});

const replyTo = (request: Omit<Request, 'date'>) =>
  reply({ ...request, date: kstNow().date }, {
    store,
    registrations,
    cookies,
    getReading,
    screenTarot: (question) => screenQuestion(question, llm),
  });

const body = (message: Message) => (typeof message === 'string' ? { text: message } : message);

app.event('app_mention', async ({ event, say }) => {
  if (!event.user) return;
  const thread_ts = event.thread_ts ?? event.ts;
  for (const message of await replyTo({ text: event.text, user: event.user, surface: 'mention' })) {
    await say({ ...body(message), thread_ts, unfurl_links: false });
  }
});

// slack-manifest.yaml 의 slash_commands 와 맞춘다.
app.command(/^\/(fofostella|포포스텔라|운세|포춘쿠키|타로)$/, async ({ command, ack, respond }) => {
  await ack();
  const text =
    command.command === '/포춘쿠키' ? '포춘쿠키' : command.command === '/타로' ? `타로 ${command.text}` : command.text;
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

const notYours = (owner: string) => `이 타로는 <@${owner}>님 거예요. \`/타로\` 로 내 카드를 뽑아 보세요.`;

app.action<bolt.BlockButtonAction>(TAROT_PICK, async ({ ack, action, body: payload, respond }) => {
  await ack();
  const state = parseState(action.value!);
  if (payload.user.id !== state.owner) {
    const thread_ts = payload.message?.thread_ts;
    await respond({ text: notYours(state.owner), thread_ts, response_type: 'ephemeral', replace_original: false });
    return;
  }
  // action_id 는 tarot_pick_1..7 또는 풀이만 다시 받는 tarot_retry.
  const spot = Number(action.action_id.split('_')[2]) || undefined;
  await pickCard(
    { state, spot, key: payload.container.message_ts },
    {
      async show(message) {
        await respond({ ...message, replace_original: true });
      },
      read: (done) => readTarot(done, llm),
      wait: (ms) => sleep(ms),
      random: Math.random,
    },
  );
});

// 질문 없이 /타로 를 부르면 나오는 두 버튼. value 는 타로를 부른 사람.
app.action<bolt.BlockButtonAction>(
  new RegExp(`^(${TAROT_ASK}|${TAROT_START})$`),
  async ({ ack, action, body: payload, respond, client }) => {
    await ack();
    const owner = action.value!;
    if (payload.user.id !== owner) {
      const thread_ts = payload.message?.thread_ts;
      await respond({ text: notYours(owner), thread_ts, response_type: 'ephemeral', replace_original: false });
    } else if (action.action_id === TAROT_ASK) {
      await client.views.open({ trigger_id: payload.trigger_id, view: questionModal(payload.response_url) });
    } else {
      await respond({ ...spreadMessage({ owner, question: '', drawn: [] }), replace_original: true });
    }
  },
);

app.view(TAROT_VIEW, async ({ ack, view, body: payload }) => {
  await ack();
  const question = escapeText(tarotQuestion(view.state.values.question.question.value ?? ''));
  // 모달에는 respond 가 없어 버튼을 눌렀을 때의 response_url 로 직접 바꾼다.
  const owner = payload.user.id;
  const message = (await screenQuestion(question, llm))
    ? spreadMessage({ owner, question, drawn: [] })
    : askMessage(owner, REJECTED);
  const res = await fetch(view.private_metadata, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...message, replace_original: true }),
  });
  if (!res.ok) throw new Error(`타로 화면 갱신 실패: HTTP ${res.status}`);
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

let stopping = false;
let timer: NodeJS.Timeout | undefined;
let ticking = Promise.resolve();

// 이전 실행이 끝난 뒤에 다음 실행을 예약해 겹치지 않게 한다.
function run() {
  ticking = tick(deps, kstNow())
    .catch((error) => console.error('스케줄 실행 실패', error))
    .then(() => {
      if (!stopping) timer = setTimeout(run, TICK_MS);
    });
}

// 새 이벤트를 끊고, 하던 타로와 게시를 마친 뒤 종료한다. 타로 화면은 response_url 로 바꾸므로 연결이 끊겨도 된다.
async function shutdown(signal: NodeJS.Signals) {
  if (stopping) return;
  stopping = true;
  clearTimeout(timer);
  console.log(`${signal} 수신, 하던 일을 마치고 종료합니다`);
  try {
    await app.stop();
  } catch (error) {
    console.error('슬랙 연결 종료 실패', error);
  }
  await Promise.all([tarotIdle(), ticking]);
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

await app.start();
console.log('포포스텔라 시작');
run();
