// 보스 1 버섯왕: 체력 구간으로 패턴을 고르고 장판·탄·졸개를 만든다
import type { Boss, Player, World } from './types';
import { addHazard } from './world';
import { clampToArena } from './geom';
import { safeSpots, thinkWith } from './boss';
import { MUSHROOM as M } from '../data/mushroom';
import { ARENA_R } from '../data/arena';

export function createMushroom(w: World): Boss[] {
  const hp = M.hp * w.mods.bossHp;
  return [{ id: w.nextId++, x: M.x, y: M.y, r: M.r, hp, maxHp: hp, nextPatternAt: w.t + M.firstAt, lastPattern: 0 }];
}

export function availablePatterns(w: World, b: Boss): number[] {
  const ratio = b.hp / b.maxHp;
  const max = ratio > M.phase2 ? 4 : ratio > M.phase3 ? 6 : 8;
  const all = [...Array.from({ length: max }, (_, i) => i + 1), ...(ratio <= M.phase2 ? [9] : [])];
  const busy = w.hazards.some(h => h.shape.k === 'safe') || w.bosses.some(x => x.mech); // 분열 뒤 두 보스의 공략이 겹치면 피할 곳이 없음
  return all.filter(n => n !== b.lastPattern && !(n === 7 && w.split) && !((n === 8 || n === 9) && busy) && !(n === 8 && !w.mods.finale));
}

const pick = <T>(w: World, xs: T[]): T => xs[Math.floor(w.rng() * xs.length)];
const alive = (w: World) => w.players.filter(p => p.alive);

export const thinkMushroom = (w: World, b: Boss): void => thinkWith(w, b, availablePatterns, runPattern, M.gap, { phase2: M.phase2, phase3: M.phase3, solo: [7, 8, 9], cd: M.cd, mech: [9, 8], counter: [4, 2] });

/** 보스 중심 탄 고리, gap 칸부터 gapCount 칸을 비움. from 전에는 탄이 멈춰 있고 맞지 않는다 */
function ring(w: World, b: Boss, gap: number, from: number) {
  const n = M.p6.count;
  for (let i = 0; i < n; i++) {
    if ((i - gap + n) % n < M.p6.gapCount) continue;
    const a = (i / n) * Math.PI * 2;
    w.bullets.push({ x: b.x, y: b.y, vx: Math.cos(a) * M.p6.speed, vy: Math.sin(a) * M.p6.speed, r: M.p6.r,
      dmg: M.p6.dmg, from, until: from + M.p6.life });
  }
}


/** 숲의 분노 다음 라운드 원: 앞 라운드 원마다 hop.reach 안(예고가 짧으면 줄임)에 다음 원이 하나는 있게.
 *  후보 300개 중 아직 닿는 원이 없는 앞 원을 가장 많이 덮고, 그중 앞 원들과 가장 먼 것 (hop.apart 까지만 셈) */
function hopSpots(w: World, prev: { x: number; y: number }[], count: number, r: number) {
  const reach = M.p8.hop.reach * Math.min(1, w.mods.warn), out: { x: number; y: number; r: number }[] = [];
  const open = new Set(prev.map((_, k) => k));
  for (let i = 0; i < count; i++) {
    let best = { x: 0, y: 0, r }, score = -1;
    for (let tries = 0; tries < 300; tries++) {
      const a = w.rng() * Math.PI * 2, d = Math.sqrt(w.rng()) * M.p8.within, c = { x: Math.cos(a) * d, y: Math.sin(a) * d, r };
      if (out.some(o => Math.hypot(o.x - c.x, o.y - c.y) < 2 * r)) continue;
      const ds = prev.map(q => Math.hypot(c.x - q.x, c.y - q.y));
      const s = [...open].filter(k => ds[k] <= reach).length * 1000 + Math.min(M.p8.hop.apart, ...ds);
      if (s > score) { best = c; score = s; }
    }
    prev.forEach((q, k) => { if (Math.hypot(best.x - q.x, best.y - q.y) <= reach) open.delete(k); });
    out.push(best);
  }
  return out;
}

/** 안전 원 밖, 투기장 안 무작위 자리 */
function outside(w: World, cs: { x: number; y: number; r: number }[]) {
  for (let tries = 0; ; tries++) {
    const a = w.rng() * Math.PI * 2, d = Math.sqrt(w.rng()) * (ARENA_R - 60), c = { x: Math.cos(a) * d, y: Math.sin(a) * d };
    if (tries > 50 || cs.every(o => Math.hypot(o.x - c.x, o.y - c.y) > o.r + M.p3.r)) return c;
  }
}

/** 패턴 n 을 시작하고 보스가 묶이는 시간(초)을 돌려준다 */
export function runPattern(w: World, b: Boss, n: number): number {
  const target: Player = pick(w, alive(w));
  const aim = Math.atan2(target.y - b.y, target.x - b.x);
  switch (n) {
    case 1: {
      const ps = alive(w);
      for (let i = 0; i < M.p1.count; i++) {
        const p = ps[i % ps.length], a = w.rng() * Math.PI * 2, d = w.rng() * M.p1.jitter;
        addHazard(w, { k: 'circle', x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, r: M.p1.r },
          { warn: M.p1.warn, active: M.p1.active, dmg: M.p1.dmg, tick: M.p1.tick });
      }
      return M.p1.busy;
    }
    case 2: { // 두 번째 줄은 again 초 뒤 ± turn (그때 예고가 보임)
      const second = aim + (w.rng() < 0.5 ? -1 : 1) * M.p2.turn;
      for (const [a, late] of [[aim, 0], [second, M.p2.again]] as const)
        for (let i = 0; i < M.p2.count; i++) {
          const d = b.r + M.p2.spacing * (i + 1);
          addHazard(w, { k: 'circle', x: b.x + Math.cos(a) * d, y: b.y + Math.sin(a) * d, r: M.p2.r },
            { delay: late, warn: M.p2.warn + M.p2.delay * i, active: M.p2.active, dmg: M.p2.dmg, fx: 'root' });
        }
      return M.p2.busy;
    }
    case 3: { // 포자 비: 사람 둘레에 덩어리가 하나씩 떨어지고, 그 자리에 독 장판
      const ps = alive(w), drops: { x: number; y: number }[] = [];
      for (let i = 0; i < M.p3.count; i++) {
        const p = ps[i % ps.length], a = w.rng() * Math.PI * 2, d = Math.sqrt(w.rng()) * M.p3.within;
        const c = { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d };
        clampToArena(c);
        drops.push(c);
        addHazard(w, { k: 'circle', ...c, r: M.p3.r }, { warn: M.p3.warn + M.p3.delay * i, active: M.p3.active, dmg: M.p3.dmg, fx: 'drop' });
      }
      drops.forEach((c, i) => addHazard(w, { k: 'circle', ...c, r: M.p3.puddleR }, // 덩어리가 끝난 뒤 시작: 같은 순간 두 번 맞지 않게
        { warn: M.p3.warn + M.p3.delay * i + M.p3.active, active: M.p3.puddle, dmg: M.p3.puddleDmg, tick: M.p3.tick, fx: 'puddle' }));
      return M.p3.busy;
    }
    case 4: {
      addHazard(w, { k: 'rect', x: b.x, y: b.y, angle: aim, len: M.p4.len, w: M.p4.w },
        { warn: M.p4.warn, active: M.p4.active, dmg: M.p4.dmg });
      const from = w.t + M.p4.warn * w.mods.warn;
      b.charge = { vx: Math.cos(aim) * M.p4.speed, vy: Math.sin(aim) * M.p4.speed, from, until: from + M.p4.len / M.p4.speed };
      return M.p4.busy;
    }
    case 5:
      addHazard(w, { k: 'circle', x: target.x, y: target.y, r: M.p5.r },
        { warn: M.p5.warn, active: M.p5.active, dmg: 0, slow: M.p5.slow });
      return M.p5.busy;
    case 6: {
      const g1 = Math.floor(w.rng() * M.p6.count);
      const g2 = (g1 + 1 + Math.floor(w.rng() * (M.p6.count - 1))) % M.p6.count; // 첫 틈과 다른 자리
      ring(w, b, g1, w.t);
      ring(w, b, g2, w.t + M.p6.second);
      return M.p6.busy;
    }
    case 7: {
      if (w.split) return M.p7.busy;
      w.split = true;
      const half = b.hp / 2;
      const twin: Boss = { ...b, id: w.nextId++, charge: undefined, readyAt: { ...b.readyAt }, nextPatternAt: w.t + M.p7.busy + M.gap * 2 };
      const x0 = b.x;
      for (const [x, s] of [[b, -1], [twin, 1]] as const) {
        x.hp = half; x.r = M.p7.r; x.x = x0 + s * M.p7.offset;
        clampToArena(x, x.r);
      }
      w.bosses.push(twin);
      return M.p7.busy;
    }
    case 8: { // 공략 2 숲의 분노 세 번: 라운드마다 앞 라운드가 끝나면 예고, 원은 줄고 멀어짐
      let prev = safeSpots(w, M.p8), at = M.p8.warn + M.p8.active;
      addHazard(w, { k: 'safe', circles: prev }, { warn: M.p8.warn, active: M.p8.active, dmg: M.p8.dmg });
      for (const r of M.p8.rounds) {
        const cs = hopSpots(w, prev, r.count, r.r);
        addHazard(w, { k: 'safe', circles: cs }, { delay: at, warn: r.warn, active: M.p8.active, dmg: M.p8.dmg });
        for (let i = 0; i < M.p8.spores; i++) { // 원 밖에 포자 덩어리
          const c = outside(w, cs);
          addHazard(w, { k: 'circle', ...c, r: M.p3.r }, { delay: at + 0.2 + 0.1 * i, warn: M.p3.warn, active: M.p3.active, dmg: M.p3.dmg, fx: 'drop' });
        }
        prev = cs; at += r.warn + M.p8.active;
      }
      return M.p8.busy;
    }
    case 9: { // 공략 1 포자 심장: 보스 둘레 원(안) ↔ 보스 곁만 안전(도넛) 번갈아, 끝에 뿌리 십자 두 번
      const { x, y } = b, P = M.p9;
      let at = 0, boom = P.first;
      for (let k = 0; k < 4; k++) {
        addHazard(w, k % 2 === 0 ? { k: 'circle', x, y, r: P.r } : { k: 'safe', circles: [{ x, y, r: P.safe }] },
          { delay: at, warn: boom - at, active: P.active, dmg: P.dmg });
        at = boom; boom += P.gaps[k];
      }
      for (const [turn, warn] of [[0, P.gaps[3]], [Math.PI / 4, P.root.gap]] as const) {
        for (let j = 0; j < 4; j++)
          addHazard(w, { k: 'rect', x, y, angle: aim + turn + (j * Math.PI) / 2, len: P.root.len, w: P.root.w },
            { delay: at, warn, active: P.active, dmg: P.dmg, fx: 'root' });
        at += warn;
      }
      return P.busy;
    }
  }
  throw new Error(`버섯왕 패턴 ${n} 없음`);
}
