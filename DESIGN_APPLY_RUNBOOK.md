# 디자인 적용·검토 실행 지침 (메인 브랜치용)

작성: 2026-11-29. **사용자가 "디자인 변경 작업을 시작하자"고 요청했을 때만** 이 문서를 따른다. 무엇을 적용하는지는 [DESIGN_IMPLEMENTATION_PLAN.md](DESIGN_IMPLEMENTATION_PLAN.md)(값·화면별 기준), 어떻게 적용하고 검토하는지는 이 문서(순서·명령·완료 기준)가 정한다. 시안은 `design-trials` 브랜치의 `design-trials/`에 있다. 기능 작업이 끝났는지, 작업 중인 미커밋 변경이 있는지부터 확인한다.

## 1. 시작 전 확인

1. `AGENTS.md`, `HARNESS.md`, `DESIGN_GUIDELINES.md`, 위 두 문서를 읽는다. `git status`, 현재 브랜치와 원격 상태를 확인한다. 다른 세션의 변경과 겹치는 HTML·CSS·JS는 보존한다.
2. 디자인 작업 브랜치를 새로 만든다(예: `design-apply`). 시안 브랜치를 통째로 병합하지 않는다. 필요한 파일만 가져온다.
   `git checkout design-trials -- DESIGN_IMPLEMENTATION_PLAN.md DESIGN_APPLY_RUNBOOK.md design-trials/` (메인에 문서가 이미 있으면 생략)
3. **사용자에게 미결정 항목을 확인**한다: 인덱스 큰 원(회녹색)의 색, 제목 안 `em` 강조·`선택 완료 →` 같은 문구/글리프 변경 허용 여부, 게시판 화면 범위. 답이 없으면 기존 유지.
4. 현재 사이트에는 게시판(`게시판` 버튼, `.board-*` 규칙)과 마이페이지가 있다. 적용 범위에 포함해 같은 토큰을 쓰되 **동작·API·데이터는 바꾸지 않는다.**

## 2. 검사 도구 준비 (저장소 밖, 커밋하지 않음)

시안 단계에서 쓴 것과 같은 방식이다. 외부 코드이므로 실행 전 훑어보았고(네트워크 호출 없음, 파일 쓰기는 지정 폴더), 항상 저장소 밖에 둔다.

```bash
# 1) hallmark 내려받기 (빈 새 폴더에)
git clone --depth 1 https://github.com/Nutlope/hallmark.git <임시>/hallmark
# 2) 렌더 검사용 puppeteer-core (설치 스크립트 실행 금지)
mkdir <임시>/lint && cd <임시>/lint && npm init -y && npm install puppeteer-core --ignore-scripts
# 3) 환경 변수 (셸마다 새로 설정)
HALLMARK_SCRIPTS=<임시>/hallmark/skills/hallmark/scripts
LINT_DIR=<임시>/lint
CHROME_PATH="C:/Program Files/Google/Chrome/Application/chrome.exe"
```

검사 실행: `node design-trials/lint-page.mjs public/index.html --name after` (시안 CSS를 얹어 보려면 `--css design-trials/e-skills.css`). Windows에서 Node에 넘기는 경로는 `C:/...` 형식을 쓴다(`/c/...`는 읽지 못함). 결과는 `$LINT_DIR/after.out`과 `.hallmark/shots/`의 스크린샷이다. 검사기는 JS가 그리는 부분(지역 실루엣, 세부 지도)을 보지 못하므로 그 화면은 4절의 브라우저 확인으로 본다.

**기준선(시안 단계, 2026-11-29)**: 원본 `styles.css` 인덱스 = FAIL 563, REFLEX 207, WARN 11. 시안 CSS를 덮어쓴 합친 페이지 = FAIL 562, REFLEX 207, WARN 10. 적용 전에 `--name before`로 현재 수치를 다시 잡아 기록한다(기능 작업으로 이미 달라졌을 수 있음).

## 3. 적용 순서 (단계마다 작은 커밋)

계획 문서 4절의 순서를 따른다. 각 단계의 변경 범위는 아래와 같고, 단계가 끝날 때마다 4절의 검증을 변경 범위만큼 수행한 뒤 커밋한다.

1. **토큰·글꼴**: `styles.css` 맨 위에 `:root` 토큰 블록(계획 문서 2절 값, 시안 `e-skills.css`의 변수명 참고)을 두고 Pretendard를 `public/assets/fonts/`에 자체 호스팅한다(`@font-face`, `font-display:swap`, 라이선스 파일 동봉, CSP `font-src 'self'`는 바꾸지 않는다). 한글 서브셋으로 용량을 줄인다.
2. **전역 규칙(Floor)**: `html,body{overflow-x:clip}`, `:focus-visible` 링(대비 3:1 이상, 시안 값 `#2C68B5`), `prefers-reduced-motion` 대체, `transition: all` 제거, 4px 배수 간격, 반경 두 단계.
3. **헤더와 동작**: `지금 어디에 있나요?` 회색 박스 제거, 제목 `취향지도` 클릭 시 인덱스 복귀(`#back-home` 핸들러 재사용, `role="link"`·`tabindex`·Enter/Space, `design-trials/trial.js` 참고).
4. **인덱스** → 5. **세부 지도**(칩, 밑줄 탭, 데스크톱 좌측 목록·우측 지도, 마커·범례·상세 패널, 목록 보조 줄의 `업종 · 주소`를 두 줄로: `places.js`의 해당 `join` 수정) → 6. **마이페이지** → 7. **게시판** → 8. **대화상자**.
9. 정리: 시안의 `!important`를 쓰지 않고 원본 규칙에 옮겼는지, 죽은 규칙·중복 `:root`를 변경 범위 안에서 정리했는지 확인한다. 정적 자산 캐시 버전(`?v=`)을 올리고 `index.html`의 숨은 마이페이지 복사본·`mypage.html`·`profile.html`의 링크도 맞춘다.

## 4. 검토 (적용 후, 모두 수행하고 결과를 기록)

1. **자동 테스트**: `npm test`와 `git diff --check`. 기존 실패 3개(python3 환경)는 따로 표시한다. 선택자·ARIA를 고정한 테스트가 깨지면 디자인 변경 때문인지 기능 문제인지 구분하고, 기능을 지키는 쪽으로 테스트가 아닌 CSS를 고치거나, 정당한 변경이면 테스트를 갱신한다.
2. **hallmark 검사**: 2절 명령으로 `after` 수치를 구해 `before`와 비교한다. 목표는 정확한 숫자가 아니라 **범주별 감소**다: 토큰 밖 색(48), 4px 배수 아닌 간격(24b), 자간 넓은 라벨(67), opacity만 쓴 비활성(39a), 제목 안 강조(38iii), 글리프 라벨(63), 320px 줄바꿈(49a), 컨트롤 높이(39b), 포커스 대비(26a), 대비(40). **새로 생긴 FAIL은 0**이어야 하고, 남기는 항목은 이유를 `HARNESS.md`에 적는다. 스탬프(20)는 hallmark 빌드 산출물 표식이라 해당 없음으로 기록한다.
3. **ego-browser 화면 확인** (시작 전 `ego-browser skill` 최신 안내를 읽는다): 로컬 정적 서버 + 샘플 장소 응답(`design-trials/serve.cjs` 방식)으로 데스크톱 1280px과 390px에서 지역 선택 → 세부 지도(탭, 방문 의향 칩, 종류 필터, 마커 선택, 목록 선택, 상세 패널, 빈·오류 상태) → 마이페이지 → 게시판 → 로그인·지역 선택 대화상자, 헤더 제목 클릭 복귀. 키보드 초점 이동, 긴 지역명, 가로 넘침, 콘솔 오류를 본다. 알림 권한 등 브라우저 팝업은 사용자 위임에 따라 처리한다.
4. **접근성·대비 수치 확인**: 본문 4.5:1, 큰 글자·UI 3:1. 선택·오류·비활성이 색 외에 글자·굵기·형태로 구분되는지.
5. **코드 검토**: `/code-review`(또는 `Skill: code-review`)로 변경 diff를 검토하고, 디자인 변경이 기능 동작(이벤트 연결, 선택자)을 건드리지 않았는지 본다. 보안·개인정보 영향은 없어야 한다(외부 글꼴 CDN 추가 금지).
6. **사용자 확인**: 단계별 스크린샷을 보여 주고 색·밀도에 대한 피드백을 받는다. 시안과 달라진 점은 이유와 함께 알린다.

## 5. 완료 기준

- 계획 문서 2절의 값이 전 화면에서 일관되고, 기존 기능·동작·API·데이터가 바뀌지 않았다(헤더 제목 복귀 제외).
- 4절 1~5가 수행됐고 결과가 기록됐다. 새 FAIL 0, 새 테스트 실패 0, 콘솔 오류 0.
- `HARNESS.md`에 변경 사실, 수치(전/후), 테스트, 미확인(실기기, 로그인 상태, 실제 데이터, 접근성 도구 측정)과 남은 항목을 갱신했다. `DESIGN_GUIDELINES.md`에 이 방향과 모순되는 지침(예: 이전 색 서술)이 있으면 함께 고친다.
- 사용자 요청에 따라 변경 범위만 현재 브랜치에 커밋하고 원격에 푸시한다(강제 푸시 금지, 비밀 정보·`.env`·임시 검사 폴더 제외).

## 6. 유의

- 시안·검사 도구에 쓴 외부 서비스·스킬의 문구·이미지·로고는 가져오지 않는다. 수치는 참고한 규칙이며 공식 토큰이 아니다.
- 시안 서버의 샘플 장소 API는 검증용이다. 실제 API나 운영 DB는 건드리지 않는다.
- 이 지침과 계획 문서가 사용자의 최신 요청과 충돌하면 사용자 요청이 우선한다.
