import { choiceMessage, openedMessage } from './cookie.ts';
import type { BlockMessage } from './cookie.ts';
import { rankingMessage, signMessage, signName } from './messages.ts';
import { SOURCE_IDS, SOURCES } from './sources/index.ts';
import type { Cookies, Registrations, Store } from './store.ts';
import { askMessage, REJECTED, spreadMessage, tarotQuestion } from './tarot.ts';
import { SIGNS } from './types.ts';
import type { DateString, Reading, SignId, SourceId } from './types.ts';

const HELP = [
  '`등록 물병자리` 로 등록하면 매일 아침 DM으로 운세를 보내 드려요. `해지` 로 끊고, `내 별자리` 로 확인해요.',
  '`물병자리` 는 그 별자리의 오늘 운세를, `순위` 는 오늘 순위를 알려 드려요.',
  '`포춘쿠키` 는 하루에 한 번 깔 수 있어요. `/포춘쿠키` 로도 불러요.',
  '`타로 이직해도 될까?` 는 과거·현재·미래 카드를 뽑아 풀이해요. `/타로` 로도 불러요.',
  '`@fofostella` 멘션, `/운세` (`/포포스텔라`, `/fofostella`), DM에서 쓸 수 있어요.',
].join('\n');

export type Command =
  | { kind: 'register' | 'sign'; sign: SignId }
  | { kind: 'tarot'; question: string }
  | { kind: 'unregister' | 'status' | 'ranking' | 'cookie' | 'empty' | 'help' };

const findSign = (query: string): SignId | undefined =>
  SIGNS.find((s) => query.includes(s.ko.replace('자리', '')) || query.includes(s.ja))?.id;

export function parseCommand(text: string): Command {
  const plain = text.replace(/<[^>]*>/g, '').trim();
  // 타로 뒤의 말은 질문이라 다른 명령어가 섞여 있어도 그대로 둔다.
  const tarot = plain.match(/^타로(?:\s+([\s\S]*))?$/);
  if (tarot) return { kind: 'tarot', question: tarotQuestion(tarot[1] ?? '') };

  const query = plain.replace(/\s+/g, '');
  if (query === '') return { kind: 'empty' };
  if (query.includes('포춘쿠키')) return { kind: 'cookie' };
  if (/^(등록)?해지/.test(query)) return { kind: 'unregister' };
  if (query.startsWith('내별자리')) return { kind: 'status' };

  const sign = findSign(query);
  // '물병자리 등록' 처럼 순서가 틀리면 조회로 넘기지 않고 사용법을 알려 준다.
  if (query.includes('등록')) {
    return query.startsWith('등록') && sign ? { kind: 'register', sign } : { kind: 'help' };
  }
  if (sign) return { kind: 'sign', sign };
  return { kind: /운세|순위|오늘/.test(query) ? 'ranking' : 'help' };
}

export interface CommandDeps {
  store: Store;
  registrations: Registrations;
  cookies: Cookies;
  getReading: (source: SourceId, date: DateString) => Promise<Reading | null>;
  /** 타로로 볼 만한 질문인지. 아니면 카드를 펼치지 않는다. */
  screenTarot: (question: string) => Promise<boolean>;
}

export interface Request {
  text: string;
  user: string;
  surface: 'mention' | 'slash' | 'dm';
  date: DateString;
}

export type Message = string | BlockMessage;

/** 세 입력 경로가 함께 쓰는 응답. 메시지를 보낼 순서대로 돌려준다. */
export async function reply({ text, user, surface, date }: Request, deps: CommandDeps): Promise<Message[]> {
  const { registrations } = deps;
  const command = parseCommand(text);
  const status = () => {
    const sign = registrations.get(user);
    return sign ? `등록한 별자리는 *${signName(sign)}*예요.` : '아직 등록한 별자리가 없어요.';
  };

  switch (command.kind) {
    case 'register':
      registrations.set(user, command.sign);
      return [
        `*${signName(command.sign)}*로 등록했어요. 매일 아침 DM으로 운세를 보내 드릴게요.`,
        ...postedToday(deps.store, date, command.sign),
      ];
    case 'unregister':
      return [registrations.delete(user) ? '등록을 해지했어요.' : '아직 등록한 별자리가 없어요.'];
    case 'status':
      return [status()];
    case 'cookie': {
      const drawn = deps.cookies.get(date, user);
      return [drawn ? openedMessage(user, drawn, true) : choiceMessage(user)];
    }
    case 'tarot':
      if (!command.question) return [askMessage(user)];
      if (!(await deps.screenTarot(command.question))) return [askMessage(user, REJECTED)];
      return [spreadMessage({ owner: user, question: command.question, drawn: [] })];
    case 'help':
      return [HELP];
    case 'empty':
      if (surface === 'slash') return [`${status()}\n${HELP}`];
      if (surface === 'dm') return [HELP];
      return lookUp(date, deps.getReading, rankingMessage);
    case 'ranking':
      return lookUp(date, deps.getReading, rankingMessage);
    case 'sign':
      return lookUp(date, deps.getReading, (reading) => signMessage(reading, command.sign));
  }
}

/** 이미 게시한 출처의 오늘 운세. 게시 전인 출처는 배달로 받게 된다. */
function postedToday(store: Store, date: DateString, sign: SignId): string[] {
  return SOURCE_IDS.flatMap((source) => {
    const { postedTs, reading } = store.get(date, source);
    return postedTs && reading ? [signMessage(reading, sign)] : [];
  });
}

async function lookUp(
  date: DateString,
  getReading: CommandDeps['getReading'],
  format: (reading: Reading) => string,
): Promise<string[]> {
  const results = await Promise.all(
    SOURCE_IDS.map(async (source) => {
      try {
        const reading = await getReading(source, date);
        return reading ? format(reading) : null;
      } catch (error) {
        console.error(`[${source}] 조회 실패`, error);
        return `${SOURCES[source].name} 운세를 가져오지 못했어요.`;
      }
    }),
  );
  const messages = results.flatMap((message) => (message ? [message] : []));
  return messages.length ? messages : ['오늘 운세는 아직 안 올라왔어요.'];
}
