import asyncio, json
from playwright.async_api import async_playwright
OUT="/workspace/tw-hub/qa/shots/v2/fix"
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); ctx=await b.new_context(viewport={"width":390,"height":844}, locale="ko-KR", is_mobile=True, has_touch=True, device_scale_factor=2)
        pg=await ctx.new_page(); errs=[]
        pg.on("console", lambda m: errs.append(m.text[:160]) if m.type=="error" else None)
        pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
        await pg.goto("https://tarrypotter.github.io/type-arena/", wait_until="load"); await pg.wait_for_timeout(1200)
        await pg.click('[data-mode="typedefense"]'); await pg.wait_for_timeout(1500)
        f=None
        for x in pg.frames:
            if x==pg.main_frame: continue
            try:
                el=await x.frame_element()
                vis=await el.evaluate("e=>{const r=e.getBoundingClientRect(); return r.width>0 && getComputedStyle(e).display!=='none'}")
                if vis: f=x
            except Exception: pass
        await f.click("#startBtn", timeout=8000); await pg.wait_for_timeout(700)
        out={}
        for i in range(80):
            word=await f.evaluate("""()=>{const p=document.querySelector('#prompt'); if(!p||p.className.includes('idle')) return ''; const d=p.querySelector('.done'),n=p.querySelector('.next'),r=p.querySelector('.rest'); return ((d?d.textContent:'')+(n?n.textContent:'')+(r?r.textContent:'')).trim();}""")
            if word:
                await f.fill("#typed", word)
                await asyncio.sleep(0.05)
            done=await f.evaluate("()=>{const o=document.querySelector('#resultOverlay'); return !!(o&&!o.hidden)}")
            if done: break
            await asyncio.sleep(0.5)
        out["game_over"]=await f.evaluate("()=>{const o=document.querySelector('#resultOverlay'); return !!(o&&!o.hidden)}")
        out["result"]=await f.evaluate("()=>({title:document.querySelector('#resultTitle')?.innerText, sub:document.querySelector('#resultSub')?.innerText, score:document.querySelector('#rScore')?.innerText, best:document.querySelector('#bestLine')?.innerText})")
        out["best_keys"]=await f.evaluate("()=>{const k={};for(let i=0;i<localStorage.length;i++){const n=localStorage.key(i); if(n.includes('typing.defense')) k[n]=localStorage.getItem(n);} return k}")
        await pg.screenshot(path=f"{OUT}/arena_defense_finish.png")
        out["errors"]=errs[:5]
        print(json.dumps(out, ensure_ascii=False, indent=1))
        await b.close()
asyncio.run(main())
