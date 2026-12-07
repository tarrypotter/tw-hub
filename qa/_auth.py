import json, asyncio, time
from playwright.async_api import async_playwright
BASE = "http://localhost:8899/"
TS = str(int(time.time()))
EMAIL = "twhub.qa." + TS + "@gmail.com"
PW = "twhub-qa-1234"
NICK = "QA" + TS[-5:]

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        errs = []
        ctx = await b.new_context(viewport={"width": 390, "height": 844})
        page = await ctx.new_page()
        page.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errs.append(str(e)))
        await page.goto(BASE, wait_until="networkidle")
        await page.wait_for_timeout(1200)
        out = {"email": EMAIL}

        # --- guest activity: open apps via detail, favourite, check quests
        for appid in ["albalog", "draftxi", "burger"]:
            await page.evaluate("location.hash='#/works'")
            await page.wait_for_timeout(400)
            await page.evaluate("id=>window.__open?window.__open(id):null", appid)
            await page.click(f'[data-open="{appid}"]')
            await page.wait_for_timeout(400)
            href = await page.get_attribute('[data-launch]', 'href')
            if href.startswith('./'):
                # open in same tab would leave the hub; mark as opened without navigating
                await page.evaluate("""() => { const a=document.querySelector('[data-launch]'); a.removeAttribute('target'); }""")
            await page.click('[data-launch]')
            await page.wait_for_timeout(300)
            await page.goto(BASE, wait_until="domcontentloaded")
            await page.wait_for_timeout(400)
        await page.evaluate("location.hash='#/quests'")
        await page.wait_for_timeout(500)
        out["guest_quests_before"] = await page.eval_on_selector_all(".q", "els=>els.map(e=>e.className)")
        # claim attendance + all
        await page.click("[data-att]")
        await page.wait_for_timeout(700)
        await page.click("[data-claim-all]")
        await page.wait_for_timeout(900)
        out["guest_xp"] = await page.evaluate("JSON.parse(localStorage.getItem('twhub.v1')).xp")
        out["guest_streak"] = await page.evaluate("JSON.parse(localStorage.getItem('twhub.v1')).q.login.streak")
        # local profile
        await page.evaluate("location.hash='#/me'")
        await page.wait_for_timeout(500)
        # signup
        await page.click('[data-auth-mode="signup"]')
        await page.wait_for_timeout(300)
        await page.fill("#au-nick", NICK)
        await page.fill("#au-email", EMAIL)
        await page.fill("#au-pw", PW)
        await page.click('#authForm button[type="submit"]')
        await page.wait_for_timeout(6000)
        out["after_signup_me"] = (await page.inner_text("#meBody"))[:90].replace("\n", " | ")
        out["migrate_sheet"] = await page.is_visible("#sheetHost")
        if out["migrate_sheet"]:
            await page.screenshot(path="qa/shots/v2/_migrate_sheet.png")
            await page.click('[data-sheet-act="migrate-import"]')
            await page.wait_for_timeout(4000)
        out["acct_xp"] = await page.evaluate("document.querySelector('#acctLv')?.textContent")
        out["after_migrate"] = (await page.inner_text("#meBody"))[:90].replace("\n", " | ")
        # quests on account
        await page.evaluate("location.hash='#/quests'")
        await page.wait_for_timeout(1500)
        out["acct_quest_mode"] = await page.text_content("#questMode")
        out["acct_quest_all"] = await page.text_content("[data-claim-all]")
        # ranking
        await page.evaluate("location.hash='#/ranking'")
        await page.wait_for_timeout(3500)
        out["ranking"] = (await page.inner_text("#rankingBody")).replace("\n", " ")[:160]
        await page.screenshot(path="qa/shots/v2/_ranking_account.png")
        # profile edit
        await page.evaluate("location.hash='#/me'")
        await page.wait_for_timeout(800)
        await page.click("[data-edit-profile]")
        await page.wait_for_timeout(400)
        await page.fill("#pf-bio", "QA 테스트 계정")
        await page.click("#profileForm button[type=submit]")
        await page.wait_for_timeout(2500)
        out["after_edit"] = (await page.inner_text("#meBody"))[:120].replace("\n", " | ")
        # logout
        await page.click('[data-act="logout"]')
        await page.wait_for_timeout(400)
        await page.click('[data-sheet-act="logout-yes"]')
        await page.wait_for_timeout(2500)
        out["after_logout"] = (await page.inner_text("#meBody"))[:40].replace("\n", " ")
        # login again
        await page.fill("#au-email", EMAIL)
        await page.fill("#au-pw", PW)
        await page.click('#authForm button[type="submit"]')
        await page.wait_for_timeout(6000)
        out["after_relogin"] = (await page.inner_text("#meBody"))[:80].replace("\n", " | ")
        out["sheet_after_relogin"] = await page.is_visible("#sheetHost")
        out["relogin_snapshot"]=(await page.inner_text("#meBody"))[:60].replace("\n"," ")
        if out["sheet_after_relogin"]:
            await page.click('[data-sheet-act="migrate-skip"]')
            await page.wait_for_timeout(800)
        # delete account
        await page.click('[data-act="delete"]')
        await page.wait_for_timeout(400)
        await page.fill("#del-word", "삭제")
        await page.click("#deleteForm button[type=submit]")
        await page.wait_for_timeout(4000)
        out["after_delete"] = (await page.inner_text("#meBody"))[:40].replace("\n", " ")

        out["console_errors"] = errs[:6]
        print(json.dumps(out, ensure_ascii=False, indent=1))
        await ctx.close(); await b.close()
asyncio.run(main())
