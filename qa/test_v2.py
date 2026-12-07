import json, asyncio, time, os
from playwright.async_api import async_playwright
BASE = "http://localhost:8899/"
TS = str(int(time.time()))
EMAIL = "twhub.qa." + TS + "@gmail.com"
PW = "twhub-qa-1234"
NICK = "QA" + TS[-5:]
SHOTS = "qa/shots/v2"


async def dismiss_onboard(page):
    if await page.is_visible("#onboard"):
        await page.click("[data-onboard-skip]")
        await page.wait_for_timeout(400)

async def main():
    os.makedirs(SHOTS, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch()
        errs = []
        ctx = await b.new_context(viewport={"width": 390, "height": 844}, accept_downloads=True)
        page = await ctx.new_page()
        page.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errs.append(str(e)))
        out = {"email": EMAIL}

        await page.goto(BASE, wait_until="domcontentloaded")
        await page.wait_for_timeout(1200)
        out["onboard_shown"] = await page.is_visible("#onboard")
        if out["onboard_shown"]:
            for i in range(3):
                await page.screenshot(path=f"{SHOTS}/00_onboard_{i+1}_390.png")
                if i < 2:
                    await page.click("[data-onboard-next]")
                    await page.wait_for_timeout(350)
            await page.click("[data-onboard-next]")
            await page.wait_for_timeout(600)
        await page.screenshot(path=f"{SHOTS}/01_home_390.png")
        out["checklist_rows"] = await page.eval_on_selector_all("#homeChecklist .check-row", "e=>e.length")

        # ---- guest: open 3 apps + favourite + claim
        for appid in ["albalog", "draftxi", "burger"]:
            await page.evaluate("location.hash='#/works'")
            await page.wait_for_timeout(350)
            await page.click(f'[data-open="{appid}"]')
            await page.wait_for_timeout(350)
            await page.evaluate("() => { const a=document.querySelector('[data-launch]'); if(a) a.removeAttribute('target'); }")
            await page.click('[data-launch]')
            await page.wait_for_timeout(250)
            await page.goto(BASE, wait_until="domcontentloaded")
            await page.wait_for_timeout(350)
        await page.evaluate("location.hash='#/works'")
        await page.wait_for_timeout(400)
        await page.click('[data-fav="notes"]')
        await page.wait_for_timeout(300)
        await page.evaluate("location.hash='#/quests'")
        await page.wait_for_timeout(600)
        await page.screenshot(path=f"{SHOTS}/02_quests_guest_390.png")
        await page.click("[data-att]")
        await page.wait_for_timeout(800)
        await page.click("[data-claim-all]")
        await page.wait_for_timeout(1200)
        out["guest_xp"] = await page.evaluate("JSON.parse(localStorage.getItem('twhub.v1')).xp")
        out["guest_favs"] = await page.evaluate("JSON.parse(localStorage.getItem('twhub.v1')).favs.length")

        # ---- backup export
        await page.evaluate("location.hash='#/me'")
        await page.wait_for_timeout(500)
        await page.click('[data-act="backup"]')
        await page.wait_for_timeout(400)
        async with page.expect_download() as dl:
            await page.click('[data-sheet-act="backup-download"]')
        d = await dl.value
        bpath = f"/workspace/tw-hub/qa/_backup.json"
        await d.save_as(bpath)
        out["backup_file"] = os.path.basename(d.suggested_filename)
        out["backup_size"] = os.path.getsize(bpath)
        data = json.load(open(bpath, encoding="utf-8"))
        out["backup_format"] = data.get("format")
        out["backup_has_quests"] = bool(data.get("local", {}).get("quests"))
        await page.click('[data-sheet-act="sheet-close"]')
        await page.wait_for_timeout(200)
        await page.screenshot(path=f"{SHOTS}/03_me_guest_390.png")

        # ---- wipe local storage, reload, import
        await page.evaluate("localStorage.clear()")
        await page.reload(wait_until="domcontentloaded")
        await page.wait_for_timeout(1000)
        await dismiss_onboard(page)
        out["after_wipe_xp"] = await page.evaluate("JSON.parse(localStorage.getItem('twhub.v1')||'{}').xp||0")
        await page.evaluate("location.hash='#/me'")
        await page.wait_for_timeout(500)
        await page.click('[data-act="backup"]')
        await page.wait_for_timeout(300)
        await page.set_input_files("#backupFile", bpath)
        await page.wait_for_timeout(800)
        out["import_choices"] = await page.is_visible('[data-backup-mode="merge"]')
        await page.click('[data-backup-mode="merge"]')
        await page.wait_for_timeout(1200)
        out["restored_xp"] = await page.evaluate("JSON.parse(localStorage.getItem('twhub.v1')).xp")
        out["restored_favs"] = await page.evaluate("JSON.parse(localStorage.getItem('twhub.v1')).favs.length")
        out["restored_streak"] = await page.evaluate("JSON.parse(localStorage.getItem('twhub.v1')).q.login.streak")

        # ---- signup + migration
        await page.click('[data-auth-mode="signup"]')
        await page.wait_for_timeout(300)
        await page.fill("#au-nick", NICK)
        await page.fill("#au-email", EMAIL)
        await page.fill("#au-pw", PW)
        await page.click('#authForm button[type="submit"]')
        await page.wait_for_timeout(6000)
        out["migrate_sheet"] = await page.is_visible("#sheetHost")
        if out["migrate_sheet"]:
            await page.screenshot(path=f"{SHOTS}/04_migrate_390.png")
            await page.click('[data-sheet-act="migrate-import"]')
            await page.wait_for_timeout(4000)
        out["account_xp"] = await page.evaluate("""() => {
            const t=document.querySelector('#meBody')?.innerText||'';
            const m=t.match(/([0-9,]+) XP/); return m?m[1]:'';
        }""")
        out["account_streak_text"] = await page.evaluate("""() => {
            const t=document.querySelector('#meBody')?.innerText||'';
            const m=t.match(/연속 ([0-9]+)일/); return m?m[1]:'';
        }""")
        # second app load must not ask again
        await page.reload(wait_until="domcontentloaded")
        await page.wait_for_timeout(4000)
        await dismiss_onboard(page)
        out["ask_again_after_reload"] = await page.is_visible("#sheetHost")

        # ---- quest screen on account + claim remaining
        await page.evaluate("location.hash='#/quests'")
        await page.wait_for_timeout(1500)
        out["quest_mode"] = await page.text_content("#questMode")
        # ---- ranking
        await page.evaluate("location.hash='#/ranking'")
        await page.wait_for_timeout(4500)
        out["ranking_text"] = (await page.inner_text("#rankingBody")).replace("\n", " ")[:180]
        out["ranking_has_me"] = "나" in out["ranking_text"]
        await page.screenshot(path=f"{SHOTS}/05_ranking_390.png")
        await page.evaluate("location.hash='#/me'")
        await page.wait_for_timeout(800)
        await page.screenshot(path=f"{SHOTS}/06_me_account_390.png")

        # ---- profile edit
        await page.click("[data-edit-profile]")
        await page.wait_for_timeout(400)
        await page.fill("#pf-bio", "QA 테스트 계정")
        await page.click("#profileForm button[type=submit]")
        await page.wait_for_timeout(2500)
        out["bio_saved"] = await page.evaluate("(document.querySelector('#meBody')?.innerText||'').includes('QA 테스트 계정')")
        # ---- logout / login
        await page.click('[data-act="logout"]')
        await page.wait_for_timeout(300)
        await page.click('[data-sheet-act="logout-yes"]')
        await page.wait_for_timeout(2500)
        await page.fill("#au-email", EMAIL)
        await page.fill("#au-pw", PW)
        await page.click('#authForm button[type="submit"]')
        await page.wait_for_timeout(5000)
        out["relogin_ok"] = await page.evaluate("(document.querySelector('#meBody')?.innerText||'').includes('QA')")
        out["sheet_after_relogin"] = await page.is_visible("#sheetHost")
        if out["sheet_after_relogin"]:
            await page.click('[data-sheet-act="migrate-skip"]')
            await page.wait_for_timeout(600)
        # ---- delete account
        await page.click('[data-act="delete"]')
        await page.wait_for_timeout(300)
        await page.fill("#del-word", "삭제")
        await page.click("#deleteForm button[type=submit]")
        await page.wait_for_timeout(4000)
        out["after_delete"] = await page.evaluate("(document.querySelector('#meBody')?.innerText||'').slice(0,20)")

        out["console_errors"] = errs[:8]
        print(json.dumps(out, ensure_ascii=False, indent=1))
        await ctx.close()
        # desktop screens
        ctx2 = await b.new_context(viewport={"width": 1280, "height": 800})
        pg = await ctx2.new_page()
        await pg.goto(BASE, wait_until="domcontentloaded")
        await pg.wait_for_timeout(1200)
        await dismiss_onboard(pg)
        for name, hashv in [("home","#/home"),("works","#/works"),("quests","#/quests"),("ranking","#/ranking"),("me","#/me"),("about","#/about")]:
            await pg.evaluate(f"location.hash='{hashv}'")
            await pg.wait_for_timeout(700)
            await pg.screenshot(path=f"{SHOTS}/10_{name}_1280.png")
        await pg.evaluate("location.hash='#/works'")
        await pg.wait_for_timeout(500)
        await pg.click('[data-open="orbitone"]')
        await pg.wait_for_timeout(600)
        await pg.screenshot(path=f"{SHOTS}/11_detail_1280.png")
        await ctx2.close()
        await b.close()

asyncio.run(main())
