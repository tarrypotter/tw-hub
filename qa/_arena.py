import asyncio, json
from playwright.async_api import async_playwright
BASE="http://localhost:8899/type-arena/"
SHOTS="qa/shots/v2"
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); ctx=await b.new_context(viewport={"width":390,"height":844})
        pg=await ctx.new_page(); errs=[]
        pg.on("console", lambda m: errs.append(m.text) if m.type=="error" else None)
        pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto(BASE, wait_until="domcontentloaded"); await pg.wait_for_timeout(1200)
        out={}
        for mode in ["typerace","typetaxi","typedefense"]:
            await pg.click(f'[data-mode="{mode}"]'); await pg.wait_for_timeout(900)
            fr=[f for f in pg.frames if f!=pg.main_frame][-1]
            out[mode]=(await fr.inner_text("body"))[:70].replace("\n"," ")
            await pg.screenshot(path=f"{SHOTS}/30_arena_{mode}_390.png")
        # seed records into the native keys then check unified records
        await pg.evaluate("""() => {
          localStorage.setItem('appverse.typing.race.best.v2.pack1.normal','41.2');
          localStorage.setItem('appverse.typing.taxi.best.v2.hard','980');
          localStorage.setItem('appverse.typing.defense.best.v2.easy','120');
          localStorage.setItem('typearena.v1', JSON.stringify({v:1, records:{
            'appverse.typing.race.best.v2.pack1.normal':'41.2',
            'appverse.typing.taxi.best.v2.hard':'980',
            'appverse.typing.defense.best.v2.easy':'120'}}));
        }""")
        await pg.reload(wait_until="domcontentloaded"); await pg.wait_for_timeout(1000)
        await pg.click('[data-act="records"]'); await pg.wait_for_timeout(500)
        out["records"]=(await pg.inner_text("#panel")).replace("\n"," | ")[:220]
        await pg.screenshot(path=f"{SHOTS}/31_arena_records_390.png")
        await pg.click("[data-close]")
        await pg.wait_for_timeout(400)
        await ctx.set_offline(True)
        await pg.goto("http://localhost:8899/type-arena/", wait_until="domcontentloaded"); await pg.wait_for_timeout(1500)
        out["offline"]=[await pg.title(), await pg.eval_on_selector_all(".mode","e=>e.length")]
        await pg.screenshot(path=f"{SHOTS}/32_arena_offline_390.png")
        await ctx.set_offline(False)
        out["errors"]=errs[:5]
        print(json.dumps(out,ensure_ascii=False,indent=1))
        await b.close()
asyncio.run(main())
