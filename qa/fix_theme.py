import asyncio, json
from playwright.async_api import async_playwright
BASE="http://127.0.0.1:8899/"
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); ctx=await b.new_context(viewport={"width":390,"height":844}, is_mobile=True, has_touch=True, device_scale_factor=2)
        pg=await ctx.new_page()
        await pg.goto(BASE+"#/me", wait_until="load"); await pg.wait_for_timeout(1200)
        if await pg.is_visible("#onboard"): await pg.click("[data-onboard-skip]"); await pg.wait_for_timeout(300)
        await pg.click("#themeBtn"); await pg.wait_for_timeout(600)
        await pg.screenshot(path="qa/shots/v2/fix/theme_light_me.png", full_page=True)
        await pg.goto(BASE+"#/quests", wait_until="load"); await pg.wait_for_timeout(600)
        await pg.screenshot(path="qa/shots/v2/fix/theme_light_quests.png")
        await pg.goto(BASE+"#/works", wait_until="load"); await pg.wait_for_timeout(600)
        await pg.click('.card-open[data-open="cafe"]'); await pg.wait_for_timeout(400)
        await pg.click('[data-launch="cafe"]'); await pg.wait_for_timeout(1500)
        await pg.screenshot(path="qa/shots/v2/fix/theme_light_viewer.png")
        print("theme", await pg.evaluate("()=>document.documentElement.dataset.theme"), "state", await pg.inner_text("#vwState"))
        await b.close()
asyncio.run(main())
