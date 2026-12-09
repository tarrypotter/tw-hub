"""계정 모드 식별 코드 연동 검증 — 가입 → 프로필 저장 → 기기 저장소를 비우고 재로그인 → 같은 코드 유지 → 백업 → 계정 삭제.

  BASE=https://tarrypotter.github.io/tw-hub/ python3 qa/v26_account.py
"""
import json, asyncio, os, re, time
from playwright.async_api import async_playwright

BASE = os.environ.get("BASE", "https://tarrypotter.github.io/tw-hub/")
SHOTS = os.environ.get("SHOTS", "qa/shots/v26_account")
TS = str(int(time.time()))
EMAIL = "twhub.v26." + TS + "@gmail.com"
PW = "twhub-qa-1234"
NICK = "V26" + TS[-5:]
LEGACY = {
    "v": 1, "profile": {"nickname": "레거시", "emoji": "🙂", "bio": ""},
    "xp": 777, "coins": 100, "owned": ["notes"], "favs": ["notes"], "recent": ["notes"],
    "lastOpen": {"notes": "2026-12-09"}, "ever": ["notes"],
    "settings": {"theme": "dark", "view": "grid", "sort": 0, "searches": [], "onboarded": True, "coach": {}, "seen": {}},
    "rankSnap": {},
    "q": {"day": "2026-12-10", "week": "2026-12-07",
          "today": {"apps": ["notes"], "fresh": 1, "fav": 1, "lab": 0, "rec": 0},
          "weekC": {"apps": ["notes"], "lab": 0, "rank": 1}, "claimed": {"day": {}, "week": {}},
          "login": {"last": "2026-12-09", "streak": 2}},
    "migrate": None, "createdAt": 1700000000000,
}
OUT = {}

async def dismiss_onboard(page):
    try:
        if await page.is_visible("#onboard"):
            await page.click("[data-onboard-skip]")
            await page.wait_for_timeout(500)
    except Exception:
        pass


async def main():
    out = OUT
    os.makedirs(SHOTS, exist_ok=True)
    out["email"] = EMAIL
    out["nick"] = NICK
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 390, "height": 844}, accept_downloads=True)
        await ctx.grant_permissions(["clipboard-read", "clipboard-write"],
                                    origin=BASE.rstrip("/"))
        page = await ctx.new_page()
        errs = []
        page.on("console", lambda m: errs.append("console:" + m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errs.append("pageerror:" + str(e)))

        await page.goto(BASE, wait_until="domcontentloaded")
        await page.wait_for_timeout(1500)
        await page.evaluate(
            "([seed]) => { localStorage.clear(); localStorage.setItem('twhub.v1', seed); }",
            [json.dumps(LEGACY, ensure_ascii=False)],
        )
        await page.reload(wait_until="domcontentloaded")
        await page.wait_for_timeout(2500)
        st = await page.evaluate("JSON.parse(localStorage.getItem('twhub.v1'))")
        out["local_code"] = st.get("userCode")
        out["local_xp"] = st.get("xp")
        out["local_coins"] = st.get("coins")
        code = st.get("userCode")

        # 가입
        await page.evaluate("location.hash='#/me'")
        await page.wait_for_timeout(900)
        await page.click('[data-auth-mode="signup"]')
        await page.wait_for_timeout(400)
        await page.fill("#au-nick", NICK)
        await page.fill("#au-email", EMAIL)
        await page.fill("#au-pw", PW)
        await page.screenshot(path=f"{SHOTS}/01_signup_form_390.png")
        await page.click('#authForm button[type="submit"]')
        try:
            await page.wait_for_function(
                "document.querySelector('#meMode') && document.querySelector('#meMode').textContent.indexOf('계정')>=0",
                timeout=45000)
        except Exception as e:
            out["signup_error"] = str(e)[:200]
        await page.wait_for_timeout(2500)
        out["me_mode"] = (await page.text_content("#meMode") or "").strip()
        out["auth_err"] = (await page.text_content("#authErr") or "").strip() if await page.is_visible("#authErr") else ""
        out["account_code_shown"] = (await page.text_content(".me-code .code-row b") or "").strip() if await page.is_visible(".me-code .code-row b") else None
        out["coin_chip_signup"] = (await page.text_content("#coinChip") or "").strip()
        out["sheet_after_signup"] = (await page.text_content("#sheet") or "")[:200] if await page.is_visible("#sheetHost") else ""
        await page.screenshot(path=f"{SHOTS}/02_account_me_390.png")
        if await page.is_visible("#sheetHost"):
            try:
                await page.click('[data-sheet-act="migrate-import"]')
                await page.wait_for_timeout(3000)
                out["migrated"] = True
                out["coin_chip_after_migrate"] = (await page.text_content("#coinChip") or "").strip()
            except Exception as e:
                out["migrate_err"] = str(e)[:120]

        # 허브 로컬 기록만 지우고(로그인 세션은 유지) 다시 열어도 계정 코드가 그대로인지
        # → 프로필에 userCode가 저장됐다는 증거
        await page.evaluate("try{localStorage.removeItem('twhub.v1');localStorage.removeItem('twhub.codes');}catch(e){}")
        await page.reload(wait_until="domcontentloaded")
        await page.wait_for_timeout(3000)
        await dismiss_onboard(page)
        await page.evaluate("location.hash='#/me'")
        await page.wait_for_timeout(2500)
        out["me_mode_after_clear"] = (await page.text_content("#meMode") or "").strip()
        shown2 = (await page.text_content(".me-code .code-row b") or "").strip() if await page.is_visible(".me-code .code-row b") else None
        out["code_after_clear_shown"] = shown2
        st2 = await page.evaluate("JSON.parse(localStorage.getItem('twhub.v1')||'{}')")
        out["code_after_clear_local"] = st2.get("userCode")
        out["same_code"] = shown2 == ("#" + (code or "")) or (st2.get("userCode") == code)
        await page.screenshot(path=f"{SHOTS}/03_account_after_clear_390.png")

        # 계정 모드 백업 — 코인 잔액은 계정 프로필에서 오므로 화면의 코인 칩을 읽는다
        chip = (await page.text_content("#coinChip") or "")
        out["coin_chip"] = chip.strip()
        nums = re.findall(r"[\d,]+", chip)
        coins = int(nums[0].replace(",", "")) if nums else 0
        if isinstance(coins, (int, float)) and coins >= 10:
            await page.click('[data-act="backup"]')
            await page.wait_for_timeout(600)
            out["account_backup_sheet"] = (await page.text_content("#sheet"))[:160]
            await page.click('[data-sheet-act="backup-ask"]')
            await page.wait_for_timeout(500)
            async with page.expect_download() as dl:
                await page.click('[data-sheet-act="backup-charge"]')
            d = await dl.value
            path = "/workspace/tw-hub/qa/_v26_account_backup.json"
            await d.save_as(path)
            data = json.load(open(path, encoding="utf-8"))
            out["account_backup_name"] = d.suggested_filename
            out["account_backup_code"] = data.get("userCode")
            out["account_backup_local_code"] = (data.get("local") or {}).get("userCode")
            await page.screenshot(path=f"{SHOTS}/04_account_backup_390.png")
            os.remove(path)
        else:
            out["account_coins"] = coins

        # 계정 삭제 (테스트 계정 정리)
        await dismiss_onboard(page)
        await page.evaluate("location.hash='#/me'")
        await page.wait_for_timeout(1200)
        await page.click('[data-act="delete"]')
        await page.wait_for_timeout(600)
        await page.fill("#del-word", "삭제")
        await page.screenshot(path=f"{SHOTS}/05_delete_390.png")
        await page.click('#deleteForm button[type="submit"]')
        await page.wait_for_timeout(4000)
        out["after_delete_mode"] = (await page.text_content("#meMode") or "").strip()
        out["after_delete_toast"] = (await page.text_content("#toastStack") or "").strip()
        await page.screenshot(path=f"{SHOTS}/06_after_delete_390.png")

        out["console_errors"] = errs[:8]
        await b.close()


try:
    asyncio.run(main())
except Exception as e:
    OUT["exception"] = repr(e)
finally:
    print(json.dumps(OUT, ensure_ascii=False, indent=2))
