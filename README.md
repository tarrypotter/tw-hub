# TW HUB

태웅의 웹앱·게임 통합 허브 — **https://tarrypotter.github.io/tw-hub/**

예전에 따로 굴리던 허브들을 하나로 합쳤습니다. 화면은 앱 셸(상단 메뉴 + 하단 탭)로 나뉘고,
검색은 Rust로 짜서 WebAssembly로 구운 엔진이 처리합니다. 계정·레벨·퀘스트·랭킹은 Firebase
(Authentication + Firestore)로 동작하며, 로그인하지 않아도 같은 기록이 이 기기에 쌓입니다.

## 화면

| 경로 | 내용 |
| --- | --- |
| `#/home` | 인사 한 줄, 검색, 바로가기, 최근 연 앱, 내 기록 |
| `#/works` | 앱 23개 목록 (검색·분류·정렬·그리드/목록·즐겨찾기·상세) |
| `#/ranking` | 주간/전체 순위, 게스트는 내 로컬 기록 |
| `#/quests` | 일일·주간 퀘스트 + 연속 출석 (KST 리셋) |
| `#/me` | 계정/로컬 프로필, 백업·불러오기, 로그아웃, 계정 삭제 |
| `#/about` | 소개 |

## 구성

| 경로 | 내용 |
| --- | --- |
| `index.html`, `assets/app.css`, `assets/app.js` | 허브 셸·화면·퀘스트·랭킹·계정 |
| `assets/firebase.js` | Firebase 웹 앱 설정 (프로젝트 `tw-hub-web`) |
| `catalog.json` | 앱 23개 카탈로그 (단일 원본) |
| `wasm/twhub_engine.wasm` | Rust 검색 엔진 (초성·부분 문자열·태그·즐겨찾기 랭킹, 교회 앱 하단 고정) |
| `rust/` | 엔진 소스 |
| `orbit/` | ORBIT ONE (오빗·포켓·가계부·더치페이·수면 통합 PWA) — `https://tarrypotter.github.io/orbit/` |
| `type-arena/` | TYPE ARENA (타이핑 3종 통합 PWA) — `https://tarrypotter.github.io/type-arena/` |
| `albalog/` `moneylog/` `novel/` `draftxi/` `cafe/` `medical-archive/` `medical/` | 허브로 옮겨온 앱 (상대 경로 그대로 동작) |
| `sw.js`, `manifest.json` | 오프라인 캐시, 홈 화면 설치 |

킹받는 연구소(Gag Hub)는 별도 저장소에서 배포합니다 — **https://tarrypotter.github.io/Gag-Hub/**

## 엔진

`cargo build --target wasm32-unknown-unknown --release` (의존성 없음, `wasm-pack` 불필요)

- `search(q, signals, sort)` — 다중 토큰, 초성(ㅇㅂㄹㄱ → 알바로그), 태그·스택, 즐겨찾기·최근 실행 가중치
- `pin` 플래그가 있는 항목(교회 앱 3개)은 어떤 정렬·검색에서도 목록 맨 아래로 내려갑니다
- 카탈로그는 `catalog_gen.rs`로 생성해 바이너리에 들어갑니다 (런타임 JSON 파싱 없음)

## 다시 빌드

```sh
python3 tools/gen_catalog_rs.py        # catalog.json → rust/src/catalog_gen.rs
cd rust && cargo build --target wasm32-unknown-unknown --release
cp target/wasm32-unknown-unknown/release/twhub_engine.wasm ../wasm/
```

## 데이터

- 로컬: `localStorage['twhub.v1']` 한 객체 (프로필·XP·퀘스트·스트릭·즐겨찾기·최근·설정). JSON 백업/불러오기 지원.
- 계정: Firestore `hub_profiles/{uid}` (공개 읽기, 본인만 쓰기) + `hub_profiles/{uid}/daily/{YYYY-MM-DD}` (본인만).
- 보안 규칙: 프로필 읽기는 공개, 쓰기는 `request.auth.uid == uid`만. 이메일·비밀번호 같은 민감정보는 저장하지 않습니다(이메일은 표시용으로 프로필에 기록).

## 검사

`qa/` 에 Playwright 스크립트가 있습니다.

- `test_v2.py` — 게스트(온보딩·체크리스트·퀘스트·백업 내보내기/불러오기) → 회원가입 → 로컬 기록 이전 → 랭킹 → 로그아웃/재로그인 → 계정 삭제, 390×844 + 1280×800 스크린샷
- `_orbit2.py` — ORBIT ONE 다섯 탭·옛 기록 마이그레이션·백업·오프라인
- `_arena.py` — TYPE ARENA 세 모드·기록·오프라인
- `test_offline.py` — 서비스 워커 등록과 오프라인 재방문
- `test_live.py` — 배포 URL 검증
