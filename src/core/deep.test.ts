import { expect, test } from 'vitest';
import { createWorld, spinAngle, step } from './world';
import { contains } from './geom';
import { availableDeep, createDeep, runDeep, thinkDeep } from './deep';
import type { Bullet, Mods, PlayerInput, Shape, World } from './types';
import { HIT } from '../data/hit';
import { DEEP as D } from '../data/deep';
import { ARENA_R } from '../data/arena';
import { DIFFICULTY } from '../data/difficulty';
import { STAGES } from '../data/stages';

const DT = 1 / 60;
const noThink = () => {};
function run(w: World, seconds: number, think: typeof thinkDeep | typeof noThink = noThink, input: Partial<PlayerInput> = {}) {
  for (let i = 0; i < Math.round(seconds * 60); i++)
    step(w, DT, w.players.map(p => ({ id: p.id, mx: 0, my: 0, ...input })), think);
}
const world = (players = 1, mods: Mods = DIFFICULTY.hard, seed = 3) => createWorld(seed, players, createDeep, { mods });
type Rect = Extract<Shape, { k: 'rect' }>;
type Safe = Extract<Shape, { k: 'safe' }>;

test('3스테이지는 심해 군주', () => {
  expect(STAGES.map(s => s.boss)).toEqual(['mushroom', 'queen', 'deep']);
});

test('구간별 패턴, 바로 전·물방울 남음·안전 원 남음·easy 8 제외', () => {
  const w = world(), b = w.bosses[0];
  b.lastPattern = 2;
  expect(availableDeep(w, b)).toEqual([1, 3, 4]);
  b.lastPattern = 0; b.hp = b.maxHp * 0.2;
  expect(availableDeep(w, b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  runDeep(w, b, 4);
  runDeep(w, b, 7);
  expect(availableDeep(w, b)).toEqual([1, 2, 3, 5]);
  const e = world(1, DIFFICULTY.easy), eb = e.bosses[0];
  eb.hp = eb.maxHp * 0.2;
  expect(availableDeep(e, eb)).not.toContain(8);
  expect(availableDeep(e, eb)).not.toContain(10);
  expect(availableDeep(e, eb)).toContain(9);
});

test('1 촉수: 직사각형 3개가 대상 자리를 지나고 하나씩 늦게', () => {
  const w = world(), p = w.players[0];
  runDeep(w, w.bosses[0], 1);
  expect(w.hazards.length).toBe(D.p1.count);
  for (const h of w.hazards) expect(contains(h.shape, p.x, p.y)).toBe(true);
  expect(w.hazards[2].warnUntil - w.hazards[0].warnUntil).toBeCloseTo(D.p1.delay * 2);
});

test('2 먹물: 사람마다 원, 맞으면 먹물', () => {
  const w = world(2);
  runDeep(w, w.bosses[0], 2);
  expect(w.hazards.length).toBe(2);
  run(w, D.p2.warn + 0.1);
  for (const p of w.players) expect(p.inkUntil).toBeGreaterThan(w.t + D.p2.ink - 0.5);
});

test('3 소용돌이: 가운데로 끌리고, 가운데 원은 계속 아픔', () => {
  const w = world(), p = w.players[0];
  runDeep(w, w.bosses[0], 3);
  const d0 = Math.hypot(p.x, p.y);
  run(w, D.p3.warn + 1);
  expect(Math.hypot(p.x, p.y)).toBeCloseTo(d0 - D.p3.pull, -1);
  expect(w.hazards.some(h => h.tick === D.p3.tick && h.shape.k === 'circle' && h.shape.r === D.p3.core)).toBe(true);
});

test('4 물방울 감옥: 대상 자리, 체력 × 보스 체력 배율, 갇힌 동안 아프고 life 뒤 풀림', () => {
  const w = world(1, DIFFICULTY.expert), p = w.players[0];
  runDeep(w, w.bosses[0], 4);
  const a = w.adds[0];
  expect([a.trap, a.x, a.y]).toEqual([p.id, p.x, p.y]);
  expect(a.hp).toBeCloseTo(D.p4.hp * DIFFICULTY.expert.bossHp);
  run(w, 1, noThink, { mx: 1 });
  expect(p.x).toBe(a.x);
  expect(p.hp).toBeLessThan(p.maxHp);
  run(w, D.p4.life);
  expect(w.adds.length).toBe(0);
});

test('5 전기 뱀장어: 선 3개가 투기장을 끝에서 끝까지 가로지르고 하나씩 늦게', () => {
  const w = world();
  runDeep(w, w.bosses[0], 5);
  expect(w.hazards.length).toBe(D.p5.count * 2);
  const two = w.hazards.slice(D.p5.count);
  expect(two.every(h => (h.shape as Rect).angle === (w.hazards[0].shape as Rect).angle)).toBe(true); // 두 번째 묶음은 같은 방향, 엇갈린 줄
  expect(two[0].warnUntil - w.hazards[0].warnUntil).toBeCloseTo(D.p5.again);
  w.hazards = w.hazards.slice(0, D.p5.count);
  for (const h of w.hazards) {
    const s = h.shape as Rect;
    expect(s.len).toBe(2 * ARENA_R);
    expect(Math.hypot(s.x, s.y)).toBeGreaterThanOrEqual(ARENA_R - 1e-6);
    expect(Math.hypot(s.x + Math.cos(s.angle) * s.len, s.y + Math.sin(s.angle) * s.len)).toBeGreaterThanOrEqual(ARENA_R - 1e-6);
  }
  expect(w.hazards[2].warnUntil - w.hazards[0].warnUntil).toBeCloseTo(D.p5.delay * 2);
});

/** 한 줄 탄의 옆 방향 자리(가운데 0) — 줄이 날아가는 쪽에 직각 */
const lateral = (b: Bullet) => { const v = Math.hypot(b.vx, b.vy); return (-b.x * b.vy + b.y * b.vx) / v; };
/** 줄의 빈 칸 가운데들 */
function gapCenters(line: Bullet[]) {
  const n = D.p6.count, has = new Set(line.map(b => Math.round(lateral(b) / D.p6.spacing + (n - 1) / 2)));
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (!has.has(i) && has.has(i - 1)) out.push((i + (D.p6.gapCount - 1) / 2 - (n - 1) / 2) * D.p6.spacing);
  return out;
}

test('6 해일: 벽 두 줄(직각), 줄마다 틈 2개, 탄 하나가 즉사, fx water', () => {
  const w = world(), t0 = w.t;
  runDeep(w, w.bosses[0], 6);
  const first = w.bullets.filter(b => b.from === t0), second = w.bullets.filter(b => b.from !== t0);
  for (const line of [first, second]) {
    expect(line).toHaveLength(D.p6.count - D.p6.gaps * D.p6.gapCount);
    expect(gapCenters(line)).toHaveLength(D.p6.gaps);
    for (const b of line) expect([b.dmg, b.fx, b.r]).toEqual([HIT.lethal, 'water', D.p6.r]);
  }
  expect(second[0].from! - t0).toBeCloseTo(D.p6.second);
  const dot = first[0].vx * second[0].vx + first[0].vy * second[0].vy;
  expect(Math.abs(dot)).toBeLessThan(1e-6);
});

test('6 해일: 틈 가운데는 투기장 안(ARENA_R - 100)', () => {
  for (let seed = 0; seed < 20; seed++) {
    const w = world(1, DIFFICULTY.hard, seed), t0 = w.t;
    runDeep(w, w.bosses[0], 6);
    for (const line of [w.bullets.filter(b => b.from === t0), w.bullets.filter(b => b.from !== t0)])
      for (const c of gapCenters(line)) expect(Math.abs(c)).toBeLessThanOrEqual(ARENA_R - 100);
  }
});

test('6 해일: 첫 벽의 틈에 서 있으면 첫 벽에 안 맞고, 벽 위면 즉사', () => {
  for (const inGap of [true, false]) {
    const w = world(), p = w.players[0], t0 = w.t;
    runDeep(w, w.bosses[0], 6);
    w.bullets = w.bullets.filter(b => b.from === t0);
    const b0 = w.bullets[0], v = Math.hypot(b0.vx, b0.vy), o = inGap ? gapCenters(w.bullets)[0] : lateral(b0);
    p.x = -b0.vy / v * o; p.y = b0.vx / v * o;
    w.bosses[0].x = 0; w.bosses[0].y = -ARENA_R + 90; // 보스 몸에 닿지 않게
    if (Math.hypot(p.x - w.bosses[0].x, p.y - w.bosses[0].y) < 200) w.bosses[0].y = ARENA_R - 90;
    run(w, 2 * ARENA_R / D.p6.speed + D.p6.lead + 0.2);
    expect(p.alive).toBe(inGap);
  }
});

test('7 밀물: 가운데 안전 원이 450 → 320 → 200, 앞 것이 끝나면 바로 다음 (expert 도)', () => {
  const w = world(1, DIFFICULTY.expert);
  runDeep(w, w.bosses[0], 7);
  const hs = w.hazards;
  expect(hs.map(h => (h.shape as Safe).circles[0].r)).toEqual(D.p7.rs);
  for (let k = 1; k < hs.length; k++) expect(hs[k].warnUntil).toBeCloseTo(hs[k - 1].activeUntil);
});

test('8 대소용돌이: 소용돌이 + 뱀장어 + 해일 벽', () => {
  const w = world();
  const busy = runDeep(w, w.bosses[0], 8);
  expect(w.hazards.filter(h => h.pull).length).toBe(1);
  expect(w.hazards.filter(h => h.shape.k === 'rect').length).toBe(D.p5.count * 2);
  expect(w.bullets.filter(b => b.fx === 'water').length).toBe(2 * (D.p6.count - D.p6.gaps * D.p6.gapCount));
  expect(busy).toBe(Math.max(D.p3.busy, D.p5.busy, D.p6.busy));
});

test('해일 벽이 남아 있으면 6·8·10 을 고르지 않는다', () => {
  const w = world(), b = w.bosses[0];
  b.hp = b.maxHp * 0.2;
  runDeep(w, b, 6);
  expect(availableDeep(w, b)).not.toContain(6);
  expect(availableDeep(w, b)).not.toContain(8);
  expect(availableDeep(w, b)).not.toContain(10);
});

test('expert 3구간 겹치기에 4·6·7·8 은 섞이지 않음', () => {
  let twos = 0;
  for (let seed = 0; seed < 40; seed++) {
    const w = world(1, DIFFICULTY.expert, seed), b = w.bosses[0];
    b.hp = b.maxHp * 0.2; b.nextPatternAt = 0; b.finaleDone = true; b.mech1Done = true; // 3구간 첫 즉사는 따로 시험(boss.test)
    thinkDeep(w, b);
    const ns = w.pendingEvents.map(e => (e as { pattern: number }).pattern);
    if (ns.length === 2) { twos++; expect(ns.some(n => [4, 6, 7, 8, 9, 10].includes(n))).toBe(false); }
  }
  expect(twos).toBeGreaterThan(0);
});

test('같은 시드면 같은 결과', () => {
  const go = () => { const w = world(); run(w, 30, thinkDeep, { cast: 'q' }); return [w.players[0].hp, w.bosses[0]?.hp, w.hazards.length]; };
  expect(go()).toEqual(go());
});

test('9 회전 촉수: 보스에서 마주 본 사각형 둘이 돌고 flip 뒤 반대로, 각도는 시각으로만 (JSON 으로 받은 손님도 같음)', () => {
  const w = world(), b = w.bosses[0];
  runDeep(w, b, 9);
  const beams = w.hazards.filter(h => h.spin);
  expect(beams).toHaveLength(2);
  for (const h of beams) expect(h.shape).toMatchObject({ k: 'rect', x: b.x, y: b.y, len: D.p9.len, w: D.p9.w });
  expect(Math.cos((beams[1].shape as Rect).angle - (beams[0].shape as Rect).angle)).toBeCloseTo(-1);
  const h = beams[0], s = h.spin!, copy = JSON.parse(JSON.stringify(h));
  expect(spinAngle(h, s.t0 + 2) - s.a0).toBeCloseTo(D.p9.v * 2);
  expect(spinAngle(h, s.flip + 1)).toBeCloseTo(spinAngle(h, s.flip - 1)); // 반대로 같은 만큼
  expect(spinAngle(copy, s.t0 + 3.3)).toBe(spinAngle(h, s.t0 + 3.3));
  run(w, 2);
  expect((h.shape as Rect).angle).toBeCloseTo(spinAngle(h, w.t));
});

test('9 회전 촉수: 촉수와 직각 자리를 따라 돌면 안 맞음 (물방울 빼고)', () => {
  const w = world(), b = w.bosses[0], p = w.players[0];
  runDeep(w, b, 9);
  w.hazards = w.hazards.filter(h => h.spin);
  const h = w.hazards[0], end = h.activeUntil;
  while (w.t < end + 0.1) {
    const a = spinAngle(h, w.t + DT) + Math.PI / 2;
    p.x = b.x + Math.cos(a) * 250; p.y = b.y + Math.sin(a) * 250;
    step(w, DT, [{ id: 0, mx: 0, my: 0 }], noThink);
  }
  expect(p.hp).toBe(p.maxHp);
  const v = world(), q = v.players[0];
  runDeep(v, v.bosses[0], 9);
  v.hazards = v.hazards.filter(x => x.spin);
  const hv = v.hazards[0], a = spinAngle(hv, hv.warnUntil + 0.05); // 예고 동안에도 돌므로 터질 때 각도
  q.x = v.bosses[0].x + Math.cos(a) * 250; q.y = v.bosses[0].y + Math.sin(a) * 250;
  run(v, D.p9.warn + 0.1);
  expect(q.hp).toBeLessThan(q.maxHp); // 촉수 위면 맞음
});

test('9 회전 촉수 물방울: 사람을 따라오다 굳음, 절반, 떨어지는 그림', () => {
  const w = world();
  runDeep(w, w.bosses[0], 9);
  const drops = w.hazards.filter(h => !h.spin);
  expect(drops).toHaveLength(D.p9.drops.count);
  for (const h of drops) {
    expect([h.dmg, h.fx]).toEqual([HIT.half, 'drop']);
    expect(h.stalk?.until).toBeCloseTo(h.warnUntil - D.p9.drops.lock);
  }
});

test('10 해일 네 번: 물 벽 네 줄, 방향이 모두 다름, 틈 2·2·2·1, 시작 간격 1.2·1.0·0.9, 모두 즉사', () => {
  const w = world(), t0 = w.t;
  runDeep(w, w.bosses[0], 10);
  const starts = [...new Set(w.bullets.map(b => b.from!))].sort((a, b) => a - b);
  expect(starts.map(s => s - t0)).toEqual(D.p10.starts.map(s => expect.closeTo(s)));
  const lines = starts.map(s => w.bullets.filter(b => b.from === s));
  expect(lines.map(l => gapCenters(l).length)).toEqual(D.p10.gaps);
  const dirs = lines.map(l => Math.atan2(l[0].vy, l[0].vx));
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) expect(Math.cos(dirs[i] - dirs[j])).toBeLessThan(0.99);
  expect(w.bullets.every(b => b.dmg === HIT.lethal && b.fx === 'water')).toBe(true);
});
