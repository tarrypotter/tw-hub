#!/usr/bin/env python3
"""Live check on the deployed GitHub Pages URL."""
import os
import sys

from playwright.sync_api import sync_playwright

BASE = "https://tarrypotter.github.io/tw-hub/"
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "qa", "shots")
os.makedirs(OUT, exist_ok=True)
fails = []


def check(c, label, extra=""):
    print(("PASS " if c else "FAIL ") + label, extra)
    if not c:
        fails.append(label)


with sync_playwright() as p:
    b = p.chromium.launch()
    for tag, vp, mobile in (("live-desktop", {"width": 1280, "height": 800}, False),
                            ("live-mobile", {"width": 390, "height": 844}, True)):
        ctx = b.new_context(viewport=vp, is_mobile=mobile, has_touch=mobile, color_scheme="dark" if mobile else "light",
                            device_scale_factor=2 if mobile else 1)
        pg = ctx.new_page()
        errs = []
        pg.on("console", lambda m: errs.append(m.text[:160]) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errs.append("pageerror " + str(e)[:160]))
        pg.goto(BASE, wait_until="domcontentloaded", timeout=60000)
        pg.wait_for_timeout(2500)
        if pg.is_visible("#onboard"):
            pg.click("[data-onboard-skip]")
            pg.wait_for_timeout(400)

        check(not errs, f"[{tag}] 콘솔 에러 없음", errs[:3])
        ov = pg.evaluate("() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth})")
        check(ov["sw"] <= ov["iw"] + 1, f"[{tag}] 가로 오버플로 없음", ov)
        pg.evaluate("location.hash='#/works'")
        pg.wait_for_timeout(900)
        eng = pg.evaluate("() => document.getElementById('engineLine').textContent")
        check("ms" in eng, f"[{tag}] wasm 엔진", eng)
        n = pg.evaluate("() => document.querySelectorAll('#grid .card').length")
        check(n == 23, f"[{tag}] 카드 23", n)

        pg.fill("#q", "ㅇㅂㄹㄱ")
        pg.wait_for_timeout(400)
        first = pg.evaluate("() => { const c=document.querySelector('#grid .card-title'); return c?c.textContent:null }")
        check(first == "알바로그", f"[{tag}] 초성 검색", first)
        pg.fill("#q", "")
        pg.wait_for_timeout(300)

        pg.screenshot(path=os.path.join(OUT, f"{tag}-hero.png"))

        # open the flagship and check its launch target
        pg.click('[data-open="albalog"]')
        pg.wait_for_timeout(700)
        href = pg.evaluate("() => { const a=document.querySelector('.d-actions a'); return a?a.getAttribute('href'):null }")
        check(bool(href and href.endswith("albalog/")), f"[{tag}] 상세 열기 링크", href)
        pg.screenshot(path=os.path.join(OUT, f"{tag}-detail.png"))
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(400)

        # a sub app served from the same origin
        pg.goto(BASE + "albalog/", wait_until="domcontentloaded", timeout=45000)
        pg.wait_for_timeout(1200)
        check("알바로그" in pg.title(), f"[{tag}] albalog 하위 앱", pg.title())
        pg.goto("https://tarrypotter.github.io/orbit/", wait_until="domcontentloaded", timeout=45000)
        pg.wait_for_timeout(1500)
        check("ORBIT ONE" in pg.title(), f"[{tag}] ORBIT ONE 배포", pg.title())
        pg.goto("https://tarrypotter.github.io/type-arena/", wait_until="domcontentloaded", timeout=45000)
        pg.wait_for_timeout(1500)
        check("TYPE ARENA" in pg.title(), f"[{tag}] TYPE ARENA 배포", pg.title())
        pg.goto("https://tarrypotter.github.io/Gag-Hub/", wait_until="domcontentloaded", timeout=45000)
        pg.wait_for_timeout(1500)
        check("킹받는" in pg.title(), f"[{tag}] Gag-Hub 배포", pg.title())
        ctx.close()

    # every local app path answers 200
    ctx = b.new_context()
    pg = ctx.new_page()
    pg.goto(BASE, wait_until="domcontentloaded")
    urls = pg.evaluate("async () => { const r = await fetch('catalog.json'); const j = await r.json(); return j.items.map(i => i.url) }")
    for u in urls:
        if u.startswith("./") and not u.startswith("./lab/#") and not u.startswith("./#"):
            resp = pg.request.get(BASE + u[2:])
            check(resp.status == 200, "live path " + u, resp.status)
    ctx.close()
    b.close()

print("==== %s ====" % ("ALL PASS" if not fails else "%d FAIL" % len(fails)))
sys.exit(1 if fails else 0)
