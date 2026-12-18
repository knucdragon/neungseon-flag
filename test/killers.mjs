import * as R from '../src/rules.js';
import { botTurn } from './sim_bot.mjs';
const killers={}, turnDown={}, allyDownBy={};
for(let i=0;i<300;i++){
  const s=R.newGame(1000+i); let g=0;
  while(!s.result&&g++<20){ R.updateSeen(s); botTurn(s,{assault:true,holdGun:true,hanSafe:true}); if(s.result)break;
    const ev=R.endPlayerTurn(s); let last=null;
    for(const e of ev){ if(e.t==='shot'||e.t==='strike') last=e; if(e.t==='down'){ const by=last?(last.t==='strike'?'mortar':R.unitById(s,last.att).key+':'+last.kind):'?'; allyDownBy[by]=(allyDownBy[by]||0)+1; if(e.id==='han'){killers[by]=(killers[by]||0)+1; turnDown[s.turn]=(turnDown[s.turn]||0)+1;} } }
  }
}
console.log('han killed by',killers,'turn',turnDown); console.log('allies down by',allyDownBy);
