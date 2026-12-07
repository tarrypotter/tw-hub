"""TYPE ARENA · ORBIT ONE 실제 동작 검증 (라이브, 390x844)."""
import asyncio, json
from playwright.async_api import async_playwright

OUT = "/workspace/tw-hub/qa/shots/v2/fix"
ARENA = "https://tarrypotter.github.io/type-arena/"
ORBIT = "https://tarrypotter.github.io/orbit/"
BUF = {"err": [], "net": []}


async def visible_frame(pg):
    for f in pg.frames:
        if f == pg.main_frame:
            continue
        try:
            if await f.evaluate("()=>!!document.querySelector('#typed') || document.body.innerText.trim().length>0"):
                el = await f.frame_element()
                visible = await el.evaluate("e=>{const r=e.getBoundingClientRect(); return r.width>0 && getComputedStyle(e).display!=='none'}")
                if visible:
                    return f
        except Exception:
            continue
    return None


async def fill_prompt(f, timeout_rounds=400, wait=45):
    for _ in range(timeout_rounds):
        txt = await f.evaluate("()=>{const p=document.querySelector('#prompt'); return p?p.innerText.replace(/\\n/g,' ').trim():''}")
        if not txt:
            return False
        await f.fill("#typed", txt)
        await asyncio.sleep(wait / 1000)
    return True


async def wait_overlay(f, secs):
    for _ in range(int(secs * 4)):
        try:
            done = await f.evaluate("()=>{const o=document.querySelector('#resultOverlay'); return !!(o && !o.hidden)}")
            if done:
                return True
        except Exception:
            return False
        await asyncio.sleep(0.25)
    return False


async def run_arena(ctx, out):
    pg = await ctx.new_page()
    pg.on("console", lambda m: BUF["err"].append(m.text[:200]) if m.type == "error" else None)
    pg.on("pageerror", lambda e: BUF["err"].append("pageerror: " + str(e)[:200]))
    pg.on("response", lambda r: BUF["net"].append(f"{r.status} {r.url}") if r.status >= 400 else None)
    await pg.goto(ARENA, wait_until="load"); await pg.wait_for_timeout(1500)
    out["arena_title"] = await pg.title()
    for mode, shot in [("typerace", "arena_typerace"), ("typetaxi", "arena_typetaxi"), ("typedefense", "arena_typedefense")]:
        info = {}
        try:
            await pg.click(f'[data-mode="{mode}"]')
            await pg.wait_for_timeout(1200)
            f = await visible_frame(pg)
            info["frame"] = f.url if f else None
            if not f:
                info["error"] = "no visible frame"; out[mode] = info; continue
            await f.click("#startBtn")
            await pg.wait_for_timeout(800)
            info["started"] = await f.evaluate("()=>{const t=document.querySelector('#typed'); return t? !t.disabled : null}")
            target = await f.evaluate("()=>{const p=document.querySelector('#prompt'); return p?p.innerText.replace(/\\n/g,' ').trim():''}")
            info["prompt"] = target[:40]
            if target:
                await f.click("#typed")
                await pg.keyboard.type(target[:3])
                await pg.wait_for_timeout(500)
                info["typed"] = await f.evaluate("()=>document.querySelector('#typed').value")
                info["combo_or_score"] = await f.evaluate("()=>{const s=document.querySelector('#score,#combo'); return s?s.innerText:null}")
            await pg.screenshot(path=f"{OUT}/{shot}.png")
        except Exception as e:
            info["error"] = str(e)[:200]
        out[mode] = info

    # 레이스 완주 → 기록 저장
    try:
        await pg.click('[data-mode="typerace"]'); await pg.wait_for_timeout(900)
        f = await visible_frame(pg)
        if await f.is_visible("#startBtn"):
            await f.click("#startBtn")
        await pg.wait_for_timeout(500)
        done = await wait_overlay(f, 3)
        rounds = 0
        while not done and rounds < 200:
            txt = await f.evaluate("()=>{const p=document.querySelector('#prompt'); return p?p.innerText.replace(/\\n/g,' ').trim():''}")
            if not txt:
                break
            await f.fill("#typed", txt)
            rounds += 1
            await asyncio.sleep(0.04)
            done = await f.evaluate("()=>{const o=document.querySelector('#resultOverlay'); return !!(o && !o.hidden)}")
        rec = await f.evaluate("()=>{const o=document.querySelector('#resultOverlay'); const keys={}; for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i); if(k.includes('typing.race')) keys[k]=localStorage.getItem(k);} return {overlay: o&&!o.hidden, title: document.querySelector('#resultTitle')?.innerText, sub: document.querySelector('#resultSub')?.innerText, best: document.querySelector('#bestLine')?.innerText, keys}}")
        rec["rounds"] = rounds
        out["race_finish"] = rec
        await pg.screenshot(path=f"{OUT}/arena_race_finish.png")
        # 기록 패널
        await pg.click("[data-act='records']"); await pg.wait_for_timeout(600)
        out["race_records_panel"] = (await pg.inner_text("#panel")).replace("\n", " | ")[:200]
        await pg.screenshot(path=f"{OUT}/arena_records_panel.png")
        await pg.click("[data-close]"); await pg.wait_for_timeout(300)
    except Exception as e:
        out["race_finish_error"] = str(e)[:200]

    # 택시 완주 → 기록 저장
    try:
        await pg.click('[data-mode="typetaxi"]'); await pg.wait_for_timeout(900)
        f = await visible_frame(pg)
        if await f.is_visible("#startBtn"):
            await f.click("#startBtn")
        await pg.wait_for_timeout(600)
        rounds = 0
        done = await wait_overlay(f, 2)
        while not done and rounds < 300:
            txt = await f.evaluate("()=>{const p=document.querySelector('#prompt'); return p?p.innerText.replace(/\\n/g,' ').trim():''}")
            if not txt:
                break
            await f.fill("#typed", txt)
            rounds += 1
            await asyncio.sleep(0.03)
            done = await f.evaluate("()=>{const o=document.querySelector('#resultOverlay'); return !!(o && !o.hidden)}")
        out["taxi_finish"] = await f.evaluate("()=>{const o=document.querySelector('#resultOverlay'); const keys={}; for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i); if(k.includes('typing.taxi')) keys[k]=localStorage.getItem(k);} return {overlay:o&&!o.hidden, sub:document.querySelector('#resultSub')?.innerText, best:document.querySelector('#bestLine')?.innerText, keys}}")
        out["taxi_finish"]["rounds"] = rounds
        await pg.screenshot(path=f"{OUT}/arena_taxi_finish.png")
    except Exception as e:
        out["taxi_finish_error"] = str(e)[:200]

    # 디펜스: 게임오버까지 → 기록 저장
    try:
        await pg.click('[data-mode="typedefense"]'); await pg.wait_for_timeout(900)
        f = await visible_frame(pg)
        if await f.is_visible("#startBtn"):
            await f.click("#startBtn")
        await pg.wait_for_timeout(600)
        rounds = 0
        while rounds < 30:
            txt = await f.evaluate("()=>{const p=document.querySelector('#prompt'); return p?p.innerText.replace(/\\n/g,' ').trim():''}")
            if txt:
                await f.fill("#typed", txt)
            rounds += 1
            await asyncio.sleep(0.12)
        done = await wait_overlay(f, 100)
        out["defense_finish"] = await f.evaluate("()=>{const o=document.querySelector('#resultOverlay'); const keys={}; for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i); if(k.includes('typing.defense')) keys[k]=localStorage.getItem(k);} return {overlay:o&&!o.hidden, title:document.querySelector('#resultTitle')?.innerText, sub:document.querySelector('#resultSub')?.innerText, best:document.querySelector('#bestLine')?.innerText, keys}}")
        out["defense_finish"]["rounds"] = rounds
        await pg.screenshot(path=f"{OUT}/arena_defense_finish.png")
    except Exception as e:
        out["defense_finish_error"] = str(e)[:200]

    # 오프라인 재방문
    await ctx.set_offline(True)
    try:
        await pg.goto(ARENA, wait_until="domcontentloaded", timeout=15000)
    except Exception as e:
        out["arena_offline_nav"] = str(e)[:120]
    await pg.wait_for_timeout(1800)
    out["arena_offline"] = {"title": await pg.title(), "modes": await pg.eval_on_selector_all("[data-mode]", "e=>e.length")}
    await pg.screenshot(path=f"{OUT}/arena_offline.png")
    await ctx.set_offline(False)
    await pg.close()


async def run_orbit(ctx, out):
    pg = await ctx.new_page()
    pg.on("console", lambda m: BUF["err"].append("[orbit] " + m.text[:200]) if m.type == "error" else None)
    pg.on("pageerror", lambda e: BUF["err"].append("[orbit] pageerror: " + str(e)[:200]))
    pg.on("response", lambda r: BUF["net"].append(f"{r.status} {r.url}") if r.status >= 400 else None)
    await pg.goto(ORBIT, wait_until="load"); await pg.wait_for_timeout(1500)
    out["orbit_title"] = await pg.title()
    for tid, shot in [("orbit", "orbit_tab_orbit"), ("pocket", "orbit_tab_pocket"), ("budget", "orbit_tab_budget"), ("split", "orbit_tab_split"), ("sleep", "orbit_tab_sleep")]:
        try:
            await pg.locator(f'[data-tab="{tid}"], [data-app="{tid}"]').first.click()
            await pg.wait_for_timeout(1300)
            f = await visible_frame(pg)
            info = {"frame": f.url if f else None}
            if f:
                info["text_len"] = await f.evaluate("()=>document.body.innerText.trim().length")
                info["text"] = (await f.evaluate("()=>document.body.innerText.trim()"))[:70].replace("\n", " ")
            await pg.screenshot(path=f"{OUT}/{shot}.png")
            out[tid] = info
        except Exception as e:
            out[tid] = {"error": str(e)[:160]}
    await ctx.set_offline(True)
    try:
        await pg.goto(ORBIT, wait_until="domcontentloaded", timeout=15000)
    except Exception as e:
        out["orbit_offline_nav"] = str(e)[:120]
    await pg.wait_for_timeout(1800)
    out["orbit_offline"] = {"title": await pg.title(), "tabs": await pg.eval_on_selector_all("[data-tab],[data-app]", "e=>e.length")}
    await pg.screenshot(path=f"{OUT}/orbit_offline.png")
    await ctx.set_offline(False)
    await pg.close()


async def main():
    out = {}
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 390, "height": 844}, locale="ko-KR", is_mobile=True, has_touch=True, device_scale_factor=2)
        await run_arena(ctx, out)
        await run_orbit(ctx, out)
        out["console_errors"] = BUF["err"][:15]
        out["net_bad"] = BUF["net"][:15]
        json.dump(out, open("/workspace/tw-hub/qa/fix_apps_qa.json", "w"), ensure_ascii=False, indent=1)
        print(json.dumps(out, ensure_ascii=False, indent=1)[:5000])
        await b.close()


asyncio.run(main())
