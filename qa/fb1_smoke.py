import asyncio, json, threading, functools, http.server, socketserver
from playwright.async_api import async_playwright

ROOT = "/workspace/tw-hub"
PORT = 8791

class S(socketserver.TCPServer):
    allow_reuse_address = True

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

def serve():
    with S(("127.0.0.1", PORT), functools.partial(Q, directory=ROOT)) as h:
        h.serve_forever()

async def main():
    threading.Thread(target=serve, daemon=True).start()
    await asyncio.sleep(.5)
    out = {}
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 390, "height": 844}, locale="ko-KR",
                                  is_mobile=True, has_touch=True, device_scale_factor=2,
                                  service_workers="block")
        pg = await ctx.new_page()
        errs, warns = [], []
        pg.on("console", lambda m: (errs if m.type == "error" else warns).append(m.text[:300]))
        pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)[:300]))
        await pg.goto(f"http://127.0.0.1:{PORT}/#/works", wait_until="load")
        await pg.wait_for_timeout(2500)
        if await pg.is_visible("#onboard"):
            await pg.click("[data-onboard-skip]")
            await pg.wait_for_timeout(300)
        out["count"] = await pg.inner_text("#count")
        out["cards"] = await pg.locator(".card").count()
        out["badge_hidden"] = await pg.is_hidden("#catalogState")
        out["engine"] = await pg.inner_text("#engineLine")
        await pg.evaluate("location.hash='#/quests'")
        await pg.wait_for_timeout(600)
        out["pick_visible"] = await pg.is_visible("text=오늘의 추천 앱")
        out["pick_text"] = (await pg.inner_text("#questBody"))[:400].replace("\n", " | ")
        out["errors"] = errs[:10]
        out["warns"] = warns[:10]
        print(json.dumps(out, ensure_ascii=False, indent=1))
        await b.close()

asyncio.run(main())
