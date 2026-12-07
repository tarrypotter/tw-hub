import asyncio, json
from playwright.async_api import async_playwright
SITES=[("gag","https://tarrypotter.github.io/Gag-Hub/"),("orbit","https://tarrypotter.github.io/orbit/"),("arena","https://tarrypotter.github.io/type-arena/")]
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); out={}
        for key,url in SITES:
            ctx=await b.new_context(viewport={"width":390,"height":844})
            pg=await ctx.new_page(); errs=[]
            pg.on("pageerror", lambda e: errs.append(str(e)))
            await pg.goto(url, wait_until="domcontentloaded"); await pg.wait_for_timeout(2500)
            reg=await pg.evaluate("navigator.serviceWorker.getRegistrations().then(r=>r.map(x=>x.scope))")
            man=await pg.evaluate("""async()=>{const l=document.querySelector('link[rel=manifest]');if(!l)return null;const r=await fetch(l.href);const j=await r.json();return {name:j.name,display:j.display,start:j.start_url,scope:j.scope,icons:(j.icons||[]).length}}""")
            await ctx.set_offline(True)
            await pg.goto(url, wait_until="domcontentloaded"); await pg.wait_for_timeout(2000)
            off=[await pg.title()]
            await ctx.set_offline(False)
            out[key]={"sw":reg,"manifest":man,"offline_title":off,"errs":errs[:3]}
            await ctx.close()
        print(json.dumps(out,ensure_ascii=False,indent=1)); await b.close()
asyncio.run(main())
