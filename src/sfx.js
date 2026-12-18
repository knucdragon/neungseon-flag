// 효과음 — 파일 없이 WebAudio로 합성
let ctx = null, master = null, noiseBuf = null;
export const sfx = { on: true };

function init() {
  if (ctx) return true;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.55; master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return true;
}
// 첫 터치 때 소리 장치를 깨움 (안드로이드 웹뷰 정책)
export function unlock() { if (init() && ctx.state === 'suspended') ctx.resume(); }

function noise(t, dur, freq, q, vol, type = 'bandpass') {
  const src = ctx.createBufferSource(); src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
}
function tone(t, f0, f1, dur, vol, type = 'sine') {
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
}

export function play(kind) {
  if (!sfx.on || !init() || ctx.state !== 'running') return;
  const t = ctx.currentTime + 0.01;
  switch (kind) {
    case 'rifle': noise(t, 0.16, 1800, 0.8, 0.9); noise(t, 0.3, 300, 0.7, 0.5, 'lowpass'); break;
    case 'mg': for (let i = 0; i < 5; i++) { noise(t + i * 0.075, 0.1, 1600, 0.8, 0.6); noise(t + i * 0.075, 0.18, 280, 0.7, 0.35, 'lowpass'); } break;
    case 'cannon': noise(t, 0.7, 380, 0.6, 1.2, 'lowpass'); tone(t, 140, 38, 0.6, 0.8); break;
    case 'boom': noise(t, 1.2, 240, 0.5, 1.4, 'lowpass'); tone(t, 90, 28, 0.9, 0.9); break;
    case 'click': tone(t, 880, 660, 0.05, 0.12, 'triangle'); break;
    case 'ok': tone(t, 660, 990, 0.09, 0.14, 'triangle'); break;
    case 'bad': tone(t, 300, 180, 0.15, 0.16, 'square'); break;
    case 'step': noise(t, 0.06, 500, 1.2, 0.12); break;
  }
}
export function buzz(ms) { try { if (sfx.on && navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* 진동 없는 기기 */ } }
