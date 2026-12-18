import sys
from playwright.sync_api import sync_playwright
# 화면을 통해 봇이 끝까지 한 판 둠 — 오류 수집, 턴마다 화면 저장
N = int(sys.argv[1]) if len(sys.argv) > 1 else 1
SHOTS = len(sys.argv) > 2
url = 'file:///home/claude/okp/www/index.html'
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--allow-file-access-from-files', '--no-sandbox', '--enable-webgl'])
    for g in range(N):
        pg = b.new_page(viewport={'width': 891, 'height': 412}, device_scale_factor=1 if not SHOTS else 1.5)
        errs = []
        pg.on('pageerror', lambda e: errs.append('ERR ' + str(e)))
        pg.on('console', lambda m: errs.append('console ' + m.text) if m.type == 'error' else None)
        pg.goto(url)
        pg.wait_for_function('window.__ready===true', timeout=90000)
        pg.add_script_tag(path='/home/claude/okp/test/bot.js')
        pg.evaluate('''() => {
          window.__dbg.settings.fast = true;
          setInterval(() => {
            if (!document.getElementById('dlg').hidden) document.getElementById('dlg').click();
            const c = document.querySelector('#sheet:not([hidden]) [data-close]'); if (c) c.click();
          }, 40);
          document.getElementById('newgame').click();
        }''')
        pg.wait_for_function('window.__dbg.screen==="game" && document.getElementById("dlg").hidden && !window.__dbg.busy', timeout=60000)
        pg.wait_for_timeout(500)
        for t in range(8):
            r = pg.evaluate('''async () => {
              const d = window.__dbg, B = window.__bot;
              if (d.S.result) return 'done';
              const before = d.R.clone(d.S);
              B.LOG.length = 0;
              B.botTurn(d.S, { hanSafe: true, assault: true });
              await d.play(before, B.LOG.slice());
              if (d.S.result) return 'done-mid';
              await d.endTurn(true);
              return d.S.result ? 'done' : 'turn ' + d.S.turn;
            }''')
            if SHOTS:
                pg.wait_for_timeout(600)
                pg.screenshot(path=f'/home/claude/okp/test/ub{g}-{t}.png')
            if r.startswith('done'):
                break
        pg.wait_for_timeout(800)
        res = pg.evaluate('() => [window.__dbg.screen, JSON.stringify(window.__dbg.S.result), document.querySelector("#result .rhead")?.textContent, document.querySelector("#result .grade")?.textContent]')
        if SHOTS: pg.screenshot(path=f'/home/claude/okp/test/ub{g}-end.png')
        print('game', g, res, 'errors:', errs[:6])
        pg.close()
    b.close()
