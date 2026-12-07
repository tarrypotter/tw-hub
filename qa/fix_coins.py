"""코인·해금·회원가입 검증 (라이브, 390x844). 테스트 계정 1개를 새로 만든다."""
import asyncio, json, time
from playwright.async_api import async_playwright

HUB = "https://tarrypotter.github.io/tw-hub/"
OUT = "/workspace/tw-hub/qa/shots/v2/fix"
TS = str(int(time.time()))
EMAIL = "twhub.qa." + TS + "@gmail.com"
PW = "twhub-qa-1234"
NICK = "QA" + TS[-5:]



async def wait_acct(pg, want="계정 기록", secs=40):
    for _ in range(secs):
        try:
            mode = await pg.inner_text("#meMode")
        except Exception:
            mode = ""
        if mode == want:
            return True
        await pg.wait_for_timeout(1000)
    return False

async def coins(pg):
    return (await pg.inner_text("#coinBalance")).strip()


async def open_app(pg, aid, wait=1200):
    await pg.goto(HUB + "#/works", wait_until="load"); await pg.wait_for_timeout(600)
    await pg.click(f'.card-open[data-open="{aid}"]'); await pg.wait_for_timeout(350)
    await pg.click(f'[data-launch="{aid}"]'); await pg.wait_for_timeout(wait)
    await pg.click(".vw-close"); await pg.wait_for_timeout(500)


async def main():
    out = {"email": EMAIL}
    try:
        await _main(out)
    finally:
        print(json.dumps(out, ensure_ascii=False, indent=1))


async def _main(out):
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 390, "height": 844}, locale="ko-KR", is_mobile=True, has_touch=True,
                                  device_scale_factor=2, accept_downloads=True)
        pg = await ctx.new_page()
        errs = []
        pg.on("console", lambda m: errs.append(m.text[:200]) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)[:200]))
        await pg.goto(HUB, wait_until="load"); await pg.wait_for_timeout(1200)
        if await pg.is_visible("#onboard"):
            await pg.click("[data-onboard-skip]"); await pg.wait_for_timeout(300)
        out["coins_start"] = await coins(pg)
        # 1) 0코인 백업 → 부족
        await pg.goto(HUB + "#/me", wait_until="load"); await pg.wait_for_timeout(600)
        await pg.click('[data-act="backup"]'); await pg.wait_for_timeout(400)
        await pg.click('[data-sheet-act="backup-ask"]'); await pg.wait_for_timeout(500)
        out["backup_zero"] = await pg.inner_text("#sheet h2")
        await pg.screenshot(path=f"{OUT}/coin_backup_short.png")
        await pg.click("[data-sheet-act='sheet-close']"); await pg.wait_for_timeout(300)
        # 2) 앱 3개 열고 퀘스트 수령
        for aid in ["cafe", "albalog", "moneylog"]:
            await open_app(pg, aid)
        await pg.goto(HUB + "#/quests", wait_until="load"); await pg.wait_for_timeout(800)
        await pg.click("[data-claim-all]"); await pg.wait_for_timeout(1600)
        out["coins_after_claim"] = await coins(pg)
        await pg.screenshot(path=f"{OUT}/coin_after_claim.png", full_page=True)
        # 3) 10개 앱 열기 → 주간 퀘스트
        for aid in ["draftxi", "burger", "notes", "novel", "voice", "qt", "bma", "nexus", "serviq", "medical"]:
            await open_app(pg, aid, wait=1000)
        await pg.goto(HUB + "#/quests", wait_until="load"); await pg.wait_for_timeout(800)
        await pg.click("[data-claim-all]"); await pg.wait_for_timeout(2000)
        out["coins_after_week"] = await coins(pg)
        await pg.screenshot(path=f"{OUT}/coin_after_week.png")
        # 4) 백업 내보내기 (10코인)
        await pg.goto(HUB + "#/me", wait_until="load"); await pg.wait_for_timeout(600)
        await pg.click('[data-act="backup"]'); await pg.wait_for_timeout(400)
        await pg.click('[data-sheet-act="backup-ask"]'); await pg.wait_for_timeout(500)
        out["export_sheet"] = (await pg.inner_text("#sheet")).replace("\n", " | ")[:200]
        await pg.screenshot(path=f"{OUT}/coin_export_confirm.png")
        async with pg.expect_download() as dl:
            await pg.click('[data-sheet-act="backup-charge"]')
        d = await dl.value
        out["download"] = d.suggested_filename
        out["coins_after_export"] = await coins(pg)
        await pg.screenshot(path=f"{OUT}/coin_export_done.png")
        # 5) 해금 구매 (notes 20코인)
        await pg.goto(HUB + "#/works", wait_until="load"); await pg.wait_for_timeout(700)
        await pg.click('.card-open[data-open="notes"]'); await pg.wait_for_timeout(400)
        out["notes_label"] = await pg.inner_text('[data-unlock="notes"]')
        await pg.click('[data-unlock="notes"]'); await pg.wait_for_timeout(500)
        out["unlock_sheet"] = (await pg.inner_text("#sheet")).replace("\n", " | ")[:220]
        await pg.screenshot(path=f"{OUT}/coin_unlock_confirm.png")
        await pg.click("[data-buy]"); await pg.wait_for_timeout(1800)
        out["coins_after_buy"] = await coins(pg)
        out["install_sheet_title"] = await pg.inner_text("#sheet h2")
        await pg.screenshot(path=f"{OUT}/coin_install_guide.png")
        await pg.click("[data-sheet-act='sheet-close']"); await pg.wait_for_timeout(300)
        await pg.click(".d-close"); await pg.wait_for_timeout(300)
        await pg.click('.card-open[data-open="notes"]'); await pg.wait_for_timeout(400)
        out["notes_label_after"] = await pg.inner_text('[data-unlock="notes"]')
        await pg.click(".d-close"); await pg.wait_for_timeout(300)
        # 6) 가입 화면 (50코인)
        await pg.goto(HUB + "#/me", wait_until="load"); await pg.wait_for_timeout(700)
        await pg.click("[data-auth-mode='signup']"); await pg.wait_for_timeout(400)
        out["signup_banner"] = (await pg.inner_text(".coin-ask")).replace("\n", " | ")
        await pg.screenshot(path=f"{OUT}/coin_signup_gate.png")
        out["coins_before_signup"] = await coins(pg)
        # 실패 케이스: 약한 비밀번호 → 차감 없음
        await pg.fill("#au-nick", NICK)
        await pg.fill("#au-email", EMAIL)
        await pg.fill("#au-pw", "123")
        await pg.click("#authForm button[type=submit]"); await pg.wait_for_timeout(1500)
        out["weak_pw_err"] = await pg.inner_text("#authErr")
        out["coins_after_fail"] = await coins(pg)
        # 성공 (에러 후 폼이 다시 그려져 입력값이 비므로 다시 채운다)
        await pg.fill("#au-nick", NICK)
        await pg.fill("#au-email", EMAIL)
        await pg.fill("#au-pw", PW)
        await pg.click("#authForm button[type=submit]")
        out["signup_ok"] = await wait_acct(pg)
        out["after_signup_err"] = (await pg.inner_text("#authErr")) if await pg.is_visible("#authErr") else ""
        out["after_signup_mode"] = await pg.inner_text("#meMode")
        out["coins_after_signup"] = await coins(pg)
        out["acct_name"] = await pg.inner_text("#acctName")
        await pg.screenshot(path=f"{OUT}/coin_signup_done.png", full_page=True)
        # 7) 로그아웃 → 재로그인 (무료, 잔액·해금 유지)
        await pg.wait_for_selector('[data-act="logout"]', timeout=15000)
        await pg.click('[data-act="logout"]'); await pg.wait_for_timeout(400)
        await pg.click("[data-sheet-act='logout-yes']"); await pg.wait_for_timeout(2000)
        out["coins_after_logout"] = await coins(pg)
        await pg.click("[data-auth-mode='login']"); await pg.wait_for_timeout(300)
        await pg.fill("#au-email", EMAIL); await pg.fill("#au-pw", PW)
        await pg.click("#authForm button[type=submit]")
        out["relogin_ok"] = await wait_acct(pg)
        out["coins_after_relogin"] = await coins(pg)
        out["mode_after_relogin"] = await pg.inner_text("#meMode")
        await pg.goto(HUB + "#/works", wait_until="load"); await pg.wait_for_timeout(700)
        await pg.click('.card-open[data-open="notes"]'); await pg.wait_for_timeout(400)
        out["notes_label_relogin"] = await pg.inner_text('[data-unlock="notes"]')
        await pg.screenshot(path=f"{OUT}/coin_relogin_state.png")
        out["console_errors"] = errs[:10]
        print(json.dumps(out, ensure_ascii=False, indent=1))
        await b.close()


asyncio.run(main())
