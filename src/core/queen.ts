// 보스 2 모래 여왕: 늪·기둥·잠행·풍뎅이·신기루·모래 폭풍·회오리·매장
import type { Boss, Player, World } from './types';
import { addHazard, hidden } from './world';
import { clampToArena } from './geom';
import { bulletLine, phaseMax, thinkWith } from './boss';
import { HIT } from '../data/hit';
import { QUEEN as Q } from '../data/queen';
import { ARENA_R } from '../data/arena';

export function createQueen(w: World): Boss[] {
  const hp = Q.hp * w.mods.bossHp;
  return [{ id: w.nextId++, x: Q.x, y: Q.y, r: Q.r, hp, maxHp: hp, nextPatternAt: w.t + Q.firstAt, lastPattern: 0 }];
}

export function availableQueen(w: World, b: Boss): number[] {
  const max = phaseMax(b, Q.phase2, Q.phase3);
  const busy = w.hazards.some(h => h.shape.k === 'safe') || w.bosses.some(x => x.mech);
  const decoys = w.adds.some(a => a.decoy);
  return [...Array.from({ length: max }, (_, i) => i + 1), ...(b.hp <= b.maxHp * Q.phase2 ? [9] : [])].filter(n => n !== b.lastPattern
    && !((n === 3 || n === 9) && hidden(w, b)) && !(n === 5 && decoys) && !((n === 8 || n === 9) && busy) && !(n === 8 && !w.mods.finale));
}

export const thinkQueen = (w: World, b: Boss): void => thinkWith(w, b, availableQueen, runQueen, Q.gap, { phase2: Q.phase2, phase3: Q.phase3, solo: [3, 5, 8, 9], cd: Q.cd, mech: [9, 8], counter: [1, 4] });

const alive = (w: World) => w.players.filter(p => p.alive);

/** 풍뎅이 한 줄: 틈 하나 */
const beetles = (w: World, angle: number, from: number) => bulletLine(w, angle, from, { ...Q.p4, gaps: 1 });

/** 패턴 n 을 시작하고 보스가 묶이는 시간(초)을 돌려준다 */
export function runQueen(w: World, b: Boss, n: number): number {
  const ps = alive(w);
  const target: Player = ps[Math.floor(w.rng() * ps.length)];
  switch (n) {
    case 1:
      for (const p of ps)
        addHazard(w, { k: 'circle', x: p.x, y: p.y, r: Q.p1.r },
          { warn: Q.p1.warn, active: Q.p1.active, dmg: Q.p1.dmg, tick: Q.p1.tick, slow: Q.p1.slow }).pull = Q.p1.pull;
      return Q.p1.busy;
    case 2: // 세 묶음, 기둥은 사람을 따라오다 굳음 (그 순간 사람 자리)
      for (let k = 0; k < 3; k++)
        for (let i = 0; i < Q.p2.count; i++) {
          const p = ps[i % ps.length], a = w.rng() * Math.PI * 2, d = Math.sqrt(w.rng()) * Q.p2.within;
          const c = { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d };
          clampToArena(c);
          const h = addHazard(w, { k: 'circle', ...c, r: Q.p2.r }, { delay: Q.p2.again * k, warn: Q.p2.warn + Q.p2.delay * i, active: Q.p2.active, dmg: Q.p2.dmg, fx: 'pillar' });
          h.stalk = { v: Q.p2.stalk, until: h.warnUntil - Q.p2.lock };
        }
      return Q.p2.busy;
    case 3: { // 숨는 동안 대상 발밑에 예고, 끝나는 순간 그 자리로 나오며 피해
      const at = w.t + Q.p3.hide * w.mods.warn;
      const spot = { x: target.x, y: target.y };
      clampToArena(spot, b.r);
      b.hiddenUntil = at;
      b.charge = undefined;
      b.move = { ...spot, at };
      addHazard(w, { k: 'circle', ...spot, r: Q.p3.r }, { warn: Q.p3.hide, active: Q.p3.active, dmg: Q.p3.dmg, fx: 'rise' });
      return Q.p3.busy;
    }
    case 4: {
      const a = w.rng() * Math.PI * 2;
      beetles(w, a, w.t);
      beetles(w, a + Math.PI / 2, w.t + Q.p4.second);
      return Q.p4.busy;
    }
    case 5: { // 둘레 네 자리 중 하나로 옮기고 나머지에 가짜
      const base = w.rng() * Math.PI * 2, real = Math.floor(w.rng() * 4);
      for (let i = 0; i < 4; i++) {
        const x = Math.cos(base + (i * Math.PI) / 2) * Q.p5.ring, y = Math.sin(base + (i * Math.PI) / 2) * Q.p5.ring;
        if (i === real) { b.x = x; b.y = y; b.charge = undefined; }
        else w.adds.push({ id: w.nextId++, x, y, r: b.r, hp: 1, speed: 0, dmg: 0, decoy: true, until: w.t + Q.p5.life });
      }
      return Q.p5.busy;
    }
    case 6:
      w.fogUntil = w.t + Q.p6.time;
      return Q.p6.busy;
    case 7:
      for (let i = 0; i < Q.p7.count; i++) {
        const a = w.rng() * Math.PI * 2;
        const c = { x: b.x + Math.cos(a) * Q.p7.spread, y: b.y + Math.sin(a) * Q.p7.spread };
        clampToArena(c, Q.p7.r);
        addHazard(w, { k: 'circle', ...c, r: Q.p7.r }, { warn: Q.p7.warn, active: Q.p7.time, dmg: Q.p7.dmg, tick: Q.p7.tick }).chase = Q.p7.speed;
      }
      return Q.p7.busy;
    case 8: { // 공략 2 매장 두 번: 숨고, 사람 발밑에서 시작해 쫓아오는 솟음 셋 × 두 묶음(둘째는 빠름, 여섯째만 즉사). 모래 폭풍, 마지막에 그 자리로 나옴
      b.charge = undefined;
      const first = Q.p8.warn + Q.p8.every * (Q.p8.count - 1) + Q.p8.active; // 둘째 묶음 예고가 보이는 때
      for (let i = 0; i < Q.p8.count * 2; i++) {
        const two = i >= Q.p8.count, j = i % Q.p8.count, last = i === Q.p8.count * 2 - 1, p = ps[i % ps.length];
        const h = addHazard(w, { k: 'circle', x: p.x, y: p.y, r: last ? Q.p8.lastR : Q.p8.r },
          two ? { delay: first, warn: Q.p8.second.warn + Q.p8.second.every * j, active: Q.p8.active, dmg: last ? HIT.lethal : Q.p8.dmg, fx: 'rise' }
            : { warn: Q.p8.warn + Q.p8.every * j, active: Q.p8.active, dmg: Q.p8.dmg, fx: 'rise' });
        h.stalk = { v: two ? Q.p8.second.stalk : Q.p8.stalk, until: h.warnUntil - (last ? Q.p8.lastLock : Q.p8.lock) };
        if (last) { h.carry = b.id; b.hiddenUntil = h.warnUntil; w.fogUntil = h.activeUntil; }
      }
      return Q.p8.busy;
    }
    case 9: { // 공략 1 모래 나선: 숨고, 투기장 전체가 가운데로 끌림, 바깥 고리부터 기둥이 터짐(틈 하나가 고리마다 돎), 끝에 가운데로 솟음
      const P = Q.p9, a0 = w.rng() * Math.PI * 2;
      b.charge = undefined;
      let at = 0;
      P.rings.forEach((R, k) => {
        const n = Math.ceil((2 * Math.PI * R) / (2 * P.pillarR)), gap = a0 + P.turn * k, warn = k ? P.every : P.first;
        for (let j = 0; j < n; j++) {
          const a = gap + ((j + 0.5 + P.gapN / 2) / n) * Math.PI * 2; // 틈(gapN 칸)이 gap 각도 가운데
          if (j >= n - P.gapN) continue;
          addHazard(w, { k: 'circle', x: Math.cos(a) * R, y: Math.sin(a) * R, r: P.pillarR }, { delay: at, warn, active: P.active, dmg: P.dmg, fx: 'pillar' });
        }
        at += warn;
      });
      const core = addHazard(w, { k: 'circle', x: 0, y: 0, r: P.core }, { delay: at, warn: P.every, active: P.active, dmg: P.dmg, fx: 'rise' });
      core.carry = b.id; b.hiddenUntil = core.warnUntil;
      addHazard(w, { k: 'circle', x: 0, y: 0, r: ARENA_R }, { warn: 0.3, active: core.activeUntil - w.t, dmg: 0 }).pull = P.pull;
      return P.busy;
    }
  }
  throw new Error(`모래 여왕 패턴 ${n} 없음`);
}
