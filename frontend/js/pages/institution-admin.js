/* ---- 기관용 관리자 페이지 (/institution/admin) ----
   선생님 화면(/institution/app, institution-app.js)과 별개의 화면. 기관용 최초 관리자(서버 설정의 이메일)만 들어올 수 있고,
   구글 로그인 + 6자리 관리자 코드를 확인해야 열린다. 권한은 서버(/api/inst/admin/…)가 다시 확인한다.
     · 승인 요청: 새 선생님이 구글로 처음 로그인하면 '승인 대기'로 등록되어 여기에 나타난다 (화면을 켜 두면 20초마다 새로 확인)
     · 선생님 · 기관: 전체 목록 · 사용 중지 · 다시 승인
     · 관리자 코드: 변경 */
var IAD = { tab: 'requests', list: null, sig: '', seen: null, timer: null, seq: 0 };
var IAD_TABS = [
  { k: 'requests', ic: 'flag', c: '#F59E0B', t: '승인 요청', d: '새 선생님이 구글로 로그인하면 여기에 요청이 올라와요. 승인해야 기관을 만들고 학생을 등록할 수 있어요.' },
  { k: 'teachers', ic: 'users', c: '#6366F1', t: '선생님 · 기관', d: '가입한 선생님과 기관, 학생 수를 한눈에 봐요.' },
  { k: 'code', ic: 'spark', c: '#14B8A6', t: '관리자 코드', d: '관리자 페이지를 열 때 입력하는 6자리 코드를 바꿔요.' }
];
function iadActive(){ var v = document.getElementById('instadmin'); return !!(v && v.classList.contains('active')); }
function iadMsg(text){ var m = document.getElementById('iadMain'); if(m) m.innerHTML = '<div class="ia-wrap"><p class="ia-hint">' + instaEsc(text) + '</p></div>'; }
function iadPending(){ return (IAD.list || []).filter(function(t){ return t.status === 'pending'; }); }
function iadWhen(iso){ return iso ? new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'; }

async function iadEnter(){
  window.scrollTo(0, 0);
  if(!IAD.timer) IAD.timer = setInterval(iadPoll, 20000);
  if(!instUser){
    iadMsg('불러오는 중…');
    try { instUser = await instFetch('/me'); } catch(e){ if(instToken) iadMsg(e.message); return; }
  }
  if(!iadActive()) return;
  if(!instUser.is_admin){ pushToast('🔒', '관리자만 들어갈 수 있어요', '기관용 관리자 계정으로 로그인해야 해요.'); instGoReplace('instapp'); return; }
  var u = document.getElementById('iadUser'); if(u) u.textContent = instUser.name || '';
  iadLoad();
}
function iadLeave(){ if(IAD.timer){ clearInterval(IAD.timer); IAD.timer = null; } }
function iadReset(){ IAD.tab = 'requests'; IAD.list = null; IAD.sig = ''; IAD.seen = null; IAD.seq++; var m = document.getElementById('iadMain'); if(m) m.innerHTML = ''; }

/* 코드 확인 상태를 보고: 코드 화면 또는 관리자 화면을 그린다 */
async function iadLoad(){
  var m = document.getElementById('iadMain'); if(!m || !iadActive()) return;
  var seq = ++IAD.seq;
  try {
    var st = await instFetch('/admin/gate/status');
    if(seq !== IAD.seq || !iadActive()) return;
    if(!st.verified){ IA_GATE = ''; IAD.list = null; IAD.sig = ''; instaGate(m, st); return; }
    var list = (await instFetch('/admin/teachers')).teachers;
    if(seq !== IAD.seq || !iadActive()) return;
    iadData(list); iadBuild();
  } catch(e){ if(seq === IAD.seq && instToken && !/^관리자 코드/.test(e.message || '')) iadMsg(e.message); }
}
/* 새로 받은 목록을 반영한다. 처음 받은 뒤에 새 승인 요청이 생기면 알려 준다. 돌려주는 값: 바뀌었는지 */
function iadData(list){
  var sig = JSON.stringify(list.map(function(t){ return [t.id, t.status, t.name, t.students, t.org && t.org.code]; }));
  var ids = list.filter(function(t){ return t.status === 'pending'; }).map(function(t){ return t.id; });
  if(IAD.seen){
    var fresh = list.filter(function(t){ return t.status === 'pending' && IAD.seen.indexOf(t.id) < 0; });
    if(fresh.length) pushToast('🔔', '새 승인 요청 ' + fresh.length + '건', fresh.map(function(t){ return t.name; }).join(', '));
  }
  IAD.seen = (IAD.seen || []).concat(ids.filter(function(i){ return (IAD.seen || []).indexOf(i) < 0; }));
  IAD.list = list;
  var changed = sig !== IAD.sig; IAD.sig = sig; return changed;
}
async function iadPoll(){
  if(!iadActive() || !instToken || !IA_GATE || !IAD.list || document.hidden) return;
  var seq = IAD.seq;
  try {
    var list = (await instFetch('/admin/teachers')).teachers;
    if(seq !== IAD.seq || !iadActive() || !IAD.list) return;
    if(iadData(list)){ iadSummary(); if(IAD.tab !== 'code') iadShow(IAD.tab); }          // 코드 바꾸기 입력 중에는 입력칸을 다시 그리지 않는다
  } catch(e){}
}
async function iadRefresh(btn){
  if(btn) btn.disabled = true;
  await iadLoad();
  if(btn) btn.disabled = false;
}
function iadLock(){ IA_GATE = ''; iadLoad(); }

function iadBuild(){
  var m = document.getElementById('iadMain'); if(!m) return;
  m.innerHTML =
    '<div class="ia-wrap">' +
      '<div class="ia-hello"><div><span class="view-eyebrow">Institution Admin</span><h2>기관용 관리자 페이지</h2><p class="sub">선생님 승인 요청과 기관 현황을 관리해요.</p></div>' +
      '<div class="iad-tools"><button type="button" class="btn ghost ia-btn" onclick="iadRefresh(this)">새로고침</button><button type="button" class="btn ghost ia-btn" onclick="iadLock()">🔒 잠그기</button></div></div>' +
      '<div class="ia-stats iad-stats" id="iadStats"></div>' +
      '<div class="ia-body"><nav class="ia-nav" id="iadNav" aria-label="관리자 메뉴"><div class="ia-g"><span class="ia-gh">관리</span>' +
        IAD_TABS.map(function(t){ return '<button type="button" data-k="' + t.k + '" onclick="iadShow(\'' + t.k + '\')">' + hbIco(t.ic, t.c) + '<span>' + t.t + '</span>' + (t.k === 'requests' ? '<i class="iad-badge" id="iadBadge" hidden></i>' : '') + '</button>'; }).join('') +
      '</div></nav><section class="ia-panel card" id="iadPanel"></section></div>' +
    '</div>';
  iadSummary(); iadShow(IAD.tab);
}
function iadSummary(){
  var list = IAD.list || [], pend = iadPending().length;
  var ok = list.filter(function(t){ return t.status === 'approved'; }).length;
  var orgs = list.filter(function(t){ return t.org; });
  var stu = orgs.reduce(function(n, t){ return n + (t.students || 0); }, 0);
  var box = document.getElementById('iadStats');
  if(box) box.innerHTML = [['승인 대기', pend], ['승인된 선생님', ok], ['기관', orgs.length], ['학생', stu]].map(function(s, i){ return '<div' + (i === 0 && s[1] ? ' class="warn"' : '') + '><small>' + s[0] + '</small><b>' + s[1] + '</b></div>'; }).join('');
  var b = document.getElementById('iadBadge'); if(b){ b.textContent = pend; b.hidden = !pend; }
}
function iadShow(k){
  var t = IAD_TABS.filter(function(x){ return x.k === k; })[0] || IAD_TABS[0]; IAD.tab = t.k;
  document.querySelectorAll('#iadNav button').forEach(function(b){ b.classList.toggle('on', b.dataset.k === t.k); });
  var p = document.getElementById('iadPanel'); if(!p) return;
  p.innerHTML = '<div class="ia-ph">' + hbIco(t.ic, t.c, true) + '<div><h3>' + t.t + '</h3><p>' + t.d + '</p></div></div><div class="ia-frame" id="iadBody"></div>';
  var body = document.getElementById('iadBody');
  if(t.k === 'requests') body.innerHTML = iadRequests();
  else if(t.k === 'teachers') body.innerHTML = iadTeachers();
  else body.appendChild(instaCodePanel());
}
function iadRequests(){
  var pend = iadPending();
  if(!pend.length) return '<div class="iad-empty"><b>새 승인 요청이 없어요</b><p class="ia-hint">선생님이 기관용에서 구글로 처음 로그인하면 여기에 나타나요. 이 화면을 켜 두면 자동으로 새로 확인해요.</p></div>';
  return pend.map(function(t){
    return '<div class="iad-req"><div class="iad-who"><b>' + instaEsc(t.name) + '</b><span>' + instaEsc(t.email || '') + '</span><small>요청 ' + instaEsc(iadWhen(t.created_at)) + '</small></div>' +
      '<div class="iad-req-a"><button type="button" class="btn primary ia-btn" onclick="iadSetStatus(' + t.id + ',\'approved\', this)">승인</button><button type="button" class="btn ghost ia-btn" onclick="iadSetStatus(' + t.id + ',\'rejected\', this)">거절</button></div></div>';
  }).join('');
}
function iadTeachers(){
  var list = IAD.list || [], label = { pending: '승인 대기', approved: '승인됨', rejected: '거절됨' };
  return '<p class="ia-hint">선생님 ' + list.length + '명</p>' +
    '<div class="ia-tb ia-stu" style="--cols:1.1fr 1.6fr 1.3fr .5fr .8fr 1.1fr"><div class="ia-tr ia-th"><span>이름</span><span>이메일</span><span>기관 (코드)</span><span>학생</span><span>상태</span><span></span></div>' +
    list.map(function(t){
      var ac = t.is_admin ? '<em class="ia-st">관리자</em>' : (t.status !== 'approved' ? '<button type="button" class="btn ghost ia-btn" onclick="iadSetStatus(' + t.id + ',\'approved\', this)">승인</button>' : '') + (t.status !== 'rejected' ? '<button type="button" class="btn ghost ia-btn" onclick="iadSetStatus(' + t.id + ',\'rejected\', this)">' + (t.status === 'approved' ? '사용 중지' : '거절') + '</button>' : '');
      return '<div class="ia-tr"><span>' + instaEsc(t.name) + '</span><span>' + instaEsc(t.email || '') + '</span><span>' + (t.org ? instaEsc(t.org.name) + ' (' + instaEsc(t.org.code) + ')' : '기관 없음') + '</span><span class="iad-n">' + t.students + '</span><span><em class="ia-st ' + (t.status === 'approved' ? '' : 'w') + '">' + label[t.status] + '</em></span><span class="ia-ac">' + ac + '</span></div>';
    }).join('') + '</div>';
}
async function iadSetStatus(id, st, btn){
  var t = (IAD.list || []).filter(function(x){ return x.id === id; })[0]; if(!t) return;
  if(st === 'rejected' && !confirm(t.name + '(' + t.email + ') 선생님을 ' + (t.status === 'approved' ? '사용 중지' : '거절') + '할까요? 이 선생님은 기관을 만들거나 학생을 등록할 수 없게 돼요.')) return;
  if(btn) btn.disabled = true;
  try { await instFetch('/admin/teachers/' + id + '/status', { method: 'POST', body: JSON.stringify({ status: st }) }); await iadLoad(); pushToast('✅', st === 'approved' ? '승인했어요' : '반영했어요', t.name); }
  catch(e){ if(btn) btn.disabled = false; pushToast('⚠️', '바꾸지 못했어요', e.message); }
}

/* ---------- 관리자 코드(6자리): 로그인 + 코드. 입력칸은 비즈니스 관리자 화면(sysadmin.js)의 것을 같이 쓴다 ---------- */
function instaGate(box, st){
  var card = saH('div', { class:'sa-gate-card' }), err = saH('div', { class:'sa-gate-err', role:'alert' });
  box.innerHTML = ''; box.appendChild(saH('div', { class:'ia-wrap' }, [saH('div', { class:'ia-gate' }, [card])]));
  card.appendChild(saH('div', { class:'sa-gate-ic', html:saSvg('<path d="M12 3 4.5 6v5.5c0 4.4 3.1 8.2 7.5 9.5 4.4-1.3 7.5-5.1 7.5-9.5V6Z"/><path d="M9.5 11.5V10a2.5 2.5 0 0 1 5 0v1.5M9 11.5h6v4H9Z"/>', 30) }));
  var done = function(r){ IA_GATE = r.token; iadLoad(); };
  var send = function(path, code){ return instFetch(path, { method:'POST', body:JSON.stringify({ code:code }) }); };
  var back = saH('div', { class:'sa-gate-foot' }, [saH('button', { class:'sa-link', type:'button', text:'선생님 화면으로 가기 →', onclick:function(){ instOpenTeacher(); } })]);
  if(!st.code_set){
    var step = 1, first = '', sub = saH('div', { class:'sa-gate-step', text:'새 코드 입력' });
    card.appendChild(saH('h3', { text:'관리자 코드를 정해 주세요' }));
    card.appendChild(saH('p', { class:'sa-gate-msg', text:'처음 한 번만 정하면 돼요. 숫자 6자리 — 이 코드를 입력해야 기관용 관리자 페이지가 열려요. (같은 숫자 반복·연속 숫자는 쓸 수 없어요)' }));
    card.appendChild(sub);
    var bx = saCodeBox(function(v){
      if(step === 1){ first = v; step = 2; err.textContent = ''; sub.textContent = '한 번 더 입력해 확인'; bx.clear(); bx.focus(); return; }
      var again = function(msg){ err.textContent = msg; step = 1; first = ''; sub.textContent = '새 코드 입력'; bx.disable(false); bx.shake(); bx.clear(); bx.focus(); };
      if(v !== first){ again('두 번 입력한 코드가 달라요. 처음부터 다시 입력해 주세요.'); return; }
      bx.disable(true);
      send('/admin/gate/setup', v).then(function(r){ pushToast('🛡️', '관리자 코드를 설정했어요', '잊지 않게 안전한 곳에 적어 두세요.'); done(r); }).catch(function(e){ again(e.message); });
    });
    card.appendChild(bx.el); card.appendChild(err); card.appendChild(back); bx.focus(); return;
  }
  card.appendChild(saH('h3', { text:'기관용 관리자 확인' }));
  card.appendChild(saH('p', { class:'sa-gate-msg', text:'관리자 코드 6자리를 입력해 주세요.' }));
  var bx2 = saCodeBox(function(v){
    bx2.disable(true); err.textContent = '';
    send('/admin/gate/verify', v).then(done).catch(function(e){
      err.textContent = e.message || '확인하지 못했어요.'; bx2.shake(); bx2.clear();
      if(e.status === 429) saCountdown(err, bx2, e.message); else { bx2.disable(false); bx2.focus(); }
    });
  });
  card.appendChild(bx2.el); card.appendChild(err); card.appendChild(back);
  if(st.locked_seconds > 0){ bx2.disable(true); saCountdown(err, bx2, null, st.locked_seconds); } else bx2.focus();
}
function instaCodePanel(){
  var mk = function(ph){ var i = saH('input', { type:'password', inputmode:'numeric', maxlength:'6', placeholder:ph, 'aria-label':ph, autocomplete:'off' }); i.oninput = function(){ i.value = i.value.replace(/\D/g, '').slice(0, 6); }; return i; };
  var cur = mk('현재 코드 6자리'), nw = mk('새 코드 6자리'), nw2 = mk('새 코드 한 번 더');
  var go = saH('button', { class:'btn primary ia-btn', type:'submit', text:'코드 변경' });
  var form = saH('form', { class:'ia-codeset-row' }, [cur, nw, nw2, go]);
  form.onsubmit = function(ev){
    ev.preventDefault();
    if(cur.value.length !== 6 || nw.value.length !== 6){ pushToast('⚠️', '6자리 숫자를 입력해 주세요', ''); return; }
    if(nw.value !== nw2.value){ pushToast('⚠️', '새 코드가 서로 달라요', '두 칸에 같은 코드를 입력해 주세요.'); return; }
    go.disabled = true;
    instFetch('/admin/gate/change', { method:'POST', body:JSON.stringify({ current:cur.value, new:nw.value }) })
      .then(function(r){ IA_GATE = r.token; cur.value = nw.value = nw2.value = ''; pushToast('🛡️', '관리자 코드를 바꿨어요', '다른 접속은 모두 해제됐어요.'); })
      .catch(function(e){ pushToast('⚠️', '바꾸지 못했어요', e.message); }).then(function(){ go.disabled = false; });
  };
  return saH('div', { class:'ia-codeset' }, [form, saH('p', { class:'ia-hint', text:'잊어버렸다면 서버에서 코드를 지우고 다시 정할 수 있어요.' })]);
}
