import asyncio, json
from playwright.async_api import async_playwright
HUB="https://tarrypotter.github.io/tw-hub/"; OUT="/workspace/tw-hub/qa/shots/v2/fix2"
APPS=[("albalog","albalog","https://tarrypotter.github.io/tw-hub/albalog/"),
      ("draftxi","draftxi","https://tarrypotter.github.io/tw-hub/draftxi/"),
      ("burger","burger-sim","https://tarrypotter.github.io/burger-sim/"),
      ("notes","localnotes","https://tarrypotter.github.io/localnotes/")]
async def main():
    out={}
    async with async_playwright() as p:
        b=await p.chromium.launch()
        ctx=await b.new_context(viewport={"width":390,"height":844}, locale="ko-KR", is_mobile=True, has_touch=True, device_scale_factor=2)
        pg=await ctx.new_page(); errs=[]
        pg.on("console", lambda m: errs.append(m.type+": "+m.text[:160]) if m.type=="error" else None)
        pg.on("pageerror", lambda e: errs.append("pageerror: "+str(e)[:200]))
        await pg.goto(HUB+"#/works", wait_until="load"); await pg.wait_for_timeout(2500)
        if await pg.is_visible("#onboard"): await pg.click("[data-onboard-skip]"); await pg.wait_for_timeout(300)
        res=[]
        for aid, slug, base in APPS:
            await pg.goto(HUB+"#/open/"+aid, wait_until="load"); await pg.wait_for_timeout(3500)
            item={"app":aid}
            item["hub_close"]=await pg.locator(".vw-close").count()
            box=await pg.locator(".vw-close").bounding_box()
            nbox=await pg.locator("#vwNew").bounding_box()
            item["close_x"]=round(box["x"]) if box else None
            item["new_x"]=round(nbox["x"]) if nbox else None
            item["close_right_of_new"]=bool(box and nbox and box["x"]>nbox["x"])
            fr=None
            for f in pg.frames:
                if f!=pg.main_frame and base.rstrip("/") in (f.url or ""):
                    fr=f; break
            item["frame_url"]=(fr.url if fr else None)
            if fr:
                item["app_back_buttons"]=await fr.locator(".twhub-back").count()
            item["frame_hidden"]=await pg.locator("#vwFrame").is_hidden()
            item["fallback"]=await pg.locator("#vwFallback").is_visible()
            item["state"]=await pg.inner_text("#vwState")
            await pg.screenshot(path=f"{OUT}/viewer_{slug}_390.png")
            res.append(item)
        out["viewer"]=res
        # new window keeps ?from=tw-hub and shows the app's own X
        await pg.goto(HUB+"#/open/albalog", wait_until="load"); await pg.wait_for_timeout(2500)
        href=await pg.get_attribute("#vwNew","href")
        out["new_href"]=href
        async with ctx.expect_page() as pop:
            await pg.click("#vwNew")
        np=await pop.value
        await np.wait_for_load_state("load"); await np.wait_for_timeout(2500)
        out["popup_url"]=np.url
        out["popup_back"]=await np.locator(".twhub-back").count()
        out["popup_back_visible"]=await np.locator(".twhub-back").is_visible()
        if await np.locator(".twhub-back").count():
            await np.click(".twhub-back"); await np.wait_for_timeout(2500)
            out["after_back_url"]=np.url
        await np.screenshot(path=f"{OUT}/viewer_new_window_albalog.png")
        out["errors"]=errs[:10]
        print(json.dumps(out,ensure_ascii=False,indent=1))
        await b.close()
asyncio.run(main())
