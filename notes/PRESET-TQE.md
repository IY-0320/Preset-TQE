# TQE (Preset-TQE) 작업 기록 (다른 세션에서 이어서 하기)

> 새 세션에서는 이 파일을 먼저 읽고 시작하면 됩니다.
> 사용자는 개발자가 아니고 한국어로 대화합니다. 설명은 쉬운 말로, 전문 용어 없이.

## 0. 지금 상태 (2026-12-24 기준, 먼저 읽기)

- SillyTavern **Tavern Helper(酒馆助手) 스크립트** "프리셋 토글 비교"입니다. 사용자는 **TQE**라고 부릅니다.
  - 사용자의 다른 프로젝트 **TCP**(`IY-0320/ThemeCssPlus`, 실리 확장)와는 별개 저장소입니다. 노트와 변경은 저장소마다 따로 둡니다.
- 마지막 커밋은 `git log -1`로 확인합니다.
- **사용자 규칙 (꼭 지킬 것)**
  - 작업 브랜치에 올린 뒤 **`main`에도 올립니다**(사용자 요청).
  - 사용자는 만든 JSON을 Tavern Helper → 스크립트 라이브러리 → **가져오기**로 다시 불러와서 씁니다. 그래서 **만든 JSON 파일을 사용자에게 보내 줍니다**.
  - 사용자는 주로 **휴대폰**(좁은 화면, 큰 테마 버튼, 터치)을 씁니다.
  - 스크립트 안의 안내 문구·알림은 **해요체**. README처럼 사용자가 다른 곳에 붙여 넣는 문서는 **합니다체**, **표 금지**(휴대폰에서 잘림).
  - 결과 화면 캡처(Playwright, 가로 420px)와 짧은 "무엇이 왜 바뀌었는지" 요약을 좋아합니다.
  - 새로 만들 때는 먼저 방법을 몇 가지 제안하고 사용자가 고릅니다.
- **최근에 한 일 (2026-12)**
  - 12-12 **찾기 · 바꾸기** 추가: 편집칸·비교 칸에서 찾은 곳 색칠, ◀ ▶ 이동, 대소문자 구분(Aa), 하나씩/모두 바꾸기, ↶로 되돌리기. 목록 검색도 띄어쓰기·줄바꿈 차이 무시.
  - 12-15 **치환할 때 줄바꿈 깨짐 수정**: 여러 줄에 걸쳐 찾은 곳을 한 줄로 적은 내용으로 바꾸면 원래 줄바꿈·들여쓰기를 살림(`adaptRep`). 바꿀 내용 칸을 여러 줄 입력칸으로(Enter 줄바꿈, Ctrl+Enter 바꾸기). 사용자가 예시로 확인 → OK.
  - 12-15 찾기에서 **기호 앞뒤 띄어쓰기 무시**: `color:red`로 `color: red` 찾기.
  - 12-24 **전체 점검 후 30개 수정**(오류 27, 최적화 3). 내용은 `CHANGELOG.md`, 재현 장면은 `tests/regressions.js`.
- 사용자가 스크립트를 **복사해서 붙여넣겠다고 하면** JSON 대신 `src/script.js`를 `.js` 파일로 보냅니다.
- **확인 못 한 것**: 실제 실리와 실제 휴대폰에서의 동작. 테스트는 실리를 흉내 낸 화면에서만 했습니다. 휴대폰에서 IndexedDB 연결이 끊기는 상황은 브라우저 도구로 강제로 끊어서만 확인했습니다.

## 1. 파일

- `src/script.js`: 유일한 원본. 여기만 고칩니다.
- `프리셋_토글_비교.json`: Tavern Helper 가져오기용 파일. **만들어지는 파일**이라 `src/script.js`를 고칠 때마다 `python3 tools/build.py`를 돌리고 둘 다 커밋합니다. JSON의 스크립트 `id`는 고정이라 다시 가져오면 기존 것이 교체됩니다.
- `tests/run.js`: Tavern Helper를 흉내 낸 Playwright 테스트(`node tests/run.js`, `N passed, 0 failed`가 나와야 함). 장면은 4개씩 동시에 돌고, `node tests/run.js "two tabs"`처럼 장면 이름 일부만 적으면 그것만 돕니다. `tests/regressions.js`는 고친 문제별 재현 장면입니다(`run.js`가 부름). 클라우드 세션에는 playwright와 Chromium이 깔려 있고, 다른 곳에서는 `npm i playwright`.
- `README.md`: 사용자용 기능 안내(한국어). `CHANGELOG.md`: 바뀐 내용 기록(한국어).

## 2. 고칠 때 순서

1. `src/script.js`를 고칩니다.
2. `node --check src/script.js && node tests/run.js`. 새 동작은 `tests/run.js`에 장면을 추가하거나 고칩니다.
3. `python3 tools/build.py`
4. st-maker 스킬이 있으면 `scripts/validate.py src/script.js`도 돌립니다. 경고 1개(`Uint16Array, fn, rej, run`)는 원래 나는 것입니다.
5. 동작이 바뀌면 `README.md`(기능)와 `CHANGELOG.md`를 고칩니다.
6. 커밋하고 작업 브랜치와 `main`에 올리고, 만든 JSON을 사용자에게 보냅니다.

## 3. 구조 (`src/script.js` 위에서부터)

- **스타일**: 모든 선택자는 `pdiff-`(`ID`)로 시작합니다. 테마 색은 실리 CSS 변수에서 가져오고, `applyTheme()`가 버튼·프롬프트 관리자 색을 복사합니다.
- **보관**:
  - `opt`(unit / ignoreWs / filter / fold)는 localStorage `pdiff:opt`.
  - 큰 것은 모두 **IndexedDB** db `pdiff`, store `kv`.
    - `pdiff:ws:<프리셋>::<프롬프트id>`: 작업 내용(초안, 비교 칸, 되돌리기 기록, 건너뛴 곳, 파일 이름).
    - `pdiff:ver:<프리셋>::<프롬프트id>`: 저장 이력(최대 20개).
    - 자유 비교: `pdiff:ws:__scratch`.
    - `__m:<위 key>`: 목록 항목 `{n: 크기, t: 시간, d: 초안 있음}`. 토글마다 따로 두어 탭끼리 서로 덮어쓰지 않습니다. 예전의 통째 목록 `__meta`는 시작할 때 지우고 다시 만듭니다.
  - `metaSync()`가 목록과 실제 key를 맞춥니다(시작, 패널 열 때, 정리 화면). 내용은 `await bigLoad(key)`로 매번 새로 읽고(실패하면 `undefined`), `bigGet`(동기)이 읽어 둔 것을 줍니다. `bigSet`/`bigDel` → `writeKey()`가 내용과 목록 항목을 한 트랜잭션으로 씁니다. 아직 못 쓴 key는 `unsaved`에 있고, 그동안은 메모리 내용이 최신입니다.
  - `idbRun`은 연결이 끊겼으면 새로 연결해서 한 번 더 시도합니다. 그래서 넘기는 함수는 두 번 실행되어도 되는 것이어야 합니다.
  - IndexedDB가 안 되면 localStorage로 대신합니다. localStorage에 남은 것은 더 최신으로 보고 옮긴 뒤 지웁니다(저장 이력은 합침).
- **프리셋 읽기/쓰기**:
  - `readPreset(name)`: 지금 쓰는 프리셋이면 `'in_use'`를 읽습니다.
  - `writePrompt(name, …)`: 프리셋 파일에 쓰고, 지금 쓰는 프리셋이면 `'in_use'`에도 씁니다. 이름은 시작할 때 값을 넘깁니다(기다리는 동안 `presetName`이 바뀔 수 있음). 파일에 없는 토글이면 `'in_use'`에만 쓰고 `false`를 돌려줍니다.
  - 프리셋 내용과 입력칸을 비교할 때는 항상 `norm()`(줄바꿈 통일)을 거칩니다.
  - `getPresetNames()`는 맨 앞에 `'in_use'`를 돌려주므로 목록에서 뺍니다.
  - `commitSave(job)`: 확인 창을 열 때의 값(`job`)만 씁니다. 쓰기 직전에 다시 읽고, 다른 곳에서 바뀌었으면 충돌 창을 띄웁니다.
  - 자리 표시 프롬프트(`isPresetPlaceholderPrompt`)는 `자리 표시`, `prompts_unused`는 `미사용`으로 보여 줍니다.
- **비교 엔진**:
  - `diffRaw(a, b, limit)`: 앞뒤 같은 부분을 잘라낸 뒤 토큰 배열로 LCS. `n*m > limit`이면 한 번만 나오는 토큰(`uniqueAnchors`)으로 나눠서 다시 계산하고, 기준점이 없으면 통째로 삭제/추가.
  - `tokenize(text, unit, ignoreWs)`: `\n`은 항상 건너뛰는 구분자. 문장 단위는 `SENT_RE`로 나눔. 줄 단위는 줄 통째로, 단 `LONG_LINE`(500자)보다 긴 줄은 `CODE_RE`로 `; { }`에서 나눔. 토큰을 이으면 원문과 정확히 같아야 합니다(적용할 때 위치를 씀).
  - `computeHunks(a, b)`: 맞는 토큰 사이가 "바뀐 곳" → `{s, e, bs, be, old, nw, dels, adds}`. 적용 = `a.slice(0, s) + nw + a.slice(e)`.
  - `wordDiff(o, n)`: 바뀐 곳 안의 단어 단위 색칠. 기호만 같은 부분은 바뀐 것으로 합침. 옮겨진 구절은 파랑(`mov`). `affixSplit`은 앞뒤만 다르면 그 글자만 칠함. 누르면 반대쪽 위치를 찾도록 `data-g`와 숨은 위치 표시를 넣습니다.
  - `renderSegments` / `eqHtml`: 바뀐 곳 상자와 버튼(적용 / 수정 / 건너뛰기). 같은 부분은 줄 수 또는 글자 수(`CAP` 160자)로 접음.
- **내용 화면 상태**: `current`(프롬프트 또는 `SCRATCH`), `hist/hpos`(되돌리기), `last`(마지막 비교 결과), `navIdx`, `skipped`(`hunkKey` 모음). `updateDiff()`는 250ms 기다렸다 다시 그림. `saveWorkspace()`는 `wsSchedule()`로 모아서 저장.
- **파일**: 숨은 `<input type=file>`. CRLF/BOM 처리, 글자 파일이 아니면 거부(NUL이나 U+FFFD가 많으면), 5MB까지. 코드 확장자면 줄 단위로 바꿈. `downloadOrig()`는 Blob으로 내려받기.
- **정리**(`openCleanup`): `getPresetNames()`와 프롬프트 id로 주인 없는 데이터 찾기, 30일 지난 저장 이력, 전부 지우기.
- **찾기 · 바꾸기** (`fState`, `findOpen` / `findClose` / `findRun` / `findMove` / `findReplace` / `findReplaceAll`):
  - 찾기 막대 `#pdiff-find`는 내용 화면 버튼 줄 아래. 🔍 버튼, Ctrl+F, Ctrl+H(바꾸기). 마지막에 누른 칸을 찾습니다: `orig`(편집칸) 또는 `input`(비교 칸, 비교가 열려 있을 때만).
  - `findRe(q, caseSens, global)`: 글자 그대로 찾되 띄어쓰기·줄바꿈 차이는 무시, `: ; { } , ( ) [ ] > + ~ = !` 앞뒤 띄어쓰기는 있어도 없어도 됨. `.`과 `#`은 일부러 뺐습니다(CSS에서 `#a .b`와 `#a.b`는 뜻이 다름). 목록 검색도 이 함수를 씁니다.
  - 색칠: 각 textarea 앞에 같은 모양의 층 `.pdiff-hl`(크기·글꼴은 `hlSync`가 복사, textarea는 `.pdiff-hlon`으로 투명하게)을 깔고 찾은 곳을 `<mark>`로 칠합니다. 지금 위치 근처 `MARK_WINDOW`개까지만 칠합니다.
  - 바꿀 내용 칸 `#pdiff-fr`는 늘어나는 textarea(Enter 줄바꿈, Ctrl+Enter 바꾸기). `adaptRep`이 여러 줄로 찾은 곳을 한 줄 내용으로 바꿀 때, 단어·기호를 `diffRaw`로 맞춰 보고 원래 줄바꿈·들여쓰기를 같은 자리에 넣습니다. 바꿀 내용에 줄바꿈을 직접 넣었으면 그대로 씁니다.
  - 바꾸기는 `findApply`를 거칩니다(편집칸이면 되돌리기 기록, `wsSchedule`, `updateDiff`). 막대가 열려 있으면 `updateDiff`가 찾기를 다시 돌립니다.
  - 막대 버튼은 mousedown에서 `preventDefault` → 찾기 칸 포커스가 남아서 휴대폰 키보드가 안 내려갑니다.
- **시작/끝**: 다시 실행하면 `P.__pdiffCleanup`이 이전 것을 지웁니다. `pagehide` 때 작업 내용 저장, keydown 리스너 제거.

## 4. 쓰는 Tavern Helper API

`getPresetNames`, `getLoadedPresetName`, `getPreset`(동기), `updatePresetWith`(없으면 `replacePreset`), `isPresetPlaceholderPrompt`, `toastr`.
새 API를 쓰기 전에는 st-maker 스킬의 `references/tavern-helper.d.ts`에서 확인합니다. 추측해서 쓰지 않습니다.
