import type { LlmConfig } from './translate.ts';

export function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`환경변수 ${name} 이(가) 필요합니다`);
  return value;
}

export const llmConfig = (): LlmConfig => ({
  baseUrl: required('LLM_BASE_URL'),
  apiKey: required('LLM_API_KEY'),
  model: required('LLM_MODEL'),
});

/** 이미지를 읽는 데 쓰는 설정. 모델만 따로 지정할 수 있다. */
export const visionConfig = (): LlmConfig => ({
  ...llmConfig(),
  model: process.env.LLM_VISION_MODEL || required('LLM_MODEL'),
});
