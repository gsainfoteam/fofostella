import type { Fortune, Ranking } from './types.ts';

export interface LlmConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
}

const PROMPT = `너는 일본 아침 방송의 별자리 운세를 한국어로 옮기는 번역가다.
입력은 JSON 객체이고 각 값은 일본어 문자열 배열이다.
같은 키, 같은 배열 길이, 같은 순서로 번역한 JSON 객체만 출력한다.
- 짧고 가벼운 운세 말투(~해요체)를 쓴다.
- 음식, 물건, 색 이름은 한국에서 흔히 쓰는 표현으로 옮긴다.
- 빈 문자열은 빈 문자열로 둔다.
- 설명이나 코드 블록 표시를 덧붙이지 않는다.`;

/** 일부 출처에만 있는 항목 */
const EXTRAS = ['luckyPoint', 'luckyPerson', 'luckyMenu'] as const;
const extras = (f: Fortune) => EXTRAS.filter((key) => f[key]);
const fields = (f: Fortune) => [f.text, f.luckyItem, f.luckyColor ?? '', ...extras(f).map((key) => f[key]!)];

type ImagePart = { type: 'image_url'; image_url: { url: string } };

export async function chat(system: string, user: string | ImagePart[], config: LlmConfig): Promise<string> {
  const res = await fetch(`${config.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${config.apiKey}` },
    body: JSON.stringify({
      model: config.model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) throw new Error(`LLM API → HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  return data.choices?.[0]?.message?.content ?? '';
}

export async function translate(ranking: Ranking, config: LlmConfig): Promise<Fortune[]> {
  const input = Object.fromEntries(ranking.fortunes.map((f) => [f.sign, fields(f)]));
  return applyTranslation(ranking.fortunes, await chat(PROMPT, JSON.stringify(input), config));
}

export function applyTranslation(fortunes: Fortune[], content: string): Fortune[] {
  // 코드 블록이나 앞뒤 설명을 붙이는 모델이 있어 바깥 중괄호만 취한다.
  const json = content.slice(content.indexOf('{'), content.lastIndexOf('}') + 1);
  const output = JSON.parse(json) as Record<string, unknown>;

  return fortunes.map((f) => {
    const values = output[f.sign];
    const source = fields(f);
    const valid =
      Array.isArray(values) &&
      values.length === source.length &&
      values.every((v, i) => typeof v === 'string' && (source[i] === '' || v.trim() !== ''));
    if (!valid) throw new Error(`번역 결과가 올바르지 않습니다: ${f.sign}`);
    const [text, luckyItem, luckyColor, ...rest] = values as string[];
    const translated = Object.fromEntries(extras(f).map((key, i) => [key, rest[i]]));
    return { ...f, text, luckyItem, ...(f.luckyColor && { luckyColor }), ...translated };
  });
}
