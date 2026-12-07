import asyncio, json
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); out={}
        for app in ["albalog","novel","moneylog","cafe","medical","medical-archive","draftxi"]:
            ctx=await b.new_context(viewport={"width":390,"height":844})
            pg=await ctx.new_page(); errs=[]
            pg.on("pageerror", lambda e: errs.append(str(e)))
            url=f"https://tarrypotter.github.io/tw-hub/{app}/"
            r=await pg.goto(url, wait_until="domcontentloaded")
            await pg.wait_for_timeout(2500)
            try:
                sw=await pg.evaluate("navigator.serviceWorker? navigator.serviceWorker.getRegistrations().then(r=>r.map(x=>x.scope)) : []")
            except Exception as e: sw=str(e)
            out[app]={"status": r.status if r else None, "sw": sw, "errs": errs[:2]}
            await ctx.close()
        print(json.dumps(out,ensure_ascii=False,indent=1)); await b.close()
asyncio.run(main())
