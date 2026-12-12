/* StrokeCare ร้องกวาง — หน้าเว็บ (GitHub Pages) */
'use strict';
const APP_VERSION = '1.1.1';
const API = 'https://script.google.com/macros/s/AKfycbz9o9zJ5H4-ePofIBhLq7rTB-rSc6ZcZ3h4twpxTLApWJt__-0_MtvdW64FNUc9w4Whhg/exec'; // ← ใส่ URL web app ของ GAS

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
let TODAY = localDate();
const add = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const th = d => d ? new Date(d + 'T00:00:00Z').toLocaleDateString('th-TH', {day:'numeric', month:'short', year:'2-digit', timeZone:'UTC'}) : '-';
const snap = {
  get(){ try { return JSON.parse(sessionStorage.getItem('sc_snap')); } catch (e) { return null; } },
  set(v){ try { sessionStorage.setItem('sc_snap', JSON.stringify(v)); } catch (e) {} },
  del(){ try { sessionStorage.removeItem('sc_snap'); } catch (e) {} }
};
const store = {
  get(k){ try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  set(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k){ try { localStorage.removeItem(k); } catch (e) {} }
};

/* ---------- API ---------- */
let pending = 0;
async function api(a, body = {}){
  pending++; $('#busy').hidden = false;
  try {
    const sess = store.get('sc_sess');
    const r = await fetch(API, {method:'POST', headers:{'Content-Type':'text/plain;charset=utf-8'}, body:JSON.stringify(Object.assign({a, s:sess && sess.t, ver:D && D.ver}, body)), redirect:'follow', credentials:'omit'});
    const j = await r.json();
    if (!j.ok) { if (j.relogin) relogin(j.error); throw new Error(j.error || 'เกิดข้อผิดพลาด'); }
    if (j.version) $('#ver').textContent = `v${APP_VERSION} · server v${j.version}`;
    return j;
  } catch (e) {
    throw new Error(e.message === 'Failed to fetch' ? 'เชื่อมต่อระบบไม่ได้ ตรวจสอบอินเทอร์เน็ต' : e.message);
  } finally { if (!--pending) $('#busy').hidden = true; }
}

/* ---------- state ---------- */
let D = null, page = 'tasks', cur = null, form = null, editRec = null, q = '', armed = '';
let auth = {step:'email'};
const P = () => D ? D.patients : [];
const me = () => D.me, role = () => D.me.role;
const REG_ROLES = {er:'พยาบาล ER', ncd:'พยาบาล NCD', pt:'นักกายภาพบำบัด', hv:'ทีมเยี่ยมบ้าน', rps:'รพ.สต.'};
const AREAS = ['ร้องกวาง','น้ำเลา','ร้องเข็ม','บ้านเวียง','ทุ่งศรี','แม่ยางตาล','แม่ยางฮ่อ','ไผ่โทน','แม่ยางร้อง','ห้วยโรง','แม่ทราย'];
const HOME = ['กลับบ้าน','ส่งกลับ IMC bed รพ.ร้องกวาง'], OPEN = ['ยังนอน รพ.','ติดตามไม่ได้'];
const REC = {outcome:['er'], pt:['pt'], ncd:['ncd','rps'], hv:['hv','rps','ncd','pt']};
const TEAM = {er:'ER', pt:'กายภาพ', ncd:'NCD', hv:'เยี่ยมบ้าน'};
const can = k => role() === 'admin' || REC[k].includes(role());
function setData(j){
  if (j.notModified && D) { D.ver = j.ver; return; }
  if (j.delta && D) {
    const i = D.patients.findIndex(p => p.pid === j.pid);
    if (j.patient) { if (i >= 0) D.patients[i] = j.patient; else D.patients.push(j.patient); } else if (i >= 0) D.patients.splice(i, 1);
    D.ver = j.ver;
  } else if (j.patients) D = j;
  else return;
  if (cur) cur = P().find(p => p.pid === cur.pid) || null;
  snap.set(D);
}

/* ---------- clinical logic ---------- */
const found = x => !x.status || x.status === 'พบผู้ป่วย';
const byDate = a => [...a].sort((x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : 0);
const latest = a => byDate(a).at(-1);
const lastBI = p => { const a = byDate([...p.pt, ...p.hv].filter(x => x.bi != null)); return a.length ? a.at(-1).bi : (p.out && p.out.bi0 !== '' ? +p.out.bi0 : null); };
const alive = p => !(p.out && p.out.st === 'เสียชีวิต');
const stroke = p => p.out ? p.out.dx !== 'Non stroke' : p.er.base !== 'Non stroke';
function imc(p){ if (!p.out || !HOME.includes(p.out.st) || !stroke(p)) return null; if (!(+p.out.bi0 < 15 || p.out.multi === 'ใช่')) return null; if (lastBI(p) == 20) return 'จบ (BI 20)'; if (TODAY > add(p.out.dc, 183)) return 'ครบ 6 เดือน'; return 'กำลังติดตาม'; }
const otd = p => { const e = p.er; if (!e.lastNormal || !e.arrival || !e.date) return null; const m = (new Date(e.date + 'T' + e.arrival) - new Date(e.lastNormal)) / 6e4; return m >= 0 && isFinite(m) ? m : null; };
const hm = m => m == null ? '-' : m < 60 ? Math.round(m) + ' นาที' : (m / 60).toFixed(1) + ' ชม.';
function tasks(){
  const t = [], C = D.cfg, push = (p, r, text, due) => t.push({p, r, text, due});
  for (const p of P()) {
    if (!alive(p) || !stroke(p)) continue;
    if (!p.out) { if (p.er.by !== 'migrate') push(p, 'er', 'ตามผลจาก รพ.รับส่งต่อ', add(p.er.date, 3)); continue; }
    if (OPEN.includes(p.out.st)) { push(p, 'er', 'ตามสถานะผู้ป่วย', TODAY); continue; }
    if (!HOME.includes(p.out.st)) continue;
    const a = latest(p.pt), n = latest(p.ncd), h = latest(p.hv);
    if (!a) push(p, 'pt', 'ประเมินกายภาพแรกรับ', add(p.out.dc, C.ptDays)); else if (a.next && lastBI(p) < 20) push(p, 'pt', 'นัดกายภาพ', a.next);
    if (!n) push(p, 'ncd', 'นัด NCD ครั้งแรก', add(p.out.dc, C.ncdDays)); else if (n.next) push(p, 'ncd', 'นัด NCD', n.next);
    if (!h) push(p, 'hv', 'เยี่ยมบ้านครั้งแรก', add(p.out.dc, C.hvDays)); else if (h.next) push(p, 'hv', 'เยี่ยมบ้าน', h.next);
  }
  return t.sort((a, b) => a.due < b.due ? -1 : 1);
}
const mine = t => role() === 'admin' || t.r === role() || (t.r === 'hv' && ['ncd','pt','rps'].includes(role())) || (t.r === 'ncd' && role() === 'rps');
function flags(p){
  const f = [], n = latest(p.ncd.filter(found)), h = latest(p.hv.filter(found)), C = D.cfg;
  if (n) {
    if (n.warn === 'ใช่') f.push('อาการเตือนใหม่ — ส่ง ER ทันที');
    if ((n.sbp && +n.sbp >= C.sbp) || (n.dbp && +n.dbp >= C.dbp)) f.push(`BP ${n.sbp}/${n.dbp} เกินเป้า`);
    if (n.ldl && +n.ldl >= C.ldl && p.out?.dx === 'Ischemic stroke') f.push(`LDL ${n.ldl} เกินเป้า`);
    if (n.adh && n.adh !== 'สม่ำเสมอ') f.push(n.adh);
    if (n.af === 'AF ยังไม่ได้ยา') f.push('AF ยังไม่ได้ยาต้านการแข็งตัว');
    (n.events || []).forEach(x => f.push(x));
  }
  if (h) {
    if (h.sore && h.sore !== 'ไม่มี') f.push('แผลกดทับ ' + h.sore);
    if (h.q2?.startsWith('บวก')) f.push('2Q บวก');
    if (h.care && h.care !== 'มี พร้อมดูแล') f.push('ผู้ดูแล: ' + h.care);
    if (h.zarit !== '' && +h.zarit >= C.zarit) f.push('ภาระผู้ดูแลสูง (Zarit ' + h.zarit + ')');
  }
  const last = latest([...p.pt, ...p.ncd, ...p.hv]); if (last && !found(last)) f.push('ติดตามล่าสุด: ' + last.status);
  return f;
}
const dueChip = d => d < TODAY ? `<span class="chip bad">เลยกำหนด ${th(d)}</span>` : d <= add(TODAY, 7) ? `<span class="chip warn">ภายใน 7 วัน · ${th(d)}</span>` : `<span class="chip off">${th(d)}</span>`;
const stage = p => [['ER', 1], ['ผลจำหน่าย', p.out], ['กายภาพ', p.pt.length], ['NCD', p.ncd.length], ['เยี่ยมบ้าน', p.hv.length]].map(([n, v]) => `<span class="chip ${v ? 'ok' : 'off'}">${v ? '✓ ' : ''}${n}</span>`).join(' ');

/* ---------- login ---------- */
const devKey = e => 'sc_dev_' + e;
function myDevice(email){ const d = store.get(devKey(email)); if (d && d.exp > Date.now()) return d.t; store.del(devKey(email)); return null; }
function relogin(msg){
  store.del('sc_sess'); snap.del(); D = null; document.body.classList.remove('in');
  const email = store.get('sc_email'); if (msg && /OTP/.test(msg) && email) store.del(devKey(email));
  if (msg) toast(msg); startAuth(email);
}
async function startAuth(email){
  if (!email) { auth = {step:'email'}; return renderAuth(); }
  try { const j = await api('check', {email, device:myDevice(email)}); auth = Object.assign({email}, j, {step:j.state}); }
  catch (e) { auth = {step:'email', email}; toast(e.message); }
  renderAuth();
}
function renderAuth(){
  document.body.classList.remove('in'); const a = auth; let h = '';
  const pin = (id, l) => `<label for="${id}">${l}</label><input id="${id}" type="password" inputmode="numeric" maxlength="6" autocomplete="off">`;
  const btn = t => `<p class="row"><button class="btn">${t}</button><button type="button" class="btn alt" data-a="restart">เปลี่ยนอีเมล</button></p>`;
  const hello = a.name ? `<div class="hello"><b>ยินดีต้อนรับ ${esc(a.name)}</b><br>${esc(a.roleName)} · ${esc(a.welcome)}</div>` : '';
  if (a.step === 'email') h = `<label for="mail">Gmail</label><input id="mail" type="email" autocomplete="email" value="${esc(a.email || '')}" placeholder="name@gmail.com"><p><button class="btn">ต่อไป</button></p><p class="mute">ผู้ใช้ใหม่: กรอก Gmail แล้วกด "ต่อไป" ระบบจะพาไปหน้าลงทะเบียน</p>`;
  else if (a.step === 'denied') h = `<h3 style="margin-top:12px">ลงทะเบียนผู้ใช้ใหม่</h3><div class="mute">${esc(a.email)} · ผู้ดูแลระบบจะตรวจสอบก่อนเปิดสิทธิ์</div>
    <label for="rname">ชื่อ-สกุล *</label><input id="rname" maxlength="100" autocomplete="name">
    <label for="rpos">ตำแหน่ง *</label><input id="rpos" maxlength="100" placeholder="เช่น พยาบาลวิชาชีพชำนาญการ">
    <label for="runit">หน่วยงาน *</label><input id="runit" maxlength="100" placeholder="เช่น งานอุบัติเหตุฉุกเฉิน / รพ.สต.บ้าน...">
    <label for="rrole">บทบาทที่ขอใช้งาน *</label><select id="rrole"><option value="">- เลือก -</option>${Object.entries(REG_ROLES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
    <div id="rtwrap" hidden><label for="rtam">ตำบลที่รับผิดชอบ *</label><select id="rtam"><option value="">- เลือก -</option>${AREAS.map(x => `<option>${x}</option>`).join('')}</select></div>
    <label for="rphone">เบอร์โทร</label><input id="rphone" type="tel" maxlength="20" autocomplete="tel">
    <label for="rnote">หมายเหตุถึงผู้ดูแลระบบ</label><input id="rnote" maxlength="300">
    ${btn('ส่งคำขอลงทะเบียน')}`;
  else if (a.step === 'pending') h = `<div class="hello"><b>ส่งคำขอลงทะเบียนแล้ว — รอผู้ดูแลระบบอนุญาต</b><br>${esc(a.email)}<br><span class="mute">เมื่อได้รับอนุญาต กด "ตรวจสอบอีกครั้ง" เพื่อเข้าใช้งาน</span></div><p class="row"><button class="btn">ตรวจสอบอีกครั้ง</button><button type="button" class="btn alt" data-a="restart">เปลี่ยนอีเมล</button></p><button type="button" class="link" data-a="reedit">แก้ไขข้อมูลที่ลงทะเบียน</button>`;
  else if (a.step === 'otp') h = hello + `<p>ยืนยันตัวตนด้วยรหัสที่ส่งไปทาง Gmail (เครื่องนี้จะจำไว้ 30 วัน)</p>${btn('ส่งรหัส OTP')}`;
  else if (a.step === 'code') h = hello + `<p>ส่งรหัสไปที่ ${esc(a.email)} แล้ว (ใช้ได้ 10 นาที)</p><label for="code">รหัส OTP 6 หลัก</label><input id="code" inputmode="numeric" maxlength="6" autocomplete="one-time-code">${btn('ยืนยัน')}`;
  else if (a.step === 'setpin') h = hello + pin('p1', 'ตั้ง PIN ของคุณ (ตัวเลข 4–6 หลัก ไม่ใช่ 1111 หรือ 1234)') + pin('p2', 'พิมพ์ PIN อีกครั้ง') + btn('บันทึก PIN');
  else h = hello + pin('p1', 'ใส่ PIN') + btn('เข้าใช้งาน') + '<button type="button" class="link" data-a="forgot">ลืม PIN — ยืนยันด้วย OTP ใหม่</button>';
  $('#login').innerHTML = `<form class="card" data-f="auth"><h2>StrokeCare ร้องกวาง</h2><div class="mute">ระบบดูแลผู้ป่วยโรคหลอดเลือดสมองต่อเนื่อง · v${APP_VERSION}</div>${h}</form>`;
  const f = $('#login input'); if (f) f.focus();
}
async function authSubmit(){
  const a = auth;
  if (a.step === 'email') { const m = $('#mail').value.trim().toLowerCase(); if (!/^\S+@gmail\.com$/.test(m)) return toast('กรุณาใช้ Gmail'); store.set('sc_email', m); return startAuth(m); }
  if (a.step === 'denied') {
    const v = id => $(id).value.trim(), body = {email:a.email, name:v('#rname'), position:v('#rpos'), unit:v('#runit'), role:v('#rrole'), tambon:v('#rtam'), phone:v('#rphone'), note:v('#rnote')};
    if (!body.name || !body.position || !body.unit) return toast('กรุณากรอกช่องที่มี * ให้ครบ');
    if (!body.role) return toast('กรุณาเลือกบทบาทที่ขอ'); if (body.role === 'rps' && !body.tambon) return toast('กรุณาเลือกตำบล');
    const j = await api('request', body); if (j.state === 'approved') return startAuth(a.email); a.step = 'pending'; return renderAuth();
  }
  if (a.step === 'pending') return startAuth(a.email);
  if (a.step === 'otp') { await api('sendOtp', {email:a.email}); a.step = 'code'; return renderAuth(); }
  if (a.step === 'code') { const j = await api('verifyOtp', {email:a.email, code:$('#code').value}); store.set(devKey(a.email), {t:j.device, exp:j.deviceExp}); a.step = 'setpin'; return renderAuth(); }
  if (a.step === 'setpin') {
    const p = $('#p1').value; if (!/^\d{4,6}$/.test(p)) return toast('PIN ต้องเป็นตัวเลข 4–6 หลัก'); if (p !== $('#p2').value) return toast('PIN ไม่ตรงกัน');
    return enter(await api('setPin', {email:a.email, device:myDevice(a.email), pin:p}));
  }
  if (a.step === 'pin') return enter(await api('login', {email:a.email, device:myDevice(a.email), pin:$('#p1').value}));
}
async function enter(j){
  store.set('sc_sess', {t:j.session, exp:j.sessionExp, email:auth.email});
  $('#login').innerHTML = ''; const keep = D == null && cur;
  D = null; setData(j.patients ? j : await api('bootstrap'));
  if (!keep) { page = role() === 'admin' ? 'dash' : 'tasks'; cur = form = null; }
  render(); toast('ยินดีต้อนรับ ' + me().name);
}
function lock(){ const s = store.get('sc_sess'); if (s) api('logout').catch(() => {}); setTimeout(() => relogin(), 0); }
setInterval(() => { if (D && !form && document.visibilityState === 'visible') api('bootstrap').then(j => { if (!j.notModified) { setData(j); render(); } }).catch(() => {}); }, 180000);
setInterval(() => { TODAY = localDate(); const s = store.get('sc_sess'); if (D && (!s || Date.now() >= s.exp)) relogin('ครบ 4 ชั่วโมง กรุณาใส่ PIN อีกครั้ง'); }, 30000);

/* ---------- pages ---------- */
function nav(){
  const ad = role() === 'admin', reqN = ad ? D.requests.length : 0;
  const items = [['dash','ภาพรวม (Dashboard)'],['tasks','งานของฉัน'],['list','ทะเบียนผู้ป่วย'],...(role() === 'er' || ad ? [['new','รับใหม่ (ER)']] : []),...(ad ? [['users',`ผู้ใช้และสิทธิ์${reqN ? ` <span class="chip bad">${reqN}</span>` : ''}`],['cfg','ตั้งค่าเกณฑ์']] : [])];
  $('#side').innerHTML = `<b class="brand">StrokeCare</b><div class="mute">${esc(me().name)}<br>${esc(me().roleName)}${role() === 'rps' ? ' ต.' + esc(me().tambon) : ''}</div><hr>` + items.map(([k, v]) => `<a data-go="${k}" class="${page === k && !cur ? 'on' : ''}">${v}</a>`).join('') + `<a data-a="refresh">รีเฟรชข้อมูล</a><a data-a="logout">ล็อกหน้าจอ</a>`;
  $('#ttl').textContent = cur ? 'ข้อมูลผู้ป่วย' : ({dash:'ภาพรวม', tasks:'งานของฉัน', list:'ทะเบียนผู้ป่วย', new:'รับใหม่ (ER)', users:'ผู้ใช้และสิทธิ์', cfg:'ตั้งค่าเกณฑ์'})[page];
}
const pcard = (p, extra = '', task = '') => `<button class="card tap" data-p="${esc(p.pid)}"><div class="row sp"><b>${esc(p.er.name)}</b>${extra}</div>${task ? `<div>${esc(task)}</div>` : ''}<div class="mute">${esc(p.er.hn)} · ${esc(p.er.age)} ปี · ต.${esc(p.er.tambon)}</div><div class="row">${stage(p)}${imc(p) === 'กำลังติดตาม' ? '<span class="chip">IMC</span>' : ''}${flags(p).length ? `<span class="chip bad">⚠ ${flags(p).length}</span>` : ''}</div></button>`;
const taskCards = t => t.map(x => pcard(x.p, dueChip(x.due), x.text)).join('') || '<div class="card">ไม่มีงานค้าง</div>';
function fieldHTML([k, l, t, o], rec){
  const id = 'f_' + k, v = rec ? (rec[k] ?? '') : (k === 'date' || k === 'dc' ? TODAY : '');
  if (t === 'sec') return `<h3 class="full sec">${esc(l)}</h3>`;
  if (t === 'select') { const opts = v !== '' && !o.includes(v) ? [v, ...o] : o; return `<div><label for="${id}">${esc(l)}</label><select id="${id}">${opts.map(x => `<option${x == v ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></div>`; }
  if (t === 'checks') return `<div class="full"><label>${esc(l)}</label><div class="checks" id="${id}">${o.map(x => `<label><input type="checkbox" value="${esc(x)}"${(v || []).includes(x) ? ' checked' : ''}>${esc(x)}</label>`).join('')}</div></div>`;
  if (t === 'textarea') return `<div class="full"><label for="${id}">${esc(l)}</label><textarea id="${id}" rows="2" maxlength="2000">${esc(v)}</textarea></div>`;
  if (t === 'bi') { const it = rec?.items; return `<div class="full card"><div class="row sp"><h3>${esc(l)}</h3><span class="chip" id="bisum">${rec && rec.bi != null ? 'คะแนนเดิม ' + rec.bi + '/20' : 'เลือกให้ครบ 10 ข้อ'}</span></div><div class="grid">${D.bi.map(([key, n, m], i) => `<div><label for="bi_${key}">${esc(n)}</label><select id="bi_${key}" class="bi"><option value="">- เลือก -</option>${[...Array(m + 1).keys()].map(s => `<option${it && it[i] === s ? ' selected' : ''}>${s}</option>`).join('')}</select></div>`).join('')}</div>${rec ? '<div class="mute">ไม่เลือกเลย = คงคะแนนเดิม</div>' : '<div class="mute">ถ้าไม่พบผู้ป่วย ไม่ต้องประเมิน</div>'}</div>`; }
  return `<div><label for="${id}">${esc(l)}</label><input id="${id}" type="${t || 'text'}" value="${esc(v)}" maxlength="300"></div>`;
}
const formHTML = k => `<h2>${editRec ? 'แก้ไข: ' : ''}${esc(D.forms[k].title)}</h2>${cur ? `<div class="mute">${esc(cur.er.name)} · ${esc(cur.er.hn)}</div>` : ''}<form class="card" data-f="${k}"><div class="grid">${D.forms[k].f.map(f => fieldHTML(f, editRec)).join('')}</div><p class="row"><button class="btn">บันทึก</button><button type="button" class="btn alt" data-a="cancel">ยกเลิก</button></p></form>`;
const delBtn = (key, label = 'ลบ') => `<button class="link bad" data-del="${esc(key)}">${armed === key ? 'กดอีกครั้งเพื่อยืนยันลบ' : label}</button>`;
const who = e => { const u = (D.users || []).find(x => x.email === e); return u ? u.name : e; };
function detail(p){
  const ev = [[p.er.date, 'ER', `${p.er.base} · onset-to-door ${hm(otd(p))}${p.er.lastNormalEst ? ' (ประมาณ)' : ''} · ${p.er.mode}${p.er.dest ? ' → ' + p.er.dest : ''}`, 'er', p.er]];
  if (p.out) ev.push([p.out.dc, 'จำหน่าย', `${p.out.dx} · ${p.out.st} · BI ${p.out.bi0 === '' ? '-' : p.out.bi0} · mRS ${p.out.mrsDc || '-'}${p.out.tx.length ? ' · ' + p.out.tx.join(', ') : ''}`, 'outcome', p.out]);
  p.pt.forEach(x => ev.push([x.date, 'กายภาพ', found(x) ? `BI ${x.bi ?? '-'} · mRS ${x.mrs || '-'}` + (x.home ? ' · ' + x.home : '') : x.status, 'pt', x]));
  p.ncd.forEach(x => ev.push([x.date, 'NCD', found(x) ? `BP ${x.sbp || '-'}/${x.dbp || '-'} · LDL ${x.ldl || '-'} · ${x.adh || '-'}` + (x.events.length ? ' · ' + x.events.join(', ') : '') : x.status, 'ncd', x]));
  p.hv.forEach(x => ev.push([x.date, 'เยี่ยมบ้าน', found(x) ? `BI ${x.bi ?? '-'} · แผลกดทับ ${x.sore || '-'}` + (x.zarit ? ` · Zarit ${x.zarit}` : '') : x.status, 'hv', x]));
  ev.sort((a, b) => a[0] < b[0] ? 1 : -1);
  const b = lastBI(p), f = flags(p), ad = role() === 'admin', e = p.er;
  const showOut = can('outcome') && (!p.out || OPEN.includes(p.out.st));
  return `<div class="card"><h2>${esc(e.name)}</h2><div class="mute">${esc(e.hn)} · ${esc(e.age)} ปี · ต.${esc(e.tambon)}${e.moo ? ' หมู่ ' + esc(e.moo) : ''} · โรคร่วม ${esc(e.como.join(', ') || '-')}</div>
  <div class="mute">ญาติ: ${esc(e.cg || '-')} ${e.phone ? '· โทร ' + esc(e.phone) : ''} ${e.gps ? `· <a href="https://maps.google.com/?q=${encodeURIComponent(e.gps)}" target="_blank" rel="noopener noreferrer">แผนที่</a>` : ''}</div>
  <div class="row">${stage(p)}</div>${ad ? delBtn('er:' + e.rid, 'ลบผู้ป่วยรายนี้') : ''}</div>
  <div class="kpi"><div class="card"><span class="mute">Barthel ล่าสุด</span><b>${b ?? '-'}<small>/20</small></b></div><div class="card"><span class="mute">IMC</span><b style="font-size:18px">${imc(p) || 'ยังไม่เข้าเกณฑ์/รอข้อมูล'}</b>${p.out && p.out.dc ? `<span class="mute">ครบ 6 เดือน ${th(add(p.out.dc, 183))}</span>` : ''}</div></div>
  ${f.length ? `<div class="card"><h3>ต้องติดตาม</h3><div class="row">${f.map(x => `<span class="chip bad">${esc(x)}</span>`).join('')}</div></div>` : ''}
  <div class="row" style="margin-bottom:10px">${['outcome','pt','ncd','hv'].filter(k => k === 'outcome' ? showOut : can(k) && alive(p)).map(k => `<button class="btn${k === role() ? '' : ' alt'}" data-rec="${k}">+ ${esc(D.forms[k].title)}</button>`).join('')}</div>
  <div class="card"><h3>ไทม์ไลน์การดูแล</h3><div class="tl">${ev.map(x => `<div><b>${x[1]}</b> <span class="mute">${th(x[0])}</span><br>${esc(x[2])}${x[4].by ? `<div class="mute">บันทึกโดย ${esc(who(x[4].by))}${x[4].editedBy ? ' · แก้ไขโดย ' + esc(who(x[4].editedBy)) : ''}</div>` : ''}${ad ? `<button class="link" data-edit="${x[3]}:${esc(x[4].rid)}">แก้ไข</button> ${x[3] === 'er' ? '' : delBtn(x[3] + ':' + x[4].rid)}` : ''}</div>`).join('')}</div></div>`;
}
function indicators(){
  const S = P(), med = a => { if (!a.length) return null; a = [...a].sort((x, y) => x - y); return a[Math.floor((a.length - 1) / 2)]; };
  const o = S.map(otd).filter(x => x != null), el = S.filter(p => imc(p)), done = el.filter(p => imc(p) !== 'กำลังติดตาม');
  const bed = S.filter(p => { const b = lastBI(p); return b != null && b <= 5; }), bedC = bed.filter(p => p.hv.some(h => h.comp.length || (h.sore && h.sore !== 'ไม่มี')));
  const ncdL = S.map(p => latest(p.ncd.filter(x => found(x) && x.sbp))).filter(Boolean), bp = ncdL.filter(n => +n.sbp < D.cfg.sbp && +n.dbp < D.cfg.dbp);
  const fu = S.flatMap(p => [...p.pt, ...p.ncd, ...p.hv]), miss = fu.filter(x => !found(x));
  const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '-';
  return [[S.length, 'ผู้ป่วยในระบบ'], [hm(med(o)), 'ค่ากลาง onset-to-door'], [pct(o.filter(x => x <= 270).length, o.length), 'มาถึงใน 4.5 ชม.'], [S.filter(p => p.er.fast === 'ใช่').length, 'เข้า Fast Track'], [`${done.length}/${el.length}`, 'IMC จบการติดตาม/ทั้งหมด'], [pct(bedC.length, bed.length), 'ภาวะแทรกซ้อนใน BI 0–5'], [pct(bp.length, ncdL.length), 'BP ถึงเป้า'], [S.filter(p => p.ncd.some(n => n.events.includes('Stroke ซ้ำ'))).length, 'stroke ซ้ำ'], [pct(miss.length, fu.length), 'ติดตามไม่สำเร็จ']];
}
const CSVCOLS = [['pid', p => p.pid], ['hn', p => p.er.hn], ['ตำบล', p => p.er.tambon], ['อายุ', p => p.er.age], ['วันที่ ER', p => p.er.date], ['onset_to_door_min', p => otd(p) == null ? '' : Math.round(otd(p))], ['onset_ประมาณ', p => p.er.lastNormalEst ? 'ใช่' : ''], ['การมา', p => p.er.mode], ['สาเหตุมาช้า', p => p.er.late], ['fast_track', p => p.er.fast], ['ผลตอบกลับ', p => p.er.base], ['mRS ก่อนป่วย', p => p.er.mrsPre], ['dx', p => p.out?.dx], ['สถานะ', p => p.out?.st], ['การรักษา', p => (p.out?.tx || []).join('|')], ['BI แรกรับกลับ', p => p.out?.bi0], ['mRS จำหน่าย', p => p.out?.mrsDc], ['BI ล่าสุด', p => lastBI(p)], ['IMC', p => imc(p)], ['ครั้งกายภาพ', p => p.pt.length], ['ครั้ง NCD', p => p.ncd.length], ['ครั้งเยี่ยมบ้าน', p => p.hv.length], ['SBP ล่าสุด', p => latest(p.ncd)?.sbp], ['LDL ล่าสุด', p => latest(p.ncd)?.ldl], ['สัญญาณเตือน', p => flags(p).join('|')]];
const csv = () => '﻿' + [CSVCOLS.map(c => c[0]), ...P().map(p => CSVCOLS.map(c => c[1](p)))].map(r => r.map(v => { v = String(v ?? ''); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(',')).join('\n');
function dash(){
  const t = tasks(), ad = role() === 'admin';
  const k = a => '<div class="kpi">' + a.map(([n, l]) => `<div class="card"><b>${esc(n)}</b><span class="mute">${esc(l)}</span></div>`).join('') + '</div>';
  const bars = a => { const m = Math.max(1, ...a.map(x => x[1])); return a.map(([n, v]) => `<div class="bar"><span>${esc(n)}</span><span><i style="width:${v / m * 100}%"></i></span><span>${v}</span></div>`).join(''); };
  const byT = D.tambon.map(x => [x, P().filter(p => p.er.tambon === x).length]).filter(x => x[1]);
  return `${k([[t.filter(x => x.due < TODAY).length, 'งานเลยกำหนด'], [P().filter(p => imc(p) === 'กำลังติดตาม').length, 'กำลังติดตาม IMC'], [P().filter(p => flags(p).length).length, 'รายที่มีสัญญาณเตือน']])}
  <h3>ตัวชี้วัดคุณภาพ</h3>${k(indicators())}
  ${ad ? `<div class="card row sp"><div><h3>ส่งออกข้อมูลเพื่อวิเคราะห์</h3><div class="mute">CSV ไม่มีชื่อผู้ป่วย เปิดใน Excel ได้</div></div><button class="btn" data-a="csv">ดาวน์โหลด CSV</button></div>` : ''}
  <div class="card"><h3>ผู้ป่วยที่ต้องติดตาม (มีงานค้าง/สัญญาณเตือน หรือรับใน 30 วัน)${ad ? ' — กดชื่อเพื่อดูและแก้ไข' : ''}</h3><div class="mute">รายอื่นดูได้ที่เมนูทะเบียนผู้ป่วย</div><div class="scroll"><table><tr><th>ชื่อ</th><th>ตำบล</th><th>ขั้นตอนการดูแล</th><th>BI</th><th>IMC</th><th>นัดถัดไป</th><th>เตือน</th></tr>${[...P()].filter(p => t.some(x => x.p === p) || flags(p).length || p.er.date >= add(TODAY, -30)).sort((a, b) => a.er.date < b.er.date ? 1 : -1).slice(0, 100).map(p => { const n = t.find(x => x.p === p); return `<tr><td><button class="link" data-p="${esc(p.pid)}">${esc(p.er.name)}</button><div class="mute">${esc(p.er.hn)} · ${th(p.er.date)}</div></td><td>${esc(p.er.tambon)}</td><td><div class="row">${stage(p)}</div></td><td>${lastBI(p) ?? '-'}</td><td>${imc(p) || '-'}</td><td>${n ? TEAM[n.r] + '<br>' + dueChip(n.due) : '-'}</td><td>${flags(p).map(x => `<div class="chip bad">${esc(x)}</div>`).join(' ') || '-'}</td></tr>`; }).join('')}</table></div></div>
  <div class="two"><div class="card"><h3>งานเลยกำหนดตามทีม</h3>${bars(Object.entries(TEAM).map(([r, n]) => [n, t.filter(x => x.r === r && x.due < TODAY).length]))}</div><div class="card"><h3>ผู้ป่วยตามตำบล</h3>${bars(byT)}</div></div>`;
}
const roleOpts = r => Object.entries(D.roles).map(([k, v]) => `<option value="${k}"${k === r ? ' selected' : ''}>${esc(v)}</option>`).join('');
const areaOpts = t => D.tambon.filter(x => x !== 'นอกเขต').map(x => `<option${x === t ? ' selected' : ''}>${esc(x)}</option>`).join('');
function usersPage(){
  return `<div class="card"><h3>คำขอรออนุญาต (${D.requests.length})</h3>${D.requests.map((r, i) => `<div class="urow"><div><b>${esc(r.name)}</b><div class="mute">${esc(r.email)}${r.phone ? ' · ' + esc(r.phone) : ''}</div><div class="mute">${esc(r.position || '-')} · ${esc(r.unit || '-')}</div><div class="mute">ขอเป็น: ${esc(D.roles[r.role] || '-')}${r.tambon ? ' ต.' + esc(r.tambon) : ''} · ${r.at ? new Date(r.at).toLocaleDateString('th-TH') : ''}</div>${r.note ? `<div class="mute">หมายเหตุ: ${esc(r.note)}</div>` : ''}</div><div><select id="rr${i}" aria-label="บทบาท">${roleOpts(D.roles[r.role] ? r.role : 'er')}</select><select id="rt${i}" aria-label="ตำบล"><option value="">ตำบล (เฉพาะ รพ.สต.)</option>${areaOpts(r.tambon)}</select></div><div class="row"><button class="btn" data-ok="${i}">อนุญาต</button>${delBtn('req:' + r.email, 'ปฏิเสธ')}</div></div>`).join('') || '<div class="mute">ไม่มีคำขอ</div>'}</div>
  <div class="card"><h3>ผู้มีสิทธิ์ใช้งาน (${D.users.length})</h3>${D.users.map((u, i) => `<div class="urow"><div><b>${esc(u.name)}</b><div class="mute">${esc(u.email)}</div></div><div><select data-role="${i}" aria-label="บทบาท"${u.email === me().email ? ' disabled' : ''}>${roleOpts(u.role)}</select>${u.role === 'rps' ? `<select data-area="${i}" aria-label="ตำบล">${areaOpts(u.tambon)}</select>` : ''}</div><div class="row">${u.email === me().email ? '<span class="chip">บัญชีของคุณ</span>' : `<button class="link" data-reset="${i}">รีเซ็ต PIN</button>${delBtn('user:' + u.email, 'ถอนสิทธิ์')}`}</div></div>`).join('')}</div>
  <form class="card" data-f="adduser"><h3>เพิ่มผู้ใช้</h3><div class="grid"><div><label for="un">ชื่อ-สกุล</label><input id="un" maxlength="100"></div><div><label for="ue">Gmail</label><input id="ue" type="email"></div><div><label for="ur">บทบาท</label><select id="ur">${roleOpts('er')}</select></div><div><label for="ut">ตำบล (เฉพาะ รพ.สต.)</label><select id="ut"><option value="">-</option>${areaOpts()}</select></div></div><p><button class="btn">อนุญาตสิทธิ์</button></p></form>`;
}
const CFGL = [['ptDays','กายภาพนัดแรกภายใน (วัน)'],['ncdDays','NCD นัดแรกภายใน (วัน)'],['hvDays','เยี่ยมบ้านครั้งแรกภายใน (วัน)'],['sbp','เป้า SBP น้อยกว่า'],['dbp','เป้า DBP น้อยกว่า'],['ldl','เป้า LDL น้อยกว่า (ischemic)'],['zarit','Zarit ที่ถือว่าภาระสูง (ตั้งแต่)']];
const cfgPage = () => `<form class="card" data-f="cfg"><div class="grid">${CFGL.map(([k, l]) => `<div><label for="c_${k}">${l}</label><input id="c_${k}" type="number" min="1" max="999" value="${esc(D.cfg[k])}"></div>`).join('')}</div><p><button class="btn">บันทึก</button></p></form>`;
const results = () => P().filter(p => (p.er.name + p.er.hn + p.er.tambon).toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.er.date < b.er.date ? 1 : -1).slice(0, 100).map(p => pcard(p, `<span class="mute">${th(p.er.date)}</span>`)).join('') || '<div class="card">ไม่พบ</div>';
function render(){
  if (!D) return;
  document.body.classList.add('in'); nav(); let h = '';
  $('#app').className = page === 'dash' && !cur && !form ? 'wide' : '';
  if (form) h = formHTML(form);
  else if (cur) h = `<p><button class="btn alt" data-a="cancel">← กลับ</button></p>` + detail(cur);
  else if (page === 'tasks') {
    const t = tasks().filter(mine);
    h = role() === 'er' ? `<div class="card"><h3>บันทึกผู้ป่วย stroke รายใหม่</h3><button class="btn" data-go="new">+ รับใหม่</button></div><h3>รอลงผลจำหน่าย (${t.length})</h3>${taskCards(t)}`
      : taskCards(t.map(x => ({...x, text:x.text + (['admin','rps'].includes(role()) ? ' · ' + TEAM[x.r] : '')})));
  }
  else if (page === 'list') h = `<input id="q" placeholder="ค้นหา ชื่อ / HN / ตำบล" value="${esc(q)}" aria-label="ค้นหา"><div id="res" style="margin-top:10px">${results()}</div>`;
  else if (page === 'new') h = formHTML('er');
  else if (page === 'users' && role() === 'admin') h = usersPage();
  else if (page === 'cfg' && role() === 'admin') h = cfgPage();
  else h = dash();
  $('#app').innerHTML = h;
}
function toast(m){ const t = $('#toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(t._); t._ = setTimeout(() => t.style.display = 'none', 3500); }
const run = fn => Promise.resolve().then(fn).catch(e => toast(e.message));
async function call(a, body, msg){ setData(await api(a, body)); armed = ''; render(); if (msg) toast(msg); }

/* ---------- events ---------- */
document.addEventListener('click', e => run(async () => {
  if (e.target.id === 'burger') { $('#side').classList.toggle('open'); return; }
  if (!e.target.closest('#side')) $('#side').classList.remove('open');
  const el = e.target.closest('[data-a],[data-go],[data-p],[data-rec],[data-edit],[data-del],[data-ok],[data-reset]'); if (!el) return; const d = el.dataset;
  if (d.a === 'restart') { store.del('sc_email'); auth = {step:'email'}; return renderAuth(); }
  if (d.a === 'reedit') { auth.step = 'denied'; return renderAuth(); }
  if (d.a === 'forgot') { store.del(devKey(auth.email)); auth.step = 'otp'; return renderAuth(); }
  if (!D) return;
  if (d.del) {
    if (armed !== d.del) { armed = d.del; return render(); }
    const [k, ...rest] = d.del.split(':'), id = rest.join(':');
    if (k === 'req') return call('users', {op:'reject', email:id}, 'ปฏิเสธคำขอแล้ว');
    if (k === 'user') return call('users', {op:'revoke', email:id}, 'ถอนสิทธิ์แล้ว');
    if (k === 'er') { cur = null; }
    return call('remove', {kind:k, rid:id}, 'ลบแล้ว');
  }
  armed = '';
  if (d.a === 'logout') return lock();
  if (d.a === 'refresh') return call('bootstrap', {}, 'อัปเดตข้อมูลแล้ว');
  if (d.a === 'csv') { await api('logExport', {what:`CSV ${P().length} ราย`}); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv()], {type:'text/csv'})); a.download = `strokecare_${TODAY}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); return; }
  if (d.a === 'cancel') { if (form) { form = null; editRec = null; } else cur = null; if (page === 'new') page = 'tasks'; }
  else if (d.go) { page = d.go; cur = form = editRec = null; $('#side').classList.remove('open'); }
  else if (d.p) { cur = P().find(p => p.pid === d.p); form = null; }
  else if (d.rec) { form = d.rec; editRec = d.rec === 'outcome' ? cur.out : null; }
  else if (d.edit) { const [k, rid] = d.edit.split(':'); form = k; editRec = k === 'er' ? cur.er : k === 'outcome' ? cur.out : cur[k].find(x => x.rid === rid); }
  else if (d.ok != null) { const r = D.requests[d.ok], ro = $('#rr' + d.ok).value, tb = $('#rt' + d.ok).value; if (ro === 'rps' && !tb) return toast('เลือกตำบลของ รพ.สต.'); return call('users', {op:'add', email:r.email, name:r.name, role:ro, tambon:tb}, 'อนุญาตสิทธิ์แล้ว'); }
  else if (d.reset != null) return call('users', {op:'resetPin', email:D.users[d.reset].email}, 'รีเซ็ตแล้ว ผู้ใช้ต้องยืนยัน OTP และตั้ง PIN ใหม่');
  render(); scrollTo(0, 0);
}));
document.addEventListener('change', e => run(async () => {
  if (e.target.id === 'rrole') { $('#rtwrap').hidden = e.target.value !== 'rps'; return; }
  const {role:i, area:j} = e.target.dataset; if (i == null && j == null) return;
  const u = D.users[i ?? j], ro = i != null ? e.target.value : u.role;
  const tb = j != null ? e.target.value : ro === 'rps' ? (u.tambon || D.tambon[0]) : '';
  await call('users', {op:'role', email:u.email, role:ro, tambon:tb}, 'บันทึกแล้ว');
}));
document.addEventListener('input', e => {
  if (e.target.id === 'rrole') $('#rtwrap').hidden = e.target.value !== 'rps';
  if (e.target.id === 'q') { q = e.target.value; $('#res').innerHTML = results(); }
  if (e.target.classList.contains('bi')) { const s = [...document.querySelectorAll('.bi')], n = s.filter(x => x.value !== '').length, t = s.reduce((a, x) => a + +x.value, 0); $('#bisum').textContent = n < 10 ? `ตอบแล้ว ${n}/10` : `รวม ${t}/20`; }
});
document.addEventListener('submit', e => { e.preventDefault(); const btn = e.target.querySelector('.btn'); if (btn) btn.disabled = true; run(async () => {
  try {
    const k = e.target.dataset.f;
    if (k === 'auth') return await authSubmit();
    if (k === 'adduser') { const ro = $('#ur').value, tb = $('#ut').value; if (ro === 'rps' && !tb) return toast('เลือกตำบลของ รพ.สต.'); return await call('users', {op:'add', name:$('#un').value.trim(), email:$('#ue').value.trim().toLowerCase(), role:ro, tambon:tb}, 'เพิ่มผู้ใช้แล้ว'); }
    if (k === 'cfg') { const c = {}; CFGL.forEach(([x]) => c[x] = +$('#c_' + x).value); return await call('saveCfg', {cfg:c}, 'บันทึกเกณฑ์แล้ว'); }
    const o = {};
    for (const [key, , t] of D.forms[k].f) {
      if (t === 'sec') continue;
      if (t === 'bi') { const s = [...document.querySelectorAll('.bi')]; if (s.every(x => x.value !== '')) o.items = s.map(x => +x.value); else if (s.some(x => x.value !== '')) return toast('กรุณาประเมิน Barthel ให้ครบ 10 ข้อ'); continue; }
      const el = $('#f_' + key); o[key] = t === 'checks' ? [...el.querySelectorAll(':checked')].map(x => x.value) : el.value;
    }
    const isNew = k === 'er' && !editRec;
    await call('save', {kind:k, pid:cur?.pid, rid:k === 'outcome' ? undefined : editRec?.rid, data:o}, 'บันทึกแล้ว');
    form = editRec = null; if (isNew) { page = 'list'; q = o.hn; } render(); scrollTo(0, 0);
  } finally { if (btn.isConnected) btn.disabled = false; }
}); });

/* ---------- start ---------- */
(async () => {
  $('#ver').textContent = 'v' + APP_VERSION;
  const s = store.get('sc_sess');
  if (s && s.exp > Date.now()) {
    auth = {email:s.email, step:'pin'}; const c = snap.get();
    if (c && c.me && c.me.email === s.email) { D = c; page = role() === 'admin' ? 'dash' : 'tasks'; render(); }
    try { setData(await api('bootstrap')); if (!c) page = role() === 'admin' ? 'dash' : 'tasks'; return render(); } catch (e) { return; }
  }
  startAuth(store.get('sc_email'));
})();
