import asyncio, json
from playwright.async_api import async_playwright
BASE="http://127.0.0.1:8899/"
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        ctx=await b.new_context(viewport={"width":390,"height":844}, locale="ko-KR", is_mobile=True, has_touch=True, device_scale_factor=2, accept_downloads=True)
        pg=await ctx.new_page()
        errs=[]
        pg.on("console", lambda m: errs.append(m.text[:200]) if m.type=="error" else None)
        pg.on("pageerror", lambda e: errs.append("pageerror: "+str(e)[:200]))
        await pg.goto(BASE, wait_until="load"); await pg.wait_for_timeout(1200)
        if await pg.is_visible("#onboard"): await pg.click("[data-onboard-skip]"); await pg.wait_for_timeout(300)
        out={}
        # viewer: open 3 apps through drawer
        for aid in ["albalog","moneylog","novel"]:
            await pg.goto(BASE+"#/works", wait_until="load"); await pg.wait_for_timeout(500)
            await pg.click(f'.card-open[data-open="{aid}"]'); await pg.wait_for_timeout(400)
            await pg.click(f'[data-launch="{aid}"]'); await pg.wait_for_timeout(1800)
            out[aid+"_hash"]=pg.url.split('/')[-1]
            out[aid+"_viewer"]=await pg.is_visible("#viewer")
            out[aid+"_state"]=await pg.inner_text("#vwState")
            out[aid+"_frame_src"]=await pg.get_attribute("#vwFrame","src")
            if aid=="albalog":
                await pg.screenshot(path="qa/shots/v2/fix/smoke_viewer_albalog.png")
                out["back_btn"]=await pg.get_attribute("[data-viewer-close]","aria-label")
                out["back_btn_box"]=await pg.evaluate("()=>{const r=document.querySelector('.vw-close').getBoundingClientRect();return [Math.round(r.width),Math.round(r.height)]}")
                out["safe_overflow"]=await pg.evaluate("()=>document.documentElement.scrollWidth-window.innerWidth")
            await pg.click(".vw-close"); await pg.wait_for_timeout(700)
            out[aid+"_after_close"]=pg.url.split('/')[-1]
            out[aid+"_works_visible"]=await pg.is_visible("#screen-works")
        # coins: quests claim flow
        await pg.goto(BASE+"#/quests", wait_until="load"); await pg.wait_for_timeout(800)
        out["coins_before"]=await pg.inner_text("#coinBalance")
        # backup with 0 coins -> insufficient
        await pg.goto(BASE+"#/me", wait_until="load"); await pg.wait_for_timeout(500)
        await pg.click('[data-act="backup"]'); await pg.wait_for_timeout(400)
        out["backup_sheet_price"]=await pg.inner_text(".price-inline")
        await pg.click('[data-sheet-act="backup-ask"]'); await pg.wait_for_timeout(400)
        out["backup_zero_title"]=await pg.inner_text("#sheet h2")
        await pg.screenshot(path="qa/shots/v2/fix/smoke_backup_short.png")
        await pg.click("[data-sheet-act='sheet-close']"); await pg.wait_for_timeout(300)
        # claim quests (apps3 done by opening 3 apps)
        await pg.goto(BASE+"#/quests", wait_until="load"); await pg.wait_for_timeout(700)
        claims=await pg.eval_on_selector_all(".q-claim:not(.done):not([disabled])","els=>els.length")
        out["claim_buttons"]=claims
        if claims:
            await pg.click(".q-claim:not(.done):not([disabled])"); await pg.wait_for_timeout(700)
        out["coins_after_claim"]=await pg.inner_text("#coinBalance")
        toast=await pg.eval_on_selector_all(".toast","e=>e.map(x=>x.innerText)")
        out["toast"]=toast[-2:]
        await pg.screenshot(path="qa/shots/v2/fix/smoke_quest_coin.png")
        # export with coins >= 10 (grant to reach threshold if needed)
        await pg.evaluate("()=>{const s=JSON.parse(localStorage.getItem('twhub.v1')); s.coins=25; localStorage.setItem('twhub.v1', JSON.stringify(s));}")
        await pg.reload(wait_until="load"); await pg.wait_for_timeout(800)
        out["coins_seeded"]=await pg.inner_text("#coinBalance")
        await pg.goto(BASE+"#/me", wait_until="load"); await pg.wait_for_timeout(500)
        await pg.click('[data-act="backup"]'); await pg.wait_for_timeout(400)
        await pg.click('[data-sheet-act="backup-ask"]'); await pg.wait_for_timeout(400)
        out["export_ask"]=await pg.inner_text("#sheet")
        async with pg.expect_download() as dl:
            await pg.click('[data-sheet-act="backup-charge"]')
        d=await dl.value
        out["download_name"]=d.suggested_filename
        await pg.wait_for_timeout(500)
        out["coins_after_export"]=await pg.inner_text("#coinBalance")
        await pg.screenshot(path="qa/shots/v2/fix/smoke_export_done.png")
        # signup gate at 15 coins
        await pg.goto(BASE+"#/me", wait_until="load"); await pg.wait_for_timeout(500)
        await pg.click("[data-auth-mode='signup']"); await pg.wait_for_timeout(400)
        out["signup_banner"]=await pg.inner_text(".coin-ask")
        out["signup_disabled"]=await pg.get_attribute("#authForm button[type=submit]","disabled")
        await pg.screenshot(path="qa/shots/v2/fix/smoke_signup_short.png")
        out["errors"]=errs[:8]
        print(json.dumps(out, ensure_ascii=False, indent=1))
        await b.close()
asyncio.run(main())
