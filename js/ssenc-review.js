/* v1.2 (2026-12-03): 행렬 유형 태그 loadZones() 추가 — data/ssenc-zones.json(번호별 Zone·전술 힌트)
   v1.1 (2026-12-02): 서버(GAS, 시트 Reviews 탭) 동기화 추가 — 이 기기에 먼저 저장하고 뒤에서 서버와 합친다(같은 문제는 최근 수정이 이김). 서버가 안 되면 기기 저장만으로 계속 동작.
   v1.0 (2026-12-02): 쎈C 복습 공용 모듈 — review.html·worksheets/player.html·index_mathc1.html이 같이 쓴다.
   복습 간격 규칙, 저장(localStorage ssen_review_<학생ID>), 날짜, 목차(data/ssenc-index.json), ○/✕ 판정, 문제 화면 주소를 한곳에 둔다. */
(function(){
  'use strict';
  const S = {};
  const here = (document.currentScript && document.currentScript.src) || location.href;
  const ROOT = new URL('../', here).href;           // js/ 의 한 단계 위 = 사이트 맨 위

  // ===== 규칙(일) =====
  S.FIRST_DAYS = { ans: 2, sam: 3 };   // 첫 복습: 답지 확인 / 선생님 설명
  S.NEXT_OK_DAYS = 7;                  // 맞았을 때 다음 확인
  S.RETRY_DAYS = 2;                    // 또 틀렸을 때
  S.GRADUATE_STREAK = 2;               // 연속 정답 횟수

  // ===== 학생·저장 =====
  S.session = null;
  try { S.session = JSON.parse(localStorage.getItem('mathapp_session') || 'null'); } catch(e){}
  S.sid = (S.session && S.session.studentId) || 'anon';
  S.key = 'ssen_review_' + S.sid;
  S.SERVER_URL = 'https://script.google.com/macros/s/AKfycbyC6SkzAtNjW0Bh-2mlkybGLQTMGqXxkwr98KhrZX6HwmCqQoNvVKFarRvs5Vhqn2cM/exec';
  const DEL_KEY = 'ssen_review_del_' + S.sid;       // 지운 번호 기록(다른 기기에서도 지우기 위해 서버에 알림)
  const DIRTY_KEY = 'ssen_review_dirty_' + S.sid;   // 서버에 아직 못 올린 변경이 있음
  let ver = 0;                                      // 저장할 때마다 올라감(동기화 중 변경 감지용)

  // 같은 번호가 둘 이상이면 가장 최근 것 하나만 남긴다(복습 중 > 졸업 순으로 우선)
  function dedupe(items){
    const m = {};
    items.forEach(x => {
      if(!x || !x.id) return;
      const c = m[x.id];
      if(!c || (x.updatedAt || 0) > (c.updatedAt || 0) || ((x.updatedAt || 0) === (c.updatedAt || 0) && x.status === 'active' && c.status !== 'active')) m[x.id] = x;
    });
    return Object.keys(m).map(k => m[k]);
  }
  S.load = function(){
    try { const a = JSON.parse(localStorage.getItem(S.key) || '[]'); return Array.isArray(a) ? dedupe(a) : []; } catch(e){ return []; }
  };
  function rawSet(items){ localStorage.setItem(S.key, JSON.stringify(items)); }
  S.save = function(items){
    try { rawSet(items); } catch(e){ return false; }
    ver++;
    try { localStorage.setItem(DIRTY_KEY, '1'); } catch(e){}
    scheduleSync();
    return true;
  };
  S.touch = function(it){ it.updatedAt = Date.now(); return it; };
  function tombs(){ try { const a = JSON.parse(localStorage.getItem(DEL_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch(e){ return []; } }
  function addTomb(id){
    const cut = Date.now() - 30 * 86400000;
    const a = tombs().filter(d => d.id !== id && d.at > cut); a.push({ id: id, at: Date.now() });
    try { localStorage.setItem(DEL_KEY, JSON.stringify(a)); } catch(e){}
  }

  // ===== 서버 동기화 =====
  let timer = null, inflight = false;
  function body(){
    const items = S.load();
    items.forEach(x => { if(!x.updatedAt) x.updatedAt = Date.parse((x.registered || '2026-11-30') + 'T00:00:00') || 1; });
    return JSON.stringify({ action: 'reviewSync', studentId: S.sid, studentName: (S.session && S.session.name) || '', items: items, deleted: tombs() });
  }
  function scheduleSync(){ clearTimeout(timer); timer = setTimeout(function(){ S.sync(); }, 600); }
  S.sync = function(){
    if(S.sid === 'anon' || !S.SERVER_URL) return Promise.resolve(false);
    if(inflight) { scheduleSync(); return Promise.resolve(false); }
    inflight = true;
    const myVer = ver;
    return fetch(S.SERVER_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: body() })
      .then(r => r.json())
      .then(j => {
        if(!j || j.status !== 'ok' || !Array.isArray(j.items)) return false;
        if(myVer !== ver){ scheduleSync(); return false; }      // 보내는 사이 또 바뀜 → 다시 보냄
        try { rawSet(dedupe(j.items)); localStorage.removeItem(DEL_KEY); localStorage.removeItem(DIRTY_KEY); } catch(e){ return false; }
        window.dispatchEvent(new Event('ssenc-review-synced'));
        return true;
      })
      .catch(() => false)
      .then(ok => { inflight = false; return ok; });
  };
  // 페이지를 떠나기 전에 못 올린 변경이 있으면 마지막으로 보낸다
  window.addEventListener('pagehide', function(){
    if(localStorage.getItem(DIRTY_KEY) !== '1' || S.sid === 'anon') return;
    try { fetch(S.SERVER_URL, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: body() }); } catch(e){}
  });
  // 페이지를 열 때 한 번 맞춘다
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function(){ S.sync(); }); else S.sync();

  // ===== 날짜 =====
  S.ymd = function(d){ return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); };
  S.parseYmd = function(s){ const p = s.split('-'); return new Date(+p[0], +p[1]-1, +p[2]); };
  S.addDays = function(s, n){ const d = S.parseYmd(s); d.setDate(d.getDate() + n); return S.ymd(d); };
  S.diffDays = function(a, b){ return Math.round((S.parseYmd(a) - S.parseYmd(b)) / 86400000); };
  S.md = function(s){ const d = S.parseYmd(s); return (d.getMonth()+1) + '/' + d.getDate(); };
  S.todayStr = function(){ return S.ymd(new Date()); };

  // ===== 복습 목록 =====
  // 오늘까지 풀어야 하는 번호(복습일 빠른 순, 같으면 번호순)
  S.dueIds = function(items){
    const t = S.todayStr();
    return (items || S.load()).filter(x => x.status === 'active' && x.due && x.due <= t)
      .sort((a, b) => a.due < b.due ? -1 : a.due > b.due ? 1 : (a.id < b.id ? -1 : 1)).map(x => x.id);
  };
  // 번호들을 등록(이미 복습 중이면 날짜를 새로 잡고, 졸업한 번호는 다시 복습으로). items를 직접 고쳐 돌려준다.
  S.register = function(items, ids, reason, base){
    base = base || S.todayStr();
    const due = S.addDays(base, S.FIRST_DAYS[reason]);
    ids.forEach(id => {
      const it = items.find(x => x.id === id);
      if(it){ it.status = 'active'; delete it.doneAt; it.reason = reason; it.registered = base; it.due = due; it.streak = 0; S.touch(it); }
      else items.push(S.touch({ id: id, reason: reason, registered: base, due: due, streak: 0, tries: 0, wrongs: 0, status: 'active', history: [] }));
    });
    return items;
  };
  S.unregister = function(items, id){ addTomb(id); return items.filter(x => x.id !== id); };
  // ○/✕ 기록. 결과 {kind:'grad'|'next'|'retry', due} (없으면 null)
  S.judge = function(items, id, ok){
    const it = items.find(x => x.id === id && x.status === 'active');
    if(!it) return null;
    const t = S.todayStr();
    it.tries = (it.tries || 0) + 1;
    (it.history = it.history || []).push({ date: t, result: ok ? 'o' : 'x' });
    S.touch(it);
    if(ok){
      it.streak = (it.streak || 0) + 1;
      if(it.streak >= S.GRADUATE_STREAK){ it.status = 'done'; it.doneAt = t; it.due = null; return { kind: 'grad', due: null }; }
      it.due = S.addDays(t, S.NEXT_OK_DAYS); return { kind: 'next', due: it.due };
    }
    it.wrongs = (it.wrongs || 0) + 1; it.streak = 0; it.due = S.addDays(t, S.RETRY_DAYS);
    return { kind: 'retry', due: it.due };
  };
  // 졸업한 번호를 다시 복습으로 돌린다(오늘부터 RETRY_DAYS 뒤)
  S.restore = function(items, id){
    const it = items.find(x => x.id === id);
    if(!it) return null;
    it.status = 'active'; it.streak = 0; it.due = S.addDays(S.todayStr(), S.RETRY_DAYS); delete it.doneAt; S.touch(it);
    return it;
  };
  // 홈 화면용 요약
  S.summary = function(){
    const items = S.load(), t = S.todayStr();
    const act = items.filter(x => x.status === 'active');
    const due = act.filter(x => x.due && x.due <= t);
    return { total: act.length, due: S.dueIds(items), late: due.filter(x => x.due < t).length };
  };

  // ===== 목차 (data/ssenc-index.json) =====
  S.diffLv = function(d){ return d === 'high' || d === 'top' ? 3 : d === 'midhigh' ? 2 : 1; };
  S.loadIndex = function(){
    return fetch(ROOT + 'data/ssenc-index.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(j => {
      if(!j || !j.sets) return null;
      const out = { sets: j.sets, setOf: {}, diff: {}, nums: {} };
      j.sets.forEach(u => { out.nums[u.id] = new Set(u.p.map(x => x[0])); u.p.forEach(x => { out.diff[x[0]] = S.diffLv(x[1]); out.setOf[x[0]] = u.id; }); });
      return out;
    }).catch(() => null);
  };

  // ===== 유형 태그 (data/ssenc-zones.json, 지금은 행렬 1300~1316만) =====
  let zonesP = null;
  S.loadZones = function(){
    if(zonesP) return zonesP;
    zonesP = fetch(ROOT + 'data/ssenc-zones.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(j => {
      if(!j || !j.zones || !j.p) return null;
      return { meta: j.zones, p: j.p, keys: Object.keys(j.zones), of: id => (j.p[id] && j.p[id].z) || [], hint: id => (j.p[id] && j.p[id].hint) || '' };
    }).catch(() => null);
    return zonesP;
  };
  S.zoneTag = function(Z, k){
    const m = Z.meta[k]; if(!m) return '';
    return '<span class="ztag" style="background:' + m.bg + ';color:' + m.fg + ';">' + m.full.replace(/&/g,'&amp;').replace(/</g,'&lt;') + '</span>';
  };

  // ===== 주소 =====
  S.playerUrl = function(setId, id, rv){
    return ROOT + 'worksheets/player.html?set=' + encodeURIComponent(setId) + '&start=' + encodeURIComponent(parseInt(id, 10)) + (rv ? '&rv=1' : '');
  };
  S.reviewUrl = ROOT + 'review.html';

  window.SsenReview = S;
})();
