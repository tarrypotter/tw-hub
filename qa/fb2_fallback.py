import asyncio, json, threading, functools, http.server, socketserver, os, re, shutil
from playwright.async_api import async_playwright

ROOT = "/workspace/tw-hub"
TMP = "/tmp/twhub-empty"
PORT = 8792
PORT2 = 8793

class S(socketserver.TCPServer):
    allow_reuse_address = True

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

def serve(port, root):
    with S(("127.0.0.1", port), functools.partial(Q, directory=root)) as h:
        h.serve_forever()

SHOTS = os.path.join(ROOT, "qa", "shots", "fb")
os.makedirs(SHOTS, exist_ok=True)

async def main():
    threading.Thread(target=serve, args=(PORT, ROOT), daemon=True).start()
    # 폴백까지 비었을 때(자리표시) 경로 확인용 사본 — 배포본은 건드리지 않는다
    shutil.rmtree(TMP, ignore_errors=True)
    os.makedirs(TMP)
    for n in ("index.html", "sw.js", "catalog.json", "manifest.json"):
        shutil.copy(os.path.join(ROOT, n), TMP)
    for d in ("assets", "wasm"):
        shutil.copytree(os.path.join(ROOT, d), os.path.join(TMP, d))
    p = os.path.join(TMP, "assets", "app.js")
    src = open(p, encoding="utf-8").read()
    src2 = re.sub(r'(const FALLBACK_CATALOG = \{)("format":"tw-hub-catalog".*?\}\]\};)',
                  r'\1"format":"tw-hub-catalog","items":[]};', src, count=1, flags=re.S)
    assert src2 != src, "could not empty fallback in copy"
    open(p, "w", encoding="utf-8").write(src2)
    threading.Thread(target=serve, args=(PORT2, TMP), daemon=True).start()
    await asyncio.sleep(.6)

    out = {}
    async with async_playwright() as p:
        b = await p.chromium.launch()

        # ---- 1) 카탈로그 차단: 내장 폴백으로 23개 + 배지
        ctx = await b.new_context(viewport={"width": 390, "height": 844}, locale="ko-KR",
                                  is_mobile=True, has_touch=True, device_scale_factor=2,
                                  service_workers="block")
        pg = await ctx.new_page()
        errs, logs = [], []
        pg.on("console", lambda m: logs.append(m.type + ": " + m.text[:220]))
        pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)[:300]))
        await pg.route("**/catalog.json*", lambda r: r.abort())
        await pg.goto(f"http://127.0.0.1:{PORT}/#/works", wait_until="load")
        await pg.wait_for_timeout(3000)
        if await pg.is_visible("#onboard"):
            await pg.click("[data-onboard-skip]"); await pg.wait_for_timeout(300)
        out["blocked_count"] = await pg.inner_text("#count")
        out["blocked_cards"] = await pg.locator(".card").count()
        out["badge_visible"] = await pg.is_visible("#catalogState")
        out["badge_text"] = (await pg.inner_text("#catalogState")).replace("\n", " ") if out["badge_visible"] else ""
        out["badge_title"] = await pg.get_attribute("#catalogState", "title") if out["badge_visible"] else ""
        await pg.screenshot(path=f"{SHOTS}/01_fallback_works_390.png")
        # 검색: 초성
        await pg.fill("#q", "ㅇㅂㄹㄱ")
        await pg.wait_for_timeout(500)
        out["search_chosung"] = await pg.inner_text("#count")
        out["search_names"] = await pg.eval_on_selector_all(".card-title", "e=>e.map(x=>x.textContent)")
        await pg.fill("#q", "")
        await pg.wait_for_timeout(300)
        # 분류: 게임
        await pg.click('[data-cat="game"]')
        await pg.wait_for_timeout(500)
        out["cat_game"] = await pg.inner_text("#count")
        await pg.click('[data-cat="all"]')
        await pg.wait_for_timeout(300)
        # 퀘스트 추천 카드
        await pg.evaluate("location.hash='#/quests'")
        await pg.wait_for_timeout(700)
        out["pick_visible"] = await pg.is_visible("text=오늘의 추천 앱")
        out["pick_card"] = (await pg.inner_text(".att-card:has-text('오늘의 추천 앱')")).replace("\n", " ") if out["pick_visible"] else ""
        out["quest_cat_note"] = await pg.is_visible("#questCatalogNote")
        await pg.screenshot(path=f"{SHOTS}/02_fallback_quests_390.png")
        # 로그에 원인이 남았는지
        out["console_errors"] = [l for l in logs if l.startswith("error:")][:4]
        out["console_warns"] = [l for l in logs if l.startswith("warning:")][:4]

        # ---- 2) 차단 해제 후 다시 불러오기
        await pg.evaluate("location.hash='#/works'")
        await pg.wait_for_timeout(400)
        await pg.unroute("**/catalog.json*")
        await pg.click("#catalogState [data-reload='retry']")
        await pg.wait_for_timeout(2500)
        out["recovered_count"] = await pg.inner_text("#count")
        out["recovered_badge_hidden"] = await pg.is_hidden("#catalogState")
        out["recovered_cards"] = await pg.locator(".card").count()
        await pg.screenshot(path=f"{SHOTS}/03_recovered_works_390.png")
        await ctx.close()

        # ---- 3) wasm까지 차단
        ctx2 = await b.new_context(viewport={"width": 390, "height": 844}, locale="ko-KR",
                                   is_mobile=True, has_touch=True, device_scale_factor=2,
                                   service_workers="block")
        pg2 = await ctx2.new_page()
        e2 = []
        pg2.on("pageerror", lambda e: e2.append(str(e)[:200]))
        await pg2.route("**/twhub_engine.wasm*", lambda r: r.abort())
        await pg2.goto(f"http://127.0.0.1:{PORT}/#/works", wait_until="load")
        await pg2.wait_for_timeout(3000)
        if await pg2.is_visible("#onboard"):
            await pg2.click("[data-onboard-skip]"); await pg2.wait_for_timeout(300)
        out["nowasm_cards"] = await pg2.locator(".card").count()
        out["nowasm_engine"] = (await pg2.inner_text("#engineLine")).replace("\n", " ")
        await pg2.fill("#q", "알바")
        await pg2.wait_for_timeout(500)
        out["nowasm_search"] = await pg2.inner_text("#count")
        await pg2.screenshot(path=f"{SHOTS}/04_nowasm_390.png")
        out["nowasm_errors"] = e2[:3]
        await ctx2.close()

        # ---- 4) 폴백도 비었을 때: 추천 칸 자리표시
        ctx3 = await b.new_context(viewport={"width": 390, "height": 844}, locale="ko-KR",
                                   is_mobile=True, has_touch=True, service_workers="block")
        pg3 = await ctx3.new_page()
        await pg3.route("**/catalog.json*", lambda r: r.abort())
        await pg3.goto(f"http://127.0.0.1:{PORT2}/#/quests", wait_until="load")
        await pg3.wait_for_timeout(2500)
        if await pg3.is_visible("#onboard"):
            await pg3.click("[data-onboard-skip]"); await pg3.wait_for_timeout(300)
        out["empty_pick_placeholder"] = await pg3.is_visible(".att-pick")
        out["empty_pick_text"] = (await pg3.inner_text(".att-pick")).replace("\n", " ") if out["empty_pick_placeholder"] else ""
        await pg3.screenshot(path=f"{SHOTS}/05_empty_placeholder_390.png")
        await ctx3.close()
        await b.close()

    print(json.dumps(out, ensure_ascii=False, indent=1))

asyncio.run(main())
