// 스킬 버튼 끌기 → 조준 (Phaser 없음, 시험용으로 뺌). 설계 docs/2026-12-10-phase6a-design.md 6절
const MIN = 20; // 이보다 덜 끌면 톡

/** 버튼에서 (dx, dy) 만큼 끌었을 때: 톡이면 null, 아니면 단위 방향과 k = 끈 길이 / (버튼 반지름 × 2) (1 에서 자름, 자리 스킬의 거리 비율) */
export function dragAim(dx: number, dy: number, btnR: number): { x: number; y: number; k: number } | null {
  const d = Math.hypot(dx, dy);
  return d < MIN ? null : { x: dx / d, y: dy / d, k: Math.min(1, d / (btnR * 2)) };
}

/** 끌었다가 버튼 안으로 돌아와 놓으면 취소 */
export const cancelled = (px: number, py: number, b: { x: number; y: number; r: number }, dragged: boolean): boolean =>
  dragged && Math.hypot(px - b.x, py - b.y) <= b.r;
