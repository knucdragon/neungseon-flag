cd /home/claude/okp
SK='{ const q=window.__dbg; for(let i=0;i<200;i++){ q.skip(); await new Promise(r=>setTimeout(r,120)); if(!q.busy && document.getElementById("dlg").hidden) break; } }'
timeout 600 python3 test/shot.py f3 \
 'document.getElementById("newgame").click(); await new Promise(r=>setTimeout(r,800)); '"$SK"' await new Promise(r=>setTimeout(r,800)); '"$SK"' document.getElementById("cmdbtn").click(); return 1' \
 'document.querySelector("#sheet [data-cmd=arty]").click(); await new Promise(r=>setTimeout(r,600)); return window.__dbg.S.cp' \
 'window.__dbg.tap(10,8); await new Promise(r=>setTimeout(r,600)); return !document.getElementById("predict").hidden' \
 'document.querySelector("#predict .arty-next").click(); await new Promise(r=>setTimeout(r,1200)); return [window.__dbg.S.cp, window.__dbg.S.strikes]' \
 'document.getElementById("undo").click(); await new Promise(r=>setTimeout(r,500)); window.__dbg.select("yoon"); await new Promise(r=>setTimeout(r,500)); return [window.__dbg.S.cp, window.__dbg.S.strikes.length]' \
 'document.getElementById("menu").click(); await new Promise(r=>setTimeout(r,300)); return 1' \
 'document.querySelector("#sheet [data-do=help]").click(); await new Promise(r=>setTimeout(r,300)); return 1'
