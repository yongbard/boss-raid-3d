// 보스 3 심해 군주 (설계 6.2 #3, 만드는 방식은 docs/2026-12-08-phase2c2-plan.md). hard 기준 출발값
import { HIT } from './hit';
export const DEEP = {
  hp: 20000, r: 85, x: 0, y: -200,
  firstAt: 2, gap: 0.6, cd: { 1: 8, 2: 10, 3: 12, 4: 15, 5: 7, 6: 40, 7: 20, 8: 40, 9: 45, 10: 45 } as Record<number, number>, phase2: 0.6, phase3: 0.25,
  p1: { count: 3, len: 1200, w: 100, delay: 0.3, warn: 1.0, active: 0.3, dmg: HIT.half, busy: 2.0 },                 // 촉수 내려치기 (가장자리 → 대상 자리)
  p2: { r: 110, warn: 0.9, active: 0.2, dmg: HIT.small, ink: 5, sight: 180, busy: 1.2 },                            // 먹물 (맞으면 ink 초 동안 내 둘레 sight 밖 어두움)
  p3: { r: 450, pull: 80, core: 90, warn: 0.8, active: 4, tick: 0.4, dmg: HIT.small, busy: 1.5 },                    // 소용돌이 (가운데 core 원은 계속 아픔)
  p4: { r: 40, hp: 200, life: 4, dmg: HIT.small / 4, busy: 1.5 },                                                      // 물방울 감옥 (hp × 보스 체력 배율)
  p5: { count: 3, w: 50, spacing: 240, jitter: 40, delay: 0.35, warn: 1.0, active: 0.3, dmg: HIT.normal, again: 1.0, busy: 3.0 }, // 전기 뱀장어 두 번 (둘째 묶음은 again 초 뒤, 같은 방향 spacing/2 엇갈림)
  p6: { count: 17, spacing: 75, r: 45, speed: 330, gapCount: 2, gaps: 2, second: 0.9, lead: 1.0, dmg: HIT.lethal, fx: 'water' as const, busy: 3.0 }, // 해일: 틈 둘 있는 물 벽이 두 번(직각). 탄 하나가 즉사
  p7: { rs: [450, 320, 200], every: 2, warn: 1.5, tick: 0.5, dmg: HIT.small, busy: 3.0 },                           // 밀물 (가운데 안전 원이 every 초마다 좁아짐)
  p9: { len: 1300, w: 90, v: 0.7, warn: 1.0, flipAt: 5, time: 10, tick: 1.0, dmg: HIT.half, busy: 10.3, // 공략 1 회전 촉수: 보스에서 마주 본 촉수 둘이 초당 v 라디안으로 돌다가 flipAt 초에 반대로 (끝 1초 전 깜빡임)
    drops: { count: 5, start: 1.5, every: 1.6, r: 80, warn: 1.2, stalk: 300, lock: 0.5 } }, // 도는 동안 사람을 따라오다 굳는 물방울
  p10: { gaps: [2, 2, 2, 1], starts: [0, 1.2, 2.2, 3.1], busy: 5.6 },                                              // 공략 2 해일 네 번 (벽 모양은 p6)
};
