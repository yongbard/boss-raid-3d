// 보스 1 버섯왕 (설계 6.2 #1). hard 기준 출발값
import { HIT } from './hit';
export const MUSHROOM = {
  hp: 9000, r: 70, x: 0, y: -200,
  firstAt: 2,      // 첫 패턴까지(초)
  gap: 0.8,        // 패턴 끝난 뒤 쉬는 시간
  cd: { 1: 6, 2: 5, 3: 8, 4: 10, 5: 10, 6: 8, 8: 45, 9: 45 } as Record<number, number>, // 패턴 → 다시 쓸 때까지 초 (분열은 한 번뿐이라 없음, 공략 8·9 는 45)
  phase2: 0.6, phase3: 0.25, // 체력 비율 구간
  p1: { count: 3, r: 90, jitter: 150, warn: 1.0, active: 4.0, tick: 0.5, dmg: HIT.small, busy: 1.5 },            // 포자 구름
  p2: { count: 7, r: 45, spacing: 80, delay: 0.12, warn: 0.7, active: 0.25, dmg: HIT.normal, again: 0.6, turn: Math.PI / 6, busy: 2.4 }, // 뿌리 찌르기 두 번 (두 번째 줄은 again 초 뒤, ± turn)
  p3: { count: 6, within: 250, r: 60, warn: 1.1, delay: 0.1, active: 0.2, dmg: HIT.normal, puddleR: 50, puddle: 3, tick: 0.5, puddleDmg: HIT.small, busy: 1.6 }, // 포자 비 (떨어진 자리에 독 장판)
  p4: { len: 650, w: 140, warn: 0.9, speed: 1100, active: 0.6, dmg: HIT.half, busy: 1.6 },                      // 몸통 박치기
  p5: { r: 220, warn: 0.8, active: 6.0, slow: 0.5, busy: 1.0 },                                           // 균사 그물
  p6: { count: 48, gapCount: 5, speed: 260, r: 10, dmg: HIT.small, life: 4, second: 0.8, busy: 1.2 },             // 포자 폭발
  p7: { offset: 150, r: 50, busy: 1.0 },                                                                  // 분열
  p8: { count: 3, r: 85, within: 350, apart: 200, reach: 320, anchorJitter: 80, warn: 2.2, active: 1.0, dmg: HIT.lethal, busy: 8.8, // 공략 2 숲의 분노 세 번 (첫 라운드 = 6b 숲의 분노). reach = 그물로 느려져도 닿는 거리(220×0.5×2.2 + r)
    rounds: [{ count: 2, r: 75, warn: 1.8 }, { count: 1, r: 70, warn: 1.6 }], // 2·3 라운드: 앞 라운드가 끝나면 예고
    hop: { reach: 360, apart: 180 }, spores: 6 }, // 다음 원은 앞 원 모두에서 reach 안(걸어서 닿게)·apart 이상(움직이게), 라운드마다 원 밖에 포자 덩어리
  p9: { r: 260, safe: 180, first: 1.2, gaps: [1.8, 1.5, 1.3, 1.1], active: 0.3, root: { len: 600, w: 110, gap: 0.8 }, dmg: HIT.half, busy: 8.2 }, // 공략 1 포자 심장: 원(안) ↔ 도넛(밖) 번갈아, 끝에 뿌리 십자 두 번
};
