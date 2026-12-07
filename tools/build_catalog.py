#!/usr/bin/env python3
"""Builds catalog.json (what the app reads) and rust/src/catalog_gen.rs (what the wasm embeds)."""
import json
import hashlib
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from jsdata import parse_block

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TWP = os.path.join(ROOT, "..", "TWP-repo")
WAH = os.path.join(ROOT, "..", "WAH")

twp_src = open(os.path.join(TWP, "index.html"), encoding="utf-8").read()
wah_src = open(os.path.join(WAH, "index.html"), encoding="utf-8").read()

twp = parse_block(twp_src, "const projects=")
labs = parse_block(wah_src, "const LAB_APPS = ")
minis = parse_block(wah_src, "const MINI_GAMES = ")

REL = {  # TWP releases rail -> version / date
    "albalog": ("v4.5", "2026-12-05"),
    "moneylog": ("v2.0", "2026-12-03"),
    "novel": ("v1.1", "2026-12-03"),
    "burger": ("v13", "2026-12-01"),
}

CAT = {
    "도구": "webapp",
    "생산성": "webapp",
    "업무·시뮬": "webapp",
    "교육": "webapp",
    "라이프": "webapp",
    "생활·주문": "webapp",
    "글·창작": "webapp",
    "게임·실험": "game",
}
KIND = {
    "webapp": "WEB APP",
    "game": "GAME",
    "lab": "LAB",
}

# old GitHub Pages paths -> folders carried into the unified hub


ORDER = [
    "albalog", "draftxi", "burger", "notes", "moneylog", "novel", "abyssblade", "shadowduel",
    "voice", "room", "cafe", "sermon", "qt", "bma", "albajangbu", "medical", "nexus", "serviq",
    "wms", "devportal", "sports", "gag", "soccer", "twp", "wah", "rust-engine",
    "lab-orbit", "lab-pocket", "lab-budget", "lab-splitpay", "lab-qrpass", "lab-snapstudio",
    "lab-sleepwave", "lab-typerace", "lab-typetaxi", "lab-typedefense", "arcade",
]


def order_of(iid):
    return ORDER.index(iid) + 1 if iid in ORDER else 99


def hue_of(text):
    h = int(hashlib.md5(text.encode()).hexdigest()[:8], 16)
    return h


def clean(s):
    return re.sub(r"\s+", " ", str(s)).strip()


items = []

NAME_FIX = {"gag": "킹받는 연구소 (Gag Hub)", "notes": "모아노트"}

for p in twp:
    url = LOCAL.get(p.get("url", ""), p.get("url", ""))
    cat = CAT.get(p.get("category", ""), "webapp")
    if p["id"] in ("sports", "wah"):
        cat = "lab"
    ver, date = REL.get(p["id"], ("", "2026-12-03"))
    name = NAME_FIX.get(p["id"], clean(p["name"]))
    m = re.match(r"^(.*?)\s*\(([^)]*v\d[^)]*)\)$", name)
    if m:
        name = m.group(1).strip()
        ver = ver or m.group(2)
    items.append({
        "id": p["id"],
        "name": name,
        "sub": clean(p.get("caption", "")),
        "desc": clean(p.get("description", "")),
        "cat": cat,
        "kind": KIND[cat],
        "tags": [clean(t) for t in p.get("tags", []) if t][:8],
        "stack": [clean(t) for t in p.get("stack", []) if t][:9],
        "feats": [clean(f) for f in p.get("features", []) if f][:7],
        "why": clean(p.get("platform", "")),
        "data": clean(p.get("storage", "")),
        "ver": ver,
        "date": date,
        "url": url,
        "glyph": clean(p.get("visual", "")),
        "hue": hue_of(p["id"]),
        "kw": clean(" ".join([p.get("category", ""), p.get("platform", "")])),
        "order": order_of(p["id"]),
    })


# Rust WASM engine card (in-page)
items.append({
    "id": "rust-engine",
    "name": "Rust WASM 엔진",
    "sub": "검색·초성 인덱스·랭킹을 돌리는 웹어셈블리",
    "desc": "이 허브의 검색은 자바스크립트가 아니라 Rust로 짠 엔진이 처리합니다. 초성(ㅇㅂㄹㄱ → 알바로그)과 "
            "부분 문자열, 태그, 즐겨찾기·최근 실행 가중치를 한 번에 계산하고 걸린 시간을 마이크로초로 돌려줍니다. "
            "랩 탭에서 초성 변환과 벤치마크를 직접 돌려볼 수 있습니다.",
    "cat": "lab", "kind": "ENGINE",
    "tags": ["Rust", "WebAssembly", "초성 검색", "랭킹"],
    "stack": ["Rust", "wasm32-unknown-unknown", "WebAssembly", "Vanilla JS"],
    "feats": ["초성·부분 문자열·다중 토큰 검색", "즐겨찾기·최근 실행 가중 랭킹", "검색 시간 실측 표시", "초성 변환·벤치마크 랩"],
    "why": "이 페이지에 내장", "data": "카탈로그를 wasm 바이너리에 컴파일", "ver": "1.0.0", "date": "2026-12-07",
    "url": "#lab", "glyph": "🦀", "hue": 18, "kw": "rust wasm 엔진 검색 초성", "order": 40,
})

# WAH built-in LAB apps
LAB_CAT = {
    "typerace": "game", "typetaxi": "game", "typedefense": "game",
}
for i, l in enumerate(labs):
    items.append({
        "id": "lab-" + l["id"],
        "name": clean(l["name"]),
        "sub": clean(l["desc"]),
        "desc": "APPVERSE 안에서 바로 실행되는 내장 앱입니다. 서버 없이 브라우저 저장소만 씁니다. " + clean(l["desc"]),
        "cat": LAB_CAT.get(l["id"], "lab"),
        "kind": "LAB",
        "tags": [clean(l["kind"]), "내장 앱", "오프라인"],
        "stack": ["HTML5", "CSS3", "Vanilla JS", "localStorage"],
        "feats": [clean(l["desc"])],
        "why": "허브 내장", "data": "브라우저 로컬 저장", "ver": "1.0", "date": "2026-12-03",
        "url": "./lab/#/lab/" + l["id"], "glyph": l["emoji"], "hue": hue_of(l["id"]),
        "kw": clean(l["kind"] + " lab 내장"), "order": 50 + i,
    })

# arcade, one card that keeps all 60 mini games reachable and searchable
mini_kw = " ".join(m["name"] + " " + m["desc"] + " " + m["type"] for m in minis)
items.append({
    "id": "arcade",
    "name": "APPVERSE 아케이드",
    "sub": "미니게임 54종 — 스도쿠·지뢰찾기·체스·오목까지",
    "desc": "터치 한 번으로 시작하는 짧은 게임 54종입니다. 반응속도·기억력 같은 순발력 게임부터 스도쿠, 지뢰찾기, "
            "체스, 오목, 장기, 하노이 탑, 네모로직 같은 퍼즐까지 들어 있고 기록은 이 기기에만 남습니다.",
    "cat": "game", "kind": "ARCADE",
    "tags": ["미니게임", "퍼즐", "아케이드", "오프라인"],
    "stack": ["HTML5", "Canvas", "Vanilla JS", "localStorage"],
    "feats": ["미니게임 54종", "게임별 최고 기록 저장", "오프라인 실행"],
    "why": "허브 내장", "data": "localStorage", "ver": "3.0", "date": "2026-12-03",
    "url": "./lab/#/mini", "glyph": "🎮", "hue": 285, "kw": mini_kw, "order": 60,
})

for n, it in enumerate(items):
    it["sortOrder"] = order_of(it["id"])

items.sort(key=lambda i: (i["sortOrder"], i["id"]))
out = {
    "format": "tw-hub-catalog",
    "schemaVersion": 1,
    "generatedAt": "2026-12-07",
    "items": items,
}
os.makedirs(os.path.join(ROOT, "rust", "src"), exist_ok=True)
with open(os.path.join(ROOT, "catalog.json"), "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, separators=(",", ":"))


def rs(s):
    return '"' + s.replace("\\", "\\\\").replace('"', '\\"').replace("\n", " ").replace("\t", " ") + '"'


def rsarr(a):
    return "&[" + ", ".join(rs(x) for x in a) + "]"


lines = [
    "// generated by tools/build_catalog.py — do not edit by hand",
    "#[derive(Clone, Copy)]",
    "pub struct Item {",
    "    pub id: &'static str,",
    "    pub name: &'static str,",
    "    pub sub: &'static str,",
    "    pub desc: &'static str,",
    "    pub cat: &'static str,",
    "    pub kind: &'static str,",
    "    pub tags: &'static [&'static str],",
    "    pub stack: &'static [&'static str],",
    "    pub url: &'static str,",
    "    pub ver: &'static str,",
    "    pub date: &'static str,",
    "    pub glyph: &'static str,",
    "    pub kw: &'static str,",
    "    pub ord: u32,",
    "}",
    "",
    "pub static ITEMS: &[Item] = &[",
]
for it in items:
    lines.append("    Item {")
    for k in ("id", "name", "sub", "cat", "kind"):
        lines.append("        %s: %s," % (k, rs(it[k])))
    hay = it["desc"] if len(it["desc"]) <= 220 else it["desc"][:220] + "…"
    lines.append("        desc: %s," % rs(hay))
    lines.append("        tags: %s," % rsarr(it["tags"]))
    lines.append("        stack: %s," % rsarr(it["stack"]))
    for k in ("url", "ver", "date", "glyph", "kw"):
        lines.append("        %s: %s," % (k, rs(it[k])))
    lines.append("        ord: %d," % it["sortOrder"])
    lines.append("    },")
lines.append("];")
with open(os.path.join(ROOT, "rust", "src", "catalog_gen.rs"), "w", encoding="utf-8") as f:
    f.write("\n".join(lines) + "\n")

print("items:", len(items))
print("catalog.json bytes:", os.path.getsize(os.path.join(ROOT, "catalog.json")))
from collections import Counter
print(Counter(i["cat"] for i in items))
for i in items:
    print(" ", i["cat"], i["id"], "|", i["name"], "|", i["url"], "|", i["ver"])
