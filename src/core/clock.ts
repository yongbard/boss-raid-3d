// 실제 프레임 시간 → 규칙 조각(1/60초) 수. 앱 전환 뒤 돌아와도 한 프레임은 0.1초까지만
export const STEP = 1 / 60;
export const MAX_FRAME = 0.1;

export function advanceFrame(acc: number, realDt: number): { steps: number; acc: number } {
  acc += Math.min(realDt, MAX_FRAME);
  const steps = Math.floor(acc / STEP + 1e-9);
  return { steps, acc: Math.max(0, acc - steps * STEP) };
}
