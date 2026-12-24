  /* ---------- 토글별 작업환경 (수정 중 내용 보존) ---------- */
  // 토글마다 독립적으로: 수정 중인 내용, 비교 입력, 비교/추출 열림 상태, 되돌리기 기록
  const LSK = WS_PFX;
  const HIST_MAX = 30;           // 보관하는 되돌리기 기록 최대 개수
  const HIST_BUDGET = 1_000_000; // 되돌리기 기록 전체 글자 수 한도 (큰 파일이면 개수가 줄어듦)
  const wsKeyOf = (p) => (isScratch(p) ? '__scratch' : `${presetName}::${p.id ?? p.name}`);

  const wsGet = (key) => bigGet(LSK + key);
  const wsDrop = (key) => bigDel(LSK + key);
  // 목록용: 내용을 읽지 않고 meta만 보고 판단
  const hasDraft = (p) => !!meta[LSK + wsKeyOf(p)]?.d;

  function saveWorkspace() {
    clearTimeout(wsTimer);
    wsPending = false;
    if (!current) return;
    histPush(); // 입력 중이던 내용 먼저 기록
    const key = wsKeyOf(current);
    const ws = {
      base: norm(current.content),
      draft: $('orig').value,
      input: $('input').value,
      src,
      ofile,
      cmp: $('cmp').classList.contains('open'),
      ex: $('exwrap').classList.contains('open'),
      hist: hist.slice(),
      hpos,
      skip: [...skipped],
    };
    const empty = isScratch(current) ? !ws.draft && !ws.input
      : ws.draft === ws.base && !ws.input && !ws.cmp && ws.hist.length <= 1;
    if (empty) { wsDrop(key); return; }
    // 되돌리기 기록은 최근 것부터 글자 수 한도 안에서만 보관 (최소 1개)
    if (!hist.length) hist = [ws.draft];
    let off = hist.length - 1, total = hist[off].length;
    while (off > 0 && hist.length - off < (useIdb ? HIST_MAX : 5) && total + hist[off - 1].length <= HIST_BUDGET) {
      off--;
      total += hist[off].length;
    }
    const stored = { ...ws, hist: hist.slice(off), hpos: Math.max(0, hpos - off) };
    if (!bigSet(LSK + key, stored, { ...ws, hist: [ws.draft], hpos: 0 })) warnStore();
  }
  let wsTimer = null, wsPending = false;
  const wsSchedule = () => { wsPending = true; clearTimeout(wsTimer); wsTimer = setTimeout(saveWorkspace, 500); };
  // 화면을 떠날 때: 아직 저장하지 않은 것이 있을 때만. 보기만 한 탭이 다른 탭의 새 초안을 덮어쓰지 않게
  const wsFlush = () => { if (wsPending) saveWorkspace(); };

  /* ---------- 되돌리기 / 다시 실행 ---------- */
  const isDirty = () => !!current && $('orig').value !== norm(current.content);

  // 편집 기록 (ctrl+z / ctrl+y 처럼 한 단계씩)
  let hist = [], hpos = 0, hTimer = null;

  function refreshButtons() {
    $('undo').style.opacity = hpos > 0 ? '1' : '.35';
    $('redo').style.opacity = hpos < hist.length - 1 ? '1' : '.35';
  }
  function histReset() {
    clearTimeout(hTimer);
    hist = [$('orig').value];
    hpos = 0;
    refreshButtons();
  }
  function histPush() {
    clearTimeout(hTimer);
    const v = $('orig').value;
    if (v === hist[hpos]) return;
    hist = hist.slice(0, hpos + 1);
    hist.push(v);
    if (hist.length > 100) hist.shift();
    hpos = hist.length - 1;
    refreshButtons();
  }
  // 지금 내용 바로 앞 단계에 끼워넣기 (↶ 한 번이면 보이게)
  function histInsert(v) {
    if (hist[hpos] === v || hist[hpos - 1] === v) return;
    hist.splice(hpos, 0, v);
    hpos++;
    refreshButtons();
  }
  const histSchedule = () => { clearTimeout(hTimer); hTimer = setTimeout(histPush, 500); };
  function histMove(d) {
    histPush(); // 입력 중이던 내용 먼저 기록
    const np = hpos + d;
    if (np < 0 || np >= hist.length) return;
    hpos = np;
    $('orig').value = hist[hpos];
    refreshButtons();
    updateDiff();
    wsSchedule();
  }

  // 목록의 스위치로 토글 켜기/끄기 (항상 최신 상태 기준으로 뒤집기)
  // 누르면 바로 표시를 바꾸고, 저장 중에 또 누르면 마지막에 누른 상태까지 이어서 저장
  const switching = new Map(); // key → {want, show}
  async function toggleEnabled(p, el) {
    const name = presetName, key = wsKeyOf(p);
    const show = (v) => {
      p.enabled = v;
      const now = presetName === name ? prompts.find((x) => samePrompt(x, p)) : null;
      if (now) now.enabled = v;
      if (el.isConnected) {
        el.classList.toggle('en', v);
        const sw = el.querySelector(`.${ID}-sw`);
        sw.classList.toggle('fa-toggle-on', v);
        sw.classList.toggle('fa-toggle-off', !v);
      } else if (now && panel.dataset.view === 'list') renderList();
    };
    const busy = switching.get(key);
    if (busy) { busy.want = !busy.want; busy.show = show; show(busy.want); return; }
    const job = { want: !p.enabled, show };
    switching.set(key, job);
    let done = !!p.enabled, inFile = true;
    try {
      done = !!findPrompt(await readPreset(name), p).enabled;
      job.want = !done;
      job.show(job.want);
      while (job.want !== done) {
        const v = job.want;
        inFile = await writePrompt(name, p, (t) => { t.enabled = v; });
        done = v;
      }
      if (!inFile) toast('info', LIVE_ONLY);
    } catch (e) {
      console.error('[pdiff] 토글 변경 실패', e);
      toast('error', '토글을 바꾸지 못했어요 (콘솔 확인)');
    }
    switching.delete(key);
    job.show(done);
  }

  /* ---------- 저장 이력 (저장할 때 덮어쓰기 전 내용을 보관) ---------- */
  const VK = VER_PFX;
  const verGet = (key) => bigGet(VK + key) || [];
  function verPush(key, text) {
    const a = verGet(key).slice();
    if (a.length && a[a.length - 1].text === text) return;
    a.push({ t: Date.now(), text });
    while (a.length > VER_MAX) a.shift();
    while (!bigSet(VK + key, a)) {
      if (a.length <= 1) { warnStore(); return; }
      a.splice(0, Math.ceil(a.length / 2));
    }
  }
  const fmtTime = (ts) => {
    const d = new Date(ts), z = (n) => String(n).padStart(2, '0');
    return `${d.getMonth() + 1}월 ${d.getDate()}일 ${z(d.getHours())}:${z(d.getMinutes())}`;
  };

  /* ---------- 글자 수 / 대략적인 토큰 수 ---------- */
  // 입력할 때마다 세므로 한 번만 훑기
  function textStats(t) {
    let chars = 0, cjk = 0, lines = t ? 1 : 0;
    for (let i = 0; i < t.length; i++) {
      const c = t.charCodeAt(i);
      if (c >= 0xdc00 && c <= 0xdfff && i > 0 && (t.charCodeAt(i - 1) & 0xfc00) === 0xd800) continue; // 이모지 등 두 칸짜리 글자의 뒤쪽
      chars++;
      if (c === 10) lines++;
      else if ((c >= 0x3000 && c <= 0x9fff) || (c >= 0xac00 && c <= 0xd7af) || (c >= 0xff00 && c <= 0xffef)) cjk++;
    }
    return { chars, lines, tokens: Math.round(cjk * 1.2 + (chars - cjk) / 3.8) };
  }
  const countText = (s) => `${s.chars.toLocaleString()}자 · ${s.lines}줄 · 약 ${s.tokens.toLocaleString()}토큰`;

  // 비교 입력칸에 '다른 토글에서 불러오기'로 가져온 출처 {name, preset, content}
  let src = null;
  function renderSrc() {
    const t = $('ititle'), s = $('isrc');
    if (!src) { t.classList.remove('open'); t.textContent = ''; s.textContent = ''; return; }
    const edited = $('input').value !== norm(src.content);
    t.textContent = src.name;
    t.classList.add('open');
    s.textContent = `· ${src.preset}` + (edited ? ' (수정됨)' : '');
  }
  function setSrc(v) { src = v; renderSrc(); }

  function updateCounts() {
    if (!current) return;
    const a = $('orig').value, saved = norm(current.content), sa = textStats(a);
    const d = a === saved ? 0 : sa.chars - textStats(saved).chars;
    $('ocnt').textContent = countText(sa) + (!isScratch(current) && a !== saved ? ` (저장본 대비 ${d >= 0 ? '+' : ''}${d})` : '');
    const b = $('input').value;
    $('icnt').textContent = b ? countText(textStats(b)) : '';
    renderSrc();
  }
