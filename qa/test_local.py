#!/usr/bin/env python3
"""Local QA for TW HUB: desktop 1280x800 and mobile 390x844."""
import json
import os
import subprocess
import sys
import time

import urllib.request

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8712
BASE = f"http://127.0.0.1:{PORT}/"
OUT = os.path.join(ROOT, "qa", "shots")
os.makedirs(OUT, exist_ok=True)

fails = []
notes = []


def check(cond, label, extra=""):
    (notes if cond else fails).append(("PASS " if cond else "FAIL ") + label + ((" — " + str(extra)) if extra else ""))
    print(("PASS " if cond else "FAIL ") + label, extra)


def run():
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1"],
                           cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1.2)
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            for tag, vp in (("desktop", {"width": 1280, "height": 800}), ("mobile", {"width": 390, "height": 844})):
                ctx = browser.new_context(viewport=vp, device_scale_factor=2 if tag == "mobile" else 1,
                                          is_mobile=tag == "mobile", has_touch=tag == "mobile")
                page = ctx.new_page()
                errors = []
                page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
                page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
                page.goto(BASE, wait_until="networkidle")
                page.wait_for_timeout(900)

                check(not errors, f"[{tag}] 콘솔 에러 없음", errors[:3])
                overflow = page.evaluate("() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth})")
                check(overflow["sw"] <= overflow["iw"] + 1, f"[{tag}] 가로 스크롤 없음", overflow)

                engine = page.evaluate("() => document.getElementById('liveMs').textContent")
                check("ms" in engine, f"[{tag}] wasm 엔진 로드", engine)

                cards = page.evaluate("() => document.querySelectorAll('#grid .card').length")
                check(cards == 38, f"[{tag}] 카드 38개 렌더", cards)

                # chosung search
                page.fill("#q", "ㅇㅂㄹㄱ")
                page.wait_for_timeout(320)
                first = page.evaluate("() => { const c=document.querySelector('#grid .card .card-title'); return c ? c.textContent : null }")
                cnt = page.evaluate("() => document.querySelectorAll('#grid .card').length")
                check(first == "알바로그" and cnt <= 4, f"[{tag}] 초성 ㅇㅂㄹㄱ → 알바로그", (first, cnt))
                ms = page.evaluate("() => document.getElementById('engineLine').textContent")
                check("ms" in ms, f"[{tag}] 엔진 시간 표시", ms)

                page.fill("#q", "ㅂㄱㅈ")
                page.wait_for_timeout(300)
                first = page.evaluate("() => { const c=document.querySelector('#grid .card .card-title'); return c ? c.textContent : null }")
                check(first == "오늘도 버거집", f"[{tag}] 초성 ㅂㄱㅈ → 오늘도 버거집", first)

                page.fill("#q", "ㅁㅇㄴㅌ")
                page.wait_for_timeout(300)
                first = page.evaluate("() => { const c=document.querySelector('#grid .card .card-title'); return c ? c.textContent : null }")
                check(first == "모아노트", f"[{tag}] 초성 ㅁㅇㄴㅌ → 모아노트", first)

                page.fill("#q", "")
                page.wait_for_timeout(300)

                # category pill
                page.click("[data-cat='game']")
                page.wait_for_timeout(350)
                n = page.evaluate("() => document.querySelectorAll('#grid .card').length")
                check(n == 10, f"[{tag}] 게임 탭 10개", n)
                ind = page.evaluate("() => { const i=document.getElementById('pillInd'); return i.style.transform }")
                check("translateX" in ind, f"[{tag}] 알약 인디케이터 이동", ind)
                page.click("[data-cat='all']")
                page.wait_for_timeout(300)

                # view toggle
                page.click("[data-view='list']")
                page.wait_for_timeout(250)
                is_list = page.evaluate("() => document.getElementById('grid').classList.contains('is-list')")
                check(is_list, f"[{tag}] 목록 보기 전환")
                if tag == "desktop":
                    page.screenshot(path=os.path.join(OUT, "desktop-list.png"), full_page=False)
                page.click("[data-view='grid']")
                page.wait_for_timeout(250)

                # card detail
                page.click("#grid .card")
                page.wait_for_timeout(500)
                title = page.evaluate("() => { const t=document.querySelector('#drawerTitle'); return t ? t.textContent : null }")
                check(bool(title), f"[{tag}] 상세 열림", title)
                check(page.evaluate("() => document.getElementById('drawer').classList.contains('is-open')"), f"[{tag}] 상세 애니메이션")
                page.screenshot(path=os.path.join(OUT, f"{tag}-detail.png"))
                page.click(".d-close")
                page.wait_for_timeout(450)

                # command palette
                page.keyboard.press("Control+k")
                page.wait_for_timeout(400)
                check(page.evaluate("() => !document.getElementById('palette').hidden"), f"[{tag}] ⌘K 팔레트 열림")
                page.fill("#paletteQ", "버거")
                page.wait_for_timeout(320)
                row = page.evaluate("() => { const b=document.querySelector('#paletteList .p-row b'); return b?b.textContent:null }")
                check(row == "오늘도 버거집", f"[{tag}] 팔레트 검색", row)
                page.screenshot(path=os.path.join(OUT, f"{tag}-palette.png"))
                page.keyboard.press("Enter")
                page.wait_for_timeout(500)
                dtitle = page.evaluate("() => { const t=document.querySelector('#drawerTitle'); return t?t.textContent:null }")
                check(dtitle == "오늘도 버거집", f"[{tag}] 팔레트 → 상세", dtitle)
                page.keyboard.press("Escape")
                page.wait_for_timeout(450)

                # theme ripple
                before = page.evaluate("() => document.documentElement.dataset.theme")
                page.click("#themeBtn")
                page.wait_for_timeout(500)
                after = page.evaluate("() => document.documentElement.dataset.theme")
                check(before != after, f"[{tag}] 테마 전환", (before, after))
                page.screenshot(path=os.path.join(OUT, f"{tag}-light.png"))
                page.click("#themeBtn")
                page.wait_for_timeout(600)

                # lab
                page.evaluate("() => document.getElementById('lab').scrollIntoView()")
                page.wait_for_timeout(500)
                cho = page.evaluate("() => document.getElementById('choOut').textContent")
                check(cho == "ㅇㅂㄹㄱ", f"[{tag}] 초성 변환기", cho)
                page.click("#benchBtn")
                page.wait_for_timeout(1200)
                bms = page.evaluate("() => document.getElementById('benchMs').textContent")
                check(bms not in ("—", ""), f"[{tag}] 벤치마크 실행", bms)
                lrows = page.evaluate("() => document.querySelectorAll('#labRows .crow').length")
                check(lrows >= 1, f"[{tag}] 검색 콘솔 결과", lrows)
                page.screenshot(path=os.path.join(OUT, f"{tag}-lab.png"))

                # pwa endpoints
                for path in ("manifest.json", "sw.js", "wasm/twhub_engine.wasm", "catalog.json"):
                    r = urllib.request.urlopen(BASE + path)
                    check(r.status == 200, f"[{tag}] {path} 200")

                # full page hero screenshot
                page.evaluate("() => window.scrollTo(0,0)")
                page.wait_for_timeout(400)
                page.screenshot(path=os.path.join(OUT, f"{tag}-hero.png"))

                check(not errors, f"[{tag}] 최종 콘솔 에러 없음", errors[:3])
                ctx.close()
            browser.close()
    finally:
        srv.terminate()

    print("\n".join(notes[-3:]))
    print("\n==== %d pass / %d fail ====" % (len(notes), len(fails)))
    for f in fails:
        print(f)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(run())
