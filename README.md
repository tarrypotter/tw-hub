# TW HUB

태웅의 웹앱·게임 통합 허브 — **https://tarrypotter.github.io/tw-hub/**

예전에 따로 굴리던 두 허브(TWP · APPVERSE)를 하나로 합쳤습니다. 검색·랭킹 엔진은 Rust로 짜서
WebAssembly로 굽고, 페이지는 정적 파일과 서비스 워커만으로 도는 PWA입니다.

## 구성

| 경로 | 내용 |
| --- | --- |
| `index.html`, `assets/app.css`, `assets/app.js` | 허브 화면 |
| `catalog.json` | 앱 38개 카탈로그 (원본, `tools/build_catalog.py`가 생성) |
| `wasm/twhub_engine.wasm` | Rust 검색 엔진 (초성·부분 문자열·태그·즐겨찾기 랭킹) |
| `rust/` | 엔진 소스 |
| `albalog/` `moneylog/` `novel/` `cardduel/` `draftxi/` `abyssblade/` `cafe/` `medical-archive/` `medical/` `portfolio/` | TWP에서 옮겨온 앱 (상대 경로 그대로 동작) |
| `lab/` | APPVERSE 보존본 — 내장 LAB 앱 10종, 미니게임 54종 |
| `sw.js`, `manifest.json` | 오프라인 캐시, 홈 화면 설치 |

## 엔진

`cargo build --target wasm32-unknown-unknown --release` (의존성 없음, `wasm-pack` 불필요)

- `search(q, signals, sort)` — 다중 토큰, 초성(ㅇㅂㄹㄱ → 알바로그), 태그·스택, 즐겨찾기·최근 실행 가중치
- `to_chosung`, `bench`, `bench_search` — 랩 탭에서 직접 돌려보는 함수
- 카탈로그는 `catalog_gen.rs`로 생성해 바이너리에 들어갑니다 (런타임 JSON 파싱 없음)

## 다시 빌드

```sh
python3 tools/build_catalog.py
cd rust && cargo build --target wasm32-unknown-unknown --release
cp target/wasm32-unknown-unknown/release/twhub_engine.wasm ../wasm/
```

## 검사

`qa/` 에 Playwright 스크립트가 있습니다.

- `test_local.py` — 데스크톱 1280×800 / 모바일 390×844, 50항목 (콘솔 에러·오버플로·검색·팔레트·시트·랩)
- `test_offline.py` — 서비스 워커 등록과 오프라인 재방문
- `test_live.py` — 배포 URL 검증
