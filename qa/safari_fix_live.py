"""TW HUB 2.5.0 라이브 검증 — https://tarrypotter.github.io/tw-hub/"""
import asyncio, json, os
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "qa/shots/share3")
BASE = "https://tarrypotter.github.io/tw-hub/"
UA_IOS = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 "
          "(KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1")
UA_DESKTOP = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) "
              "Chrome/126.0.0.0 Safari/537.36")

CLIP_MOCK = """
(() => {
  window.__clip = [];
  try { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
    writeText: async (t) => { window.__clip.push(t); }, readText: async () => (window.__clip.slice(-1)[0] || '') } }); } catch (e) {}
  document.execCommand = () => true;
})();
"""
STATE = "localStorage.setItem('twhub.v1', JSON.stringify({coins:10, owned:['draftxi'], settings:{onboarded:true, theme:'dark'}}));"

SHEET_INFO = """() => {
  const s = document.querySelector('#sheet');
  if (!s || s.hidden) return {open:false};
  return {
    open: true,
    head: (s.querySelector('h2')||{}).textContent || '',
    rows: [...s.querySelectorAll('.target')].map(t => ({target: t.dataset.target||'', cur: t.classList.contains('is-cur'),
      name: (t.querySelector('.tt b')||{}).textContent||'', sub: (t.querySelector('.tt small')||{}).textContent||''})),
    steps: [...s.querySelectorAll('.install-steps li')].map(l => l.textContent),
    safariBtn: !!s.querySelector('[data-install-safari]'),
    urlLine: (s.querySelector('.inst-url-v')||{}).textContent || null,
    status: (() => { const st = s.querySelector('#installStatus, #targetStatus'); return st ? (st.hidden ? null : st.textContent) : null; })()
  };
}"""


async def boot(p, ua, standalone=False, width=390, height=844):
    b = await p.chromium.launch()
    ctx = await b.new_context(viewport={"width": width, "height": height}, device_scale_factor=2,
                              is_mobile=width < 800, has_touch=width < 800, user_agent=ua)
    await ctx.add_init_script(CLIP_MOCK)
    await ctx.add_init_script(STATE)
    if standalone:
        await ctx.add_init_script("Object.defineProperty(navigator, 'standalone', { configurable: true, get: () => true });")
    pg = await ctx.new_page()
    errs = []
    pg.on("console", lambda m: errs.append("console:" + m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append("pageerror:" + str(e)))
    await pg.goto(BASE, wait_until="load")
    await pg.wait_for_timeout(2600)
    return b, ctx, pg, errs


async def open_target(pg, aid="draftxi"):
    await pg.evaluate("location.hash='#/works'")
    await pg.wait_for_timeout(1200)
    await pg.click('#grid .card[data-id="%s"] .card-open' % aid)
    await pg.wait_for_timeout(800)
    await pg.click('[data-target-open="%s"]' % aid)
    await pg.wait_for_timeout(600)


async def open_install(pg, aid="draftxi"):
    await pg.evaluate("() => { const d = document.querySelector('[data-close-drawer]'); if (d) d.click(); }")
    await pg.wait_for_timeout(500)
    await pg.evaluate("location.hash='#/works'")
    await pg.wait_for_timeout(900)
    await pg.click('#grid .card[data-id="%s"] .card-open' % aid)
    await pg.wait_for_timeout(800)
    await pg.click('[data-unlock="%s"]' % aid)
    await pg.wait_for_timeout(700)


async def main():
    res = {}
    async with async_playwright() as p:
        b, ctx, pg, errs = await boot(p, UA_IOS, standalone=True)
        res["build"] = await pg.get_attribute('meta[name="tw-build"]', "content")
        res["sw"] = await pg.evaluate("navigator.serviceWorker.controller ? 'controlled' : 'none'")
        res["sw_caches"] = await pg.evaluate("async () => (await caches.keys())")
        await open_target(pg)
        res["target_sheet"] = await pg.evaluate(SHEET_INFO)
        await pg.screenshot(path=OUT + "/live_01_ios_standalone_target.png")
        await pg.click('.target[data-target="safari"]')
        await pg.wait_for_timeout(300)
        await pg.screenshot(path=OUT + "/live_02_ios_safari_busy.png")
        await pg.wait_for_timeout(1700)
        res["safari_fallback"] = await pg.evaluate(SHEET_INFO)
        res["clip"] = await pg.evaluate("window.__clip")
        await pg.screenshot(path=OUT + "/live_03_ios_safari_fallback.png")
        res["errs1"] = errs
        await b.close()

        b, ctx, pg, errs = await boot(p, UA_IOS, standalone=True)
        await open_install(pg)
        res["install_sheet"] = await pg.evaluate(SHEET_INFO)
        await pg.screenshot(path=OUT + "/live_04_ios_install.png")
        await pg.click('[data-install-safari]')
        await pg.wait_for_timeout(1900)
        res["install_fallback"] = await pg.evaluate(SHEET_INFO)
        await pg.screenshot(path=OUT + "/live_05_ios_install_fallback.png")
        res["errs2"] = errs
        await b.close()

        b, ctx, pg, errs = await boot(p, UA_DESKTOP, width=1280, height=860)
        await open_install(pg)
        res["desktop_install"] = await pg.evaluate(SHEET_INFO)
        await pg.screenshot(path=OUT + "/live_06_desktop_install.png")
        res["errs3"] = errs
        await b.close()
    with open(os.path.join(ROOT, "qa/safari_fix_live.json"), "w") as f:
        json.dump(res, f, ensure_ascii=False, indent=2)
    print(json.dumps(res, ensure_ascii=False, indent=2))


asyncio.run(main())
