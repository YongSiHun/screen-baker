# HTML 화면 디자인 편집기

## 변경 사항과 구조

- `/`는 스크린샷 제작과 HTML 화면 디자인을 선택하는 홈입니다.
- 기존 스크린샷 편집기는 `/screenshot`에 유지합니다. `/editor`는 `/screenshot`으로 리다이렉트합니다. 기존 `features/editor`, `rendering`, `templates`, `export`의 업로드·기기 규격·PNG/ZIP·설정 유지 코드는 변경하지 않았습니다.
- `/design`의 신규 기능은 `src/features/design-editor`에 모았습니다.
  - `components`: 툴바, 레이어, iframe 캔버스, 속성, 색상·그라데이션, 내보내기
  - `services/security.ts`: HTML/SVG/속성/CSS 검증, CSP, 입력 제한
  - `services/document.ts`: 요소 식별, CSSOM 수정, 복제, 반응형 구간, HTML 직렬화
  - `services/session.ts`: 문서 트랜잭션, 복사·붙여넣기, 원본, Undo/Redo
  - `services/movement.ts`, `properties.ts`, `gradient.ts`, `export.ts`: 배치, 속성, 그라데이션, 이미지·파일 처리
  - `stores/useDesign.ts`: 선택·배율·뷰포트·편집 범위 등 UI 상태
  - `hooks/useDesignShortcuts.ts`: 입력 중 단축키 충돌 방지
- `pages/home`는 기존 브랜드·Pretendard·파란색 디자인과 CSS 일러스트를 사용합니다.
- 신규 라이브러리, 서버, 인증, 저장소, 자동 저장을 추가하지 않았습니다. 브라우저 테스트도 Node의 WebSocket/CDP와 설치된 Chromium 계열 브라우저만 사용합니다.

## 사용 방법

독립적인 HTML 파일을 열거나 작업 영역에 드롭합니다. 화면 또는 레이어를 클릭하면 오른쪽 속성이 표시됩니다. Ctrl/Cmd+클릭으로 다중 선택하고, 더블 클릭으로 직접 하위 텍스트를 편집합니다. 하위 태그는 보존됩니다.

레이어 검색·접기·이름 변경·숨김·복제·삭제·순서 이동을 지원합니다. 레이어를 다른 레이어에 드롭하거나 속성의 부모 선택으로 구조를 변경합니다. 컨테이너, h1–h6, p/span, 버튼, 이미지, 구분선, 입력 필드, SVG 아이콘을 추가할 수 있습니다.

일반 흐름과 Flex에서는 같은 부모 안의 순서를 바꾸고, Grid에서는 셀을 이동합니다. Absolute/Fixed 요소는 드래그와 방향키로 위치를 바꿉니다. 자유 배치는 명시적으로 선택해야 하며 반응형 영향 안내가 표시됩니다. 모서리 핸들로 크기를 조절하며 Shift를 누르면 비율을 유지합니다. 화면 이동은 Space+드래그, 확대·축소는 Ctrl/Cmd+휠입니다.

기본 스타일 편집은 선택한 요소에 한정됩니다. 공통 클래스를 명시적으로 선택하면 해당 클래스를 사용하는 모든 요소가 수정됩니다. 속성 값에는 기존 CSS 단위를 유지하며 계산값은 참고용 placeholder로 표시합니다. 빈 값 또는 ↺는 해당 범위의 수정 선언을 제거합니다. CSS 변수를 수정하면 해당 이름의 기존 선언을 원래 선언 범위에서 수정합니다.

반응형 구간 편집은 현재 뷰포트와 일치하는 기존 최상위 width 미디어 쿼리를 우선 사용합니다. 없으면 Mobile ≤767px, Tablet 768–1023px, Desktop ≥1024px 구간을 만듭니다. 실제 적용 쿼리를 속성 패널에 표시합니다. 화면 배율과 iframe 뷰포트는 별개입니다.

HTML 파일 다운로드, HTML 클립보드 복사, PNG/JPEG 내보내기를 지원합니다. 이미지 내보내기는 현재 뷰포트 크기 또는 전체 문서 높이, 1–3배 배율, PNG 투명도, JPEG 품질을 선택합니다. 이미지는 내장 Data URL로 저장합니다. 내보낸 HTML은 다시 업로드할 수 있습니다.

## 상태와 CSS

렌더링된 iframe의 Document가 활성 문서의 단일 원본입니다. Zustand에 별도의 HTML 객체 트리를 중복 저장하지 않습니다. UI는 revision을 통해 문서 변경을 관찰하며, 속성 변경은 CSSOM/DOM에 직접 반영합니다. 문서 전체를 srcDoc에 반복 주입하지 않습니다. srcDoc은 파일을 열 때 사용하고, Undo/Redo는 같은 iframe 문서의 head/body를 복원합니다.

getComputedStyle은 참고값과 배치 측정에만 사용합니다. 문서 전체의 계산된 속성을 HTML에 저장하지 않습니다. 실제 수정 선언은 편집용 CSS 계층에 분리하고, 기존 스타일·클래스·미디어 쿼리는 보존합니다. 편집용 계층은 기존 스타일보다 먼저 선언하여 important 선언의 CSS 계층 우선순위를 확보합니다. 기존 인라인 important 속성은 낮은 specificity의 기준 규칙으로 보존하고, 편집을 제거하면 원래 인라인 우선순위를 복원합니다. 반응형 구간 밖의 원래 값도 유지합니다.

HTML 내보내기는 선택 UI를 포함하지 않으며 내부 `data-sb-*` 속성을 제거합니다. 수정 CSS가 사용하는 내부 식별자는 일반 고유 클래스로 치환합니다. 수정 CSS 계층 자체는 최종 디자인을 유지하기 위해 남습니다.

Undo/Redo는 최대 60개 스냅샷 및 약 2,400만 UTF-16 코드 단위의 이전 이력을 유지합니다. 드래그·리사이즈·입력 중 색상 변경은 트랜잭션으로 묶습니다. 파일 변경·페이지 이동·탭 종료 시 저장하지 않은 변경을 안내합니다. 원본 초기화도 실행 취소할 수 있습니다. 영구 저장은 없습니다.

## 보안과 제한

- HTML은 8MB, 요소는 10,000개로 제한합니다. 추가 이미지 파일은 4MB, 이미지 출력은 3,200만 픽셀로 제한합니다.
- 허용 태그·속성을 검증하고 script, 이벤트 핸들러, 외부 링크/리소스, 폼 동작, iframe/object/embed, SVG 실행 요소를 제거합니다.
- CSS 이스케이프와 주석을 해석해 외부 URL, import, image-set 등을 검증합니다. 안전하지 않은 CSS가 포함된 스타일 블록은 블록 단위로 제거하고 안내합니다. 따라서 외부 의존성이 있는 HTML은 내장 리소스로 정리해야 합니다.
- iframe은 `sandbox="allow-same-origin"`만 사용합니다. 스크립트·폼·팝업·상위 페이지 이동 권한은 부여하지 않습니다. 부모 앱이 DOM을 직접 편집하므로 allow-scripts가 필요하지 않습니다.
- CSP는 기본 리소스·스크립트·네트워크·폼·프레임을 차단하고, 내장 스타일·Data URL 이미지/폰트만 허용합니다. 내보낸 HTML에도 이 정책을 유지합니다.
- 사용자 HTML은 앱의 주 DOM에 삽입하지 않습니다. 파일 처리에 네트워크 API를 사용하지 않습니다.
- 디자인 경로에서는 광고 스크립트를 로드하지 않습니다. 광고가 이미 로드된 앱에서 디자인 경로로 SPA 이동하면 깨끗한 문서를 다시 로드합니다. 기존 다른 경로의 프로덕션 광고 스크립트는 유지됩니다.

## 기술적 제약과 후속 개선 범위

- 단일 HTML을 대상으로 하며 JavaScript/프레임워크 프로젝트/외부 CDN/ZIP은 지원하지 않습니다. 안전하지 않은 입력은 원본과 시각적으로 달라질 수 있습니다. 보안 처리된 문서가 초기화 기준입니다.
- 일반적인 선형·원형 그라데이션은 시각적으로 편집합니다. 복합 배경, 방향 키워드, 임의 중심, 길이 기반 stop 등 분석하지 못하는 값은 원본 문자열로 보존합니다. 사용자가 새 그라데이션을 명시적으로 만들거나 값을 직접 입력할 수 있습니다.
- 반응형 쿼리 재사용은 최상위 width 쿼리를 대상으로 합니다. 중첩 미디어/컨테이너 쿼리의 의미 추론이나 모든 중첩 구간에 대한 별도 선택 UI는 제공하지 않습니다. 원본 규칙은 유지됩니다.
- CSS 애니메이션·전환이 활성화된 요소는 선택 경계와 조작 위치에 차이가 생길 수 있습니다. 원본 초기화와 Undo로 복원할 수 있습니다.
- 일반 흐름의 캔버스 드래그는 같은 부모 내 순서 변경입니다. 부모 변경은 레이어 드롭/부모 선택을 사용합니다. 변형이 중첩된 요소의 자유 배치 전환과 회전된 경계의 북/서쪽 리사이즈는 전문 디자인 도구의 앵커 배치와 차이가 있을 수 있습니다.
- 이미지 변환은 브라우저 SVG foreignObject→Canvas를 사용합니다. 폰트, SVG 효과, pseudo 요소, fixed/sticky, 스크롤, 복잡한 CSS와 브라우저에 따라 차이가 있을 수 있습니다. 이미지 결과를 확인해야 하며 실패 시 안내합니다. HTML이 가장 충실한 결과물입니다. 내장 폰트가 이미지 변환에서 재현되는지는 브라우저에 따라 다릅니다.
- 브라우저 자동 검증은 Chromium 계열에서 수행합니다. Safari/Firefox 및 실제 Cloudflare 배포 후의 추가 검증은 별도입니다. 이번 작업에서 실제 배포는 수행하지 않습니다.

## 검증·빌드·배포

```sh
corepack yarn install --frozen-lockfile
corepack yarn typecheck
corepack yarn lint
corepack yarn test
corepack yarn test:browser
corepack yarn build
corepack yarn preview
corepack yarn deploy
```

`test:browser`는 로컬 Vite 서버(5189)와 headless Edge(CDP 9347)를 시작하고 종료합니다. 기본 실행 파일은 Windows의 Microsoft Edge입니다. 다른 환경에서는 `EDGE_PATH`에 설치된 Chromium 계열 실행 파일 경로를 지정합니다. 테스트 프로필은 Git에서 제외된 `.verification/design-browser`를 사용합니다. 테스트용 브라우저 프로세스에만 환경 호환 옵션을 적용하며 앱의 iframe 보안 설정과는 별개입니다.

Cloudflare Worker와 `wrangler.jsonc`의 `single-page-application` 자산 처리를 유지합니다. `/screenshot`, `/design` 직접 접근·새로고침은 동일한 SPA 진입점을 사용합니다. `SITE_URL`을 설정하면 기존 프리렌더 과정이 canonical/OG/sitemap을 생성합니다. 미설정 시 해당 메타데이터를 생략한다는 기존 경고가 표시됩니다.

테스트 픽스처는 `tests/fixtures/design`에 있습니다. DOM/Flex/Grid/미디어 쿼리/변수/클래스/그라데이션/그림자/SVG/Data URL과 악성 HTML을 포함합니다. 순수 함수 테스트는 기본 테스트에 포함하고, 실제 DOM·CSSOM·격리·이미지 출력·UI 선택은 별도 브라우저 테스트로 검증합니다.

## 이번 작업의 검증 결과

- TypeScript 검사, ESLint, Prettier 검사, 프로덕션 빌드 통과.
- 기본 테스트 178개 통과. 기존 테스트 174개를 모두 유지하고 리소스 정책·그라데이션 테스트를 추가했습니다.
- 실제 Edge 브라우저 통합 테스트 16개 통과. 마우스 리사이즈·자유 배치 드래그, 키보드 Undo, PNG 투명 픽셀, HTML 재업로드, 인라인 important와 반응형 우선순위, 안전한 SVG Data URL, 악성 HTML 및 직접 경로 접근을 검증했습니다.
- 악성 테스트 HTML의 외부 네트워크 요청 시도 0건, 스크립트 실행 0건을 확인했습니다.
- 프로덕션 빌드에서 스크린샷 광고 스크립트의 유지와 디자인 경로의 제3자 스크립트 격리를 확인했습니다.
- 기존 Cloudflare 보안 헤더(CSP, X-Frame-Options)를 로컬 HTTP 응답에 적용한 상태에서도 `/design` 직접 접근과 HTML iframe 렌더링이 정상 동작했습니다. 실제 Cloudflare 계정으로 배포하지는 않았습니다.
- `SITE_URL` 미설정에 따른 기존 SEO 메타데이터 생략 경고가 있습니다. 배포 도메인을 확인하고 빌드 환경에 설정하세요.
