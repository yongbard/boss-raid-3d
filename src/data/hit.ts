// 보스 피해 등급 (설계 docs/2026-12-10-phase6a-design.md 4절). 기준 = 보통 난이도, 1레벨 바람 궁수(체력 480, 방어 2.7 → 받는 피해 × 0.861)
// 숫자는 방어 계산 전: 작음 약 12%, 보통 약 28% (연속 4대째에 죽음), 절반 50% (2대), 즉사. 즉사는 Infinity 면 JSON(멀티)에서 null 이 되어 유한한 큰 수
export const HIT = { small: 67, normal: 156, half: 280, lethal: 1e6 };
