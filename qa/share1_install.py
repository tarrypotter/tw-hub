import json, asyncio, os
from playwright.async_api import async_playwright

BASE = "http://127.0.0.1:8899/"
OUT = "qa/shots/share"
SHARE_MOCK = """
(() => {
  window.__shareCalls = [];
  window.__shareMode = 'ok';
  Object.defineProperty(navigator, 'share', {
    configurable: true,
    writable: true,
    value: async (data) => {
      window.__shareCalls.push(data);
      if (window.__shareMode === 'abort') throw new DOMException('canceled', 'AbortError');
      if (window.__shareMode === 'fail') throw new Error('share failed');
    }
  });
})();
"""
NO_SHARE = """
(() => {
  try { Object.defineProperty(navigator, 'share', { configurable: true, writable: true, value: undefined }); } catch (e) {}
  try { delete Navigator.prototype.share; } catch (e) {}
})();
"""


async def boot(p, init=None, coins=None):
    b = await p.chromium.launch()
    ctx = await b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                              has_touch=True, is_mobile=True,
                              user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
                              service_workers="block")
    await ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE.rstrip("/"))
    if init:
        await ctx.add_init_script(init)
    seed = coins if coins is not None else 0
    await ctx.add_init_script(
        "(()=>{const k='twhub.v1';try{const raw=localStorage.getItem(k);const d=raw?JSON.parse(raw):{};"
        "d.coins=%d;d.settings=Object.assign({},d.settings||{},{onboarded:true});"
        "localStorage.setItem(k,JSON.stringify(d));}catch(e){}})();" % seed)
    page = await ctx.new_page()
    errs = []
    page.on("console", lambda m: errs.append(("console", m.text)) if m.type == "error" else None)
    page.on("pageerror", lambda e: errs.append(("pageerror", str(e))))
    await page.goto(BASE, wait_until="networkidle")
    await page.wait_for_timeout(1200)
    return b, ctx, page, errs


async def works_open(page):
    await page.evaluate("location.hash='#/works'")
    await page.wait_for_timeout(700)


async def open_install(page, app_id):
    await works_open(page)
    await page.click('#grid .card[data-id="%s"] .card-open' % app_id)
    await page.wait_for_timeout(600)
    await page.click('[data-unlock="%s"]' % app_id)
    await page.wait_for_timeout(500)


async def sheet_info(page):
    return await page.evaluate("""() => {
      const s = document.querySelector('#sheet');
      return {
        html: s.innerHTML,
        text: s.innerText,
        copy: !!s.querySelector('[data-copy-url]'),
        share: !!s.querySelector('[data-share-app]'),
        status: (s.querySelector('#installStatus')||{}).textContent || '',
        statusHidden: s.querySelector('#installStatus') ? s.querySelector('#installStatus').hidden : null,
      };
    }""")


async def main():
    os.makedirs(OUT, exist_ok=True)
    res = {}
    async with async_playwright() as p:
        # ── 1. 잠긴 앱(미해금) — 링크/복사/공유 노출 없음
        b, ctx, page, errs = await boot(p, coins=0)
        await open_install(page, "draftxi")
        info = await sheet_info(page)
        res["locked"] = {
            "hasCopy": info["copy"], "hasShare": info["share"],
            "urlLeak": ("draftxi/" in info["html"]) or ("http" in info["html"]),
            "head": info["text"][:80].replace("\n", " / "),
        }
        await page.screenshot(path=OUT + "/01_locked_sheet.png")
        res["errs_case1"] = errs
        await b.close()

        # ── 2. 무료 교회 앱(cafe) — 두 버튼 표시 + 링크 복사
        b, ctx, page, errs = await boot(p, SHARE_MOCK)
        await open_install(page, "cafe")
        info = await sheet_info(page)
        res["free_sheet"] = {
            "hasCopy": info["copy"], "hasShare": info["share"],
            "copyLabel": await page.inner_text("[data-copy-url]"),
            "shareLabel": await page.inner_text("[data-share-app]"),
            "head": info["text"][:120].replace("\n", " / "),
        }
        # 두 버튼이 시트에서 가장 위 두 액션인지
        res["free_sheet"]["firstActions"] = await page.evaluate("""() => {
          const btns=[...document.querySelectorAll('#sheet .inst-core button')].map(b=>b.innerText.trim());
          const all=[...document.querySelectorAll('#sheet button')].map(b=>b.innerText.trim()).filter(Boolean);
          return {core: btns, firstTwo: all.slice(0,2)};
        }""")
        await page.screenshot(path=OUT + "/02_install_sheet_buttons.png")
        await page.click("[data-copy-url]")
        await page.wait_for_timeout(400)
        res["copy"] = await page.evaluate("""async () => {
          const s=document.querySelector('#sheet');
          return {status:(s.querySelector('#installStatus')||{}).textContent||'',
                  hidden:(s.querySelector('#installStatus')||{}).hidden,
                  toast:[...document.querySelectorAll('#toastStack .toast span')].map(x=>x.textContent).join(' | ')};
        }""")
        await page.screenshot(path=OUT + "/03_copy_done.png")
        res["errs_case2"] = errs
        await b.close()

        # ── 3. 공유 3케이스
        for mode, tag in (("ok", "ok"), ("abort", "abort"), ("fail", "fail")):
            b, ctx, page, errs = await boot(p, SHARE_MOCK)
            await open_install(page, "cafe")
            await page.evaluate("window.__shareMode='%s'" % mode)
            await page.evaluate("navigator.clipboard.writeText('before-share')")
            await page.click("[data-share-app]")
            await page.wait_for_timeout(500)
            out = await page.evaluate("""async () => {
              const s=document.querySelector('#sheet');
              return {calls: window.__shareCalls,
                      status:(s.querySelector('#installStatus')||{}).textContent||'',
                      hidden:(s.querySelector('#installStatus')||{}).hidden,
                      clip: await navigator.clipboard.readText().catch(()=>'(no read)')};
            }""")
            res["share_" + tag] = out
            await page.screenshot(path=OUT + "/04_share_%s.png" % tag)
            res["errs_share_" + tag] = errs
            await b.close()

        # ── 4. navigator.share 자체가 없을 때
        b, ctx, page, errs = await boot(p, NO_SHARE)
        await open_install(page, "cafe")
        has_share = await page.evaluate("typeof navigator.share")
        await page.evaluate("navigator.clipboard.writeText('before-share')")
        await page.click("[data-share-app]")
        await page.wait_for_timeout(500)
        out = await page.evaluate("""async () => {
          const s=document.querySelector('#sheet');
          return {status:(s.querySelector('#installStatus')||{}).textContent||'',
                  clip: await navigator.clipboard.readText().catch(()=>'(no read)')};
        }""")
        res["share_unsupported"] = dict(out, typeofShare=has_share)
        await page.screenshot(path=OUT + "/05_share_unsupported.png")
        res["errs_share_unsupported"] = errs
        await b.close()

    print(json.dumps(res, ensure_ascii=False, indent=1))


asyncio.run(main())
