# 포포스텔라

오하아사와 고고별자리의 별자리 운세를 한국어로 번역해 슬랙에 올리는 봇. 용어는 [GLOSSARY.md](GLOSSARY.md) 참고.

## 동작

시각은 모두 KST 입니다.

- 05:00부터 5분마다 두 출처를 확인합니다. 그날 날짜의 12개 순위가 모두 있어야 준비된 것으로 봅니다.
- 09:00에 준비된 출처부터 따로 올립니다. 늦는 출처는 올라오는 즉시 올립니다. 순위는 채널에, 상세는 스레드에 답니다.
- 13:00까지 재시도합니다. 그날 데이터가 없으면 아무것도 올리지 않습니다.
- 번역이 13:00까지 실패하면 상세를 일본어 원문으로 올립니다.
- 13:00에도 오류(파싱, 번역, 슬랙 게시)가 남아 있으면 관리자에게 DM을 보냅니다. 단순 미갱신은 알리지 않습니다.
- 요일과 공휴일은 따지지 않습니다. 오하아사는 일요일 방송이 없어 일요일에는 올라오지 않을 수 있습니다.
- `@popostella` 멘션은 오늘 순위를, `@popostella 물병자리` 는 그 별자리의 운세를 스레드로 답합니다.

## 설정

1. <https://api.slack.com/apps> → Create New App → From a manifest 에 `slack-manifest.yaml` 을 붙여 넣습니다.
2. 워크스페이스에 설치하고 Bot User OAuth Token(`xoxb-`)을 받습니다.
3. Basic Information → App-Level Tokens 에서 `connections:write` 권한의 토큰(`xapp-`)을 만듭니다.
4. 게시할 채널에 봇을 초대합니다.
5. `.env.example` 을 `.env` 로 복사해 채웁니다.

## 실행

```sh
docker compose up -d --build
docker compose logs -f
```

개발할 때는 Node 24 이상에서:

```sh
npm install
npm run preview    # 슬랙 없이 오늘 메시지 확인
npm test
npm run typecheck
npm start
```

봇은 인스턴스 하나만 실행하세요. 둘 이상이면 중복 게시됩니다.

## 이미지 배포

`.github/workflows/ci.yml` 이 PR과 main 푸시에서 타입 검사, 테스트, 이미지 빌드를 확인합니다. `v*` 태그를 푸시하거나 수동으로 실행하면 `ghcr.io/<소유자>/<저장소>` 에 `prod<번호>` 와 `latest` 태그로 올립니다.

```sh
git tag v0.1.0 && git push origin v0.1.0
```

게시 기록은 `/app/data` 에 저장합니다. 이 경로를 볼륨으로 유지하지 않으면 게시 후 재시작했을 때 같은 날 다시 올라갑니다.
