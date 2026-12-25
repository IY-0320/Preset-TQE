  $('orig').addEventListener('input', () => { histSchedule(); wsSchedule(); updateDiff(); });
  $('input').addEventListener('input', () => { wsSchedule(); updateDiff(); });

  $('hist').onclick = openHistory;
  $('pick').onclick = openPicker;
  $('ofile').onclick = () => openFile('orig');
  $('ifile').onclick = () => openFile('input');
  $('dl').onclick = downloadOrig;
  $('clear').onclick = () => {
    $('input').value = '';
    setSrc(null);
    wsSchedule();
    updateDiff(true);
  };
  $('oclear').onclick = () => {
    histPush();
    $('orig').value = '';
    ofile = null;
    renderTitle();
    histPush();
    wsSchedule();
    updateDiff(true);
  };
  $('search').addEventListener('input', renderList);
  async function pasteInto(which) {
    try {
      const t = await P.navigator.clipboard.readText();
      if (which === 'orig') { histPush(); $('orig').value = t; histPush(); }
      else { $('input').value = t; setSrc(null); }
      wsSchedule();
      updateDiff(true);
    } catch (e) {
      toast('warning', '클립보드를 읽지 못했어요. 입력칸을 길게 눌러 붙여넣어 주세요');
    }
  }
  $('paste').onclick = () => pasteInto('input');
  $('opaste').onclick = () => pasteInto('orig');

  // 단축키: Esc 뒤로/닫기, Ctrl+S 저장, 편집칸 Ctrl+Z/Y, 줄 단위 모드에서 Tab 들여쓰기
  const onKey = (e) => {
    if (!panel.classList.contains('open')) return;
    // 포커스가 패널 밖(빈 곳)에 있어도 실리 단축키(다시 생성, 스와이프 등)로 이어지지 않게
    if (e.target === D.body || e.target === D.documentElement) e.stopPropagation();
    const mod = e.ctrlKey || e.metaKey;
    const k = (e.key || '').toLowerCase();
    const detail = panel.dataset.view === 'detail';
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (modalOpen()) closeModal();
      else if (e.target.closest?.(`.${ID}-hedit`)) e.target.closest(`.${ID}-hedit`).querySelector('[data-act="cancel"]').click(); // 바뀐 곳 수정 취소
      else if (askOpen()) askClose();
      else if (fState.open) findClose();
      else if (detail) backToList();
      else if (ord) orderCancel();
      else closePanel();
      return;
    }
    if (mod && !e.altKey && (k === 'f' || k === 'h') && detail && !modalOpen() && !askOpen()) {
      e.preventDefault();
      e.stopPropagation();
      findOpen(k === 'h');
      return;
    }
    if (mod && !e.altKey && k === 's' && detail) {
      e.preventDefault();
      e.stopPropagation();
      if (!modalOpen() && !askOpen()) doSave();
      return;
    }
    if (e.target === $('orig') && mod && !e.altKey) {
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); histMove(-1); return; }
      if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); histMove(1); return; }
    }
    if (e.key === 'Tab' && !mod && !e.shiftKey && !e.altKey && opt.unit === 'line'
      && (e.target === $('orig') || e.target === $('input'))) {
      e.preventDefault();
      indent(e.target);
    }
  };
  D.addEventListener('keydown', onKey, true);
  // 패널 안에서 누른 키가 실리 단축키(Ctrl+Enter로 전송/다시 생성, 방향키로 스와이프 등)로 이어지지 않게
  panel.addEventListener('keydown', (e) => e.stopPropagation());

  // Tab: 여러 줄을 골랐으면 줄마다 들여쓰기, 아니면 탭 넣기
  function indent(t) {
    if (t === $('orig')) histPush(); // 방금 입력한 내용 먼저 기록
    let s = t.selectionStart, e = t.selectionEnd, text = '\t';
    const v = t.value, multi = v.slice(s, e).includes('\n');
    if (multi) {
      s = v.lastIndexOf('\n', s - 1) + 1;
      if (v[e - 1] === '\n') e--; // 다음 줄 맨 앞까지 고른 경우
      text = v.slice(s, e).replace(/^(?=.)/gm, '\t');
    }
    t.setSelectionRange(s, e);
    let ok = false;
    // 브라우저 되돌리기(Ctrl+Z)가 되게. 긴 글은 너무 느려서 바로 넣기
    if (text.length < 5000) try { ok = D.execCommand('insertText', false, text); } catch (_) { /* 무시 */ }
    if (!ok) {
      t.setRangeText(text, s, e, 'end');
      t.dispatchEvent(new P.Event('input', { bubbles: true }));
    }
    if (multi) t.setSelectionRange(s, s + text.length);
  }

  // 스크립트 해제 시 정리 (대기 중인 작업 내용도 저장)
  const cleanup = () => {
    try { saveWorkspace(); } catch (e) { /* 무시 */ }
    clearTimeout(wsTimer);
    clearTimeout(hTimer);
    clearTimeout(dTimer);
    clearTimeout(fState.timer);
    askStop();
    askRo?.disconnect();
    fState.ro?.disconnect();
    if (mountIv) clearInterval(mountIv);
    D.removeEventListener('keydown', onKey, true);
    fab.remove();
    panel.remove();
    strip?.remove();
    D.querySelector(`dialog.${ID}-news`)?.remove();
    style.remove();
    if (P[CLEANUP] === cleanup) delete P[CLEANUP];
  };
  P[CLEANUP] = cleanup;
  // 스크립트는 iframe이 닫히면 끝. 확장은 화면이 그대로 돌아올 수 있으므로(휴대폰의 뒤로 가기 등) 저장만
  window.addEventListener('pagehide', IS_EXT ? wsFlush : cleanup);
  // 휴대폰에서 다른 앱으로 넘어가면 바로 닫힐 수 있어서 그때도 저장
  if (IS_EXT) D.addEventListener('visibilitychange', () => { if (D.visibilityState === 'hidden') wsFlush(); });

  renderOptButtons();
