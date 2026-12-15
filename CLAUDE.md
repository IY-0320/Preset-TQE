# Preset-TQE (TQE) 작업 노트

SillyTavern **Tavern Helper script** "프리셋 토글 비교" (preset toggle compare/edit). Single-file vanilla JS that runs in the Tavern Helper script iframe and builds its UI in the parent ST document.

## Files

- `src/script.js`: the only source. Edit this.
- `프리셋_토글_비교.json`: import file for Tavern Helper. **Generated**: run `python3 tools/build.py` after every change to `src/script.js` and commit both. The script `id` in the JSON is fixed so re-importing replaces the old copy.
- `tests/run.js`: Playwright tests with mocked TH globals (`node tests/run.js`, expect `N passed, 0 failed`). Uses the preinstalled `playwright` + Chromium in cloud sessions; elsewhere `npm i playwright`.
- `README.md`: user-facing feature guide (Korean). `CHANGELOG.md`: change log (Korean).

## Workflow for a change

1. Edit `src/script.js`.
2. `node --check src/script.js && node tests/run.js` — add or update a scenario in `tests/run.js` for new behaviour.
3. `python3 tools/build.py`
4. If the st-maker skill is available, also run its `scripts/validate.py src/script.js` (the one WARN about `Uint16Array, fn` is expected).
5. Update `README.md` (features) and `CHANGELOG.md` when behaviour changes.
6. Commit and push; send the user the built JSON file.

## Working with the user

- Korean-speaking, non-developer, mostly on **mobile** (narrow screen, large theme buttons, touch). Explain in plain Korean; avoid jargon.
- UI strings and toasts in the script use **해요체**. Docs the user will paste elsewhere (README) use **합니다체** and **no markdown tables** (tables get cut off on mobile).
- The user calls this script **TQE**. Their other project (separate repo `IY-0320/ThemeCssPlus`, a SillyTavern extension) is **TCP**. Keep notes and changes per repo.
- Work is pushed to the work branch and then `main` (the user asked for it). The user installs by re-importing the built JSON in Tavern Helper (Script library → import), so also send them the JSON file.
- The user likes being given screenshots of the result (Playwright, 420px wide viewport) and a short "what changed / why" summary.
- Before building something new, propose options; the user picks.

## Architecture (sections of `src/script.js`, top to bottom)

- **Style** block, all selectors prefixed `pdiff-` (`ID`). Theme colors come from ST CSS vars; `applyTheme()` copies button/prompt-manager colors.
- **Storage**:
  - `opt` (unit / ignoreWs / filter / fold) in localStorage key `pdiff:opt`.
  - Everything large in **IndexedDB** db `pdiff`, store `kv`. Keys: `pdiff:ws:<preset>::<promptId>` (workspace: draft, compare input, undo history, skipped hunks, file name) and `pdiff:ver:<preset>::<promptId>` (save history, max 20). Scratch workspace key: `pdiff:ws:__scratch`.
  - `__meta` = index `{key: {n: bytes, t: time, d: hasDraft}}`. Only `__meta` is read at startup (`bigLoaded`). Values load on demand with `await bigLoad(key)`, then `bigGet` (sync) reads the cache. `bigSet`/`bigDel` keep `meta` in sync.
  - Falls back to localStorage if IndexedDB fails. Old localStorage entries are migrated once and removed.
- **Preset I/O**: `readPreset(name)` reads `'in_use'` when `name` is the loaded preset. `writePrompt()` writes to the named preset file and, if loaded, to `'in_use'` too. `commitSave()` re-reads before writing and shows a conflict modal if the toggle changed elsewhere. Placeholder prompts (`isPresetPlaceholderPrompt`) are shown as `자리 표시`; `prompts_unused` as `미사용`.
- **Diff engine**:
  - `diffRaw(a, b, limit)`: LCS on token arrays after trimming common prefix/suffix. When `n*m > limit`, it splits on unique tokens (patience anchors, `uniqueAnchors`) and recurses; no anchors → whole del/add.
  - `tokenize(text, unit, ignoreWs)`: `\n` is always a skipped separator. Sentence mode splits lines with `SENT_RE`. Line mode keeps whole lines, but lines longer than `LONG_LINE` (500) are split with `CODE_RE` at `; { }`. Tokens concatenate back to the exact text (offsets are used for applying).
  - `computeHunks(a, b)`: a hunk is the gap between matched tokens → `{s, e, bs, be, old, nw, dels, adds}`. Applying = `a.slice(0, s) + nw + a.slice(e)`.
  - `wordDiff(o, n)`: word-level highlight inside a hunk; merges punctuation-only equal runs into changes; detects moved phrases (`mov`, blue); `affixSplit` highlights only a differing prefix/suffix. Emits `data-g` group ids and hidden caret spans for tap-to-locate.
  - `renderSegments` / `eqHtml`: hunk boxes + per-hunk buttons (apply / edit / skip); unchanged runs fold by lines or by characters (`CAP` 160 chars of context).
- **Detail view state**: `current` (prompt or `SCRATCH`), `hist/hpos` (undo), `last` (last rendered diff), `navIdx`, `skipped` (Set of `hunkKey`). `updateDiff()` debounces rendering by 250ms. `saveWorkspace()` is debounced by `wsSchedule()`.
- **Files**: hidden `<input type=file>`; CRLF/BOM handled, binary rejected (NUL or many U+FFFD), 5MB cap; code extensions switch to line mode. `downloadOrig()` writes a Blob.
- **Cleanup** (`openCleanup`): orphan detection via `getPresetNames()` + prompt ids, save history older than 30 days, delete all.
- **Find & replace** (`fState`, `findOpen` / `findClose` / `findRun` / `findMove` / `findReplace` / `findReplaceAll`):
  - Find bar `#pdiff-find` under the detail toolbar; 🔍 button, Ctrl+F, Ctrl+H (replace). Searches the last focused box: `orig` (edit box) or `input` (compare box, only when compare is open).
  - `findRe(q, caseSens, global)`: plain text, spacing / line-break differences ignored, spaces around `: ; { } , ( ) [ ] > + ~ = !` optional. The toggle list search uses it too.
  - Highlights: a backdrop div `.pdiff-hl` before each textarea (same metrics copied by `hlSync`, textarea made transparent with `.pdiff-hlon`), `<mark>` for matches; at most `MARK_WINDOW` marks around the current one.
  - Replace box `#pdiff-fr` is a growing textarea (Enter = new line, Ctrl+Enter = replace). `adaptRep` keeps a multi-line match's line breaks / indentation when the replacement is one line.
  - Edits go through `findApply` (history push for the edit box, `wsSchedule`, `updateDiff`); `updateDiff` re-runs the search while the bar is open.
  - Buttons in the bar `preventDefault` on mousedown so the find input keeps focus (phone keyboard stays up).
- **Lifecycle**: `P.__pdiffCleanup` removes the previous instance on re-run; `pagehide` saves the workspace, flushes `__meta` and removes the document keydown listener.

## Tavern Helper APIs used

`getPresetNames`, `getLoadedPresetName`, `getPreset` (sync), `updatePresetWith` (falls back to `replacePreset`), `isPresetPlaceholderPrompt`, `toastr`. Check signatures in the st-maker skill's `references/tavern-helper.d.ts` before using anything new; never guess an API.

## Status (2026-12-15)

Done and on `main`:
- Find & replace with forgiving search.
- Multi-line replace with line breaks kept (`adaptRep`). The user tested the example and it worked.
- Spaces around punctuation are optional in search.

Not verified: the highlight layer lining up with the text under real SillyTavern theme CSS. Tests use a mocked page.
