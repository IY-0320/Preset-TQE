# TQE (Preset-TQE) 작업 기록 (다른 세션에서 이어서 하기)

> 새 세션에서는 이 파일을 먼저 읽고 시작하면 됩니다.
> 사용자는 개발자가 아니고 한국어로 대화합니다. 설명은 쉬운 말로, 전문 용어 없이.

## 0. 지금 상태 (2026-12-24 기준, 먼저 읽기)

- SillyTavern **확장** "TQE · 프리셋 토글 비교"입니다. 사용자는 **TQE**라고 부릅니다. 2026-12-24에 Tavern Helper(酒馆助手) 스크립트에서 확장으로 옮겼습니다(사용자 요청). 프리셋 읽기/쓰기는 지금도 Tavern Helper 기능을 씁니다.
  - 사용자의 다른 프로젝트 **TCP**(`IY-0320/ThemeCssPlus`, 실리 확장)와는 별개 저장소입니다. 노트와 변경은 저장소마다 따로 둡니다.
- 마지막 커밋은 `git log -1`로 확인합니다.
- **사용자 규칙 (꼭 지킬 것)**
  - 작업 브랜치에 올린 뒤 **`main`에도 올립니다**(사용자 요청).
  - 확장은 실리가 `main`에서 받아 갑니다. `main`에 올려야 업데이트됩니다(실리는 버전 번호가 아니라 커밋을 비교합니다).
  - **`manifest.json`의 `version`은 사용자가 시킬 때만 올립니다**(2026-12-25 사용자 요청). 그 전까지 바뀐 내용은 `CHANGELOG.md`의 '다음 버전'과 `src/12-news.js`의 맨 위 칸(`version: ''`)에 모아 둡니다. 버전을 올릴 때는 `manifest.json`, `CHANGELOG.md`, `src/12-news.js`를 같이 고칩니다(맨 위 칸의 `version`에 새 번호).
  - 사용자는 주로 **휴대폰**(좁은 화면, 큰 테마 버튼, 터치)을 씁니다.
  - 스크립트 안의 안내 문구·알림은 **해요체**. README처럼 사용자가 다른 곳에 붙여 넣는 문서는 **합니다체**, **표 금지**(휴대폰에서 잘림).
  - 결과 화면 캡처(Playwright, 가로 420px)와 짧은 "무엇이 왜 바뀌었는지" 요약을 좋아합니다.
  - 새로 만들 때는 먼저 방법을 몇 가지 제안하고 사용자가 고릅니다.
- **최근에 한 일 (2026-12)**
  - 12-12 **찾기 · 바꾸기** 추가: 편집칸·비교 칸에서 찾은 곳 색칠, ◀ ▶ 이동, 대소문자 구분(Aa), 하나씩/모두 바꾸기, ↶로 되돌리기. 목록 검색도 띄어쓰기·줄바꿈 차이 무시.
  - 12-15 **치환할 때 줄바꿈 깨짐 수정**: 여러 줄에 걸쳐 찾은 곳을 한 줄로 적은 내용으로 바꾸면 원래 줄바꿈·들여쓰기를 살림(`adaptRep`). 바꿀 내용 칸을 여러 줄 입력칸으로(Enter 줄바꿈, Ctrl+Enter 바꾸기). 사용자가 예시로 확인 → OK.
  - 12-15 찾기에서 **기호 앞뒤 띄어쓰기 무시**: `color:red`로 `color: red` 찾기.
  - 12-24 **전체 점검 후 30개 수정**(오류 27, 최적화 3). 내용은 `CHANGELOG.md`, 재현 장면은 `tests/regressions.js`.
  - 12-25 **새 토글 · 새 프리셋**(`08-make`)과 **바꾼 부분만 저장**(`editRaw`). 이어서 **토글 설정·지우기·순서**(`08-order`). 실리처럼 기본 토글은 지우거나 뺄 수 없음(`isBuiltin`).
- 스크립트를 **붙여넣기용**으로 달라고 하면 `node -p "require('./tools/build.js').bundle({ext:false,id:'pdiff'})"`를 `.js` 파일로 저장해서 보냅니다.
- **확인한 것**: 실제 SillyTavern 1.20.1 + Tavern Helper 4.13.2를 클라우드에서 띄워 확장 켜짐, 토글 저장, 켜기/끄기, 새로고침 뒤 유지까지 확인했습니다.
- **확인 못 한 것**: 실제 휴대폰에서의 동작.

## 1. 파일

- `src/NN-이름.js`, `src/style.css`: 원본. 번호 순서대로 **한 함수 안에** 합쳐지므로 import 없이 서로의 변수와 함수를 씁니다. 순서가 중요합니다(위에서 만든 것을 아래에서 씀).
  - 01 시작·Tavern Helper 찾기, 02 보관, 03 패널 모양, 04 비교 계산, 05 테마·프리셋 읽기/쓰기, 06 작업환경·되돌리기·이력, 07 팝업·정리, 08 저장·화면 전환·파일(`08-detail`)과 새 토글·새 프리셋 만들기(`08-make`), 토글 설정·지우기·순서(`08-order`), 09 비교 표시, 10 이벤트, 11 찾기, 12 AI 선생님(`12-ask`)과 함께 볼 것 고르기(`12-refs`), 확장 칸의 TQE 줄과 업데이트 내역(`12-news`), 13 끝
- `tools/build.js`: 합쳐서 두 가지를 만듭니다. **둘 다 만들어지는 파일**이라 직접 고치지 않습니다.
  - `index.js`: 확장. 화면 요소 이름이 `tqe-`로 시작합니다. `IS_EXT = true`, `P = window`.
  - `프리셋_토글_비교.json`: 예전 스크립트. `pdiff-`로 시작합니다. `P = window.parent`. 스크립트 `id`는 고정.
  - 보관 이름(`pdiff:…`)은 둘이 같습니다. 바꾸면 사용자의 초안과 이력이 끊깁니다.
- `manifest.json`: 확장 정보. `version`은 화면(🧹 정리 창)에도 나옵니다.
- `tests/run.js`: Playwright 테스트. `node tests/run.js`는 확장, `--script`는 스크립트로 돌립니다. 둘 다 `0 failed`여야 합니다. `node tests/run.js "two tabs"`처럼 장면 이름 일부만 적으면 그것만 돕니다. `tests/regressions.js`는 고친 문제별 재현 장면입니다(`run.js`가 부름). `tests/ask.js`는 AI 선생님, `tests/make.js`는 새 토글·새 프리셋·토글 설정·순서, `tests/news.js`는 업데이트 내역 장면입니다.
- `README.md`: 사용자용 기능 안내. `CHANGELOG.md`: 바뀐 내용 기록.

## 2. 고칠 때 순서

1. `src/`를 고칩니다.
2. `node tests/run.js`와 `node tests/run.js --script`. 새 동작은 장면을 추가합니다.
3. 사용자에게 보이는 변경이면 `src/12-news.js` 맨 위 칸에 쉬운 말로 한 줄 적습니다. `version`은 사용자가 시킬 때만 올립니다.
4. `node tools/build.js` (`--check`로 최신인지 확인)
5. 동작이 바뀌면 `README.md`와 `CHANGELOG.md`를 고칩니다.
6. 커밋하고 작업 브랜치와 `main`에 올립니다.

진짜 실리로 확인하기(클라우드): 빈 폴더에서 `npm i sillytavern`(또는 GitHub), 설정의 `browserLaunch`를 끄고 `node server.js`. 확장은 `data/default-user/extensions/`에 넣습니다. Tavern Helper는 `cdn.jsdelivr.net/gh/N0VI028/JS-Slash-Runner/`에서 `manifest.json`, `dist/`, `i18n/en.json`, `lib/jsoneditor.js`를 받습니다. **첫 실행 환영 창은 확인을 눌러 넘겨야** 실리가 설정을 저장합니다(억지로 닫으면 새로고침 때 되돌아감).

## 3. 구조

- **확장 칸의 TQE 줄**(`12-news.js`, 확장에서만): 이름 옆 버전을 누르면 업데이트 내역 창이 나옵니다. 테마 CSS가 버튼을 줄 전체로 늘리면 어디를 눌러도 내역만 뜰 수 있어서, 누른 자리(`onVersion`)로 확인하고 제목 줄에는 `<i>` 아이콘을 넣지 않습니다.
- **스타일**: 모든 선택자는 `ID`로 시작합니다(`style.css`에는 `pdiff-`로 적고, 확장을 만들 때 `tqe-`로 바뀜). 테마 색은 실리 CSS 변수에서 가져오고, `applyTheme()`가 버튼·프롬프트 관리자 색을 복사합니다.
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
- **AI 선생님** (`12-ask.js`, 기본 이름 '프롬쌤', `opt.askName`으로 바꿈. 이름은 사용자가 아직 고민 중):
  - 실리의 `ConnectionManagerRequestService.sendRequest(프로필 id, messages, 최대 토큰, {stream, signal})`를 씁니다. 채팅 연결은 바뀌지 않습니다. 결과는 함수이고, 부르면 `{text(누적), state.reasoning}`을 차례로 줍니다.
  - **함께 보는 것**(`12-refs.js`): 고른 토글 id와 월드인포 항목(`{b: 이름, u: uid}`)만 `pdiff:ref:<프리셋>::<프롬프트id>`에 보관하고, 내용은 `refLoad()`가 물을 때마다 새로 읽습니다. 수정 중인 토글은 초안을 보냅니다. 못 찾은 것은 빼고 알려 줍니다(고르는 창에서 확인을 누르면 정리됨). 읽지 못한 월드인포의 고른 항목은 지우지 않습니다. 서버가 답하지 않아도 Tavern Helper `getWorldbook`은 빈 목록을 주므로, 비어 있으면 실리 `loadWorldInfo`가 `null`인지로 실패를 구별합니다.
  - **쌤에게 연결한 월드인포**(`12-refs.js` 아래쪽, `opt.askBooks`: 이름 목록, 모든 토글 공통): 사용자가 원래 원한 '월드인포 연결'입니다(2026-12-25). 위의 '함께 볼 월드인포'(검토 자료)와 다르고, 둘 다 유지합니다. `bookFire()`가 실리 `checkWorldInfo`의 규칙대로 항목을 고르고, `askMessages()`가 안내문 앞/뒤와 대화 사이(`bookDepth`)에 넣습니다. 기본 스캔 깊이·재귀·단어 전체·대소문자는 실리 설정 화면의 칸(`#world_info_…`)에서 읽습니다. 그룹, sticky/cooldown/delay, 캐릭터 필터, triggers, min activations, 토큰 한도는 다루지 않습니다. 실제 `checkWorldInfo` 코드와 무작위 월드인포 18,000개로 비교해 고른 항목과 순서가 모두 같았습니다. 키워드는 글 조각마다 한 번만 찾아 기억합니다(`bookIndex`). 매번 다시 찾으면 큰 월드인포에서 입력할 때마다 화면이 몇 초씩 멈춥니다. Tavern Helper는 '재귀까지 미루기'를 숫자 없이 켠 것을 빠뜨려서 `bookRead()`가 원본에서 확인합니다.
  - 보낼 때는 누른 순간의 편집칸·대화로 앞부분(`askHead`)을 먼저 만들고, 함께 볼 것을 읽은 뒤 보냅니다. 읽는 중에도 멈출 수 있습니다.
  - 자료(편집칸, 비교 칸, 함께 보는 것)는 system에 매번 최신으로 넣고, 지난 대화는 `ASK_SEND`개까지 보냅니다. 답을 못 받은 질문은 보내지 않습니다.
  - 안내문은 `ASK_GUIDE`(사용자가 ⚙에서 고칠 수 있음, `opt.askGuide`)와 `ASK_RULES`(고칠 수 없음, 수정본 버튼에 필요)로 나뉩니다. 고치지 않았으면 `opt.askGuide`는 빈 글이라 기본 안내문을 고치면 바로 반영됩니다. 변수 설명을 바꿀 때는 실리 코드로 확인합니다.
  - 수정본은 `<수정본>…</수정본>`으로 받습니다. 닫히지 않은 수정본은 쓸 수 없게 막습니다. 프리셋이나 편집칸에 바로 쓰지 않고 항상 비교 칸을 거칩니다.
  - 답은 `askMd`가 먼저 글자로 바꾼 뒤(esc) 꾸밉니다. 답에 든 HTML은 실행되지 않습니다.
  - 저장(`askSave`)은 차례대로 하고, 쓰기 전에 저장소의 최신 대화와 합칩니다(탭 여러 개). 읽지 못하면 쓰지 않습니다.
  - 화면은 바뀐 말풍선만 다시 그립니다(골라 둔 글자가 풀리지 않게). `askFollow`가 켜져 있을 때만 맨 아래를 따라갑니다.
  - 실리는 스트리밍 오류의 이유를 알려주지 않고 `status 429`처럼 번호만 줍니다. 그래서 `askErr`가 번호를 쉬운 말로 풉니다. 답이 오다가 끊긴 오류는 이 방식으로는 알 수 없습니다.
  - 대화는 `pdiff:ask:<프리셋>::<프롬프트id>`. 질문은 보내자마자 저장합니다. 한 번에 하나만 묻고(`askJob`), 화면을 떠나도 원래 토글에 저장합니다.
- **시작/끝**: 다시 실행하면 `P[CLEANUP]`이 이전 것을 지웁니다. `pagehide` 때 작업 내용 저장. 스크립트는 이때 정리까지 하고, 확장은 화면이 다시 돌아올 수 있어서 저장만 합니다(`wsFlush`: 아직 저장하지 않은 것이 있을 때만. 보기만 한 탭이 다른 탭의 초안을 덮어쓰지 않게).

## 4. 쓰는 Tavern Helper API

**프리셋은 Tavern Helper로 저장하지 않습니다.** Tavern Helper는 저장할 때 프리셋을 통째로 다시 써서 다른 값까지 바꿉니다(토글의 `injection_trigger`·`forbid_overrides`, 정규식의 `substituteRegex`, `max_context_unlocked`, `inline_image_quality`, 비어 있던 설정). 읽기만 Tavern Helper로 하고, 쓰기는 `editRaw`(05)로 합니다.
- 파일: 실리의 목록(`getPresetManager('openai').getPresetList()`)에서 사본을 만들어 고치고 `/api/presets/save`로 저장한 뒤, 성공하면 실리의 목록도 같은 만큼 고칩니다. 실패하면 아무것도 바뀌지 않습니다.
- 지금 쓰는 설정(`in_use`): `chatCompletionSettings`를 고치고 `saveSettingsDebounced`, 실리의 `openai.js`에서 `promptManager.renderDebounced`를 부릅니다(토큰 수도 다시 셈). 빠른 수정 칸의 글도 바꿉니다.
- 쓰기는 `inLine`으로 한 번에 하나씩 합니다. 실리의 목록을 읽을 수 없는 예전 버전에서만 `updatePresetWith`를 씁니다.
`loadPreset`은 이름만 바로 바뀌고 내용은 조금 뒤에 바뀌므로 `switchPreset`(08-make)으로 기다립니다.

모두 `th(이름)` / `thCall(이름, …)`로 부릅니다(`P.TavernHelper`에서 찾고, 스크립트면 전역도 봄).
`getPresetNames`, `getLoadedPresetName`, `getPreset`(동기), `updatePresetWith`(없으면 `replacePreset`), `isPresetPlaceholderPrompt`, `toastr`. 새 프리셋은 실리 서버의 `/api/presets/restore`(처음 상태의 Default)와 `/api/settings/get`(다른 기기에서 만든 이름 확인)을 읽어서 `/api/presets/save`로 만들고, 바꾸기는 `loadPreset`. 월드인포는 읽기만: `getWorldbookNames`, `getWorldbook`, `getCharWorldbookNames('current')`, `getChatWorldbookName('current')`, `getGlobalWorldbookNames`. AI 선생님은 `SillyTavern.getContext()`의 `ConnectionManagerRequestService`.
새 API를 쓰기 전에는 st-maker 스킬의 `references/tavern-helper.d.ts`에서 확인합니다. 추측해서 쓰지 않습니다.
