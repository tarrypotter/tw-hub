# sky-geo — 하늘열차 3D 실측 정렬 파이프라인

`sky-transit/route-geo.js` 를 만드는 빌드 도구입니다. (앱은 이 파일만 읽고, 런타임에는 외부 호출이 없습니다.)

1. `fetch_osrm.py` — 역 20곳의 실좌표(Google/Kakao geocode)를 정하고 OSRM(OpenStreetMap) 자동차 경로를 받아 `legs.json`, `allway.json` 생성
2. `gen.py` — 구간별 단순화 → 역 통과 접선(이등분선) → 3차 Hermite 정렬 → 1:16 축척 투영 → 곡률 보정 → `geo_raw.json`
3. `emit_geo.py` — `../sky-transit/route-geo.js` 로 내보내기 (역 좌표·정렬·하천·경계)

```bash
python3 fetch_osrm.py && python3 gen.py && python3 emit_geo.py
```

- 역 좌표: 산내IC(산내JC 36.2820,127.4485) · … · 세종 맥도날드 DT점(36.4986,127.2273)
- 노선 A 실측 58.6km / 12역, 노선 B 실측 27.6km / 8역
- 하천(대전천·대동천·갑천·유등천·금강)은 대전시 하천현황 자료의 유로를 참고한 근사 형상입니다.
