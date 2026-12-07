import asyncio, json
from playwright.async_api import async_playwright
BASE="http://127.0.0.1:8899/"
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        ctx=await b.new_context(viewport={"width":390,"height":844}, locale="ko-KR", is_mobile=True, has_touch=True, device_scale_factor=2)
        pg=await ctx.new_page()
        errs=[]
        pg.on("console", lambda m: errs.append(m.text[:200]) if m.type=="error" else None)
        pg.on("pageerror", lambda e: errs.append("pageerror: "+str(e)[:200]))
        await pg.goto(BASE, wait_until="load"); await pg.wait_for_timeout(1500)
        out={}
        out["onboard_visible"]=await pg.is_visible("#onboard")
        if out["onboard_visible"]:
            await pg.click("[data-onboard-skip]"); await pg.wait_for_timeout(400)
        # home order
        out["home_order"]=await pg.evaluate("()=>[...document.querySelectorAll('#screen-home > *')].map(e=>e.id||e.className).slice(0,10)")
        out["home_has_me"]=await pg.evaluate("()=>!!document.querySelector('#screen-home #homeMe, #screen-home #homeMeBlock')")
        out["home_scroll_h"]=await pg.evaluate("()=>document.querySelector('#screen-home').scrollHeight")
        out["hero_top"]=await pg.evaluate("()=>{const e=document.querySelector('.home-hi');const r=e.getBoundingClientRect();return [Math.round(r.top), Math.round(document.querySelector('.home-search').getBoundingClientRect().top)]}")
        out["coin_chip"]=await pg.inner_text("#coinChip")
        await pg.screenshot(path="qa/shots/v2/fix/smoke_home_first.png", full_page=True)
        # me screen records
        await pg.click("a.tab[data-tab='me']"); await pg.wait_for_timeout(500)
        out["me_has_records"]=await pg.evaluate("()=>!!document.querySelector('#meBody .me-rec .lvl-card')")
        out["me_price_rows"]=await pg.evaluate("()=>[...document.querySelectorAll('#meBody .price-row')].map(e=>e.innerText.replace(/\\n/g,' | '))")
        await pg.screenshot(path="qa/shots/v2/fix/smoke_me.png", full_page=True)
        # works: church app free vs paid
        await pg.goto(BASE+"#/works", wait_until="load"); await pg.wait_for_timeout(800)
        await pg.click('.card-open[data-open="cafe"]'); await pg.wait_for_timeout(500)
        out["cafe_unlock_btn"]=await pg.inner_text("[data-unlock]")
        await pg.click("[data-unlock]"); await pg.wait_for_timeout(600)
        out["cafe_sheet_title"]=await pg.inner_text("#sheet h2")
        await pg.click("[data-sheet-act='sheet-close']"); await pg.wait_for_timeout(300)
        await pg.click(".d-close"); await pg.wait_for_timeout(500)
        await pg.click('.card-open[data-open="burger"]'); await pg.wait_for_timeout(500)
        out["burger_unlock_btn"]=await pg.inner_text("[data-unlock]")
        await pg.click("[data-unlock]"); await pg.wait_for_timeout(600)
        out["burger_sheet_title"]=await pg.inner_text("#sheet h2")
        await pg.screenshot(path="qa/shots/v2/fix/smoke_need_coins.png")
        await pg.click("[data-sheet-act='sheet-close']"); await pg.wait_for_timeout(300)
        out["errors"]=errs[:8]
        print(json.dumps(out, ensure_ascii=False, indent=1))
        await b.close()
asyncio.run(main())
