cd /home/claude/okp
timeout 300 python3 test/shot.py mu \
 'return window.__dbg.musicState()' \
 'document.getElementById("newgame").click(); await new Promise(r=>setTimeout(r,2500)); return window.__dbg.musicState()' \
 '{ const q=window.__dbg; for(let i=0;i<80;i++){ q.skip(); await new Promise(r=>setTimeout(r,120)); if(!q.busy && document.getElementById("dlg").hidden) break; } } await new Promise(r=>setTimeout(r,3000)); return window.__dbg.musicState()' \
 'const d=window.__dbg; d.settings.fast=true; const p=d.endTurn(true); await new Promise(r=>setTimeout(r,2500)); return d.musicState()' \
 '{ const q=window.__dbg; for(let i=0;i<80;i++){ q.skip(); await new Promise(r=>setTimeout(r,120)); if(!q.busy && document.getElementById("dlg").hidden) break; } } await new Promise(r=>setTimeout(r,2500)); return window.__dbg.musicState()'
