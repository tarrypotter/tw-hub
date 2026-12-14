import json, math, urllib.request, time, os

A = [
    ("산내IC", 36.2819967, 127.4485347),
    ("옥계동", 36.2970907, 127.4521034),
    ("가오동", 36.3080819, 127.4595601),
    ("판암", 36.3168960, 127.4582640),
    ("대동역", 36.3294470, 127.4429700),
    ("대전역", 36.3323260, 127.4342110),
    ("복합터미널", 36.3516567, 127.4374114),
    ("한남대", 36.3546616, 127.4210188),
    ("세종 정부청사", 36.5060684, 127.2664410),
    ("세종월드교회", 36.4823281, 127.2537709),
    ("고운동", 36.5197451, 127.2366370),
    ("세종 맥도날드 DT점", 36.4985778, 127.2272771),
]
B = [
    ("대전정부청사", 36.3607557, 127.3843907),
    ("유성온천", 36.3537000, 127.3415610),
    ("반석", 36.3921240, 127.3146200),
    ("외삼", 36.4010725, 127.3162140),
    ("금남", 36.4641243, 127.2805143),
    ("세종터미널", 36.4693680, 127.2735097),
    ("나성", 36.4890989, 127.2639756),
    ("정부세종청사", 36.5060684, 127.2664410),
]

def hav(a, b):
    R = 6371000.0
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    dp = p2 - p1
    dl = math.radians(b[1] - a[1])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))

def osrm(p, q):
    url = ("https://router.project-osrm.org/route/v1/driving/"
           f"{p[1]},{p[0]};{q[1]},{q[0]}?overview=full&geometries=geojson")
    for attempt in range(3):
        try:
            with urllib.request.urlopen(url, timeout=25) as r:
                d = json.load(r)
            if d.get("code") == "Ok":
                co = d["routes"][0]["geometry"]["coordinates"]
                return [(c[1], c[0]) for c in co]
        except Exception as e:
            pass
        time.sleep(2)
    return None

out = {}
for name, stations in (("A", A), ("B", B)):
    legs = []
    for i in range(len(stations) - 1):
        p = (stations[i][1], stations[i][2])
        q = (stations[i + 1][1], stations[i + 1][2])
        straight = hav(p, q)
        geo = osrm(p, q)
        rat = None
        if geo:
            L = sum(hav(geo[k], geo[k + 1]) for k in range(len(geo) - 1))
            rat = L / straight
            legs.append({"from": stations[i][0], "to": stations[i + 1][0], "straight": round(straight),
                         "route": round(L), "ratio": round(rat, 2), "pts": len(geo), "geo": geo})
        else:
            legs.append({"from": stations[i][0], "to": stations[i + 1][0], "straight": round(straight),
                         "route": None, "ratio": None, "pts": 0, "geo": []})
        print(name, stations[i][0], "->", stations[i + 1][0], "straight", round(straight), "route",
              legs[-1]["route"], "ratio", legs[-1]["ratio"], flush=True)
        time.sleep(1.2)
    out[name] = {"stations": stations, "legs": legs}

os.makedirs(os.path.dirname(os.path.abspath(__file__)), exist_ok=True)
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "legs.json"), "w") as f:
    json.dump(out, f, ensure_ascii=False)
print("saved")
