  /* ---------- 이벤트 ---------- */
  const closePanel = () => { closeModal(); saveWorkspace(); panel.classList.remove('open'); };

  let warnedOld = false;
  fab.onclick = async () => {
    if (IS_EXT && !warnedOld && ID !== 'pdiff' && D.getElementById('pdiff-fab')) {
      warnedOld = true;
      toast('warning', "예전 스크립트 버전도 켜져 있어서 지금은 꺼 두었어요. 다음에 또 켜지지 않게 Tavern Helper 스크립트 목록에서 '프리셋 토글 비교'를 꺼 주세요. 쓰던 내용은 그대로 이어져요");
      // 두 창이 서로의 초안을 덮어쓰지 않게 예전 것을 정리 (쓰던 내용은 저장하고 닫힘)
      try { P.__pdiffCleanup?.(); } catch (e) { console.warn('[pdiff] 예전 스크립트 정리 실패', e); }
      await new Promise((r) => setTimeout(r, 100));
    }
    applyTheme();
    renderOptButtons();
    panel.classList.add('open');
    await metaRefresh(); // 보관해 둔 작업 내용 목록 읽기가 끝난 뒤에
    await refreshAll(false); // 열 때마다 최신 프리셋 내용으로
  };
  $('close1').onclick = closePanel;
  $('close2').onclick = closePanel;
  $('refresh').onclick = () => refreshAll(true);
  $('clean').onclick = openCleanup;
  $('sel').onchange = () => { $('list').textContent = '불러오는 중…'; loadPresetPrompts(); };
  panel.querySelectorAll('[data-filter]').forEach((b) => {
    b.onclick = () => { opt.filter = b.dataset.filter; saveOpt(); renderList(); };
  });
  $('order').onclick = orderStart;
  $('ordno').onclick = orderCancel;
  $('ordok').onclick = orderSave;
  $('tset').onclick = () => { if (current && !isScratch(current)) openToggleSet(current); };
  $('newtog').onclick = openNewToggle;
  $('newpre').onclick = openNewPreset;
  $('back').onclick = backToList;
  $('compare').onclick = () => { setCompare(!$('cmp').classList.contains('open')); wsSchedule(); };
  $('save').onclick = doSave;
  $('undo').onclick = () => histMove(-1);
  $('redo').onclick = () => histMove(1);
  $('extract').onclick = () => {
    const open = $('exwrap').classList.toggle('open');
    $('extract').classList.toggle('on', open);
    if (open) renderExtract();
    wsSchedule();
  };
  panel.querySelectorAll('[data-unit]').forEach((b) => {
    b.onclick = () => { opt.unit = b.dataset.unit; saveOpt(); renderOptButtons(); navIdx = -1; updateDiff(true); };
  });
  $('ws').onclick = () => { opt.ignoreWs = !opt.ignoreWs; saveOpt(); renderOptButtons(); navIdx = -1; updateDiff(true); };
  $('prev').onclick = () => navMove(-1);
  $('next').onclick = () => navMove(1);
  $('applyall').onclick = () => { if (last) applyHunks(activeIdx()); };
  $('foldopt').onclick = () => { opt.fold = !opt.fold; saveOpt(); renderOptButtons(); updateDiff(true); };
  $('result').addEventListener('click', (e) => {
    const b = e.target.closest(`.${ID}-apply, .${ID}-hed, .${ID}-hskip, .${ID}-skipline`);
    if (!b) return;
    const i = Number(b.closest(`[data-h]`).dataset.h);
    if (b.classList.contains(`${ID}-apply`)) applyHunks([i]);
    else if (b.classList.contains(`${ID}-hed`)) openHunkEdit(i);
    else toggleSkip(i);
  });
  // 접힌 부분 펼치기 (비교 화면, 저장 확인, 이력 미리보기 모두)
  panel.addEventListener('click', (e) => {
    const bar = e.target.closest(`.${ID}-foldbar`);
    if (bar) bar.parentElement.classList.add('open');
  });

  // 색칠된 부분 누르기 → 같은 변경의 반대쪽(추가될 자리, 빠진 자리, 옮겨진 원래/새 위치)을 함께 표시
  panel.addEventListener('click', (e) => {
    if (e.target.closest(`.${ID}-hbtns, .${ID}-hedit`)) return;
    const t = e.target.closest('mark[data-g]');
    const was = !!t && t.classList.contains('act');
    panel.querySelectorAll(`.${ID}-hunk .act`).forEach((el) => el.classList.remove('act'));
    const hunk = t && t.closest(`.${ID}-hunk`);
    if (!hunk || was) return;
    const box = t.closest(`.${ID}-old, .${ID}-newbox`);
    const els = hunk.querySelectorAll(`[data-g="${t.dataset.g}"]`);
    els.forEach((el) => el.classList.add('act'));
    const other = Array.from(els).find((el) => el.closest(`.${ID}-old, .${ID}-newbox`) !== box);
    other?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
