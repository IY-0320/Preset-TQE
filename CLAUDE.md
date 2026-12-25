# TQE (Preset-TQE)

이 저장소에서 작업을 이어갈 때는 먼저 `notes/PRESET-TQE.md`를 읽으세요.
지금 상태, 사용자 규칙, 파일 구성, 고칠 때 순서, 코드 구조, 쓰는 Tavern Helper API가 정리되어 있습니다.

- 사용자와는 한국어로, 쉬운 말로 대화합니다. 사용자는 주로 휴대폰을 씁니다.
- SillyTavern 확장입니다. 고치는 곳은 `src/`뿐입니다. `index.js`와 `프리셋_토글_비교.json`은 만들어지는 파일이라 직접 고치지 않습니다.
- 고친 뒤 `node tests/run.js` → `node tests/run.js --script` → `node tools/build.js` 순서로 하고, 만든 파일도 같이 커밋합니다.
- 사용자가 업데이트를 받으려면 `main`에 올라가 있어야 합니다. 작업 브랜치에 올린 뒤 `main`에도 올립니다.
- **`manifest.json`의 `version`은 사용자가 시킬 때만 올립니다.** 그 전까지 바뀐 내용은 `CHANGELOG.md`의 '다음 버전'과 `src/12-news.js`(화면에 보이는 업데이트 내역)의 맨 위 칸에 모아 둡니다. (실리는 버전 번호가 아니라 커밋으로 업데이트를 알아봅니다.)
- 화면의 문구는 해요체, README는 합니다체에 표 없이 씁니다.
