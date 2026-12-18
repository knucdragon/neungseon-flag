# 능선의 깃발 — 제1장 옥산포 (안드로이드 시제품)

6·25 전쟁 배경 전략 SRPG의 첫 전투 「옥산포」 시제품. 3D 전장(three.js)을 앱 안 웹뷰로 띄워 인터넷 없이 실행함.

## 구성
- `src/data.js` 지도·부대·대사 데이터
- `src/rules.js` 전투 규칙·적 AI (화면과 분리, node에서 시험 가능)
- `src/render.js` 3D 지형·유닛·연출
- `src/main.js` 조작·화면(HUD·예측창·대사·결과)
- `src/index.html` 화면 틀·스타일
- `build.mjs` 묶기 → `www/index.html` (스크립트·글꼴 한 파일)
- `android/` 웹뷰 앱 (가로 고정, 전체 화면, 뒤로 가기 처리)
- `ci/` 에뮬레이터 자동 시험 (서명 키는 저장소에 두지 않음)

## 빌드
1. `npm install` 후 `node build.mjs` → `www/index.html`
2. `main`에 올리면 GitHub Actions가 APK를 만들고 에뮬레이터에서 실행해 본 뒤 `apk` 브랜치에 `neungseon-okp.apk`와 시험 화면을 올림

## 시험
- `node test/sim.mjs 300 safe` 규칙 엔진 자동 대전 300판
- `python3 test/uibot.py 1 shots` 실제 화면으로 봇이 한 판 진행 (헤드리스 크롬)

## 서명
- 공개 저장소라 서명 키를 올리지 않음
- 저장소 비밀값 `KS_B64`(키 파일 base64)·`KS_PASS`가 있으면 그 키로 서명 → 새 버전을 덮어 설치 가능
- 비밀값이 없으면 빌드마다 새 키로 서명 → 새 버전은 기존 앱을 지우고 설치 (저장된 진행도 지워짐)

## 배경 음악
- 직접 작곡한 5곡: 처음 화면 · 아군 턴 · 적 턴 · 승리 · 패배
- `music/compose.py`가 악보(MIDI)를 만들고, `music/render.py`가 FluidR3 GM 음원으로 오케스트라 소리를 렌더링해 Opus로 저장
- 반복 곡은 두 번 이어 렌더링한 뒤 두 번째 바퀴를 잘라 써서 이음매 없이 반복됨
- 다시 만들기: `apt install fluidsynth fluid-soundfont-gm` → `pip install mido` → `python3 music/compose.py music/out && python3 music/render.py music/out` → `node build.mjs`
