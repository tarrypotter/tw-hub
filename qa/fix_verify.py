"""허브 + 뷰어 23개 앱 최종 검증 (라이브, 390x844)."""
import asyncio, json, os
from playwright.async_api import async_playwright

HUB = "https://tarrypotter.github.io/tw-hub/"
OUT = "/workspace/tw-hub/qa/shots/v2/fix"
RES = "/workspace/tw-hub/qa/fix_verify.json"
ITEMS = json.load(open("/workspace/tw-hub/catalog.json"))["items"]
BUF = {"err": [], "net": [], "fail": []}
IN_APP_EXPECTED = {"albalog", "draftxi", "moneylog", "novel", "cafe", "medical", "medical-archive",
                   "burger", "notes", "voice", "qt", "bma", "nexus", "serviq", "gag", "orbitone", "typearena"}


async def main():
    os.makedirs(OUT, exist_ok=True)
    out = {"apps": {}, "hub": {}}
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 390, "height": 844}, locale="ko-KR", is_mobile=True, has_touch=True,
                                  device_scale_factor=2, accept_downloads=True)
        pg = await ctx.new_page()
        pg.on("console", lambda m: BUF["err"].append(m.text[:260]) if m.type == "error" else None)
        pg.on("pageerror", lambda e: BUF["err"].append("pageerror: " + str(e)[:260]))
        pg.on("response", lambda r: BUF["net"].append(f"{r.status} {r.url}") if r.status >= 400 else None)
        pg.on("requestfailed", lambda r: BUF["fail"].append(f"{r.failure} {r.url}") if "ERR_ABORTED" not in str(r.failure) else None)

        async def newhub():
            await pg.goto(HUB, wait_until="load")
            await pg.wait_for_timeout(1200)
            if await pg.is_visible("#onboard"):
                await pg.click("[data-onboard-skip]"); await pg.wait_for_timeout(300)

        # ---------- 허브 자체 ----------
        BUF["err"].clear(); BUF["net"].clear()
        await newhub()
        out["hub"]["home_order_first"] = await pg.evaluate("()=>[...document.querySelectorAll('#screen-home > *')].filter(e=>e.offsetParent).map(e=>e.id||e.className).slice(0,9)")
        out["hub"]["home_scroll"] = await pg.evaluate("()=>document.querySelector('#screen-home').scrollHeight")
        out["hub"]["hero"] = await pg.evaluate("()=>{const h=document.querySelector('.home-hi').getBoundingClientRect();const s=document.querySelector('.home-search').getBoundingClientRect();return {hi_top:Math.round(h.top), search_top:Math.round(s.top)}}")
        out["hub"]["has_home_me"] = await pg.evaluate("()=>!!document.querySelector('#screen-home #homeMeBlock')")
        out["hub"]["coin_chip"] = (await pg.inner_text("#coinChip")).replace("\n", " ")
        await pg.screenshot(path=f"{OUT}/hub_home_first_visit.png")
        # 기록이 있는 상태
        await pg.evaluate("""()=>{const s=JSON.parse(localStorage.getItem('twhub.v1'));s.recent=['cafe','orbitone','typearena'];s.ever=['cafe','orbitone','typearena'];s.settings.checklistDone=false;localStorage.setItem('twhub.v1',JSON.stringify(s));}""")
        await pg.reload(wait_until="load"); await pg.wait_for_timeout(1200)
        out["hub"]["home_order_with_recent"] = await pg.evaluate("()=>[...document.querySelectorAll('#screen-home > *')].filter(e=>e.offsetParent).map(e=>e.id||e.className).slice(0,9)")
        await pg.screenshot(path=f"{OUT}/hub_home_with_recent.png")
        # 화면들 콘솔 확인
        for name, shot in [("works", "hub_works.png"), ("me", "hub_me.png"), ("quests", "hub_quests.png"), ("ranking", "hub_ranking.png")]:
            await pg.goto(HUB + "#/" + name, wait_until="load"); await pg.wait_for_timeout(900)
            await pg.screenshot(path=f"{OUT}/{shot}", full_page=(name == "me"))
            if name == "me":
                out["hub"]["me_records"] = await pg.evaluate("()=>!!document.querySelector('#meBody .me-rec .lvl-card')")
                out["hub"]["me_price"] = await pg.evaluate("()=>[...document.querySelectorAll('#meBody .price-row')].map(e=>e.innerText.replace(/\\n/g,' '))")
            if name == "quests":
                out["hub"]["quests_coin_bar"] = await pg.inner_text(".coin-bar") if await pg.is_visible(".coin-bar") else None
        out["hub"]["console_errors"] = list(dict.fromkeys(BUF["err"]))[:8]
        out["hub"]["net_bad"] = list(dict.fromkeys(BUF["net"]))[:8]

        # ---------- 뷰어 23개 ----------
        await newhub()
        for idx, it in enumerate(ITEMS, start=1):
            aid = it["id"]
            rec = {"idx": idx, "name": it["name"], "url": it["url"], "free": bool(it.get("free"))}
            BUF["err"].clear(); BUF["net"].clear(); BUF["fail"].clear()
            try:
                await pg.goto(HUB + "#/works", wait_until="load"); await pg.wait_for_timeout(700)
                await pg.click(f'.card-open[data-open="{aid}"]'); await pg.wait_for_timeout(400)
                rec["unlock"] = await pg.inner_text(f'[data-unlock="{aid}"]')
                rec["launch_href"] = await pg.get_attribute(f'[data-launch="{aid}"]', "href")
                await pg.click(f'[data-launch="{aid}"]'); await pg.wait_for_timeout(4000)
                rec["hash"] = pg.url.split("#")[-1]
                rec["state"] = await pg.inner_text("#vwState")
                rec["dot"] = await pg.get_attribute("#vwDot", "data-s")
                rec["fallback"] = await pg.is_visible("#vwFallback")
                rec["bar_name"] = await pg.inner_text("#vwName")
                rec["close_box"] = await pg.evaluate("()=>{const r=document.querySelector('.vw-close').getBoundingClientRect();return [Math.round(r.width),Math.round(r.height)]}")
                rec["close_label"] = await pg.get_attribute(".vw-close:not([hidden])", "aria-label")
                rec["overflow"] = await pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")
                rec["frame_src"] = await pg.get_attribute("#vwFrame", "src")
                rec["new_href"] = await pg.get_attribute("#vwNew", "href")
                src = (rec.get("frame_src") or "").split("?")[0]
                frames = [f for f in pg.frames if f != pg.main_frame and f.url.split("?")[0] == src]
                rec["in_app_close"] = None
                if frames and not rec["fallback"]:
                    try:
                        rec["in_app_close"] = await frames[-1].evaluate("()=>{const b=document.querySelector('.twhub-back'); if(!b) return null; const r=b.getBoundingClientRect(); return [b.getAttribute('aria-label'), Math.round(r.width), Math.round(r.height), Math.round(r.top)];}")
                    except Exception as e:
                        rec["in_app_err"] = str(e)[:100]
                rec["frame_body_len"] = None
                if frames:
                    try:
                        rec["frame_body_len"] = await frames[-1].evaluate("document.body?document.body.innerText.trim().length:0")
                    except Exception:
                        pass
                await pg.screenshot(path=f"{OUT}/{idx:02d}_{aid}_viewer.png")
                # 닫기: 앱 안 버튼이 있으면 그것부터, 없으면 바의 X
                closed_by = "bar"
                if rec["in_app_close"]:
                    try:
                        await frames[-1].click(".twhub-back", timeout=5000)
                        closed_by = "in_app"
                    except Exception:
                        closed_by = "bar_fallback"
                if closed_by != "in_app":
                    await pg.click(".vw-fb-close" if rec["fallback"] else ".vw-close")
                await pg.wait_for_timeout(800)
                rec["closed_by"] = closed_by
                rec["after_hash"] = pg.url.split("#")[-1]
                rec["viewer_hidden"] = not await pg.is_visible("#viewer")
                rec["works_visible"] = await pg.is_visible("#screen-works")
                if idx <= 3: await pg.screenshot(path=f"{OUT}/{idx:02d}_{aid}_after_close.png")
                rec["console_errors"] = list(dict.fromkeys(BUF["err"]))[:8]
                rec["net_bad"] = list(dict.fromkeys(BUF["net"]))[:10]
            except Exception as e:
                rec["error"] = f"{type(e).__name__}: {str(e)[:250]}"
                try: await pg.screenshot(path=f"{OUT}/{idx:02d}_{aid}_viewer.png")
                except Exception: pass
            out["apps"][aid] = rec
            json.dump(out, open(RES, "w"), ensure_ascii=False, indent=1)
            print(json.dumps({k: rec.get(k) for k in ("idx", "name", "state", "fallback", "closed_by", "after_hash", "works_visible", "in_app_close", "console_errors", "net_bad", "error")}, ensure_ascii=False), flush=True)
        # hub 자체 마지막 재확인
        BUF["err"].clear(); BUF["net"].clear()
        for name in ["home", "works", "me", "quests", "ranking", "about"]:
            await pg.goto(HUB + "#/" + name, wait_until="load"); await pg.wait_for_timeout(700)
        await pg.goto(HUB + "#/works", wait_until="load"); await pg.wait_for_timeout(700)
        await pg.click('.card-open[data-open="cafe"]'); await pg.wait_for_timeout(500)
        await pg.click(".d-close"); await pg.wait_for_timeout(300)
        out["hub"]["final_console_errors"] = list(dict.fromkeys(BUF["err"]))[:8]
        out["hub"]["final_net_bad"] = list(dict.fromkeys(BUF["net"]))[:8]
        json.dump(out, open(RES, "w"), ensure_ascii=False, indent=1)
        await b.close()


asyncio.run(main())
