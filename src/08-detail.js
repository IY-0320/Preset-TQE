  /* ---------- 저장 (확인 후 적용) ---------- */
  function doSave() {
    if (!current || isScratch(current)) return;
    if (!isDirty()) { toast('info', '바뀐 내용이 없어요'); return; }
    const saved = norm(current.content), draft = $('orig').value;
    const d = textStats(draft).chars - textStats(saved).chars;
    const job = { name: presetName, key: wsKeyOf(current), target: current, text: draft };
    const body = D.createElement('div');
    body.innerHTML = `<div class="${ID}-label">저장된 내용 → 수정한 내용 (${d >= 0 ? '+' : ''}${d}자)</div>` +
      `<div class="${ID}-box">${renderResult(saved, draft)}</div>`;
    openModal('이렇게 저장할까요?', body, [
      { label: '취소', onClick: closeModal },
      { label: '저장', main: true, onClick: () => { closeModal(); commitSave(job); } },
    ]);
  }

  // job: 확인 화면을 열 때의 {프리셋 이름, key, 토글, 저장할 내용}. 저장하는 동안 화면이 바뀌어도 이 값만 사용
  async function commitSave(job, force = false) {
    const { name, key, target, text } = job;
    const base = norm(target.content);
    const isOpen = () => !!current && presetName === name && wsKeyOf(current) === key;
    try {
      if (isOpen()) histPush();
      // 불러온 뒤에 다른 곳(실리 프롬프트 매니저 등)에서 바뀌었는지 확인
      // (이미 저장하려는 내용과 같으면 앞선 저장이 중간에 실패한 것이라 그대로 진행)
      const latest = norm(findPrompt(await readPreset(name), target).content);
      if (!force && latest !== base && latest !== text) {
        const body = D.createElement('div');
        body.innerHTML = `<div class="${ID}-label">불러온 뒤에 다른 곳에서 이렇게 바뀌었어요. 저장하면 이 변경은 사라져요 (저장 이력에는 남아요)</div>` +
          `<div class="${ID}-box">${renderResult(base, latest)}</div>`;
        openModal('다른 곳에서 바뀌었어요', body, [
          { label: '취소', onClick: closeModal },
          { label: '그래도 덮어쓰기', onClick: () => { closeModal(); commitSave(job, true); } },
        ]);
        return;
      }
      const inFile = await writePrompt(name, target, (t) => { t.content = text; });
      target.content = text;
      if (presetName === name) { const now = prompts.find((x) => samePrompt(x, target)); if (now) now.content = text; }
      if (isOpen()) current.content = text;
      toast(inFile ? 'success' : 'info', inFile ? '프리셋에 저장했어요' : LIVE_ONLY);
      // 이력을 읽지 못했으면 덮어써서 지우지 않게 건너뛰기
      if ((await bigLoad(VK + key)) === undefined) warnStore(new Error('이력 읽기 실패'));
      else verPush(key, latest === text ? base : latest);
      if (isOpen()) { updateDiff(true); saveWorkspace(); return; }
      // 저장하는 동안 다른 화면으로 갔으면 보관해 둔 작업 내용도 '저장됨'으로
      const ws = await bigLoad(LSK + key);
      if (isOpen()) { updateDiff(true); saveWorkspace(); return; }
      if (ws) {
        if (ws.draft === text && !ws.input && !ws.cmp && !(ws.hist?.length > 1)) wsDrop(key);
        else bigSet(LSK + key, { ...ws, base: text });
      }
      if (panel.dataset.view === 'list') renderList();
    } catch (e) {
      console.error('[pdiff] 저장 실패', e);
      toast('error', '저장하지 못했어요 (콘솔 확인)');
    }
  }

  /* ---------- 화면 전환 ---------- */
  function setCompare(open, focus = true) {
    $('cmp').classList.toggle('open', open);
    $('compare').classList.toggle('on', open);
    if (open) { if (focus) $('input').focus(); updateDiff(true); }
  }

  function renderTitle() {
    if (!current) return;
    $('title').textContent = isScratch(current)
      ? '📝 자유 비교' + (ofile ? ` · ${ofile.name}` : '')
      : (current.name || current.id || '');
  }

  /* ---------- 파일 열기 / 다운로드 ---------- */
  let ofile = null; // 자유 비교 위 칸에 연 파일 {name, crlf}
  const fileIn = D.createElement('input');
  fileIn.type = 'file';
  fileIn.style.display = 'none';
  panel.appendChild(fileIn);
  let fileTarget = 'orig';
  const CODE_EXT = /\.(json|jsonl|css|scss|less|js|mjs|cjs|ts|tsx|jsx|html?|xml|svg|ya?ml|toml|ini|cfg|conf|py|sh|bat|ps1|csv|tsv|vue|svelte|java|kt|c|cc|cpp|h|hpp|cs|go|rs|rb|php|sql|lua|swift|dart)$/i;

  function openFile(which) {
    fileTarget = which;
    fileIn.value = '';
    fileIn.click();
  }
  fileIn.addEventListener('change', () => {
    const f = fileIn.files && fileIn.files[0];
    if (!f || !current) return;
    if (f.size > 5 * 1024 * 1024) { toast('warning', '파일이 너무 커요 (5MB까지 열 수 있어요)'); return; }
    const r = new P.FileReader();
    r.onerror = () => toast('error', '파일을 읽지 못했어요');
    r.onload = () => {
      let t = String(r.result || '');
      const broken = (t.match(/\uFFFD/g) || []).length; // UTF-8로 읽히지 않은 글자
      if (t.includes('\u0000') || broken > Math.max(3, t.length * 0.01)) { toast('error', '글자로 된 파일이 아니라서 열 수 없어요'); return; }
      if (t.charCodeAt(0) === 0xfeff) t = t.slice(1); // BOM 제거
      const crlf = /\r\n/.test(t);
      t = t.replace(/\r\n?/g, '\n');
      if (fileTarget === 'orig') {
        histPush();
        $('orig').value = t;
        histPush();
        ofile = { name: f.name, crlf };
        renderTitle();
      } else {
        $('input').value = t;
        setSrc({ name: f.name, preset: '파일', content: t });
        if (!$('cmp').classList.contains('open')) setCompare(true, false);
      }
      // 코드 파일이면 줄 단위 비교로
      if (CODE_EXT.test(f.name) && opt.unit !== 'line') {
        opt.unit = 'line';
        saveOpt();
        renderOptButtons();
        toast('info', '코드 파일이라 줄 단위 비교로 바꿨어요');
      }
      navIdx = -1;
      updateDiff(true);
      wsSchedule();
      toast('success', `${f.name} 불러왔어요`);
    };
    r.readAsText(f);
  });

  // 위 칸 내용을 파일로 (자유 비교: 연 파일 이름 그대로 / 토글: 토글이름.txt)
  function downloadOrig() {
    if (!current) return;
    let t = $('orig').value;
    let name;
    if (isScratch(current)) {
      name = ofile ? ofile.name : '자유비교.txt';
      if (ofile && ofile.crlf) t = t.replace(/\n/g, '\r\n'); // 원래 파일의 줄바꿈 방식 유지
    } else {
      name = `${String(current.name || current.id || 'toggle').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'toggle'}.txt`;
    }
    try {
      const url = P.URL.createObjectURL(new P.Blob([t], { type: 'text/plain;charset=utf-8' }));
      const a = D.createElement('a');
      a.href = url;
      a.download = name;
      D.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => P.URL.revokeObjectURL(url), 2000);
      toast('success', `${name} 내려받기를 시작했어요`);
    } catch (e) {
      console.error('[pdiff] 다운로드 실패', e);
      toast('error', '내려받지 못했어요. 복사 버튼으로 복사해 주세요');
    }
  }

  let openSeq = 0;
  async function openDetail(p) {
    const seq = ++openSeq, name = presetName, key = wsKeyOf(p);
    await bigLoad(LSK + key); // 이 토글의 보관 내용만 읽기
    // 읽는 동안 다른 토글이나 프리셋을 눌렀으면 그쪽을 따르기
    if (seq !== openSeq || presetName !== name || panel.dataset.view !== 'list') return;
    if (!isScratch(p)) p = prompts.find((x) => samePrompt(x, p)) || p; // 그 사이 목록을 새로 읽었으면 최신 것으로
    current = p;
    const scratch = isScratch(p);
    panel.classList.toggle('scratch', scratch);
    ofile = null;
    lastTa = 'orig';
    $('olabel').textContent = scratch ? '지금 내용 (여기에 붙여넣기 · 적용하면 이 칸이 바뀌어요)' : '토글 내용 (직접 수정 후 저장)';
    const saved = norm(p.content);
    let ws = wsGet(key), moved = false;
    // 저장된 내용이 다른 곳에서 바뀌었을 때: 수정 중이던 게 있으면 유지하고 알려주기, 없으면 최신 내용으로
    if (ws && !scratch && norm(ws.base) !== saved && ws.draft !== saved) {
      if (ws.draft !== norm(ws.base)) {
        moved = true;
        toast('warning', '저장된 내용이 다른 곳에서 바뀌었어요. 수정 중이던 내용은 그대로 두었어요 (저장하면 덮어써요). ↶ 를 누르면 바뀐 내용을 볼 수 있어요');
      } else if (ws.input) ws = { ...ws, draft: saved, hist: [...(ws.hist || []), saved], hpos: (ws.hist || []).length }; // 비교 내용은 남기기
      else { wsDrop(key); ws = null; }
    }

    $('orig').value = ws ? ws.draft : saved;
    $('input').value = ws ? ws.input : '';
    setSrc(ws && ws.src ? ws.src : null);
    skipped = new Set(ws && ws.skip ? ws.skip : []);
    ofile = scratch && ws && ws.ofile ? ws.ofile : null;
    renderTitle();
    $('result').innerHTML = '';
    last = null;
    navIdx = -1;
    $('exwrap').classList.toggle('open', !!(ws && ws.ex));
    $('extract').classList.toggle('on', !!(ws && ws.ex));

    if (ws && ws.hist && ws.hist.length) {
      hist = ws.hist.slice();
      hpos = Math.min(Math.max(ws.hpos, 0), hist.length - 1);
      refreshButtons();
    } else {
      histReset();
    }
    if (moved) histInsert(saved);
    setCompare(scratch || !!(ws && ws.cmp), false);
    updateCounts();
    panel.dataset.view = 'detail';
    $('dbody').scrollTop = 0;
  }

  function backToList() {
    closeModal();
    findClose();
    askClose();
    saveWorkspace(); // 수정 중인 내용은 그대로 보존
    current = null;
    setCompare(false);
    panel.classList.remove('scratch');
    panel.dataset.view = 'list';
    const st = $('list').scrollTop;
    renderList(); // '수정 중' 표시 갱신
    $('list').scrollTop = st;
  }
