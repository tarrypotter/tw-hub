"""TW HUB 2.5.0 — 'Safari에서 열기' / 브라우저 선택 시트 검증 (로컬 서버)

확인 항목
 A. iOS standalone: '새 탭에서 열기' 시트가 뜨고(조기 반환 없음) '지금 앱(Safari 엔진)' + Safari 행이 보인다
 B. Safari 행 클릭: x-safari- 시도 → 1.5초 뒤 복사 폴백 + 상태 문구
 C. 화면을 떠났을 때(visibilitychange): '넘어갑니다' 문구
 D. iOS 설치 시트: 'Safari에서 열기' 버튼 + 길게 누를 주소 줄 + 새 단계 문구
 E. iOS 비standalone(Safari): 버튼은 있지만 steps는 공유(□↑) 경로
 F. Android standalone: '지금 앱' 행, intent 행, Safari 버튼 없음
 G. 데스크톱: Safari 관련 UI 없음, 새 창 행 동작
"""
import asyncio, json, os, subprocess, sys, time
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "qa/shots/share3")
PORT = 8899
BASE = "http://127.0.0.1:%d/" % PORT
os.makedirs(OUT, exist_ok=True)

UA_IOS = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 "
          "(KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1")
UA_IOS_STANDALONE = UA_IOS  # 홈 화면 앱도 UA는 같다(navigator.standalone만 다르다)
UA_IOS_KAKAO = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 "
                "(KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.4.5")
UA_ANDROID = ("Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) "
              "Chrome/126.0.0.0 Mobile Safari/537.36")
UA_DESKTOP = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) "
              "Chrome/126.0.0.0 Safari/537.36")

CLIP_MOCK = """
(() => {
  window.__clip = [];
  window.__clipMode = 'ok';
  try {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async (t) => { if (window.__clipMode === 'fail') throw new Error('denied'); window.__clip.push(t); },
      readText: async () => (window.__clip[window.__clip.length - 1] || '')
    }});
  } catch (e) {}
  document.execCommand = () => window.__clipMode !== 'fail';
})();
"""

STATE = "localStorage.setItem('twhub.v1', JSON.stringify({coins:10, owned:['draftxi'], settings:{onboarded:true, theme:'dark'}}));"


async def boot(p, ua, standalone=False, width=390, height=844):
    b = await p.chromium.launch()
    ctx = await b.new_context(viewport={"width": width, "height": height}, device_scale_factor=2,
                              is_mobile=width < 800, has_touch=width < 800, user_agent=ua)
    await ctx.add_init_script(CLIP_MOCK)
    await ctx.add_init_script(STATE)
    if standalone:
        await ctx.add_init_script(
            "Object.defineProperty(navigator, 'standalone', { configurable: true, get: () => true });")
    pg = await ctx.new_page()
    errs = []
    pg.on("console", lambda m: errs.append("console:" + m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append("pageerror:" + str(e)))
    await pg.goto(BASE, wait_until="load")
    await pg.wait_for_timeout(2200)
    return b, ctx, pg, errs


async def reset_ui(pg):
    await pg.evaluate("""() => {
      const scrim = document.querySelector('.sheet-scrim'); if (scrim) scrim.click();
      const dc = document.querySelector('[data-close-drawer]'); if (dc) dc.click();
    }""")
    await pg.wait_for_timeout(600)


async def close_sheet(pg):
    await pg.evaluate("() => { const s = document.querySelector('.sheet-scrim'); if (s) s.click(); }")
    await pg.wait_for_timeout(450)


async def open_target_sheet(pg, app_id="draftxi"):
    await reset_ui(pg)
    await pg.evaluate("location.hash='#/works'")
    await pg.wait_for_timeout(900)
    await pg.click('#grid .card[data-id="%s"] .card-open' % app_id)
    await pg.wait_for_timeout(700)
    await pg.click('[data-target-open="%s"]' % app_id)
    await pg.wait_for_timeout(500)


async def open_install_sheet(pg, app_id="draftxi"):
    await reset_ui(pg)
    await pg.evaluate("location.hash='#/works'")
    await pg.wait_for_timeout(900)
    await pg.click('#grid .card[data-id="%s"] .card-open' % app_id)
    await pg.wait_for_timeout(700)
    await pg.click('[data-unlock="%s"]' % app_id)
    await pg.wait_for_timeout(600)


SHEET_INFO = """() => {
  const s = document.querySelector('#sheet');
  if (!s || s.hidden) return {open:false};
  const rows = [...s.querySelectorAll('.target')].map(t => ({
    target: t.dataset.target || '', cur: t.classList.contains('is-cur'),
    name: (t.querySelector('.tt b')||{}).textContent || '',
    sub: (t.querySelector('.tt small')||{}).textContent || ''}));
  const status = s.querySelector('#installStatus, #targetStatus');
  const url = s.querySelector('.inst-url-v');
  return {
    open: true,
    head: (s.querySelector('h2')||{}).textContent || '',
    sub: (s.querySelector('.sh-sub')||{}).textContent || '',
    rows,
    steps: [...s.querySelectorAll('.install-steps li')].map(l => l.textContent),
    safariBtn: !!s.querySelector('[data-install-safari]'),
    urlLine: url ? url.textContent : null,
    status: status ? (status.hidden ? null : status.textContent) : null,
    tone: status ? status.dataset.tone : null
  };
}"""


async def main():
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1"],
                           cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1.2)
    res = {"build": None}
    try:
        async with async_playwright() as p:
            # ── A/B/C. iOS standalone
            b, ctx, pg, errs = await boot(p, UA_IOS_STANDALONE, standalone=True)
            res["build"] = await pg.get_attribute('meta[name="tw-build"]', "content")
            res["A_standalone_target_sheet"] = await pg.evaluate(
                "() => { location.hash='#/works'; return 1 }") and None
            await open_target_sheet(pg)
            res["A"] = await pg.evaluate(SHEET_INFO)
            await pg.screenshot(path=OUT + "/local_01_ios_standalone_target_sheet.png")
            # Safari 행 클릭 → 실패 폴백
            await pg.click('.target[data-target="safari"]')
            await pg.wait_for_timeout(300)
            res["B_busy"] = await pg.evaluate(SHEET_INFO)
            await pg.screenshot(path=OUT + "/local_02_ios_safari_busy.png")
            await pg.wait_for_timeout(1700)
            res["B_fallback"] = await pg.evaluate(SHEET_INFO)
            res["B_clip"] = await pg.evaluate("window.__clip")
            await pg.screenshot(path=OUT + "/local_03_ios_safari_fallback.png")
            res["A_errs"] = errs
            await b.close()

            # ── C. 화면을 떠난 경우
            b, ctx, pg, errs = await boot(p, UA_IOS_STANDALONE, standalone=True)
            await open_target_sheet(pg)
            await pg.click('.target[data-target="safari"]')
            await pg.evaluate("""() => {
              Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
              document.dispatchEvent(new Event('visibilitychange'));
              window.dispatchEvent(new Event('pagehide'));
            }""")
            await pg.wait_for_timeout(1700)
            res["C_left"] = await pg.evaluate(SHEET_INFO)
            res["C_clip"] = await pg.evaluate("window.__clip")
            res["C_errs"] = errs
            await b.close()

            # ── D. iOS standalone 설치 시트
            b, ctx, pg, errs = await boot(p, UA_IOS_STANDALONE, standalone=True)
            await open_install_sheet(pg)
            res["D"] = await pg.evaluate(SHEET_INFO)
            await pg.screenshot(path=OUT + "/local_04_ios_standalone_install.png")
            await pg.click('[data-install-safari]')
            await pg.wait_for_timeout(300)
            res["D_busy"] = await pg.evaluate(SHEET_INFO)
            await pg.wait_for_timeout(1700)
            res["D_fallback"] = await pg.evaluate(SHEET_INFO)
            res["D_clip"] = await pg.evaluate("window.__clip")
            await pg.screenshot(path=OUT + "/local_05_ios_install_fallback.png")
            res["D_errs"] = errs
            await b.close()

            # ── E. iOS Safari (비standalone)
            b, ctx, pg, errs = await boot(p, UA_IOS)
            await open_install_sheet(pg)
            res["E"] = await pg.evaluate(SHEET_INFO)
            await pg.screenshot(path=OUT + "/local_06_ios_safari_install.png")
            res["E_errs"] = errs
            await b.close()

            # ── F. Android standalone
            b, ctx, pg, errs = await boot(p, UA_ANDROID, standalone=True)
            await open_target_sheet(pg)
            res["F"] = await pg.evaluate(SHEET_INFO)
            await pg.screenshot(path=OUT + "/local_07_android_standalone_target.png")
            await open_install_sheet(pg)
            res["F_install"] = await pg.evaluate(SHEET_INFO)
            await pg.screenshot(path=OUT + "/local_08_android_install.png")
            res["F_errs"] = errs
            await b.close()

            # ── G. 데스크톱
            b, ctx, pg, errs = await boot(p, UA_DESKTOP, width=1280, height=860)
            await open_target_sheet(pg)
            res["G"] = await pg.evaluate(SHEET_INFO)
            await pg.screenshot(path=OUT + "/local_09_desktop_target.png")
            await pg.click('.target[data-target="newwin"]')
            await pg.wait_for_timeout(700)
            res["G_newwin"] = await pg.evaluate(SHEET_INFO)
            await open_install_sheet(pg)
            res["G_install"] = await pg.evaluate(SHEET_INFO)
            await pg.screenshot(path=OUT + "/local_10_desktop_install.png")
            res["G_errs"] = errs
            await b.close()

            # ── H. 잠긴 앱: 주소 줄이 보이지 않는다(설치 시트 대신 해금 시트)
            b, ctx, pg, errs = await boot(p, UA_IOS_STANDALONE, standalone=True)
            await pg.evaluate("localStorage.setItem('twhub.v1', JSON.stringify({coins:0, owned:[], settings:{onboarded:true}}))")
            await pg.reload(wait_until="load")
            await pg.wait_for_timeout(1500)
            await pg.evaluate("location.hash='#/works'")
            await pg.wait_for_timeout(800)
            await pg.click('#grid .card[data-id="albalog"] .card-open')
            await pg.wait_for_timeout(600)
            await pg.click('[data-locked-open="albalog"]')
            await pg.wait_for_timeout(500)
            res["H_locked_sheet"] = await pg.evaluate(SHEET_INFO)
            res["H_leaks_url"] = await pg.evaluate("() => /https?:\\/\\//.test(document.querySelector('#sheet').innerHTML)")
            await pg.screenshot(path=OUT + "/local_11_locked_target.png")
            res["H_errs"] = errs
            await b.close()

            # ── K. Android 비standalone: 현재 Chrome 행이 중복되지 않는다
            b, ctx, pg, errs = await boot(p, UA_ANDROID)
            await open_target_sheet(pg)
            res["K"] = await pg.evaluate(SHEET_INFO)
            await pg.screenshot(path=OUT + "/local_15_android_target.png")
            res["K_errs"] = errs
            await b.close()

            # ── L. iOS Safari 비standalone: Safari 행이 '지금 브라우저'로만 한 번
            b, ctx, pg, errs = await boot(p, UA_IOS)
            await open_target_sheet(pg)
            res["L"] = await pg.evaluate(SHEET_INFO)
            await pg.screenshot(path=OUT + "/local_16_ios_safari_target.png")
            res["L_errs"] = errs
            await b.close()

            # ── J. iOS 카카오톡 인앱
            b, ctx, pg, errs = await boot(p, UA_IOS_KAKAO)
            await open_install_sheet(pg)
            res["J"] = await pg.evaluate(SHEET_INFO)
            await pg.screenshot(path=OUT + "/local_14_ios_kakao_install.png")
            res["J_errs"] = errs
            await b.close()

            # ── I. 라이트 테마에서 새 UI 대비
            b, ctx, pg, errs = await boot(p, UA_IOS_STANDALONE, standalone=True)
            await pg.click('#themeBtn')
            await pg.wait_for_timeout(700)
            await open_install_sheet(pg)
            await pg.screenshot(path=OUT + "/local_12_light_install.png")
            res["I_theme"] = await pg.get_attribute('html', 'data-theme')
            await open_target_sheet(pg)
            await pg.screenshot(path=OUT + "/local_13_light_target.png")
            res["I_errs"] = errs
            await b.close()
    finally:
        srv.terminate()
    with open(os.path.join(ROOT, "qa/safari_fix_results.json"), "w") as f:
        json.dump(res, f, ensure_ascii=False, indent=2)
    print(json.dumps(res, ensure_ascii=False, indent=2))


asyncio.run(main())
