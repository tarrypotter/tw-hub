#!/usr/bin/env python3
"""Final production screenshots for the handoff report."""
import os
from playwright.sync_api import sync_playwright

BASE = "https://tarrypotter.github.io/tw-hub/"
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "qa", "shots")
os.makedirs(OUT, exist_ok=True)

with sync_playwright() as p:
    b = p.chromium.launch()

    def shot(pg, name):
        pg.screenshot(path=os.path.join(OUT, name + ".png"))
        print("saved", name)

    # desktop, dark
    ctx = b.new_context(viewport={"width": 1280, "height": 800}, color_scheme="dark")
    pg = ctx.new_page()
    pg.goto(BASE, wait_until="networkidle")
    pg.wait_for_timeout(1200)
    shot(pg, "final-desktop-top")
    pg.evaluate("() => document.getElementById('featured').scrollIntoView()")
    pg.wait_for_timeout(500)
    shot(pg, "final-desktop-bento")
    pg.click("#grid .card")
    pg.wait_for_timeout(700)
    shot(pg, "final-desktop-detail")
    pg.keyboard.press("Escape")
    pg.wait_for_timeout(500)
    pg.keyboard.press("Control+k")
    pg.wait_for_timeout(600)
    shot(pg, "final-desktop-palette")
    pg.keyboard.press("Escape")
    pg.evaluate("() => document.getElementById('lab').scrollIntoView()")
    pg.wait_for_timeout(600)
    pg.click("#benchBtn")
    pg.wait_for_timeout(1500)
    shot(pg, "final-desktop-lab")
    ctx.close()

    # desktop, light (top of page)
    ctx = b.new_context(viewport={"width": 1280, "height": 800}, color_scheme="light")
    pg = ctx.new_page()
    pg.goto(BASE, wait_until="networkidle")
    pg.wait_for_timeout(1000)
    pg.screenshot(path=os.path.join(OUT, "final-desktop-light.png"))
    print("saved final-desktop-light")
    ctx.close()

    # mobile
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                        is_mobile=True, has_touch=True, color_scheme="dark")
    pg = ctx.new_page()
    pg.goto(BASE, wait_until="networkidle")
    pg.wait_for_timeout(1200)
    shot(pg, "final-mobile-top")
    pg.evaluate("() => document.getElementById('browse').scrollIntoView()")
    pg.wait_for_timeout(500)
    shot(pg, "final-mobile-grid")
    pg.click("#grid .card")
    pg.wait_for_timeout(800)
    shot(pg, "final-mobile-sheet")
    pg.keyboard.press("Escape")
    pg.wait_for_timeout(400)
    ctx.close()

    # light mobile top
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                        is_mobile=True, has_touch=True, color_scheme="light")
    pg = ctx.new_page()
    pg.goto(BASE, wait_until="networkidle")
    pg.wait_for_timeout(1000)
    pg.screenshot(path=os.path.join(OUT, "final-mobile-light.png"))
    print("saved final-mobile-light")
    ctx.close()
    b.close()
