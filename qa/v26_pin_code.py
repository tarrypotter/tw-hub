"""v2.6.0 검증 — 하단 고정 4개 · 추천 제외 · 개인 식별 코드(자동 발급·복사·백업·불러오기).

  BASE=http://localhost:8899/ python3 qa/v26_pin_code.py
"""
import json, asyncio, os, re, sys
from playwright.async_api import async_playwright

BASE = os.environ.get("BASE", "http://localhost:8899/")
SHOTS = os.environ.get("SHOTS", "qa/shots/v26")
PINNED = ["recite", "room", "cafe", "sermon", "qt", "bma"]
LEGACY = {
    "v": 1,
    "profile": {"nickname": "레거시", "emoji": "🙂", "bio": "예전 기록"},
    "xp": 1234, "coins": 200,
    "owned": ["notes", "qt"], "favs": ["notes"], "recent": ["notes"],
    "lastOpen": {"notes": "2026-12-09"}, "ever": ["notes"],
    "settings": {"theme": "dark", "view": "grid", "sort": 0, "searches": [],
                 "onboarded": True, "coach": {}, "seen": {"ranking": True, "quests": True}},
    "rankSnap": {},
    "q": {"day": "2026-12-10", "week": "2026-12-07",
          "today": {"apps": ["notes"], "fresh": 1, "fav": 1, "lab": 0, "rec": 0},
          "weekC": {"apps": ["notes"], "lab": 0, "rank": 1},
          "claimed": {"day": {}, "week": {}},
          "login": {"last": "2026-12-09", "streak": 3}},
    "migrate": None, "createdAt": 1700000000000,
}
CODE_RE = re.compile(r"^[A-HJ-NP-Z2-9]{6}$")
OUT = {}


def expected_pick(items, day="2026-12-10"):
    pool = [it for it in items if not it.get("pinBottom") and it["id"] not in PINNED]
    h = 0
    for ch in day:
        h = (h * 31 + ord(ch)) % 100003
    return pool[h % len(pool)]["id"]


async def main():
    os.makedirs(SHOTS, exist_ok=True)
    out = OUT
    html = open("catalog.json", encoding="utf-8").read()
    items = json.loads(html)["items"]
    out["expected_pick"] = expected_pick(items)
    pinned_cat = [it["id"] for it in items if it.get("pinBottom")]
    out["catalog_pinned"] = pinned_cat

    async with async_playwright() as p:
        b = await p.chromium.launch()
        errs = []
        ctx = await b.new_context(viewport={"width": 390, "height": 844}, accept_downloads=True)
        await ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE.rstrip("/"))
        page = await ctx.new_page()
        page.on("console", lambda m: errs.append("console:" + m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errs.append("pageerror:" + str(e)))
        # add_init_script는 뷰어의 about:blank 프레임에도 돌아 저장소를 덮어쓰므로
        # 실제 기존 사용자처럼 "이미 저장된 상태로 새로고침"하는 방식으로 심는다.
        await page.goto(BASE, wait_until="domcontentloaded")
        await page.wait_for_timeout(600)
        await page.evaluate(
            "([seed]) => { localStorage.clear(); localStorage.setItem('twhub.v1', seed); }",
            [json.dumps(LEGACY, ensure_ascii=False)],
        )
        await page.reload(wait_until="domcontentloaded")
        await page.wait_for_timeout(2200)

        st = await page.evaluate("JSON.parse(localStorage.getItem('twhub.v1'))")
        code = st.get("userCode", "")
        out["legacy_xp"] = st.get("xp")
        out["legacy_coins"] = st.get("coins")
        out["legacy_favs"] = st.get("favs")
        out["legacy_owned"] = st.get("owned")
        out["code"] = code
        out["code_valid"] = bool(CODE_RE.match(code or ""))
        out["code_registry"] = await page.evaluate("JSON.parse(localStorage.getItem('twhub.codes')||'[]')")

        # 1) 하단 고정 — 정렬 3종 + 검색
        await page.evaluate("location.hash='#/works'")
        await page.wait_for_timeout(900)
        try:
            await page.wait_for_function("document.querySelectorAll('#grid .card').length>=20", timeout=20000)
        except Exception:
            pass
        out["engine"] = (await page.text_content("#engineLine") or "").strip()
        orders = {}
        for sort in ["0", "1", "3"]:
            await page.select_option("#sort", sort)
            await page.wait_for_timeout(600)
            ids = await page.eval_on_selector_all("#grid .card", "e=>e.map(x=>x.dataset.id)")
            orders[sort] = ids
        out["order_default"] = orders["0"]
        out["order_new"] = orders["1"]
        out["order_name"] = orders["3"]
        out["tail_default"] = orders["0"][-4:]
        out["tail_new"] = orders["1"][-4:]
        out["tail_name"] = orders["3"][-4:]
        out["qt_position"] = orders["0"].index("qt") if "qt" in orders["0"] else None

        await page.select_option("#sort", "0")
        await page.fill("#q", "QT")
        await page.wait_for_timeout(900)
        ids = await page.eval_on_selector_all("#grid .card", "e=>e.map(x=>x.dataset.id)")
        out["search_qt"] = ids
        out["search_tail"] = ids[-4:]
        await page.screenshot(path=f"{SHOTS}/01_works_pinned_390.png")
        await page.fill("#q", "")
        await page.wait_for_timeout(800)

        # 2) 오늘의 추천 앱
        await page.evaluate("location.hash='#/quests'")
        await page.wait_for_timeout(900)
        card = await page.eval_on_selector_all(
            ".att-card [data-open-app]", "e=>e.map(x=>x.dataset.openApp)")
        out["quest_pick_cards"] = card
        out["pick"] = card[0] if card else None
        out["pick_excluded"] = bool(card) and card[0] in PINNED
        out["pick_matches_expected"] = bool(card) and card[0] == out["expected_pick"]
        await page.screenshot(path=f"{SHOTS}/02_quests_pick_390.png")

        # 3) 고정 앱(qt)을 직접 열면 일반 카운트는 오른다
        before = await page.evaluate("JSON.parse(localStorage.getItem('twhub.v1')).q")
        out["apps_before"] = before["today"]["apps"]
        await page.evaluate("location.hash='#/works'")
        await page.wait_for_timeout(600)
        await page.click('[data-open="qt"]')
        await page.wait_for_timeout(700)
        await page.screenshot(path=f"{SHOTS}/03_qt_detail_390.png")
        out["qt_detail_open"] = await page.is_visible("#drawer .drawer-panel")
        out["qt_name"] = (await page.text_content("#drawerTitle") or "").strip()
        out["qt_unlock_label"] = (await page.text_content('[data-unlock="qt"]') or "").strip()
        out["qt_copy_label"] = (await page.text_content('[data-copy="qt"]') or "").strip()
        await page.keyboard.press("Escape")
        await page.wait_for_timeout(400)
        await page.click('[data-open="bma"]')
        await page.wait_for_timeout(600)
        out["bma_unlock_label"] = (await page.text_content('[data-unlock="bma"]') or "").strip()
        out["bma_copy_label"] = (await page.text_content('[data-copy="bma"]') or "").strip()
        await page.keyboard.press("Escape")
        await page.wait_for_timeout(400)
        await page.click('[data-open="qt"]')
        await page.wait_for_timeout(600)
        await page.click('[data-launch="qt"]')
        await page.wait_for_timeout(900)
        out["viewer_hash"] = await page.evaluate("location.hash")
        await page.screenshot(path=f"{SHOTS}/03b_qt_viewer_390.png")
        await page.keyboard.press("Escape")
        await page.wait_for_timeout(600)
        # 카드에서 바로 열기(뷰어) 대신 noteOpen이 도는 경로 사용
        await page.evaluate("location.hash='#/quests'")
        await page.wait_for_timeout(700)
        after = await page.evaluate("JSON.parse(localStorage.getItem('twhub.v1')).q")
        out["apps_after"] = after["today"]["apps"]
        out["qt_counted"] = "qt" in after["today"]["apps"]
        out["rec_after"] = after["today"]["rec"]
        await page.screenshot(path=f"{SHOTS}/04_quests_after_qt_390.png")

        # 4) 내정보 — 코드 표시·복사
        await page.evaluate("location.hash='#/me'")
        await page.wait_for_timeout(900)
        shown = (await page.text_content(".me-code .code-row b") or "").strip()
        try:
            await page.wait_for_selector(".me-code .code-row b", timeout=15000)
            shown = (await page.text_content(".me-code .code-row b") or "").strip()
        except Exception:
            pass
        out["me_code_shown"] = shown
        out["me_code_matches"] = shown == "#" + code
        await page.screenshot(path=f"{SHOTS}/05_me_code_guest_390.png")
        await page.click("[data-copy-code]")
        await page.wait_for_timeout(700)
        out["toast_after_copy"] = await page.text_content("#toastStack")
        try:
            out["clipboard"] = await page.evaluate("navigator.clipboard.readText()")
        except Exception as e:
            out["clipboard"] = "unreadable: %s" % e
        await page.screenshot(path=f"{SHOTS}/06_me_copied_390.png")

        # 5) 백업 JSON에 식별 코드
        await page.click('[data-act="backup"]')
        await page.wait_for_timeout(500)
        out["backup_sheet_has_code"] = code in (await page.text_content("#sheet"))
        await page.screenshot(path=f"{SHOTS}/07_backup_sheet_390.png")
        await page.click('[data-sheet-act="backup-ask"]')
        await page.wait_for_timeout(400)
        await page.screenshot(path=f"{SHOTS}/07b_backup_ask_390.png")
        async with page.expect_download() as dl:
            await page.click('[data-sheet-act="backup-charge"]')
        d = await dl.value
        path = "/workspace/tw-hub/qa/_v26_backup.json"
        await d.save_as(path)
        data = json.load(open(path, encoding="utf-8"))
        out["backup_name"] = d.suggested_filename
        out["backup_top_code"] = data.get("userCode")
        out["backup_local_code"] = (data.get("local") or {}).get("userCode")
        out["backup_xp"] = (data.get("local") or {}).get("xp")

        # 6) 불러오기 — 파일 코드가 시트에 뜨고, 병합은 지금 코드 유지
        await page.click('[data-act="backup"]')
        await page.wait_for_timeout(600)
        data["userCode"] = "ZZZZZZ" if code != "ZZZZZZ" else "YYYYYY"
        data["local"]["userCode"] = data["userCode"]
        data["local"]["xp"] = 9999
        alt = "/workspace/tw-hub/qa/_v26_backup_other.json"
        json.dump(data, open(alt, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
        await page.set_input_files("#backupFile", alt)
        await page.wait_for_timeout(900)
        sheet = await page.text_content("#sheet")
        out["import_sheet_has_code"] = data["userCode"] in sheet
        out["import_sheet_text"] = sheet[:400]
        await page.screenshot(path=f"{SHOTS}/08_import_sheet_390.png")
        await page.click('[data-backup-mode="merge"]')
        await page.wait_for_timeout(900)
        st2 = await page.evaluate("JSON.parse(localStorage.getItem('twhub.v1'))")
        out["merge_keeps_code"] = st2.get("userCode") == code
        out["merge_xp"] = st2.get("xp")

        # 7) 덮어쓰기 — 파일 코드로 바뀌고 그 코드가 표시된다
        await page.evaluate("location.hash='#/me'")
        await page.wait_for_timeout(700)
        OUT["stage"] = "reopen_backup"
        await page.click('[data-act="backup"]')
        await page.wait_for_timeout(700)
        OUT["sheet_open2"] = await page.is_visible("#sheetHost #backupFile")
        OUT["sheet_html_head"] = (await page.text_content("#sheet"))[:200]
        await page.screenshot(path=f"{SHOTS}/09a_reopen_390.png")
        await page.set_input_files("#backupFile", alt)
        await page.wait_for_timeout(900)
        await page.click('[data-backup-mode="overwrite"]')
        await page.wait_for_timeout(900)
        st3 = await page.evaluate("JSON.parse(localStorage.getItem('twhub.v1'))")
        out["overwrite_code"] = st3.get("userCode")
        out["overwrite_shown"] = (await page.text_content(".me-code .code-row b") or "").strip()
        out["overwrite_xp"] = st3.get("xp")
        await page.screenshot(path=f"{SHOTS}/09_overwrite_code_390.png")

        out["console_errors"] = errs[:8]
        out["overflow"] = await page.evaluate("document.documentElement.scrollWidth>innerWidth+1")
        await b.close()


try:
    asyncio.run(main())
except Exception as e:
    OUT["exception"] = repr(e)
    OUT["stage"] = OUT.get("stage")
finally:
    print(json.dumps(OUT, ensure_ascii=False, indent=2))
