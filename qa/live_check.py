import asyncio, json
from playwright.async_api import async_playwright

IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"
HUB = "https://tarrypotter.github.io/tw-hub/"

async def main():
    out = {}
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 390, "height": 844}, locale="ko-KR",
                                  user_agent=IOS, is_mobile=True, has_touch=True,
                                  device_scale_factor=2, service_workers="block")
        pg = await ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append("pageerror:" + str(e)[:200]))
        pg.on("console", lambda m: errs.append("console:" + m.text[:200]) if m.type == "error" else None)
        await pg.goto(HUB + "#/works", wait_until="load")
        await pg.wait_for_timeout(3500)
        if await pg.is_visible("#onboard"):
            await pg.click("[data-onboard-skip]"); await pg.wait_for_timeout(300)
        out["hub_count"] = await pg.inner_text("#count")
        out["hub_cards"] = await pg.locator(".card").count()
        out["hub_badge_hidden"] = await pg.is_hidden("#catalogState")
        out["hub_engine"] = (await pg.inner_text("#engineLine")).replace("\n", " ")
        # 퀘스트 추천 → 뷰어 → type-arena 3단계
        await pg.evaluate("location.hash='#/quests'"); await pg.wait_for_timeout(700)
        out["pick"] = await pg.is_visible("text=오늘의 추천 앱")
        await pg.goto(HUB + "#/open/typearena", wait_until="load")
        await pg.wait_for_timeout(4000)
        frames = [f for f in pg.frames if "type-arena" in (f.url or "")]
        out["viewer_frames"] = [f.url for f in frames]
        if frames:
            fr = frames[-1]
            out["step1"] = await fr.locator("[data-mode]").count()
            await fr.click('[data-mode="typerace"]'); await fr.wait_for_timeout(500)
            await fr.click('[data-pack="short"]'); await fr.wait_for_timeout(400)
            await fr.click("#startBtn"); await pg.wait_for_timeout(2200)
            cur = [f for f in pg.frames if "type-arena" in (f.url or "")] or frames
            fr = cur[-1]
            out["game_url"] = fr.url
            out["overlay_hidden"] = await fr.evaluate("!!document.querySelector('#startOverlay') && document.querySelector('#startOverlay').hidden")
            box = await fr.locator("#typed").bounding_box()
            if box:
                await pg.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
            await pg.wait_for_timeout(200)
            out["active"] = await fr.evaluate("document.activeElement && document.activeElement.id")
            target = await fr.evaluate("(window.__TA_TARGET||'').split('|')[0] || document.querySelector('#prompt').textContent.replace(/\\s+/g,'')")
            if target:
                await fr.locator("#typed").press_sequentially(target[:1], delay=20)
            await pg.wait_for_timeout(250)
            out["typed"] = await fr.input_value("#typed")
            out["done"] = await fr.evaluate("(document.querySelector('#prompt .done')||{}).textContent||''")
            out["input_events"] = await fr.evaluate("window.__TA_INPUTS||0")
            out["target"] = target[:8]
            await pg.screenshot(path="/workspace/tw-hub/qa/shots/ta/30_live_viewer_390.png")
        # 직접 접속(3단계 + 타이핑)
        pg2 = await ctx.new_page()
        await pg2.goto("https://tarrypotter.github.io/type-arena/", wait_until="load")
        await pg2.wait_for_timeout(1800)
        out["live_step1"] = await pg2.locator("[data-mode]").count()
        await pg2.click('[data-mode="typedefense"]'); await pg2.wait_for_timeout(400)
        await pg2.click('[data-pack="daily"]'); await pg2.wait_for_timeout(300)
        await pg2.click("#startBtn"); await pg2.wait_for_timeout(2000)
        out["live_defense_url"] = pg2.url
        await pg2.click("#typed"); await pg2.wait_for_timeout(150)
        out["live_defense_active"] = await pg2.evaluate("document.activeElement.id")
        t = await pg2.evaluate("(window.__TA_TARGET||'').split('|')[0]")
        if t:
            await pg2.keyboard.type(t[:1])
        await pg2.wait_for_timeout(250)
        out["live_defense_done"] = await pg2.evaluate("(document.querySelector('#prompt .done')||{}).textContent||''")
        out["live_defense_events"] = await pg2.evaluate("window.__TA_INPUTS||0")
        await pg2.screenshot(path="/workspace/tw-hub/qa/shots/ta/31_live_direct_360.png")
        out["errors"] = errs[:8]
        await b.close()
    print(json.dumps(out, ensure_ascii=False, indent=1))

asyncio.run(main())
