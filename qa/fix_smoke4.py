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
        for aid in ["cafe","albalog","note" ]:
            pass
        for aid in ["cafe","albalog","moneylog"]:
            await pg.goto(BASE+"#/works", wait_until="load"); await pg.wait_for_timeout(400)
            await pg.click(f'.card-open[data-open="{aid}"]'); await pg.wait_for_timeout(300)
            await pg.click(f'[data-launch="{aid}"]'); await pg.wait_for_timeout(1200)
            await pg.click(".vw-close"); await pg.wait_for_timeout(500)
        await pg.goto(BASE+"#/quests", wait_until="load"); await pg.wait_for_timeout(800)
        out={}
        out["q_day_progress"]=await pg.evaluate("()=>[...document.querySelectorAll('.qsect')][0].innerText.split('\\n').slice(0,8)")
        btn=pg.locator('[data-claim="day:apps3"]')
        out["btn_text"]=await btn.inner_text()
        await btn.click(); await pg.wait_for_timeout(800)
        out["coins"]=await pg.inner_text("#coinBalance")
        out["toasts"]=await pg.eval_on_selector_all(".toast","e=>e.map(x=>x.innerText)")
        out["errors"]=errs[:6]
        await pg.screenshot(path="qa/shots/v2/fix/smoke_coin_claim.png", full_page=True)
        print(json.dumps(out, ensure_ascii=False, indent=1))
        await b.close()
asyncio.run(main())
