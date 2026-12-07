import json, asyncio
from playwright.async_api import async_playwright
BASE = "https://tarrypotter.github.io/tw-hub/"
SHOTS = "qa/shots/v2"
SCREENS = [("home", "#/home"), ("works", "#/works"), ("detail", None), ("ranking", "#/ranking"),
           ("quests", "#/quests"), ("me", "#/me"), ("about", "#/about")]

async def shot_set(b, w, h, tag):
    ctx = await b.new_context(viewport={"width": w, "height": h})
    pg = await ctx.new_page()
    errs = []
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto(BASE, wait_until="domcontentloaded")
    await pg.wait_for_timeout(3000)
    if await pg.is_visible("#onboard"):
        await pg.screenshot(path=f"{SHOTS}/{tag}_00_onboard.png")
        await pg.click("[data-onboard-skip]")
        await pg.wait_for_timeout(500)
    await pg.screenshot(path=f"{SHOTS}/{tag}_01_home.png")
    for name, hv in SCREENS:
        if not hv:
            await pg.evaluate("location.hash='#/works'")
            await pg.wait_for_timeout(900)
            await pg.click('[data-open="albalog"]')
            await pg.wait_for_timeout(800)
            await pg.screenshot(path=f"{SHOTS}/{tag}_03_detail.png")
            await pg.keyboard.press("Escape")
            await pg.wait_for_timeout(400)
            continue
        await pg.evaluate(f"location.hash='{hv}'")
        await pg.wait_for_timeout(1000)
        idx = {"home": "01", "works": "02", "detail": "03", "ranking": "04", "quests": "05", "me": "06", "about": "07"}[name]
        await pg.screenshot(path=f"{SHOTS}/{tag}_{idx}_{name}.png")
    # accessibility basics
    audit = await pg.evaluate("""() => {
      const issues = [];
      document.querySelectorAll('input,textarea,select').forEach(el => {
        if (el.type === 'hidden') return;
        const hasLabel = !!(el.getAttribute('aria-label') || el.closest('label') || (el.id && document.querySelector('label[for="'+el.id+'"]')));
        if (!hasLabel) issues.push('unlabelled:' + (el.id || el.name || el.tagName));
      });
      document.querySelectorAll('button').forEach(b => {
        const name = (b.getAttribute('aria-label') || b.innerText || '').trim();
        if (!name) issues.push('unnamed-button');
      });
      const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
      return { issues, overflow };
    }""")
    await ctx.close()
    return audit, errs

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        a1, e1 = await shot_set(b, 390, 844, "50_m")
        a2, e2 = await shot_set(b, 1280, 800, "51_d")
        # empty states
        ctx = await b.new_context(viewport={"width": 390, "height": 844})
        pg = await ctx.new_page()
        await pg.goto(BASE, wait_until="domcontentloaded"); await pg.wait_for_timeout(2500)
        if await pg.is_visible("#onboard"):
            await pg.click("[data-onboard-skip]"); await pg.wait_for_timeout(400)
        await pg.evaluate("location.hash='#/works'"); await pg.wait_for_timeout(800)
        await pg.click("#favToggle"); await pg.wait_for_timeout(600)
        await pg.screenshot(path=f"{SHOTS}/60_empty_fav_390.png")
        await pg.fill("#q", "없는앱이름"); await pg.wait_for_timeout(600)
        await pg.screenshot(path=f"{SHOTS}/61_empty_search_390.png")
        await pg.evaluate("location.hash='#/me'"); await pg.wait_for_timeout(600)
        await pg.click("#helpBtn"); await pg.wait_for_timeout(500)
        await pg.screenshot(path=f"{SHOTS}/62_help_390.png")
        await ctx.close()
        print(json.dumps({"mobile": a1, "desktop": a2, "errs_m": e1[:4], "errs_d": e2[:4]}, ensure_ascii=False, indent=1))
        await b.close()
asyncio.run(main())
