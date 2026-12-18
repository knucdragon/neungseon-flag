import sys, json
from playwright.sync_api import sync_playwright
# 사용: python3 test/shot.py 이름 '자바스크립트 단계1' '단계2' ...  (각 단계 뒤 화면 저장)
url = 'file:///home/claude/okp/www/index.html'
name = sys.argv[1]
steps = sys.argv[2:]
W, H = 891, 412
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--allow-file-access-from-files', '--no-sandbox', '--enable-webgl'])
    pg = b.new_page(viewport={'width': W, 'height': H}, device_scale_factor=1.5, has_touch=False)
    logs = []
    pg.on('console', lambda m: logs.append(m.type + ': ' + m.text) if m.type in ('error', 'warning') else None)
    pg.on('pageerror', lambda e: logs.append('ERR ' + str(e)))
    pg.goto(url)
    pg.wait_for_function('window.__ready===true', timeout=90000)
    pg.wait_for_timeout(1200)
    for i, st in enumerate(steps or ['0']):
        if st.startswith('wait:'):
            pg.wait_for_timeout(int(st[5:])); continue
        r = pg.evaluate('async () => { ' + st + ' }')
        if r is not None: print('step', i, json.dumps(r, ensure_ascii=False)[:600])
        pg.wait_for_timeout(900)
        pg.screenshot(path=f'/home/claude/okp/test/{name}-{i}.png')
    print('logs', logs[:12])
    b.close()
