import type { Shape } from './types';
import { ARENA_R } from '../data/arena';

export function contains(s: Shape, x: number, y: number): boolean {
  switch (s.k) {
    case 'circle':
      return Math.hypot(x - s.x, y - s.y) <= s.r;
    case 'rect': {
      const dx = x - s.x, dy = y - s.y;
      const along = dx * Math.cos(s.angle) + dy * Math.sin(s.angle);
      const across = -dx * Math.sin(s.angle) + dy * Math.cos(s.angle);
      return along >= 0 && along <= s.len && Math.abs(across) <= s.w / 2;
    }
    case 'safe':
      return !s.circles.some(c => Math.hypot(x - c.x, y - c.y) <= c.r);
    case 'tri': {
      // 세 변에 대해 같은 쪽이면 안
      const [a, b, c] = s.pts;
      const side = (p: typeof a, q: typeof a) => (q.x - p.x) * (y - p.y) - (q.y - p.y) * (x - p.x);
      const d1 = side(a, b), d2 = side(b, c), d3 = side(c, a);
      return (d1 >= 0 && d2 >= 0 && d3 >= 0) || (d1 <= 0 && d2 <= 0 && d3 <= 0);
    }
  }
}

/** 중심이 반지름 ARENA_R - r 안에 있게 민다 */
export function clampToArena(p: { x: number; y: number }, r = 0): void {
  const max = ARENA_R - r, d = Math.hypot(p.x, p.y);
  if (d > max) { p.x *= max / d; p.y *= max / d; }
}
