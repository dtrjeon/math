/* v1.0 (2026-12-02): 쎈C 복습 공용 모듈 — review.html·worksheets/player.html·index_mathc1.html이 같이 쓴다.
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
  S.load = function(){
    try { const a = JSON.parse(localStorage.getItem(S.key) || '[]'); return Array.isArray(a) ? a : []; } catch(e){ return []; }
  };
  S.save = function(items){
    try { localStorage.setItem(S.key, JSON.stringify(items)); return true; } catch(e){ return false; }
  };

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
  // 번호들을 등록(이미 복습 중이면 날짜를 새로 잡음). items를 직접 고쳐 돌려준다.
  S.register = function(items, ids, reason, base){
    base = base || S.todayStr();
    const due = S.addDays(base, S.FIRST_DAYS[reason]);
    ids.forEach(id => {
      const it = items.find(x => x.id === id && x.status === 'active');
      if(it){ it.reason = reason; it.registered = base; it.due = due; it.streak = 0; }
      else items.push({ id: id, reason: reason, registered: base, due: due, streak: 0, tries: 0, wrongs: 0, status: 'active', history: [] });
    });
    return items;
  };
  S.unregister = function(items, id){ return items.filter(x => !(x.id === id && x.status === 'active')); };
  // ○/✕ 기록. 결과 {kind:'grad'|'next'|'retry', due} (없으면 null)
  S.judge = function(items, id, ok){
    const it = items.find(x => x.id === id && x.status === 'active');
    if(!it) return null;
    const t = S.todayStr();
    it.tries = (it.tries || 0) + 1;
    (it.history = it.history || []).push({ date: t, result: ok ? 'o' : 'x' });
    if(ok){
      it.streak = (it.streak || 0) + 1;
      if(it.streak >= S.GRADUATE_STREAK){ it.status = 'done'; it.doneAt = t; it.due = null; return { kind: 'grad', due: null }; }
      it.due = S.addDays(t, S.NEXT_OK_DAYS); return { kind: 'next', due: it.due };
    }
    it.wrongs = (it.wrongs || 0) + 1; it.streak = 0; it.due = S.addDays(t, S.RETRY_DAYS);
    return { kind: 'retry', due: it.due };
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

  // ===== 주소 =====
  S.playerUrl = function(setId, id, rv){
    return ROOT + 'worksheets/player.html?set=' + encodeURIComponent(setId) + '&start=' + encodeURIComponent(parseInt(id, 10)) + (rv ? '&rv=1' : '');
  };
  S.reviewUrl = ROOT + 'review.html';

  window.SsenReview = S;
})();
