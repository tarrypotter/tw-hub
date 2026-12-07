import asyncio, json
from playwright.async_api import async_playwright
HUB="https://tarrypotter.github.io/tw-hub/"; OUT="/workspace/tw-hub/qa/shots/v2/fix"
async def main():
    out={}
    async with async_playwright() as p:
        b=await p.chromium.launch(); ctx=await b.new_context(viewport={"width":390,"height":844}, locale="ko-KR", is_mobile=True, has_touch=True, device_scale_factor=2)
        pg=await ctx.new_page(); errs=[]
        pg.on("console", lambda m: errs.append(m.text[:180]) if m.type=="error" else None)
        pg.on("pageerror", lambda e: errs.append(str(e)[:180]))
        await pg.goto(HUB, wait_until="load"); await pg.wait_for_timeout(1400)
        if await pg.is_visible("#onboard"): await pg.click("[data-onboard-skip]"); await pg.wait_for_timeout(300)
        out["coins"]=await pg.inner_text("#coinBalance")
        # 교회 앱 3종: 0코인에서 무료 설치 안내
        for aid in ["cafe","room","sermon"]:
            await pg.goto(HUB+"#/works", wait_until="load"); await pg.wait_for_timeout(600)
            await pg.click(f'.card-open[data-open="{aid}"]'); await pg.wait_for_timeout(400)
            label=await pg.inner_text(f'[data-unlock="{aid}"]')
            await pg.click(f'[data-unlock="{aid}"]'); await pg.wait_for_timeout(700)
            title=await pg.inner_text("#sheet h2")
            body=(await pg.inner_text("#sheet")).replace("\n"," | ")[:160]
            out[aid]={"label":label,"sheet":title,"no_purchase": ("코인 쓰고" not in body)}
            await pg.screenshot(path=f"{OUT}/free_{aid}.png")
            await pg.click("[data-sheet-act='sheet-close']"); await pg.wait_for_timeout(300)
            await pg.click(".d-close"); await pg.wait_for_timeout(300)
        # 유료 앱: 0코인 → 부족 안내
        await pg.click('.card-open[data-open="draftxi"]'); await pg.wait_for_timeout(400)
        out["draftxi_label"]=await pg.inner_text('[data-unlock="draftxi"]')
        await pg.click('[data-unlock="draftxi"]'); await pg.wait_for_timeout(600)
        out["draftxi_sheet"]=await pg.inner_text("#sheet h2")
        await pg.screenshot(path=f"{OUT}/free_need_coins_draftxi.png")
        out["coins_after"]=await pg.inner_text("#coinBalance")
        await pg.click("[data-sheet-act='sheet-close']"); await pg.wait_for_timeout(300)
        await pg.click(".d-close"); await pg.wait_for_timeout(300)
        # 내정보 '내 기록' 값: 활동 전
        await pg.goto(HUB+"#/me", wait_until="load"); await pg.wait_for_timeout(900)
        before=await pg.evaluate("()=>document.querySelector('#meBody .me-rec').innerText.replace(/\\n/g,' | ')")
        out["me_before"]=before[:200]
        # 앱 3개 열고 퀘스트 수령
        for aid in ["cafe","albalog","moneylog"]:
            await pg.goto(HUB+"#/works", wait_until="load"); await pg.wait_for_timeout(500)
            await pg.click(f'.card-open[data-open="{aid}"]'); await pg.wait_for_timeout(300)
            await pg.click(f'[data-launch="{aid}"]'); await pg.wait_for_timeout(1000)
            await pg.click(".vw-close"); await pg.wait_for_timeout(400)
        await pg.goto(HUB+"#/quests", wait_until="load"); await pg.wait_for_timeout(800)
        await pg.click("[data-claim-all]"); await pg.wait_for_timeout(1500)
        await pg.goto(HUB+"#/me", wait_until="load"); await pg.wait_for_timeout(900)
        after=await pg.evaluate("()=>document.querySelector('#meBody .me-rec').innerText.replace(/\\n/g,' | ')")
        out["me_after"]=after[:220]
        await pg.screenshot(path=f"{OUT}/me_records_updated.png", full_page=True)
        # 홈에서 내 기록 없음 + 길이
        await pg.goto(HUB+"#/home", wait_until="load"); await pg.wait_for_timeout(900)
        out["home_has_me"]=await pg.evaluate("()=>!!document.querySelector('#screen-home #homeMeBlock')")
        out["home_scroll_h"]=await pg.evaluate("()=>document.querySelector('#screen-home').scrollHeight")
        await pg.screenshot(path=f"{OUT}/home_after_activity.png")
        out["errors"]=errs[:6]
        print(json.dumps(out, ensure_ascii=False, indent=1))
        await b.close()
asyncio.run(main())
