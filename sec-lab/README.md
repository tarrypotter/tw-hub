# SHIELD LAB · 보안 연습장 & 모의 침투 워크벤치

책장을 넘기듯 읽는 **전자책 리더**로 정보보호학과 6권 61개 챕터를 학습하고,
카드·퀴즈·실습 문제로 복습한 뒤, 브라우저 안 모의 서버(`NEXUS STORE`)에서
6가지 웹 취약점을 직접 공격해 보는 보안 학습 사이트입니다.

- 라이브: https://tarrypotter.github.io/tw-hub/sec-lab/
- 원본: Claude Artifact `FLAGYARD 보안 연습장` (사용자 제공 ZIP `FLAGYARD-b067884f…`)
  - 원본의 HTML/CSS/JS·디자인·기능을 그대로 쓰고, 브랜드 표기만 `SHIELD LAB`으로 바꿨습니다.
- 추가한 것: **모의 해킹** 탭(`hacklab.js`, `hack.css`) 과 PWA(`manifest.webmanifest`, `sw.js`, `icons/`)

## 파일

| 파일 | 내용 |
|------|------|
| `index.html` | 원본 아티팩트 전체(HTML + 인라인 CSS/JS + 라우터·리더·카드·실습·랭킹·배지·수료증) + 모의 해킹 연동 글루 + PWA 메타 |
| `lessons.js` | 6권 61챕터 데이터(본문·코드 비교·용어·퀴즈) |
| `challenges.js` | 기본 실습 14문제 + 책별 비밀 문제 6개 |
| `hacklab.js` | 모의 해킹 실습장(가상 서버·6미션·인스펙터·방어 코드) |
| `hack.css` | 모의 해킹 화면 스타일(원본 팔레트에 맞춘 토큰 매핑) |
| `sw.js` · `manifest.webmanifest` · `icons/` | PWA(문서 network-first `no-store`, 자산 stale-while-revalidate, 192·512·maskable·apple-touch 아이콘) |

## 화면

| 화면 | 내용 |
|------|------|
| 홈 `#home` | 히어로 + **3×2 책장**, 오늘의 학습(레벨·연속 학습·오늘 목표·배지), 최근 본 장, 다음 챕터, 분야별 보기, 이용 규칙 |
| 서재 `#learn` | 책 표지 6권, 분야/읽음 필터, 책 정보·진행률·숨은 조각·비밀 문제·수료증 |
| 읽기 `#lesson-<id>` | **전자책 페이지 뷰** — 좌우 스와이프·화살표 키·이전/다음 버튼으로 쪽 넘김, **3D 페이지 넘김 이펙트**, 쪽 번호 `n / N`·진행 바·점, 표지/본문/코드 비교/용어/퀴즈/마무리, 목차 시트, 글자 크기, 넘김 소리, 숨은 플래그 조각, 완독 스탬프, 스크롤 모드 전환 |
| 카드 복습 `#cards` | 용어 플래시카드(뒤집기·알아요·다시·섞기·덱 선택) |
| 실습 문제 `#practice` | 기본 14문제 + 비밀 6문제, 검색·난이도·상태·분야 필터, 플래그 제출 |
| 모의 해킹 `#hack` | 타깃 사이트 `NEXUS STORE` + 미션 6 + 인스펙터(네트워크/스토리지/JWT/소스) + 취약·방어 코드 비교 |
| 랭킹 `#rank` | 경험치 + 실습 점수 + 모의 침투 점수(140점/미션) 합산 |
| 기록·배지 `#badges` | 25종 배지(모의 침투 2종 포함), 수료증 |

## 모의 해킹 6개 미션 (모의 서버: NEXUS STORE)

| # | 미션 | 공격 지점 | 플래그 |
|---|------|-----------|--------|
| 1 | 정보 노출 · 소스 정찰 | HTML 주석 · `robots.txt` → `GET /debug/env` | `FLAG{r3c0n_d3bug_3nv_2026}` |
| 2 | SQL 인젝션 | 로그인 폼 문자열 연결 (`admin' --`) · 상품 검색 LIKE | `FLAG{sql1_0r_1_3qu4ls_1}` |
| 3 | XSS | 리뷰 게시판 (실행 없이 샌드박스 시뮬레이션) | `FLAG{xss_s4ndb0x_4l3rt}` |
| 4 | 접근 제어 우회 | 스토리지 `nx_role` 변조 → 관리자 콘솔 | `FLAG{b4c_r0l3_t4mp3r}` |
| 5 | IDOR | `GET /api/orders?id=1001` | `FLAG{1d0r_0rd3r_1001}` |
| 6 | JWT 변조 | `alg:none` 또는 약한 시크릿(`nexus-dev-secret`) 재서명 → `/api/admin/flag` | `FLAG{jwt_4lg_n0n3_pwn}` |

- 미션 해결 시 XP·랭킹 점수(140점)가 오르고 `hack1`·`hack6` 배지가 열립니다.
- 모든 요청은 `hacklab.js` 안의 인메모리 모의 서버로만 가고 외부로 나가지 않습니다.

## 저장소 키

- 학습 진행: `shieldlab-*`(solved/done/known/last/pos/fs/mode), 보상: `sl-*`(xp·seen·frag·first·tried·qstreak·xpch·books·days·goal·badges·name·goaldays·hack)
- 모의 해킹 진행은 `sl-hack`에 저장되며, 실습장 내부 상태는 `nx_*` 키를 씁니다.
- 초기화: 브라우저 콘솔에서 `localStorage.clear()` 또는 사이트 데이터 삭제.
