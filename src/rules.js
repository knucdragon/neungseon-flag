// 전투 규칙 엔진 — 화면과 분리된 순수 로직 (node에서도 돌아감)
import { W, H, ASCII, TILE, baseLevel, ALLIES, ENEMIES, WEAPON, OBJECTIVE, MAX_TURN, SPOTS, STORY } from './data.js';

// ───────── 난수 (상태에 저장 → 되감기해도 같은 결과)
function rand(s) {
  let t = (s.rng = (s.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const k = (x, z) => x + ',' + z;
export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // 북 동 남 서
export const DIR_NAME = ['북', '동', '남', '서'];
const MULT = [1, 1.25, 1.5];
export const REL_NAME = ['정면', '측면', '후면'];

// ───────── 새 게임
export function newGame(seed) {
  const s = {
    v: 2, seed: seed >>> 0, rng: seed >>> 0, turn: 1, phase: 'player', cp: 3, grenades: 4, rewinds: 3,
    arty: 2, artyHit: 50, gunAmmo: 4, tiles: {}, strikes: [], flags: {}, items: [], civil: 0, prisoners: 0,
    seen: {}, result: null, units: [], nextEv: 1,
  };
  for (const a of ALLIES) s.units.push(mkUnit(a, 'ally'));
  for (const e of ENEMIES) s.units.push(mkUnit(e, 'enemy'));
  return s;
}

function mkUnit(d, side) {
  const w = WEAPON[d.weapon];
  return {
    id: d.key, key: d.key, side, name: d.name, kind: d.kind || 'inf', x: d.x, z: d.z, facing: d.facing,
    hp: d.hp, maxHp: d.hp, supp: 0, thr: d.thr, move: d.move, weapon: d.weapon, ammo: w.ammo,
    moved: false, acted: false, ow: false, owLeft: 0, revealed: false, immobile: false,
    status: d.wave ? 'reserve' : 'ok', wave: d.wave || 0, skillUsed: false, miss: 0, hold: false,
    heals: d.medic ? 2 : 0, hiddenShot: !!d.sniper, armor: d.armor || null,
    named: !!d.named, observer: !!d.observer, leader: !!d.leader, gunner: !!d.gunner, sniper: !!d.sniper,
    medic: !!d.medic, flank: !!d.flank, startX: d.x, startZ: d.z,
  };
}

export const clone = (s) => JSON.parse(JSON.stringify(s));
export const unitById = (s, id) => s.units.find((u) => u.id === id);

// ───────── 지형
export function tileAt(s, x, z) {
  if (x < 0 || z < 0 || x >= W || z >= H) return null;
  const orig = ASCII[z][x];
  const ch = s.tiles[k(x, z)] || orig;
  const t = TILE[ch];
  return { ch, x, z, ...t, level: baseLevel(orig, x, z) };
}
export const levelAt = (s, x, z) => (tileAt(s, x, z) || { level: 0 }).level;

// ───────── 유닛 상태
export const isActive = (u) => u.status === 'ok';
export const blocks = (u) => u.status === 'ok' || u.status === 'down' || u.status === 'wreck';
export function unitAt(s, x, z) {
  return s.units.find((u) => u.x === x && u.z === z && blocks(u));
}
export const dist = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

export function thrOf(s, u) {
  let t = u.thr;
  if (u.side === 'ally') {
    const han = unitById(s, 'han');
    if (han && isActive(han) && han !== u && dist(han.x, han.z, u.x, u.z) <= 2.01) t += 1;
  } else {
    const lee = unitById(s, 'lee');
    if (lee && isActive(lee) && lee !== u && dist(lee.x, lee.z, u.x, u.z) <= 3.01) t += 1;
    if (s.flags.leeShot) t -= 1;
  }
  return t;
}
export const isSupp = (s, u) => u.kind !== 'veh' && u.supp >= thrOf(s, u);
export const isRouting = (s, u) => u.kind !== 'veh' && u.supp >= 2 * thrOf(s, u);

export function weaponOf(u, target) {
  if (u.gunner && target && target.kind === 'veh') return WEAPON.atgun;
  return WEAPON[u.weapon];
}
export function onGun(s, u) {
  const t = tileAt(s, u.x, u.z);
  return u.gunner && t && t.ch === 'g';
}

// 방향: 0 정면 1 측면 2 후면 (대상의 향한 방향 기준)
export function relDir(t, ax, az) {
  const [fx, fz] = DIRS[t.facing];
  const vx = ax - t.x, vz = az - t.z;
  const len = Math.hypot(vx, vz) || 1;
  const ang = (Math.acos(Math.max(-1, Math.min(1, (vx * fx + vz * fz) / len))) * 180) / Math.PI;
  if (ang <= 45.5) return 0;
  if (ang <= 135.5) return 1;
  return 2;
}
export function stepDir(a, b) {
  return b.x > a.x ? 1 : b.x < a.x ? 3 : b.z > a.z ? 2 : 0;
}
export function faceToward(u, tx, tz) {
  const dx = tx - u.x, dz = tz - u.z;
  if (Math.abs(dx) > Math.abs(dz)) u.facing = dx > 0 ? 1 : 3;
  else if (dz !== 0) u.facing = dz > 0 ? 2 : 0;
}

// 엄폐: 정면에서 쏠 때만(포탄 구덩이는 방향 무관)
export function coverOf(s, t, ax, az) {
  if (t.kind === 'veh') return 0;
  const tile = tileAt(s, t.x, t.z);
  if (!tile || !tile.cover) return 0;
  if (tile.omni) return tile.cover;
  return relDir(t, ax, az) === 0 ? tile.cover : 0;
}

// ───────── 시야
export const fogOn = (s) => s.turn <= 3;
export function visionOf(s, u) {
  if (u.kind === 'static') return 0;
  return (fogOn(s) ? 3 : 5) + Math.max(0, levelAt(s, u.x, u.z));
}
function concealed(s, t) {
  const tile = tileAt(s, t.x, t.z);
  return tile && tile.conceal && !t.revealed;
}
export function seesUnitFrom(s, viewer, vx, vz, t) {
  const d = dist(vx, vz, t.x, t.z);
  const r = (fogOn(s) ? 3 : 5) + Math.max(0, levelAt(s, vx, vz));
  if (viewer.kind === 'static') return false;
  if (d > r + 0.5) return false;
  if (concealed(s, t) && d > 2.5) return false;
  return true;
}
export function sideSees(s, side, t) {
  if (t.status === 'reserve') return false;
  return s.units.some((v) => v.side === side && isActive(v) && seesUnitFrom(s, v, v.x, v.z, t));
}
export function sideSeesTile(s, side, x, z) {
  return s.units.some((v) => v.side === side && isActive(v) && v.kind !== 'static' &&
    dist(v.x, v.z, x, z) <= visionOf(s, v) + 0.5);
}

// ───────── 이동
export function moveBudget(s, u) {
  if (u.immobile) return 0;
  let m = u.move;
  if (u.key === 'jang' && s.units.some((e) => e.side === 'enemy' && e.kind === 'veh' && isActive(e) && sideSees(s, 'ally', e))) m += 1;
  return m;
}

// 다익스트라 — 반환: Map(key → {x,z,cost,prev})
export function reach(s, u, budgetOverride) {
  const res = new Map();
  if (u.kind === 'static' || u.immobile) { res.set(k(u.x, u.z), { x: u.x, z: u.z, cost: 0, prev: null }); return res; }
  const supp = isSupp(s, u);
  const budget = budgetOverride != null ? budgetOverride : supp ? 1 : moveBudget(s, u);
  const veh = u.kind === 'veh';
  const open = [{ x: u.x, z: u.z, cost: 0, prev: null }];
  const best = new Map([[k(u.x, u.z), 0]]);
  const all = new Map([[k(u.x, u.z), open[0]]]);
  while (open.length) {
    open.sort((a, b) => a.cost - b.cost);
    const cur = open.shift();
    if (cur.cost > best.get(k(cur.x, cur.z))) continue;
    for (const [dx, dz] of DIRS) {
      const nx = cur.x + dx, nz = cur.z + dz;
      const t = tileAt(s, nx, nz);
      if (!t || t.impass) continue;
      if (veh && !t.veh) continue;
      const o = unitAt(s, nx, nz);
      if (o && o !== u) {
        // 같은 편 보병끼리만 지나갈 수 있음 (적·쓰러진 유닛·차량·잔해는 막힘)
        const pass = !veh && o.side === u.side && o.status === 'ok' && o.kind === 'inf';
        if (!pass) continue;
      }
      let c = t.cost + Math.max(0, t.level - levelAt(s, cur.x, cur.z));
      if (supp) c = 1;
      const nc = cur.cost + c;
      if (nc > budget) continue;
      if (best.has(k(nx, nz)) && best.get(k(nx, nz)) <= nc) continue;
      best.set(k(nx, nz), nc);
      const node = { x: nx, z: nz, cost: nc, prev: k(cur.x, cur.z) };
      all.set(k(nx, nz), node);
      open.push(node);
    }
  }
  // 다른 유닛이 서 있는 칸은 도착지가 될 수 없음
  for (const [key, n] of all) {
    const o = unitAt(s, n.x, n.z);
    if (!o || o === u) res.set(key, n);
    else res.set(key, { ...n, passOnly: true });
  }
  return res;
}
export function pathFrom(R, x, z) {
  const path = [];
  let n = R.get(k(x, z));
  while (n) { path.unshift({ x: n.x, z: n.z }); n = n.prev ? R.get(n.prev) : null; }
  return path;
}

// 목표까지 거리(이동 비용) — 보병·차량 따로
const distCache = {};
export function objDist(s, veh) {
  const sig = (veh ? 'v' : 'i') + JSON.stringify(s.tiles);
  if (distCache[sig]) return distCache[sig];
  if (Object.keys(distCache).length > 300) for (const key in distCache) delete distCache[key];
  const d = Array.from({ length: H }, () => Array(W).fill(999));
  const q = [];
  const starts = veh ? [{ x: 9, z: 11 }] : [OBJECTIVE];
  for (const st of starts) { d[st.z][st.x] = 0; q.push(st); }
  while (q.length) {
    q.sort((a, b) => d[a.z][a.x] - d[b.z][b.x]);
    const c = q.shift();
    for (const [dx, dz] of DIRS) {
      const nx = c.x + dx, nz = c.z + dz;
      const t = tileAt(s, nx, nz);
      if (!t || t.impass || (veh && !t.veh)) continue;
      const nd = d[c.z][c.x] + t.cost;
      if (nd < d[nz][nx]) { d[nz][nx] = nd; q.push({ x: nx, z: nz }); }
    }
  }
  distCache[sig] = d;
  return d;
}

// ───────── 사격 판정
export function attackInfo(s, att, tgt, opt = {}) {
  const kind = opt.kind || 'aim';
  const ax = opt.fromX ?? att.x, az = opt.fromZ ?? att.z;
  const moved = opt.moved ?? att.moved;
  const parts = [];
  const dir = relDir(tgt, ax, az);
  const d = dist(ax, az, tgt.x, tgt.z);
  let pct = 0, dmg = 0, supHit = 0, supMiss = 0;
  const cov = coverOf(s, tgt, ax, az);
  if (kind === 'assault') {
    pct = 85; parts.push(['근접 돌격', 85]);
    const w = WEAPON[att.weapon];
    dmg = Math.round(w.pow * (w.smg ? 2 : 1.5));
    supHit = 5; supMiss = 1;
  } else if (kind === 'demo') {
    pct = 85; parts.push(['육박 공격', 85]);
    let raw = 8 * MULT[dir] - (tgt.armor ? tgt.armor[dir] : 0);
    if (att.key === 'jang' && dir === 2) { raw *= 2; parts.push(['전차 사냥(후면 ×2)', 0]); }
    dmg = Math.max(1, Math.round(raw));
  } else {
    const w = weaponOf(att, tgt);
    pct = w.acc; parts.push([w.name, w.acc]);
    if (moved && kind === 'aim') { pct -= 10; parts.push(['이동 후 사격', -10]); }
    const hd = Math.max(-2, Math.min(2, levelAt(s, ax, az) - levelAt(s, tgt.x, tgt.z)));
    if (hd) { pct += hd * 10; parts.push([hd > 0 ? '높은 곳' : '낮은 곳', hd * 10]); }
    if (cov) { const c = cov === 2 ? -40 : -20; pct += c; parts.push([cov === 2 ? '완전엄폐' : '반엄폐', c]); }
    if (d > w.eff + 0.01) { const r = -10 * Math.ceil(d - w.eff - 0.01); pct += r; parts.push(['사거리 밖', r]); }
    if (isSupp(s, att)) { pct -= 30; parts.push(['제압됨', -30]); }
    if (att.miss >= 2) { pct += 15; parts.push(['연속 빗나감 보정', 15]); }
    if (att.sniper && s.units.some((o) => o !== att && o.side === att.side && isActive(o) && dist(o.x, o.z, ax, az) < 1.5)) { pct -= 10; parts.push(['옆에 아군', -10]); }
    if (tileAt(s, tgt.x, tgt.z).wet) { parts.push(['도하 중(피해 1.5배)', 0]); }
    pct = Math.max(5, Math.min(95, pct));
    let raw = w.pow * MULT[dir];
    if (tgt.kind === 'veh') raw -= tgt.armor[dir];
    if (tileAt(s, tgt.x, tgt.z).wet) raw *= 1.5;
    dmg = Math.max(1, Math.round(raw));
    supHit = tgt.kind === 'veh' ? 0 : Math.max(0, 2 - cov);
    supMiss = tgt.kind === 'veh' ? 0 : Math.max(0, 1 - cov);
  }
  return { kind, pct, dmg, dir, cover: cov, supHit, supMiss, parts, dist: d, immob: kind === 'aim' && att.gunner && tgt.kind === 'veh' };
}

export function suppInfo(s, att, tgt, opt = {}) {
  const ax = opt.fromX ?? att.x, az = opt.fromZ ?? att.z;
  const w = WEAPON[att.weapon];
  const cov = coverOf(s, tgt, ax, az);
  const main = Math.max(0, w.supp - cov);
  const side = [];
  if (w.mg) {
    const dx = Math.sign(tgt.x - ax), dz = Math.sign(tgt.z - az);
    const perp = Math.abs(tgt.x - ax) >= Math.abs(tgt.z - az) ? [[0, 1], [0, -1]] : [[1, 0], [-1, 0]];
    for (const [px, pz] of perp) side.push({ x: tgt.x + px, z: tgt.z + pz, amt: w.lmg ? 2 : 3 });
    void dx; void dz;
  }
  return { main, cover: cov, side };
}

// 공격 가능 여부
export function canTarget(s, att, tgt, kind, fromX, fromZ, moved) {
  if (!isActive(tgt) || tgt.side === att.side) return false;
  const ax = fromX ?? att.x, az = fromZ ?? att.z;
  if (!seesUnitFrom(s, att, ax, az, tgt) && !sideSees(s, att.side, tgt)) return false;
  const d = dist(ax, az, tgt.x, tgt.z);
  if (kind === 'assault') return att.kind === 'inf' && tgt.kind !== 'veh' && d < 1.5 && WEAPON[att.weapon].pow > 0 && !isSupp(s, att);
  if (kind === 'demo') return att.kind === 'inf' && tgt.kind === 'veh' && tgt.immobile && d < 1.5 && s.grenades > 0 && att.side === 'ally' && !att.medic && !att.observer;
  const w = weaponOf(att, tgt);
  if (!w.pow) return false;
  // 궤도가 끊긴 자주포는 포를 돌리지 못해 정면 90° 안만 쏨
  if (att.kind === 'veh' && att.immobile && relDir(att, tgt.x, tgt.z) !== 0) return false;
  if (kind === 'supp') return !w.vehGun && d <= w.eff + 0.01 && att.ammo >= 2 && tgt.kind !== 'veh';
  if (w.noMoveFire && (moved ?? att.moved)) return false;
  if (w.at) return onGun(s, att) && s.gunAmmo > 0 && d <= w.eff + 3.01;
  if (att.ammo <= 0) return false;
  return d <= w.eff + 3.01;
}

// ───────── 피해·제압 적용
function ev(s, out, e) { e.n = s.nextEv++; out.push(e); return e; }

function applySupp(s, u, amt) {
  if (u.kind === 'veh' || amt <= 0 || !isActive(u)) return;
  u.supp += amt;
  if (u.side === 'ally' && u.hold) u.supp = Math.min(u.supp, 2 * thrOf(s, u) - 1);
}
function applyDamage(s, u, dmg, out, by) {
  u.hp = Math.max(0, u.hp - dmg);
  if (u.hp > 0) return;
  if (u.side === 'ally') { u.status = 'down'; u.ow = false; ev(s, out, { t: 'down', id: u.id }); }
  else if (u.named) {
    u.status = 'retreated';
    ev(s, out, { t: 'retreat', id: u.id });
    if (by && by.key === 'baek') s.flags.leeShot = true;
    if (!s.items.includes('scope')) { s.items.push('scope'); ev(s, out, { t: 'item', key: 'scope' }); }
    ev(s, out, { t: 'say', lines: 'leeGone' });
  } else if (u.kind === 'veh') {
    u.status = 'wreck';
    ev(s, out, { t: 'wreck', id: u.id });
    s.flags.vehKills = (s.flags.vehKills || 0) + 1;
    if (s.flags.vehKills === 1) ev(s, out, { t: 'say', lines: 'vehKilled' });
    if (s.flags.vehKills >= 2 && !s.items.includes('mine')) { s.items.push('mine'); ev(s, out, { t: 'item', key: 'mine' }); }
  } else { u.status = 'dead'; ev(s, out, { t: 'dead', id: u.id }); }
}

// 실제 사격 1회
function fire(s, att, tgt, kind, out, extra = {}) {
  faceToward(att, tgt.x, tgt.z);
  const info = attackInfo(s, att, tgt, { kind, moved: extra.moved });
  const w = kind === 'aim' ? weaponOf(att, tgt) : null;
  if (w && w.at) s.gunAmmo -= 1;
  else if (w && att.ammo < 99) att.ammo -= 1;
  if (kind === 'demo') s.grenades -= 1;
  const roll = rand(s) * 100;
  const hit = roll < info.pct;
  const e = ev(s, out, { t: 'shot', kind, att: att.id, tgt: tgt.id, hit, pct: info.pct, dmg: hit ? info.dmg : 0, dir: info.dir, ow: !!extra.ow, at: !!(w && w.at) });
  if (kind === 'aim' || kind === 'demo') att.miss = hit ? 0 : att.miss + 1;
  if (hit) {
    applySupp(s, tgt, info.supHit);
    if (info.immob && !tgt.immobile) { tgt.immobile = true; e.immob = true; ev(s, out, { t: 'immob', id: tgt.id }); if (!s.flags.immobSaid) { s.flags.immobSaid = 1; ev(s, out, { t: 'say', lines: 'immobilized' }); } }
    applyDamage(s, tgt, info.dmg, out, att);
  } else applySupp(s, tgt, info.supMiss);
  // 숨은 저격수의 첫 발은 위치가 안 드러남
  if (att.hiddenShot && concealed(s, att)) att.hiddenShot = false;
  else att.revealed = true;
  return e;
}

function suppFire(s, att, tgt, out, extra = {}) {
  faceToward(att, tgt.x, tgt.z);
  const si = suppInfo(s, att, tgt);
  if (att.ammo < 99) att.ammo -= extra.ow ? 1 : 2;
  applySupp(s, tgt, si.main);
  const hits = [{ id: tgt.id, amt: si.main }];
  for (const sd of si.side) {
    const o = unitAt(s, sd.x, sd.z);
    if (o && o.side !== att.side && isActive(o)) {
      const c = coverOf(s, o, att.x, att.z);
      applySupp(s, o, Math.max(0, sd.amt - c));
      hits.push({ id: o.id, amt: Math.max(0, sd.amt - c) });
    }
  }
  att.revealed = true;
  return ev(s, out, { t: 'supp', att: att.id, tgt: tgt.id, hits, ow: !!extra.ow });
}

// ───────── 포격
function strikeTiles(cx, cz) {
  const r = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const x = cx + dx, z = cz + dz;
    if (x >= 0 && z >= 0 && x < W && z < H) r.push({ x, z });
  }
  return r;
}
export { strikeTiles };
export function strikeHasCivil(s, cx, cz) {
  return strikeTiles(cx, cz).some(({ x, z }) => tileAt(s, x, z).civil);
}
function resolveStrike(s, st, out) {
  const hitPct = st.side === 'ally' ? s.artyHit : 50;
  const e = ev(s, out, { t: 'strike', side: st.side, x: st.x, z: st.z, res: [] });
  if (st.side === 'ally' && strikeHasCivil(s, st.x, st.z)) { s.civil += 1; e.civil = true; }
  for (const { x, z } of strikeTiles(st.x, st.z)) {
    const tile = tileAt(s, x, z);
    const u = unitAt(s, x, z);
    if (u && isActive(u) && u.side !== st.side) {
      const hit = rand(s) * 100 < hitPct;
      if (hit) {
        let d = 4;
        if (u.kind === 'veh') d = 3;
        else if (tile.cover === 2) d = 2;
        applySupp(s, u, 4);
        e.res.push({ id: u.id, hit: true, dmg: d });
        applyDamage(s, u, d, out, null);
      } else { applySupp(s, u, 2); e.res.push({ id: u.id, hit: false, dmg: 0 }); }
    } else if (u && isActive(u)) {
      // 같은 편 유닛도 맞을 수 있음
      const hit = rand(s) * 100 < hitPct;
      if (hit) { applySupp(s, u, 4); e.res.push({ id: u.id, hit: true, dmg: 4 }); applyDamage(s, u, u.kind === 'veh' ? 3 : 4, out, null); }
      else { applySupp(s, u, 2); e.res.push({ id: u.id, hit: false, dmg: 0 }); }
    }
    if (['field', 'road', 'paddy', 'village'].includes(tile.key) && rand(s) < 0.5) s.tiles[k(x, z)] = 'c';
  }
}

// ───────── 아군 행동 (화면에서 호출) — 반환: 이벤트 배열 또는 {error}
export function actMove(s, id, x, z) {
  const u = unitById(s, id);
  if (!u || u.side !== 'ally' || !isActive(u) || u.moved || s.phase !== 'player') return { error: '이동할 수 없음' };
  const R = reach(s, u);
  const n = R.get(k(x, z));
  if (!n || n.passOnly) return { error: '갈 수 없는 칸' };
  const path = pathFrom(R, x, z);
  const last = path[path.length - 1], prev = path[path.length - 2];
  u.x = x; u.z = z; u.moved = true;
  if (prev) u.facing = stepDir(prev, last);
  const out = [];
  ev(s, out, { t: 'move', id, path });
  return out;
}

export function actFace(s, id, dir) {
  const u = unitById(s, id);
  if (!u || u.side !== 'ally' || !isActive(u)) return { error: '' };
  u.facing = dir;
  return [];
}

export function actAttack(s, id, tid, kind) {
  const u = unitById(s, id), t = unitById(s, tid);
  if (!u || !t || u.acted || !isActive(u) || s.phase !== 'player') return { error: '행동할 수 없음' };
  if (!canTarget(s, u, t, kind)) return { error: '대상이 사거리 밖이거나 보이지 않음' };
  const out = [];
  if (kind === 'supp') suppFire(s, u, t, out);
  else if (kind === 'assault') {
    if (!isSupp(s, t) && t.kind === 'inf' && WEAPON[t.weapon].pow > 0) {
      // 제압되지 않은 적은 먼저 반격
      faceToward(t, u.x, u.z);
      const hit = rand(s) * 100 < 70;
      const d = WEAPON[t.weapon].pow;
      ev(s, out, { t: 'shot', kind: 'counter', att: t.id, tgt: u.id, hit, pct: 70, dmg: hit ? d : 0, dir: 0 });
      if (hit) { applySupp(s, u, 2); applyDamage(s, u, d, out, t); }
    }
    if (isActive(u)) fire(s, u, t, 'assault', out);
  } else fire(s, u, t, kind, out);
  u.acted = true;
  postAction(s, out);
  return out;
}

export function actOverwatch(s, id) {
  const u = unitById(s, id);
  if (!u || u.acted || !isActive(u)) return { error: '' };
  if (u.key === 'jang') return { error: '다혈질 — 장태호는 경계를 못 함' };
  if (!WEAPON[u.weapon].pow) return { error: '무기가 없어 경계할 수 없음' };
  if (WEAPON[u.weapon].noMoveFire && u.moved) return { error: '기관총은 이동한 턴에 경계할 수 없음' };
  u.ow = true; u.owLeft = u.key === 'kang' ? 2 : 1; u.acted = true;
  return [];
}

export function actRest(s, id) {
  const u = unitById(s, id);
  if (!u || u.acted || !isActive(u)) return { error: '' };
  u.supp = 0; u.acted = true;
  return [];
}

export function actHeal(s, id, tid) {
  const u = unitById(s, id), t = unitById(s, tid);
  if (!u || !t || u.acted || !u.medic || u.heals <= 0 || !isActive(t) || dist(u.x, u.z, t.x, t.z) > 1.5) return { error: '치료할 수 없음' };
  t.hp = Math.min(t.maxHp, t.hp + 4); t.supp = Math.max(0, t.supp - 3);
  u.heals -= 1; u.acted = true;
  const out = [];
  ev(s, out, { t: 'heal', att: u.id, tgt: t.id, amt: 4 });
  return out;
}

export function actWait(s, id) {
  const u = unitById(s, id);
  if (!u) return { error: '' };
  u.acted = true; u.moved = true;
  return [];
}

export function spotAt(s, x, z) {
  return SPOTS.find((p) => p.x === x && p.z === z && !s.items.includes(p.key));
}
export function actInvestigate(s, id) {
  const u = unitById(s, id);
  if (!u || u.acted || !isActive(u)) return { error: '' };
  const sp = spotAt(s, u.x, u.z);
  if (!sp) return { error: '조사할 것이 없음' };
  s.items.push(sp.key);
  if (sp.key === 'notebook') s.artyHit = 65;
  u.acted = true;
  const out = [];
  ev(s, out, { t: 'item', key: sp.key });
  return out;
}

// 고유 스킬
export function skillTargets(s, id) {
  const u = unitById(s, id);
  if (!u || u.skillUsed || u.acted || !isActive(u)) return [];
  if (u.key === 'han') return s.units.filter((o) => o.side === 'ally' && isActive(o) && o !== u && dist(o.x, o.z, u.x, u.z) <= 3.01);
  if (u.key === 'yoon') return s.units.filter((o) => o.side === 'ally' && o.status === 'down' && dist(o.x, o.z, u.x, u.z) < 1.5);
  return [];
}
export function actSkill(s, id, tid) {
  const u = unitById(s, id);
  const out = [];
  if (!u || u.skillUsed || u.acted) return { error: '' };
  if (u.key === 'han') {
    const t = unitById(s, tid);
    if (!skillTargets(s, id).includes(t)) return { error: '대상이 범위 밖' };
    const affected = s.units.filter((o) => o.side === 'ally' && isActive(o) && dist(o.x, o.z, u.x, u.z) <= 3.01);
    for (const o of affected) o.supp = Math.max(0, o.supp - 3);
    t.acted = false; t.moved = false;
    u.skillUsed = true; u.acted = true;
    ev(s, out, { t: 'skill', id, name: '불새의 깃발', ids: affected.map((o) => o.id), tgt: t.id });
  } else if (u.key === 'yoon') {
    const t = unitById(s, tid);
    if (!t || t.status !== 'down' || dist(t.x, t.z, u.x, u.z) > 1.5) return { error: '대상이 없음' };
    t.status = 'ok'; t.hp = 5; t.supp = 0; t.acted = true; t.moved = true;
    u.skillUsed = true; u.acted = true;
    ev(s, out, { t: 'skill', id, name: '야전 수술', tgt: t.id });
  } else return { error: '이 스킬은 상시 효과임' };
  return out;
}

// 지휘점 명령
export const CMD = {
  hold: { name: '결사 사수', cp: 2, text: '부대원 1명이 이번 적 턴에 패주하지 않음' },
  react: { name: '재행동', cp: 3, text: '한도윤 지휘 범위(2칸) 안, 행동을 마친 부대원 1명 다시 행동 (턴당 1번)' },
  arty: { name: '포병 사격', cp: 3, text: '마영숙이 보는 칸에 3×3 포격 — 다음 턴 시작에 떨어짐, 적도 예고를 봄' },
};
export function cmdHold(s, id) {
  const u = unitById(s, id);
  if (s.cp < 2 || !u || u.side !== 'ally' || !isActive(u) || u.hold) return { error: '쓸 수 없음' };
  s.cp -= 2; u.hold = true;
  return [];
}
export function reactTargets(s) {
  const han = unitById(s, 'han');
  if (!han || !isActive(han) || s.flags.reactTurn === s.turn || s.cp < 3) return [];
  return s.units.filter((o) => o.side === 'ally' && isActive(o) && o.acted && dist(o.x, o.z, han.x, han.z) <= 2.01);
}
export function cmdReact(s, id) {
  const u = unitById(s, id);
  if (!reactTargets(s).includes(u)) return { error: '쓸 수 없음' };
  s.cp -= 3; s.flags.reactTurn = s.turn; u.acted = false;
  return [];
}
export function artyOk(s, x, z) {
  const ma = unitById(s, 'ma');
  if (s.cp < 3 || s.arty <= 0) return false;
  if (!ma || !isActive(ma) || isSupp(s, ma)) return false;
  return dist(ma.x, ma.z, x, z) <= visionOf(s, ma) + 0.5;
}
export function cmdArty(s, x, z, now) {
  if (!artyOk(s, x, z)) return { error: '마영숙이 보는 칸이어야 함' };
  const ma = unitById(s, 'ma');
  s.cp -= 3; s.arty -= 1;
  const out = [];
  if (now && !ma.skillUsed) {
    ma.skillUsed = true;
    resolveStrike(s, { side: 'ally', x, z }, out);
    postAction(s, out);
  } else {
    s.strikes.push({ side: 'ally', x, z, turn: s.turn + 1 });
    ev(s, out, { t: 'mark', side: 'ally', x, z });
  }
  return out;
}

function postAction(s, out) {
  checkEnd(s, out);
}

// ───────── 승패
function enemiesLeft(s) {
  return s.units.filter((u) => u.side === 'enemy' && (u.status === 'ok' || u.status === 'reserve') && u.kind !== 'static');
}
function checkEnd(s, out) {
  if (s.result) return;
  const han = unitById(s, 'han');
  if (!isActive(han)) { s.result = { win: false, why: '한도윤이 쓰러짐' }; ev(s, out, { t: 'end' }); return; }
  const onObj = s.units.find((u) => u.side === 'enemy' && isActive(u) && u.x === OBJECTIVE.x && u.z === OBJECTIVE.z);
  if (onObj && s.phase === 'enemyEnd') { s.result = { win: false, why: '적이 우편국을 점령함' }; ev(s, out, { t: 'end' }); return; }
  if (enemiesLeft(s).length === 0) { s.result = { win: true, why: '적을 모두 물리침' }; ev(s, out, { t: 'end' }); }
}

// ───────── 턴 진행
export function allyUnits(s) { return s.units.filter((u) => u.side === 'ally'); }

export function endPlayerTurn(s) {
  const out = [];
  if (s.result) return out;
  // 아군 제압 절반
  for (const u of allyUnits(s)) if (isActive(u)) u.supp = Math.floor(u.supp / 2);
  s.phase = 'enemy';
  runEnemyPhase(s, out);
  if (s.result) return out;
  // 다음 아군 턴
  s.turn += 1;
  s.phase = 'player';
  startPlayerPhase(s, out);
  return out;
}

function startPlayerPhase(s, out) {
  s.cp = Math.min(6, s.cp + 3);
  for (const u of allyUnits(s)) {
    u.moved = false; u.acted = false; u.ow = false; u.owLeft = 0; u.owHit = []; u.revealed = false; u.hold = false;
  }
  ev(s, out, { t: 'turn', turn: s.turn });
  if (s.turn === 4) ev(s, out, { t: 'say', lines: 'fogLift' });
  // 예약된 아군 포격
  for (const st of s.strikes.filter((x) => x.side === 'ally' && x.turn === s.turn)) resolveStrike(s, st, out);
  s.strikes = s.strikes.filter((x) => !(x.side === 'ally' && x.turn <= s.turn));
  // 패주하는 아군
  for (const u of allyUnits(s)) {
    if (isActive(u) && isRouting(s, u)) {
      const yoon = unitById(s, 'yoon');
      const bonus = yoon && isActive(yoon) && dist(yoon.x, yoon.z, u.x, u.z) < 1.5 ? 1 : 0;
      const R = reach(s, u, u.move + bonus);
      let best = null;
      for (const n of R.values()) if (!n.passOnly && (!best || n.z > best.z || (n.z === best.z && n.cost < best.cost))) best = n;
      if (best && (best.x !== u.x || best.z !== u.z)) {
        const path = pathFrom(R, best.x, best.z);
        u.x = best.x; u.z = best.z; u.facing = 0;
        ev(s, out, { t: 'move', id: u.id, path, rout: true });
      }
      u.moved = true; u.acted = true;
      ev(s, out, { t: 'rout', id: u.id });
    }
  }
  checkEnd(s, out);
  sightingEvents(s, out);
}

function sightingEvents(s, out) {
  const su = s.units.filter((u) => u.kind === 'veh' && isActive(u));
  if (!s.flags.suSeen && su.some((u) => sideSees(s, 'ally', u))) { s.flags.suSeen = 1; ev(s, out, { t: 'say', lines: 'suSighted' }); }
  const lee = unitById(s, 'lee');
  if (!s.flags.leeSeen && lee && isActive(lee) && sideSees(s, 'ally', lee)) { s.flags.leeSeen = 1; ev(s, out, { t: 'say', lines: 'leeSeen' }); }
}

// ───────── 적 턴
function runEnemyPhase(s, out) {
  ev(s, out, { t: 'phase', side: 'enemy', turn: s.turn });
  // 1) 예고했던 적 박격포 탄착
  for (const st of s.strikes.filter((x) => x.side === 'enemy' && x.turn === s.turn)) resolveStrike(s, st, out);
  s.strikes = s.strikes.filter((x) => !(x.side === 'enemy' && x.turn <= s.turn));
  checkEnd(s, out); if (s.result) return;
  // 2) 증원
  const arrivals = s.units.filter((u) => u.status === 'reserve' && u.wave === s.turn);
  for (const u of arrivals) {
    if (unitAt(s, u.x, u.z)) continue;
    u.status = 'ok';
    ev(s, out, { t: 'spawn', id: u.id });
  }
  if (arrivals.some((u) => u.flank)) {
    const ma = unitById(s, 'ma');
    ev(s, out, { t: 'say', lines: ma && isActive(ma) ? 'flank' : 'flankNoMa' });
  }
  if (s.turn === 2) ev(s, out, { t: 'say', lines: 'wave2' });
  for (const u of s.units) if (u.side === 'enemy') u.revealed = false;
  // 3) 순서: 차량 → 보병(목표에 가까운 순) → 정찰대장
  const dI = objDist(s, false);
  const order = s.units.filter((u) => u.side === 'enemy' && isActive(u) && u.kind !== 'static')
    .sort((a, b) => (a.kind === 'veh' ? 0 : a.named ? 2 : 1) - (b.kind === 'veh' ? 0 : b.named ? 2 : 1) || dI[a.z][a.x] - dI[b.z][b.x] || a.id.localeCompare(b.id));
  for (const u of order) {
    if (!isActive(u) || s.result) continue;
    enemyAct(s, u, out);
    checkEnd(s, out);
    if (s.result) return;
  }
  // 4) 박격포 예고
  mortarPlan(s, out);
  // 5) 마무리
  for (const u of s.units) if (u.side === 'enemy' && isActive(u)) u.supp = Math.floor(u.supp / 2);
  for (const u of allyUnits(s)) u.hold = false;
  s.phase = 'enemyEnd';
  checkEnd(s, out);
  if (!s.result && s.turn >= MAX_TURN) {
    s.result = { win: true, why: '6턴 동안 옥산포를 지켜 냄' };
    ev(s, out, { t: 'end' });
  }
  s.phase = 'enemy';
}

function enemyAct(s, u, out) {
  const plan = planEnemy(s, u);
  if (plan.flee) {
    if (plan.surrender) {
      u.status = 'captured'; s.prisoners += 1;
      ev(s, out, { t: 'surrender', id: u.id });
      return;
    }
  }
  // 이동 — 한 칸씩, 들어올 때마다 아군 경계 사격 확인
  if (plan.path && plan.path.length > 1) {
    const mv = { walked: [plan.path[0]], from: 0, flee: !!plan.flee };
    for (let i = 1; i < plan.path.length; i++) {
      const p = plan.path[i];
      const occ = unitAt(s, p.x, p.z);
      const isLast = i === plan.path.length - 1;
      if (occ && occ !== u && (occ.side !== u.side || occ.kind !== 'inf' || isLast)) break;
      u.facing = stepDir(plan.path[i - 1], p);
      u.x = p.x; u.z = p.z;
      mv.walked.push(p);
      u.moved = true;
      if (occ) continue; // 같은 편 위를 지나는 중
      if (overwatchCheck(s, u, out, mv) || !isActive(u)) break;
    }
    // 같은 편이 서 있는 칸에서 멈췄으면 빈칸까지 되돌림
    while (mv.walked.length > 1 && unitAt(s, u.x, u.z) !== u) {
      mv.walked.pop();
      const b = mv.walked[mv.walked.length - 1];
      u.x = b.x; u.z = b.z;
    }
    flushMove(s, u, out, mv);
  }
  if (!isActive(u)) return;
  if (plan.flee) {
    if (u.z <= 0) { u.status = 'fled'; ev(s, out, { t: 'fled', id: u.id }); }
    return;
  }
  // 행동
  const a = plan.act;
  if (a.type === 'rest') { u.supp = 0; ev(s, out, { t: 'rest', id: u.id }); }
  else if (a.type === 'aim' || a.type === 'assault' || a.type === 'supp') {
    const t = unitById(s, a.target);
    if (t && isActive(t) && canTarget(s, u, t, a.type, u.x, u.z, u.moved)) {
      if (a.type === 'supp') suppFire(s, u, t, out);
      else if (a.type === 'assault') {
        if (!isSupp(s, t) && WEAPON[t.weapon].pow > 0) {
          faceToward(t, u.x, u.z);
          const hit = rand(s) * 100 < 70;
          const d = WEAPON[t.weapon].pow;
          ev(s, out, { t: 'shot', kind: 'counter', att: t.id, tgt: u.id, hit, pct: 70, dmg: hit ? d : 0, dir: 0 });
          if (hit) { applySupp(s, u, 2); applyDamage(s, u, d, out, t); }
        }
        if (isActive(u)) fire(s, u, t, 'assault', out);
      } else fire(s, u, t, 'aim', out, { moved: u.moved });
    }
  }
  u.moved = false;
}

// 아직 이벤트로 보내지 않은 이동 구간을 보냄 (경로 위치 기준)
function flushMove(s, u, out, mv) {
  // 되돌림으로 walked가 줄었을 수 있음 → 보낸 끝 지점에서 현재 위치까지
  const seg = mv.walked.slice(Math.min(mv.from, mv.walked.length - 1));
  if (mv.sentEnd && (mv.sentEnd.x !== u.x || mv.sentEnd.z !== u.z) && seg.length <= 1) {
    ev(s, out, { t: 'move', id: u.id, path: [mv.sentEnd, { x: u.x, z: u.z }], flee: mv.flee });
  } else if (seg.length > 1) ev(s, out, { t: 'move', id: u.id, path: seg, flee: mv.flee });
  mv.from = mv.walked.length - 1;
  mv.sentEnd = { x: u.x, z: u.z };
}

// 적이 한 칸 들어올 때마다 아군 경계 사격 — 멈추게 했으면 true
function overwatchCheck(s, u, out, mv) {
  if (u.kind === 'veh') return false;
  for (const a of allyUnits(s)) {
    if (!isActive(u)) return true;
    if (!a.ow || a.owLeft <= 0 || !isActive(a) || isSupp(s, a)) continue;
    if ((a.owHit || []).includes(u.id)) continue;
    const w = WEAPON[a.weapon];
    if (!seesUnitFrom(s, a, a.x, a.z, u)) continue;
    if (dist(a.x, a.z, u.x, u.z) > w.eff + 0.01) continue;
    flushMove(s, u, out, mv); // 여기까지 걸어온 길을 먼저 보냄
    a.owLeft -= 1;
    a.owHit = [...(a.owHit || []), u.id];
    if (w.mg) suppFire(s, a, u, out, { ow: true });
    else fire(s, a, u, 'aim', out, { ow: true, moved: false });
    if (!isActive(u) || isSupp(s, u)) return true;
  }
  return false;
}

// ───────── 적 AI — 같은 상황이면 늘 같은 선택 (예고와 실제가 같게)
export function planEnemy(s, u) {
  const none = { path: [{ x: u.x, z: u.z }], act: { type: 'none' } };
  if (!isActive(u) || u.kind === 'static') return none;
  const thr = thrOf(s, u);
  if (u.kind !== 'veh' && u.supp >= 2 * thr) return planFlee(s, u);
  const R = reach(s, u);
  const targets = s.units.filter((a) => a.side === 'ally' && isActive(a) && sideSees(s, 'enemy', a));
  const dI = objDist(s, u.kind === 'veh');
  const startD = dI[u.z][u.x];
  const pend = new Set();
  for (const st of s.strikes) if (st.side === 'ally') for (const t of strikeTiles(st.x, st.z)) pend.add(k(t.x, t.z));
  const supp = isSupp(s, u);
  if (u.named) return planObserver(s, u, R, targets);
  if (supp) {
    const here = tileAt(s, u.x, u.z);
    if (here.cover > 0 && !pend.has(k(u.x, u.z))) return { path: [{ x: u.x, z: u.z }], act: { type: 'rest' } };
    let best = null;
    for (const n of R.values()) {
      if (n.passOnly) continue;
      const t = tileAt(s, n.x, n.z);
      const sc = t.cover * 10 - (pend.has(k(n.x, n.z)) ? 50 : 0) - n.z * 0.1;
      if (!best || sc > best.sc) best = { n, sc };
    }
    return { path: pathFrom(R, best.n.x, best.n.z), act: { type: best.n.x === u.x && best.n.z === u.z ? 'rest' : 'none' } };
  }
  let best = null;
  const W0 = WEAPON[u.weapon];
  for (const n of R.values()) {
    if (n.passOnly) continue;
    const moved = n.x !== u.x || n.z !== u.z;
    const dNow = dI[n.z][n.x];
    let adv = (startD - dNow) * (u.kind === 'veh' ? 5 : 6);
    if (u.flank) adv = (startD - dNow) * 7;
    let sc = adv;
    if (pend.has(k(n.x, n.z))) sc -= 150;
    const tile = tileAt(s, n.x, n.z);
    if (u.kind === 'inf') sc += tile.cover * 6;
    let act = { type: 'none' }, actSc = 0;
    for (const t of targets) {
      const d = dist(n.x, n.z, t.x, t.z);
      // 근접 돌격
      if (u.kind === 'inf' && d < 1.5 && t.kind !== 'veh' && W0.pow) {
        const ts = isSupp(s, t);
        let a = 0;
        if (ts) a = 260 + (W0.smg ? 40 : 0);
        else if (W0.smg) a = 140;
        if (a > actSc) { actSc = a; act = { type: 'assault', target: t.id }; }
      }
      if (d > W0.eff + 3.01) continue;
      if (W0.noMoveFire && moved) continue;
      if (!seesUnitFrom(s, u, n.x, n.z, t) && !sideSees(s, 'enemy', t)) continue;
      const info = attackInfo(s, { ...u, x: n.x, z: n.z }, t, { fromX: n.x, fromZ: n.z, moved });
      let pri;
      if (info.dir > 0) pri = 300;
      else if (info.cover === 0) pri = 150 + (10 - t.hp) * 4;
      else pri = 50;
      if (u.kind === 'veh' && onGun(s, t)) pri += 120;
      const a = pri + info.pct * 0.8 + info.dmg * 3;
      if (a > actSc) { actSc = a; act = { type: 'aim', target: t.id }; }
      if (W0.lmg && info.cover > 0 && d <= W0.eff + 0.01) {
        const b = 140 + (10 - t.hp) * 2;
        if (b > actSc) { actSc = b; act = { type: 'supp', target: t.id }; }
      }
    }
    sc += actSc;
    const key = sc * 1000 - n.cost * 10 - n.x * 0.01 - n.z * 0.001;
    if (!best || key > best.key) best = { key, n, act };
  }
  return { path: pathFrom(R, best.n.x, best.n.z), act: best.act };
}

function planFlee(s, u) {
  const R = reach(s, u, u.move);
  let best = null;
  for (const n of R.values()) if (!n.passOnly && (!best || n.z < best.z || (n.z === best.z && n.cost < best.cost))) best = n;
  if (!best || (best.x === u.x && best.z === u.z && u.z > 0)) return { flee: true, surrender: true, path: [{ x: u.x, z: u.z }], act: { type: 'none' } };
  return { flee: true, path: pathFrom(R, best.x, best.z), act: { type: 'none' } };
}

function planObserver(s, u, R, targets) {
  // 북쪽 기슭에 머무르며 아군을 가장 많이 보는 자리
  let best = null;
  for (const n of R.values()) {
    if (n.passOnly || n.z > 5) continue;
    const vis = s.units.filter((a) => a.side === 'ally' && isActive(a) && seesUnitFrom(s, u, n.x, n.z, a)).length;
    const sc = vis * 20 + tileAt(s, n.x, n.z).cover * 5 + levelAt(s, n.x, n.z) * 4 - n.cost;
    if (!best || sc > best.sc) best = { n, sc };
  }
  if (!best) return { path: [{ x: u.x, z: u.z }], act: { type: 'none' } };
  let act = { type: 'none' };
  for (const t of targets) {
    if (dist(best.n.x, best.n.z, t.x, t.z) <= WEAPON.tt33.eff + 3.01) { act = { type: 'aim', target: t.id }; break; }
  }
  return { path: pathFrom(R, best.n.x, best.n.z), act };
}

// 적 박격포: 정찰대장이 보는 아군을 노려 다음 턴 탄착 예고
export function mortarPlan(s, out) {
  const m = unitById(s, 'mortar'), lee = unitById(s, 'lee');
  if (!m || !isActive(m) || m.ammo <= 0 || !lee || !isActive(lee) || isSupp(s, lee)) return;
  const seen = s.units.filter((a) => a.side === 'ally' && isActive(a) && seesUnitFrom(s, lee, lee.x, lee.z, a));
  if (!seen.length) return;
  let best = null;
  for (const a of seen) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const cx = a.x + dx, cz = a.z + dz;
    if (cx < 1 || cz < 1 || cx > W - 2 || cz > H - 2) continue;
    if (dist(cx, cz, m.x, m.z) < 2) continue;
    let sc = 0;
    for (const t of strikeTiles(cx, cz)) {
      const o = unitAt(s, t.x, t.z);
      if (o && o.side === 'ally' && isActive(o)) sc += 1 + (tileAt(s, o.x, o.z).cover === 0 ? 0.5 : 0) + (o.gunner ? 0.4 : 0);
      if (o && o.side === 'enemy' && isActive(o)) sc -= 2;
    }
    const key = sc * 100 - cx * 0.01 - cz * 0.001;
    if (sc >= 1 && (!best || key > best.key)) best = { cx, cz, key };
  }
  if (!best) return;
  m.ammo -= 1;
  s.strikes.push({ side: 'enemy', x: best.cx, z: best.cz, turn: s.turn + 1 });
  ev(s, out, { t: 'mark', side: 'enemy', x: best.cx, z: best.cz });
}

// 예고 표시용: 보이는 적들의 계획
export function previewPlans(s) {
  const ma = unitById(s, 'ma');
  const level = ma && isActive(ma) ? 2 : 1;
  const res = [];
  for (const u of s.units) {
    if (u.side !== 'enemy' || !isActive(u) || u.kind === 'static') continue;
    if (!sideSees(s, 'ally', u)) continue;
    const p = planEnemy(s, u);
    res.push({ id: u.id, path: p.path, act: p.act, flee: !!p.flee, surrender: !!p.surrender, level });
  }
  return res;
}

// 마지막으로 본 적 위치 기록 (안개 속 '?')
export function updateSeen(s) {
  for (const u of s.units) {
    if (u.side !== 'enemy') continue;
    if (!isActive(u)) { delete s.seen[u.id]; continue; }
    if (sideSees(s, 'ally', u)) s.seen[u.id] = { x: u.x, z: u.z, turn: s.turn, vis: true };
    else if (s.seen[u.id]) s.seen[u.id].vis = false;
  }
}

// ───────── 전공 평가
export function score(s) {
  const r = [];
  const win = s.result && s.result.win;
  r.push(['주 목표', win ? 50 : 0, 50]);
  const allies = allyUnits(s);
  const downs = allies.filter((u) => u.status === 'down').length;
  r.push(['부대원 무사 (쓰러진 사람 1명마다 −5)', Math.max(0, 15 - downs * 5), 15]);
  r.push(['민간인 피해 없음 (마을 포격 자제)', s.civil === 0 ? 10 : 0, 10]);
  r.push(['숨은 목표·전리품 (1개 5점)', Math.min(15, s.items.length * 5), 15]);
  r.push(['포로 (1명 2점)', Math.min(5, s.prisoners * 2), 5]);
  const foes = s.units.filter((u) => u.side === 'enemy' && u.kind !== 'static');
  const out = foes.filter((u) => ['dead', 'wreck', 'fled', 'captured', 'retreated'].includes(u.status)).length;
  r.push(['적 무력화 비율', Math.round((out / foes.length) * 10), 10]);
  const total = r.reduce((a, b) => a + b[1], 0);
  const grade = total >= 90 ? 'S' : total >= 75 ? 'A' : total >= 60 ? 'B' : 'C';
  return { rows: r, total, grade, max: 105 };
}

export { STORY, MAX_TURN, OBJECTIVE };
