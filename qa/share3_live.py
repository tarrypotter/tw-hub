import json, asyncio, os
from playwright.async_api import async_playwright

BASE = "https://tarrypotter.github.io/tw-hub/"
OUT = "qa/shots/share"
SHARE_MOCK = """
(() => {
  window.__shareCalls = [];
  window.__shareMode = 'ok';
  Object.defineProperty(navigator, 'share', { configurable: true, writable: true,
    value: async (d) => {
      window.__shareCalls.push(d);
      if (window.__shareMode === 'abort') throw new DOMException('canceled', 'AbortError');
      if (window.__shareMode === 'fail') throw new Error('share failed');
    } });
})();
"""
UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"


async def boot(p, coins, owned):
    b = await p.chromium.launch()
    ctx = await b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                              is_mobile=True, has_touch=True, user_agent=UA)
    await ctx.add_init_script(SHARE_MOCK)
    await ctx.add_init_script(
        "localStorage.setItem('twhub.v1', JSON.stringify({coins:%d, owned:%s, settings:{onboarded:true, theme:'dark'}}));"
        % (coins, json.dumps(owned)))
    pg = await ctx.new_page()
    errs = []
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto(BASE, wait_until="networkidle")
    await pg.wait_for_timeout(1500)
    return b, ctx, pg, errs


async def open_install(pg, app_id):
    await pg.evaluate("location.hash='#/works'")
    await pg.wait_for_timeout(900)
    await pg.click('#grid .card[data-id="%s"] .card-open' % app_id)
    await pg.wait_for_timeout(700)
    await pg.click('[data-unlock="%s"]' % app_id)
    await pg.wait_for_timeout(700)


async def main():
    res = {"build": None}
    async with async_playwright() as p:
        # A. 미해금 앱
        b, ctx, pg, errs = await boot(p, 0, [])
        res["build"] = await pg.get_attribute('meta[name="tw-build"]', "content")
        res["sw"] = await pg.evaluate("navigator.serviceWorker.controller ? 'controlled' : 'none'")
        await open_install(pg, "draftxi")
        res["locked"] = await pg.evaluate("""() => {const s=document.querySelector('#sheet');
          return {hasCopy:!!s.querySelector('[data-copy-url]'), hasShare:!!s.querySelector('[data-share-app]'),
                  urlLeak:/http/.test(s.innerHTML), head:s.innerText.slice(0,50).replace(/\\n/g,' / ')};}""")
        await pg.screenshot(path=OUT + "/live_01_locked.png")
        res["locked_errs"] = errs
        await b.close()

        # B. 무료 교회 앱 cafe: 버튼 + 복사
        b, ctx, pg, errs = await boot(p, 0, [])
        await open_install(pg, "cafe")
        res["free"] = await pg.evaluate("""() => {const s=document.querySelector('#sheet');
          const core=[...s.querySelectorAll('.inst-core button')];
          return {buttons:core.map(x=>x.innerText.trim()),
                  firstTwo:[...s.querySelectorAll('button')].map(x=>x.innerText.trim()).filter(Boolean).slice(0,2),
                  heights:core.map(x=>Math.round(x.getBoundingClientRect().height))};}""")
        await pg.screenshot(path=OUT + "/live_02_free_sheet.png")
        # 복사: execCommand 폴백 경로 확인용으로 clipboard API 결과를 이벤트로 기록
        await pg.evaluate("""() => { window.__copied=[]; const orig=navigator.clipboard.writeText.bind(navigator.clipboard);
          navigator.clipboard.writeText = (t)=>{window.__copied.push(t); return orig(t).catch(()=>{});}; }""")
        await pg.click("[data-copy-url]")
        await pg.wait_for_timeout(500)
        res["copy"] = await pg.evaluate("""() => {const s=document.querySelector('#sheet');
          return {copied:window.__copied, status:s.querySelector('#installStatus').textContent,
                  toast:[...document.querySelectorAll('#toastStack .toast span')].map(x=>x.textContent)};}""")
        await pg.screenshot(path=OUT + "/live_03_copy.png")

        # C. 공유 3케이스
        for mode in ("ok", "abort", "fail"):
            await pg.evaluate("window.__shareMode='%s'" % mode)
            await pg.click("[data-share-app]")
            await pg.wait_for_timeout(600)
            res["share_" + mode] = await pg.evaluate("""() => {const s=document.querySelector('#sheet');
              return {calls:window.__shareCalls.length, last:(window.__shareCalls.slice(-1)[0]||null),
                      status:s.querySelector('#installStatus').textContent};}""")
            await pg.screenshot(path=OUT + "/live_04_share_%s.png" % mode)
        res["free_errs"] = errs
        await b.close()
    print(json.dumps(res, ensure_ascii=False, indent=1))


asyncio.run(main())
