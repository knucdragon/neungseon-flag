cd /home/claude/okp
SK='{ const q=window.__dbg; for(let i=0;i<200;i++){ q.skip(); await new Promise(r=>setTimeout(r,150)); if(!q.busy && document.getElementById("dlg").hidden && document.getElementById("sheet").hidden) break; if(!document.getElementById("sheet").hidden) document.querySelector("#sheet [data-close]")?.click(); } }'
timeout 600 python3 test/shot.py f2 \
 'document.getElementById("newgame").click(); await new Promise(r=>setTimeout(r,800)); '"$SK"' await new Promise(r=>setTimeout(r,800)); '"$SK"' const d=window.__dbg; d.select("baek"); await new Promise(r=>setTimeout(r,600)); d.tap(15,4); return !document.getElementById("predict").hidden' \
 'document.querySelector("#predict .go").click(); await new Promise(r=>setTimeout(r,1300)); return window.__dbg.S.units.find(u=>u.id==="r2").hp' \
 'const d=window.__dbg; d.select("jang"); await new Promise(r=>setTimeout(r,400)); document.querySelector("#actions [data-k=ow]").click(); await new Promise(r=>setTimeout(r,300)); return document.getElementById("toast").textContent' \
 'const d=window.__dbg; d.endTurn(true); await new Promise(r=>setTimeout(r,2500)); return 1' \
 'wait:4000' \
 ''"$SK"' await new Promise(r=>setTimeout(r,1000)); '"$SK"' return [window.__dbg.S.turn, window.__dbg.S.phase]'
