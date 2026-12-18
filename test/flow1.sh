cd /home/claude/okp
SK='{ const q=window.__dbg; for(let i=0;i<60;i++){ q.skip(); await new Promise(r=>setTimeout(r,100)); if(!q.busy && document.getElementById("dlg").hidden) break;} }'
timeout 400 python3 test/shot.py f1 \
 'document.getElementById("newgame").click(); await new Promise(r=>setTimeout(r,800)); '"$SK"' await new Promise(r=>setTimeout(r,800)); '"$SK"' return 1' \
 'const d=window.__dbg; d.select("han"); await new Promise(r=>setTimeout(r,500)); d.tap(9,10); return d.S.units.find(u=>u.id==="han")' \
 'const d=window.__dbg; d.tap(9,10); await new Promise(r=>setTimeout(r,1500)); return [d.S.units.find(u=>u.id==="han").x, d.S.units.find(u=>u.id==="han").z]' \
 'const d=window.__dbg; d.select("baek"); await new Promise(r=>setTimeout(r,600)); d.tap(14,4); return document.getElementById("predict").hidden' 
