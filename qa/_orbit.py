import json, asyncio
from playwright.async_api import async_playwright
BASE="http://localhost:8899/orbit/"

async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        ctx=await b.new_context(viewport={"width":390,"height":844})
        page=await ctx.new_page()
        errs=[]
        page.on("console", lambda m: errs.append(m.text) if m.type=="error" else None)
        page.on("pageerror", lambda e: errs.append(str(e)))
        await page.goto(BASE, wait_until="networkidle")
        await page.wait_for_timeout(1500)
        out={}
        out["tabs"]=await page.eval_on_selector_all(".otab","els=>els.map(e=>e.textContent.trim())")
        out["frames"]=await page.eval_on_selector_all("iframe","els=>els.length")
        out["on"]=await page.eval_on_selector_all("iframe.on","els=>els.map(e=>e.getAttribute('src'))")
        out["overflow"]=await page.evaluate("document.documentElement.scrollWidth>innerWidth+1")
        for tab,sel in [("pocket","#app"),("budget","body"),("split","body"),("sleep","body")]:
            await page.click(f'.otab[data-tab="{tab}"]')
            await page.wait_for_timeout(900)
            out[tab+"_frame"]=await page.eval_on_selector_all("iframe.on","els=>els.map(e=>e.getAttribute('src'))")
        # inner app smoke: check each iframe body has text
        texts={}
        for f in page.frames:
            if f==page.main_frame: continue
            try: texts[f.url.split('/')[-1]]=(await f.inner_text("body"))[:80].replace("\n"," ")
            except Exception as e: texts[f.url.split('/')[-1]]=str(e)[:60]
        out["frames_text"]=texts
        out["one_key"]=await page.evaluate("!!localStorage.getItem('orbitone.v1')")
        out["data_keys"]=await page.evaluate("Object.keys(JSON.parse(localStorage.getItem('orbitone.v1')||'{}').data||{})")
        print(json.dumps(out,ensure_ascii=False,indent=1)); print("ERRORS",errs)
        await page.screenshot(path="qa/shots/v2/_orbit.png")
        await b.close()
asyncio.run(main())
