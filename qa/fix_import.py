import asyncio, json, os
from playwright.async_api import async_playwright
BASE="http://127.0.0.1:8899/"
async def main():
    out={}
    async with async_playwright() as p:
        b=await p.chromium.launch(); ctx=await b.new_context(viewport={"width":390,"height":844}, is_mobile=True, has_touch=True, accept_downloads=True)
        pg=await ctx.new_page(); errs=[]
        pg.on("console", lambda m: errs.append(m.text[:160]) if m.type=="error" else None)
        await pg.goto(BASE+"#/me", wait_until="load"); await pg.wait_for_timeout(1200)
        if await pg.is_visible("#onboard"): await pg.click("[data-onboard-skip]"); await pg.wait_for_timeout(300)
        await pg.evaluate("()=>{const s=JSON.parse(localStorage.getItem('twhub.v1'));s.coins=30;s.owned=['notes'];s.xp=123;localStorage.setItem('twhub.v1',JSON.stringify(s));}")
        await pg.reload(wait_until="load"); await pg.wait_for_timeout(800)
        await pg.click('[data-act="backup"]'); await pg.wait_for_timeout(300)
        await pg.click('[data-sheet-act="backup-ask"]'); await pg.wait_for_timeout(400)
        async with pg.expect_download() as dl:
            await pg.click('[data-sheet-act="backup-charge"]')
        d=await dl.value; path=await d.path()
        out["backup"]=d.suggested_filename
        out["coins_after_export"]=await pg.inner_text("#coinBalance")
        # 새 상태에서 불러오기 (무료)
        await pg.evaluate("()=>{const s=JSON.parse(localStorage.getItem('twhub.v1'));s.coins=0;s.owned=[];s.xp=0;localStorage.setItem('twhub.v1',JSON.stringify(s));}")
        await pg.reload(wait_until="load"); await pg.wait_for_timeout(800)
        out["before_import"]={"coins":await pg.inner_text("#coinBalance"),"xp":await pg.evaluate("()=>JSON.parse(localStorage.getItem('twhub.v1')).xp")}
        await pg.goto(BASE+"#/me", wait_until="load"); await pg.wait_for_timeout(600)
        await pg.click('[data-act="backup"]'); await pg.wait_for_timeout(300)
        await pg.set_input_files("#backupFile", path)
        await pg.wait_for_timeout(1500)
        out["sheet_after_import"]=(await pg.inner_text("#sheet")).replace("\n"," | ")[:160] if await pg.is_visible("#sheetHost") else ""
        if await pg.is_visible("[data-backup-mode='merge']"):
            await pg.click("[data-backup-mode='merge']"); await pg.wait_for_timeout(1200)
        out["after_import"]={"coins":await pg.inner_text("#coinBalance"),"local":await pg.evaluate("()=>{const s=JSON.parse(localStorage.getItem('twhub.v1'));return {xp:s.xp,coins:s.coins,owned:s.owned}}")}
        out["errors"]=errs[:5]
        print(json.dumps(out, ensure_ascii=False, indent=1))
        await b.close()
asyncio.run(main())
