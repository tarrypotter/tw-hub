"""테스트 계정 정리 — 이메일/비밀번호로 로그인해 앱의 계정 삭제 흐름을 그대로 태운다.

  BASE=... EMAIL=... PW=... python3 qa/v26_cleanup.py
"""
import json, asyncio, os
from playwright.async_api import async_playwright

BASE = os.environ.get("BASE", "https://tarrypotter.github.io/tw-hub/")
EMAIL = os.environ["EMAIL"]
PW = os.environ.get("PW", "twhub-qa-1234")
OUT = {}

async def dismiss_onboard(page):
    try:
        if await page.is_visible("#onboard"):
            await page.click("[data-onboard-skip]")
            await page.wait_for_timeout(500)
    except Exception:
        pass


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 390, "height": 844})
        page = await ctx.new_page()
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        await page.goto(BASE, wait_until="domcontentloaded")
        await page.wait_for_timeout(1500)
        await page.evaluate("try{localStorage.clear()}catch(e){}")
        await page.reload(wait_until="domcontentloaded")
        await page.wait_for_timeout(2000)
        await dismiss_onboard(page)
        await page.evaluate("location.hash='#/me'")
        await page.wait_for_timeout(1200)
        await page.fill("#au-email", EMAIL)
        await page.fill("#au-pw", PW)
        await page.click('#authForm button[type="submit"]')
        try:
            await page.wait_for_function(
                "document.querySelector('#meMode') && document.querySelector('#meMode').textContent.indexOf('계정')>=0",
                timeout=30000)
        except Exception:
            OUT["login_failed"] = (await page.text_content("#authErr") or "").strip() if await page.is_visible("#authErr") else "timeout"
            OUT["errors"] = errs[:5]
            print(json.dumps(OUT, ensure_ascii=False))
            await b.close()
            return
        await page.wait_for_timeout(2500)
        OUT["mode"] = (await page.text_content("#meMode") or "").strip()
        OUT["code"] = (await page.text_content(".me-code .code-row b") or "").strip() if await page.is_visible(".me-code .code-row b") else None
        await page.click('[data-act="delete"]')
        await page.wait_for_timeout(600)
        await page.fill("#del-word", "삭제")
        await page.click('#deleteForm button[type="submit"]')
        await page.wait_for_timeout(4500)
        OUT["after_mode"] = (await page.text_content("#meMode") or "").strip()
        OUT["toast"] = (await page.text_content("#toastStack") or "").strip()
        OUT["errors"] = errs[:5]
        await b.close()
    print(json.dumps(OUT, ensure_ascii=False, indent=2))

asyncio.run(main())
