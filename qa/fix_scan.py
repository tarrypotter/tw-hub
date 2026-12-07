"""허브 카탈로그 23개 앱을 허브 링크로 열어 상태를 수집한다 (1차 탐색: 로드/콘솔/네트워크/넓이/스크린샷)."""
import asyncio, json, os, sys, time
from playwright.async_api import async_playwright

HUB = "https://tarrypotter.github.io/tw-hub/#/works"
OUT = "/workspace/tw-hub/qa/shots/v2/fix"
RES = "/workspace/tw-hub/qa/fix_results.json"
ITEMS = json.load(open("/workspace/tw-hub/catalog.json"))["items"]


def log(*a):
    print(*a, flush=True)


def load_res():
    if os.path.exists(RES):
        try:
            return json.load(open(RES))
        except Exception:
            return {}
    return {}


async def scan_one(ctx, hub, idx, it, results):
    aid = it["id"]
    url = it["url"]
    rec = {"idx": idx, "id": aid, "name": it["name"], "url": url, "cat": it["cat"]}
    # 허브: 작업 화면에서 카드 찾아 상세 열기
    try:
        if "#/works" not in hub.url:
            await hub.goto(HUB, wait_until="domcontentloaded")
        await hub.wait_for_selector(f'.card-open[data-open="{aid}"]', timeout=15000)
        await hub.click(f'.card-open[data-open="{aid}"]')
        await hub.wait_for_selector(f'[data-launch="{aid}"]', state="visible", timeout=8000)
        launch = hub.locator(f'[data-launch="{aid}"]')
        rec["hub_link"] = await launch.get_attribute("href")
        rec["hub_target"] = await launch.get_attribute("target")
    except Exception as e:
        rec["hub_error"] = f"{type(e).__name__}: {e}"[:300]
        results[aid] = rec
        return rec

    page = None
    try:
        try:
            async with ctx.expect_page(timeout=5000) as pi:
                await launch.click()
            page = await pi.value
            rec["opened"] = "new_tab"
        except Exception:
            page = hub
            rec["opened"] = "same_tab"

        errs, netbad, failed = [], [], []
        page.on("console", lambda m: errs.append(m.text[:300]) if m.type == "error" else None)
        page.on("pageerror", lambda e: errs.append("pageerror: " + str(e)[:300]))
        page.on("response", lambda r: netbad.append(f"{r.status} {r.url}") if r.status >= 400 else None)
        page.on("requestfailed", lambda r: failed.append(f"{r.failure} {r.url}"))

        t0 = time.time()
        try:
            await page.wait_for_load_state("load", timeout=30000)
        except Exception as e:
            rec["load_wait"] = str(e)[:120]
        await page.wait_for_timeout(2500)
        rec["final_url"] = page.url
        rec["title"] = await page.title()
        rec["body_text_len"] = await page.evaluate("document.body ? document.body.innerText.trim().length : 0")
        rec["scroll_w"] = await page.evaluate("document.documentElement.scrollWidth")
        rec["inner_w"] = await page.evaluate("window.innerWidth")
        rec["overflow_px"] = rec["scroll_w"] - rec["inner_w"]
        rec["buttons"] = await page.evaluate(
            """() => [...document.querySelectorAll('button,a[href],input,select,textarea')]
                 .filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
                 .slice(0, 40)
                 .map(e => (e.tagName.toLowerCase() + '|' + (e.id ? '#' + e.id : '') + '|' + (e.getAttribute('data-act') || '') + '|' + (e.innerText || e.getAttribute('aria-label') || e.getAttribute('placeholder') || e.type || '').trim().replace(/\\s+/g, ' ').slice(0, 40)))"""
        )
        rec["h1"] = await page.evaluate("(document.querySelector('h1,h2,.title,.app-title')||{}).innerText?.slice(0,80) || ''")
        rec["console_errors"] = errs[:12]
        rec["net_bad"] = netbad[:15]
        rec["req_failed"] = failed[:8]
        rec["secs"] = round(time.time() - t0, 1)
        shot = f"{OUT}/{idx:02d}_{aid}.png"
        await page.screenshot(path=shot)
        rec["shot"] = shot
    except Exception as e:
        rec["error"] = f"{type(e).__name__}: {e}"[:400]
    finally:
        if page is not None and page is not hub:
            await page.close()
        # 허브가 다른 곳으로 이동했으면 되돌린다
        try:
            if hub.url.split("#")[0].rstrip("/").endswith("tw-hub") and "#/works" not in hub.url:
                pass
            if "/albalog/" in hub.url or "/draftxi/" in hub.url or "/moneylog/" in hub.url or "/novel/" in hub.url or "/cafe/" in hub.url or "/medical-archive/" in hub.url:
                await hub.goto(HUB, wait_until="domcontentloaded")
            else:
                # 상세 닫기
                try:
                    await hub.click("[data-close-drawer]", timeout=2000)
                except Exception:
                    await hub.keyboard.press("Escape")
        except Exception:
            pass
    results[aid] = rec
    return rec


async def main():
    i0, i1 = int(sys.argv[1]), int(sys.argv[2])
    os.makedirs(OUT, exist_ok=True)
    results = load_res()
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 390, "height": 844}, locale="ko-KR",
                                  device_scale_factor=2, is_mobile=True, has_touch=True)
        hub = await ctx.new_page()
        await hub.goto(HUB, wait_until="domcontentloaded")
        await hub.wait_for_timeout(1500)
        for idx, it in enumerate(ITEMS[i0:i1], start=i0):
            rec = await scan_one(ctx, hub, idx + 1, it, results)
            log(json.dumps(rec, ensure_ascii=False)[:400])
            json.dump(results, open(RES, "w"), ensure_ascii=False, indent=1)
        await b.close()


asyncio.run(main())
