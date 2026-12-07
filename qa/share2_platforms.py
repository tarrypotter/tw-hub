import json, asyncio, os
from playwright.async_api import async_playwright

BASE = "http://127.0.0.1:8899/"
OUT = "qa/shots/share"
SHARE_MOCK = """
(() => {
  window.__shareCalls = [];
  Object.defineProperty(navigator, 'share', { configurable: true, writable: true,
    value: async (d) => { window.__shareCalls.push(d); } });
})();
"""
SEED = """
(() => { try { localStorage.setItem('twhub.v1', JSON.stringify({coins:100, owned:['draftxi'], settings:{onboarded:true}})); } catch(e) {} })();
"""


async def case(p, name, vp, ua, mobile, touch, shot):
    b = await p.chromium.launch()
    ctx = await b.new_context(viewport=vp, user_agent=ua, is_mobile=mobile, has_touch=touch,
                              device_scale_factor=2, service_workers="block")
    await ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE.rstrip("/"))
    await ctx.add_init_script(SHARE_MOCK)
    await ctx.add_init_script(SEED)
    page = await ctx.new_page()
    errs = []
    page.on("console", lambda m: errs.append(("console", m.text)) if m.type == "error" else None)
    page.on("pageerror", lambda e: errs.append(("pageerror", str(e))))
    await page.goto(BASE, wait_until="networkidle")
    await page.wait_for_timeout(1200)
    await page.evaluate("location.hash='#/works'")
    await page.wait_for_timeout(800)
    await page.click('#grid .card[data-id="draftxi"] .card-open')
    await page.wait_for_timeout(600)
    unlock_label = await page.inner_text('[data-unlock="draftxi"]')
    await page.click('[data-unlock="draftxi"]')
    await page.wait_for_timeout(600)
    out = await page.evaluate("""() => {
      const s=document.querySelector('#sheet');
      const core=[...s.querySelectorAll('.inst-core button')];
      const r=core.map(b=>{const x=b.getBoundingClientRect();return {t:b.innerText.trim(),h:Math.round(x.height),w:Math.round(x.width)};});
      return {head:s.innerText.slice(0,60).replace(/\\n/g,' / '), core:r,
              copy:!!s.querySelector('[data-copy-url]'), share:!!s.querySelector('[data-share-app]'),
              overflow:document.documentElement.scrollWidth>innerWidth+1};
    }""")
    # 링크 복사 → 클립보드 값 확인
    await page.click("[data-copy-url]")
    await page.wait_for_timeout(350)
    out["copyStatus"] = await page.inner_text("#installStatus")
    out["clip"] = await page.evaluate("navigator.clipboard.readText().catch(()=>'(no read)')")
    out["consoleErrs"] = errs
    out["unlockLabel"] = unlock_label
    out["shot"] = shot
    await page.screenshot(path=OUT + "/" + shot)
    await b.close()
    return {name: out}


async def main():
    os.makedirs(OUT, exist_ok=True)
    res = {}
    async with async_playwright() as p:
        res.update(await case(p, "unlocked_iphone",
                              {"width": 390, "height": 844},
                              "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
                              True, True, "06_unlocked_iphone.png"))
        res.update(await case(p, "android_chrome",
                              {"width": 412, "height": 915},
                              "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
                              True, True, "07_unlocked_android.png"))
        res.update(await case(p, "desktop",
                              {"width": 1280, "height": 800},
                              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
                              False, False, "08_unlocked_desktop.png"))
    print(json.dumps(res, ensure_ascii=False, indent=1))


asyncio.run(main())
