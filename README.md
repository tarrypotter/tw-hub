# TW HUB

태웅의 웹앱·게임 통합 허브. [tarrypotter.github.io/tw-hub](https://tarrypotter.github.io/tw-hub/)

예전에 따로 굴리던 두 허브(TWP · APPVERSE)를 하나로 합치고, 검색·랭킹 엔진을 Rust로 다시 짜서
WebAssembly로 굽고, PWA로 감쌌습니다.

## 구성

- `index.html`, `assets/app.css`, `assets/app.js` — 허브 화면
- `catalog.json` — 앱 38개 카탈로그 (이 파일이 원본, `tools/build_catalog.py`가 생성)
- `wasm/twhub_engine.wasm` — Rust 검색 엔진 (초성·부분 문자열·태그·즐겨찾기 랭킹)
- `rust/` — 엔진 소스 (`cargo build --target wasm32-unknown-unknown --release`)
- `albalog/`, `moneylog/`, `novel/`, `cardduel/`, `draftxi/`, `abyssblade/`, `cafe/`,
  `medical-archive/`, `portfolio/` — TWP에서 옮겨온 앱 (상대 경로 그대로 동작)
- `lab/` — APPVERSE 허브 보존본 (내장 LAB 앱 10종, 미니게임 54종)
- `sw.js`, `manifest.json` — 오프라인 캐시와 홈 화면 설치

## 다시 빌드

```sh
export RUSTUP_HOME=/workspace/.rustup CARGO_HOME=/workspace/.cargo PATH="/workspace/.cargo/bin:$PATH"
python3 tools/build_catalog.py
cd rust && cargo build --target wasm32-unknown-unknown --release
cp target/wasm32-unknown-unknown/release/twhub_engine.wasm ../wasm/
```

## 검사

```sh
LD_LIBRARY_PATH=/workspace/sysroot/usr/lib/x86_64-linux-gnu python3 qa/test_local.py   # 데스크톱·모바일 50항목
LD_LIBRARY_PATH=/workspace/sysroot/usr/lib/x86_64-linux-gnu python3 qa/test_offline.py  # 서비스워커·오프라인
```
