import asyncio, json
from playwright.async_api import async_playwright
BASE="http://127.0.0.1:8899/"
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        ctx=await b.new_context(viewport={"width":390,"height":844}, locale="ko-KR", is_mobile=True, has_touch=True, device_scale_factor=2)
        pg=await ctx.new_page(); errs=[]
        pg.on("console", lambda m: errs.append(m.text[:200]) if m.type=="error" else None)
        pg.on("pageerror", lambda e: errs.append("pageerror: "+str(e)[:200]))
        await pg.goto(BASE+"#/works", wait_until="load"); await pg.wait_for_timeout(1200)
        if await pg.is_visible("#onboard"): await pg.click("[data-onboard-skip]"); await pg.wait_for_timeout(300)
        out={}
        await pg.click('.card-open[data-open="cafe"]'); await pg.wait_for_timeout(400)
        await pg.click('[data-launch="cafe"]'); await pg.wait_for_timeout(2000)
        fr=[f for f in pg.frames if f!=pg.main_frame][-1]
        out["frame_url"]=fr.url
        out["in_frame_back"]=await fr.evaluate("()=>{const b=document.querySelector('.twhub-back'); if(!b) return null; const r=b.getBoundingClientRect(); return {label:b.getAttribute('aria-label'), text:b.textContent, w:Math.round(r.width), h:Math.round(r.height), top:Math.round(r.top), left:Math.round(r.left)};}")
        await pg.screenshot(path="qa/shots/v2/fix/smoke_viewer_church.png")
        if out["in_frame_back"]:
            await fr.click(".twhub-back"); await pg.wait_for_timeout(900)
            out["after_inframe_close"]=pg.url.split('/')[-1]
            out["viewer_hidden"]=not await pg.is_visible("#viewer")
        # quest claim that is not attendance: find a claim button with data-claim
        await pg.goto(BASE+"#/quests", wait_until="load"); await pg.wait_for_timeout(800)
        out["coins0"]=await pg.inner_text("#coinBalance")
        btns=pg.locator("[data-claim]:not(.done)")
        n=await btns.count(); out["claimable"]=n
        for i in range(n):
            t=await btns.nth(i).inner_text()
            if "XP" in t:
                out["claim_btn_text"]=t; await btns.nth(i).click(); break
        await pg.wait_for_timeout(700)
        out["coins1"]=await pg.inner_text("#coinBalance")
        out["toasts"]=await pg.eval_on_selector_all(".toast","e=>e.map(x=>x.innerText)")
        out["errors"]=errs[:6]
        print(json.dumps(out, ensure_ascii=False, indent=1))
        await b.close()
asyncio.run(main())
