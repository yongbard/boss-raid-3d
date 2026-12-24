// 타격감 규칙 (Phaser 없음, 시험). 큰 타격 = 틱이 아닌 한 번 피해 → 흔들림·멈춤·진동, 숫자는 최대 체력 3% 이상이면 크고 노랑
export const HIT_FEEL = { flash: 0.06, stop: 0.05, vibe: 10, maxNums: 24, numLife: 0.7, knock: 4, knockBack: 0.1 };

/** groggy = 보스가 그로기 중: 주황, 크기 +8, 틱도 큰 타격 */
export function hitStyle(dmg: number, maxHp: number, tick: boolean, groggy = false): { big: boolean; size: number; color: number } {
  const s = tick ? { big: false, size: 16, color: 0xffffff } : dmg >= maxHp * 0.03 ? { big: true, size: 28, color: 0xffd040 } : { big: true, size: 20, color: 0xffffff };
  return groggy ? { big: true, size: s.size + 8, color: 0xff8a20 } : s;
}
