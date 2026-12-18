// 3D 화면 — 지형·소품·유닛·표시·연출
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { W, H, ASCII, TILE, baseLevel, ALLIES } from './data.js';

const LV = 0.55; // 고도 1단 높이
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const vnoise = (x, z) => {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
};
const fbm = (x, z) => vnoise(x, z) * 0.5 + vnoise(x * 2.1, z * 2.1) * 0.3 + vnoise(x * 4.3, z * 4.3) * 0.2;
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

function tileLevel(i, j) {
  const ci = Math.max(0, Math.min(W - 1, i)), cj = Math.max(0, Math.min(H - 1, j));
  const ch = ASCII[cj][ci];
  if (ch === '~' || ch === 'B') return -1.15;
  if (ch === 'f') return -0.75;
  let l = baseLevel(ch, ci, cj);
  // 지도 밖은 언덕으로 감쌈
  const out = Math.max(ci - i, i - ci, cj - j, j - cj);
  if (out > 0 && ch !== '~' && ch !== 'B') l += Math.min(3.2, out * 0.55);
  return l;
}
export function heightAt(x, z) {
  const u = x - 0.5, v = z - 0.5;
  const i = Math.floor(u), j = Math.floor(v);
  const fu = u - i, fv = v - j;
  const su = fu * fu * (3 - 2 * fu), sv = fv * fv * (3 - 2 * fv);
  const a = tileLevel(i, j), b = tileLevel(i + 1, j), c = tileLevel(i, j + 1), d = tileLevel(i + 1, j + 1);
  let l = lerp(lerp(a, b, su), lerp(c, d, su), sv);
  let h = l * LV + (fbm(x * 0.7, z * 0.7) - 0.5) * 0.12;
  const out = Math.max(-x, x - W, -z, z - H);
  if (out > 0) h += fbm(x * 0.25, z * 0.25) * Math.min(1, out / 6) * 1.6;
  return h;
}
export const WATER_Y = -0.42;
export function unitY(x, z) {
  const ch = ASCII[z][x];
  if (ch === 'B') return 0.06;
  if (ch === 'f') return Math.max(heightAt(x + 0.5, z + 0.5), WATER_Y - 0.08);
  return heightAt(x + 0.5, z + 0.5);
}

const PAL = {
  field: '#93a152', road: '#a88b5c', bridge: '#5d5a44', water: '#5d5a44', ford: '#8d8571', paddy: '#7da34a',
  forest: '#4a6a2c', hill: '#6f8a3e', hill2: '#7d8a4a', village: '#ae9a77', house: '#ae9a77', post: '#ae9a77',
  wall: '#9a9f6a', trench: '#7d6b4a', gun: '#8b7a55', crater: '#6b5c45', out: '#6f8a3e',
};
const colOf = (i, j) => {
  if (i < 0 || j < 0 || i >= W || j >= H) return new THREE.Color(PAL.out);
  return new THREE.Color(PAL[TILE[ASCII[j][i]].key]);
};

export class View {
  constructor(host) {
    this.host = host;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    host.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 2, 0.1, 200);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.12, minDistance: 5, maxDistance: 28, maxPolarAngle: 1.2, minPolarAngle: 0.3, screenSpacePanning: false, rotateSpeed: 0.6, panSpeed: 0.9 });
    this.controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
    this.controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
    this.controls.addEventListener('change', () => (this.dirty = true));
    this.units = new Map();
    this.fx = [];
    this.tags = new Map();
    this.floats = [];
    this.dirty = true;
    this.clock = new THREE.Clock();
    this.buildWorld();
    this.overlay = new THREE.Group(); this.scene.add(this.overlay);
    this.planG = new THREE.Group(); this.scene.add(this.planG);
    this.ghostG = new THREE.Group(); this.scene.add(this.ghostG);
    this.homeView();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    // 움직임이 없을 때는 초당 30장으로 줄여 배터리를 아낌
    let last = 0;
    this.touching = false;
    const loop = (t) => {
      requestAnimationFrame(loop);
      const lively = this.fx.length || this.camTween || this.shakeT || this.touching;
      if (!lively && t - last < 31) return;
      last = t;
      this.frame();
    };
    requestAnimationFrame(loop);
  }

  resize() {
    const w = this.host.clientWidth || window.innerWidth, h = this.host.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = this.camera.aspect < 1.2 ? 52 : 34;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  homeView() {
    this.camera.position.set(W / 2 + 1.2, 10.5, H + 4.2);
    this.controls.target.set(W / 2 - 0.3, 0, H / 2 + 1.6);
    this.controls.update();
    this.dirty = true;
  }

  // ───────── 세계
  buildWorld() {
    const sc = this.scene;
    sc.background = new THREE.Color(0xc9d2d6);
    this.fog = new THREE.Fog(0xd8ddde, 16, 46);
    sc.fog = this.fog;
    this.hemi = new THREE.HemisphereLight(0xdfe7f0, 0x5a4a30, 0.95); sc.add(this.hemi);
    const sun = (this.sun = new THREE.DirectionalLight(0xffe0b8, 2.1));
    sun.position.set(W / 2 + 14, 16, H / 2 - 10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
    Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 70 });
    sun.target.position.set(W / 2, 0, H / 2);
    sc.add(sun, sun.target);

    // 지형
    const M = 16;
    const g = new THREE.PlaneGeometry(W + 2 * M, H + 2 * M, (W + 2 * M) * 6, (H + 2 * M) * 6);
    g.rotateX(-Math.PI / 2); g.translate(W / 2, 0, H / 2);
    const p = g.attributes.position, col = new Float32Array(p.count * 3);
    const tmp = new THREE.Color(), rock = new THREE.Color('#8a8172');
    for (let n = 0; n < p.count; n++) {
      const x = p.getX(n), z = p.getZ(n);
      p.setY(n, heightAt(x, z));
      const u = x - 0.5, v = z - 0.5, i = Math.floor(u), j = Math.floor(v);
      let fu = u - i, fv = v - j;
      fu = sstep(0.32, 0.68, fu); fv = sstep(0.32, 0.68, fv);
      const c00 = colOf(i, j), c10 = colOf(i + 1, j), c01 = colOf(i, j + 1), c11 = colOf(i + 1, j + 1);
      tmp.copy(c00).lerp(c10, fu);
      const t2 = c01.clone().lerp(c11, fu);
      tmp.lerp(t2, fv);
      const out = Math.max(-x, x - W, -z, z - H);
      if (out > 0) tmp.lerp(new THREE.Color('#5d7a33'), sstep(0, 3, out) * fbm(x * 0.3, z * 0.3));
      tmp.multiplyScalar(0.9 + vnoise(x * 2.7, z * 2.7) * 0.18);
      col[n * 3] = tmp.r; col[n * 3 + 1] = tmp.g; col[n * 3 + 2] = tmp.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    const nm = g.attributes.normal;
    for (let n = 0; n < p.count; n++) {
      const s = 1 - nm.getY(n);
      if (s > 0.1) { const f = sstep(0.1, 0.32, s) * 0.6; col[n * 3] = lerp(col[n * 3], rock.r, f); col[n * 3 + 1] = lerp(col[n * 3 + 1], rock.g, f); col[n * 3 + 2] = lerp(col[n * 3 + 2], rock.b, f); }
    }
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 });
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vWP;
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }`).replace('#include <color_fragment>', `#include <color_fragment>
float g1 = vn(vWP.xz * 9.0), g2 = vn(vWP.xz * 29.0), g3 = vn(vWP.xz * 2.1);
diffuseColor.rgb *= 0.86 + g1 * 0.15 + g2 * 0.1 + (g3 - 0.5) * 0.1;`);
    };
    this.terrain = new THREE.Mesh(g, mat);
    this.terrain.receiveShadow = true;
    sc.add(this.terrain);

    // 강물
    const water = new THREE.Mesh(new THREE.PlaneGeometry(W + 2 * M, 2.9).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x4f7f8a, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.88 }));
    water.position.set(W / 2, WATER_Y, 3.0);
    water.receiveShadow = true;
    sc.add(water);
    this.water = water;

    const std = (c, r = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
    this.std = std;
    const shadowAll = (o) => { o.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } }); return o; };
    this.shadowAll = shadowAll;

    // 논물·논둑
    {
      const wg = new THREE.PlaneGeometry(0.84, 0.84).rotateX(-Math.PI / 2);
      const wm = new THREE.MeshStandardMaterial({ color: 0x86a58c, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.45 });
      const bund = std(0x8c7a52, 1);
      const bg1 = new THREE.BoxGeometry(1, 0.05, 0.06), bg2 = new THREE.BoxGeometry(0.06, 0.05, 1);
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        if (ASCII[j][i] !== 'p') continue;
        const y = heightAt(i + 0.5, j + 0.5);
        const w = new THREE.Mesh(wg, wm); w.position.set(i + 0.5, y + 0.02, j + 0.5); w.receiveShadow = true; sc.add(w);
        const b1 = new THREE.Mesh(bg1, bund); b1.position.set(i + 0.5, y + 0.02, j + 0.03); sc.add(b1);
        const b2 = new THREE.Mesh(bg2, bund); b2.position.set(i + 0.03, y + 0.02, j + 0.5); sc.add(b2);
      }
    }
    // 나무
    {
      const trunkG = new THREE.CylinderGeometry(0.035, 0.05, 0.32, 5).translate(0, 0.16, 0);
      const pineG = mergeGeometries([new THREE.ConeGeometry(0.3, 0.42, 8).translate(0, 0.42, 0), new THREE.ConeGeometry(0.24, 0.36, 8).translate(0, 0.66, 0), new THREE.ConeGeometry(0.16, 0.34, 8).translate(0, 0.9, 0)]);
      const leafG = mergeGeometries([new THREE.IcosahedronGeometry(0.26, 1).translate(0, 0.55, 0), new THREE.IcosahedronGeometry(0.2, 1).translate(0.16, 0.45, 0.06), new THREE.IcosahedronGeometry(0.19, 1).translate(-0.13, 0.47, -0.08), new THREE.IcosahedronGeometry(0.17, 1).translate(0.02, 0.74, 0.04)]);
      const pts = [];
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        if (ASCII[j][i] !== 'T') continue;
        for (let n = 0; n < 4; n++) {
          const x = i + 0.18 + hash(i * 7 + n, j) * 0.64, z = j + 0.18 + hash(j * 5 + n, i + 3) * 0.64;
          pts.push([x, z, 0.8 + hash(i + n, j * 3) * 0.5, hash(n + i, j + 9) > 0.45]);
        }
      }
      for (let n = 0; n < 7000 && pts.length < 1300; n++) {
        const x = -14 + hash(n, 21) * (W + 28), z = -14 + hash(22, n) * (H + 28);
        const out = Math.max(-x, x - W, -z, z - H);
        if (out < 0.8 || (z > 1 && z < 5 && out < 4) || hash(n, 23) > 0.3 + fbm(x * 0.3, z * 0.3) * 0.5) continue;
        pts.push([x, z, 0.85 + hash(n, 24) * 0.7, hash(n, 25) > 0.35]);
      }
      // 마을 주변 몇 그루
      [[5.6, 9.3], [13.4, 12.6], [6.3, 13.2], [13.6, 9.4], [3.5, 13.5]].forEach(([x, z]) => pts.push([x, z, 1.0, false]));
      const n = pts.length, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), pp = new THREE.Vector3();
      const trunks = new THREE.InstancedMesh(trunkG, std(0x5a4530), n);
      const pines = new THREE.InstancedMesh(pineG, std(0xffffff, 0.9), n), leaves = new THREE.InstancedMesh(leafG, std(0xffffff, 0.9), n);
      const hide = new THREE.Matrix4().makeScale(0, 0, 0);
      pts.forEach(([x, z, sc0, pine], k) => {
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hash(k, 5) * 6.28); s.set(sc0, sc0 * (0.9 + hash(k, 6) * 0.3), sc0); pp.set(x, heightAt(x, z) - 0.02, z);
        m4.compose(pp, q, s); trunks.setMatrixAt(k, m4);
        const c = pine ? new THREE.Color().setHSL(0.27 + hash(k, 7) * 0.05, 0.38, 0.2 + hash(k, 8) * 0.08) : new THREE.Color().setHSL(0.2 + hash(k, 7) * 0.07, 0.42, 0.28 + hash(k, 8) * 0.1);
        if (pine) { pines.setMatrixAt(k, m4); leaves.setMatrixAt(k, hide); } else { leaves.setMatrixAt(k, m4); pines.setMatrixAt(k, hide); }
        pines.setColorAt(k, c); leaves.setColorAt(k, c);
      });
      [trunks, pines, leaves].forEach((o) => { o.castShadow = true; o.receiveShadow = true; sc.add(o); });
    }
    // 벼·풀
    {
      const rg = new THREE.ConeGeometry(0.028, 0.09, 5).translate(0, 0.045, 0);
      const gg = new THREE.ConeGeometry(0.022, 0.1, 3).translate(0, 0.05, 0);
      const rice = [], grass = [];
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        const ch = ASCII[j][i];
        if (ch === 'p') for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) rice.push([i + 0.14 + a * 0.18, j + 0.14 + b * 0.18]);
        if ('.^AT'.includes(ch)) for (let n = 0; n < 16; n++) grass.push([i + hash(i * 3 + n, j) , j + hash(j * 3 + n, i + 1), n + i * 31 + j * 7]);
      }
      const mk = (geo, list, color, fn) => {
        const im = new THREE.InstancedMesh(geo, std(color, 1), list.length), m4 = new THREE.Matrix4();
        list.forEach((pt, k) => { fn(m4, pt, k); im.setMatrixAt(k, m4); });
        im.receiveShadow = true; sc.add(im); return im;
      };
      mk(rg, rice, 0x8cb04a, (m4, [x, z]) => m4.makeTranslation(x, heightAt(x, z) + 0.02, z));
      const gi = mk(gg, grass, 0xffffff, (m4, [x, z, k]) => { const q = new THREE.Quaternion().setFromEuler(new THREE.Euler((hash(k, 53) - 0.5) * 0.5, hash(k, 54) * 6.3, (hash(k, 55) - 0.5) * 0.5)); const s0 = 0.7 + hash(k, 56) * 0.7; m4.compose(new THREE.Vector3(x, heightAt(x, z) - 0.01, z), q, new THREE.Vector3(s0, s0, s0)); });
      grass.forEach(([, , k], n) => gi.setColorAt(n, new THREE.Color().setHSL(0.21 + hash(k, 57) * 0.05, 0.4, 0.24 + hash(k, 58) * 0.1)));
    }
    // 초가집·우편국
    const makeHouse = (post) => {
      const gr = new THREE.Group();
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.32, 0.5), std(post ? 0xe4dccb : 0xd8ccb2)); wall.position.y = 0.16; gr.add(wall);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.04, 0.54), std(0x5d4630)); beam.position.y = 0.33; gr.add(beam);
      if (post) {
        const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.5, 0.3, 4, 1), std(0x55606a, 0.7)); roof.rotation.y = Math.PI / 4; roof.scale.set(1.15, 1, 0.8); roof.position.y = 0.5; gr.add(roof);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.7, 5), std(0x3b3f3a)); pole.position.set(0.36, 0.35, 0.28); gr.add(pole);
        const sign = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.09, 0.02), std(0xb03a2e)); sign.position.set(0, 0.24, 0.26); gr.add(sign);
      } else {
        const roof = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), std(0xb9935a, 0.98)); roof.scale.set(1.0, 0.5, 0.66); roof.position.y = 0.34; gr.add(roof);
      }
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, 0.02), std(0x4a3828)); door.position.set(0.12, 0.1, 0.255); gr.add(door);
      return shadowAll(gr);
    };
    const stone = std(0x9a8f7c), sand = std(0xa8946a, 1);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const ch = ASCII[j][i];
      const y = heightAt(i + 0.5, j + 0.5);
      if (ch === 'h' || ch === 'P') { const hs = makeHouse(ch === 'P'); hs.position.set(i + 0.5, y, j + 0.5); hs.rotation.y = ch === 'P' ? 0 : hash(i, j) * 0.5 - 0.25; sc.add(hs); }
      if (ch === 'w') { const w = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 0.12), stone); w.position.set(i + 0.5, y + 0.07, j + 0.12); shadowAll(w); sc.add(w); }
      if (ch === 't' || ch === 'g') {
        for (let a = 0; a < 7; a++) {
          const ang = Math.PI + (a / 6) * Math.PI;
          const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.12, 2, 6), sand);
          b.rotation.z = Math.PI / 2; b.rotation.y = -ang;
          b.position.set(i + 0.5 + Math.cos(ang) * 0.4, y + 0.06, j + 0.5 + Math.sin(ang) * 0.4);
          shadowAll(b); sc.add(b);
        }
      }
      if (ch === 'f') for (let a = 0; a < 6; a++) { const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.08 + hash(a, j) * 0.06), stone); r.position.set(i + 0.2 + hash(a, i) * 0.6, WATER_Y + 0.02, j + 0.2 + hash(i, a) * 0.6); shadowAll(r); sc.add(r); }
    }
    // 다리
    {
      const gr = new THREE.Group(), wood = std(0x6b5238);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.06, 2.4), wood); deck.position.set(9.5, 0.03, 3.0); gr.add(deck);
      for (let n = -1; n <= 1; n++) for (const sx of [-0.36, 0.36]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.9, 5), wood); post.position.set(9.5 + sx, -0.4, 3.0 + n * 0.9); gr.add(post); }
      for (const sx of [-0.42, 0.42]) { const rail = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 2.4), wood); rail.position.set(9.5 + sx, 0.24, 3.0); gr.add(rail); }
      sc.add(shadowAll(gr));
    }
    // 대전차포 (진지에 고정)
    this.atGun = this.makeATGun();
    this.atGun.position.set(8.5, unitY(8, 8), 8.5);
    this.atGun.scale.setScalar(1.3);
    sc.add(this.atGun);
    // 연기 기둥 (멀리 불타는 마을)
    this.smokeTex = this.makeSmokeTex();
    this.smokes = [];
    [[3.5, -3], [15.5, -4.5], [20, 6]].forEach(([x, z], n) => {
      for (let a = 0; a < 12; a++) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.smokeTex, transparent: true, depthWrite: false, opacity: 0.5, color: n === 1 ? 0x8a8478 : 0xffffff }));
        this.smokes.push({ sp, x, z, y0: heightAt(x, z), ph: a / 12, sp0: 0.5 + hash(a, n) * 0.5, dx: (hash(n, a) - 0.5) * 0.8 });
        sc.add(sp);
      }
    });
    this.craters = new THREE.Group(); sc.add(this.craters);
    // 목표(우편국) 표시 — 바닥 고리와 깃발
    {
      const ox = 10.5, oz = 11.5, oy = heightAt(ox, oz);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.7, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd35a, transparent: true, opacity: 0.85, depthWrite: false }));
      ring.position.set(ox, oy + 0.04, oz); ring.renderOrder = 2; ring.userData.objRing = true;
      sc.add(ring); this.objRing = ring;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.1, 6), std(0x4a3a2a));
      pole.position.set(ox - 0.42, oy + 0.55, oz - 0.3); sc.add(shadowAll(pole));
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.22, 6, 1), new THREE.MeshStandardMaterial({ color: 0xf3efe4, side: THREE.DoubleSide, roughness: 0.9 }));
      flag.position.set(ox - 0.42 + 0.17, oy + 0.99, oz - 0.3); sc.add(flag); this.flag = flag;
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.045, 16), new THREE.MeshBasicMaterial({ color: 0xc0392b, side: THREE.DoubleSide }));
      dot.position.set(0, 0, 0.002); flag.add(dot);
    }
  }

  makeSmokeTex() {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    gr.addColorStop(0, 'rgba(235,228,215,0.9)'); gr.addColorStop(0.5, 'rgba(210,200,185,0.45)'); gr.addColorStop(1, 'rgba(200,190,175,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }

  makeATGun() {
    const std = this.std;
    const g = new THREE.Group(), m = std(0x56603a, 0.7), dark = std(0x2b2c24);
    const shield = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.03), m); shield.position.set(0, 0.2, -0.05); g.add(shield);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.55, 8), dark); bar.rotation.x = Math.PI / 2; bar.position.set(0, 0.2, -0.3); g.add(bar);
    for (const sx of [-0.17, 0.17]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.04, 12), dark); w.rotation.z = Math.PI / 2; w.position.set(sx, 0.08, 0.02); g.add(w); }
    const trail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.45), m); trail.position.set(0, 0.06, 0.25); g.add(trail);
    return this.shadowAll(g);
  }

  // ───────── 유닛 모델
  makeSoldier(foe, pose, colorHex) {
    const std = this.std;
    const g = new THREE.Group();
    const cloth = std(foe ? 0x7d7a5c : 0x5f6b3a), dark = std(foe ? 0x6a6a48 : 0x48512c);
    const boot = std(0x2e2a22), skin = std(0xd6b08c), steel = std(0x3b3f3a, 0.6);
    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.16, 0.08), boot); legs.position.y = 0.08; g.add(legs);
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.13, 3, 8), cloth); body.position.y = 0.26; g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8), skin); head.position.y = 0.42; g.add(head);
    if (pose === 'civ') {
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.064, 10, 6, 0, Math.PI * 2, 0, Math.PI / 1.7), std(0x2a2420)); hair.position.y = 0.43; g.add(hair);
      body.material = std(0x9b8a74);
    } else if (pose === 'cap') {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.05, 10), dark); cap.position.y = 0.47; g.add(cap);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.012, 0.05), dark); visor.position.set(0, 0.45, 0.06); g.add(visor);
    } else {
      const helm = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), dark); helm.position.y = 0.43; helm.scale.set(1, 0.75, 1); g.add(helm);
    }
    if (pose !== 'civ' && pose !== 'med') { const gun = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.025, pose === 'mg' ? 0.38 : pose === 'sniper' ? 0.4 : 0.3), steel); gun.position.set(0.07, 0.28, 0.08); gun.rotation.x = -0.25; g.add(gun); }
    if (pose === 'mg') { const bp = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.06), steel); bp.position.set(0.07, 0.3, 0.1); g.add(bp); }
    if (pose === 'sniper') { const sc = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.1, 6), steel); sc.rotation.x = Math.PI / 2; sc.position.set(0.07, 0.32, 0.06); g.add(sc); }
    if (pose === 'radio' || pose === 'civ') { const r = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.13, 0.06), std(0x3e4a2a)); r.position.set(0, 0.3, -0.08); g.add(r); const a = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.4, 4), steel); a.position.set(0.04, 0.5, -0.09); g.add(a); }
    if (pose === 'med') { const b = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.09, 0.05), std(0xeae4d4)); b.position.set(-0.08, 0.22, 0.05); g.add(b); const band = new THREE.Mesh(new THREE.CylinderGeometry(0.079, 0.079, 0.03, 10), std(0xf2efe6)); band.position.y = 0.3; g.add(band); }
    if (colorHex) { const sash = new THREE.Mesh(new THREE.TorusGeometry(0.077, 0.012, 4, 12), new THREE.MeshBasicMaterial({ color: colorHex })); sash.rotation.x = Math.PI / 2; sash.position.y = 0.2; g.add(sash); }
    return this.shadowAll(g);
  }
  makeSU76() {
    const std = this.std;
    const g = new THREE.Group(), hull = std(0x4d5238, 0.7), dark = std(0x2b2c24);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.18, 0.92), hull); body.position.y = 0.17; g.add(body);
    const cas = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.2, 0.36), hull); cas.position.set(0, 0.36, -0.16); g.add(cas);
    const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.62, 8), dark); gun.rotation.x = Math.PI / 2; gun.position.set(0, 0.38, 0.28); g.add(gun);
    for (const sx of [-0.27, 0.27]) { const tr = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.15, 0.96), dark); tr.position.set(sx, 0.09, 0); g.add(tr); }
    const star = new THREE.Mesh(new THREE.CircleGeometry(0.05, 5), new THREE.MeshBasicMaterial({ color: 0xa83a2c })); star.position.set(0.241, 0.2, 0.1); star.rotation.y = Math.PI / 2; g.add(star);
    return this.shadowAll(g);
  }
  makeMortar() {
    const g = new THREE.Group(), std = this.std;
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.4, 8), std(0x2b2c24)); tube.rotation.x = -0.7; tube.position.set(0, 0.16, 0.05); g.add(tube);
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.02, 10), std(0x3b3f3a)); plate.position.y = 0.01; g.add(plate);
    const s1 = this.makeSoldier(true); s1.position.set(0.22, 0, -0.08); g.add(s1);
    return this.shadowAll(g);
  }

  addUnit(u) {
    const g = new THREE.Group();
    const foe = u.side === 'enemy';
    const info = ALLIES.find((a) => a.key === u.key);
    if (u.kind === 'veh') g.add(this.makeSU76());
    else if (u.kind === 'static') g.add(this.makeMortar());
    else {
      const pose = { kang: 'mg', jang: 'rifle', baek: 'sniper', ma: 'civ', yoon: 'med', lmg: 'mg', lee: 'cap' }[u.key] || 'rifle';
      if (foe && !u.named && u.kind === 'inf') {
        [[-0.13, 0.05], [0.15, -0.06], [0.02, 0.17]].forEach(([dx, dz], n) => { const s = this.makeSoldier(true, n === 0 && u.key === 'lmg' ? 'mg' : 'rifle'); s.position.set(dx, 0, dz); s.scale.setScalar(0.9); g.add(s); });
      } else g.add(this.makeSoldier(foe, pose, info ? info.color : null));
    }
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.37, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: foe ? 0xff5a4e : 0x5fb3ff, transparent: true, opacity: 0.9, depthWrite: false }));
    ring.position.y = 0.03; ring.renderOrder = 2;
    const wedge = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.16, 3).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: foe ? 0xff5a4e : 0x5fb3ff, depthWrite: false }));
    wedge.position.set(0, 0.05, 0.43); wedge.scale.y = 0.3;
    const holder = new THREE.Group();
    holder.add(g); holder.add(ring); holder.add(wedge);
    const scale = u.kind === 'veh' ? 1.4 : u.kind === 'static' ? 1.5 : 1.75;
    g.scale.setScalar(scale);
    this.scene.add(holder);
    const tag = document.createElement('div');
    tag.className = 'utag ' + (foe ? 'foe' : 'ally');
    tag.innerHTML = `<b></b><i class="hp"><s></s></i><i class="sp"><s></s><u></u></i><em></em>`;
    document.getElementById('tags').appendChild(tag);
    const rec = { u: { ...u }, g, holder, ring, wedge, tag, vx: u.x, vz: u.z, facing: u.facing, visible: true, status: u.status };
    holder.traverse((o) => (o.userData.unitId = u.id));
    this.units.set(u.id, rec);
    this.placeRec(rec, u.x, u.z, u.facing);
    return rec;
  }

  placeRec(rec, x, z, facing) {
    rec.vx = x; rec.vz = z;
    rec.holder.position.set(x + 0.5, unitY(Math.round(x), Math.round(z)), z + 0.5);
    if (facing != null) { rec.facing = facing; rec.holder.rotation.y = [Math.PI, Math.PI / 2, 0, -Math.PI / 2][facing]; }
    this.dirty = true;
  }

  // 상태에 맞춰 모든 유닛을 즉시 맞춤
  sync(s, vis, thrOf) {
    for (const u of s.units) {
      let rec = this.units.get(u.id);
      if (!rec) rec = this.addUnit(u);
      rec.u = u;
      if (rec.vx !== u.x || rec.vz !== u.z || rec.facing !== u.facing) this.placeRec(rec, u.x, u.z, u.facing);
      const show = u.status !== 'reserve' && u.status !== 'fled' && u.status !== 'captured' && u.status !== 'retreated' && u.status !== 'dead' && (u.side === 'ally' || vis.has(u.id));
      rec.holder.visible = show;
      rec.visible = show;
      // 쓰러짐·잔해 표현
      const down = u.status === 'down' || u.status === 'wreck';
      rec.g.rotation.z = u.status === 'down' ? Math.PI / 2.2 : 0;
      rec.g.position.y = u.status === 'down' ? 0.08 : 0;
      if (u.status === 'wreck' && !rec.wrecked) { rec.wrecked = true; rec.g.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.multiplyScalar(0.35); } }); this.addSmoke(u.x + 0.5, u.z + 0.5, true); }
      rec.ring.visible = !down;
      rec.wedge.visible = !down;
      rec.status = u.status;
      // 꼬리표
      const t = rec.tag;
      t.style.display = show ? '' : 'none';
      if (show) {
        const name = u.side === 'ally' ? (ALLIES.find((a) => a.key === u.key) || {}).short || u.name : u.named ? u.name : u.kind === 'veh' ? 'SU-76' : u.kind === 'static' ? '박격포' : u.key === 'lmg' ? '경기관총' : u.key === 'smg' ? '기관단총' : '소총';
        t.querySelector('b').textContent = name;
        t.querySelector('.hp s').style.width = (u.hp / u.maxHp) * 100 + '%';
        const thr = thrOf(u);
        const spEl = t.querySelector('.sp');
        spEl.style.display = u.kind === 'veh' || u.kind === 'static' || down ? 'none' : '';
        spEl.querySelector('s').style.width = Math.min(100, (u.supp / (2 * thr)) * 100) + '%';
        spEl.querySelector('u').style.left = '50%';
        spEl.classList.toggle('on', u.supp >= thr);
        const icons = [];
        if (u.ow) icons.push('경계');
        if (u.hold) icons.push('사수');
        if (u.immobile && u.status === 'ok') icons.push('궤도 파손');
        if (u.supp >= 2 * thr && u.kind === 'inf') icons.push('패주');
        else if (u.supp >= thr && u.kind === 'inf') icons.push('제압됨');
        if (u.status === 'down') icons.push('전투 불능');
        if (u.status === 'wreck') icons.push('격파');
        t.querySelector('em').textContent = icons.join(' · ');
        t.classList.toggle('done', u.side === 'ally' && s.phase === 'player' && u.status === 'ok' && u.acted && u.moved);
      }
    }
    // 포탄 구덩이
    for (const key in s.tiles) {
      if (this.craterSet && this.craterSet.has(key)) continue;
      (this.craterSet ||= new Set()).add(key);
      const [x, z] = key.split(',').map(Number);
      const c = new THREE.Mesh(new THREE.CircleGeometry(0.34, 14).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3e3326, roughness: 1, transparent: true, opacity: 0.85, depthWrite: false }));
      c.position.set(x + 0.5, heightAt(x + 0.5, z + 0.5) + 0.03, z + 0.5);
      this.craters.add(c);
    }
    // 대전차포 사수 없으면 포만 남음
    this.dirty = true;
  }

  // 되감기 등으로 상태가 크게 바뀌면 유닛·구덩이를 새로 만듦
  resetUnits() {
    for (const rec of this.units.values()) { this.scene.remove(rec.holder); rec.tag.remove(); }
    this.units.clear();
    this.craters.clear();
    this.craterSet = new Set();
    // 잔해 연기 제거 (처음 3곳 연기만 남김)
    this.smokes = this.smokes.filter((sm) => { if (sm.wreck) { this.scene.remove(sm.sp); return false; } return true; });
    this.dirty = true;
  }

  markTargets(ids) {
    for (const [uid, rec] of this.units) rec.tag.classList.toggle('tgt', ids.has(uid) && rec.u.side === 'enemy');
  }

  setSelected(id) {
    for (const [uid, rec] of this.units) {
      const on = uid === id;
      rec.ring.material.opacity = on ? 1 : 0.85;
      rec.ring.scale.setScalar(on ? 1.25 : 1);
      rec.tag.classList.toggle('sel', on);
    }
    this.dirty = true;
  }

  // ───────── 표시(칸)
  quad(i, j, lift = 0.04, inset = 0.05) {
    const c = [[i + inset, j + inset], [i + 1 - inset, j + inset], [i + 1 - inset, j + 1 - inset], [i + inset, j + 1 - inset]];
    const y = (x, z) => {
      const ch = ASCII[Math.min(H - 1, Math.max(0, Math.floor(z)))][Math.min(W - 1, Math.max(0, Math.floor(x)))];
      if (ch === 'B') return 0.07 + lift;
      return Math.max(heightAt(x, z), ch === 'f' || ch === '~' ? WATER_Y : -9) + lift;
    };
    const v = c.map(([x, z]) => [x, y(x, z), z]);
    return [v[0], v[2], v[1], v[0], v[3], v[2]];
  }

  // 지형을 따라 휘는 칸 표시 (3×3으로 쪼갬)
  tileMesh(i, j, lift, inset, pos, uv) {
    const N = 3, a = inset, b = 1 - inset;
    const ch = ASCII[j][i];
    const y = (x, z) => {
      if (ch === 'B') return 0.07 + lift;
      const h = heightAt(x, z);
      return (ch === 'f' || ch === '~' ? Math.max(h, WATER_Y) : h) + lift;
    };
    const P = [];
    for (let r = 0; r <= N; r++) for (let c = 0; c <= N; c++) {
      const u = a + ((b - a) * c) / N, v = a + ((b - a) * r) / N;
      P.push([i + u, y(i + u, j + v), j + v, c / N, r / N]);
    }
    const at = (r, c) => P[r * (N + 1) + c];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      for (const q of [at(r, c), at(r + 1, c + 1), at(r, c + 1), at(r, c), at(r + 1, c), at(r + 1, c + 1)]) { pos.push(q[0], q[1], q[2]); uv.push(q[3], q[4]); }
    }
  }

  setOverlay(o) {
    this.overlay.clear();
    const layer = (tiles, color, opacity, lift = 0.04, inset = 0.05, tex) => {
      if (!tiles || !tiles.length) return;
      const pos = [], uv = [];
      for (const t of tiles) this.tileMesh(t.x, t.z, lift, inset, pos, uv);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, map: tex || null, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 3;
      this.overlay.add(mesh);
    };
    if (!this.hatch) this.hatch = this.makeHatch();
    layer(o.range, 0xf0c050, 0.16, 0.035, 0.03);
    layer(o.move, 0x7fe0ff, 0.38);
    layer(o.path, 0x2fb5e8, 0.55, 0.05, 0.18);
    layer(o.danger, 0xff3b2f, 0.7, 0.06, 0.02, this.hatch);
    layer(o.allyStrike, 0x3a8bff, 0.7, 0.06, 0.02, this.hatch);
    layer(o.armed, 0xffb020, 0.5, 0.05, 0.1);
    layer(o.cursor, 0xffffff, 0.5, 0.07, 0.0);
    layer(o.spot, 0xffd54a, 0.55, 0.05, 0.25);
    if (o.targets) for (const t of o.targets) this.overlay.add(this.reticle(t.x, t.z, t.color || 0xff6a4a));
    if (o.faceArrows) for (const a of o.faceArrows) this.overlay.add(this.faceArrow(a));
    this.dirty = true;
  }

  makeHatch() {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(0, 0, 64, 64);
    g.strokeStyle = 'rgba(255,255,255,1)'; g.lineWidth = 9;
    for (let n = -64; n < 128; n += 22) { g.beginPath(); g.moveTo(n, 0); g.lineTo(n + 64, 64); g.stroke(); }
    g.strokeRect(2, 2, 60, 60);
    const t = new THREE.CanvasTexture(c); return t;
  }

  reticle(x, z, color) {
    const g = new THREE.Group();
    const y = unitY(x, z) + 0.05;
    const r = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.44, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false }));
    g.add(r);
    for (let a = 0; a < 4; a++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.01, 0.2), new THREE.MeshBasicMaterial({ color, depthWrite: false }));
      const ang = (a * Math.PI) / 2;
      b.position.set(Math.cos(ang) * 0.5, 0, Math.sin(ang) * 0.5); b.rotation.y = -ang + Math.PI / 2;
      g.add(b);
    }
    g.position.set(x + 0.5, y, z + 0.5);
    g.renderOrder = 4; g.userData.pulse = true;
    return g;
  }

  faceArrow({ x, z, dir }) {
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.4, 3).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffe066, depthWrite: false }));
    m.scale.y = 0.35;
    const [dx, dz] = [[0, -1], [1, 0], [0, 1], [-1, 0]][dir];
    g.add(m);
    g.position.set(x + 0.5 + dx * 0.95, unitY(x, z) + 0.12, z + 0.5 + dz * 0.95);
    g.rotation.y = [Math.PI, Math.PI / 2, 0, -Math.PI / 2][dir];
    g.userData.faceDir = dir;
    return g;
  }

  // 적 행동 예고 화살표
  setPlans(plans, s) {
    this.planG.clear();
    for (const p of plans) {
      const col = p.flee ? 0xc0c0c0 : 0xff4a3a;
      if (p.level >= 2 && p.path.length > 1) {
        const pts = p.path.map((q) => new THREE.Vector3(q.x + 0.5, unitY(q.x, q.z) + 0.16, q.z + 0.5));
        const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.2);
        const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, pts.length * 8, 0.045, 6), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.75, depthWrite: false }));
        tube.renderOrder = 5; this.planG.add(tube);
        const end = pts[pts.length - 1], prev = pts[pts.length - 2];
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.28, 8), new THREE.MeshBasicMaterial({ color: col, depthWrite: false }));
        cone.position.copy(end); cone.lookAt(end.clone().add(end.clone().sub(prev)));
        cone.rotateX(Math.PI / 2);
        this.planG.add(cone);
      }
      if (p.act && p.act.target) {
        const t = s.units.find((u) => u.id === p.act.target);
        if (!t) continue;
        const from = p.level >= 2 ? p.path[p.path.length - 1] : s.units.find((u) => u.id === p.id);
        const a = new THREE.Vector3(from.x + 0.5, unitY(from.x, from.z) + 0.45, from.z + 0.5);
        const b = new THREE.Vector3(t.x + 0.5, unitY(t.x, t.z) + 0.45, t.z + 0.5);
        const mid = a.clone().lerp(b, 0.5); mid.y += 0.6 + a.distanceTo(b) * 0.08;
        const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
        const g = new THREE.BufferGeometry().setFromPoints(curve.getPoints(24));
        const line = new THREE.Line(g, new THREE.LineDashedMaterial({ color: p.act.type === 'assault' ? 0xffa020 : 0xff4a3a, dashSize: 0.18, gapSize: 0.1, transparent: true, opacity: 0.9, depthWrite: false }));
        line.computeLineDistances(); line.renderOrder = 6;
        this.planG.add(line);
        const ret = this.reticle(t.x, t.z, 0xff3b2f); ret.scale.setScalar(0.8); this.planG.add(ret);
      }
    }
    this.dirty = true;
  }

  // 안개 속 마지막으로 본 적 '?'
  setGhosts(ghosts) {
    this.ghostG.clear();
    for (const gh of ghosts) {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d');
      g.fillStyle = 'rgba(120,30,20,0.75)'; g.beginPath(); g.arc(32, 32, 28, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.font = 'bold 40px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 32, 35);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0.85 }));
      sp.scale.set(0.5, 0.5, 0.5);
      sp.position.set(gh.x + 0.5, unitY(gh.x, gh.z) + 0.5, gh.z + 0.5);
      this.ghostG.add(sp);
    }
    this.dirty = true;
  }

  // ───────── 고르기
  pick(cx, cy) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster(); ray.setFromCamera(v, this.camera);
    // 방향 화살표
    const fa = ray.intersectObjects(this.overlay.children.filter((o) => o.userData.faceDir != null), true);
    if (fa.length) { let o = fa[0].object; while (o && o.userData.faceDir == null) o = o.parent; if (o) return { faceDir: o.userData.faceDir }; }
    const vis = [...this.units.values()].filter((r) => r.holder.visible).map((r) => r.holder);
    const hu = ray.intersectObjects(vis, true);
    let unitId = null;
    if (hu.length) unitId = hu[0].object.userData.unitId;
    const ht = ray.intersectObject(this.terrain);
    let tile = null;
    if (ht.length) { const p = ht[0].point; tile = { x: Math.floor(p.x), z: Math.floor(p.z) }; }
    // 물 위(다리·여울)는 평면으로 다시
    if (!tile || (ASCII[tile.z] && '~fB'.includes(ASCII[tile.z][tile.x]))) {
      const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.0);
      const p = new THREE.Vector3();
      if (ray.ray.intersectPlane(pl, p)) tile = { x: Math.floor(p.x), z: Math.floor(p.z) };
    }
    if (tile && (tile.x < 0 || tile.z < 0 || tile.x >= W || tile.z >= H)) tile = null;
    if (unitId) { const rec = this.units.get(unitId); tile = { x: rec.vx, z: rec.vz }; }
    return { unitId, tile };
  }

  // ───────── 카메라
  // shift: 화면에서 대상이 왼쪽에 오도록 시점을 오른쪽으로 옮기는 양(칸)
  focus(x, z, ms = 500, shift = 0) {
    const to = new THREE.Vector3(x + 0.5, 0, z + 0.5);
    if (shift) {
      const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
      right.y = 0; right.normalize();
      to.addScaledVector(right, shift);
    }
    const off = this.camera.position.clone().sub(this.controls.target);
    this.camTween = { from: this.controls.target.clone(), to, off, t: 0, d: ms / 1000 };
  }

  // ───────── 연출
  wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

  async moveUnit(id, path, speed = 5) {
    const rec = this.units.get(id);
    if (!rec || path.length < 2) return;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i];
      const dir = b.x > a.x ? 1 : b.x < a.x ? 3 : b.z > a.z ? 2 : 0;
      rec.holder.rotation.y = [Math.PI, Math.PI / 2, 0, -Math.PI / 2][dir]; rec.facing = dir;
      const ya = unitY(a.x, a.z), yb = unitY(b.x, b.z);
      const dur = 1 / speed;
      await this.tween(dur, (t) => {
        rec.holder.position.set(lerp(a.x, b.x, t) + 0.5, lerp(ya, yb, t) + Math.sin(t * Math.PI) * 0.04, lerp(a.z, b.z, t) + 0.5);
      });
      rec.vx = b.x; rec.vz = b.z;
    }
  }

  tween(d, fn) {
    return new Promise((res) => { this.fx.push({ t: 0, d, fn, res }); this.dirty = true; });
  }

  worldOf(id) {
    const r = this.units.get(id);
    if (!r) return null;
    return r.holder.position.clone();
  }

  faceRec(id, tx, tz) {
    const rec = this.units.get(id);
    if (!rec) return;
    const dx = tx - rec.vx, dz = tz - rec.vz;
    let dir;
    if (Math.abs(dx) > Math.abs(dz)) dir = dx > 0 ? 1 : 3; else if (dz !== 0) dir = dz > 0 ? 2 : 0; else return;
    rec.holder.rotation.y = [Math.PI, Math.PI / 2, 0, -Math.PI / 2][dir];
    rec.facing = dir;
  }

  async shot(attId, tgtId, hit, opts = {}) {
    const a = this.worldOf(attId), b = this.worldOf(tgtId);
    if (!a || !b) return;
    const ra = this.units.get(attId), rb = this.units.get(tgtId);
    if (ra) this.faceRec(attId, rb.vx, rb.vz);
    if (opts.gun) { this.atGun.lookAt(b.x, this.atGun.position.y, b.z); this.atGun.rotateY(Math.PI); }
    a.y += opts.veh ? 0.55 : 0.42; b.y += 0.35;
    const miss = hit ? new THREE.Vector3() : new THREE.Vector3((Math.random() - 0.5) * 0.9, 0, (Math.random() - 0.5) * 0.9);
    const end = b.clone().add(miss);
    const n = opts.burst || 1;
    for (let k = 0; k < n; k++) {
      this.flash(a, opts.big ? 0.7 : 0.35);
      const g = new THREE.BufferGeometry().setFromPoints([a, end.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.15 * (n > 1), 0, (Math.random() - 0.5) * 0.15 * (n > 1)))]);
      const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: opts.big ? 0xffd27a : 0xffe9a8, transparent: true, opacity: 1 }));
      this.scene.add(line);
      this.tween(0.25, (t) => { line.material.opacity = 1 - t; if (t >= 1) { this.scene.remove(line); g.dispose(); } });
      if (n > 1) await this.wait(70);
    }
    await this.wait(opts.big ? 180 : 110);
    if (hit) { this.puff(end, opts.big ? 0x5a4a3a : 0x8a5a4a, opts.big ? 0.8 : 0.4); if (opts.big) this.shake(0.12); }
    else this.puff(end, 0xb8a888, 0.35);
    await this.wait(160);
  }

  flash(p, size) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.smokeTex, color: 0xffd27a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    sp.position.copy(p); sp.scale.setScalar(size);
    this.scene.add(sp);
    this.tween(0.15, (t) => { sp.material.opacity = 1 - t; if (t >= 1) this.scene.remove(sp); });
  }

  puff(p, color, size) {
    for (let k = 0; k < 5; k++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.smokeTex, color, transparent: true, depthWrite: false, opacity: 0.8 }));
      const off = new THREE.Vector3((Math.random() - 0.5) * size * 0.6, Math.random() * size * 0.3, (Math.random() - 0.5) * size * 0.6);
      sp.position.copy(p).add(off); sp.scale.setScalar(size * 0.5);
      this.scene.add(sp);
      this.tween(0.8 + Math.random() * 0.4, (t) => { sp.scale.setScalar(size * (0.5 + t)); sp.position.y += 0.004; sp.material.opacity = 0.8 * (1 - t); if (t >= 1) this.scene.remove(sp); });
    }
  }

  async explode(x, z, big) {
    const p = new THREE.Vector3(x + 0.5, unitY(x, z) + 0.15, z + 0.5);
    this.flash(p.clone().add(new THREE.Vector3(0, 0.2, 0)), big ? 1.6 : 1.1);
    this.puff(p, 0x4a3f33, big ? 1.4 : 1.0);
    this.shake(big ? 0.18 : 0.1);
  }

  addSmoke(x, z, dark) {
    for (let a = 0; a < 8; a++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.smokeTex, transparent: true, depthWrite: false, opacity: 0.5, color: dark ? 0x55504a : 0xffffff }));
      this.smokes.push({ sp, x, z, y0: heightAt(x, z), ph: a / 8, sp0: 0.25 + hash(a, x) * 0.25, dx: (hash(z, a) - 0.5) * 0.4, wreck: true });
      this.scene.add(sp);
    }
  }

  shake(amt) { this.shakeT = { amt, t: 0 }; }

  floatText(x, z, text, cls = '') {
    const el = document.createElement('div');
    el.className = 'float ' + cls; el.textContent = text;
    document.getElementById('tags').appendChild(el);
    this.floats.push({ el, p: new THREE.Vector3(x + 0.5, unitY(Math.round(x), Math.round(z)) + 0.9, z + 0.5), t: 0 });
  }

  setFog(dense) {
    if (dense) { this.fog.color.set(0xd9dedc); this.fog.near = 13; this.fog.far = 38; this.scene.background.set(0xd3d9da); this.sun.intensity = 1.7; this.hemi.intensity = 1.0; }
    else { this.fog.color.set(0xd2dade); this.fog.near = 20; this.fog.far = 56; this.scene.background.set(0xb9cad6); this.sun.intensity = 2.3; this.hemi.intensity = 0.95; }
    this.dirty = true;
  }

  // ───────── 매 프레임
  frame() {
    const dt = Math.min(0.05, this.clock.getDelta());
    let active = false;
    if (this.camTween) {
      const c = this.camTween; c.t += dt / c.d;
      const t = Math.min(1, c.t), e = t * t * (3 - 2 * t);
      this.controls.target.lerpVectors(c.from, c.to, e);
      this.camera.position.copy(this.controls.target).add(c.off);
      if (t >= 1) this.camTween = null;
      active = true;
    }
    // 시점 범위 제한
    const tg = this.controls.target;
    tg.x = Math.max(-1, Math.min(W + 1, tg.x)); tg.z = Math.max(-1, Math.min(H + 2, tg.z));
    if (this.controls.update()) active = true;
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i]; f.t += dt / f.d;
      const t = Math.min(1, f.t); f.fn(t);
      if (t >= 1) { this.fx.splice(i, 1); f.res && f.res(); }
      active = true;
    }
    if (this.shakeT) {
      const s = this.shakeT; s.t += dt;
      const k = Math.max(0, 1 - s.t / 0.35) * s.amt;
      this.camera.position.x += (Math.random() - 0.5) * k; this.camera.position.y += (Math.random() - 0.5) * k;
      if (s.t > 0.35) this.shakeT = null;
      active = true;
    }
    const now = performance.now() / 1000;
    for (const sm of this.smokes) {
      const u = (now * 0.06 * sm.sp0 + sm.ph) % 1;
      sm.sp.position.set(sm.x + sm.dx * u + u * 0.9, sm.y0 + 0.3 + u * 3.6, sm.z - u * 0.5);
      sm.sp.scale.setScalar(0.4 + u * 1.9);
      sm.sp.material.opacity = Math.sin(u * Math.PI) * 0.5;
    }
    const pulse = 1 + Math.sin(now * 5) * 0.06;
    if (this.objRing) { this.objRing.scale.setScalar(1 + Math.sin(now * 2.2) * 0.05); }
    if (this.flag) { const p = this.flag.geometry.attributes.position; for (let n = 0; n < p.count; n++) { const x = p.getX(n) + 0.17; p.setZ(n, Math.sin(now * 4 + x * 14) * 0.03 * x * 3); } p.needsUpdate = true; }
    this.overlay.children.forEach((o) => { if (o.userData.pulse) o.scale.setScalar(pulse); });
    this.planG.children.forEach((o) => { if (o.userData.pulse) o.scale.setScalar(0.8 * pulse); });
    this.renderer.render(this.scene, this.camera);
    this.placeTags(dt);
    void active;
  }

  placeTags(dt) {
    const w = this.renderer.domElement.clientWidth, h = this.renderer.domElement.clientHeight;
    const v = new THREE.Vector3();
    for (const rec of this.units.values()) {
      if (!rec.holder.visible) continue;
      v.copy(rec.holder.position); v.y += rec.u.kind === 'veh' ? 0.85 : 0.95;
      v.project(this.camera);
      const behind = v.z > 1;
      rec.tag.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -100%)`;
      rec.tag.style.visibility = behind ? 'hidden' : 'visible';
    }
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i]; f.t += dt;
      v.copy(f.p); v.y += f.t * 0.5; v.project(this.camera);
      f.el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -100%)`;
      f.el.style.opacity = String(Math.max(0, 1 - Math.max(0, f.t - 0.9) / 0.6));
      if (f.t > 1.5) { f.el.remove(); this.floats.splice(i, 1); }
    }
  }

  screenOf(x, z) {
    const v = new THREE.Vector3(x + 0.5, unitY(x, z) + 0.5, z + 0.5).project(this.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }
}
