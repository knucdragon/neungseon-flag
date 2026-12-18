// 능선의 깃발 — 제1장 옥산포 : 화면·조작
import * as R from './rules.js';
import { View } from './render.js';
import { ALLIES, STORY, PEOPLE, ITEMS, WEAPON, TILE, MAX_TURN, OBJECTIVE, SPOTS, ASCII, W, H } from './data.js';
import { play as snd, unlock, sfx, buzz, music, preload, setMusicOn, pauseAll, resumeAll, musicState } from './sfx.js';

const $ = (q) => document.querySelector(q);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SAVE_KEY = 'neungseon-okp-save-v1', SET_KEY = 'neungseon-settings-v1';
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 저장 공간 없음 */ } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* 무시 */ } },
};

let S = null, turnStart = null, undoStack = [];
let view;
let sel = null, inspect = null;
let mode = 'idle', tkind = null, pend = null;
let busy = false, screen = 'title';
let settings = Object.assign({ fast: false, sound: true, music: true, intent: true }, store.get(SET_KEY) || {});
let saidDown = false;
let disp = null; // 연출 중에 보여 줄 상태 (실제 상태는 이미 다음 턴)
sfx.on = settings.sound;
sfx.music = settings.music;

const U = (id) => R.unitById(S, id);
const info = (key) => ALLIES.find((a) => a.key === key);
const KINDS = ['aim', 'supp', 'assault', 'demo'];
const KNAME = { aim: '조준 사격', supp: '제압 사격', assault: '근접 돌격', demo: '육박 공격' };

function nameOf(u) {
  if (!u) return '';
  if (u.side === 'ally') return info(u.key).name;
  if (u.named) return '정찰대장 ' + u.name;
  return u.name;
}
function shortOf(u) {
  if (u.side === 'ally') return info(u.key).short;
  if (u.named) return '명준';
  if (u.kind === 'veh') return 'SU';
  return u.name.slice(0, 2);
}
function visSet(st) {
  const v = new Set();
  for (const u of st.units) if (u.side === 'enemy' && (u.status === 'wreck' || R.sideSees(st, 'ally', u))) v.add(u.id);
  return v;
}
const thrFn = (st) => (u) => R.thrOf(st, u);

// ───────── 대상 고르기
function targetsOf(u, kind) {
  if (!u || u.acted || !R.isActive(u) || S.phase !== 'player') return [];
  return S.units.filter((t) => t.side === 'enemy' && R.canTarget(S, u, t, kind));
}
function attackables(u) { const set = new Set(); for (const k of KINDS) for (const t of targetsOf(u, k)) set.add(t); return [...set]; }
const kindsFor = (u, t) => KINDS.filter((k) => R.canTarget(S, u, t, k));
function healTargets(u) {
  if (!u || !u.medic || u.acted || u.heals <= 0 || !R.isActive(u)) return [];
  return S.units.filter((t) => t.side === 'ally' && R.isActive(t) && R.dist(t.x, t.z, u.x, u.z) <= 1.5 && (t.hp < t.maxHp || t.supp > 0));
}
const holdTargets = () => (S.cp >= 2 ? S.units.filter((t) => t.side === 'ally' && R.isActive(t) && !t.hold) : []);

// ───────── 저장
function save() { if (S && !S.result) store.set(SAVE_KEY, { S, turnStart }); }
function saveSettings() { store.set(SET_KEY, settings); sfx.on = settings.sound; setMusicOn(settings.music); }

// ───────── 화면 갱신
function refresh() {
  if (!S) return;
  view.sync(S, visSet(S), thrFn(S));
  view.setFog(R.fogOn(S));
  view.setPlans(settings.intent && S.phase === 'player' && !S.result ? R.previewPlans(S) : [], S);
  view.setGhosts(Object.entries(S.seen).filter(([id, g]) => !g.vis && U(id) && R.isActive(U(id))).map(([, g]) => g));
  drawOverlay();
  view.setSelected(sel);
  hud();
}

function strikeOverlay(st, o) {
  o.danger = []; o.allyStrike = [];
  for (const k of st.strikes) (k.side === 'enemy' ? o.danger : o.allyStrike).push(...R.strikeTiles(k.x, k.z));
  return o;
}

function drawOverlay() {
  const o = strikeOverlay(S, { move: [], path: [], targets: [], cursor: [], spot: [], range: [], armed: [] });
  for (const sp of SPOTS) if (!S.items.includes(sp.key) && R.sideSeesTile(S, 'ally', sp.x, sp.z)) o.spot.push(sp);
  const u = sel && U(sel);
  if (u && R.isActive(u) && S.phase === 'player' && !busy) {
    if (mode === 'idle' && !u.moved) for (const n of R.reach(S, u).values()) if (!n.passOnly && !(n.x === u.x && n.z === u.z)) o.move.push(n);
    if (pend && pend.type === 'move') { o.path = R.pathFrom(R.reach(S, u), pend.x, pend.z); o.cursor = [pend]; }
    if (mode === 'idle') for (const t of attackables(u)) o.targets.push({ x: t.x, z: t.z });
    if (mode === 'target') for (const t of targetsOf(u, tkind)) o.targets.push({ x: t.x, z: t.z });
    if (mode === 'face') o.faceArrows = [0, 1, 2, 3].map((d) => ({ x: u.x, z: u.z, dir: d }));
    if (mode === 'heal') for (const t of healTargets(u)) o.targets.push({ x: t.x, z: t.z, color: 0x4fd18b });
    if (mode === 'skill') for (const t of R.skillTargets(S, u.id)) o.targets.push({ x: t.x, z: t.z, color: 0x4fd18b });
  }
  if (mode === 'hold') for (const t of holdTargets()) o.targets.push({ x: t.x, z: t.z, color: 0x58aaff });
  if (mode === 'react') for (const t of R.reactTargets(S)) o.targets.push({ x: t.x, z: t.z, color: 0x58aaff });
  if (mode === 'arty') {
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) if (R.artyOk(S, x, z)) o.range.push({ x, z });
    if (pend && pend.type === 'arty') o.armed = R.strikeTiles(pend.x, pend.z);
  }
  view.setOverlay(o);
  const tg = new Set();
  for (const t of o.targets) { const v = R.unitAt(S, t.x, t.z); if (v) tg.add(v.id); }
  view.markTargets(tg);
}

// ───────── 상단·카드·버튼
function bar(v, max, cls, mark) {
  return `<span class="bar ${cls}"><s style="width:${Math.max(0, Math.min(100, (v / max) * 100))}%"></s>${mark != null ? `<u style="left:${mark}%"></u>` : ''}</span>`;
}
function badge(key, size = '') {
  const a = info(key);
  if (a) return `<span class="badge ${size}" style="--c:${a.color}">${esc(a.short)}</span>`;
  const p = PEOPLE[key];
  if (p && p.short) return `<span class="badge ${size}" style="--c:${p.color}">${esc(p.short)}</span>`;
  return '';
}

function hud() {
  if (!S) return;
  const st = disp || S;
  const fog = R.fogOn(st);
  $('#turn').innerHTML = `<b>옥산포</b><span>${st.turn} / ${MAX_TURN}턴</span><i>${fog ? '안개 · 시야 3' : '맑음 · 시야 5'}</i>${st.phase !== 'player' ? '<em>적 턴</em>' : ''}`;
  let pips = '';
  for (let i = 0; i < 6; i++) pips += `<i class="${i < st.cp ? 'on' : ''}"></i>`;
  $('#cp').innerHTML = `<span>지휘점</span><span class="pips">${pips}</span>`;
  $('#res').innerHTML = `<span title="수류탄 묶음">수류탄 ${st.grenades}</span><span title="포병 사격">포격 ${st.arty}</span>`;
  $('#undo').disabled = busy || !undoStack.length || S.phase !== 'player';
  $('#rewind').disabled = busy || S.rewinds <= 0 || S.phase !== 'player';
  $('#rewind').innerHTML = `되감기 <b>${S.rewinds}</b>`;
  $('#endturn').disabled = busy || S.phase !== 'player';
  $('#cmdbtn').disabled = busy || S.phase !== 'player';
  // 부대원 목록
  $('#roster').innerHTML = ALLIES.map((a) => {
    const u = R.unitById(st, a.key);
    const cls = u.status === 'down' ? 'down' : u.acted && u.moved && !disp ? 'done' : '';
    const sup = R.isActive(u) && R.isSupp(st, u) ? '<i class="sup"></i>' : '';
    return `<button data-id="${a.key}" class="${cls} ${sel === a.key ? 'sel' : ''}" style="--c:${a.color}"><b>${esc(a.short)}</b>${bar(u.hp, u.maxHp, 'hp')}${sup}</button>`;
  }).join('');
  card();
  actions();
  hint();
}

function card() {
  const box = $('#card');
  const u = sel ? U(sel) : inspect ? U(inspect) : null;
  if (!u || screen !== 'game') { box.hidden = true; return; }
  box.hidden = false;
  const thr = R.thrOf(S, u);
  const w = WEAPON[u.weapon];
  if (u.side === 'ally') {
    const a = info(u.key);
    const statusTxt = u.status === 'down' ? '<em class="bad">전투 불능</em>'
      : `<em>${u.moved ? '이동 끝' : '이동 가능'} · ${u.acted ? '행동 끝' : '행동 가능'}</em>${u.ow ? '<em class="ok">경계 중</em>' : ''}${u.hold ? '<em class="ok">결사 사수</em>' : ''}${R.isRouting(S, u) ? '<em class="bad">패주</em>' : R.isSupp(S, u) ? '<em class="bad">제압됨</em>' : ''}`;
    const ammo = w.pow ? ` · 탄 ${u.ammo}` : '';
    const gun = u.gunner ? ` · 대전차포탄 ${S.gunAmmo}` : '';
    const extra = u.medic ? ` · 치료 ${u.heals}회` : '';
    box.innerHTML = `
      <div class="ch">${badge(u.key, 'lg')}<div><b>${esc(a.name)}</b><small>${esc(a.rank)} · ${esc(a.role)}</small></div></div>
      <div class="st">${statusTxt}</div>
      <div class="ln"><span>체력</span>${bar(u.hp, u.maxHp, 'hp')}<b>${u.hp}/${u.maxHp}</b></div>
      <div class="ln"><span>제압</span>${bar(u.supp, thr * 2, 'sp', 50)}<b>${u.supp}/${thr}</b></div>
      <div class="ln wp">${esc(w.name)}${ammo}${gun}${extra}</div>
      <div class="sk"><b>${esc(a.skill.name)}</b> ${esc(a.skill.text)}${u.skillUsed ? ' <em>(사용함)</em>' : ''}</div>
      <div class="tr">${esc(a.trait)}</div>`;
  } else {
    const plans = R.previewPlans(S);
    const p = plans.find((q) => q.id === u.id);
    let intent = '안개 속 — 알 수 없음';
    if (u.kind === 'static') intent = '정찰대장이 보는 곳에 포격 예고';
    else if (!R.isActive(u)) intent = '-';
    else if (p) {
      if (p.surrender) intent = '항복';
      else if (p.flee) intent = '북쪽으로 후퇴';
      else {
        const mv = p.path.length > 1 ? `${p.path.length - 1}칸 이동 후 ` : '';
        const t = p.act.target ? U(p.act.target) : null;
        const an = { aim: '조준 사격', supp: '제압 사격', assault: '근접 돌격', rest: '재정비', none: '대기' }[p.act.type] || '대기';
        intent = `${mv}${t ? nameOf(t) + ' ' : ''}${an}`;
      }
    }
    const arm = u.armor ? `<div class="ln wp">장갑 정면 ${u.armor[0]} · 측면 ${u.armor[1]} · 후면 ${u.armor[2]}${u.immobile ? ' · <em class="ok">궤도 파손</em>' : ''}</div>` : '';
    const st = u.status === 'wreck' ? '<em class="ok">격파</em>' : R.isRouting(S, u) ? '<em class="ok">패주</em>' : R.isSupp(S, u) ? '<em class="ok">제압됨</em>' : '';
    box.innerHTML = `
      <div class="ch"><span class="badge lg foe">${esc(shortOf(u))}</span><div><b>${esc(nameOf(u))}</b><small>북한군${u.flank ? ' · 측면 우회조' : ''}</small></div></div>
      <div class="st">${st}</div>
      <div class="ln"><span>체력</span>${bar(u.hp, u.maxHp, 'hp foe')}<b>${u.hp}/${u.maxHp}</b></div>
      ${u.kind === 'inf' ? `<div class="ln"><span>제압</span>${bar(u.supp, thr * 2, 'sp', 50)}<b>${u.supp}/${thr}</b></div>` : ''}
      <div class="ln wp">${esc(w.name)}</div>${arm}
      <div class="sk"><b>다음 행동</b> ${esc(intent)}</div>`;
  }
}

function actionList(u) {
  const L = [];
  if (!u || u.side !== 'ally' || !R.isActive(u)) return L;
  const can = S.phase === 'player' && !busy;
  const w = WEAPON[u.weapon];
  const done = u.acted ? '이미 행동함' : null;
  if (w.pow > 0) {
    for (const k of ['aim', 'supp', 'assault']) {
      const n = targetsOf(u, k).length;
      const why = done || (k === 'assault' ? (R.isSupp(S, u) ? '제압된 상태라 돌격 못 함' : '바로 옆 적에게만 쓸 수 있음') : k === 'supp' && u.ammo < 2 ? '탄이 모자람' : '사거리 안에 보이는 적 없음');
      L.push({ k, label: KNAME[k], on: can && n > 0, why });
    }
  }
  if (!u.medic && !u.observer && S.units.some((e) => e.side === 'enemy' && e.kind === 'veh' && e.immobile && R.isActive(e))) {
    L.push({ k: 'demo', label: `육박 (${S.grenades})`, on: can && targetsOf(u, 'demo').length > 0, why: done || (S.grenades <= 0 ? '수류탄 묶음 없음' : '궤도가 끊긴 자주포 바로 옆에서만') });
  }
  if (w.pow > 0) {
    const why = u.key === 'jang' ? '다혈질 — 장태호는 경계를 못 함' : done || (w.noMoveFire && u.moved ? '기관총은 이동한 턴에 경계 못 함' : '');
    L.push({ k: 'ow', label: '경계', on: can && !u.acted && u.key !== 'jang' && !(w.noMoveFire && u.moved), why });
  }
  L.push({ k: 'rest', label: '정비', on: can && !u.acted && u.supp > 0, why: done || '제압이 없음' });
  if (u.medic) L.push({ k: 'heal', label: `치료 (${u.heals})`, on: can && healTargets(u).length > 0, why: done || (u.heals <= 0 ? '치료 횟수 없음' : '바로 옆에 다친 부대원 없음') });
  if (u.key === 'han' || u.key === 'yoon') {
    L.push({ k: 'skill', label: info(u.key).skill.name, on: can && R.skillTargets(S, u.id).length > 0, why: u.skillUsed ? '이미 사용함' : done || (u.key === 'yoon' ? '바로 옆에 쓰러진 부대원 없음' : '3칸 안에 부대원 없음') });
  }
  if (R.spotAt(S, u.x, u.z)) L.push({ k: 'inv', label: '조사', on: can && !u.acted, why: done });
  L.push({ k: 'face', label: '방향', on: can, why: '' });
  L.push({ k: 'wait', label: '대기', on: can && !(u.acted && u.moved), why: '' });
  return L;
}

function actions() {
  const box = $('#actions');
  const u = sel && U(sel);
  const L = screen === 'game' ? actionList(u) : [];
  box.hidden = !L.length;
  document.body.classList.toggle('noact', box.hidden);
  box.innerHTML = L.map((a) => `<button data-k="${a.k}" class="${a.on ? '' : 'off'} ${(mode === 'target' && tkind === a.k) || mode === a.k ? 'on' : ''}">${esc(a.label)}</button>`).join('');
  box._list = L;
}

function hint() {
  const h = $('#hint');
  let t = '';
  if (busy) t = '';
  else if (mode === 'target') t = `${KNAME[tkind]} — 노릴 적을 누름 · 빈 곳을 누르면 취소`;
  else if (mode === 'heal') t = '치료할 부대원을 누름';
  else if (mode === 'skill') t = sel === 'han' ? '다시 행동시킬 부대원을 누름 (3칸 안 아군 모두 제압 −3)' : '살릴 부대원을 누름';
  else if (mode === 'hold') t = '결사 사수 — 이번 적 턴에 버틸 부대원을 누름';
  else if (mode === 'react') t = '재행동 — 다시 행동할 부대원을 누름';
  else if (mode === 'arty') t = '포병 사격 — 마영숙이 보는 칸 중 포격할 곳을 누름';
  else if (mode === 'face') t = '노란 화살표로 바라볼 방향을 고름';
  else if (pend && pend.type === 'move') t = '같은 칸을 한 번 더 누르면 이동';
  h.textContent = t;
  h.hidden = !t;
}

// ───────── 알림·배너·대사
let toastTimer = 0;
function toast(t, ms = 2400) {
  const e = $('#toast'); e.textContent = t; e.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (e.hidden = true), ms);
}
async function banner(t, sub = '', ms = 1100) {
  const e = $('#banner'); e.innerHTML = `<b>${esc(t)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}`;
  e.hidden = false; e.classList.remove('go'); void e.offsetWidth; e.classList.add('go');
  await view.wait(ms * (settings.fast ? 0.6 : 1));
  e.hidden = true;
}

let dlgResolve = null, dlgQueue = [];
function say(lines) {
  if (!lines) return Promise.resolve();
  if (!Array.isArray(lines)) lines = [lines];
  return new Promise((res) => {
    dlgQueue = lines.slice();
    dlgResolve = res;
    nextLine();
  });
}
function nextLine() {
  const box = $('#dlg');
  const l = dlgQueue.shift();
  if (!l) { box.hidden = true; document.body.classList.remove('dlg'); const r = dlgResolve; dlgResolve = null; if (r) r(); return; }
  const a = info(l.who), p = PEOPLE[l.who];
  const name = a ? `${a.name} ${a.rank}` : p && p.name ? p.name : '';
  box.className = l.who === 'narr' ? 'narr' : l.who === 'lee' ? 'foe' : '';
  box.innerHTML = `${l.who !== 'narr' ? badge(l.who, 'xl') : ''}<div class="tx">${name ? `<b>${esc(name)}</b>` : ''}<p>${esc(l.text)}</p></div><i class="more">▼</i>`;
  box.hidden = false;
  document.body.classList.add('dlg');
  snd('click');
}
const dlgOpen = () => !$('#dlg').hidden;

// ───────── 선택
function select(id) {
  sel = id; inspect = null; mode = 'idle'; tkind = null; pend = null;
  closePredict();
  if (id) { const u = U(id); if (u) view.focus(u.x, u.z, 350); snd('click'); }
  refresh();
}
function cancelMode() { mode = 'idle'; tkind = null; pend = null; closePredict(); refresh(); }

// ───────── 누르기
function onTap(cx, cy) {
  if (busy || screen !== 'game' || dlgOpen() || !$('#sheet').hidden) return;
  unlock();
  const p = view.pick(cx, cy);
  if (p.faceDir != null && mode === 'face' && sel) { R.actFace(S, sel, p.faceDir); snd('click'); save(); mode = 'idle'; refresh(); return; }
  if (!p.tile) return;
  const vis = visSet(S);
  let u = p.unitId ? U(p.unitId) : R.unitAt(S, p.tile.x, p.tile.z);
  if (u && u.side === 'enemy' && !vis.has(u.id)) u = null;
  handle(u, p.tile);
}

function handle(u, tile) {
  const p = { tile };
  const me = sel && U(sel);
  switch (mode) {
    case 'target':
      if (u && u.side === 'enemy' && targetsOf(me, tkind).includes(u)) return openPredict(me, u, tkind);
      return cancelMode();
    case 'heal':
      if (u && healTargets(me).includes(u)) return act(() => R.actHeal(S, me.id, u.id), false);
      return cancelMode();
    case 'skill':
      if (u && R.skillTargets(S, me.id).includes(u)) return act(() => R.actSkill(S, me.id, u.id), false);
      return cancelMode();
    case 'hold':
      if (u && holdTargets().includes(u)) return act(() => R.cmdHold(S, u.id), false);
      return cancelMode();
    case 'react':
      if (u && R.reactTargets(S).includes(u)) { const id = u.id; return act(() => R.cmdReact(S, id), false).then(() => select(id)); }
      return cancelMode();
    case 'arty':
      if (R.artyOk(S, p.tile.x, p.tile.z)) { pend = { type: 'arty', x: p.tile.x, z: p.tile.z }; drawOverlay(); openArty(); view.focus(pend.x, pend.z, 350, 3); }
      else { toast('포병 사격 취소 — 마영숙이 보는 칸(노란 칸)만 고를 수 있음'); cancelMode(); }
      return;
    case 'face':
      return cancelMode();
  }
  if (u && u.side === 'ally') {
    if (u.id === sel && !pend) return select(null);
    return select(u.id);
  }
  if (u && u.side === 'enemy') {
    if (me && R.isActive(me) && !me.acted && S.phase === 'player') {
      const ks = kindsFor(me, u);
      if (ks.length) return openPredict(me, u, ks[0]);
    }
    inspect = u.id; sel = null; pend = null; closePredict(); refresh();
    return;
  }
  if (me && R.isActive(me) && !me.moved) {
    const n = R.reach(S, me).get(p.tile.x + ',' + p.tile.z);
    if (n && !n.passOnly && !(n.x === me.x && n.z === me.z)) {
      if (pend && pend.type === 'move' && pend.x === n.x && pend.z === n.z) { pend = null; return act(() => R.actMove(S, me.id, n.x, n.z), false); }
      pend = { type: 'move', x: n.x, z: n.z };
      snd('click');
      drawOverlay(); hint(); tileInfo(n.x, n.z, `여기까지 이동력 ${n.cost}`);
      return;
    }
  }
  pend = null;
  tileInfo(p.tile.x, p.tile.z);
  drawOverlay(); hint();
}

function tileInfo(x, z, pre = '') {
  const t = R.tileAt(S, x, z);
  if (!t) return;
  const cov = t.cover === 2 ? '완전엄폐' : t.cover === 1 ? '반엄폐' : '엄폐 없음';
  const dir = t.cover ? (t.omni ? '(모든 방향)' : '(정면만)') : '';
  const bits = [pre, t.name, `${cov}${dir}`, t.impass ? '지나갈 수 없음' : pre ? '' : `이동 비용 ${t.cost}`, t.level ? `고도 ${t.level}단` : '', !t.veh && !t.impass ? '차량 못 들어감' : '', t.conceal ? '숨기 좋음' : '', x === OBJECTIVE.x && z === OBJECTIVE.z ? '★ 지켜야 할 곳' : ''];
  const sp = R.spotAt(S, x, z);
  if (sp && R.sideSeesTile(S, 'ally', x, z)) bits.push('무언가 있음 — 부대원이 올라가 조사');
  toast(bits.filter(Boolean).join(' · '), 3200);
}

// ───────── 예측창
let pred = null;
function openPredict(att, tgt, kind) {
  mode = 'target'; tkind = kind; pend = null;
  pred = { att: att.id, tgt: tgt.id, kind };
  const box = $('#predict');
  const ks = kindsFor(att, tgt);
  let body = '';
  if (kind === 'supp') {
    const si = R.suppInfo(S, att, tgt);
    body = `<div class="big"><b>제압</b><span>명중 판정 없음</span></div>
      <div class="row">${esc(nameOf(tgt))} 제압 <b>+${si.main}</b>${si.cover ? ` (엄폐로 −${si.cover})` : ''}</div>
      ${si.side.length ? `<div class="row">양옆 칸 적에게 제압 +${si.side[0].amt}</div>` : ''}
      <div class="row">탄 2 소모 · 지금 제압 ${tgt.supp}/${R.thrOf(S, tgt)} → ${tgt.supp + si.main}</div>
      ${tgt.supp + si.main >= R.thrOf(S, tgt) * 2 ? '<div class="good">패주시킬 수 있음</div>' : tgt.supp + si.main >= R.thrOf(S, tgt) ? '<div class="good">제압할 수 있음 (적 이동 1칸, 명중 −30)</div>' : ''}`;
  } else {
    const ai = R.attackInfo(S, att, tgt, { kind });
    const parts = ai.parts.map(([n, v]) => `<li><span>${esc(n)}</span><b>${v > 0 && n !== ai.parts[0][0] ? '+' : ''}${v === 0 ? '' : v}</b></li>`).join('');
    const kill = ai.dmg >= tgt.hp;
    let warn = '';
    if (kind === 'assault' && !R.isSupp(S, tgt) && WEAPON[tgt.weapon].pow > 0) warn = `<div class="warn">제압되지 않은 적 — 먼저 70%로 반격 (피해 ${WEAPON[tgt.weapon].pow})</div>`;
    if (kind === 'aim' && att.gunner && tgt.kind === 'veh') warn += `<div class="good">대전차포 · 맞으면 궤도 파손 (남은 포탄 ${S.gunAmmo})</div>`;
    if (kind === 'demo') warn += `<div class="row">수류탄 묶음 1개 사용 (남은 ${S.grenades})</div>`;
    body = `<div class="big"><b>${ai.pct}%</b><span>명중</span></div>
      <div class="row">피해 <b>${ai.dmg}</b> · ${R.REL_NAME[ai.dir]}${ai.dir ? ` (×${[1, 1.25, 1.5][ai.dir]})` : ''}${tgt.kind === 'veh' && tgt.armor ? ` · 장갑 ${tgt.armor[ai.dir]}` : ''}${kill ? ' · <em>쓰러뜨릴 수 있음</em>' : ''}</div>
      ${tgt.kind !== 'veh' && kind !== 'demo' ? `<div class="row">맞으면 제압 +${ai.supHit} · 빗나가도 +${ai.supMiss}</div>` : ''}
      <ul class="parts">${parts}</ul>${warn}`;
  }
  box.innerHTML = `
    <div class="tabs">${ks.map((k) => `<button data-kind="${k}" class="${k === kind ? 'on' : ''}">${KNAME[k]}</button>`).join('')}</div>
    <div class="who">${badge(att.key)} <span>→</span> <span class="badge foe">${esc(shortOf(tgt))}</span> <b>${esc(nameOf(tgt))}</b> <small>체력 ${tgt.hp}/${tgt.maxHp}</small></div>
    ${body}
    <div class="btns"><button class="no">취소</button><button class="go">확정</button></div>`;
  box.hidden = false;
  inspect = null;
  view.focus((att.x + tgt.x) / 2, (att.z + tgt.z) / 2, 350, 2.6);
  snd('click');
  refresh();
}
function closePredict() { $('#predict').hidden = true; pred = null; }

function openArty() {
  const box = $('#predict');
  const ma = U('ma');
  const civil = R.strikeHasCivil(S, pend.x, pend.z);
  const allies = R.strikeTiles(pend.x, pend.z).map((t) => R.unitAt(S, t.x, t.z)).filter((u) => u && u.side === 'ally' && R.isActive(u));
  const foes = R.strikeTiles(pend.x, pend.z).map((t) => R.unitAt(S, t.x, t.z)).filter((u) => u && u.side === 'enemy' && R.isActive(u) && visSet(S).has(u.id));
  box.innerHTML = `
    <div class="who"><b>포병 사격</b> <small>지휘점 3 · 남은 포격 ${S.arty}회</small></div>
    <div class="big"><b>${S.artyHit}%</b><span>칸마다 명중</span></div>
    <div class="row">3×3 칸 · 맞으면 피해 4(차량 3, 완전엄폐 2) · 제압 +4</div>
    <div class="row">보통은 다음 턴 시작에 떨어짐 — 적도 예고를 보고 피함</div>
    ${foes.length ? `<div class="good">범위 안 적: ${foes.map((u) => esc(nameOf(u))).join(', ')}</div>` : ''}
    ${civil ? '<div class="warn">마을(민간인)이 범위 안 — 전공 감점</div>' : ''}
    ${allies.length ? `<div class="warn">아군 ${allies.map((u) => esc(info(u.key).short)).join(', ')} 범위 안</div>` : ''}
    <div class="btns"><button class="no">취소</button><button class="arty-next">다음 턴 포격</button>${ma && !ma.skillUsed ? '<button class="arty-now go">좌표 하달 · 바로</button>' : ''}</div>`;
  box.hidden = false;
}

// ───────── 행동 실행
async function act(fn, random) {
  const before = R.clone(S);
  const res = fn();
  if (!Array.isArray(res)) { S = before; if (res && res.error) { toast(res.error); snd('bad'); } refresh(); return false; }
  // 주사위를 굴렸거나 새 적을 발견했으면 무를 수 없음 (정찰 후 무르기 방지)
  const before0 = visSet(before), found = [...visSet(S)].some((id) => !before0.has(id));
  if (random || found) undoStack = []; else undoStack.push(before);
  if (!random && found) toast('새 적을 발견함 — 이 행동은 무를 수 없음');
  mode = 'idle'; tkind = null; pend = null;
  closePredict();
  busy = true; refresh();
  await playEvents(R.clone(before), res);
  busy = false;
  R.updateSeen(S);
  save();
  if (S.result) { await finish(); return true; }
  refresh();
  return true;
}

async function endTurn(force) {
  if (busy || S.phase !== 'player') return;
  const idle = S.units.filter((u) => u.side === 'ally' && R.isActive(u) && !u.acted);
  if (idle.length && !force) {
    openSheet(`<h3>턴 종료</h3><p>아직 행동하지 않은 부대원 ${idle.length}명: ${idle.map((u) => esc(info(u.key).short)).join(', ')}</p>
      <div class="btns"><button data-close>계속 지휘</button><button class="go" data-do="end">턴 종료</button></div>`);
    return;
  }
  closeSheet();
  sel = null; inspect = null; mode = 'idle'; pend = null; closePredict();
  const before = R.clone(S);
  const evs = R.endPlayerTurn(S);
  busy = true; refresh();
  await playEvents(R.clone(before), evs);
  busy = false;
  R.updateSeen(S);
  if (S.result) { await finish(); return; }
  turnStart = R.clone(S); undoStack = [];
  save();
  refresh();
}

function undo() {
  if (busy || !undoStack.length) return;
  S = undoStack.pop();
  mode = 'idle'; pend = null; closePredict();
  view.resetUnits();
  snd('click'); save(); refresh();
}
function rewind() {
  if (busy || S.rewinds <= 0) return;
  openSheet(`<h3>되감기</h3><p>이번 턴을 처음으로 되돌림 (남은 ${S.rewinds}회). 같은 순서로 다시 쏘면 결과도 같음.</p>
    <div class="btns"><button data-close>취소</button><button class="go" data-do="rewind">되감기</button></div>`);
}
function doRewind() {
  const left = S.rewinds - 1;
  S = R.clone(turnStart); S.rewinds = left; turnStart.rewinds = left;
  undoStack = []; sel = null; inspect = null; mode = 'idle'; pend = null; closePredict(); closeSheet();
  view.resetUnits();
  save(); refresh();
  banner('되감기', `${S.turn}턴 처음으로`);
}

// ───────── 이벤트 연출
async function playEvents(D, evs) {
  const sp = settings.fast ? 0.5 : 1;
  const W8 = (ms) => view.wait(ms * sp);
  const sync = () => { view.sync(D, visSet(D), thrFn(D)); hud(); };
  const ovl = () => { const o = strikeOverlay(D, {}); view.setOverlay(o); };
  view.setPlans([], D); view.setOverlay({}); view.setGhosts([]); view.markTargets(new Set());
  disp = D;
  try { await runEvents(D, evs, sp, W8, sync, ovl); } finally { disp = null; }
}

async function runEvents(D, evs, sp, W8, sync, ovl) {
  for (const e of evs) {
    switch (e.t) {
      case 'move': {
        const u = R.unitById(D, e.id);
        const vs = u.side === 'ally' || visSet(D).has(u.id);
        const last = e.path[e.path.length - 1];
        u.x = last.x; u.z = last.z;
        if (e.path.length > 1) u.facing = R.stepDir(e.path[e.path.length - 2], last);
        const ve = u.side === 'ally' || visSet(D).has(u.id);
        if ((vs || ve) && e.path.length > 1) {
          const rec = view.units.get(u.id);
          if (rec) { rec.holder.visible = true; rec.tag.style.display = ''; }
          if (u.side === 'enemy' || e.rout) { view.focus(last.x, last.z, 380 * sp); await W8(200); }
          snd('step');
          await view.moveUnit(u.id, e.path, (u.kind === 'veh' ? 3.5 : 4.5) / sp);
        }
        sync();
        if (e.rout) { view.floatText(u.x, u.z, '패주', 'bad'); await W8(400); }
        break;
      }
      case 'shot': {
        const a = R.unitById(D, e.att), t = R.unitById(D, e.tgt);
        if (a.side === 'enemy' || e.ow || e.kind === 'counter') { view.focus((a.x + t.x) / 2, (a.z + t.z) / 2, 350 * sp); await W8(250); }
        if (e.ow) view.floatText(a.x, a.z, '경계 사격', 'info');
        if (e.kind === 'counter') view.floatText(a.x, a.z, '반격', 'bad');
        if (e.kind === 'assault') view.floatText(a.x, a.z, '돌격!', 'info');
        if (e.kind === 'demo') view.floatText(a.x, a.z, '육박!', 'info');
        const big = e.at || a.kind === 'veh' || e.kind === 'demo';
        const auto = ['mg', 'dp27', 'ppsh'].includes(a.weapon) && !e.at;
        snd(big ? 'cannon' : auto ? 'mg' : 'rifle');
        R.faceToward(a, t.x, t.z);
        await view.shot(a.id, t.id, e.hit, { big, veh: a.kind === 'veh', gun: e.at, burst: auto ? 4 : 1 });
        if (e.hit) {
          t.hp = Math.max(0, t.hp - e.dmg);
          view.floatText(t.x, t.z, `-${e.dmg}${e.dir ? ' ' + R.REL_NAME[e.dir] : ''}`, t.side === 'ally' ? 'bad' : 'hit');
          if (t.side === 'ally') buzz(50);
        } else view.floatText(t.x, t.z, `빗나감 (${e.pct}%)`, 'miss');
        sync();
        await W8(420);
        break;
      }
      case 'supp': {
        const a = R.unitById(D, e.att), t = R.unitById(D, e.tgt);
        if (a.side === 'enemy' || e.ow) { view.focus((a.x + t.x) / 2, (a.z + t.z) / 2, 350 * sp); await W8(250); }
        if (e.ow) view.floatText(a.x, a.z, '경계 사격', 'info');
        R.faceToward(a, t.x, t.z);
        snd(['mg', 'dp27'].includes(a.weapon) ? 'mg' : 'rifle');
        await view.shot(a.id, t.id, false, { burst: 5 });
        for (const h of e.hits) {
          const u = R.unitById(D, h.id);
          u.supp += h.amt;
          view.floatText(u.x, u.z, `제압 +${h.amt}`, 'supp');
        }
        sync();
        await W8(420);
        break;
      }
      case 'strike': {
        view.focus(e.x, e.z, 400 * sp); await W8(350);
        view.floatText(e.x, e.z, e.side === 'ally' ? '아군 포격' : '적 박격포', e.side === 'ally' ? 'info' : 'bad');
        for (const t of R.strikeTiles(e.x, e.z)) if ((t.x * 7 + t.z * 3 + e.x) % 3 !== 0) view.explode(t.x, t.z, false);
        view.explode(e.x, e.z, true); snd('boom'); buzz(120);
        D.strikes = D.strikes.filter((k) => !(k.x === e.x && k.z === e.z && k.side === e.side));
        for (const r of e.res) {
          const u = R.unitById(D, r.id);
          u.supp += r.hit ? 4 : 2;
          if (r.hit) { u.hp = Math.max(0, u.hp - r.dmg); view.floatText(u.x, u.z, `-${r.dmg}`, u.side === 'ally' ? 'bad' : 'hit'); }
          else view.floatText(u.x, u.z, '빗나감', 'miss');
        }
        if (e.civil) view.floatText(e.x, e.z + 1, '민간인 피해', 'bad');
        D.tiles = { ...S.tiles };
        ovl(); sync();
        await W8(800);
        break;
      }
      case 'mark': {
        D.strikes.push({ side: e.side, x: e.x, z: e.z, turn: D.turn + 1 });
        view.focus(e.x, e.z, 350 * sp);
        view.floatText(e.x, e.z, e.side === 'enemy' ? '박격포 예고' : '포격 요청', e.side === 'enemy' ? 'bad' : 'info');
        ovl();
        await W8(e.side === 'enemy' ? 900 : 500);
        break;
      }
      case 'spawn': {
        const u = R.unitById(D, e.id); u.status = 'ok'; sync();
        if (visSet(D).has(u.id)) { view.focus(u.x, u.z, 350 * sp); view.floatText(u.x, u.z, '증원', 'bad'); await W8(500); }
        break;
      }
      case 'down': {
        const u = R.unitById(D, e.id); u.status = 'down'; u.ow = false; sync();
        view.floatText(u.x, u.z, '전투 불능', 'bad'); buzz(200);
        await W8(500);
        if (!saidDown && u.key !== 'han') { saidDown = true; await say(STORY.down); }
        break;
      }
      case 'dead': { const u = R.unitById(D, e.id); u.status = 'dead'; view.floatText(u.x, u.z, '격멸', 'hit'); await W8(300); sync(); break; }
      case 'wreck': {
        const u = R.unitById(D, e.id); u.status = 'wreck';
        view.explode(u.x, u.z, true); snd('boom'); buzz(150);
        view.floatText(u.x, u.z, '격파!', 'hit'); sync(); await W8(700); break;
      }
      case 'immob': { const u = R.unitById(D, e.id); u.immobile = true; view.floatText(u.x, u.z, '궤도 파손!', 'hit'); sync(); await W8(500); break; }
      case 'retreat': { const u = R.unitById(D, e.id); u.status = 'retreated'; view.floatText(u.x, u.z, '후퇴', 'hit'); await W8(400); sync(); break; }
      case 'fled': { const u = R.unitById(D, e.id); u.status = 'fled'; sync(); break; }
      case 'surrender': { const u = R.unitById(D, e.id); u.status = 'captured'; view.floatText(u.x, u.z, '항복 — 포로', 'hit'); await W8(600); sync(); break; }
      case 'rout': { const u = R.unitById(D, e.id); view.floatText(u.x, u.z, '패주', 'bad'); break; }
      case 'rest': { const u = R.unitById(D, e.id); u.supp = 0; if (visSet(D).has(u.id)) view.floatText(u.x, u.z, '재정비', 'miss'); sync(); break; }
      case 'heal': { const t = R.unitById(D, e.tgt); t.hp = Math.min(t.maxHp, t.hp + e.amt); t.supp = Math.max(0, t.supp - 3); view.floatText(t.x, t.z, `+${e.amt}`, 'heal'); snd('ok'); sync(); await W8(500); break; }
      case 'skill': {
        snd('ok');
        await banner(e.name, nameOf(R.unitById(D, e.id)), 900);
        if (e.ids) for (const id of e.ids) { const o = R.unitById(D, id); o.supp = Math.max(0, o.supp - 3); view.floatText(o.x, o.z, '제압 −3', 'heal'); }
        if (e.name === '야전 수술') { const t = R.unitById(D, e.tgt); t.status = 'ok'; t.hp = 5; t.supp = 0; view.floatText(t.x, t.z, '복귀', 'heal'); }
        sync(); await W8(400); break;
      }
      case 'item': await itemPopup(e.key); D.items.push(e.key); break;
      case 'say': await say(STORY[e.lines]); break;
      case 'phase': D.phase = 'enemy'; hud(); music('enemy'); await banner('적 턴', `${e.turn}턴`); break;
      case 'turn':
        D.turn = e.turn; D.phase = 'player';
        music('battle');
        view.setFog(R.fogOn(D)); sync();
        await banner(`${e.turn}턴`, e.turn === MAX_TURN ? '마지막 턴 — 이번 적 턴만 버티면 승리' : '아군 턴');
        break;
      default: break;
    }
  }
}

function itemPopup(key) {
  const it = ITEMS[key];
  snd('ok');
  return new Promise((res) => {
    openSheet(`<h3>전리품 획득</h3><p class="item"><b>${esc(it.name)}</b>${esc(it.text)}</p><div class="btns"><button class="go" data-close>확인</button></div>`, res);
  });
}

// ───────── 결과
async function finish() {
  const win = S.result.win;
  sel = null; refresh();
  music(win ? 'victory' : 'defeat');
  await say(win ? STORY.victory : STORY.defeat);
  store.del(SAVE_KEY);
  const sc = R.score(S);
  const rows = sc.rows.map(([n, v, m]) => `<tr><td>${esc(n)}</td><td><b>${v}</b>/${m}</td></tr>`).join('');
  const items = S.items.length ? S.items.map((k) => `<li><b>${esc(ITEMS[k].name)}</b> ${esc(ITEMS[k].text)}</li>`).join('') : '<li>없음 — 봉의산 꼭대기, 자주포 2대 격파, 적 정찰대장에 단서가 있음</li>';
  const downs = S.units.filter((u) => u.side === 'ally' && u.status === 'down').map((u) => info(u.key).short);
  const box = $('#result');
  box.innerHTML = `
    <div class="rbox">
      <div class="rhead ${win ? 'win' : 'lose'}"><span>${win ? '승리' : '패배'}</span><b>${esc(S.result.why)}</b></div>
      ${win ? `<div class="grade"><b>${sc.grade}</b><span>전공 ${sc.total}점 / ${sc.max}</span></div>` : ''}
      <table>${rows}</table>
      <h4>전리품</h4><ul>${items}</ul>
      ${downs.length ? `<p class="sm">쓰러진 부대원: ${downs.join(', ')} — 전투 뒤 의무대로 후송됨</p>` : ''}
      <div class="btns"><button data-do="title">처음 화면</button><button class="go" data-do="retry">다시 도전</button></div>
    </div>`;
  box.hidden = false;
  screen = 'result';
  hud();
}

// ───────── 시트(모달)
let sheetCb = null;
function openSheet(html, cb) {
  const s = $('#sheet');
  s.querySelector('.in').innerHTML = html;
  s.hidden = false; sheetCb = cb || null;
}
function closeSheet() {
  const s = $('#sheet');
  if (s.hidden) return;
  s.hidden = true;
  const cb = sheetCb; sheetCb = null;
  if (cb) cb();
}

function openCommands() {
  if (busy || S.phase !== 'player') return;
  const ma = U('ma');
  const reactN = R.reactTargets(S).length;
  const artyWhy = S.arty <= 0 ? '포격 횟수를 다 씀' : !R.isActive(ma) ? '마영숙이 쓰러짐' : R.isSupp(S, ma) ? '마영숙이 제압됨' : S.cp < 3 ? '지휘점 부족' : '';
  const reactWhy = S.cp < 3 ? '지휘점 부족' : S.flags.reactTurn === S.turn ? '이번 턴에 이미 씀' : !R.isActive(U('han')) ? '한도윤이 쓰러짐' : reactN ? '' : '한도윤 2칸 안에 행동을 마친 부대원 없음';
  const row = (k, why, extra = '') => {
    const c = R.CMD[k];
    return `<button class="cmd ${why ? 'off' : ''}" data-cmd="${k}"><b>${esc(c.name)}</b><span class="cost">${c.cp}</span><small>${esc(c.text)}${extra}</small>${why ? `<em>${esc(why)}</em>` : ''}</button>`;
  };
  openSheet(`<h3>지휘 <small>지휘점 ${S.cp}/6 · 턴마다 +3</small></h3>
    ${row('hold', S.cp < 2 ? '지휘점 부족' : '')}
    ${row('react', reactWhy)}
    ${row('arty', artyWhy, ` · 남은 ${S.arty}회 · 명중 ${S.artyHit}%${ma && !ma.skillUsed ? ' · 마영숙 좌표 하달로 1번은 바로 포격' : ''}`)}
    <div class="btns"><button data-close>닫기</button></div>`);
}

function openMenu() {
  openSheet(`<h3>메뉴</h3>
    <div class="opts">
      <label><input type="checkbox" data-set="fast" ${settings.fast ? 'checked' : ''}> 적 턴 빠르게</label>
      <label><input type="checkbox" data-set="music" ${settings.music ? 'checked' : ''}> 배경 음악</label>
      <label><input type="checkbox" data-set="sound" ${settings.sound ? 'checked' : ''}> 효과음·진동</label>
      <label><input type="checkbox" data-set="intent" ${settings.intent ? 'checked' : ''}> 적 행동 예고 화살표</label>
    </div>
    <div class="btns col">
      <button data-do="help">규칙 보기</button>
      <button data-do="cam">시점 처음으로</button>
      <button data-do="restart">이 전투 처음부터</button>
      <button data-do="title">처음 화면</button>
      <button class="go" data-close>계속</button>
    </div>`);
}

function openHelp() {
  openSheet(`<h3>규칙 요약</h3><div class="help">
  <p><b>승리</b> 6턴 동안 우편국(★)을 지킴 · <b>패배</b> 한도윤이 쓰러지거나, 적 턴이 끝날 때 적이 우편국에 있음</p>
  <p><b>턴</b> 부대원마다 이동 1번 + 행동 1번. 부대원을 누르면 갈 수 있는 칸, 같은 칸을 두 번 누르면 이동</p>
  <p><b>명중</b> 무기 기본값 · 높은 곳 +10/단 · 반엄폐 −20, 완전엄폐 −40 (정면에서 쏠 때만) · 사거리 밖 칸당 −10 · 이동 후 −10 · 제압됨 −30 · 2번 연속 빗나가면 +15</p>
  <p><b>피해</b> 정면 ×1 · 측면 ×1.25 · 후면 ×1.5 (차량은 장갑만큼 줄어듦)</p>
  <p><b>제압</b> 맞으면 +2, 빗나가도 +1. 제압 사격은 소총 +3, 기관총 +6(양옆 +3). 문턱을 넘으면 제압됨(이동 1칸·명중 −30), 2배면 패주. 자기 턴이 끝나면 절반으로 줆</p>
  <p><b>근접 돌격</b> 바로 옆 적 · 명중 85% · 피해 1.5배 · 제압 +5. 제압 안 된 적은 먼저 70%로 반격</p>
  <p><b>자주포</b> 장태호가 대전차포 진지(모래주머니 칸)에서 맞히면 궤도 파손 → 바로 옆에서 수류탄 묶음으로 육박 공격 (장태호가 뒤에서 하면 2배)</p>
  <p><b>시야</b> 1~3턴 안개 3칸, 4턴부터 5칸, 높은 곳 +1. 숲·집·마을 안 적은 쏘기 전까지 2칸 밖에선 안 보임</p>
  <p><b>경계</b> 적이 다가와 사거리에 들어오면 바로 사격. 강철수는 2번</p>
  <p><b>지휘점</b> 턴마다 +3 (최대 6) · 결사 사수 2 · 재행동 3 · 포병 사격 3</p>
  <p><b>예고</b> 붉은 화살표는 적의 다음 행동. 붉은 빗금은 다음 적 턴 박격포 탄착, 파란 빗금은 아군 포격</p>
  <p><b>무르기</b> 이동·방향·경계 등 주사위 없는 행동만 · <b>되감기</b> 이번 턴 처음으로 (3회, 결과는 같은 순서로 같게 나옴)</p>
  </div><div class="btns"><button class="go" data-close>닫기</button></div>`);
}

// ───────── 시작·처음 화면
let session = 0; // 새 게임·처음 화면마다 늘림 — 이전 흐름의 남은 대기를 무시
function showTitle() {
  session++;
  screen = 'title';
  S = S || R.newGame(1);
  sel = null; inspect = null; mode = 'idle'; pend = null; closePredict();
  dlgQueue = []; dlgResolve = null; $('#dlg').hidden = true; document.body.classList.remove('dlg');
  $('#card').hidden = true; $('#actions').hidden = true; $('#hint').hidden = true;
  $('#title').hidden = false; $('#result').hidden = true; $('#hud').hidden = true;
  const has = !!store.get(SAVE_KEY);
  $('#continue').hidden = !has;
  view.homeView();
  music('title');
}

async function newGame() {
  const my = ++session;
  const seed = (Date.now() ^ (Math.random() * 1e9)) >>> 0;
  S = R.newGame(seed);
  R.updateSeen(S);
  turnStart = R.clone(S); undoStack = []; saidDown = false;
  sel = null; inspect = null; mode = 'idle'; pend = null;
  view.resetUnits();
  $('#title').hidden = true; $('#result').hidden = true; $('#hud').hidden = false;
  screen = 'game';
  view.homeView();
  refresh();
  save();
  music('title'); preload('battle');
  await say(STORY.intro);
  if (my !== session) return;
  view.focus(9, 9, 600);
  music('battle'); preload('enemy');
  await say(STORY.t1hint);
  if (my !== session) return;
  select('han');
}

function continueGame() {
  session++;
  const sv = store.get(SAVE_KEY);
  if (!sv || !sv.S) return newGame();
  S = sv.S; turnStart = sv.turnStart || R.clone(S); undoStack = [];
  sel = null; inspect = null; mode = 'idle'; pend = null; saidDown = true;
  view.resetUnits();
  $('#title').hidden = true; $('#result').hidden = true; $('#hud').hidden = false;
  screen = 'game';
  refresh();
  music('battle'); preload('enemy');
  banner(`${S.turn}턴`, '이어서 지휘');
}

window.__save = () => { save(); return true; };
window.__pauseAudio = () => { pauseAll(); return true; };
window.__resumeAudio = () => { resumeAll(); return true; };

// ───────── 안드로이드 뒤로 가기
window.__back = () => {
  if (dlgOpen()) { nextLine(); return true; }
  if (!$('#sheet').hidden) { closeSheet(); return true; }
  if (screen === 'title') return false;
  if (screen === 'result') { showTitle(); return true; }
  if (!$('#predict').hidden || mode !== 'idle' || pend) { cancelMode(); return true; }
  if (sel || inspect) { sel = null; inspect = null; refresh(); return true; }
  if (!busy) openMenu();
  return true;
};

// ───────── 연결
function bind() {
  const cv = view.renderer.domElement;
  const ptrs = new Map();
  let tap = null;
  cv.addEventListener('pointerdown', (e) => {
    ptrs.set(e.pointerId, e);
    view.touching = true;
    tap = ptrs.size === 1 ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
  });
  const up = (e) => {
    ptrs.delete(e.pointerId);
    if (!ptrs.size) view.touching = false;
    if (tap && e.type === 'pointerup' && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 12 && performance.now() - tap.t < 500) onTap(e.clientX, e.clientY);
    tap = null;
  };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  cv.addEventListener('contextmenu', (e) => e.preventDefault());

  $('#dlg').addEventListener('click', () => nextLine());
  $('#roster').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || busy) return;
    unlock();
    const id = b.dataset.id;
    if (mode === 'hold' || mode === 'react' || mode === 'heal' || mode === 'skill') {
      // 목록에서 바로 대상 고르기
      const u = U(id);
      return handle(u, { x: u.x, z: u.z });
    }
    select(id);
  });
  $('#actions').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || busy) return;
    unlock();
    const a = ($('#actions')._list || []).find((x) => x.k === b.dataset.k);
    if (!a) return;
    if (!a.on) { if (a.why) toast(a.why); snd('bad'); return; }
    const u = U(sel);
    snd('click');
    switch (a.k) {
      case 'aim': case 'supp': case 'assault': case 'demo': {
        const ts = targetsOf(u, a.k);
        if (ts.length === 1) return openPredict(u, ts[0], a.k);
        mode = 'target'; tkind = a.k; pend = null; closePredict(); refresh(); return;
      }
      case 'ow': return act(() => R.actOverwatch(S, u.id), false);
      case 'rest': return act(() => R.actRest(S, u.id), false);
      case 'heal': { const ts = healTargets(u); if (ts.length === 1) return act(() => R.actHeal(S, u.id, ts[0].id), false); mode = 'heal'; refresh(); return; }
      case 'skill': {
        const ts = R.skillTargets(S, u.id);
        if (ts.length === 1 && u.key === 'yoon') return act(() => R.actSkill(S, u.id, ts[0].id), false);
        mode = 'skill'; refresh(); return;
      }
      case 'inv': return act(() => R.actInvestigate(S, u.id), false);
      case 'face': mode = mode === 'face' ? 'idle' : 'face'; pend = null; refresh(); return;
      case 'wait': return act(() => R.actWait(S, u.id), false);
    }
  });
  $('#predict').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || busy) return;
    if (b.dataset.kind && pred) return openPredict(U(pred.att), U(pred.tgt), b.dataset.kind);
    if (b.classList.contains('no')) return cancelMode();
    if (b.classList.contains('arty-next')) { const p = pend; mode = 'idle'; return act(() => R.cmdArty(S, p.x, p.z, false), false); }
    if (b.classList.contains('arty-now')) { const p = pend; mode = 'idle'; return act(() => R.cmdArty(S, p.x, p.z, true), true); }
    if (b.classList.contains('go') && pred) {
      const p = pred;
      return act(() => R.actAttack(S, p.att, p.tgt, p.kind), p.kind !== 'supp');
    }
  });
  $('#endturn').addEventListener('click', () => { unlock(); endTurn(false); });
  $('#cmdbtn').addEventListener('click', () => { unlock(); snd('click'); openCommands(); });
  $('#undo').addEventListener('click', undo);
  $('#rewind').addEventListener('click', rewind);
  $('#menu').addEventListener('click', () => { if (busy) return; unlock(); openMenu(); });
  $('#sheet').addEventListener('click', (e) => {
    if (e.target.id === 'sheet') return closeSheet();
    const b = e.target.closest('button');
    const inp = e.target.closest('input[data-set]');
    if (inp) { settings[inp.dataset.set] = inp.checked; saveSettings(); refresh(); return; }
    if (!b) return;
    if (b.hasAttribute('data-close')) return closeSheet();
    const c = b.dataset.cmd;
    if (c) {
      if (b.classList.contains('off')) { snd('bad'); return; }
      closeSheet();
      sel = c === 'arty' ? null : sel; inspect = null; pend = null; closePredict();
      mode = c;
      if (c === 'arty') { const ma = U('ma'); view.focus(ma.x, ma.z - 2, 400); }
      refresh(); return;
    }
    const d = b.dataset.do;
    if (d === 'end') return endTurn(true);
    if (d === 'rewind') return doRewind();
    if (d === 'help') return openHelp();
    if (d === 'cam') { closeSheet(); view.homeView(); return; }
    if (d === 'restart') { closeSheet(); store.del(SAVE_KEY); return newGame(); }
    if (d === 'title') { closeSheet(); return showTitle(); }
  });
  $('#result').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.do === 'retry') return newGame();
    if (b.dataset.do === 'title') return showTitle();
  });
  $('#newgame').addEventListener('click', () => { unlock(); snd('ok'); newGame(); });
  $('#continue').addEventListener('click', () => { unlock(); snd('ok'); continueGame(); });
  $('#howto').addEventListener('click', () => { unlock(); openHelp(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { save(); pauseAll(); } else resumeAll(); });
  // 처음 누를 때 소리 장치를 깨움 (음악 시작)
  document.addEventListener('pointerdown', () => unlock(), { capture: true, passive: true });
}

// ───────── 자동 시험 (에뮬레이터에서 adb로 켬)
window.__autotest = async () => {
  settings.fast = true;
  const log = (t) => console.log('AT ' + t);
  log('start');
  await view.wait(6000);
  log('music-title ' + JSON.stringify(musicState()));
  const iv = setInterval(() => { if (dlgOpen()) nextLine(); const c = document.querySelector('#sheet:not([hidden]) [data-close]'); if (c) c.click(); }, 400);
  newGame();
  await view.wait(14000);
  log('game ' + S.turn);
  log('music-game ' + JSON.stringify(musicState()));
  select('jang');
  await view.wait(6000);
  log('selected');
  const et = endTurn(true);
  await view.wait(4000);
  log('music-enemy ' + JSON.stringify(musicState()));
  await et;
  await view.wait(2000);
  log('turn ' + S.turn + ' ' + S.phase);
  await view.wait(6000);
  clearInterval(iv);
  log('done');
};

// ───────── 시작
function boot() {
  try { view = new View($('#stage')); } catch (e) {
    console.log('AT nogl ' + e.message);
    document.body.innerHTML = '<div style="padding:40px;font-size:16px;line-height:1.6">이 기기에서 3D 화면(WebGL)을 켤 수 없음.<br>안드로이드 System WebView를 업데이트한 뒤 다시 실행해 주세요.</div>';
    return;
  }
  S = R.newGame(1);
  view.sync(S, visSet(S), thrFn(S));
  view.setFog(true);
  bind();
  showTitle();
  window.__ready = true;
  console.log('AT ready ' + view.renderer.capabilities.maxTextureSize);
  window.__dbg = { get S() { return S; }, R, view, select, onTap, endTurn, act, openPredict, U, newGame: () => newGame(), tap: (x, z) => { const u = R.unitAt(S, x, z); handle(u && (u.side === 'ally' || visSet(S).has(u.id)) ? u : null, { x, z }); }, skip: () => { while (dlgOpen()) nextLine(); }, get busy() { return busy; }, settings, play: async (before, evs) => { busy = true; refresh(); await playEvents(R.clone(before), evs); busy = false; R.updateSeen(S); save(); if (S.result) { await finish(); return; } refresh(); }, get screen() { return screen; }, musicState };
}
boot();
