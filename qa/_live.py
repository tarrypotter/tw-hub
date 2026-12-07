import json, asyncio
from playwright.async_api import async_playwright
BASE = "https://tarrypotter.github.io/tw-hub/"
SHOTS = "qa/shots/v2"

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 390, "height": 844})
        page = await ctx.new_page()
        errs = []
        page.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errs.append(str(e)))
        await page.goto(BASE, wait_until="domcontentloaded")
        await page.wait_for_timeout(3500)
        out = {"onboard": await page.is_visible("#onboard")}
        if out["onboard"]:
            await page.click("[data-onboard-skip]")
            await page.wait_for_timeout(500)
        out["screens"] = await page.eval_on_selector_all(".screen", "e=>e.map(x=>x.dataset.screen)")
        await page.evaluate("location.hash='#/works'")
        await page.wait_for_timeout(1500)
        out["count"] = await page.text_content("#count")
        out["engine"] = await page.text_content("#engineLine")
        ids = await page.eval_on_selector_all("#grid .card", "e=>e.map(x=>x.dataset.id)")
        out["last_ids"] = ids[-4:]
        out["has_removed"] = any(x in ids for x in ["shadowduel", "abyssblade", "arcade", "portfolio"])
        await page.fill("#q", "교회")
        await page.wait_for_timeout(500)
        out["search_church"] = await page.eval_on_selector_all("#grid .card", "e=>e.map(x=>x.dataset.id)")
        await page.fill("#q", "")
        await page.wait_for_timeout(300)
        # detail + link targets
        await page.click('[data-open="orbitone"]')
        await page.wait_for_timeout(500)
        out["orbit_href"] = await page.get_attribute("[data-launch]", "href")
        await page.keyboard.press("Escape")
        await page.wait_for_timeout(300)
        await page.evaluate("location.hash='#/ranking'")
        await page.wait_for_timeout(1200)
        out["ranking_guest"] = (await page.inner_text("#rankingBody"))[:60].replace("\n", " ")
        await page.evaluate("location.hash='#/quests'")
        await page.wait_for_timeout(800)
        out["quests"] = await page.text_content("[data-claim-all]")
        await page.screenshot(path=f"{SHOTS}/40_live_quests_390.png")
        # auth surface
        await page.evaluate("location.hash='#/me'")
        await page.wait_for_timeout(800)
        out["me_has_google"] = await page.is_visible("[data-google]")
        out["me_has_demo_link"] = await page.is_visible('[data-nav="home"]')
        await page.screenshot(path=f"{SHOTS}/41_live_me_390.png")
        # service worker on the hub
        await page.wait_for_timeout(1500)
        out["sw"] = await page.evaluate("navigator.serviceWorker.getRegistrations().then(r=>r.map(x=>x.scope))")
        # offline revisit
        await ctx.set_offline(True)
        await page.goto(BASE, wait_until="domcontentloaded")
        await page.wait_for_timeout(2000)
        out["offline_title"] = await page.title()
        out["offline_tabs"] = await page.eval_on_selector_all(".tab", "e=>e.length")
        await page.screenshot(path=f"{SHOTS}/42_live_offline_390.png")
        await ctx.set_offline(False)
        out["errors"] = errs[:6]
        print(json.dumps(out, ensure_ascii=False, indent=1))
        await b.close()

asyncio.run(main())
