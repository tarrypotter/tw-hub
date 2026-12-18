import os, functools, http.server, socketserver, threading, pathlib, json
os.environ.setdefault('LD_LIBRARY_PATH','/workspace/sysroot/usr/lib/x86_64-linux-gnu:/workspace/sysroot/lib/x86_64-linux-gnu')
os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH','/workspace/.pw')
from playwright.sync_api import sync_playwright
from PIL import Image

ROOT = pathlib.Path('/workspace/work/tw-hub/sejong')
TMP = ROOT / '_design' / 'render'
TMP.mkdir(parents=True, exist_ok=True)
CREAM = '#F5F0E2'

def defs(radius):
    return f'''<defs>
  <linearGradient id="bg" x1="0.12" y1="0" x2="0.55" y2="1">
    <stop offset="0" stop-color="#2A6449"/>
    <stop offset="0.46" stop-color="#194733"/>
    <stop offset="1" stop-color="#0A1F17"/>
  </linearGradient>
  <radialGradient id="glow" cx="0.3" cy="0.1" r="0.95">
    <stop offset="0" stop-color="#5FA37C" stop-opacity="0.42"/>
    <stop offset="0.55" stop-color="#2A6A4C" stop-opacity="0.10"/>
    <stop offset="1" stop-color="#000000" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="vign" cx="0.5" cy="0.55" r="0.72">
    <stop offset="0.55" stop-color="#000000" stop-opacity="0"/>
    <stop offset="1" stop-color="#000000" stop-opacity="0.28"/>
  </radialGradient>
  <linearGradient id="ink" gradientUnits="userSpaceOnUse" x1="240" y1="120" x2="700" y2="900">
    <stop offset="0" stop-color="#FFFCF2"/>
    <stop offset="1" stop-color="#EBE4D2"/>
  </linearGradient>
</defs>
<rect width="1024" height="1024" rx="{radius}" fill="url(#bg)"/>
<rect width="1024" height="1024" rx="{radius}" fill="url(#glow)"/>
<rect width="1024" height="1024" rx="{radius}" fill="url(#vign)"/>'''

def emblem(cx=512, cy=512, k=1.0, sw=62):
    """portal + cross, scaled about the centre"""
    half = 150 * k
    bottom = cy + 338 * k          # arch foot line
    top_stroke = bottom - 3*half - sw*k/2
    s = f'<g stroke="url(#ink)" fill="none" stroke-linecap="round" stroke-linejoin="round">'
    s += f'<path d="M{cx-half:.1f} {bottom:.1f} V{bottom-2*half:.1f} a{half:.1f} {half:.1f} 0 0 1 {2*half:.1f} 0 V{bottom:.1f}" stroke-width="{sw*k:.1f}"/>'
    ct = cy - 362 * k             # cross top
    ch = 200 * k                  # cross vertical length
    cw = 60 * k                   # cross thickness
    bar = 140 * k                 # cross arm width
    bar_y = ct + 82 * k
    s += f'<path d="M{cx} {ct:.1f} V{ct+ch:.1f}" stroke-width="{cw:.1f}"/>'
    s += f'<path d="M{cx-bar/2:.1f} {bar_y:.1f} H{cx+bar/2:.1f}" stroke-width="{cw:.1f}"/>'
    s += '</g>'
    return s

def icon_svg(size, kind='any'):
    if kind == 'maskable':
        radius = 0
        body = defs(radius) + emblem(k=0.88)
    elif kind == 'apple':
        radius = 0
        body = defs(radius) + emblem(k=1.0)
    elif kind == 'favicon':
        radius = 176
        body = defs(radius) + emblem(k=1.06, sw=78)
    else:
        radius = 232
        body = defs(radius) + emblem(k=1.0)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="{size}" height="{size}">{body}</svg>'

JOBS = [
    ('icon-512.png', 512, 'any', True),
    ('icon-192.png', 192, 'any', True),
    ('icon-maskable-512.png', 512, 'maskable', False),
    ('apple-touch-icon.png', 180, 'apple', False),
    ('favicon-32.png', 32, 'favicon', True),
]

# write source svgs (for reference) and a render page
for name, size, kind, alpha in JOBS:
    (TMP / (name + '.svg')).write_text(icon_svg(size, kind), encoding='utf-8')

html = ['<html><head><style>html,body{margin:0;background:transparent}img{display:block}</style></head><body>']
for name, size, kind, alpha in JOBS:
    html.append(f'<img id="ic{len(html)}" src="{name}.svg" width="{size}" height="{size}">')
html.append('</body></html>')
(TMP / 'render.html').write_text('\n'.join(html), encoding='utf-8')

socketserver.TCPServer.allow_reuse_address = True
PORT = 9990
srv = socketserver.TCPServer(('127.0.0.1', PORT), functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(TMP)))
threading.Thread(target=srv.serve_forever, daemon=True).start()

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 1200, 'height': 1400}, device_scale_factor=1)
    pg.goto(f'http://127.0.0.1:{PORT}/render.html', wait_until='load')
    pg.wait_for_timeout(500)
    for i, (name, size, kind, alpha) in enumerate(JOBS):
        el = pg.query_selector(f'#ic{i+1}')
        out = ROOT / name
        el.screenshot(path=str(out), omit_background=alpha)
        im = Image.open(out)
        print(name, im.size, im.mode, out.stat().st_size)
    b.close()
