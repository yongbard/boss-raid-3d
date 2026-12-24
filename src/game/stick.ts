// 조이스틱 시작 판정 (Phaser 없이 테스트). 떠다님 = 왼쪽 절반 누른 자리, 고정 = 기본 자리 둘레만
import type { StickMode } from './settings';

export const STICK_R = 90;
export const STICK_HOME = { x: 200, y: 560 }; // 손 뗐을 때 흐리게 그리는 자리, 고정 모드의 자리

export function stickStart(mode: StickMode, x: number, y: number): { x: number; y: number } | null {
  if (mode === 'fixed') return Math.hypot(x - STICK_HOME.x, y - STICK_HOME.y) <= STICK_R * 1.6 ? { ...STICK_HOME } : null;
  return x < 640 ? { x, y } : null;
}
