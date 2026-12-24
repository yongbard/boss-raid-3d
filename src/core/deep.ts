// 보스 3 심해 군주: 촉수·먹물·소용돌이·물방울 감옥·전기 뱀장어·해일·밀물·대소용돌이
import type { Boss, Player, World } from './types';
import { addHazard } from './world';
import { bulletLine, phaseMax, thinkWith } from './boss';
import { DEEP as D } from '../data/deep';
import { ARENA_R } from '../data/arena';

export function createDeep(w: World): Boss[] {
  const hp = D.hp * w.mods.bossHp;
  return [{ id: w.nextId++, x: D.x, y: D.y, r: D.r, hp, maxHp: hp, nextPatternAt: w.t + D.firstAt, lastPattern: 0 }];
}

export function availableDeep(w: World, b: Boss): number[] {
  const max = phaseMax(b, D.phase2, D.phase3);
  const safeUp = w.hazards.some(h => h.shape.k === 'safe');
  const trapped = w.adds.some(a => a.trap !== undefined);
  const wall = w.bullets.some(b => b.fx === 'water'); // 해일 벽이 지나가는 중
  const mech = w.bosses.some(x => x.mech), ratio = b.hp / b.maxHp;
  return [...Array.from({ length: max }, (_, i) => i + 1), ...(ratio <= D.phase2 ? [9] : []), ...(ratio <= D.phase3 ? [10] : [])].filter(n => n !== b.lastPattern
    && !(n === 4 && trapped) && !((n === 6 || n === 7 || n === 8 || n === 9 || n === 10) && safeUp) && !((n === 6 || n === 8 || n === 10) && wall)
    && !((n === 8 || n === 10) && !w.mods.finale) && !((n === 9 || n === 10) && mech));
}

export const thinkDeep = (w: World, b: Boss): void => thinkWith(w, b, availableDeep, runDeep, D.gap, { phase2: D.phase2, phase3: D.phase3, solo: [4, 6, 7, 8, 9, 10], cd: D.cd, mech: [9, 10], counter: [1, 5] });

const alive = (w: World) => w.players.filter(p => p.alive);

/** 패턴 n 을 시작하고 보스가 묶이는 시간(초)을 돌려준다 */
export function runDeep(w: World, b: Boss, n: number): number {
  const ps = alive(w);
  const target: Player = ps[Math.floor(w.rng() * ps.length)];
  switch (n) {
    case 1: // 가장자리 무작위 자리에서 대상 자리를 지나 내려침
      for (let i = 0; i < D.p1.count; i++) {
        const a = w.rng() * Math.PI * 2, x = Math.cos(a) * ARENA_R, y = Math.sin(a) * ARENA_R;
        addHazard(w, { k: 'rect', x, y, angle: Math.atan2(target.y - y, target.x - x), len: D.p1.len, w: D.p1.w },
          { warn: D.p1.warn + D.p1.delay * i, active: D.p1.active, dmg: D.p1.dmg, fx: 'tentacle' });
      }
      return D.p1.busy;
    case 2:
      for (const p of ps)
        addHazard(w, { k: 'circle', x: p.x, y: p.y, r: D.p2.r }, { warn: D.p2.warn, active: D.p2.active, dmg: D.p2.dmg }).ink = D.p2.ink;
      return D.p2.busy;
    case 3:
      addHazard(w, { k: 'circle', x: 0, y: 0, r: D.p3.r }, { warn: D.p3.warn, active: D.p3.active, dmg: 0 }).pull = D.p3.pull;
      addHazard(w, { k: 'circle', x: 0, y: 0, r: D.p3.core }, { warn: D.p3.warn, active: D.p3.active, dmg: D.p3.dmg, tick: D.p3.tick });
      return D.p3.busy;
    case 4:
      w.adds.push({ id: w.nextId++, x: target.x, y: target.y, r: D.p4.r, hp: D.p4.hp * w.mods.bossHp, speed: 0, dmg: D.p4.dmg,
        trap: target.id, until: w.t + D.p4.life });
      return D.p4.busy;
    case 5: { // 같은 방향 선 3개, 간격 spacing ± jitter. again 초 뒤 spacing/2 엇갈린 셋
      const a = w.rng() * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      for (const [shift, late] of [[0, 0], [D.p5.spacing / 2, D.p5.again]])
        for (let i = 0; i < D.p5.count; i++) {
          const o = (i - (D.p5.count - 1) / 2) * D.p5.spacing + shift + (w.rng() * 2 - 1) * D.p5.jitter;
          addHazard(w, { k: 'rect', x: -c * ARENA_R - s * o, y: -s * ARENA_R + c * o, angle: a, len: 2 * ARENA_R, w: D.p5.w },
            { delay: late, warn: D.p5.warn + D.p5.delay * i, active: D.p5.active, dmg: D.p5.dmg, fx: 'bolt' });
        }
      return D.p5.busy;
    }
    case 6: {
      const a = w.rng() * Math.PI * 2;
      bulletLine(w, a, w.t, D.p6);
      bulletLine(w, a + Math.PI / 2, w.t + D.p6.second, D.p6);
      return D.p6.busy;
    }
    case 7: // 예고 배율은 첫 원에만: 다음 원은 앞 원이 끝나는 순간 시작
      D.p7.rs.forEach((r, k) => addHazard(w, { k: 'safe', circles: [{ x: 0, y: 0, r }] },
        { warn: D.p7.warn + (D.p7.every * k) / w.mods.warn, active: D.p7.every, dmg: D.p7.dmg, tick: D.p7.tick }));
      return D.p7.busy;
    case 8:
      return Math.max(runDeep(w, b, 3), runDeep(w, b, 5), runDeep(w, b, 6));
    case 9: { // 공략 1 회전 촉수: 보스에서 마주 본 촉수 둘이 돌다가 flipAt 에 반대로, 사람을 따라오다 굳는 물방울
      const P = D.p9, a0 = Math.atan2(target.y - b.y, target.x - b.x) + Math.PI / 2, k = w.mods.warn;
      b.charge = undefined;
      for (const turn of [0, Math.PI]) {
        const h = addHazard(w, { k: 'rect', x: b.x, y: b.y, angle: a0 + turn, len: P.len, w: P.w },
          { warn: P.warn, active: (P.time - P.warn) * k, dmg: P.dmg, tick: P.tick, fx: 'tentacle' });
        h.spin = { a0: a0 + turn, v: P.v, t0: w.t, flip: w.t + P.flipAt * k };
      }
      for (let i = 0; i < P.drops.count; i++) {
        const p = ps[i % ps.length];
        const h = addHazard(w, { k: 'circle', x: p.x, y: p.y, r: P.drops.r }, { delay: P.drops.start + P.drops.every * i, warn: P.drops.warn, active: 0.2, dmg: P.dmg, fx: 'drop' });
        h.stalk = { v: P.drops.stalk, until: h.warnUntil - P.drops.lock };
      }
      return P.busy;
    }
    case 10: { // 공략 2 해일 네 번: 매번 90도 돈 방향, 틈 2·2·2·1
      const a = w.rng() * Math.PI * 2;
      D.p10.starts.forEach((s, i) => bulletLine(w, a + (i * Math.PI) / 2, w.t + s * w.mods.warn, { ...D.p6, gaps: D.p10.gaps[i] }));
      return D.p10.busy;
    }
  }
  throw new Error(`심해 군주 패턴 ${n} 없음`);
}
