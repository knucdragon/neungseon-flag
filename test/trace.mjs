import * as R from '../src/rules.js';
const seed=+(process.argv[2]||1001);
// reuse bot by dynamic import hack: copy minimal
const mod = await import('./sim_bot.mjs');
const s=R.newGame(seed);
let g=0;
while(!s.result && g++<20){
  R.updateSeen(s);
  const before=JSON.stringify(s.units.map(u=>[u.id,u.x,u.z,u.hp,u.supp,u.status]));
  const evs1 = mod.botTurn(s,{assault:true,holdGun:true}) || [];
  console.log(`== T${s.turn} 아군 행동 후: cp${s.cp} gun${s.gunAmmo} gr${s.grenades}`);
  for(const u of s.units) if(u.status!=='reserve') console.log('  ',u.id,u.side,`(${u.x},${u.z})`,'hp',u.hp,'supp',u.supp,u.status,u.immobile?'IMMOB':'', u.ow?'OW':'');
  if(s.result) break;
  const ev=R.endPlayerTurn(s);
  for(const e of ev){ if(e.t==='shot'||e.t==='supp'||e.t==='strike'||e.t==='down'||e.t==='mark'||e.t==='spawn'||e.t==='wreck'||e.t==='immob'||e.t==='surrender'||e.t==='fled'||e.t==='rout') console.log('   ev',JSON.stringify(e)); }
}
console.log(s.result, R.score(s).total);
