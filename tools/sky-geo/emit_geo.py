import json, math, os

HERE = os.path.dirname(os.path.abspath(__file__))
g = json.load(open(os.path.join(HERE, "geo_raw.json")))

B_OFF = (0.0, -560.0)

LABELS = {
    "A": ("산내IC ↔ 봉안리(세종 맥날 DT)", "산내IC · 옥계동 · 가오동 · 판암 · 대동역 · 대전역 · 복합터미널 · 한남대 · 세종 정부청사 · 세종월드교회 · 고운동 · 맥도날드 DT점"),
    "B": ("대전정부청사 ↔ 정부세종청사", "대전정부청사 · 유성온천 · 반석 · 외삼 · 금남 · 세종터미널 · 나성 · 정부세종청사"),
}
DESC = {
    "A": "실측 58.6km · 12역 · 대전 동구에서 세종 봉안리까지",
    "B": "실측 27.6km · 8역 · 대전 서구에서 정부세종청사까지",
}


def fmt(v):
    s = ("%.2f" % v).rstrip("0").rstrip(".")
    return s if s not in ("", "-0") else "0"


def emit(route, offx, offz):
    lines = []
    lines.append("    len: %s," % fmt(route["len"]))
    pts = route["pts"]
    lines.append("    pts: [")
    row = []
    for p in pts:
        row.append("[%s,%s]" % (fmt(p[0] + offx), fmt(p[1] + offz)))
        if len(row) == 8:
            lines.append("      " + ",".join(row) + ",")
            row = []
    if row:
        lines.append("      " + ",".join(row) + ",")
    lines.append("    ],")
    lines.append("    stations: [")
    for s in route["stations"]:
        lines.append('      { name: "%s", en: "%s", land: "%s", lat: %s, lng: %s, s: %s, x: %s, z: %s },' % (
            s["name"], s["en"], s["land"], fmt(s["lat"]), fmt(s["lng"]), fmt(s["s"]),
            fmt(s["x"] + offx), fmt(s["z"] + offz)))
    lines.append("    ],")
    lines.append("    rivers: [")
    for r in route["rivers"]:
        lines.append('      { name: "%s", s: %s, angle: %s, w: %s },' % (
            r["name"], fmt(r["s"]), fmt(r["angle"]), fmt(r["w"])))
    lines.append("    ],")
    lines.append("    water: [")
    for w in route["water"]:
        pts2 = ",".join("[%s,%s]" % (fmt(p[0] + offx), fmt(p[1] + offz)) for p in w["pts"])
        lines.append('      { name: "%s", w: %s, pts: [%s] },' % (w["name"], fmt(w["w"]), pts2))
    lines.append("    ],")
    lines.append('    boundary: { s: %s },' % fmt(route["boundary"]["s"]))
    b = route["bounds"]
    lines.append("    bounds: { minX: %s, maxX: %s, minZ: %s, maxZ: %s }," % (
        fmt(b["minX"] + offx), fmt(b["maxX"] + offx), fmt(b["minZ"] + offz), fmt(b["maxZ"] + offz)))
    return "\n".join(lines)


out = []
out.append("/* 하늘열차 3D — 대전·세종 실측 정렬 (자동 생성 · 런타임 외부 호출 없음)")
out.append("   역 좌표: Google/Kakao 지도 geocode 실측값")
out.append("   도로 형상: OSRM(OpenStreetMap) 자동차 경로를 단순화·평활화한 정렬")
out.append("   좌표계: 미터(1:16 축척) · X=동쪽 진행, Z=남쪽(진행 오른쪽)")
out.append("*/")
out.append("")
out.append("export const SCALE = 1 / 16;")
out.append("export const PROJECTION = { lat0: 36.4, lng0: 127.35 };")
out.append("")
out.append("export const ROUTES = {")
for key in ("A", "B"):
    offx, offz = (0.0, 0.0) if key == "A" else B_OFF
    out.append("  %s: {" % key)
    out.append('    id: "%s",' % key)
    out.append('    label: "%s",' % LABELS[key][0])
    out.append('    sub: "%s",' % LABELS[key][1])
    out.append('    desc: "%s",' % DESC[key])
    out.append(emit(g[key], offx, offz))
    out.append("  },")
out.append("};")
out.append("")
out.append("export default ROUTES;")
out.append("")
open(os.path.join(HERE, "..", "..", "sky-transit", "route-geo.js"), "w").write("\n".join(out))
print("route-geo.js", os.path.getsize(os.path.join(HERE, "..", "..", "sky-transit", "route-geo.js")), "bytes")
