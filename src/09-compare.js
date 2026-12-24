  /* ---------- 비교 표시 / 부분 적용 / 이동 ---------- */
  let last = null;   // 마지막으로 그린 비교 결과 {a, b, hunks, added, removed}
  let navIdx = -1;   // 지금 보고 있는 바뀐 곳 번호
  let dTimer = null;
  let skipped = new Set(); // 건너뛴 바뀐 곳 (내용 기준이라 다른 곳을 적용해도 유지됨)
  const activeIdx = () => (last ? last.hunks.map((h, i) => i).filter((i) => !skipped.has(hunkKey(last.hunks[i]))) : []);

  function renderOptButtons() {
    panel.querySelectorAll('[data-unit]').forEach((b) => b.classList.toggle('on', b.dataset.unit === opt.unit));
    $('ws').classList.toggle('on', !!opt.ignoreWs);
    $('foldopt').classList.toggle('on', !!opt.fold);
    panel.classList.toggle('mono', opt.unit === 'line');
    $('extract').textContent = `바뀐 ${unitWord()}만 추출`;
    $('exlabel').textContent = `바뀐 ${unitWord()}만 추출`;
  }

  // 입력 중에는 잠깐 기다렸다가 다시 계산 (긴 글에서 끊김 방지)
  function updateDiff(now = false) {
    if (fState.open) findSchedule();
    clearTimeout(dTimer);
    if (now) renderDiffNow(); else dTimer = setTimeout(renderDiffNow, 250);
  }

  function renderDiffNow() {
    clearTimeout(dTimer);
    dTimer = null;
    updateCounts();
    if (!current || !$('cmp').classList.contains('open')) return;
    const edits = takeHunkEdits(); // 쓰고 있던 [수정] 칸
    const prev = last;
    const a = $('orig').value, b = $('input').value;
    if (!b.trim()) {
      last = null;
      $('result').innerHTML = `<span style="opacity:.6">비교할 내용을 입력하면 차이가 표시돼요</span>`;
    } else {
      last = { a, b, ...computeHunks(a, b) };
      // 건너뛴 곳 이어받기: 주변 글이 바뀐 곳, 예전 버전에서 저장한 곳(주변 글 정보 없음)
      if (prev) prev.hunks.forEach((h) => { if (skipped.has(hunkKey(h))) { const i = matchHunk(prev, h); if (i >= 0) skipped.add(hunkKey(last.hunks[i])); } });
      const legacy = last.hunks.map((h) => `${h.old.slice(h.ca)}\u0000${h.nw.slice(h.cb)}`);
      last.hunks.forEach((h, i) => { if (skipped.has(legacy[i])) skipped.add(hunkKey(h)); });
      legacy.forEach((k) => skipped.delete(k));
      $('result').innerHTML = last.hunks.length ? renderSegments(a, last.hunks, true)
        : `<span style="opacity:.6">${a === b ? '차이가 없어요' : '공백/줄바꿈 차이만 있어요'}</span>`;
    }
    edits.forEach((x) => restoreHunkEdit(prev, x));
    if (!activeIdx().includes(navIdx)) navIdx = -1;
    updateNav(false);
    if ($('exwrap').classList.contains('open')) renderExtract();
  }

  function updateNav(scroll) {
    const act = activeIdx(), k = last ? last.hunks.length - act.length : 0;
    const pos = act.indexOf(navIdx);
    $('navcnt').textContent = (act.length ? (pos >= 0 ? `${pos + 1}/${act.length}` : `${act.length}곳`) : '0곳') + (k ? ` · 건너뜀 ${k}` : '');
    ['prev', 'next', 'applyall'].forEach((id) => { $(id).disabled = !act.length; });
    $('result').querySelectorAll(`.${ID}-hunk`).forEach((el) => el.classList.toggle('cur', Number(el.dataset.h) === navIdx));
    if (scroll && navIdx >= 0) $('result').querySelector(`.${ID}-hunk[data-h="${navIdx}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  // 건너뛴 곳은 빼고 이동
  function navMove(d) {
    if (dTimer) renderDiffNow();
    const act = activeIdx();
    if (!act.length) return;
    const pos = act.indexOf(navIdx);
    navIdx = act[pos < 0 ? (d > 0 ? 0 : act.length - 1) : (pos + d + act.length) % act.length];
    updateNav(true);
  }

  const stale = () => !last || $('orig').value !== last.a || $('input').value !== last.b;
  function recalcNotice() {
    renderDiffNow();
    toast('info', '내용이 바뀌어서 차이를 다시 계산했어요. 한 번 더 눌러주세요');
  }

  // 편집칸(과 필요하면 비교 내용)을 바꾸고 화면 위치는 유지한 채 다시 계산
  function commitEdit(newOrig, newInput, keep) {
    histPush();
    $('orig').value = newOrig;
    histPush();
    if (newInput !== undefined) $('input').value = newInput;
    const st = $('dbody').scrollTop;
    updateDiff(true);
    const act = activeIdx();
    navIdx = keep >= 0 && act.length ? act.find((i) => i >= keep) ?? act[act.length - 1] : -1;
    updateNav(false);
    $('dbody').scrollTop = st;
    wsSchedule();
  }

  // 비교 내용의 바뀐 부분을 편집칸에 반영 (↶ 로 되돌릴 수 있음)
  function applyHunks(idxs) {
    if (stale()) { recalcNotice(); return; }
    const hs = idxs.map((i) => last.hunks[i]).filter(Boolean).sort((x, y) => y.s - x.s);
    if (!hs.length) return;
    let t = last.a;
    hs.forEach((h) => { t = t.slice(0, h.s) + h.nw + t.slice(h.e); });
    commitEdit(t, undefined, idxs.length === 1 ? idxs[0] : -1);
    if (idxs.length > 1) toast('success', `${hs.length}곳을 모두 적용했어요 (↶ 로 되돌릴 수 있어요)`);
  }

  // 다시 그려도 쓰고 있던 [수정] 칸은 그대로 남기기
  function takeHunkEdits() {
    if (!last) return [];
    return Array.from($('result').querySelectorAll(`.${ID}-hunk.editing`)).map((el) => {
      const ta = el.querySelector('textarea');
      return { h: last.hunks[Number(el.dataset.h)], text: ta.value, focus: D.activeElement === ta, at: ta.selectionStart };
    }).filter((x) => x.h);
  }
  // 앞 계산의 바뀐 곳 h가 지금 계산의 몇 번째인지. 주변 글(ctx)까지 같은 곳, 없으면 내용이 같고 한쪽 주변이라도 같은 가까운 곳
  function matchHunk(prev, h) {
    const k = hunkKey(h), pi = prev.hunks.indexOf(h), cur = last.hunks;
    const near = (l) => l.sort((x, y) => Math.abs(x - pi) - Math.abs(y - pi))[0] ?? -1;
    const exact = cur.map((x, i) => i).filter((i) => hunkKey(cur[i]) === k);
    if (exact.length) return near(exact);
    const had = new Set(prev.hunks.map(hunkKey)), [p, q] = h.ctx.split('\u0001');
    return near(cur.map((x, i) => i).filter((i) => {
      const x = cur[i], [p2, q2] = x.ctx.split('\u0001');
      return x.old === h.old && x.nw === h.nw && !had.has(hunkKey(x)) && (p === p2 || q === q2);
    }));
  }
  function restoreHunkEdit(prev, { h, text, focus, at }) {
    if (!last || !prev) return;
    const i = matchHunk(prev, h);
    if (i < 0 || skipped.has(hunkKey(last.hunks[i]))) return;
    const ta = openHunkEdit(i, false);
    if (!ta) return;
    ta.value = text;
    if (focus) { ta.focus({ preventScroll: true }); ta.setSelectionRange(at, at); }
  }

  // 수정: 초록 박스 자리에 입력칸을 열고, 고친 내용으로 적용
  function openHunkEdit(i, focus = true) {
    if (stale()) { recalcNotice(); return; }
    const h = last.hunks[i];
    const el = $('result').querySelector(`.${ID}-hunk[data-h="${i}"]`);
    if (!h || !el || el.classList.contains('editing')) return;
    el.classList.add('editing');
    el.querySelector(`.${ID}-newbox`)?.remove();
    const box = D.createElement('div');
    box.className = `${ID}-hedit`;
    box.innerHTML = `<textarea class="text_pole" spellcheck="false"></textarea>
      <div class="${ID}-row"><button class="${ID}-btn menu_button sm" data-act="cancel">취소</button>
      <button class="${ID}-btn menu_button sm" data-act="ok">이대로 적용</button></div>`;
    el.appendChild(box);
    const ta = box.querySelector('textarea');
    // 앞뒤 간격(줄 끝 공백+줄바꿈, 문장 사이 공백)은 칸에 넣지 않고 따로 보관
    const inline = h.bs > 0 && last.b[h.bs - 1] !== '\n';
    const lead0 = h.nw.trim() ? h.nw.match(/^\s*\n/)?.[0] ?? (inline ? h.nw.match(/^\s*/)[0] : '') : '';
    const trail0 = h.nw.trim() ? h.nw.match(/\s*$/)[0] : '';
    const init = h.nw.trim() ? h.nw.slice(lead0.length, h.nw.length - trail0.length) : '';
    ta.value = init;
    if (focus) ta.focus();
    box.querySelector('[data-act="cancel"]').onclick = () => { el.classList.remove('editing'); renderDiffNow(); };
    box.querySelector('[data-act="ok"]').onclick = () => {
      if (stale()) { recalcNotice(); return; }
      // 앞뒤 줄바꿈은 원래 모양 그대로 두고 가운데만 고친 내용으로
      const a = last.a, b = last.b;
      let lead, trail;
      if (init) { lead = lead0; trail = trail0; }
      else if (h.old.trim()) { lead = h.old.match(/^\s*/)[0]; trail = h.old.match(/\s*$/)[0]; }
      else { lead = h.s > 0 ? '\n' : ''; trail = h.e < a.length ? '\n' : ''; }
      const rep = ta.value || init ? lead + ta.value + trail : h.nw;
      el.classList.remove('editing');
      // 비교 내용도 같은 자리를 고친 내용으로 맞춰서, 적용한 곳이 다시 '다른 곳'으로 뜨지 않게
      commitEdit(a.slice(0, h.s) + rep + a.slice(h.e), b.slice(0, h.bs) + rep + b.slice(h.be), i);
      toast('success', '고친 내용으로 적용했어요 (비교 내용도 같이 맞췄어요)');
    };
    return ta;
  }

  function toggleSkip(i) {
    if (!last || !last.hunks[i]) return;
    const k = hunkKey(last.hunks[i]);
    if (skipped.has(k)) skipped.delete(k); else skipped.add(k);
    const st = $('dbody').scrollTop;
    if (navIdx === i) navIdx = -1;
    renderDiffNow();
    $('dbody').scrollTop = st;
    wsSchedule();
  }

  function computeExtract(a, b) {
    const { added, removed } = last && last.a === a && last.b === b ? last : computeHunks(a, b);
    const w = unitWord();
    let text = '';
    if (added.length) text += `[변경/추가된 ${w}]\n` + added.join('\n');
    if (removed.length) text += (text ? '\n\n' : '') + `[삭제된 ${w}]\n` + removed.join('\n');
    if (!text) text = `(바뀐 ${w}이 없어요)`;
    return { added, removed, text };
  }

  function renderExtract() {
    const { added, removed } = computeExtract($('orig').value, $('input').value);
    const w = unitWord();
    let html = '';
    if (added.length) {
      html += `<div class="${ID}-exh">변경/추가된 ${w}</div>` +
        added.map((s) => `<div class="${ID}-exs"><mark class="${ID}-grn">${esc(s)}</mark></div>`).join('');
    }
    if (removed.length) {
      html += `<div class="${ID}-exh">삭제된 ${w}</div>` +
        removed.map((s) => `<div class="${ID}-exs"><mark class="${ID}-del">${esc(s)}</mark></div>`).join('');
    }
    $('exbox').innerHTML = html || `(바뀐 ${w}이 없어요)`;
  }

  /* ---------- 복사 ---------- */
  async function copyText(text, html) {
    try {
      if (html && P.ClipboardItem && P.navigator.clipboard?.write) {
        await P.navigator.clipboard.write([new P.ClipboardItem({
          'text/plain': new Blob([text], { type: 'text/plain' }),
          'text/html': new Blob([html], { type: 'text/html' }),
        })]);
        return true;
      }
      await P.navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      const t = D.createElement('textarea');
      t.value = text;
      t.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
      D.body.appendChild(t);
      t.select();
      let ok = false;
      try { ok = D.execCommand('copy'); } catch (_) { /* 무시 */ }
      t.remove();
      return ok;
    }
  }

  function getCopyPayload(key) {
    const orig = $('orig').value, input = $('input').value;
    if (key === 'orig') return { text: orig };
    if (key === 'input') return { text: input };
    if (key === 'extract') return { text: computeExtract(orig, input).text };
    // 차이 표시: 화면과 같은 모양. 텍스트는 "- 바뀌기 전" / "+ 바뀐 후" 줄, 서식 붙여넣기에서는 색 유지
    const { hunks } = computeHunks(orig, input);
    const prefix = (s, p) => s.split('\n').map((l) => p + l).join('\n');
    const lines = [];
    let html = '<div style="white-space:pre-wrap">', cur = 0;
    const eq = (s) => { const t = disp(s); if (t) { lines.push(t); html += `<div>${esc(t)}</div>`; } };
    hunks.forEach((h) => {
      eq(orig.slice(cur, h.s + h.ca));
      const o = disp(h.old.slice(h.ca)), n = disp(h.nw.slice(h.cb));
      if (h.dels) { lines.push(prefix(o, '- ')); html += `<div style="background:rgba(255,99,99,.2);text-decoration:line-through">${esc(o)}</div>`; }
      if (h.adds) { lines.push(prefix(n, '+ ')); html += `<div style="background:rgba(76,175,80,.3)">${esc(n)}</div>`; }
      cur = h.e;
    });
    eq(orig.slice(cur));
    return { text: lines.join('\n'), html: html + '</div>' };
  }

  panel.querySelectorAll(`.${ID}-copy`).forEach((btn) => {
    btn.onclick = async () => {
      const { text, html } = getCopyPayload(btn.dataset.copy);
      const ok = await copyText(text, html);
      btn.innerHTML = ok ? '<i class="fa-solid fa-check"></i>' : '<i class="fa-solid fa-xmark"></i>';
      setTimeout(() => { btn.innerHTML = '<i class="fa-regular fa-copy"></i>'; }, 1000);
    };
  });
