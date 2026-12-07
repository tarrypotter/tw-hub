import asyncio, json
from playwright.async_api import async_playwright
HUB="https://tarrypotter.github.io/tw-hub/"; OUT="/workspace/tw-hub/qa/shots/v2/fix2"
async def main():
    out={}
    async with async_playwright() as p:
        b=await p.chromium.launch()
        ctx=await b.new_context(viewport={"width":390,"height":844}, locale="ko-KR", is_mobile=True, has_touch=True, device_scale_factor=2)
        pg=await ctx.new_page(); errs=[]
        pg.on("console", lambda m: errs.append(m.type+": "+m.text[:200]) if m.type=="error" else None)
        pg.on("pageerror", lambda e: errs.append("pageerror: "+str(e)[:250]))
        await pg.goto(HUB+"#/works", wait_until="load")
        await pg.wait_for_timeout(4000)
        if await pg.is_visible("#onboard"): await pg.click("[data-onboard-skip]"); await pg.wait_for_timeout(300)
        out["count"]=await pg.inner_text("#count"); out["cards"]=await pg.locator(".card").count()
        out["engine"]=await pg.inner_text("#engineLine")
        out["build"]=await pg.evaluate("()=>document.querySelector('meta[name=tw-build]').content")
        out["sw"]=await pg.evaluate("async()=>{const r=await navigator.serviceWorker.getRegistration();return r&&r.active?r.active.scriptURL:null}")
        await pg.screenshot(path=f"{OUT}/live_works_390.png")
        # catalog blocked -> error card -> retry
        await pg.evaluate("()=>caches.keys().then(ks=>Promise.all(ks.map(k=>caches.open(k).then(c=>c.delete('/tw-hub/catalog.json')))))")
        await ctx.set_offline(True)
        await pg.reload(wait_until="load"); await pg.wait_for_timeout(9000)
        if await pg.is_visible("#onboard"): await pg.click("[data-onboard-skip]"); await pg.wait_for_timeout(300)
        out["err_count"]=await pg.inner_text("#count")
        out["err_card"]=await pg.is_visible("[data-reload='retry']")
        await pg.screenshot(path=f"{OUT}/live_catalog_error_390.png")
        await ctx.set_offline(False)
        await pg.click("[data-reload='retry']"); await pg.wait_for_timeout(3000)
        out["retry_count"]=await pg.inner_text("#count"); out["retry_cards"]=await pg.locator(".card").count()
        await pg.screenshot(path=f"{OUT}/live_catalog_recovered_390.png")
        out["errors"]=errs[:10]
        print(json.dumps(out,ensure_ascii=False,indent=1))
        await b.close()
asyncio.run(main())
