# boss_raid_3d_261224 — 보스 레이드 3D

## JIRA

없음 (취미 프로젝트)

## 목적

2D 폰 웹게임 보스 레이드(C:\Users\USER\Desktop\yongbeom\warcraft_usemap_1208)의 화면을 고화질 3D 로 바꾼 판. 규칙·수치·보스 패턴·같이 하기는 원본과 같고, 보이는 것만 새로 만들었다.

## 현재 상태

- 배포: https://yongbard.github.io/boss-raid-3d/ (레포 yongbard/boss-raid-3d, main 에 push 하면 GitHub Actions 가 시험·빌드 뒤 올림)
- 되는 것: 캐릭터 3명, 보스 3마리의 모든 패턴, 캠프(상점·장비·룬), 승리·패배, 같이 하기(최대 4명).
- 같이 하기 서버는 원본의 것(wss://boss-raid.dydqkem.workers.dev)을 같이 쓴다. 원본의 src/core·src/net 을 바꾸면 이쪽도 같이 바꿔야 방에서 서로 맞는다.
- 저장(진행 중인 판, 설정)은 원본과 따로 남는다.
- 실제 폰에서 프레임 확인은 아직 안 함.

## 데이터

- 인물·보스 3D 모델: 원본 폴더 data/art 의 모델(Blender 파일)을 GLB 로 내보냄. 결과는 src/public/3d
- 바닥 재질·바위·나무 등: Poly Haven (받은 원본은 data/ 아래, git 제외). 출처는 docs/credits.md

## 모델(출처)

- 인물·보스: Gemini 원화를 TripoSR(MIT) 로 3D 로 만든 것 (원본 프로젝트에서 만듦)
- Blender 5.3.1: C:\Users\USER\blender\blender-5.3.1-windows-x64

## 폴더 구조

```
boss_raid_3d_261224/
├── README.md, HISTORY.md, package.json, tsconfig.json, vite.config.ts, .gitignore
├── .github/workflows/pages.yml   main push → 시험·빌드 → GitHub Pages
├── docs/credits.md               에셋 출처
├── src/
│   ├── index.html, main.ts, style.css
│   ├── core/, data/, net/        규칙·수치·통신 (원본과 같음)
│   ├── game/                     메뉴·캠프·전투 화면(Phaser), 조작
│   │   ├── ArenaScene.ts         전투 화면
│   │   └── draw.ts               전투 상태를 3D 로 옮겨 그림
│   ├── view/                     3D (Three.js)
│   │   ├── stage.ts              카메라·빛 번짐·화질 자동 조절
│   │   ├── env.ts                보스마다 투기장(바닥·소품·조명)
│   │   ├── actor.ts              인물·보스 동작
│   │   ├── fx.ts                 장판·폭발·해일·회오리 등
│   │   ├── lobby.ts              메뉴 뒤에 선 인물
│   │   └── shapes.ts             모양 만드는 도구
│   ├── public/                   3d(모델·재질), art(초상화·아이콘), fonts
│   └── tools/
│       ├── models.sh, blend/     원본 Blender 파일 → GLB
│       ├── assets.mjs            Poly Haven 받기, 모델·재질 줄이기
│       ├── shot.mjs              패턴 화면 찍기
│       ├── flow.mjs              제목부터 승리·패배까지 자동으로 눌러 보기
│       ├── multi.mjs             창 둘로 같이 하기 확인
│       ├── sheet.mjs             그림 여러 장을 한 장으로
│       └── font_subset.py        쓰는 글자만 담은 글꼴
├── data/                         받은 원본·찍은 화면 (git 제외)
├── logs/                         (git 제외)
├── conversations/                대화 기록 (git 제외)
└── archive/
```

## 실행

```
npm install
npm run dev          # http://localhost:5180
npm test             # 단위 시험
npm run typecheck
npm run build
node src/tools/flow.mjs http://localhost:5180/ 844x390@2 data/shots/flowm   # 자동으로 눌러 보기
```

주소 옵션(확인용): ?boss=queen 또는 deep, ?pattern=숫자(그 패턴만 되풀이), ?char=guard·astro·archer(스킬을 다 배운 채), ?q=0·1·2(화질 고정), ?perf=1(성능 숫자)

## 경로

- 로컬: C:\Users\USER\Desktop\yongbeom\boss_raid_3d_261224
- 서버: 없음
