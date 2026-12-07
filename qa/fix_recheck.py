import asyncio, json
from playwright.async_api import async_playwright
HUB="https://tarrypotter.github.io/tw-hub/"; OUT="/workspace/tw-hub/qa/shots/v2/fix"
IDS=["serviq","orbitone","typearena","room","cafe","sermon","gag"]
async def main():
    out={}
    async with async_playwright() as p:
        b=await p.chromium.launch(); ctx=await b.new_context(viewport={"width":390,"height":844}, locale="ko-KR", is_mobile=True, has_touch=True, device_scale_factor=2)
        pg=await ctx.new_page(); errs=[]
        pg.on("console", lambda m: errs.append(m.text[:160]) if m.type=="error" else None)
        pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
        await pg.goto(HUB, wait_until="load"); await pg.wait_for_timeout(1200)
        if await pg.is_visible("#onboard"): await pg.click("[data-onboard-skip]"); await pg.wait_for_timeout(300)
        for aid in IDS:
          try:
            await pg.goto(HUB+"#/works", wait_until="load"); await pg.wait_for_timeout(700)
            await pg.click(f'.card-open[data-open="{aid}"]'); await pg.wait_for_timeout(400)
            await pg.click(f'[data-launch="{aid}"]'); await pg.wait_for_timeout(5000)
            src=await pg.get_attribute("#vwFrame","src")
            tops=[f for f in pg.frames if f.url and f.url.split('?')[0]==src.split('?')[0]]
            r={"state":await pg.inner_text("#vwState"),"fallback":await pg.is_visible("#vwFallback"),"frame":src}
            if tops:
                f=tops[0]
                try:
                    r["in_app"]=await f.evaluate("()=>{const b=document.querySelector('.twhub-back'); if(!b) return null; const q=b.getBoundingClientRect(); return [b.getAttribute('aria-label'), Math.round(q.width), Math.round(q.height)];}")
                    r["body_len"]=await f.evaluate("()=>document.body.innerText.trim().length")
                except Exception as e: r["ferr"]=str(e)[:80]
            await pg.screenshot(path=f"{OUT}/re_{aid}.png")
            if r.get("in_app"):
                await tops[0].click(".twhub-back"); await pg.wait_for_timeout(800)
                r["closed"]=pg.url.split("#")[-1]
            else:
                await pg.click(".vw-fb-close" if r["fallback"] else ".vw-close"); await pg.wait_for_timeout(700)
                r["closed"]=pg.url.split("#")[-1]
            out[aid]=r
            print(aid, json.dumps(r, ensure_ascii=False), flush=True)
          except Exception as e:
            out[aid]={"error":str(e)[:200]}
            print(aid, "ERR", str(e)[:160], flush=True)
        out["errors"]=errs[:8]
        print("errors", out["errors"])
        await b.close()
asyncio.run(main())
