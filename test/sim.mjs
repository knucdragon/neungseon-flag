// 자동 대전 — 간단한 아군 봇으로 수백 판 돌려 오류·밸런스 확인
import * as R from '../src/rules.js';

const k = (x, z) => x + ',' + z;

function enemyStrikeTiles(s) {
  const set = new Set();
  for (const st of s.strikes) if (st.side === 'enemy') for (const t of R.strikeTiles(st.x, st.z)) set.add(k(t.x, t.z));
  return set;
}

function bestShot(s, u, kinds = ['aim']) {
  let best = null;
  for (const t of s.units) {
    if (t.side !== 'enemy' || !R.isActive(t)) continue;
    for (const kind of kinds) {
      if (!R.canTarget(s, u, t, kind)) continue;
      let sc;
      if (kind === 'supp') { const si = R.suppInfo(s, u, t); sc = si.main * 8; }
      else { const a = R.attackInfo(s, u, t, { kind }); sc = a.pct * a.dmg / 10 + (t.named ? 30 : 0) + (kind === 'demo' ? 100 : 0) + (a.immob && !t.immobile ? 80 : 0); if (a.immob && t.immobile) sc -= 60; }
      if (!best || sc > best.sc) best = { t, kind, sc };
    }
  }
  return best;
}

function botTurn(s, opts) {
  const danger = enemyStrikeTiles(s);
  const order = ['jang', 'kang', 'baek', 'han', 'ma', 'yoon'];
  for (const id of order) {
    const u = R.unitById(s, id);
    if (!u || !R.isActive(u) || u.acted) continue;
    // 포격 예고 칸이면 피함
    if (danger.has(k(u.x, u.z)) && !u.moved) {
      const RR = R.reach(s, u);
      let best = null;
      for (const n of RR.values()) {
        if (n.passOnly || danger.has(k(n.x, n.z))) continue;
        const t = R.tileAt(s, n.x, n.z);
        const sc = t.cover * 3 - n.cost * 0.2 - Math.abs(n.z - u.z) * 0.1;
        if (!best || sc > best.sc) best = { n, sc };
      }
      if (best && !(id === 'jang' && R.onGun(s, u) && s.cp >= 2 && opts.holdGun)) R.actMove(s, id, best.n.x, best.n.z);
      else if (s.cp >= 2) R.cmdHold(s, id);
    }
    if (id === 'jang') {
      // 멈춘 자주포에 육박
      const immo = s.units.find((e) => e.kind === 'veh' && R.isActive(e) && e.immobile);
      const free = s.units.find((e) => e.kind === 'veh' && R.isActive(e) && !e.immobile && R.sideSees(s, 'ally', e));
      if (free && R.onGun(s, u) && s.gunAmmo > 0 && R.canTarget(s, u, free, 'aim')) { R.actAttack(s, id, free.id, 'aim'); continue; }
      if (immo && s.grenades > 0 && !u.moved) {
        const RR = R.reach(s, u);
        let best = null;
        for (const n of RR.values()) {
          if (n.passOnly || R.dist(n.x, n.z, immo.x, immo.z) >= 1.5) continue;
          const dir = R.relDir(immo, n.x, n.z);
          const sc = dir * 10 - n.cost;
          if (!best || sc > best.sc) best = { n, sc };
        }
        if (best) { R.actMove(s, id, best.n.x, best.n.z); R.actAttack(s, id, immo.id, 'demo'); continue; }
      }
      if (immo && R.canTarget(s, u, immo, 'demo')) { R.actAttack(s, id, immo.id, 'demo'); continue; }
      const b = bestShot(s, u);
      if (b) R.actAttack(s, id, b.t.id, b.kind);
      continue;
    }
    if (id === 'ma') {
      if (s.cp >= 3 && s.arty > 0) {
        let best = null;
        for (const e of s.units) {
          if (e.side !== 'enemy' || !R.isActive(e) || !R.sideSees(s, 'ally', e)) continue;
          for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
            const cx = e.x + dx, cz = e.z + dz;
            if (!R.artyOk(s, cx, cz) || R.strikeHasCivil(s, cx, cz)) continue;
            let sc = 0;
            for (const t of R.strikeTiles(cx, cz)) { const o = R.unitAt(s, t.x, t.z); if (o && R.isActive(o)) sc += o.side === 'enemy' ? 1 : -3; }
            if (sc >= 2 && (!best || sc > best.sc)) best = { cx, cz, sc };
          }
        }
        if (best) { R.cmdArty(s, best.cx, best.cz, true); }
      }
      R.actWait(s, id);
      continue;
    }
    if (id === 'yoon') {
      const down = s.units.find((a) => a.side === 'ally' && a.status === 'down');
      if (down && !u.skillUsed) {
        if (R.dist(u.x, u.z, down.x, down.z) >= 1.5 && !u.moved) {
          const RR = R.reach(s, u);
          let best = null;
          for (const n of RR.values()) if (!n.passOnly && (!best || R.dist(n.x, n.z, down.x, down.z) < R.dist(best.x, best.z, down.x, down.z))) best = n;
          if (best) R.actMove(s, id, best.x, best.z);
        }
        if (R.skillTargets(s, id).length) { R.actSkill(s, id, down.id); continue; }
      }
      if (u.heals > 0) {
        const hurt = s.units.filter((a) => a.side === 'ally' && R.isActive(a) && (a.hp <= 6 || R.isSupp(s, a)) && R.dist(a.x, a.z, u.x, u.z) < 1.5);
        if (hurt.length) { R.actHeal(s, id, hurt[0].id); continue; }
      }
      R.actWait(s, id);
      continue;
    }
    if (id === 'han' && opts.hanSafe && !u.moved && s.turn === 1) { R.actMove(s, id, 10, 10); }
    if (id === 'han') {
      const tgts = R.skillTargets(s, id);
      const pressed = tgts.filter((a) => R.isSupp(s, a));
      if (!u.skillUsed && pressed.length) { R.actSkill(s, id, pressed[0].id); continue; }
    }
    // 근접 돌격 기회
    const adj = s.units.find((e) => e.side === 'enemy' && R.isActive(e) && R.isSupp(s, e) && R.canTarget(s, u, e, 'assault'));
    if (adj && opts.assault) { R.actAttack(s, id, adj.id, 'assault'); continue; }
    const b = bestShot(s, u, id === 'kang' ? ['supp', 'aim'] : ['aim']);
    if (b && b.sc > 6) { R.actAttack(s, id, b.t.id, b.kind); continue; }
    const ow = R.actOverwatch(s, id);
    if (ow.error) R.actWait(s, id);
  }
  // 모두 가장 가까운 적 쪽을 바라봄
  for (const u of s.units) {
    if (u.side !== 'ally' || !R.isActive(u)) continue;
    let near = null;
    for (const e of s.units) if (e.side === 'enemy' && R.isActive(e) && R.sideSees(s, 'ally', e)) { const d = R.dist(u.x, u.z, e.x, e.z); if (!near || d < near.d) near = { e, d }; }
    if (near) { const f = { x: u.x, z: u.z, facing: u.facing }; R.faceToward(f, near.e.x, near.e.z); R.actFace(s, u.id, f.facing); }
  }
  // 재행동: 장태호가 쏠 수 있으면
  const jang = R.unitById(s, 'jang');
  if (R.reactTargets(s).includes(jang) && s.units.some((e) => e.kind === 'veh' && R.isActive(e) && !e.immobile && R.canTarget(s, jang, e, 'aim'))) {
    R.cmdReact(s, 'jang');
    const free = s.units.find((e) => e.kind === 'veh' && R.isActive(e) && !e.immobile && R.canTarget(s, jang, e, 'aim'));
    if (free) R.actAttack(s, 'jang', free.id, 'aim');
  }
}

function play(seed, opts) {
  const s = R.newGame(seed);
  let guard = 0;
  while (!s.result && guard++ < 20) {
    R.updateSeen(s);
    R.previewPlans(s);
    botTurn(s, opts);
    if (s.result) break;
    R.endPlayerTurn(s);
  }
  return s;
}

const N = +(process.argv[2] || 300);
const opts = { assault: true, holdGun: true, hanSafe: process.argv[3] === 'safe' };
let wins = 0, grades = { S: 0, A: 0, B: 0, C: 0 }, downs = 0, vehK = 0, items = 0, turns = 0, why = {};
const t0 = Date.now();
for (let i = 0; i < N; i++) {
  const s = play(1000 + i, opts);
  const sc = R.score(s);
  if (s.result.win) wins++;
  grades[sc.grade]++;
  downs += s.units.filter((u) => u.side === 'ally' && u.status === 'down').length;
  vehK += s.units.filter((u) => u.kind === 'veh' && u.status === 'wreck').length;
  items += s.items.length;
  turns += s.turn;
  why[s.result.why] = (why[s.result.why] || 0) + 1;
}
console.log(`판 ${N} · 승률 ${(wins / N * 100).toFixed(1)}% · 등급`, grades, `· 평균 쓰러짐 ${(downs / N).toFixed(2)} · 자주포 격파 ${(vehK / N).toFixed(2)} · 전리품 ${(items / N).toFixed(2)} · 평균 턴 ${(turns / N).toFixed(2)} · ${Date.now() - t0}ms`);
console.log(why);
