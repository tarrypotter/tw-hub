# SHIELD LAB · 보안 아카데미 & 모의 침투 워크벤치

정보보호학과 커리큘럼 6개 트랙 61개 챕터를 읽고, 퀴즈·카드·플래그 조각으로 복습하고,
브라우저 안 모의 서버(`NEXUS STORE`)에서 6가지 웹 취약점을 직접 공격하는 보안 학습 앱입니다.
모든 "서버"는 `hacklab.js` 안의 인메모리 모의 구현이며 외부로 요청을 보내지 않습니다.

- 라이브: https://tarrypotter.github.io/tw-hub/sec-lab/
- PWA: `manifest.webmanifest` · `sw.js` (문서 network-first `cache:'no-store'`, 자산 stale-while-revalidate, `updateViaCache:'none'`, `controllerchange` 1회 리로드)
- 파일: `index.html` · `style.css` · `app.js` · `hacklab.js` · `lessons.js` · `challenges.js` · `sw.js` · `manifest.webmanifest` · `icons/*`

## 화면 구조

| 화면 | 내용 |
|------|------|
| 대시보드 `#home` | 이어 학습 카드 · 오늘의 목표/연속 학습 · KPI 4종 · 트랙 목록 · 다음 챕터 · 이용 규칙 |
| 트랙 `#learn` | 6개 트랙 × 61챕터, 분야 필터, 읽음/안읽음 필터, 트랙 진행률·조각·수료증 |
| 읽기 `#lesson-<id>` | 목차 사이드바 + 스크롤 리더, 글자 크기, 숨은 플래그 조각, 취약/방어 코드, 용어, 확인 퀴즈, 완독 처리 |
| 카드 복습 `#cards` | 115개 용어 플래시카드(뒤집기·알아요·섞기·덱 선택) |
| 실습 문제 `#practice` | 기본 실습 14문제 + 비밀 문제 6개(책별 조각 조합), 플래그 제출 |
| 모의 해킹 `#hack` | 타깃 사이트 + 미션 6 + 인스펙터(네트워크/스토리지/JWT/소스) + 방어 코드 |
| 랭킹 `#rank` | 경험치·실습·모의 침투 점수 합산 보드 |
| 기록·배지 `#badges` | 25종 배지, 수료증, 누적 지표 |

## 모의 해킹 6개 미션 (모의 서버: NEXUS STORE)

| # | 미션 | 공격 지점 | 플래그 |
|---|------|-----------|--------|
| 1 | 정보 노출 · 소스 정찰 | HTML 주석 · `robots.txt` → `GET /debug/env` | `FLAG{r3c0n_d3bug_3nv_2026}` |
| 2 | SQL 인젝션 | 로그인 폼 문자열 연결 (`admin' --`) · 상품 검색 LIKE | `FLAG{sql1_0r_1_3qu4ls_1}` |
| 3 | XSS | 리뷰 게시판 (실행 없이 샌드박스 시뮬레이션) | `FLAG{xss_s4ndb0x_4l3rt}` |
| 4 | 접근 제어 우회 | `localStorage.nx_role` 변조 → 관리자 콘솔 | `FLAG{b4c_r0l3_t4mp3r}` |
| 5 | IDOR | `GET /api/orders?id=1001` | `FLAG{1d0r_0rd3r_1001}` |
| 6 | JWT 변조 | `alg:none` 또는 약한 시크릿(`nexus-dev-secret`) 재서명 → `/api/admin/flag` | `FLAG{jwt_4lg_n0n3_pwn}` |

- 미션 해결 시 XP가 오르고 랭킹 점수(140점/미션)에 합산되며, `hack1`·`hack6` 배지가 열립니다.
- 스토리지 키: `nx_role` · `nx_jwt` · `nx_cart` (학습 진행은 `sl-*` 키)
- 진행 초기화: 브라우저 콘솔에서 `localStorage.clear()` 또는 사이트 데이터 삭제.

## 동작 메모

- **SQL 엔진**: `sqlTokenize → sqlExec` — `SELECT ... FROM ... WHERE ... LIMIT / UNION SELECT`를 처리하는 소형 해석기.
  로그인은 `WHERE username = '<입력>' AND password = '<입력>'`를 문자열로 이어 붙여 실행합니다.
- **JWT**: 순수 JS SHA-256/HMAC-SHA256 + Base64URL. 기본 토큰 `minji`/`user`(HS256), 검증기는 `alg:none`을 허용하는 취약 구현.
- **XSS**: 입력은 항상 `textContent`로만 렌더링하고, 패턴 검사로 가상 경고창만 띄웁니다.
- **레이아웃**: 1000px 이상은 좌측 레일 + 대시보드, 미만은 앱 셸(상단바 + 하단 탭바 + 더보기 시트). 모든 입력칸 16px 이상.
