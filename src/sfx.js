// 소리 — 효과음은 WebAudio로 합성, 배경 음악은 직접 작곡해 렌더링한 Opus를 이음매 없이 반복 재생
let ctx = null, master = null, sfxBus = null, musicBus = null, noiseBuf = null;
export const sfx = { on: true, music: true };

function init() {
  if (ctx) return true;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  try { ctx = new AC(); } catch (e) { return false; }
  master = ctx.createGain(); master.gain.value = 1; master.connect(ctx.destination);
  sfxBus = ctx.createGain(); sfxBus.gain.value = 0.55; sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = sfx.music ? 0.5 : 0; musicBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return true;
}
// 첫 터치 때 소리 장치를 깨움 (브라우저·웹뷰 정책)
export function unlock() {
  if (!init()) return;
  if (ctx.state === 'suspended' && !document.hidden) ctx.resume().then(() => { if (wanted && (!cur || cur.name !== wanted)) startMusic(wanted); }).catch(() => {});
  else if (wanted && (!cur || cur.name !== wanted)) startMusic(wanted);
}

function noise(t, dur, freq, q, vol, type = 'bandpass') {
  const src = ctx.createBufferSource(); src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f); f.connect(g); g.connect(sfxBus);
  src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
}
function tone(t, f0, f1, dur, vol, type = 'sine') {
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + dur + 0.05);
}

export function play(kind) {
  if (!sfx.on || !init() || ctx.state !== 'running') return;
  const t = ctx.currentTime + 0.01;
  switch (kind) {
    case 'rifle': noise(t, 0.16, 1800, 0.8, 0.9); noise(t, 0.3, 300, 0.7, 0.5, 'lowpass'); break;
    case 'mg': for (let i = 0; i < 5; i++) { noise(t + i * 0.075, 0.1, 1600, 0.8, 0.6); noise(t + i * 0.075, 0.18, 280, 0.7, 0.35, 'lowpass'); } break;
    case 'cannon': noise(t, 0.7, 380, 0.6, 1.2, 'lowpass'); tone(t, 140, 38, 0.6, 0.8); duck(); break;
    case 'boom': noise(t, 1.2, 240, 0.5, 1.4, 'lowpass'); tone(t, 90, 28, 0.9, 0.9); duck(); break;
    case 'click': tone(t, 880, 660, 0.05, 0.12, 'triangle'); break;
    case 'ok': tone(t, 660, 990, 0.09, 0.14, 'triangle'); break;
    case 'bad': tone(t, 300, 180, 0.15, 0.16, 'square'); break;
    case 'step': noise(t, 0.06, 500, 1.2, 0.12); break;
  }
}
export function buzz(ms) { try { if (sfx.on && navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(ms); } catch (e) { /* 진동 없는 기기 */ } }

// ───────── 배경 음악
// window.__MUSIC = { 이름: base64 }, window.__MUSIC_META = { 이름: { sec, loop } } — 묶을 때 넣음
const bufs = new Map(); // 이름 → AudioBuffer (최근 쓴 순서)
const loading = new Map();
let cur = null, wanted = null;
const BIG = 2; // 긴 곡은 2곡까지만 풀어 둠 (메모리)

function meta(name) { return (window.__MUSIC_META || {})[name]; }

function load(name) {
  if (bufs.has(name)) { const b = bufs.get(name); bufs.delete(name); bufs.set(name, b); return Promise.resolve(b); }
  if (loading.has(name)) return loading.get(name);
  const b64 = (window.__MUSIC || {})[name];
  if (!b64 || !init()) return Promise.resolve(null);
  const p = new Promise((res) => {
    const bin = atob(b64), arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    const done = (buf) => {
      loading.delete(name);
      if (!buf) return res(null);
      bufs.set(name, buf);
      // 긴 곡이 많으면 가장 오래 안 쓴 곡부터 버림 (지금 나오는 곡은 남김)
      const long = [...bufs.keys()].filter((k) => meta(k) && meta(k).loop);
      while (long.length > BIG) { const k = long.shift(); if (cur && cur.name === k) continue; bufs.delete(k); }
      res(buf);
    };
    try {
      const r = ctx.decodeAudioData(arr.buffer, done, () => done(null));
      if (r && r.catch) r.catch(() => done(null));
    } catch (e) { done(null); }
  });
  loading.set(name, p);
  return p;
}

function stopCur(fade = 0.6) {
  if (!cur) return;
  const c = cur; cur = null;
  try {
    c.gain.gain.cancelScheduledValues(ctx.currentTime);
    c.gain.gain.setValueAtTime(c.gain.gain.value, ctx.currentTime);
    c.gain.gain.linearRampToValueAtTime(0, ctx.currentTime + fade);
    c.src.stop(ctx.currentTime + fade + 0.05);
  } catch (e) { /* 이미 멈춤 */ }
}

async function startMusic(name) {
  if (!init() || ctx.state !== 'running') return;
  if (cur && cur.name === name) return;
  const buf = await load(name);
  if (!buf || wanted !== name || (cur && cur.name === name) || ctx.state !== 'running') return;
  stopCur(1.2);
  const m = meta(name) || { loop: true, sec: buf.duration };
  const src = ctx.createBufferSource();
  src.buffer = buf;
  if (m.loop) { src.loop = true; src.loopStart = 0; src.loopEnd = Math.min(m.sec, buf.duration); }
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, ctx.currentTime);
  g.gain.linearRampToValueAtTime(1, ctx.currentTime + 1.2);
  src.connect(g); g.connect(musicBus);
  src.start();
  cur = { name, src, gain: g };
  src.onended = () => {
    if (cur && cur.src === src) {
      cur = null;
      // 한 번만 나오는 곡(승리·패배)이 끝나면 다시 틀지 않음
      if (!m.loop && wanted === name) wanted = null;
    }
  };
}

// 장면마다 부름: 'title' · 'battle' · 'enemy' · 'victory' · 'defeat' · null(끄기)
export function music(name) {
  wanted = name;
  if (!name) { if (ctx) stopCur(1.5); return; }
  if (!init()) return;
  startMusic(name);
}
// 다음 장면 곡을 미리 풀어 둠
export function preload(name) { if (init()) load(name); }

export function setMusicOn(on) {
  sfx.music = on;
  if (!musicBus) return;
  musicBus.gain.cancelScheduledValues(ctx.currentTime);
  musicBus.gain.setTargetAtTime(on ? 0.5 : 0, ctx.currentTime, 0.2);
}

// 큰 폭발 때 음악을 잠깐 낮춤
function duck() {
  if (!musicBus || !sfx.music) return;
  const t = ctx.currentTime;
  musicBus.gain.cancelScheduledValues(t);
  musicBus.gain.setValueAtTime(musicBus.gain.value, t);
  musicBus.gain.linearRampToValueAtTime(0.28, t + 0.05);
  musicBus.gain.linearRampToValueAtTime(0.5, t + 1.2);
}

// 앱이 뒤로 가면 소리 멈춤, 돌아오면 다시
export function pauseAll() { if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {}); }
export function resumeAll() { if (ctx && ctx.state === 'suspended' && !document.hidden) ctx.resume().then(() => { if (wanted && (!cur || cur.name !== wanted)) startMusic(wanted); }).catch(() => {}); }

// 시험용 상태
export function musicState() { return { ctx: ctx ? ctx.state : 'none', cur: cur ? cur.name : null, wanted, bufs: [...bufs.keys()] }; }
