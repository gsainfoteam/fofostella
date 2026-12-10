import { readFileSync } from 'node:fs';
import type { types } from '@slack/bolt';
import type { Cookies, Draw } from './store.ts';
import type { DateString } from './types.ts';

export interface BlockMessage {
  /** 알림처럼 블록을 못 보여주는 곳에 쓰인다. */
  text: string;
  blocks: types.KnownBlock[];
}

export const SLIPS = readFileSync(new URL('slips.txt', import.meta.url), 'utf8').split('\n').filter(Boolean);
export const PICKS = [1, 2, 3];
export const PICK_ACTION = /^cookie_pick_[123]$/;
/** GIF(약 1.8초)를 슬랙이 불러와 재생할 시간 */
export const OPEN_DELAY_MS = 3000;

const IMAGE_URL =
  process.env.COOKIE_IMAGE_URL ||
  'https://raw.githubusercontent.com/gsainfoteam/fofostella/main/assets/fortune-cookie';

const section = (text: string): types.KnownBlock => ({ type: 'section', text: { type: 'mrkdwn', text } });
const image = (file: string, alt_text: string): types.KnownBlock => ({
  type: 'image',
  image_url: `${IMAGE_URL}/${file}`,
  alt_text,
});
const heading = (user: string) => `🥠 <@${user}>님의 포춘쿠키`;

export function choiceMessage(user: string): BlockMessage {
  const text = `${heading(user)} · 하나를 골라 주세요`;
  return {
    text,
    blocks: [
      section(text),
      image('cookies.png', '나란히 놓인 포춘쿠키 3개'),
      {
        type: 'actions',
        elements: PICKS.map((pick) => ({
          type: 'button',
          action_id: `cookie_pick_${pick}`,
          value: user,
          text: { type: 'plain_text', text: `${pick}번 쿠키` },
        })),
      },
    ],
  };
}

function crackingMessage(user: string, pick: number): BlockMessage {
  const text = `${heading(user)} · 바삭…`;
  return { text, blocks: [section(text), image(`crack-${pick}.gif`, `${pick}번 쿠키가 깨지는 중`)] };
}

export function openedMessage(user: string, { pick, slip }: Draw, again = false): BlockMessage {
  const text = `📜 *${slip}*`;
  const blocks = [section(heading(user)), image(`open-${pick}.png`, `깨진 ${pick}번 쿠키`), section(text)];
  if (again) {
    blocks.push({ type: 'context', elements: [{ type: 'mrkdwn', text: '오늘 쿠키는 이미 깠어요. 내일 또 만나요.' }] });
  }
  return { text: `${heading(user)} · ${slip}`, blocks };
}

export interface Pick {
  user: string;
  /** 쿠키를 부른 사람 */
  owner: string;
  pick: number;
  date: DateString;
}

export interface PickDeps {
  cookies: Cookies;
  /** 버튼이 달린 메시지를 바꾼다. */
  show(message: BlockMessage): Promise<void>;
  /** 누른 사람에게만 알린다. */
  whisper(text: string): Promise<void>;
  wait(ms: number): Promise<unknown>;
  random(): number;
}

/** 까는 중인 사람. 연달아 누르면 GIF가 끝나기 전에 쪽지가 보이므로 막는다. */
const opening = new Set<string>();

export async function openCookie({ user, owner, pick, date }: Pick, deps: PickDeps): Promise<void> {
  if (user !== owner) return deps.whisper(`이 쿠키는 <@${owner}>님 거예요. \`/포춘쿠키\` 로 내 쿠키를 받아 보세요.`);
  if (opening.has(user)) return;

  const drawn = deps.cookies.get(date, user);
  if (drawn) return deps.show(openedMessage(user, drawn, true));

  const draw = { pick, slip: SLIPS[Math.floor(deps.random() * SLIPS.length)] };
  // 화면 갱신이 실패해도 다시 부르면 같은 쪽지를 보도록 먼저 저장한다.
  deps.cookies.set(date, user, draw);
  opening.add(user);
  try {
    await deps.show(crackingMessage(user, pick));
    await deps.wait(OPEN_DELAY_MS);
    await deps.show(openedMessage(user, draw));
  } finally {
    opening.delete(user);
  }
}
