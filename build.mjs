// 묶기: src → www/index.html (스크립트·글꼴을 한 파일에 넣어 오프라인 실행)
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

mkdirSync('www', { recursive: true });
mkdirSync('.cache', { recursive: true });

const res = await build({
  entryPoints: ['src/main.js'], bundle: true, format: 'iife', minify: true, write: false,
  target: ['chrome80'], legalComments: 'none',
});
let js = res.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

// 화면에 쓰는 글자만 남겨 글꼴을 줄임
const chars = new Set();
for (const f of readdirSync('src')) for (const c of readFileSync('src/' + f, 'utf8')) chars.add(c);
for (let c = 32; c < 127; c++) chars.add(String.fromCharCode(c));
'…·→★▼≡×−①②③④⑤'.split('').forEach((c) => chars.add(c));
writeFileSync('.cache/chars.txt', [...chars].join(''));
execFileSync('pyftsubset', [
  'node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2',
  '--text-file=.cache/chars.txt', '--flavor=woff2', '--output-file=.cache/font.woff2', '--layout-features=*',
]);
const font = readFileSync('.cache/font.woff2').toString('base64');

// 배경 음악 (music/out/*.ogg — music/compose.py·render.py로 만듦)
const meta = JSON.parse(readFileSync('music/out/meta.json', 'utf8'));
const mus = {};
for (const k of Object.keys(meta)) mus[k] = readFileSync(`music/out/${k}.ogg`).toString('base64');
const musicJs = `window.__MUSIC=${JSON.stringify(mus)};window.__MUSIC_META=${JSON.stringify(meta)};`;

let html = readFileSync('src/index.html', 'utf8');
html = html.replace('/*FONT*/', () => font).replace('/*MUSIC*/', () => musicJs).replace('/*SCRIPT*/', () => js);
writeFileSync('www/index.html', html);
console.log('www/index.html', (html.length / 1024).toFixed(0) + ' KB', 'font', (font.length / 1024).toFixed(0) + ' KB');
