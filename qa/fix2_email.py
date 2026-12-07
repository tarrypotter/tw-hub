import asyncio, json, time
from playwright.async_api import async_playwright
HUB="https://tarrypotter.github.io/tw-hub/"; OUT="/workspace/tw-hub/qa/shots/v2/fix2"
BACK="/workspace/downloads/qa_google_signup_coins140.json"
TS=str(int(time.time())); EMAIL=f"twhub.qa.{TS}@gmail.com"; PW="twhub-qa-1234"; NICK="QA"+TS[-5:]
async def main():
    out={"email":EMAIL}
    async with async_playwright() as p:
        b=await p.chromium.launch()
        ctx=await b.new_context(viewport={"width":390,"height":844}, locale="ko-KR", is_mobile=True, has_touch=True, device_scale_factor=2)
        pg=await ctx.new_page(); errs=[]
        pg.on("console", lambda m: errs.append(m.type+": "+m.text[:180]) if m.type=="error" else None)
        pg.on("pageerror", lambda e: errs.append("pageerror: "+str(e)[:200]))
        await pg.goto(HUB+"#/me", wait_until="load"); await pg.wait_for_timeout(2500)
        if await pg.is_visible("#onboard"): await pg.click("[data-onboard-skip]"); await pg.wait_for_timeout(300)
        # 0 coin: signup tab shows gate and disabled submit
        await pg.click("[data-auth-mode='signup']"); await pg.wait_for_timeout(400)
        out["banner0"]=(await pg.inner_text(".coin-ask")).replace("\n"," / ")
        out["submit_disabled0"]=await pg.is_disabled("#authForm button[type=submit]")
        # import 140 coins
        await pg.click("[data-act='backup']"); await pg.wait_for_timeout(400)
        await pg.set_input_files("#backupFile", BACK); await pg.wait_for_timeout(800)
        await pg.click("[data-backup-mode='overwrite']"); await pg.wait_for_timeout(800)
        out["coins_before"]=await pg.inner_text("#coinBalance")
        # signup
        await pg.click("[data-auth-mode='signup']"); await pg.wait_for_timeout(300)
        await pg.fill("#au-nick", NICK); await pg.fill("#au-email", EMAIL); await pg.fill("#au-pw", PW)
        await pg.click("#authForm button[type=submit]")
        ok=False
        for _ in range(30):
            await pg.wait_for_timeout(1000)
            try:
                if (await pg.inner_text("#meMode")).strip()=="계정 기록": ok=True; break
            except Exception: pass
        out["signup_ok"]=ok
        await pg.wait_for_timeout(1500)
        out["coins_after"]=await pg.inner_text("#coinBalance")
        if await pg.is_visible("#sheetHost"):
            out["sheet"]=await pg.inner_text("#sheet h2") if await pg.is_visible("#sheet h2") else ""
            if await pg.is_visible("[data-sheet-act='migrate-skip']"):
                await pg.click("[data-sheet-act='migrate-skip']"); await pg.wait_for_timeout(1000)
        out["coins_after_migrate"]=await pg.inner_text("#coinBalance")
        # delete account
        if ok:
            await pg.click("[data-act='delete']"); await pg.wait_for_timeout(500)
            await pg.fill("#del-word","삭제"); await pg.click("#deleteForm button[type=submit]")
            await pg.wait_for_timeout(3000)
            out["after_delete"]=await pg.inner_text("#meMode")
        await pg.screenshot(path=f"{OUT}/email_signup_after.png")
        out["errors"]=errs[:6]
        print(json.dumps(out,ensure_ascii=False,indent=1))
        await b.close()
asyncio.run(main())
