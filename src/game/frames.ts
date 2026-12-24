// 성능 시험용 프레임 기록. 초당 평균(actualFps)은 짧은 끊김을 숨겨서 프레임마다 잰다
export interface FrameStats { frames: number; worst: number; over20: number }

export const newFrameStats = (): FrameStats => ({ frames: 0, worst: 0, over20: 0 });

export function recordFrame(s: FrameStats, ms: number): void {
  s.frames++;
  s.worst = Math.max(s.worst, ms);
  if (ms > 20) s.over20++;
}
