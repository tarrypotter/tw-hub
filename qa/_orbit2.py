import json, asyncio
from playwright.async_api import async_playwright
BASE = "http://localhost:8899/orbit/"
SHOTS = "qa/shots/v2"

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 390, "height": 844})
        page = await ctx.new_page()
        errs = []
        page.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errs.append(str(e)))
        # legacy data before first load (simulates the five old apps)
        await page.goto(BASE, wait_until="domcontentloaded")
        await page.evaluate("""() => {
          localStorage.clear();
          localStorage.setItem('orbit.v1', JSON.stringify({habits:[{id:1,name:'물 마시기',days:['2026-12-07']}],goals:[],sessions:[]}));
          localStorage.setItem('pocketday.v1', JSON.stringify({memos:[{id:1,t:'옛 메모',b:'포켓데이 기록',u:Date.now()}],todos:{}}));
          localStorage.setItem('budget-v1', JSON.stringify({months:{}}));
          localStorage.setItem('splitpay.v2', JSON.stringify({people:[{id:1,name:'태웅'}],items:[],title:'옛 정산'}));
          localStorage.setItem('sleepwave.v1', JSON.stringify({logs:[]}));
        }""")
        await page.reload(wait_until="domcontentloaded")
        await page.wait_for_timeout(1800)
        out = {}
        out["migrated_keys"] = await page.evaluate("Object.keys(JSON.parse(localStorage.getItem('orbitone.v1')).data)")
        out["flagged"] = await page.evaluate("JSON.parse(localStorage.getItem('orbitone.v1')).migrated")
        # each tab
        for tab in ["orbit", "pocket", "budget", "split", "sleep"]:
            await page.click(f'.otab[data-tab="{tab}"]')
            await page.wait_for_timeout(900)
            frames = [f for f in page.frames if f != page.main_frame and f.url.endswith('.html')]
            texts = {}
            for f in frames:
                try:
                    t = (await f.inner_text("body"))[:60].replace("\n", " ")
                    texts[f.url.split('/')[-1]] = t
                except Exception as e:
                    texts[f.url.split('/')[-1]] = "ERR"
            out[tab + "_frames"] = texts
            await page.screenshot(path=f"{SHOTS}/20_orbit_{tab}_390.png")
        # interact: splitpay add participant + item through its UI
        out["split_text"] = await page.evaluate("""() => {
            const f=document.querySelector('iframe.on'); return f? (f.contentDocument?.body?.innerText||'').slice(0,80):'';
        }""")
        # record writes flow into one key
        await page.wait_for_timeout(1200)
        out["one_size"] = await page.evaluate("(localStorage.getItem('orbitone.v1')||'').length")
        # backup sheet
        await page.click('[data-act="backup"]')
        await page.wait_for_timeout(400)
        out["backup_sheet"] = await page.is_visible("#sheet .panel")
        await page.screenshot(path=f"{SHOTS}/21_orbit_backup_390.png")
        await page.click("[data-close]")
        # offline
        await page.wait_for_timeout(800)
        await ctx.set_offline(True)
        await page.reload(wait_until="domcontentloaded")
        await page.wait_for_timeout(2000)
        out["offline_title"] = await page.title()
        out["offline_url"] = page.url
        out["offline_body"] = (await page.inner_text("body"))[:60].replace("\n"," ")
        out["offline_tabs"] = await page.eval_on_selector_all(".otab", "e=>e.length")
        await page.screenshot(path=f"{SHOTS}/22_orbit_offline_390.png")
        await ctx.set_offline(False)
        out["errors"] = errs[:6]
        print(json.dumps(out, ensure_ascii=False, indent=1))
        await ctx.close(); await b.close()
asyncio.run(main())
