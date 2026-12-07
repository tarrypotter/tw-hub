import asyncio, json, threading, functools, http.server, socketserver, re
from playwright.async_api import async_playwright

ROOT="/workspace/tw-hub"; PORT=8777
class S(socketserver.TCPServer):
    allow_reuse_address = True
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
def serve():
    with S(("127.0.0.1",PORT), functools.partial(Q,directory=ROOT)) as h: h.serve_forever()

async def main():
    threading.Thread(target=serve,daemon=True).start(); await asyncio.sleep(.5)
    out={}
    async with async_playwright() as p:
        b=await p.chromium.launch()
        ctx=await b.new_context(viewport={"width":390,"height":844}, locale="ko-KR", is_mobile=True, has_touch=True, device_scale_factor=2)
        pg=await ctx.new_page(); errs=[]
        pg.on("console", lambda m: errs.append(m.type+": "+m.text[:160]) if m.type=="error" else None)
        pg.on("pageerror", lambda e: errs.append("pageerror: "+str(e)[:200]))
        # 1) catalog offline -> error card, then retry works
        await pg.route("**/catalog.json*", lambda r: r.abort())
        await pg.goto(f"http://127.0.0.1:{PORT}/#/works", wait_until="load")
        await pg.wait_for_timeout(2500)
        if await pg.is_visible("#onboard"): await pg.click("[data-onboard-skip]"); await pg.wait_for_timeout(300)
        out["offline_count"]=await pg.inner_text("#count")
        out["error_card"]=await pg.is_visible("[data-reload='retry']")
        out["error_text"]=(await pg.inner_text("#empty")).split("\n")[:2]
        await pg.screenshot(path=f"{ROOT}/qa/shots/v2/fix2/local_catalog_error.png", full_page=False)
        await pg.unroute("**/catalog.json*")
        await pg.click("[data-reload='retry']")
        await pg.wait_for_timeout(2500)
        out["retry_count"]=await pg.inner_text("#count")
        out["retry_cards"]=await pg.locator(".card").count()
        await pg.screenshot(path=f"{ROOT}/qa/shots/v2/fix2/local_catalog_recovered.png")
        # 2) wasm offline -> list still renders
        pg2=await ctx.new_page(); e2=[]
        pg2.on("pageerror", lambda e: e2.append(str(e)[:200]))
        await pg2.route("**/twhub_engine.wasm*", lambda r: r.abort())
        await pg2.goto(f"http://127.0.0.1:{PORT}/?t=2#/works", wait_until="load")
        await pg2.wait_for_timeout(3500)
        if await pg2.is_visible("#onboard"): await pg2.click("[data-onboard-skip]"); await pg2.wait_for_timeout(300)
        out["nowasm_cards"]=await pg2.locator(".card").count()
        out["nowasm_engine"]=await pg2.inner_text("#engineLine")
        # 3) old shell -> auto reload once
        pg3=await ctx.new_page(); n={"idx":0}
        async def idx(route):
            n["idx"]+=1
            if n["idx"]==1:
                resp=await route.fetch()
                body=await resp.text()
                body=body.replace('content="2026-12-07T13:40Z"','content="2026-12-06T00:00Z"')
                await route.fulfill(status=200, body=body, headers={"content-type":"text/html; charset=utf-8"})
            else:
                await route.continue_()
        await pg3.route(f"http://127.0.0.1:{PORT}/", idx)
        await pg3.goto(f"http://127.0.0.1:{PORT}/#/works", wait_until="load")
        await pg3.wait_for_timeout(4000)
        if await pg3.is_visible("#onboard"): await pg3.click("[data-onboard-skip]"); await pg3.wait_for_timeout(300)
        out["build_idx_requests"]=n["idx"]
        out["build_count"]=await pg3.inner_text("#count")
        out["build_flag"]=await pg3.evaluate("()=>sessionStorage.getItem('twhub.shell-reloaded')")
        out["errors"]=errs[:8]; out["pg2_errors"]=e2[:3]
        print(json.dumps(out,ensure_ascii=False,indent=1))
        await b.close()
asyncio.run(main())
