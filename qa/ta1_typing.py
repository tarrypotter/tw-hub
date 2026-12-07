import asyncio, json, threading, functools, http.server, socketserver, os
from playwright.async_api import async_playwright

ROOT = "/workspace/tw-hub"
PORT = 8796
SHOTS = os.path.join(ROOT, "qa", "shots", "ta")
os.makedirs(SHOTS, exist_ok=True)

class S(socketserver.TCPServer):
    allow_reuse_address = True

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

def serve():
    with S(("127.0.0.1", PORT), functools.partial(Q, directory=ROOT)) as h:
        h.serve_forever()

IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"
BASE = f"http://127.0.0.1:{PORT}/type-arena/"

async def measure(pg):
    """입력 → 화면(prompt) 반영까지 ms"""
    return await pg.evaluate("""async () => {
      const f = document.getElementById('typed');
      const p = document.getElementById('prompt');
      const before = p.textContent;
      let t0 = performance.now(), t1 = 0;
      const mo = new MutationObserver(() => { if (!t1) t1 = performance.now(); });
      mo.observe(p, { subtree: true, childList: true, characterData: true });
      const ch = (document.querySelector('#prompt .rest') || {}).textContent || 'a';
      f.value = f.value + ch.slice(0, 1);
      f.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 120));
      mo.disconnect();
      return { ms: t1 ? Math.round((t1 - t0) * 100) / 100 : -1, before: before.slice(0, 24), after: p.textContent.slice(0, 24) };
    }""")

async def run_mode(pg, name, out, file=None):
    path = f"{BASE}games/{file or name}.html?pack=short&level=easy&auto=1&debug=1"
    errs = []
    pg.on("pageerror", lambda e: errs.append("pageerror:" + str(e)[:160]))
    pg.on("console", lambda m: errs.append("console:" + m.text[:160]) if m.type == "error" else None)
    await pg.goto(path, wait_until="load")
    await pg.wait_for_timeout(1400)
    d = {}
    d["overlay_hidden"] = not await pg.is_visible("#startOverlay")
    d["debug_badge"] = await pg.is_visible("#taDebug")
    # 입력칸 클릭 → 포커스
    await pg.click("#typed")
    await pg.wait_for_timeout(150)
    d["active_element"] = await pg.evaluate("document.activeElement && document.activeElement.id")
    # 실제 키 입력 — 화면에 뜬 목표 텍스트를 그대로 친다
    target = await pg.evaluate("""() => {
      const t = window.__TA_TARGET || '';
      if (t) return String(t).split('|')[0];
      return document.querySelector('#prompt').textContent.replace(/\\s+/g,'');
    }""")
    d["target"] = target[:12]
    if target:
        await pg.keyboard.type(target[0])
        await pg.wait_for_timeout(200)
    d["typed_value"] = await pg.input_value("#typed")
    d["input_events"] = await pg.evaluate("window.__TA_INPUTS||0")
    d["prompt_done"] = await pg.evaluate("(document.querySelector('#prompt .done')||{}).textContent||''")
    # 반영 지연: 목표 첫 두 글자를 넣고 prompt 변화까지의 시간
    d["ms"] = await pg.evaluate("""async () => {
      const f = document.getElementById('typed');
      const p = document.getElementById('prompt');
      const full = p.textContent.replace(/\\s+/g,'').slice(0,2);
      let t0 = performance.now(), t1 = 0;
      const mo = new MutationObserver(() => { if (!t1) t1 = performance.now(); });
      mo.observe(p, { subtree: true, childList: true, characterData: true });
      f.value = full;
      f.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 150));
      mo.disconnect();
      return Math.round((t1 ? t1 - t0 : -1) * 100) / 100;
    }""")
    # 백스페이스
    await pg.keyboard.press("Backspace")
    d["value_after_backspace"] = await pg.input_value("#typed")
    # 한글 조합 흉내 (composition + insertText)
    await pg.evaluate("""() => {
      const f = document.getElementById('typed'); f.value='';
      f.dispatchEvent(new CompositionEvent('compositionstart', {bubbles:true}));
      f.value='한';
      f.dispatchEvent(new InputEvent('input', {bubbles:true, isComposing:true, data:'한'}));
      f.dispatchEvent(new CompositionEvent('compositionend', {bubbles:true, data:'한'}));
    }""")
    await pg.wait_for_timeout(200)
    d["after_composition"] = await pg.input_value("#typed")
    d["errors"] = errs[:5]
    out[name] = d
    await pg.screenshot(path=f"{SHOTS}/{name}_390.png")

async def main():
    threading.Thread(target=serve, daemon=True).start()
    await asyncio.sleep(.6)
    out = {}
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 390, "height": 844}, locale="ko-KR",
                                  user_agent=IOS, is_mobile=True, has_touch=True,
                                  device_scale_factor=2, service_workers="block")
        pg = await ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append("pageerror:" + str(e)[:160]))
        pg.on("console", lambda m: errs.append("console:" + m.text[:160]) if m.type == "error" else None)

        # 3단계 선택 흐름
        await pg.goto(BASE, wait_until="load")
        await pg.wait_for_timeout(900)
        out["step1_modes"] = await pg.locator("[data-mode]").count()
        await pg.screenshot(path=f"{SHOTS}/00_step1_390.png")
        await pg.click('[data-mode="typerace"]')
        await pg.wait_for_timeout(400)
        out["step2_packs"] = await pg.eval_on_selector_all("[data-pack]", "e=>e.map(x=>x.dataset.pack)")
        out["step2_counts"] = await pg.eval_on_selector_all("[data-pack] .cnt", "e=>e.map(x=>x.textContent)")
        await pg.screenshot(path=f"{SHOTS}/01_step2_390.png")
        await pg.click('[data-pack="short"]')
        await pg.wait_for_timeout(400)
        out["step3_levels"] = await pg.eval_on_selector_all("[data-level]", "e=>e.map(x=>x.dataset.level)")
        await pg.screenshot(path=f"{SHOTS}/02_step3_390.png")
        await pg.click('[data-level="easy"]')
        await pg.click("#startBtn")
        await pg.wait_for_timeout(1600)
        out["start_url"] = pg.url
        out["race_autostart_overlay_hidden"] = not await pg.is_visible("#startOverlay")
        await pg.screenshot(path=f"{SHOTS}/03_race_start_390.png")
        await ctx.close()

        # 각 모드 입력 테스트(새 컨텍스트로 콘솔 분리)
        for name in ("typerace", "typetaxi", "typedefense"):
            ctx2 = await b.new_context(viewport={"width": 390, "height": 844}, locale="ko-KR",
                                       user_agent=IOS, is_mobile=True, has_touch=True,
                                       device_scale_factor=2, service_workers="block")
            pg2 = await ctx2.new_page()
            await run_mode(pg2, name, out)
            # 키보드가 올라온 상태(뷰포트 축소): 입력칸이 화면 안에 있는지
            await pg2.set_viewport_size({"width": 390, "height": 500})
            await pg2.wait_for_timeout(500)
            out[name]["kb_input_bottom"] = await pg2.eval_on_selector("#typed", "e=>Math.round(e.getBoundingClientRect().bottom)")
            out[name]["kb_viewport"] = 500
            await pg2.screenshot(path=f"{SHOTS}/{name}_keyboard_390.png")
            await ctx2.close()

        # 360 폭
        ctx3 = await b.new_context(viewport={"width": 360, "height": 780}, locale="ko-KR",
                                   user_agent=IOS, is_mobile=True, has_touch=True,
                                   device_scale_factor=2, service_workers="block")
        pg3 = await ctx3.new_page()
        try:
            await run_mode(pg3, "typerace_360", out, file="typerace")
        except Exception as e:
            out["typerace_360"] = {"error": str(e)[:120], "url": pg3.url,
                                   "typed": await pg3.locator("#typed").count()}
        try:
            await pg3.screenshot(path=f"{SHOTS}/typerace_360.png")
        except Exception:
            pass
        await ctx3.close()

        out["errors"] = errs[:8]
        await b.close()
    print(json.dumps(out, ensure_ascii=False, indent=1))

asyncio.run(main())
