import asyncio, json, threading, functools, http.server, socketserver
from playwright.async_api import async_playwright
ROOT="/workspace/tw-hub"; PORT=8778
class S(socketserver.TCPServer): allow_reuse_address=True
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
def serve():
    with S(("127.0.0.1",PORT), functools.partial(Q,directory=ROOT)) as h: h.serve_forever()
async def main():
    threading.Thread(target=serve,daemon=True).start(); await asyncio.sleep(.5)
    out={}
    async with async_playwright() as p:
        b=await p.chromium.launch()
        # separate context: no service worker from other tests
        ctx=await b.new_context(viewport={"width":390,"height":844}, locale="ko-KR", is_mobile=True, has_touch=True)
        pg=await ctx.new_page(); n={"doc":0}
        async def doc(route):
            req=route.request
            if req.resource_type=="document":
                n["doc"]+=1
                resp=await route.fetch(); body=await resp.text()
                body=body.replace('content="2026-12-07T13:40Z"','content="2026-12-06T00:00Z"')
                await route.fulfill(status=200, body=body, headers={"content-type":"text/html; charset=utf-8"})
            else:
                await route.continue_()
        await pg.route("**/*", doc)
        await pg.goto(f"http://127.0.0.1:{PORT}/#/works", wait_until="load")
        await pg.wait_for_timeout(5000)
        out["document_requests"]=n["doc"]
        out["count"]=await pg.inner_text("#count")
        out["flag"]=await pg.evaluate("()=>sessionStorage.getItem('twhub.shell-reloaded')")
        print(json.dumps(out,ensure_ascii=False,indent=1))
        await b.close()
asyncio.run(main())
