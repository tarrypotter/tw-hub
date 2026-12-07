import asyncio, json, threading, functools, http.server, socketserver, shutil, os, pathlib
from playwright.async_api import async_playwright
SRC="/workspace/tw-hub"; SITE="/workspace/tmp/site"; PORT=8779
class S(socketserver.TCPServer): allow_reuse_address=True
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
def serve():
    with S(("127.0.0.1",PORT), functools.partial(Q,directory=SITE)) as h: h.serve_forever()
async def main():
    shutil.rmtree(SITE, ignore_errors=True)
    pathlib.Path(SITE).mkdir(parents=True, exist_ok=True)
    shutil.copytree(SRC, f"{SITE}/tw-hub", ignore=shutil.ignore_patterns('.git','qa','tmp'))
    threading.Thread(target=serve,daemon=True).start(); await asyncio.sleep(.6)
    out={}
    async with async_playwright() as p:
        b=await p.chromium.launch()
        ctx=await b.new_context(viewport={"width":390,"height":844}, locale="ko-KR", is_mobile=True, has_touch=True)
        pg=await ctx.new_page(); docs={"n":0}
        pg.on("framenavigated", lambda f: docs.__setitem__("n", docs["n"]+1) if f==pg.main_frame else None)
        await pg.goto(f"http://127.0.0.1:{PORT}/tw-hub/#/works", wait_until="load")
        await pg.wait_for_timeout(3000)
        if await pg.is_visible("#onboard"): await pg.click("[data-onboard-skip]"); await pg.wait_for_timeout(300)
        out["sw1"]=await pg.evaluate("()=>navigator.serviceWorker.getRegistrations().then(rs=>rs.length)")
        out["caches1"]=await pg.evaluate("()=>caches.keys()")
        # fake an older cache remaining from the previous build
        await pg.evaluate("()=>caches.open('twhub-v2.2.3').then(c=>c.put('/tw-hub/index.html', new Response('old')))")
        out["caches_before_update"]=await pg.evaluate("()=>caches.keys()")
        # deploy a new service worker version
        sw=pathlib.Path(f"{SITE}/tw-hub/sw.js"); s=sw.read_text()
        sw.write_text(s.replace("twhub-v2.3.0","twhub-v2.3.1-test"))
        await pg.reload(wait_until="load")
        await pg.wait_for_timeout(7000)
        out["docs"]=docs["n"]
        out["caches_after"]=await pg.evaluate("()=>caches.keys()")
        out["sw_flag"]=await pg.evaluate("()=>sessionStorage.getItem('twhub.sw-reloaded')")
        out["count"]=await pg.inner_text("#count")
        await pg.screenshot(path=f"{SRC}/qa/shots/v2/fix2/local_sw_update.png")
        print(json.dumps(out,ensure_ascii=False,indent=1))
        await b.close()
asyncio.run(main())
