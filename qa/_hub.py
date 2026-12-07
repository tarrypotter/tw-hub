import json, asyncio, sys
from playwright.async_api import async_playwright
BASE="http://localhost:8899/"

async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        errs=[]
        ctx=await b.new_context(viewport={"width":1280,"height":800})
        page=await ctx.new_page()
        page.on("console", lambda m: errs.append(("console",m.text)) if m.type=="error" else None)
        page.on("pageerror", lambda e: errs.append(("pageerror",str(e))))
        await page.goto(BASE, wait_until="networkidle")
        await page.wait_for_timeout(1500)
        out={}
        out["home"]=await page.evaluate("document.querySelector('.screen.is-on')?.dataset.screen")
        out["shortcuts"]=await page.eval_on_selector_all("#homeShortcuts .short","e=>e.length")
        out["meCard"]= (await page.inner_text("#homeMe"))[:40]
        await page.evaluate("location.hash='#/works'"); await page.wait_for_timeout(700)
        out["count"]=await page.text_content("#count")
        out["ids"]=await page.eval_on_selector_all("#grid .card","e=>e.map(x=>x.dataset.id)")
        out["engine"]=await page.text_content("#engineLine")
        out["overflow_works"]=await page.evaluate("document.documentElement.scrollWidth>innerWidth+1")
        # detail sheet
        await page.click("#grid .card")
        await page.wait_for_timeout(700)
        out["drawer"]=await page.is_visible("#drawer")
        out["drawerTitle"]=await page.text_content("#drawerTitle")
        await page.click("[data-close-drawer]"); await page.wait_for_timeout(400)
        # quests
        await page.evaluate("location.hash='#/quests'"); await page.wait_for_timeout(600)
        out["questAll"]=await page.text_content("[data-claim-all]")
        out["quests"]=await page.eval_on_selector_all(".q","e=>e.length")
        # ranking guest
        await page.evaluate("location.hash='#/ranking'"); await page.wait_for_timeout(600)
        out["rankGuest"]=(await page.inner_text("#rankingBody"))[:80].replace("\n"," ")
        # me
        await page.evaluate("location.hash='#/me'"); await page.wait_for_timeout(600)
        out["me"]=(await page.inner_text("#meBody"))[:60].replace("\n"," ")
        await page.screenshot(path="qa/shots/v2/_guest_me.png")
        print(json.dumps(out,ensure_ascii=False,indent=1))
        print("ERRORS",errs)
        await ctx.close(); await b.close()
asyncio.run(main())
