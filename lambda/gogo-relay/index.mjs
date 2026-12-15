// 테레비 아사히가 일본 밖의 접속을 거절해서, 도쿄 리전에서 대신 가져온다.
// 주소를 고정해 두어 다른 곳으로는 접속하지 않는다.
const PAGE_URL = 'https://www.tv-asahi.co.jp/goodmorning/uranai/';

export async function handler() {
  const res = await fetch(PAGE_URL, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) console.error(`${PAGE_URL} → HTTP ${res.status}`);
  return {
    statusCode: res.status,
    headers: { 'content-type': res.headers.get('content-type') ?? 'text/html' },
    body: await res.text(),
  };
}
