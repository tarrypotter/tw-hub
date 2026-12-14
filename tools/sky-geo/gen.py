# -*- coding: utf-8 -*-
"""대전–세종 하늘열차 정렬 생성기.

OSRM 실측 도로 형상 + 실제 역 좌표 → 3D 로컬 좌표(route-geo.js).
역은 정확한 점으로 곡선 위에 남기고, 역에서의 접선은 들어오고 나가는 방향의
이등분선으로 잡는다. 구간은 3차 Hermite(Catmull-Rom 형) 스플라인으로 이어
곡률이 구간 전체에 퍼지게 한다(역 앞뒤에서 꺾이는 모서리 없음).
"""
import json, math, os

HERE = os.path.dirname(os.path.abspath(__file__))
R = 6371000.0
SCALE = 1.0 / 16.0
STEP_SCENE = 2.2
DP_TOL_SCENE = 42.0

LAT0, LNG0 = 36.40, 127.35

A_ST = [
    ("산내IC", "Sannae IC", "ic", 36.2819967, 127.4485347),
    ("옥계동", "Okgye-dong", "apart", 36.2970907, 127.4521034),
    ("가오동", "Gao-dong", "shops", 36.3080819, 127.4595601),
    ("판암", "Panam", "plaza", 36.3168960, 127.4582640),
    ("대동역", "Daedong Stn.", "subway", 36.3294470, 127.4429700),
    ("대전역", "Daejeon Stn.", "ktx", 36.3323260, 127.4342110),
    ("복합터미널", "Bus Terminal", "terminal", 36.3516567, 127.4374114),
    ("한남대", "Hannam Univ.", "campus", 36.3546616, 127.4210188),
    ("세종 정부청사", "Sejong Gov.", "gov", 36.5060684, 127.2664410),
    ("세종월드교회", "Sejong World Church", "church", 36.4823281, 127.2537709),
    ("고운동", "Goun-dong", "resid", 36.5197451, 127.2366370),
    ("세종 맥도날드 DT점", "McDonald's DT", "mcd", 36.4985778, 127.2272771),
]
B_ST = [
    ("대전정부청사", "Daejeon Gov.", "govDaejeon", 36.3607557, 127.3843907),
    ("유성온천", "Yuseong Oncheon", "onsen", 36.3537000, 127.3415610),
    ("반석", "Banseok", "banseok", 36.3921240, 127.3146200),
    ("외삼", "Oesam", "oesam", 36.4010725, 127.3162140),
    ("금남", "Geumnam", "geumnam", 36.4641243, 127.2805143),
    ("세종터미널", "Sejong Terminal", "sejongTerminal", 36.4693680, 127.2735097),
    ("나성", "Naseong", "naseong", 36.4890989, 127.2639756),
    ("정부세종청사", "Sejong Gov.", "govSejong", 36.5060684, 127.2664410),
]

RIVERS = {
    "갑천": [(36.300, 127.322), (36.330, 127.340), (36.355, 127.356), (36.378, 127.363),
             (36.405, 127.356), (36.432, 127.368), (36.455, 127.392)],
    "유등천": [(36.278, 127.398), (36.312, 127.387), (36.334, 127.383), (36.352, 127.380)],
    "대전천": [(36.288, 127.468), (36.297, 127.452), (36.310, 127.443), (36.325, 127.434),
               (36.332, 127.428), (36.352, 127.423), (36.372, 127.421)],
    "대동천": [(36.314, 127.463), (36.322, 127.452), (36.328, 127.443)],
    "금강": [(36.477, 127.480), (36.455, 127.437), (36.440, 127.395), (36.432, 127.345),
             (36.426, 127.298), (36.436, 127.250), (36.452, 127.200)],
}
RIVER_W = {"갑천": 80, "유등천": 50, "대전천": 40, "대동천": 20, "금강": 340}
BOUNDARY = (36.4314, 127.2869)


def hav(a, b):
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    dp = p2 - p1
    dl = math.radians(b[1] - a[1])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))


def proj(p):
    return ((p[1] - LNG0) * math.cos(math.radians(LAT0)) * 111320.0,
            (p[0] - LAT0) * 110574.0)


def dp(pts, tol):
    if len(pts) < 3:
        return list(pts)
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        ax, ay = pts[a]
        bx, by = pts[b]
        dx, dy = bx - ax, by - ay
        L = math.hypot(dx, dy) or 1e-9
        best, bi = -1, -1
        for i in range(a + 1, b):
            px, py = pts[i]
            d = abs(dy * (px - ax) - dx * (py - ay)) / L
            if d > best:
                best, bi = d, i
        if best > tol:
            keep[bi] = True
            stack.append((a, bi))
            stack.append((bi, b))
    return [p for p, k in zip(pts, keep) if k]


def nearest_index(poly, p):
    best, bi = 1e18, 0
    for i, q in enumerate(poly):
        d = hav(p, q)
        if d < best:
            best, bi = d, i
    return bi, best


def seg_dist_scene(a, b, p):
    dx, dy = b[0] - a[0], b[1] - a[1]
    L2 = dx * dx + dy * dy or 1e-9
    t = max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2))
    return math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dy * t))


def insert_station(poly, p, idx):
    if hav(poly[idx], p) < 0.6:
        poly[idx] = p
        return idx
    best, bj = 1e18, idx
    for j in (idx - 1, idx):
        if 0 <= j < len(poly) - 1:
            ax, ay = proj(poly[j])
            bx, by = proj(poly[j + 1])
            d = seg_dist_scene((ax, ay), (bx, by), proj(p))
            if d < best:
                best, bj = d, j
    poly.insert(bj + 1, p)
    return bj + 1


def trim_spur(geo, ax):
    n = len(geo)
    if n < 5:
        return geo
    P = [proj(p) for p in geo]
    total = sum(math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]) for i in range(n - 1))
    pr = [((P[i][0] - P[0][0]) * ax[0] + (P[i][1] - P[0][1]) * ax[1]) for i in range(n)]
    end = pr[-1]
    if end <= 0:
        return geo
    cut, acc = 0, 0.0
    for i in range(n - 1):
        acc += math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1])
        if pr[i + 1] >= 0.22 * end or acc > 0.45 * total:
            cut = i + 1
            break
    cut2, acc = n, 0.0
    for i in range(n - 1, 0, -1):
        acc += math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])
        if pr[i - 1] <= 0.78 * end or acc > 0.45 * total:
            cut2 = i
            break
    if cut2 <= cut + 2:
        return geo
    return geo[cut:cut2]


def load_route(key, stations):
    geo = json.load(open(os.path.join(HERE, "allway.json")))[key]
    poly = [tuple(p) for p in geo]
    idxs = []
    i = 0
    for (name, en, land, lat, lng) in stations:
        ni, d = nearest_index(poly[i:], (lat, lng))
        ni += i
        ni = insert_station(poly, (lat, lng), ni)
        idxs.append(ni)
        i = ni
    out = [poly[0]]
    for k in range(len(stations) - 1):
        seg = poly[idxs[k]:idxs[k + 1] + 1]
        if k == 0 and key == "A":
            seg = [seg[0], seg[-1]]
        if k == len(stations) - 2 and key == "A":
            seg = [seg[0], seg[-1]]
        p0, p1 = proj(seg[0]), proj(seg[-1])
        L = math.hypot(p1[0] - p0[0], p1[1] - p0[1]) or 1e-9
        seg = trim_spur(seg, ((p1[0] - p0[0]) / L, (p1[1] - p0[1]) / L))
        out.extend(seg[1:])
    return out


def rot(p, ang):
    c, s = math.cos(ang), math.sin(ang)
    return (p[0] * c - p[1] * s, p[0] * s + p[1] * c)


def resample_uniform(P, step):
    out = [P[0]]
    acc = 0.0
    for i in range(len(P) - 1):
        a, b = P[i], P[i + 1]
        d = math.hypot(b[0] - a[0], b[1] - a[1])
        if d < 1e-9:
            continue
        t = 0.0
        while acc + (d - t) >= step:
            t += step - acc
            acc = 0.0
            out.append((a[0] + (b[0] - a[0]) * t / d, a[1] + (b[1] - a[1]) * t / d))
        acc += d - t
    if math.hypot(out[-1][0] - P[-1][0], out[-1][1] - P[-1][1]) > step * 0.35:
        out.append(P[-1])
    return out


def arc_table(P):
    s = [0.0]
    for i in range(len(P) - 1):
        s.append(s[-1] + math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]))
    return s


def curvature_min(P, s_tab, span=4):
    best, at = 1e18, None
    for i in range(span, len(P) - span):
        a, b, c = P[i - span], P[i], P[i + span]
        v1 = (b[0] - a[0], b[1] - a[1])
        v2 = (c[0] - b[0], c[1] - b[1])
        l1 = math.hypot(*v1)
        l2 = math.hypot(*v2)
        if l1 < 1e-6 or l2 < 1e-6:
            continue
        cosang = max(-1.0, min(1.0, (v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2)))
        ang = math.acos(cosang)
        k = ang / ((l1 + l2) / 2)
        if k > 1e-9 and 1 / k < best:
            best, at = 1 / k, (round(s_tab[i]), round(b[0]), round(b[1]))
    return best, at


def hermite(P0, T0, P1, T1, steps):
    out = []
    for k in range(steps):
        t = k / steps
        t2, t3 = t * t, t * t * t
        h00 = 2 * t3 - 3 * t2 + 1
        h10 = t3 - 2 * t2 + t
        h01 = -2 * t3 + 3 * t2
        h11 = t3 - t2
        out.append((h00 * P0[0] + h10 * T0[0] + h01 * P1[0] + h11 * T1[0],
                    h00 * P0[1] + h10 * T0[1] + h01 * P1[1] + h11 * T1[1]))
    return out


def build_spline(verts, tangents, step):
    """verts/tangents: 꼭짓점과 (스케일된) 접선 벡터."""
    out = []
    for i in range(len(verts) - 1):
        P0, P1 = verts[i], verts[i + 1]
        T0, T1 = tangents[i], tangents[i + 1]
        d = math.hypot(P1[0] - P0[0], P1[1] - P0[1])
        n = max(6, int(d / step * 3))
        out.extend(hermite(P0, (T0[0], T0[1]), P1, (T1[0], T1[1]), n))
    out.append(verts[-1])
    return out


def seg_intersect(p1, p2, p3, p4):
    d = (p2[0] - p1[0]) * (p4[1] - p3[1]) - (p2[1] - p1[1]) * (p4[0] - p3[0])
    if abs(d) < 1e-12:
        return None
    t = ((p3[0] - p1[0]) * (p4[1] - p3[1]) - (p3[1] - p1[1]) * (p4[0] - p3[0])) / d
    u = ((p3[0] - p1[0]) * (p2[1] - p1[1]) - (p3[1] - p1[1]) * (p2[0] - p1[0])) / d
    if -0.001 <= t <= 1.001 and -0.001 <= u <= 1.001:
        return (p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t, t)
    return None


def smooth_spline(verts, tan_scale):
    """꼭짓점별 접선: 역은 이등분선, 일반은 Catmull-Rom. tan_scale=역 접선 배율."""
    n = len(verts)
    tang = []
    for i in range(n):
        if i == 0:
            d = (verts[1][0] - verts[0][0], verts[1][1] - verts[0][1])
            tang.append(d)
        elif i == n - 1:
            d = (verts[-1][0] - verts[-2][0], verts[-1][1] - verts[-2][1])
            tang.append(d)
        else:
            prev = verts[i - 1]
            nxt = verts[i + 1]
            a = (verts[i][0] - prev[0], verts[i][1] - prev[1])
            b = (nxt[0] - verts[i][0], nxt[1] - verts[i][1])
            la = math.hypot(*a)
            lb = math.hypot(*b)
            ua = (a[0] / la, a[1] / la) if la > 1e-9 else (0, 0)
            ub = (b[0] / lb, b[1] / lb) if lb > 1e-9 else (0, 0)
            m = (ua[0] + ub[0], ua[1] + ub[1])
            lm = math.hypot(*m)
            if lm < 1e-4:
                m = ua
            else:
                m = (m[0] / lm, m[1] / lm)
            if i in tan_scale:
                # 역: 이등분선 방향으로 배율만큼 뻗는다 (곡률 분산)
                L = tan_scale[i] * (la + lb) * 0.5
                tang.append((m[0] * L, m[1] * L))
            else:
                # 일반점: Catmull-Rom (중심차분)
                L = 0.5 * min(la, lb) * 2.0 * 0.5
                tang.append(((nxt[0] - prev[0]) * 0.5, (nxt[1] - prev[1]) * 0.5))
    return tang


def build(key, stations):
    poly = load_route(key, stations)
    loc = [proj(p) for p in poly]
    a0, a1 = loc[0], loc[-1]
    ang = -math.atan2(a1[1] - a0[1], a1[0] - a0[0])
    loc = [rot(p, ang) for p in loc]
    st_loc = [rot(proj((lat, lng)), ang) for (_, _, _, lat, lng) in stations]

    xs = [p[0] for p in loc]
    zs = [p[1] for p in loc]
    ox = min(xs) - 30.0
    oz = (min(zs) + max(zs)) / 2.0

    def T(p):
        return ((p[0] - ox) * SCALE, (p[1] - oz) * SCALE)

    sc = [T(p) for p in loc]
    st_sc = [T(p) for p in st_loc]

    st_idx = []
    for sp in st_sc:
        best, bi = 1e18, 0
        for i, q in enumerate(sc):
            d = math.hypot(q[0] - sp[0], q[1] - sp[1])
            if d < best:
                best, bi = d, i
        st_idx.append(bi)

    # 꼭짓점: 역 + 구간별 DP 점
    verts = [st_sc[0]]
    marks = {0}
    for k in range(len(stations) - 1):
        seg = sc[st_idx[k]:st_idx[k + 1] + 1]
        seg = dp(seg, DP_TOL_SCENE)
        pts = seg[1:-1]
        for q in pts:
            if math.hypot(q[0] - verts[-1][0], q[1] - verts[-1][1]) > 55.0:
                verts.append(q)
        verts.append(st_sc[k + 1])
        marks.add(len(verts) - 1)

    # 역 접선 배율 좌표하강 최적화 (그 역 주변 최소 곡률반경 최대화)
    scale_map = {i: 0.62 for i in marks if 0 < i < len(verts) - 1}
    st_marks = [i for i in sorted(marks) if 0 < i < len(verts) - 1]

    def evaluate(sm):
        tang = smooth_spline(verts, sm)
        raw = build_spline(verts, tang, 1.2)
        dense = resample_uniform(raw, STEP_SCENE)
        s_tab = arc_table(dense)
        return dense, s_tab

    dense_all, s_tab_all = evaluate(scale_map)
    for pas in range(1):
        for i in st_marks:
            # 그 역의 호 위치
            pos = min(range(len(dense_all)), key=lambda j: math.hypot(
                dense_all[j][0] - verts[i][0], dense_all[j][1] - verts[i][1]))
            s0 = s_tab_all[pos]

            def local_min(sm):
                d2, s2 = evaluate(sm)
                lo, hi = s0 - 260, s0 + 260
                sel = [(d2[j], s2[j]) for j in range(len(d2)) if lo <= s2[j] <= hi]
                if len(sel) < 8:
                    return 0.0, d2, s2
                return curvature_min([q[0] for q in sel], [q[1] for q in sel], 3)[0], d2, s2

            bestv, bestd, bests = local_min(scale_map)
            for cand in (0.42, 0.55, 0.7, 0.85, 1.0, 1.18, 1.4, 1.7, 2.0):
                if abs(cand - scale_map[i]) < 1e-6:
                    continue
                trial = dict(scale_map)
                trial[i] = cand
                v, d2, s2 = local_min(trial)
                if v > bestv * 1.02:
                    bestv, bestd, bests, scale_map = v, d2, s2, trial
            dense_all, s_tab_all = bestd, bests
    dense0, s_tab0 = dense_all, s_tab_all
    mr, mrat = curvature_min(dense0, s_tab0)
    dense = resample_uniform(dense0, STEP_SCENE)
    # 곡률반경이 너무 작은 곳을 국소 스무딩으로 펴 준다 (역 위치는 고정)
    pin = []
    for (_, _, _, lat, lng) in stations:
        psp = T(rot(proj((lat, lng)), ang))
        pin.append(min(range(len(dense)), key=lambda j: math.hypot(dense[j][0] - psp[0],
                                                                   dense[j][1] - psp[1])))
    locked = set()
    for i in pin:
        for d in (-1, 0, 1):
            if 0 <= i + d < len(dense):
                locked.add(i + d)
    for _ in range(200):
        mrr, _at = curvature_min(dense, arc_table(dense), 3)
        if mrr >= 34:
            break
        Q = [list(q) for q in dense]
        for i in range(1, len(dense) - 1):
            if i in locked:
                continue
            Q[i][0] += 0.38 * (Q[i - 1][0] + Q[i + 1][0] - 2 * Q[i][0])
            Q[i][1] += 0.38 * (Q[i - 1][1] + Q[i + 1][1] - 2 * Q[i][1])
        dense = [(q[0], q[1]) for q in Q]
    dense = resample_uniform(dense, STEP_SCENE)
    s_tab = arc_table(dense)
    L = s_tab[-1]

    st_out = []
    for k, (name, en, land, lat, lng) in enumerate(stations):
        p = st_sc[k]
        best_i, bd = 0, 1e18
        for i, q in enumerate(dense):
            d = math.hypot(q[0] - p[0], q[1] - p[1])
            if d < bd:
                bd, best_i = d, i
        st_out.append({"name": name, "en": en, "land": land, "lat": lat, "lng": lng,
                       "s": round(s_tab[best_i], 2), "x": round(p[0], 2), "z": round(p[1], 2),
                       "off": round(bd, 2)})

    water, rivers = [], []
    for rname, coords in RIVERS.items():
        sp = [T(rot(proj(c), ang)) for c in coords]
        water.append({"name": rname, "w": round(RIVER_W[rname] * SCALE, 2),
                      "pts": [[round(p[0], 1), round(p[1], 1)] for p in sp]})
        hits = []
        for i in range(len(sp) - 1):
            for j in range(len(dense) - 1):
                h = seg_intersect(sp[i], sp[i + 1], dense[j], dense[j + 1])
                if h:
                    s_here = s_tab[j] + h[2] * (s_tab[j + 1] - s_tab[j])
                    hits.append((s_here, math.atan2(sp[i + 1][1] - sp[i][1],
                                                    sp[i + 1][0] - sp[i][0])))
        hits.sort()
        merged = []
        for h in hits:
            if merged and abs(h[0] - merged[-1][0]) < 24:
                continue
            merged.append(h)
        for h in merged:
            rivers.append({"name": rname, "s": round(h[0], 2), "angle": round(h[1], 4),
                           "w": round(RIVER_W[rname] * SCALE, 2)})

    bp = T(rot(proj(BOUNDARY), ang))
    bi, bd = min(((i, math.hypot(dense[i][0] - bp[0], dense[i][1] - bp[1]))
                  for i in range(len(dense))), key=lambda t: t[1])

    xs2 = [p[0] for p in dense]
    zs2 = [p[1] for p in dense]
    return {
        "id": key, "len": round(L, 2),
        "pts": [[round(p[0], 2), round(p[1], 2)] for p in dense],
        "stations": st_out,
        "water": water, "rivers": rivers,
        "boundary": {"s": round(s_tab[bi], 2), "dist": round(bd, 2)},
        "bounds": {"minX": round(min(xs2), 1), "maxX": round(max(xs2), 1),
                   "minZ": round(min(zs2), 1), "maxZ": round(max(zs2), 1)},
        "minR": round(mr, 1), "minRat": mrat,
        "proj": {"lat0": LAT0, "lng0": LNG0, "rot": ang, "ox": ox, "oz": oz, "scale": SCALE},
    }


def main():
    a = build("A", A_ST)
    b = build("B", B_ST)
    for r in (a, b):
        print(r["id"], "len", r["len"], "minR", r["minR"], r["minRat"], "bounds", r["bounds"])
        print("  st:", [(s["name"], round(s["s"]), s["off"]) for s in r["stations"]])
        print("  riv:", [(x["name"], round(x["s"])) for x in r["rivers"]])
        print("  bnd:", r["boundary"])
    json.dump({"A": a, "B": b}, open(os.path.join(HERE, "geo_raw.json"), "w"), ensure_ascii=False)


if __name__ == "__main__":
    main()
