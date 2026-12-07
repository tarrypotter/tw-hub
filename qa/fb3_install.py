import asyncio, json, threading, functools, http.server, socketserver, os
from playwright.async_api import async_playwright

ROOT = "/workspace/tw-hub"
PORT = 8794
SHOTS = os.path.join(ROOT, "qa", "shots", "fb")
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
    "ios_kakao": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.4.3",
    "android_chrome": "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36",
    "desktop_chrome": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
}

async def open_sheet(pg):
    await pg.evaluate("location.hash='#/works'")
    await pg.wait_for_timeout(500)
    await pg.click('[data-open="room"]')
    await pg.wait_for_timeout(400)
    await pg.click('[data-unlock="room"]')
    await pg.wait_for_timeout(500)

async def main():
    threading.Thread(target=serve, daemon=True).start()
    await asyncio.sleep(.5)
    out = {}
    async with async_playwright() as p:
        b = await p.chromium.launch()

        async def make(ua, standalone=False, mobile=True):
            ctx = await b.new_context(viewport={"width": 390, "height": 844}, locale="ko-KR",
                                      user_agent=ua, is_mobile=mobile, has_touch=mobile,
                                      device_scale_factor=2, service_workers="block")
            if standalone:
                await ctx.add_init_script("Object.defineProperty(navigator,'standalone',{get:()=>true});")
            pg = await ctx.new_page()
            errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
            await pg.goto(f"http://127.0.0.1:{PORT}/#/works", wait_until="load")
            await pg.wait_for_timeout(1800)
            if await pg.is_visible("#onboard"):
                await pg.click("[data-onboard-skip]"); await pg.wait_for_timeout(300)
            return ctx, pg, errs

        # 1) iOS Safari
        ctx, pg, e1 = await make(UAS["ios_safari"])
        await open_sheet(pg)
        out["ios_safari"] = {
            "sub": (await pg.inner_text("#sheet .sh-sub")).replace("\n", " "),
            "steps": await pg.eval_on_selector_all("#sheet .install-steps li", "e=>e.map(x=>x.textContent)"),
            "buttons": await pg.eval_on_selector_all("#sheet .inst-actions > *", "e=>e.map(x=>x.tagName+':'+x.textContent.trim())"),
            "newtab_target": await pg.get_attribute("#sheet .inst-newtab", "data-target-open"),
            "has_safari_btn": await pg.is_visible('[data-external="safari"]'),
        }
        await pg.screenshot(path=f"{SHOTS}/10_install_ios_safari_390.png")
        # 이 탭에서 열기 → 뷰어 → ✕ 복귀
        await pg.click('[data-install-open="room"]')
        await pg.wait_for_timeout(1200)
        out["ios_safari"]["open_hash"] = await pg.evaluate("location.hash")
        out["ios_safari"]["viewer_visible"] = await pg.is_visible("#viewer")
        await pg.screenshot(path=f"{SHOTS}/11_viewer_open_390.png")
        await pg.click("#viewer [data-viewer-close]")
        await pg.wait_for_timeout(600)
        out["ios_safari"]["after_close"] = await pg.evaluate("location.hash")
        out["ios_safari"]["screen_works"] = await pg.is_visible("#screen-works")
        out["ios_safari"]["errors"] = e1[:3]
        await ctx.close()

        # 2) iOS 카카오톡 인앱
        ctx, pg, e2 = await make(UAS["ios_kakao"])
        await open_sheet(pg)
        out["ios_kakao"] = {
            "sub": (await pg.inner_text("#sheet .sh-sub")).replace("\n", " "),
            "steps": await pg.eval_on_selector_all("#sheet .install-steps li", "e=>e.map(x=>x.textContent)"),
            "buttons": await pg.eval_on_selector_all("#sheet .inst-actions > *", "e=>e.map(x=>x.tagName+':'+x.textContent.trim())"),
            "data_url": await pg.get_attribute('[data-external="safari"]', "data-url"),
        }
        await pg.screenshot(path=f"{SHOTS}/12_install_ios_kakao_390.png")
        await pg.click('[data-external="safari"]')
        await pg.wait_for_timeout(2200)
        out["ios_kakao"]["status_after_safari"] = (await pg.inner_text("#installStatus")).replace("\n", " ")
        await pg.screenshot(path=f"{SHOTS}/13_install_ios_kakao_status_390.png")
        out["ios_kakao"]["errors"] = e2[:3]
        await ctx.close()

        # 3) Android Chrome — intent
        ctx, pg, e3 = await make(UAS["android_chrome"])
        await open_sheet(pg)
        navs = []
        pg.on("request", lambda r: navs.append(r.url) if not r.url.startswith("http") else None)
        out["android"] = {
            "sub": (await pg.inner_text("#sheet .sh-sub")).replace("\n", " "),
            "buttons": await pg.eval_on_selector_all("#sheet .inst-actions > *", "e=>e.map(x=>x.tagName+':'+x.textContent.trim())"),
            "data_url": await pg.get_attribute('[data-external="chrome"]', "data-url"),
            "newtab_target": await pg.get_attribute("#sheet .inst-newtab", "data-target-open"),
        }
        await pg.screenshot(path=f"{SHOTS}/14_install_android_390.png")
        await pg.click('[data-external="chrome"]')
        await pg.wait_for_timeout(2000)
        out["android"]["non_http_requests"] = navs[:3]
        out["android"]["status"] = (await pg.inner_text("#installStatus")).replace("\n", " ")
        out["android"]["errors"] = e3[:3]
        await ctx.close()

        # 4) 데스크톱
        ctx, pg, e4 = await make(UAS["desktop_chrome"], mobile=False)
        await open_sheet(pg)
        out["desktop"] = {
            "sub": (await pg.inner_text("#sheet .sh-sub")).replace("\n", " "),
            "steps": await pg.eval_on_selector_all("#sheet .install-steps li", "e=>e.map(x=>x.textContent)"),
            "buttons": await pg.eval_on_selector_all("#sheet .inst-actions > *", "e=>e.map(x=>x.tagName+':'+x.textContent.trim())"),
        }
        await pg.screenshot(path=f"{SHOTS}/15_install_desktop_390.png")
        out["desktop"]["errors"] = e4[:3]
        await ctx.close()

        # 5) standalone (이미 설치됨)
        ctx, pg, e5 = await make(UAS["ios_safari"], standalone=True)
        await open_sheet(pg)
        out["standalone"] = {
            "sub": (await pg.inner_text("#sheet .sh-sub")).replace("\n", " "),
            "done": await pg.is_visible(".inst-done"),
            "done_text": (await pg.inner_text(".inst-done")).replace("\n", " ") if await pg.is_visible(".inst-done") else "",
            "buttons": await pg.eval_on_selector_all("#sheet .inst-actions > *", "e=>e.map(x=>x.tagName+':'+x.textContent.trim())"),
        }
        await pg.screenshot(path=f"{SHOTS}/16_install_standalone_390.png")
        out["standalone"]["errors"] = e5[:3]
        await ctx.close()
        await b.close()
    print(json.dumps(out, ensure_ascii=False, indent=1))

asyncio.run(main())
