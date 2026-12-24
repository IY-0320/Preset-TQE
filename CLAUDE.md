# TQE (Preset-TQE)

이 저장소에서 작업을 이어갈 때는 먼저 `notes/PRESET-TQE.md`를 읽으세요.
지금 상태, 사용자 규칙, 파일 구성, 고칠 때 순서, 코드 구조, 쓰는 Tavern Helper API가 정리되어 있습니다.

- 사용자와는 한국어로, 쉬운 말로 대화합니다. 사용자는 주로 휴대폰을 씁니다.
- 고치는 곳은 `src/script.js`뿐입니다. 고친 뒤 `node tests/run.js` → `python3 tools/build.py` 순서로 하고, 만든 JSON도 같이 커밋합니다.
- 작업 브랜치에 올린 뒤 `main`에도 올리고, 만든 JSON 파일을 사용자에게 보내 줍니다.
- 스크립트 안의 문구는 해요체, README는 합니다체에 표 없이 씁니다.
