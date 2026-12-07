"""허브 뷰어로 카탈로그 23개 앱을 열어 상태를 수집한다 (라이브)."""
import asyncio, json, os, sys
from playwright.async_api import async_playwright

HUB = "https://tarrypotter.github.io/tw-hub/"
OUT = "/workspace/tw-hub/qa/shots/v2/fix"
RES = "/workspace/tw-hub/qa/fix_results.json"
ITEMS = json.load(open("/workspace/tw-hub/catalog.json"))["items"]

BUF = {"err": [], "net": [], "fail": []}


def load_res():
    if os.path.exists(RES):
        try:
            return json.load(open(RES))
        except Exception:
            return {}
    return {}


async def scan_one(ctx, hub, idx, it, results):
    aid = it["id"]
    rec = {"idx": idx, "id": aid, "name": it["name"], "url": it["url"], "cat": it["cat"], "free": bool(it.get("free"))}
    BUF["err"].clear(); BUF["net"].clear(); BUF["fail"].clear()
    try:
        if await hub.is_visible("#onboard"):
            await hub.click("[data-onboard-skip]", timeout=3000)
            await hub.wait_for_timeout(300)
        await hub.goto(HUB + "#/works", wait_until="load")
        await hub.wait_for_timeout(800)
        await hub.click(f'.card-open[data-open="{aid}"]')
        await hub.wait_for_timeout(450)
        rec["unlock_label"] = await hub.inner_text(f'[data-unlock="{aid}"]')
        rec["drawer_launch_href"] = await hub.get_attribute(f'[data-launch="{aid}"]', "href")
        await hub.click(f'[data-launch="{aid}"]')
        await hub.wait_for_timeout(3600)
        rec["hash"] = hub.url.split("#")[-1]
        rec["viewer_visible"] = await hub.is_visible("#viewer")
        rec["bar_name"] = await hub.inner_text("#vwName")
        rec["state"] = await hub.inner_text("#vwState")
        rec["dot"] = await hub.get_attribute("#vwDot", "data-s")
        rec["frame_src"] = await hub.get_attribute("#vwFrame", "src")
        rec["fallback"] = await hub.is_visible("#vwFallback")
        rec["new_href"] = await hub.get_attribute("#vwNew", "href")
        rec["overflow"] = await hub.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        rec["bar_box"] = await hub.evaluate("()=>{const r=document.querySelector('.vw-close').getBoundingClientRect();return [Math.round(r.width),Math.round(r.height)]}")
        frames = [f for f in hub.frames if f != hub.main_frame]
        rec["frame_count"] = len(frames)
        if frames:
            f = frames[-1]
            try:
                rec["frame_body_len"] = await f.evaluate("document.body ? document.body.innerText.trim().length : 0")
                rec["in_app_close"] = await f.evaluate("()=>{const b=document.querySelector('.twhub-back'); if(!b) return null; const r=b.getBoundingClientRect(); return [b.getAttribute('aria-label'), Math.round(r.width), Math.round(r.height)];}")
            except Exception as e:
                rec["frame_read_error"] = str(e)[:120]
        shot = f"{OUT}/{idx:02d}_{aid}_viewer.png"
        await hub.screenshot(path=shot)
        rec["shot"] = shot
        await hub.click(".vw-fb-close" if rec["fallback"] else ".vw-close")
        await hub.wait_for_timeout(700)
        rec["after_close_hash"] = hub.url.split("#")[-1]
        rec["works_visible"] = await hub.is_visible("#screen-works")
        rec["console_errors"] = list(dict.fromkeys(BUF["err"]))[:10]
        rec["net_bad"] = list(dict.fromkeys(BUF["net"]))[:12]
        rec["req_failed"] = list(dict.fromkeys(BUF["fail"]))[:6]
    except Exception as e:
        rec["error"] = f"{type(e).__name__}: {str(e)[:300]}"
        try:
            shot = f"{OUT}/{idx:02d}_{aid}_viewer.png"
            await hub.screenshot(path=shot); rec["shot"] = shot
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
        ctx = await b.new_context(viewport={"width": 390, "height": 844}, locale="ko-KR", is_mobile=True, has_touch=True, device_scale_factor=2)
        hub = await ctx.new_page()
        hub.on("console", lambda m: BUF["err"].append(m.text[:260]) if m.type == "error" else None)
        hub.on("pageerror", lambda e: BUF["err"].append("pageerror: " + str(e)[:260]))
        hub.on("response", lambda r: BUF["net"].append(f"{r.status} {r.url}") if r.status >= 400 else None)
        hub.on("requestfailed", lambda r: BUF["fail"].append(f"{r.failure} {r.url}") if "ERR_ABORTED" not in str(r.failure) else None)
        await hub.goto(HUB, wait_until="load")
        await hub.wait_for_timeout(1200)
        for idx, it in enumerate(ITEMS[i0:i1], start=i0):
            rec = await scan_one(ctx, hub, idx + 1, it, results)
            print(json.dumps({k: rec.get(k) for k in ("idx", "id", "state", "fallback", "overflow", "console_errors", "net_bad", "after_close_hash", "works_visible", "in_app_close", "error")}, ensure_ascii=False), flush=True)
            json.dump(results, open(RES, "w"), ensure_ascii=False, indent=1)
        await b.close()


asyncio.run(main())
