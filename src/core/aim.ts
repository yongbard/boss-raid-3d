// 조준: 입력의 aim(내 자리 기준 상대 좌표)이 있으면 그쪽, 없으면 자동(가장 가까운 적, 없으면 보는 쪽). 화면 쪽(input.ts)도 미리보기에 씀
import type { Add, Boss, Player, SkillSpec, World } from './types';

export const hidden = (w: World, b: Boss) => b.hiddenUntil !== undefined && w.t < b.hiddenUntil;
/** 맞힐 수 있는 것: 땅속에 숨지 않은 보스 + 졸개 */
export const targets = (w: World): (Boss | Add)[] => [...w.bosses.filter(b => !hidden(w, b)), ...w.adds];

/** range 안 가장 가까운 보스·졸개. 거리는 몸 가장자리까지 (큰 보스에 붙으면 근접 스킬도 겨눔) */
export function nearest(w: World, p: Player, range: number): Boss | Add | undefined {
  let best: Boss | Add | undefined, bd = range;
  for (const t of targets(w)) {
    const d = Math.hypot(t.x - p.x, t.y - p.y) - t.r;
    if (d <= bd) { bd = d; best = t; }
  }
  return best;
}

/** 스킬이 닿는 거리: 사거리, 없으면 뛰는 거리, 없으면 길이 */
export const reach = (s: SkillSpec): number => {
  const o = s as { range?: number; dist?: number; len?: number };
  return o.range ?? o.dist ?? o.len ?? 0;
};
/** 자리에 떨어지는 스킬(나머지는 방향) */
export const isPoint = (s: SkillSpec): boolean => s.kind === 'zone' || s.kind === 'meteors' || s.kind === 'leap';
/** 자리 스킬의 둥근 범위 반지름 (미리보기), 방향 스킬은 0 */
export const areaR = (s: SkillSpec): number => s.kind === 'zone' ? s.size : s.kind === 'meteors' ? s.spread + s.r : s.kind === 'leap' ? s.r : 0;

/** 겨눈 자리(세계 좌표). 돌진은 자동일 때 거리와 상관없이 가장 가까운 적 */
export function aimAt(w: World, p: Player, s: SkillSpec, aim?: { x: number; y: number }): { x: number; y: number } {
  const r = reach(s), len = aim ? Math.hypot(aim.x, aim.y) : 0;
  if (aim && len > 1e-6) { const k = Math.min(1, r / len); return { x: p.x + aim.x * k, y: p.y + aim.y * k }; }
  const t = nearest(w, p, s.kind === 'dash' ? Infinity : r);
  return t ? { x: t.x, y: t.y } : { x: p.x + p.dirX * r, y: p.y + p.dirY * r };
}
