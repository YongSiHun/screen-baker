# Screen Baker (https://screenbaker.app/)

## 개요

- 앱 스크린샷에 템플릿·기기 프레임·문구를 더해 App Store·Google Play용 PNG/ZIP 제작
- AI가 만든 단일 HTML을 업로드해 요소별 디자인을 편집하고 HTML/PNG/JPEG로 내보내기
- 브라우저에서 로컬 처리 · 회원가입 및 별도 백엔드 없이 사용

![alt text](docs/screen-baker-cover.png)
![alt text](docs/screen-baker-01-upload.png)
![alt text](docs/screen-baker-02-design.png)
![alt text](docs/screen-baker-03-export.png)

## 기술스택

- FE: React 19 · TS 5.9 · Zustand 5 · TW CSS 4
- Build: Vite 7 · Export: JSZip
- Infra: CF Workers
- Runtime: Node.js ≥22.12 · Yarn 1.22.22

## 명령어

```sh
yarn install --frozen-lockfile # Deps 설치
yarn start                     # Dev
yarn typecheck                 # TS 검사
yarn lint                      # Lint
yarn lint:fix                  # Lint 수정
yarn format                    # Fmt
yarn format:check              # Fmt 검사
yarn test                      # Test
yarn build                     # Prod 빌드
yarn preview                   # 로컬 HTTPS
yarn deploy                    # CF 배포
```

## UI 디자인 기준

화면을 추가하거나 수정할 때는 [디자인 컨벤션](docs/design-conventions.md)의 글자 크기, 여백, 문구와 상태 표시 기준을 따릅니다.
