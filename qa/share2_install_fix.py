"""홈 화면에 추가 시트 — 오탐('이미 홈 화면에 있어요') 제거·버튼 정리·공유 텍스트 검증.

로컬(tw-hub 정적 서버)에서 돈다. 390x844 기준.
사용:
  python3 -m http.server 8899  (tw-hub 루트)
  python3 qa/share2_install_fix.py [--base http://127.0.0.1:8899/] [--tag local]
"""
import json, asyncio, os, sys, argparse
from playwright.async_api import async_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--base", default="http://127.0.0.1:8899/")
ap.add_argument("--tag", default="local")
args = ap.parse_args()
BASE = args.base
OUT = "qa/shots/share2"
TAG = args.tag

UA_IPHONE = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 "
             "(KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1")
UA_IPHONE_SAFARI_APP = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 "
                        "(KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1")
UA_KAKAO = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 "
            "(KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.5.0")
UA_ANDROID = ("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) "
              "Chrome/131.0.0.0 Mobile Safari/537.36")
UA_DESKTOP = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
              "Chrome/131.0.0.0 Safari/537.36")

SHARE_MOCK = """
(() => {
  window.__shareCalls = [];
  Object.defineProperty(navigator, 'share', { configurable: true, writable: true,
    value: async (d) => { window.__shareCalls.push(d); } });
})();
"""
STANDALONE_MOCK = """
(() => {
  try { Object.defineProperty(navigator, 'standalone', { configurable: true, get: () => true }); } catch (e) {}
  const orig = window.matchMedia ? window.matchMedia.bind(window) : null;
  window.matchMedia = (q) => {
    const m = orig ? orig(q) : { matches: false, media: q, addEventListener(){}, removeEventListener(){}, addListener(){}, removeListener(){} };
    if (String(q).indexOf('display-mode: standalone') >= 0 || String(q).indexOf('display-mode: fullscreen') >= 0) {
      try { Object.defineProperty(m, 'matches', { configurable: true, get: () => true }); } catch (e) {}
    }
    return m;
  };
})();
"""
SEED = """
(() => { try { localStorage.setItem('twhub.v1', JSON.stringify({coins:100, owned:['draftxi'], settings:{onboarded:true}})); } catch(e) {} })();
"""


async def run_case(p, name, ua, standalone, app_id, shot, bip=False):
    b = await p.chromium.launch()
    ctx = await b.new_context(viewport={"width": 390, "height": 844}, user_agent=ua,
                              is_mobile=True, has_touch=True, device_scale_factor=2,
                              service_workers="block")
    await ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE.rstrip("/"))
    await ctx.add_init_script(SHARE_MOCK)
    await ctx.add_init_script(SEED)
    if standalone:
        await ctx.add_init_script(STANDALONE_MOCK)
    page = await ctx.new_page()
    errs = []
    page.on("console", lambda m: errs.append(("console", m.text)) if m.type == "error" else None)
    page.on("pageerror", lambda e: errs.append(("pageerror", str(e))))
    await page.goto(BASE, wait_until="networkidle")
    await page.wait_for_timeout(1000)
    await page.evaluate("location.hash='#/works'")
    await page.wait_for_timeout(600)
    if bip:
        # Android 크롬이 실제로 잡아 주는 설치 이벤트를 흉내 낸다
        await page.evaluate("""() => {
          const e = new Event('beforeinstallprompt');
          e.prompt = () => { window.__promptCalled = true; };
          e.userChoice = Promise.resolve({ outcome: 'dismissed' });
          window.dispatchEvent(e);
        }""")
        await page.wait_for_timeout(200)
    # 상세 열기 → 홈 화면에 추가 버튼
    await page.click('#grid .card[data-id="%s"] .card-open' % app_id)
    await page.wait_for_timeout(500)
    unlock_label = await page.inner_text('[data-unlock="%s"]' % app_id)
    drawer_btns = await page.evaluate("() => [...document.querySelectorAll('#drawerScroll .d-actions .act')].map(b => b.innerText.replace(/\\s+/g,' ').trim())")
    await page.click('[data-unlock="%s"]' % app_id)
    await page.wait_for_timeout(600)

    out = await page.evaluate("""() => {
      const s = document.querySelector('#sheet');
      const txt = s ? s.innerText : '';
      const btns = [...s.querySelectorAll('button, a')].map(b => b.innerText.replace(/\\s+/g, ' ').trim()).filter(Boolean);
      return {
        sheetText: txt,
        stateLine: (s.querySelector('.sh-sub') || {}).innerText || '',
        steps: [...s.querySelectorAll('.install-steps li')].map(li => li.innerText.trim()),
        buttons: btns,
        hasFalseDone: /이미 홈 화면에 있어요/.test(txt),
        hasFalseDoneBox: !!s.querySelector('.inst-done'),
        hasTabOpen: /이 탭에서 열기/.test(txt),
        hasNewTab: /새 탭에서 열기/.test(txt),
        hasSafariOpen: /Safari에서 열기/.test(txt),
        hasChromeOpen: /Chrome에서 열기/.test(txt),
        hasCopy: !!s.querySelector('[data-copy-url]'),
        hasShare: !!s.querySelector('[data-share-app]'),
        hasClose: !!s.querySelector('[data-sheet-act="sheet-close"]'),
        hasInstallFire: !!s.querySelector('[data-install-fire]'),
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
      };
    }""")

    # 링크 복사
    await page.click("[data-copy-url]")
    await page.wait_for_timeout(400)
    out["copyStatus"] = await page.inner_text("#installStatus")
    out["clip"] = await page.evaluate("navigator.clipboard.readText().catch(()=>'(no read)')")
    await page.screenshot(path="%s/%s_%s_sheet.png" % (OUT, TAG, shot))

    # 공유 (mock) → 짧은 text 확인
    await page.click("[data-share-app]")
    await page.wait_for_timeout(500)
    out["shareCalls"] = await page.evaluate("window.__shareCalls || []")
    out["shareStatus"] = await page.inner_text("#installStatus")

    # 닫기 동작
    await page.click('[data-sheet-act="sheet-close"]')
    await page.wait_for_timeout(300)
    out["sheetClosed"] = await page.evaluate("document.querySelector('#sheetHost').hidden")
    out["unlockLabel"] = unlock_label
    out["drawerButtons"] = drawer_btns
    out["consoleErrs"] = errs
    out["shot"] = "%s_%s_sheet.png" % (TAG, shot)
    await b.close()
    return {name: out}


async def main():
    os.makedirs(OUT, exist_ok=True)
    res = {"base": BASE, "tag": TAG}
    async with async_playwright() as p:
        res.update(await run_case(p, "ios_standalone_free", UA_IPHONE_SAFARI_APP, True, "cafe", "01_ios_standalone"))
        res.update(await run_case(p, "ios_standalone_unlocked", UA_IPHONE_SAFARI_APP, True, "draftxi", "02_ios_standalone_unlocked"))
        res.update(await run_case(p, "ios_safari", UA_IPHONE, False, "cafe", "03_ios_safari"))
        res.update(await run_case(p, "ios_kakao", UA_KAKAO, False, "cafe", "04_ios_kakao"))
        res.update(await run_case(p, "android_chrome", UA_ANDROID, False, "cafe", "05_android"))
        res.update(await run_case(p, "desktop", UA_DESKTOP, False, "cafe", "06_desktop"))
        res.update(await run_case(p, "android_beforeinstallprompt", UA_ANDROID, False, "cafe", "07_android_bip", bip=True))
    print(json.dumps(res, ensure_ascii=False, indent=1))
    with open("qa/share2_%s_results.json" % TAG, "w") as f:
        json.dump(res, f, ensure_ascii=False, indent=1)

asyncio.run(main())
