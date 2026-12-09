# TW HUB

태웅의 웹앱·게임 통합 허브 — **https://tarrypotter.github.io/tw-hub/**

예전에 따로 굴리던 허브들을 하나로 합쳤습니다. 화면은 앱 셸(상단 메뉴 + 하단 탭)로 나뉘고,
검색은 Rust로 짜서 WebAssembly로 구운 엔진이 처리합니다. 계정·레벨·퀘스트·랭킹은 Firebase
(Authentication + Firestore)로 동작하며, 로그인하지 않아도 같은 기록이 이 기기에 쌓입니다.

## 화면

| 경로 | 내용 |
| --- | --- |
| `#/home` | 인사 한 줄, 검색, 바로가기, 최근 연 앱, 내 기록 |
| `#/works` | 앱 24개 목록 (검색·분류·정렬·그리드/목록·즐겨찾기·상세) |
| `#/ranking` | 주간/전체 순위, 게스트는 내 로컬 기록 |
| `#/quests` | 일일·주간 퀘스트 + 연속 출석 (KST 리셋) |
| `#/me` | 계정/로컬 프로필, 백업·불러오기, 로그아웃, 계정 삭제 |
| `#/about` | 소개 |

## 구성

| 경로 | 내용 |
| --- | --- |
| `index.html`, `assets/app.css`, `assets/app.js` | 허브 셸·화면·퀘스트·랭킹·계정 |
| `assets/firebase.js` | Firebase 웹 앱 설정 (프로젝트 `tw-hub-web`) |
| `catalog.json` | 앱 24개 카탈로그 (단일 원본) |
| `wasm/twhub_engine.wasm` | Rust 검색 엔진 (초성·부분 문자열·태그·즐겨찾기 랭킹) |
| `rust/` | 엔진 소스 |
| `orbit/` | ORBIT ONE (오빗·포켓·가계부·더치페이·수면 통합 PWA) — `https://tarrypotter.github.io/orbit/` |
| `type-arena/` | TYPE ARENA (타이핑 3종 통합 PWA) — `https://tarrypotter.github.io/type-arena/` |
| `albalog/` `moneylog/` `novel/` `draftxi/` `cafe/` `medical-archive/` `medical/` | 허브로 옮겨온 앱 (상대 경로 그대로 동작) |
| `sw.js`, `manifest.json` | 오프라인 캐시, 홈 화면 설치 |

킹받는 연구소(Gag Hub)는 별도 저장소에서 배포합니다 — **https://tarrypotter.github.io/Gag-Hub/**

## 엔진

`cargo build --target wasm32-unknown-unknown --release` (의존성 없음, `wasm-pack` 불필요)

- `search(q, signals, sort)` — 다중 토큰, 초성(ㅇㅂㄹㄱ → 알바로그), 태그·스택, 즐겨찾기·최근 실행 가중치
- `pin` 플래그가 있는 항목(교회·암송 6개: `recite`·`room`·`cafe`·`sermon`·`qt`·`bma`)은 어떤 정렬·검색에서도 목록 맨 아래로 내려갑니다
- 카탈로그는 `catalog_gen.rs`로 생성해 바이너리에 들어갑니다 (런타임 JSON 파싱 없음)
- 화면은 한 번 더 `pinSort()`로 카탈로그의 `pinBottom`을 기준해 하단 고정을 맞춥니다 —
  아래 "다시 빌드"의 wasm을 재생성하지 않은 상태에서도 순서가 카탈로그와 같게 동작합니다

## 앱 추가

1. `catalog.json`에 항목을 넣고 `order`를 **0**으로, `date`는 추가한 날짜로 적습니다.
   기본 정렬은 `order` 오름차순이고 `order`가 같으면 `date`가 최신인 쪽이 먼저라서,
   새 앱은 번호를 다시 매기지 않아도 목록 맨 위에 옵니다.
2. 목록 하단에 고정할 앱만 `pinBottom: true`를 답니다 (지금은 `recite`·`room`·`cafe`·`sermon`·`qt`·`bma`, 6개).
   하단 고정 앱은 "오늘의 추천 앱" 후보에서도 빠집니다(`todayPick()`). 직접 열거나
   즐겨찾기하는 참여는 일반 퀘스트 카운트에 그대로 들어갑니다.
3. `python3 tools/build_fallback.py && python3 tools/gen_catalog_rs.py`
4. wasm까지 다시 구우려면 아래 "다시 빌드"대로.

## 다시 빌드

```sh
python3 tools/gen_catalog_rs.py        # catalog.json → rust/src/catalog_gen.rs
python3 tools/build_fallback.py        # catalog.json → app.js 내장 폴백
cd rust && cargo build --target wasm32-unknown-unknown --release
cp target/wasm32-unknown-unknown/release/twhub_engine.wasm ../wasm/
```

## 데이터

- 로컬: `localStorage['twhub.v1']` 한 객체 (프로필·XP·퀘스트·스트릭·즐겨찾기·최근·설정·**userCode**). JSON 백업/불러오기 지원.
- 식별 코드: DRAFT XI와 같은 `#` + 6자리 영숫자 대문자(헷갈리는 O·I·0·1 제외).
  - 이 기기에 코드가 없으면 앱을 열 때 자동 발급되고, 기존 XP·코인·퀘스트·즐겨찾기·해금 목록은 그대로 남습니다.
  - 같은 기기에서 발급한 코드는 `localStorage['twhub.codes']`에 기록해 다시 겹치지 않게 합니다.
  - 백업 JSON의 `userCode` / `local.userCode`에 담기고, 불러올 때 함께 따라옵니다(덮어쓰기는 파일 코드, 병합은 지금 코드 유지).
  - 계정: `hub_profiles/{uid}.userCode`. 로그인하면 계정 코드가 정본이 되고, 계정에 없으면 이 기기 코드를 계정에 붙입니다.
- 계정: Firestore `hub_profiles/{uid}` (공개 읽기, 본인만 쓰기) + `hub_profiles/{uid}/daily/{YYYY-MM-DD}` (본인만).
- 보안 규칙: 프로필 읽기는 공개, 쓰기는 `request.auth.uid == uid`만. 이메일·비밀번호 같은 민감정보는 저장하지 않습니다(이메일은 표시용으로 프로필에 기록).

## 검사

`qa/` 에 Playwright 스크립트가 있습니다.

- `test_v2.py` — 게스트(온보딩·체크리스트·퀘스트·백업 내보내기/불러오기) → 회원가입 → 로컬 기록 이전 → 랭킹 → 로그아웃/재로그인 → 계정 삭제, 390×844 + 1280×800 스크린샷
- `_orbit2.py` — ORBIT ONE 다섯 탭·옛 기록 마이그레이션·백업·오프라인
- `_arena.py` — TYPE ARENA 세 모드·기록·오프라인
- `test_offline.py` — 서비스 워커 등록과 오프라인 재방문
- `test_live.py` — 배포 URL 검증
