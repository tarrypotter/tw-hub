import asyncio, json, threading, functools, http.server, socketserver, os
from playwright.async_api import async_playwright

ROOT = "/workspace/tw-hub"
PORT = 8795
SHOTS = os.path.join(ROOT, "qa", "shots", "fb")
os.makedirs(SHOTS, exist_ok=True)

class S(socketserver.TCPServer):
    allow_reuse_address = True

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

def serve():
    with S(("127.0.0.1", PORT), functools.partial(Q, directory=ROOT)) as h:
        h.serve_forever()

IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"

async def main():
    threading.Thread(target=serve, daemon=True).start()
    await asyncio.sleep(.5)
    out = {}
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 390, "height": 844}, locale="ko-KR",
                                  user_agent=IOS, is_mobile=True, has_touch=True,
                                  device_scale_factor=2, service_workers="block")
        pg = await ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
        pg.on("console", lambda m: errs.append("console:" + m.text[:160]) if m.type == "error" else None)
        await pg.goto(f"http://127.0.0.1:{PORT}/#/home", wait_until="load")
        await pg.wait_for_timeout(2000)
        if await pg.is_visible("#onboard"):
            await pg.click("[data-onboard-skip]"); await pg.wait_for_timeout(300)

        async def close_viewer():
            await pg.click("#viewer [data-viewer-close]")
            await pg.wait_for_timeout(700)

        # 1) 홈 검색 결과 → 뷰어
        await pg.fill("#homeQ", "알바로그")
        await pg.wait_for_timeout(600)
        rows = await pg.locator("#homeResults .p-row").count() if await pg.is_visible("#homeResults") else 0
        out["home_search_rows"] = rows
        if rows:
            await pg.click("#homeResults .p-row")
            await pg.wait_for_timeout(1200)
        out["home_search_open"] = await pg.evaluate("location.hash")
        await pg.screenshot(path=f"{SHOTS}/20_home_search_viewer_390.png")
        await close_viewer()
        out["home_search_after_close"] = await pg.evaluate("location.hash")

        # 2) 최근 연 앱 → 뷰어
        await pg.evaluate("location.hash='#/home'")
        await pg.wait_for_timeout(700)
        recents = await pg.locator(".recent-chip").count()
        out["recent_chips"] = recents
        if recents:
            await pg.click(".recent-chip")
            await pg.wait_for_timeout(1100)
        out["recent_open"] = await pg.evaluate("location.hash")
        await close_viewer()
        out["recent_after_close"] = await pg.evaluate("location.hash")

        # 3) 작업 카드 → 상세 → 열기 → 뷰어 → ✕
        await pg.evaluate("location.hash='#/works'")
        await pg.wait_for_timeout(700)
        await pg.click('[data-open="albalog"]')
        await pg.wait_for_timeout(500)
        out["detail_open"] = await pg.is_visible("#drawer")
        await pg.click('[data-launch="albalog"]')
        await pg.wait_for_timeout(1200)
        out["card_open_hash"] = await pg.evaluate("location.hash")
        await pg.screenshot(path=f"{SHOTS}/21_card_viewer_390.png")
        await close_viewer()
        out["card_after_close"] = await pg.evaluate("location.hash")

        # 4) 퀘스트 추천 앱 열기 → 뷰어 → ✕ (퀘스트로 복귀)
        await pg.evaluate("location.hash='#/quests'")
        await pg.wait_for_timeout(700)
        await pg.click('#questBody [data-open-app]')
        await pg.wait_for_timeout(1200)
        out["quest_open_hash"] = await pg.evaluate("location.hash")
        await close_viewer()
        out["quest_after_close"] = await pg.evaluate("location.hash")

        # 5) 외부 앱(실 예약) — iframe 차단 시 폴백 + 닫기
        await pg.evaluate("location.hash='#/works'")
        await pg.wait_for_timeout(600)
        await pg.click('[data-open="room"]')
        await pg.wait_for_timeout(400)
        await pg.click('[data-launch="room"]')
        await pg.wait_for_timeout(2500)
        out["external_hash"] = await pg.evaluate("location.hash")
        out["external_fallback_visible"] = await pg.is_visible("#vwFallback")
        out["external_fallback_text"] = (await pg.inner_text("#vwFallback")).replace("\n", " ")[:160] if await pg.is_visible("#vwFallback") else ""
        out["external_newtab_href"] = await pg.get_attribute("#vwFbOpen", "href")
        await pg.screenshot(path=f"{SHOTS}/22_external_fallback_390.png")
        if await pg.is_visible("#vwFallback"):
            await pg.click("#vwFallback [data-viewer-close]")
            await pg.wait_for_timeout(600)
        out["external_after_close"] = await pg.evaluate("location.hash")

        # 6) 뷰어 상단 새 탭 링크 (보조) — from 파라미터
        await pg.click('[data-open="albalog"]')
        await pg.wait_for_timeout(300)
        await pg.click('[data-launch="albalog"]')
        await pg.wait_for_timeout(1000)
        out["vw_new_href"] = await pg.get_attribute("#vwNew", "href")
        out["vw_new_target"] = await pg.get_attribute("#vwNew", "target")
        out["vw_close_size"] = await pg.eval_on_selector("#viewer [data-viewer-close]", "e=>{const r=e.getBoundingClientRect();return [Math.round(r.width),Math.round(r.height)]}")
        await close_viewer()

        # 7) 하위 앱 ?from=tw-hub ✕ → 허브 복귀
        await pg.route("https://tarrypotter.github.io/tw-hub/**", lambda r: r.fulfill(status=200, content_type="text/html", body="<title>HUB-STUB</title><h1>hub</h1>"))
        await pg.goto(f"http://127.0.0.1:{PORT}/albalog/?from=tw-hub", wait_until="load")
        await pg.wait_for_timeout(1500)
        out["subapp_back_visible"] = await pg.is_visible(".twhub-back")
        out["subapp_back_size"] = await pg.eval_on_selector(".twhub-back", "e=>{const r=e.getBoundingClientRect();return [Math.round(r.width),Math.round(r.height)]}")
        await pg.screenshot(path=f"{SHOTS}/23_subapp_back_390.png")
        await pg.click(".twhub-back")
        await pg.wait_for_timeout(1500)
        out["subapp_after_back"] = pg.url

        out["errors"] = errs[:8]
        print(json.dumps(out, ensure_ascii=False, indent=1))
        await b.close()

asyncio.run(main())
