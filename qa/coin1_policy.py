import asyncio, json, threading, functools, http.server, socketserver, os
from playwright.async_api import async_playwright

ROOT = "/workspace/tw-hub"
PORT = 8801
SHOTS = os.path.join(ROOT, "qa", "shots", "coin")
os.makedirs(SHOTS, exist_ok=True)

class S(socketserver.TCPServer):
    allow_reuse_address = True

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

def serve():
    with S(("127.0.0.1", PORT), functools.partial(Q, directory=ROOT)) as h:
        h.serve_forever()

UAS = {
    "ios_safari": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
    "ios_chrome": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.54 Mobile/15E148 Safari/604.1",
    "android": "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36",
    "desktop": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
}
BASE = f"http://127.0.0.1:{PORT}/"

URL_RE = r"https?://|tarrypotter\.github\.io|web\.app|workers\.dev|joripspace"

async def make(b, ua, coins=0, mobile=True):
    ctx = await b.new_context(viewport={"width": 390, "height": 844}, locale="ko-KR",
                              user_agent=ua, is_mobile=mobile, has_touch=mobile,
                              device_scale_factor=2, service_workers="block")
    if coins:
        await ctx.add_init_script("""() => {
          try {
            const raw = localStorage.getItem('twhub.v1');
            const s = raw ? JSON.parse(raw) : null;
            if (s) { s.coins = %d; localStorage.setItem('twhub.v1', JSON.stringify(s)); }
            else localStorage.setItem('twhub.coins', '%d');
          } catch (e) {}
        }""" % (coins, coins))
    try:
        await ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE.rstrip('/'))
    except Exception:
        pass
    pg = await ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append("pageerror:" + str(e)[:160]))
    pg.on("console", lambda m: errs.append("console:" + m.text[:160]) if m.type == "error" else None)
    await pg.goto(BASE + "#/works", wait_until="load")
    await pg.wait_for_timeout(2200)
    if await pg.is_visible("#onboard"):
        await pg.click("[data-onboard-skip]"); await pg.wait_for_timeout(300)
    return ctx, pg, errs

async def set_coins(pg, n):
    await pg.evaluate("""(n) => {
      const KEY='twhub.v1';
      const s = JSON.parse(localStorage.getItem(KEY));
      s.coins = n;
      localStorage.setItem(KEY, JSON.stringify(s));
    }""", n)
    await pg.reload(wait_until="load")
    await pg.wait_for_timeout(1600)
    if await pg.is_visible("#onboard"):
        await pg.click("[data-onboard-skip]"); await pg.wait_for_timeout(300)

async def main():
    threading.Thread(target=serve, daemon=True).start()
    await asyncio.sleep(.6)
    out = {}
    async with async_playwright() as p:
        b = await p.chromium.launch()

        # ── A. 0코인 게스트
        ctx, pg, errs = await make(b, UAS["ios_safari"], 0)
        await pg.evaluate("location.hash='#/me'")
        await pg.wait_for_timeout(600)
        out["signup"] = {
            "coin_ask_gone": await pg.locator(".coin-ask").count() == 0,
            "submit_disabled": await pg.eval_on_selector("#meBody button[type=submit]", "e=>e.disabled"),
            "note": (await pg.inner_text("#meBody"))[:200].replace("\n", " "),
        }
        await pg.screenshot(path=f"{SHOTS}/20_signup_free_390.png")

        # 앱 상세(잠금)
        await pg.evaluate("location.hash='#/works'")
        await pg.wait_for_timeout(500)
        await pg.click('[data-open="albalog"]')
        await pg.wait_for_timeout(400)
        out["locked_detail"] = {
            "copy": await pg.inner_text('[data-copy="albalog"]'),
            "newtab": await pg.inner_text('[data-locked-open="albalog"]'),
            "install": await pg.inner_text('[data-unlock="albalog"]'),
            "url_in_drawer": await pg.evaluate("(document.querySelector('#drawer')||{}).innerText||''") ,
        }
        out["locked_detail"]["url_leak"] = bool(__import__("re").search(URL_RE, out["locked_detail"]["url_in_drawer"]))
        await pg.screenshot(path=f"{SHOTS}/21_locked_detail_390.png")
        await pg.click('[data-copy="albalog"]')
        await pg.wait_for_timeout(400)
        out["locked_copy_sheet"] = (await pg.inner_text("#sheet"))[:160].replace("\n", " ")
        out["locked_copy_is_buy"] = await pg.is_visible('[data-buy="albalog"]')
        await pg.screenshot(path=f"{SHOTS}/22_locked_buy_390.png")
        await pg.click("[data-sheet-act='sheet-close']")
        await pg.wait_for_timeout(300)

        # 교회 앱(무료) 상세 → 링크·새 탭 열림
        await pg.click('#drawerPanel .d-close')
        await pg.wait_for_timeout(300)
        await pg.click('[data-open="cafe"]')
        await pg.wait_for_timeout(400)
        out["church_detail"] = {
            "copy": await pg.inner_text('[data-copy="cafe"]'),
            "locked_btn": await pg.locator('[data-locked-open="cafe"]').count(),
            "target_btn": await pg.locator('[data-target-open="cafe"]').count(),
            "install": await pg.inner_text('[data-unlock="cafe"]'),
        }
        await pg.screenshot(path=f"{SHOTS}/23_church_free_390.png")
        await pg.click('[data-target-open="cafe"]')
        await pg.wait_for_timeout(500)
        out["chooser_ios_safari"] = {
            "title": (await pg.inner_text("#sheet h2")),
            "rows": await pg.eval_on_selector_all("#sheet .target b", "e=>e.map(x=>x.textContent)"),
            "states": await pg.eval_on_selector_all("#sheet .target small", "e=>e.map(x=>x.textContent)"),
        }
        await pg.screenshot(path=f"{SHOTS}/24_chooser_ios_safari_390.png")
        await pg.click('#sheet [data-target="chrome"]')
        await pg.wait_for_timeout(2100)
        out["chooser_ios_safari"]["chrome_status"] = (await pg.inner_text("#targetStatus")).replace("\n", " ")
        await pg.screenshot(path=f"{SHOTS}/25_chooser_ios_chrome_fail_390.png")
        await pg.click("[data-sheet-act='sheet-close']")
        await pg.click('#drawerPanel .d-close')
        await pg.wait_for_timeout(300)

        # 백업 시트 문구
        await pg.evaluate("location.hash='#/me'")
        await pg.wait_for_timeout(500)
        await pg.evaluate("document.querySelector('[data-act=\"backup\"]')?.click()")
        await pg.wait_for_timeout(500)
        if await pg.is_visible("#sheet"):
            out["backup_sheet"] = (await pg.inner_text("#sheet"))[:260].replace("\n", " ")
            await pg.screenshot(path=f"{SHOTS}/26_backup_sheet_390.png")
            await pg.click("[data-sheet-act='sheet-close']")
        out["errors_a"] = errs[:6]
        await ctx.close()

        # ── B. 코인 40: 구매 → 해금 → 복사/새 탭/설치
        ctx, pg, errs = await make(b, UAS["ios_safari"], 0)
        await set_coins(pg, 40)
        await pg.goto(BASE + "#/works", wait_until="load"); await pg.wait_for_timeout(1200)
        await pg.click('[data-open="albalog"]'); await pg.wait_for_timeout(400)
        await pg.click('[data-unlock="albalog"]'); await pg.wait_for_timeout(400)
        out["buy_sheet"] = (await pg.inner_text("#sheet"))[:140].replace("\n", " ") if await pg.is_visible("#sheet") else ""
        if await pg.is_visible('[data-buy="albalog"]'):
            await pg.click('[data-buy="albalog"]')
            await pg.wait_for_timeout(700)
        out["after_buy_sheet"] = (await pg.inner_text("#sheet h2")) if await pg.is_visible("#sheet") else ""
        await pg.screenshot(path=f"{SHOTS}/27_after_buy_install_390.png")
        # 설치 시트의 결과 문구 버튼(프롬프트 없음)
        if await pg.is_visible('[data-install-fire]'):
            await pg.click('[data-install-fire]'); await pg.wait_for_timeout(500)
            out["install_status"] = (await pg.inner_text("#installStatus")).replace("\n", " ") if await pg.is_visible("#installStatus") else ""
        await pg.click("[data-sheet-act='sheet-close']"); await pg.wait_for_timeout(300)
        await pg.click('#drawerPanel .d-close'); await pg.wait_for_timeout(300)
        await pg.click('[data-open="albalog"]'); await pg.wait_for_timeout(400)
        out["unlocked_detail"] = {
            "copy": await pg.inner_text('[data-copy="albalog"]'),
            "target_btn": await pg.locator('[data-target-open="albalog"]').count(),
            "install": await pg.inner_text('[data-unlock="albalog"]'),
        }
        await pg.click('[data-copy="albalog"]'); await pg.wait_for_timeout(400)
        out["copy_after_unlock"] = (await pg.inner_text("#toastStack")).replace("\n", " ") if await pg.is_visible("#toastStack") else ""
        await pg.click('[data-target-open="albalog"]'); await pg.wait_for_timeout(400)
        out["chooser_after_unlock"] = await pg.eval_on_selector_all("#sheet .target b", "e=>e.map(x=>x.textContent)")
        await pg.screenshot(path=f"{SHOTS}/28_chooser_unlocked_390.png")
        out["errors_b"] = errs[:6]
        await ctx.close()

        # ── C. iOS Chrome / Android / 데스크톱 chooser
        for key in ("ios_chrome", "android", "desktop"):
            ctx, pg, errs = await make(b, UAS[key], 0)
            await pg.goto(BASE + "#/works", wait_until="load"); await pg.wait_for_timeout(1200)
            await pg.click('[data-open="cafe"]'); await pg.wait_for_timeout(400)
            await pg.click('[data-target-open="cafe"]'); await pg.wait_for_timeout(400)
            rows = await pg.eval_on_selector_all("#sheet .target b", "e=>e.map(x=>x.textContent)")
            states = await pg.eval_on_selector_all("#sheet .target small", "e=>e.map(x=>x.textContent)")
            await pg.screenshot(path=f"{SHOTS}/29_chooser_{key}_390.png")
            out[key] = {"rows": rows, "states": states}
            # 두 번째 항목(다른 브라우저) 시도 → 실패 시 복사 안내
            targets = await pg.eval_on_selector_all("#sheet .target", "e=>e.map(x=>x.dataset.target)")
            pick = [t for t in targets if t not in ("copy",)][1] if len([t for t in targets if t != "copy"]) > 1 else "copy"
            await pg.click(f'#sheet [data-target="{pick}"]')
            await pg.wait_for_timeout(2000)
            out[key]["picked"] = pick
            out[key]["status"] = (await pg.inner_text("#targetStatus")).replace("\n", " ") if await pg.is_visible("#targetStatus") else ""
            out[key]["errors"] = errs[:4]
            await ctx.close()
        await b.close()
    print(json.dumps(out, ensure_ascii=False, indent=1))

asyncio.run(main())
