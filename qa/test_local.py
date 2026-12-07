#!/usr/bin/env python3
"""Local QA for TW HUB v2: desktop 1280x800 and mobile 390x844.

Screens, top/bottom menus, wasm search (incl. chosung), console errors,
horizontal overflow, guest quests, ranking guest view, onboarding.
"""
import os
import subprocess
import sys
import time

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8712
BASE = f"http://127.0.0.1:{PORT}/"
OUT = os.path.join(ROOT, "qa", "shots", "v2")
os.makedirs(OUT, exist_ok=True)
fails = []


def check(cond, label, extra=""):
    print(("PASS " if cond else "FAIL ") + label, extra)
    if not cond:
        fails.append(label)


def run():
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1"],
                           cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1.2)
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            for tag, vp in (("desktop", {"width": 1280, "height": 800}), ("mobile", {"width": 390, "height": 844})):
                ctx = browser.new_context(viewport=vp, is_mobile=tag == "mobile", has_touch=tag == "mobile")
                page = ctx.new_page()
                errors = []
                page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
                page.on("pageerror", lambda e: errors.append("pageerror " + str(e)))
                page.goto(BASE, wait_until="domcontentloaded")
                page.wait_for_timeout(2000)
                check(page.is_visible("#onboard"), f"[{tag}] 첫 방문 온보딩")
                if tag == "mobile":
                    page.screenshot(path=os.path.join(OUT, "qa_onboard_mobile.png"))
                page.click("[data-onboard-skip]")
                page.wait_for_timeout(500)
                check(page.evaluate("location.hash") == "", f"[{tag}] 온보딩 스킵 후 홈")
                check(page.evaluate("document.querySelectorAll('#homeShortcuts .short').length") == 4, f"[{tag}] 홈 바로가기 4개")
                check(page.evaluate("document.querySelectorAll('#homeChecklist .check-row').length") == 3, f"[{tag}] 체험 체크리스트 3개")

                for name in ("works", "ranking", "quests", "me", "about", "home"):
                    page.evaluate(f"location.hash='#/{name}'")
                    page.wait_for_timeout(500)
                    on = page.evaluate("document.querySelector('.screen.is-on')?.dataset.screen")
                    check(on == name, f"[{tag}] 화면 {name}", on)
                page.evaluate("location.hash='#/works'")
                page.wait_for_timeout(800)
                check(page.evaluate("document.querySelectorAll('#grid .card').length") == 23, f"[{tag}] 작업 23개")
                check("ms" in (page.text_content("#engineLine") or ""), f"[{tag}] Rust WASM 검색", page.text_content("#engineLine"))
                ids = page.eval_on_selector_all("#grid .card", "e=>e.map(x=>x.dataset.id)")
                check(ids[-3:] == ["room", "cafe", "sermon"], f"[{tag}] 교회 앱 하단 고정", ids[-3:])
                check(not any(x in ids for x in ("shadowduel", "abyssblade", "arcade", "portfolio")), f"[{tag}] 제거 앱 없음")
                page.fill("#q", "ㅇㅂㄹㄱ")
                page.wait_for_timeout(400)
                hits = page.eval_on_selector_all("#grid .card", "e=>e.map(x=>x.dataset.id)")
                check("albalog" in hits, f"[{tag}] 초성 검색", hits[:3])
                page.fill("#q", "")
                page.wait_for_timeout(300)
                page.click('[data-open="albalog"]')
                page.wait_for_timeout(500)
                check(page.is_visible("#drawer") and "알바로그" in (page.text_content("#drawerTitle") or ""), f"[{tag}] 상세 드로어")
                page.keyboard.press("Escape")
                page.wait_for_timeout(400)
                page.evaluate("location.hash='#/quests'")
                page.wait_for_timeout(500)
                check(page.evaluate("document.querySelectorAll('.q').length") == 9, f"[{tag}] 퀘스트 9개")
                page.evaluate("location.hash='#/ranking'")
                page.wait_for_timeout(600)
                check("내 로컬 기록" in (page.text_content("#rankingBody") or ""), f"[{tag}] 게스트 랭킹 카드")
                page.evaluate("location.hash='#/me'")
                page.wait_for_timeout(500)
                check(page.is_visible("[data-google]"), f"[{tag}] 로그인 폼")
                ov = page.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1")
                check(not ov, f"[{tag}] 가로 오버플로 없음")
                check(not errors, f"[{tag}] 콘솔 에러 없음", errors[:3])
                page.screenshot(path=os.path.join(OUT, f"qa_{tag}_me.png"))
                ctx.close()
            browser.close()
    finally:
        srv.terminate()
    print("==== %s ====" % ("ALL PASS" if not fails else "%d FAIL" % len(fails)))
    sys.exit(1 if fails else 0)


run()
