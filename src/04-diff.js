  /* ---------- 유틸 ---------- */
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function toast(type, msg) {
    try { (P.toastr || window.toastr)[type](msg); } catch (e) { console.log('[pdiff]', msg); }
  }
  const unitWord = () => (opt.unit === 'line' ? '줄' : '문장');

  // 양쪽에 딱 한 번씩만 나오는 토큰끼리 짝지어(순서가 맞는 것만) 기준점으로 삼기 (patience 방식)
  function uniqueAnchors(X, Y) {
    const ua = new Map(), ub = new Map();
    X.forEach((x, i) => ua.set(x, ua.has(x) ? -1 : i));
    Y.forEach((y, j) => ub.set(y, ub.has(y) ? -1 : j));
    const pairs = [];
    X.forEach((x, i) => {
      if (ua.get(x) !== i) return;
      const j = ub.get(x);
      if (j !== undefined && j >= 0) pairs.push([i, j]);
    });
    // j가 증가하는 가장 긴 순서 (LIS)
    const tails = [], prev = new Array(pairs.length);
    pairs.forEach((p, k) => {
      let lo = 0, hi = tails.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (pairs[tails[mid]][1] < p[1]) lo = mid + 1; else hi = mid; }
      prev[k] = lo > 0 ? tails[lo - 1] : -1;
      tails[lo] = k;
    });
    const res = [];
    for (let k = tails.length ? tails[tails.length - 1] : -1; k >= 0; k = prev[k]) res.push(pairs[k]);
    return res.reverse();
  }

  // diff. 입력: 토큰 배열. 반환: [{t:'eq'|'add'|'del', v:[토큰...]}]
  // 앞뒤 공통 부분을 잘라내고 LCS. 남은 부분이 너무 크면(limit) 기준점으로 잘게 나눠서 다시 (큰 파일 대응)
  function diffRaw(a, b, limit = 16_000_000) {
    const out = [];
    const push = (t, v) => {
      const last = out[out.length - 1];
      if (last && last.t === t) last.v.push(v); else out.push({ t, v: [v] });
    };
    const rec = (A0, B0) => {
      let s = 0;
      while (s < A0.length && s < B0.length && A0[s] === B0[s]) s++;
      let ea = A0.length, eb = B0.length;
      while (ea > s && eb > s && A0[ea - 1] === B0[eb - 1]) { ea--; eb--; }
      for (let k = 0; k < s; k++) push('eq', A0[k]);
      const A = A0.slice(s, ea), B = B0.slice(s, eb);
      const n = A.length, m = B.length;
      if (n && m && n * m <= limit) {
        const w = m + 1;
        const L = new Uint16Array((n + 1) * w);
        for (let i = n - 1; i >= 0; i--)
          for (let j = m - 1; j >= 0; j--)
            L[i * w + j] = A[i] === B[j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1]);
        let i = 0, j = 0;
        while (i < n && j < m) {
          if (A[i] === B[j]) { push('eq', A[i]); i++; j++; }
          else if (L[(i + 1) * w + j] >= L[i * w + j + 1]) { push('del', A[i]); i++; }
          else { push('add', B[j]); j++; }
        }
        while (i < n) push('del', A[i++]);
        while (j < m) push('add', B[j++]);
      } else {
        const anchors = n && m ? uniqueAnchors(A, B) : [];
        if (!anchors.length) {
          A.forEach((x) => push('del', x));
          B.forEach((x) => push('add', x));
        } else {
          let pi = 0, pj = 0;
          for (const [i, j] of anchors) {
            rec(A.slice(pi, i), B.slice(pj, j));
            push('eq', A[i]);
            pi = i + 1;
            pj = j + 1;
          }
          rec(A.slice(pi), B.slice(pj));
        }
      }
      for (let k = ea; k < A0.length; k++) push('eq', A0[k]);
    };
    rec(a, b);
    return out;
  }

  /* ---------- 바뀐 부분 안의 형광펜: 단어 단위 ---------- */
  // 단어 가운데가 바뀌면 단어 통째로, 앞/뒤(접두사·접미사·복수형·조사)만 바뀌면 그 글자만
  // 같은 구절이 다른 위치로 옮겨진 경우는 '이동'(파랑)으로 따로 표시
  const WORD_RE = /[\p{L}\p{N}_]+(?:['’][\p{L}\p{N}_]+)*|\s+|[^\p{L}\p{N}_\s]/gu;
  const isWord = (v) => /[\p{L}\p{N}]/u.test(v);

  // 한 단어가 다른 한 단어로 바뀌었을 때: 앞이나 뒤만 다르면 그 부분만 나눠서 반환, 아니면 null
  function affixSplit(a, b) {
    const A = Array.from(a), B = Array.from(b);
    const min = Math.min(A.length, B.length), max = Math.max(A.length, B.length);
    let p = 0;
    while (p < min && A[p] === B[p]) p++;
    let s = 0;
    while (s < min - p && A[A.length - 1 - s] === B[B.length - 1 - s]) s++;
    if (p && s) return null; // 가운데가 바뀜 → 단어 통째로
    const need = Math.max(/^[\x00-\x7f]*$/.test(a + b) ? 3 : 2, Math.ceil(max / 2));
    if (Math.max(p, s) < need) return null; // 공통 부분이 너무 짧으면 다른 단어로 봄
    const cut = (X) => (p
      ? [{ v: X.slice(0, p).join(''), m: 'eq' }, { v: X.slice(p).join(''), m: 'ch' }]
      : [{ v: X.slice(0, X.length - s).join(''), m: 'ch' }, { v: X.slice(X.length - s).join(''), m: 'eq' }]
    ).filter((x) => x.v);
    return [cut(A), cut(B)];
  }

  // 반환: {o: 바뀌기 전 HTML, n: 바뀐 후 HTML}
  function wordDiff(o, n) {
    const A = o.match(WORD_RE) || [], B = n.match(WORD_RE) || [];
    const ops = diffRaw(A, B, 4_000_000);
    const oldT = [], newT = [], blocks = [];
    let blk = null;
    ops.forEach((op, i) => {
      // 변경 사이에 낀 공백/문장부호만의 '일치'는 변경에 합쳐서 형광펜이 잘게 쪼개지지 않게
      const glue = op.t === 'eq' && i > 0 && i < ops.length - 1 && !op.v.some(isWord);
      if (op.t === 'eq' && !glue) {
        blk = null;
        op.v.forEach((v) => { oldT.push({ v, m: 'eq' }); newT.push({ v, m: 'eq' }); });
        return;
      }
      if (!blk) { blk = { o: [], n: [], g: `b${blocks.length}`, os: oldT.length, ns: newT.length }; blocks.push(blk); }
      const g = blk.g;
      if (op.t !== 'add') op.v.forEach((v) => { blk.o.push(oldT.length); oldT.push({ v, m: 'ch', g }); });
      if (op.t !== 'del') op.v.forEach((v) => { blk.n.push(newT.length); newT.push({ v, m: 'ch', g }); });
    });

    // 이동 찾기: 한쪽에서 사라진 구절(2단어 이상, 또는 8글자 이상 한 단어)이 다른 쪽 변경 안에 그대로 있으면
    const words = (T, idx) => idx.filter((i) => T[i].m === 'ch' && isWord(T[i].v));
    let movN = 0;
    const findMoves = (ST, sBlocks, DT, dBlocks) => {
      const lists = dBlocks.map((db) => words(DT, db)), idx = new Map();
      lists.forEach((dw, bi) => dw.forEach((i) => {
        const v = DT[i].v, l = idx.get(v);
        if (!l) idx.set(v, [bi]); else if (l[l.length - 1] !== bi) l.push(bi);
      }));
      sBlocks.forEach((sIdx) => {
        const sw = words(ST, sIdx);
        if (!sw.length || (sw.length < 2 && Array.from(ST[sw[0]].v).length < 8)) return;
        const key = sw.map((i) => ST[i].v);
        for (const bi of idx.get(key[0]) || []) {
          const dw = lists[bi];
          for (let s = 0; s + key.length <= dw.length; s++) {
            if (!key.every((k, q) => DT[dw[s + q]].v === k)) continue;
            const g = `m${movN++}`;
            for (let i = sw[0]; i <= sw[sw.length - 1]; i++) Object.assign(ST[i], { m: 'mov', g });
            for (let i = dw[s]; i <= dw[s + key.length - 1]; i++) Object.assign(DT[i], { m: 'mov', g });
            lists[bi] = words(DT, dBlocks[bi]);
            return;
          }
        }
      });
    };
    const bo = blocks.map((x) => x.o), bn = blocks.map((x) => x.n);
    findMoves(oldT, bo, newT, bn);
    findMoves(newT, bn, oldT, bo);

    // 한 단어 ↔ 한 단어로 바뀐 곳은 접두사/접미사만 다른지 확인
    blocks.forEach((b) => {
      const ow = words(oldT, b.o), nw = words(newT, b.n);
      if (ow.length !== 1 || nw.length !== 1) return;
      const sp = affixSplit(oldT[ow[0]].v, newT[nw[0]].v);
      if (sp) { oldT[ow[0]].parts = sp[0]; newT[nw[0]].parts = sp[1]; }
    });

    // 한쪽에만 있는 변경(순수 추가/삭제)은 반대쪽의 같은 위치에 숨은 표시(^)를 넣어둠 → 누르면 "여기" 표시
    const oc = {}, nc = {};
    const hasCh = (T, idx) => idx.some((i) => T[i].m === 'ch' && (!T[i].parts || T[i].parts.some((x) => x.m === 'ch')));
    const at = (T, idx, U, udx, dflt) => {
      const i = idx.find((k) => T[k].parts), j = udx.find((k) => U[k].parts);
      return i === undefined ? dflt : i + (U[j].parts[0].m === 'eq' ? 1 : 0);
    };
    blocks.forEach((b) => {
      const ho = hasCh(oldT, b.o), hn = hasCh(newT, b.n);
      if (hn && !ho) { const k = at(oldT, b.o, newT, b.n, b.os); (oc[k] = oc[k] || []).push(b.g); }
      if (ho && !hn) { const k = at(newT, b.n, oldT, b.o, b.ns); (nc[k] = nc[k] || []).push(b.g); }
    });

    const html = (T, cls, carets, caretCls, caretLbl, movLbl) => {
      let out = '', buf = '', m = null, g = null;
      const seen = new Set();
      const flush = () => {
        if (!buf) return;
        if (m === 'eq') out += esc(buf);
        else {
          const lbl = m === 'mov' && !seen.has(g) ? ` data-l="${movLbl}"` : '';
          seen.add(g);
          out += `<mark class="${ID}-${m === 'mov' ? 'mov' : cls}" data-g="${g}"${lbl}>${esc(buf)}</mark>`;
        }
        buf = '';
      };
      const caretAt = (i) => {
        if (!carets[i]) return;
        flush();
        m = null;
        carets[i].forEach((cg) => { out += `<span class="${ID}-ins ${caretCls}" data-g="${cg}" data-l="${caretLbl}"></span>`; });
      };
      T.forEach((t, i) => {
        caretAt(i);
        (t.parts || [t]).forEach((x) => {
          const xg = x.m === 'eq' ? null : t.g;
          if (x.m !== m || xg !== g) { flush(); m = x.m; g = xg; }
          buf += x.v;
        });
      });
      caretAt(T.length);
      flush();
      return out;
    };
    return {
      o: html(oldT, 'rm', oc, 'add', '＋ 여기에 추가', '원래 위치'),
      n: html(newT, 'grn', nc, 'del', '－ 여기서 빠짐', '옮겨온 위치'),
    };
  }

  // 토큰 나누기. 줄바꿈은 항상 별도 구분자(비교에서 제외), 줄 안은 문장 단위 또는 줄 통째로
  // 반환: [{s, e, k}]  s/e = 원문에서의 위치, k = 비교용 키 (null이면 비교에서 제외)
  const SENT_RE = /[^.!?。！？]+[.!?。！？]*["'”’』」)\]]*[ \t]*|[.!?。！？]+["'”’』」)\]]*[ \t]*/g;
  const CODE_RE = /[^;{}]+[;{}]*|[;{}]+/g;
  const LONG_LINE = 500;
  function tokenize(text, unit, ignoreWs) {
    const toks = [];
    let pos = 0;
    text.split('\n').forEach((line, li) => {
      if (li > 0) { toks.push({ s: pos, e: pos + 1, k: null }); pos += 1; }
      // 줄 단위라도 아주 긴 줄(압축된 코드 등)은 ; { } 기준으로 잘게 나눠서 비교
      const pieces = unit === 'line' ? (line.length > LONG_LINE ? line.match(CODE_RE) : [line])
        : !line ? [line] : line.match(SENT_RE);
      for (const piece of pieces) {
        let k;
        if (ignoreWs) k = piece.replace(/\s+/g, ' ').trim() || null;
        else k = unit === 'line' ? piece : (piece.trim() || piece);
        toks.push({ s: pos, e: pos + piece.length, k });
        pos += piece.length;
      }
    });
    return toks;
  }

  // 바뀐 곳(hunk) 계산: 일치하는 토큰 사이의 틈마다 하나
  // hunk = {s, e, old, nw, dels, adds}  → 지금 내용 a의 [s, e) 구간을 nw로 바꾸면 그 부분이 적용됨
  function computeHunks(a, b, unit = opt.unit, ignoreWs = opt.ignoreWs) {
    const TA = tokenize(a, unit, ignoreWs), TB = tokenize(b, unit, ignoreWs);
    const ia = [], ib = [];
    TA.forEach((t, i) => { if (t.k !== null) ia.push(i); });
    TB.forEach((t, i) => { if (t.k !== null) ib.push(i); });
    const ops = diffRaw(ia.map((i) => TA[i].k), ib.map((i) => TB[i].k));
    const pairs = [], added = [], removed = [];
    let x = 0, y = 0;
    for (const op of ops) {
      for (let c = 0; c < op.v.length; c++) {
        if (op.t === 'eq') { pairs.push([ia[x], ib[y]]); x++; y++; }
        else if (op.t === 'del') { const t = TA[ia[x++]]; removed.push(a.slice(t.s, t.e).trim()); }
        else { const t = TB[ib[y++]]; added.push(b.slice(t.s, t.e).trim()); }
      }
    }
    const hunks = [];
    let pa = -1, pb = -1;
    const gap = (na, nb) => {
      let dels = 0, adds = 0;
      for (let i = pa + 1; i < na; i++) if (TA[i].k !== null) dels++;
      for (let j = pb + 1; j < nb; j++) if (TB[j].k !== null) adds++;
      if (!dels && !adds) return;
      let s = pa < 0 ? 0 : TA[pa].e, bs = pb < 0 ? 0 : TB[pb].e;
      const e = na >= TA.length ? a.length : TA[na].s;
      let ca = 0, cb = 0; // 앞 문장에서 끌어온 줄 끝 공백 길이 (화면에는 빼고 표시)
      if (pa >= 0) {
        const wa = a.slice(TA[pa].s, s).match(/\s*$/)[0], wb = b.slice(TB[pb].s, bs).match(/\s*$/)[0];
        if (wa !== wb) { ca = wa.length; cb = wb.length; s -= ca; bs -= cb; }
      }
      const be = nb >= TB.length ? b.length : TB[nb].s;
      hunks.push({ s, e, bs, be, old: a.slice(s, e), nw: b.slice(bs, be), ca, cb, ctx: `${b.slice(Math.max(0, bs - 40), bs)}\u0001${b.slice(be, be + 40)}`, dels, adds });
    };
    for (const [i, j] of pairs) { gap(i, j); pa = i; pb = j; }
    gap(TA.length, TB.length);
    return { hunks, added: added.filter(Boolean), removed: removed.filter(Boolean) };
  }

  const disp = (s) => s.replace(/^\n+|\n+$/g, '');

  // 차이 표시 HTML: 바뀐 부분은 붉게, 바로 아래 라운드 박스에 새 내용(바뀐 글자는 연한 초록)
  const hunkKey = (h) => `${h.old}\u0000${h.nw}\u0000${h.ctx}`;
  const FOLD_KEEP = 2; // 접을 때 바뀐 곳 앞뒤로 남겨두는 줄 수

  // 바뀌지 않은 부분: 길면 바뀐 곳 바로 앞뒤 몇 줄만 남기고 접기
  function eqHtml(s, isFirst, isLast) {
    const t = disp(s);
    if (!t) return '';
    const plain = (x) => { const y = disp(x); return y ? `<div class="${ID}-plain">${esc(y)}</div>` : ''; };
    if (!opt.fold) return plain(t);
    const CAP = 160; // 남겨두는 앞뒤 문맥은 줄 수와 상관없이 최대 이 글자 수까지 (아주 긴 줄 대비)
    let h = 0, tl = t.length;
    if (!isFirst) {
      let p = -1;
      for (let k = 0; k < FOLD_KEEP; k++) { const q = t.indexOf('\n', p + 1); if (q < 0) { p = t.length; break; } p = q; }
      h = Math.min(p, CAP);
    }
    if (!isLast) {
      let p = t.length;
      for (let k = 0; k < FOLD_KEEP; k++) { const q = t.lastIndexOf('\n', p - 1); if (q < 0) { p = -1; break; } p = q; }
      tl = Math.max(p + 1, t.length - CAP);
    }
    if (h >= tl) return plain(t);
    const mid = disp(t.slice(h, tl));
    const ml = mid.split('\n').length;
    if (ml <= 2 && mid.length < 200) return plain(t);
    const what = ml >= 3 ? `${ml.toLocaleString()}줄` : `${Array.from(mid).length.toLocaleString()}자`;
    return plain(t.slice(0, h))
      + `<div class="${ID}-fold"><span class="${ID}-foldbar">··· 같은 내용 ${what} 접힘 · 눌러서 펼치기 ···</span>`
      + `<div class="${ID}-plain ${ID}-foldtxt">${esc(mid)}</div></div>`
      + plain(t.slice(tl));
  }

  // withApply: 적용/수정/건너뛰기 버튼까지 그리기 (비교 화면용)
  function renderSegments(a, hunks, withApply) {
    let html = '', cur = 0;
    const empty = `<span class="${ID}-ph">(빈 줄)</span>`;
    hunks.forEach((h, i) => {
      html += eqHtml(a.slice(cur, h.s + h.ca), i === 0, false);
      if (withApply && skipped.has(hunkKey(h))) {
        const peek = disp(h.nw).replace(/\s+/g, ' ').trim() || disp(h.old).replace(/\s+/g, ' ').trim();
        html += `<div class="${ID}-hunk skipped" data-h="${i}"><div class="${ID}-skipline" title="눌러서 다시 보기">⤼ 건너뜀 · ${esc(peek.slice(0, 40))}${peek.length > 40 ? '…' : ''}</div></div>`;
        cur = h.e;
        return;
      }
      const o = disp(h.old.slice(h.ca)), n = disp(h.nw.slice(h.cb));
      const wd = h.dels && h.adds && o && n ? wordDiff(o, n) : null;
      let inner = '';
      if (h.dels) {
        inner += `<div class="${ID}-old">` + (!o ? empty : wd ? wd.o : `<mark class="${ID}-rm">${esc(o)}</mark>`) + '</div>';
      }
      if (h.adds) {
        inner += `<div class="${ID}-newbox">` + (!n ? empty : wd ? wd.n : `<mark class="${ID}-grn">${esc(n)}</mark>`) + '</div>';
      }
      const btn = withApply ? `<div class="${ID}-hbtns">`
        + `<button class="${ID}-apply ${ID}-btn menu_button" data-h="${i}" title="이 부분만 편집칸에 적용">적용</button>`
        + `<button class="${ID}-hed ${ID}-btn menu_button" data-h="${i}" title="고쳐서 적용">수정</button>`
        + `<button class="${ID}-hskip ${ID}-btn menu_button" data-h="${i}" title="적용하지 않고 넘어가기">건너뛰기</button></div>` : '';
      html += `<div class="${ID}-hunk${withApply ? ' ap' : ''}" data-h="${i}">${inner}${btn}</div>`;
      cur = h.e;
    });
    html += eqHtml(a.slice(cur), !hunks.length, true);
    return html;
  }

  // 모달(저장 확인, 이력 미리보기)용: a → b 로 바뀌는 부분
  function renderResult(a, b) {
    if (a === b) return '(차이 없음)';
    const { hunks } = computeHunks(a, b);
    return hunks.length ? renderSegments(a, hunks, false) : '(공백/줄바꿈 차이만 있어요)';
  }
