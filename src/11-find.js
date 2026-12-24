  /* ---------- 찾기·바꾸기 ---------- */
  // 편집칸(또는 비교 칸) 뒤에 같은 모양의 층을 깔고, 찾은 곳만 칠해서 글자 아래로 비쳐 보이게 해요.
  const fState = { open: false, key: 'orig', caseSens: false, matches: [], cur: -1, timer: null, ro: null, ran: null };
  const fTa = () => $(fState.key);
  let lastTa = 'orig'; // 마지막에 누르거나 입력한 칸 (휴대폰은 🔍를 누르면 포커스가 사라져서 따로 기억)
  const cmpOpen = () => $('cmp').classList.contains('open');
  ['orig', 'input'].forEach((k) => {
    const ta = $(k);
    const hl = D.createElement('div');
    hl.className = `${ID}-hl`;
    hl.id = `${ID}-hl-${k}`;
    hl.innerHTML = '<div></div>';
    ta.before(hl);
    ta.addEventListener('scroll', () => { hl.scrollTop = ta.scrollTop; hl.scrollLeft = ta.scrollLeft; });
    ['pointerdown', 'input'].forEach((ev) => ta.addEventListener(ev, () => { lastTa = k; }));
    ta.addEventListener('focus', () => {
      if (!fState.open || fState.key === k) return;
      setFindTarget(k);
      findRun(false);
    });
  });
  function hlSync() {
    const ta = fTa(), hl = $(`hl-${fState.key}`);
    if (!ta.classList.contains(`${ID}-hlon`)) {
      hl.style.backgroundColor = P.getComputedStyle(ta).backgroundColor; // 투명하게 바꾸기 전 배경색
    }
    const cs = P.getComputedStyle(ta);
    ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'wordSpacing', 'tabSize', 'textIndent',
      'textTransform', 'wordBreak', 'paddingTop', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth',
      'borderBottomWidth', 'borderLeftWidth', 'borderRadius'].forEach((n) => { hl.style[n] = cs[n]; });
    hl.style.borderStyle = 'solid';
    hl.style.borderColor = 'transparent';
    const bw = parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth);
    let sb = ta.offsetWidth - ta.clientWidth - bw; // 편집칸 스크롤바 너비만큼 줄 폭 맞추기
    if (sb < 2) sb = 0; // 반올림 차이
    hl.style.paddingRight = `${parseFloat(cs.paddingRight) + sb}px`;
    hl.style.left = `${ta.offsetLeft}px`;
    hl.style.top = `${ta.offsetTop}px`;
    hl.style.width = cs.width; // offsetWidth는 반올림되어 휴대폰에서 줄바꿈 위치가 달라짐
    hl.style.height = `${ta.offsetHeight}px`;
    ta.classList.add(`${ID}-hlon`);
    hl.classList.add('open');
  }
  function hlHide(k) {
    $(k).classList.remove(`${ID}-hlon`);
    const hl = $(`hl-${k}`);
    hl.classList.remove('open');
    hl.firstChild.textContent = '';
  }
  function setFindTarget(k) {
    if (fState.key !== k) hlHide(fState.key);
    fState.key = k;
    fState.cur = -1;
    fState.ro?.disconnect();
    if (P.ResizeObserver) {
      fState.ro = fState.ro || new P.ResizeObserver(() => { if (fState.open) { hlSync(); $(`hl-${fState.key}`).scrollTop = fTa().scrollTop; } });
      fState.ro.observe($(k));
    }
  }
  const FIND_MAX = 20000; // 색칠·이동용으로 찾는 최대 개수 (모두 바꾸기는 제한 없음)
  const MARK_WINDOW = 1500; // 찾은 곳이 아주 많으면 지금 위치 근처만 칠해요
  function hlRender() {
    const ta = fTa(), hl = $(`hl-${fState.key}`), v = ta.value, m = fState.matches;
    hlSync();
    const from = Math.max(0, fState.cur - MARK_WINDOW), to = Math.min(m.length, Math.max(fState.cur, 0) + MARK_WINDOW);
    let html = '', at = 0;
    for (let i = from; i < to; i++) {
      const [a, b] = m[i];
      html += esc(v.slice(at, a)) + `<mark${i === fState.cur ? ' class="cur"' : ''}>${esc(v.slice(a, b))}</mark>`;
      at = b;
    }
    hl.firstChild.innerHTML = html + esc(v.slice(at)) + ' '; // 끝 줄바꿈도 같은 높이가 되게
    hl.scrollTop = ta.scrollTop;
    hl.scrollLeft = ta.scrollLeft;
  }
  function findCount() {
    const el = $('fcnt'), n = fState.matches.length, q = $('fq').value.trim();
    el.textContent = !q ? '' : n ? `${fState.cur + 1}/${n}${n >= FIND_MAX ? '+' : ''}` : '없음';
    el.classList.toggle('none', !!q && !n);
    ['fprev', 'fnext', 'frep', 'frall'].forEach((b) => { $(b).disabled = !n; });
  }
  // 지금 찾은 곳이 보이게 편집칸과 화면을 스크롤
  function findReveal() {
    const ta = fTa(), hl = $(`hl-${fState.key}`), mk = hl.querySelector('mark.cur');
    if (!mk) return;
    const [a, b] = fState.matches[fState.cur];
    try { ta.setSelectionRange(a, b); } catch (e) { /* 무시 */ }
    const top = mk.offsetTop - parseFloat(hl.style.paddingTop || 0);
    if (top < ta.scrollTop || top + mk.offsetHeight > ta.scrollTop + ta.clientHeight) {
      ta.scrollTop = Math.max(0, top - ta.clientHeight / 3);
    }
    hl.scrollTop = ta.scrollTop;
    const body = $('dbody'), r = mk.getBoundingClientRect(), br = body.getBoundingClientRect();
    if (r.top < br.top + 8 || r.bottom > br.bottom - 8) body.scrollTop += r.top - br.top - br.height / 3;
  }
  // reveal: 찾은 곳으로 이동할지 (글을 고치는 중에는 화면을 움직이지 않아요)
  function findRun(reveal = true, from) {
    clearTimeout(fState.timer);
    if (!fState.open) return;
    if (fState.key === 'input' && !cmpOpen()) setFindTarget('orig');
    const ta = fTa(), v = ta.value, re = findRe($('fq').value, fState.caseSens, true);
    const prev = fState.matches[fState.cur];
    const m = [];
    if (re) {
      let x;
      while ((x = re.exec(v)) && m.length < FIND_MAX) {
        if (!x[0]) { re.lastIndex++; continue; }
        m.push([x.index, x.index + x[0].length]);
      }
    }
    fState.matches = m;
    fState.ran = { k: fState.key, v, q: $('fq').value, cs: fState.caseSens };
    const pos = from ?? (prev ? prev[0] : ta.selectionStart || 0);
    fState.cur = m.length ? Math.max(0, m.findIndex(([a]) => a >= pos)) : -1;
    if (m.length && m[fState.cur][0] < pos && from !== undefined) fState.cur = 0;
    hlRender();
    findCount();
    if (reveal) findReveal();
  }
  const findSchedule = () => { clearTimeout(fState.timer); fState.timer = setTimeout(() => findRun(false), 200); };
  // 마지막으로 찾은 뒤에 글이나 찾을 말이 그대로인지
  const findFresh = () => {
    const r = fState.ran;
    return !!r && r.k === fState.key && r.cs === fState.caseSens && r.q === $('fq').value && r.v === fTa().value
      && (fState.key !== 'input' || cmpOpen());
  };
  function findMove(d) {
    if (!findFresh()) findRun(false);
    const n = fState.matches.length;
    if (!n) return;
    const old = fState.cur;
    fState.cur = (fState.cur + d + n) % n;
    if (n <= MARK_WINDOW) { // 모두 칠해져 있으면 지금 위치 표시만 옮기기
      const ms = $(`hl-${fState.key}`).querySelectorAll('mark');
      ms[old]?.classList.remove('cur');
      ms[fState.cur]?.classList.add('cur');
    } else hlRender();
    findCount();
    findReveal();
  }
  function findOpen(withReplace) {
    if (panel.dataset.view !== 'detail') return;
    const act = D.activeElement;
    const k = act === $('input') && cmpOpen() && (act.value || lastTa === 'input') ? 'input' : act === $('orig') ? 'orig' : (fState.open ? fState.key : lastTa === 'input' && cmpOpen() ? 'input' : 'orig');
    // 편집칸에서 고른 글자가 있으면 그걸로 찾기
    if (act === $('orig') || act === $('input')) {
      const sel = act.value.slice(act.selectionStart, act.selectionEnd);
      if (sel && sel.length <= 200 && !sel.includes('\n')) $('fq').value = sel;
    }
    setFindTarget(k);
    fState.open = true;
    $('find').classList.add('open');
    $('findbtn').classList.add('on');
    if (withReplace) { $('find').classList.add('rep'); frFit(); }
    $('frtog').classList.toggle('on', $('find').classList.contains('rep'));
    $('fq').focus();
    $('fq').select();
    findRun(true);
  }
  function findClose() {
    if (!fState.open) return;
    fState.open = false;
    clearTimeout(fState.timer);
    fState.ro?.disconnect();
    hlHide('orig');
    hlHide('input');
    $('find').classList.remove('open');
    $('findbtn').classList.remove('on');
    fState.matches = [];
    fState.cur = -1;
    fState.ran = null;
  }
  // 편집칸 내용을 바꾸고 기존 흐름(되돌리기 기록, 보관, 비교 다시 계산)에 태우기
  function findApply(text) {
    const k = fState.key;
    if (k === 'orig') { histPush(); $('orig').value = text; histPush(); }
    else $('input').value = text;
    wsSchedule();
    updateDiff();
  }
  // 찾은 곳이 여러 줄에 걸쳐 있는데 바꿀 내용은 한 줄이면, 찾은 곳의 줄바꿈·들여쓰기를 그대로 살려서 바꿔요.
  // 예) ".a {⏎    height: 33px" 를 ".a { height: 36px" 로 바꾸면 → ".a {⏎    height: 36px"
  // 바꿀 내용에 줄바꿈을 직접 넣었으면 적은 그대로 바꿔요.
  // 앞뒤 단어·기호가 어디에 대응하는지 맞춰 보고, 원래 줄바꿈이 있던 자리에만 넣어요 (단어를 더하거나 빼도 자리가 밀리지 않게).
  function adaptRep(found, r) {
    if (!found.includes('\n') || /[\r\n]/.test(r) || !r.trim()) return r;
    const split = (s) => Array.from(s.trim().matchAll(/(\s*)([\p{L}\p{N}_]+|[^\p{L}\p{N}_\s])/gu), (m) => ({ g: m[1], t: m[2] }));
    const F = split(found), T = split(r);
    const toT = new Map(), toF = new Map(); // 대응하는 자리
    const link = (i, j) => { toT.set(i, j); toF.set(j, i); };
    let i = 0, j = 0, di = 0, dj = 0;
    const swap = () => { // 바뀐 단어 수가 같으면 순서대로 대응
      if (di === dj) for (let k = 0; k < di; k++) link(i - di + k, j - dj + k);
      di = dj = 0;
    };
    diffRaw(F.map((x) => x.t), T.map((x) => x.t)).forEach((op) => {
      const n = op.v.length;
      if (op.t === 'eq') { swap(); for (let k = 0; k < n; k++) link(i++, j++); }
      else if (op.t === 'del') { i += n; di += n; } else { j += n; dj += n; }
    });
    swap();
    const gap = T.map((x) => x.g);
    T.forEach((x, q) => { // 띄어쓰기 개수(들여쓰기 맞춤)도 원래대로
      const f = toF.get(q);
      if (q && f && toF.get(q - 1) === f - 1 && x.g && F[f].g) gap[q] = F[f].g;
    });
    F.forEach((x, f) => {
      if (!f || !x.g.includes('\n')) return;
      // 앞 단어 바로 뒤(L)와 뒤 단어 바로 앞(H) 사이에서, 바꿀 내용에 띄어쓰기가 있는 자리에만
      const L = toT.has(f - 1) ? toT.get(f - 1) + 1 : -1, H = toT.has(f) ? toT.get(f) : -1;
      const lo = L > 0 ? L : H, hi = H > 0 ? H : L;
      if (lo < 1 || lo >= T.length) return;
      let q = lo;
      if (/^[)}\]]$/.test(x.t) && T[hi].g) q = hi; // 닫는 괄호는 그 앞에서 줄바꿈
      else while (q < hi && !T[q].g) q++;
      if (L < 0) while (q > 1 && !T[q].g) q--;
      if (T[q].g || (L > 0 && L === H)) gap[q] = x.g; // 붙여 쓴 글자 사이는 원래 이웃이던 자리만
    });
    return found.match(/^\s*/)[0] + T.map((x, q) => (q ? gap[q] : '') + x.t).join('') + found.match(/\s*$/)[0];
  }
  function findReplace() {
    findRun(false);
    const m = fState.matches[fState.cur];
    if (!m) return;
    const v = fTa().value, r = adaptRep(v.slice(m[0], m[1]), $('fr').value);
    findApply(v.slice(0, m[0]) + r + v.slice(m[1]));
    findRun(true, m[0] + r.length);
  }
  function findReplaceAll() {
    findRun(false);
    const re = findRe($('fq').value, fState.caseSens, true);
    if (!re || !fState.matches.length) return;
    const r = $('fr').value;
    let n = 0;
    findApply(fTa().value.replace(re, (x) => { n++; return adaptRep(x, r); }));
    findRun(false, 0);
    toast('success', `${n.toLocaleString()}곳을 바꿨어요${fState.key === 'orig' ? ' (↶ 로 되돌릴 수 있어요)' : ''}`);
  }
  // 찾기 막대의 버튼을 눌러도 입력칸 포커스(휴대폰 키보드)가 그대로 남게
  $('find').addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); });
  $('findbtn').addEventListener('mousedown', (e) => e.preventDefault());
  $('findbtn').onclick = () => (fState.open ? findClose() : findOpen(false));
  $('fclose').onclick = findClose;
  $('fprev').onclick = () => findMove(-1);
  $('fnext').onclick = () => findMove(1);
  $('frep').onclick = findReplace;
  $('frall').onclick = findReplaceAll;
  $('fcase').onclick = () => {
    fState.caseSens = !fState.caseSens;
    $('fcase').classList.toggle('on', fState.caseSens);
    findRun(true);
  };
  $('frtog').onclick = () => {
    const on = $('find').classList.toggle('rep');
    $('frtog').classList.toggle('on', on);
    if (on) { frFit(); $('fr').focus(); }
  };
  $('fq').addEventListener('input', () => { fState.cur = -1; findRun(true, fTa().selectionStart || 0); });
  $('fq').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); findMove(e.shiftKey ? -1 : 1); }
  });
  // 바꿀 내용 칸: Enter 는 줄바꿈, Ctrl+Enter 는 바꾸기. 내용에 맞춰 칸 높이를 늘려요(최대 5줄)
  $('fr').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing) { e.preventDefault(); findReplace(); }
  });
  const frFit = () => { const t = $('fr'); t.style.height = 'auto'; t.style.height = `${t.scrollHeight + 2}px`; };
  $('fr').addEventListener('input', frFit);
  // 여러 줄을 복사해서 붙여넣어도 한 줄로 (어차피 띄어쓰기·줄바꿈은 무시하고 찾아요)
  $('fq').addEventListener('paste', (e) => {
    const t = e.clipboardData?.getData('text') || '';
    if (!/[\r\n]/.test(t)) return;
    e.preventDefault();
    const el = $('fq');
    el.setRangeText(t.replace(/\s+/g, ' ').trim(), el.selectionStart, el.selectionEnd, 'end');
    el.dispatchEvent(new P.Event('input', { bubbles: true }));
  });
