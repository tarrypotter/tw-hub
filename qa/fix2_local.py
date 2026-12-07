import asyncio, json, threading, functools, http.server, socketserver, os
from playwright.async_api import async_playwright

ROOT = "/workspace/tw-hub"
PORT = 8765

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

def serve():
    h = functools.partial(Q, directory=ROOT)
    with socketserver.TCPServer(("127.0.0.1", PORT), h) as httpd:
        httpd.serve_forever()

async def main():
    threading.Thread(target=serve, daemon=True).start()
    await asyncio.sleep(0.6)
    out = {}
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width":390,"height":844}, locale="ko-KR", is_mobile=True, has_touch=True, device_scale_factor=2)
        pg = await ctx.new_page()
        errs=[]
        pg.on("console", lambda m: errs.append(m.type+": "+m.text[:200]) if m.type=="error" else None)
        pg.on("pageerror", lambda e: errs.append("pageerror: "+str(e)[:300]))
        await pg.goto(f"http://127.0.0.1:{PORT}/#/works", wait_until="load")
        await pg.wait_for_timeout(4000)
        out["count"] = await pg.inner_text("#count")
        out["cards"] = await pg.locator(".card").count()
        out["engine"] = await pg.inner_text("#engineLine")
        await pg.screenshot(path="/workspace/tw-hub/qa/shots/v2/fix2/local_works.png")
        out["errors"] = errs[:10]
        print(json.dumps(out, ensure_ascii=False, indent=1))
        await b.close()

asyncio.run(main())
