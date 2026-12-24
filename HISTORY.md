# HISTORY

## 2026-12-24 10:19 3D 판 만듦

- 한 일: warcraft_usemap_1208 을 복사해 보이는 것을 모두 Three.js 3D 로 바꿈. 투기장 3곳, 인물 3명·보스 3마리(꼬마 버섯·풍뎅이 포함), 모든 장판·탄·스킬 연출, 메뉴 뒤 3D 장면, 카메라. 규칙(src/core, src/data, src/net)은 원본과 같음.
- 같이 고친 것: 그로기 때 화면 전체가 번쩍이던 것을 옅게, 승리 창 버튼이 얻은 룬 글자를 가리던 것, 폰 양옆 여백까지 장면이 이어지게.
- 데이터: 원본 data/art 의 Blender 파일 → GLB, Poly Haven CC0. src/public/3d 합계 약 15MB.
- 설정: Three.js 0.188, Phaser 4.2.1, Vite 8.
- 확인: 단위 시험 316개 통과, src/tools/flow.mjs 로 제목 → 승리 → 캠프 → 패배까지 PC(1280x720)와 폰 크기(844x390) 통과.
- 결과 파일: src/view, src/game/draw.ts, src/public/3d
