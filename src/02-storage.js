  /* ---------- 저장소 유틸 ---------- */
  // 입력칸은 줄바꿈을 항상 \n으로 바꾸므로, 프리셋 내용과 비교할 때는 맞춰서 비교
  const norm = (s) => String(s ?? '').replace(/\r\n?/g, '\n');
  const VER_MAX = 20; // 토글마다 보관하는 저장 이력 최대 개수
  let warnedStore = false;
  function lsSet(k, v) {
    try { P.localStorage.setItem(k, v); return true; } catch (e) { return false; }
  }
  function warnStore(e) {
    if (warnedStore) return;
    warnedStore = true;
    const why = !e || e.name === 'QuotaExceededError' ? '브라우저 저장공간이 부족해서' : '브라우저 저장소에 문제가 생겨서';
    toast('warning', `${why} 수정 중인 내용을 보관하지 못했어요. 저장하거나 복사해 두세요`);
  }

  // 큰 데이터(작업 내용, 저장 이력)는 IndexedDB에 보관 (localStorage는 5MB 정도라 큰 파일이면 금방 참)
  // 시작할 때는 작은 목록(meta)만 읽고, 실제 내용은 토글을 열 때 그 토글 것만 읽음
  // IndexedDB를 못 쓰는 환경이면 localStorage로
  // 목록 항목도 토글마다 따로 저장해서(META_PFX + key), 탭을 여러 개 열어도 서로의 목록을 덮어쓰지 않음
  const WS_PFX = 'pdiff:ws:', VER_PFX = 'pdiff:ver:', ASK_PFX = 'pdiff:ask:', REF_PFX = 'pdiff:ref:', META_PFX = '__m:';
  const big = {};  // 읽어온 내용
  let meta = {};   // key → {n: 대략 크기(바이트), t: 마지막 저장 시각, d: 수정 중 여부}
  const unsaved = new Set(); // 아직 저장소에 쓰지 못한 key (이동안은 big의 내용이 최신)
  let useIdb = true;
  let idbP = null;
  function idbOpen() {
    if (!idbP) {
      const p = new Promise((res, rej) => {
        const r = P.indexedDB.open('pdiff', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => {
          const db = r.result;
          // 브라우저가 연결을 끊으면(휴대폰에서 뒤로 보냈을 때 등) 다음에 새로 연결
          db.onclose = () => { if (idbP === p) idbP = null; };
          db.onversionchange = () => { db.close(); if (idbP === p) idbP = null; };
          res(db);
        };
        r.onerror = () => rej(r.error);
      });
      idbP = p;
      p.catch(() => { if (idbP === p) idbP = null; });
    }
    return idbP;
  }
  // 연결이 끊겨서 실패하면 새로 연결해서 한 번 더 시도 (fn은 두 번 실행되어도 되는 것이어야 함)
  async function idbRun(mode, fn, retry = true) {
    const p = idbOpen();
    try {
      const db = await p;
      return await new Promise((res, rej) => {
        const tx = db.transaction('kv', mode);
        const req = fn(tx.objectStore('kv'));
        tx.oncomplete = () => res(req && req.result);
        tx.onerror = () => rej(tx.error);
        tx.onabort = () => rej(tx.error);
      });
    } catch (e) {
      if (idbP === p) idbP = null;
      p.then((db) => db.close()).catch(() => { /* 무시 */ });
      if (!retry || e?.name === 'QuotaExceededError') throw e;
      return idbRun(mode, fn, false);
    }
  }
  const sizeOf = (v) => (typeof v === 'string' ? v.length * 2
    : Array.isArray(v) ? v.reduce((a, x) => a + sizeOf(x), 0)
    : v && typeof v === 'object' ? Object.values(v).reduce((a, x) => a + sizeOf(x), 0) : 8);
  function metaOf(k, v, t = Date.now()) {
    let d = false;
    if (k.startsWith(WS_PFX) && v) d = k === `${WS_PFX}__scratch` ? !!(v.draft || v.input) : v.draft !== norm(v.base);
    return { n: sizeOf(v), t, d };
  }
  const isOurKey = (k) => typeof k === 'string' && [WS_PFX, VER_PFX, ASK_PFX, REF_PFX].some((x) => k.startsWith(x));

  // 저장소에 실제로 있는 것과 목록(meta) 맞추기. 목록에 빠진 것은 내용을 읽어서 채움
  async function metaSync() {
    const range = P.IDBKeyRange.bound(META_PFX, `${META_PFX}\uffff`);
    let keys, mk, mv;
    await idbRun('readonly', (s) => { keys = s.getAllKeys(); mk = s.getAllKeys(range); mv = s.getAll(range); return null; });
    const m = {};
    const data = new Set(keys.result.filter(isOurKey));
    mk.result.forEach((k, i) => { const key = k.slice(META_PFX.length); if (data.has(key)) m[key] = mv.result[i]; });
    const miss = [...data].filter((k) => !m[k]);
    if (miss.length || keys.result.includes('__meta')) {
      await idbRun('readwrite', (s) => {
        miss.forEach((k) => {
          const r = s.get(k);
          r.onsuccess = () => {
            const v = r.result;
            if (v === undefined) return;
            m[k] = metaOf(k, v, Array.isArray(v) && v.length ? v[v.length - 1].t : Date.now());
            s.put(m[k], META_PFX + k);
          };
        });
        s.delete('__meta'); // 예전 버전의 통째 목록
        return null;
      });
    }
    unsaved.forEach((k) => { if (k in meta) m[k] = meta[k]; else delete m[k]; });
    meta = m;
  }

  // big의 지금 내용을 저장소에 쓰기 (내용과 목록 항목을 한 번에)
  function writeKey(k) {
    unsaved.add(k);
    const v = big[k];
    return idbRun('readwrite', (s) => {
      if (big[k]) { s.put(big[k], k); s.put(meta[k], META_PFX + k); } else { s.delete(k); s.delete(META_PFX + k); }
      s.transaction.commit?.(); // 바로 확정해야 새로고침 직전에 쓴 것도 남음
      return null;
    }).then(() => { if (big[k] === v) unsaved.delete(k); warnedStore = false;
      try { P.localStorage.removeItem(k); } catch (e) { /* 무시 */ } // 옮기지 못하고 남아 있던 옛 내용이 다음에 이기지 않게
    });
  }

  const bigLoaded = (async () => {
    const old = [];
    try {
      for (let i = 0; i < P.localStorage.length; i++) { const k = P.localStorage.key(i); if (isOurKey(k)) old.push(k); }
    } catch (e) { /* 무시 */ }
    const lsGet = (k) => JSON.parse(P.localStorage.getItem(k));
    try {
      await metaSync();
    } catch (e) {
      useIdb = false;
      console.warn('[pdiff] IndexedDB를 쓸 수 없어서 localStorage를 사용해요', e);
      meta = {};
      for (const k of old) { try { big[k] = lsGet(k); meta[k] = metaOf(k, big[k]); } catch (_) { /* 무시 */ } }
      return;
    }
    // localStorage에 있는 것(예전 버전, 또는 IndexedDB가 안 되던 때 쓴 것)은 더 최신이므로 옮기고 지우기
    for (const k of old) {
      try {
        let v = lsGet(k);
        if (k.startsWith(VER_PFX)) {
          const had = (await idbRun('readonly', (s) => s.get(k))) || [];
          const seen = new Set();
          v = [...had, ...v].sort((x, y) => x.t - y.t)
            .filter((x) => { const id = `${x.t}\u0000${x.text}`; return !seen.has(id) && seen.add(id); }).slice(-VER_MAX);
        }
        big[k] = v;
        meta[k] = metaOf(k, v);
        await writeKey(k);
        P.localStorage.removeItem(k);
      } catch (e) { /* 이 항목은 그대로 둠 */ }
    }
  })();
  // 다른 탭에서 바뀐 것까지 목록에 반영
  async function metaRefresh() {
    await bigLoaded;
    if (useIdb) try { await metaSync(); } catch (e) { console.warn('[pdiff] 목록을 새로 읽지 못했어요', e); }
  }
  // 필요할 때 그 항목만 읽어오기 (다른 탭에서 바꿨을 수 있어서 매번 새로 읽음). 읽지 못하면 undefined
  async function bigLoad(k) {
    await bigLoaded;
    if (!useIdb || unsaved.has(k)) return big[k] ?? null;
    try {
      const v = (await idbRun('readonly', (s) => s.get(k))) ?? null;
      if (!unsaved.has(k)) big[k] = v;
      return big[k] ?? null;
    } catch (e) {
      console.error('[pdiff] 읽기 실패', e);
      return undefined;
    }
  }
  // 이미 읽어온 것만 (bigLoad 후에 사용)
  const bigGet = (k) => big[k] ?? null;
  // 저장 요청이 받아들여졌으면 true. small: localStorage가 가득 찼을 때 대신 시도할 작은 버전
  function bigSet(k, v, small) {
    big[k] = v;
    meta[k] = metaOf(k, v);
    if (useIdb) {
      writeKey(k).catch((e) => { 
        console.error('[pdiff] 저장 실패', e);
        warnStore(e);
        try { if (big[k] && P.localStorage.getItem(k) !== null) lsSet(k, JSON.stringify(big[k])); } catch (_) { /* 무시 */ }
      });
      return true;
    }
    if (lsSet(k, JSON.stringify(v))) return true;
    if (small !== undefined && lsSet(k, JSON.stringify(small))) { big[k] = small; meta[k] = metaOf(k, small); return true; }
    return false;
  }
  function bigDel(k) {
    delete big[k];
    delete meta[k];
    if (useIdb) writeKey(k).catch((e) => { console.error('[pdiff] 지우기 실패', e); });
    else try { P.localStorage.removeItem(k); } catch (e) { /* 무시 */ }
  }

  // 화면 옵션 (비교 단위, 공백 무시, 목록 필터)
  const OPT_K = 'pdiff:opt';
  const opt = Object.assign({ unit: 'sent', ignoreWs: false, filter: 'all', fold: true, askName: '', askGuide: '', askProfile: '', askMax: 8000, askBooks: [] },
    (() => { try { return JSON.parse(P.localStorage.getItem(OPT_K)) || {}; } catch (e) { return {}; } })());
  const saveOpt = () => lsSet(OPT_K, JSON.stringify(opt));
