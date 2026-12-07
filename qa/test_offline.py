#!/usr/bin/env python3
"""Service worker: first visit caches the shell, reload with the network cut still works."""
import os, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8715
BASE = f"http://127.0.0.1:{PORT}/"
fails = []

def check(c, label, extra=""):
    print(("PASS " if c else "FAIL ") + label, extra)
    if not c: fails.append(label)

srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1"],
                       cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1.2)
try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={"width": 390, "height": 844})
        pg = ctx.new_page()
        errs = []
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        pg.goto(BASE, wait_until="domcontentloaded")
        pg.wait_for_timeout(1500)
        if pg.is_visible("#onboard"):
            pg.click("[data-onboard-skip]")
            pg.wait_for_timeout(400)
        reg = pg.evaluate("async () => { const r = await navigator.serviceWorker.getRegistration(); return r ? (r.active ? 'active' : r.installing ? 'installing' : 'waiting') : null }")
        check(reg in ("active", "waiting", "installing"), "서비스워커 등록", reg)
        pg.wait_for_timeout(1500)
        reg = pg.evaluate("async () => { const r = await navigator.serviceWorker.getRegistration(); return r && r.active ? 'active' : null }")
        check(reg == "active", "서비스워커 활성", reg)
        # manifest validity
        man = pg.evaluate("async () => { const r = await fetch('manifest.json'); const j = await r.json(); return {name:j.name, icons:j.icons.length, display:j.display, start:j.start_url, scope:j.scope} }")
        check(man["icons"] >= 3 and man["display"] == "standalone" and man["start"] == "./", "manifest 필드", man)
        # offline reload
        ctx.set_offline(True)
        pg.reload(wait_until="domcontentloaded")
        pg.wait_for_timeout(1200)
        tabs = pg.evaluate("() => document.querySelectorAll('.tab').length")
        check(tabs == 5, "오프라인 재방문 렌더", tabs)
        pg.evaluate("location.hash='#/works'")
        pg.wait_for_timeout(1200)
        cards = pg.evaluate("() => document.querySelectorAll('#grid .card').length")
        check(cards == 23, "오프라인 카탈로그", cards)
        engine = pg.evaluate("() => document.getElementById('engineLine').textContent")
        check("ms" in engine, "오프라인 wasm 실행", engine)
        ctx.set_offline(False)
        b.close()
finally:
    srv.terminate()
print("==== %s ====" % ("ALL PASS" if not fails else "%d FAIL" % len(fails)))
sys.exit(1 if fails else 0)
