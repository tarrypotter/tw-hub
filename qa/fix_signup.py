import asyncio, json, time
from playwright.async_api import async_playwright
HUB="https://tarrypotter.github.io/tw-hub/"; OUT="/workspace/tw-hub/qa/shots/v2/fix"
TS=str(int(time.time())); EMAIL=f"twhub.qa.{TS}@gmail.com"; PW="twhub-qa-1234"; NICK="QA"+TS[-5:]
async def wait_mode(pg, want, secs=40):
    for _ in range(secs):
        try:
            m=await pg.inner_text("#meMode")
        except Exception: m=""
        if m==want: return True
        await pg.wait_for_timeout(1000)
    return False
async def m():
    out={"email":EMAIL}
    async with async_playwright() as p:
        b=await p.chromium.launch(); ctx=await b.new_context(viewport={"width":390,"height":844}, locale="ko-KR", is_mobile=True, has_touch=True, device_scale_factor=2)
        pg=await ctx.new_page(); errs=[]
        pg.on("console", lambda mm: errs.append(mm.text[:180]) if mm.type=="error" else None)
        pg.on("pageerror", lambda e: errs.append(str(e)[:180]))
        await pg.goto(HUB+"#/me", wait_until="load"); await pg.wait_for_timeout(1500)
        if await pg.is_visible("#onboard"): await pg.click("[data-onboard-skip]"); await pg.wait_for_timeout(300)
        await pg.evaluate("()=>{const s=JSON.parse(localStorage.getItem('twhub.v1'))||{};s.coins=140;s.owned=['notes'];localStorage.setItem('twhub.v1',JSON.stringify(s));}")
        await pg.reload(wait_until="load"); await pg.wait_for_timeout(1200)
        out["coins_before"]=await pg.inner_text("#coinBalance")
        await pg.click("[data-auth-mode='signup']"); await pg.wait_for_timeout(400)
        out["banner"]=(await pg.inner_text(".coin-ask")).replace("\n"," | ")
        await pg.fill("#au-nick", NICK); await pg.fill("#au-email", EMAIL); await pg.fill("#au-pw", PW)
        await pg.click("#authForm button[type=submit]")
        out["signup_ok"]=await wait_mode(pg,"계정 기록")
        await pg.wait_for_timeout(1500)
        out["coins_after"]=await pg.inner_text("#coinBalance")
        await pg.screenshot(path=f"{OUT}/coin_signup_done.png", full_page=True)
        # 기록 가져오기 시트가 떠 있으면 '가져오기' 눌러 병합 확인
        if await pg.is_visible("#sheetHost"):
            out["migrate_sheet"]=await pg.inner_text("#sheet h2")
            if await pg.is_visible("[data-sheet-act='migrate-import']"):
                await pg.click("[data-sheet-act='migrate-import']"); await pg.wait_for_timeout(2500)
        out["coins_after_migrate"]=await pg.inner_text("#coinBalance")
        # 로그아웃 후 재로그인
        await pg.goto(HUB+"#/me", wait_until="load"); await pg.wait_for_timeout(800)
        await pg.wait_for_selector("[data-act='logout']", timeout=20000)
        await pg.click("[data-act='logout']"); await pg.wait_for_timeout(400)
        await pg.click("[data-sheet-act='logout-yes']"); await pg.wait_for_timeout(2500)
        out["coins_logged_out"]=await pg.inner_text("#coinBalance")
        await pg.click("[data-auth-mode='login']"); await pg.wait_for_timeout(300)
        await pg.fill("#au-email", EMAIL); await pg.fill("#au-pw", PW)
        await pg.click("#authForm button[type=submit]")
        out["login_ok"]=await wait_mode(pg,"계정 기록")
        out["coins_after_relogin"]=await pg.inner_text("#coinBalance")
        await pg.goto(HUB+"#/works", wait_until="load"); await pg.wait_for_timeout(800)
        await pg.click('.card-open[data-open="notes"]'); await pg.wait_for_timeout(400)
        out["notes_label"]=await pg.inner_text('[data-unlock="notes"]')
        await pg.screenshot(path=f"{OUT}/coin_relogin_state.png")
        out["errors"]=errs[:6]
        print(json.dumps(out, ensure_ascii=False, indent=1))
        await b.close()
asyncio.run(m())
