# SEC LAB — 웹 해킹 모의 실습 (NEXUS STORE)

겉보기에는 평범한 IT 커머스 홈페이지(`NEXUS STORE`)지만, 옆의 실습 패널(CTF 미션 · 인스펙터 · 방어코드)과 함께
6가지 웹 취약점을 브라우저 안의 **모의 서버 샌드박스**에서 직접 공격·방어해 보는 학습 앱입니다.
모든 "서버"는 `app.js` 안의 인메모리 모의 구현이며 외부로 요청을 보내지 않습니다.

- 라이브: https://tarrypotter.github.io/tw-hub/sec-lab/
- PWA: `manifest.webmanifest` · `sw.js` (문서 network-first, `cache: 'no-store'`, `updateViaCache: 'none'`, `controllerchange` 리로드)
- 파일: `index.html`, `style.css`, `app.js`, `sw.js`, `manifest.webmanifest`, `icons/*`

## 6개 미션

| # | 미션 | 실습 지점 | 플래그 |
|---|------|-----------|--------|
| 1 | 정보 노출 · 소스 정찰 | HTML 주석 / `robots.txt` → `GET /debug/env` | `FLAG{r3c0n_d3bug_3nv_2026}` |
| 2 | SQL 인젝션 | 로그인 폼(`admin' --`) · 상품 검색(`%' OR 1=1 --`) | `FLAG{sql1_0r_1_3qu4ls_1}` |
| 3 | XSS | 리뷰·문의 게시판 (`<img src=x onerror=...>`) — 실행 없이 샌드박스 시뮬레이션 | `FLAG{xss_s4ndb0x_4l3rt}` |
| 4 | 접근 제어 우회 | `localStorage.nexus_user_role`을 `admin`으로 변조 → 관리자 메뉴 | `FLAG{b4c_r0l3_t4mp3r}` |
| 5 | IDOR | `GET /api/orders?id=1001` | `FLAG{1d0r_0rd3r_1001}` |
| 6 | JWT 변조 | `alg: none` 또는 약한 시크릿(`nexus-dev-secret`)으로 `role: admin` 재서명 | `FLAG{jwt_4lg_n0n3_pwn}` |

- 진행률은 `localStorage['sec-lab-progress-v1']`에 저장, HUD의 **초기화**(두 번 누름)로 리셋합니다.
- 모의 저장소 키: `nexus_user_role`, `nexus_jwt`, `sec-lab-progress-v1` / 쿠키 `nexus_session`.

## 동작 메모

- **SQL 엔진**: `sqlTokenize` → `sqlExec` — `SELECT ... FROM ... WHERE ... LIMIT ... UNION SELECT ...`의 아주 작은 해석기.
  로그인은 `SELECT id, username, role, memo FROM users WHERE username = '<id>' AND password = '<pw>'`를 문자열로 이어 붙여 실행합니다.
- **JWT**: 순수 JS SHA-256/HMAC-SHA256과 Base64URL. 기본 토큰은 `minji`/`user`(HS256), 서버 검증기는 `alg: none`을 허용합니다.
- **XSS**: 입력은 항상 `textContent`로만 렌더링하며, `DOMParser`(비활성 문서)로 스크립트/이벤트 속성 패턴만 검사해 가상 경고창을 띄웁니다.
- **레이아웃**: 980px 이상은 사이트 + 실습 패널 2단, 미만은 상단 HUD + 하단 탭(사이트/미션/인스펙터/방어코드).
