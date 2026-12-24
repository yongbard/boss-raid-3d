// 보스 공통: 패턴 고르기·쉬는 시간, 안전 원 고르기
import type { Boss, World } from './types';
import { ARENA_R } from '../data/arena';
import { GROGGY } from '../data/groggy';
import { COUNTER } from '../data/counter';
import { hidden } from './aim';

const pick = <T>(w: World, xs: T[]): T => xs[Math.floor(w.rng() * xs.length)];
const alive = (w: World) => w.players.filter(p => p.alive);

export interface ThinkOpts { phase2: number; phase3: number; solo: number[]; cd: Record<number, number>; mech: [number, number]; counter: number[] } // mech = [공략 1(2구간 진입), 공략 2(3구간 진입)], counter = 카운터 준비를 하는 패턴

/** 쉴 차례가 끝났으면 available 중 쿨이 끝난 것 하나를 골라 run 하고(다 쿨이면 가장 먼저 끝나는 것), busy × 예고 배율 + gap 뒤에 다음 패턴.
 *  2구간에 처음 들어가면 공략 1, 3구간에 처음 들어가면 공략 2 를 먼저 (한 번에 둘 다 넘으면 1 다음 2), 공략은 runMech. mods.overlap 구간부터는 solo 가 아닌 패턴 하나를 같이 쓴다
 *  (solo = 보스 자리를 바꾸거나 안전 원이 겹치거나 못 피하게 묶는 것). 보스가 둘(분열)이면 겹치지 않음.
 *  카운터 패턴(o.counter)은 바로 쓰지 않고 준비·틈(b.counter) 뒤에 쓴다 (겹침 없음). 어느 보스든 공략 중이거나 그로기면 바로 */
export function thinkWith(w: World, b: Boss, available: (w: World, b: Boss) => number[],
  run: (w: World, b: Boss, n: number) => number, gap: number, o: ThinkOpts): void {
  if (w.t < b.nextPatternAt || alive(w).length === 0) return;
  const avail = available(w, b), ratio = b.hp / b.maxHp;
  const ready = (b.readyAt ??= {}), at = (n: number) => ready[n] ?? 0;
  const free = (xs: number[]) => xs.filter(n => w.t >= at(n));
  const use = (n: number) => { ready[n] = w.t + (o.cd[n] ?? 0); w.pendingEvents.push({ type: 'pattern', bossId: b.id, pattern: n }); return o.mech.includes(n) ? runMech(w, b, n, run) : run(w, b, n); };
  if (b.counter) { // 틈이 지났는데 카운터 못 함: 미뤄 둔 패턴
    const c = b.counter.n;
    b.counter = undefined;
    b.nextPatternAt = w.t + use(c) * w.mods.warn + gap;
    return;
  }
  const [m1, m2] = o.mech;
  let n: number;
  if (ratio <= o.phase2 && !b.mech1Done && avail.includes(m1)) { n = m1; b.mech1Done = true; }
  else if (ratio <= o.phase3 && !b.finaleDone && avail.includes(m2)) { n = m2; b.finaleDone = true; }
  else n = free(avail).length ? pick(w, free(avail)) : avail.reduce((m, x) => (at(x) < at(m) ? x : m));
  b.lastPattern = n;
  if (o.counter.includes(n) && !groggy(w, b) && !w.bosses.some(x => x.mech)) {
    const from = w.t + COUNTER.prep, until = from + (w.mods.warn > 1 ? COUNTER.easyWindow : COUNTER.window);
    b.counter = { n, from, until };
    b.nextPatternAt = until + (w.players.some(p => p.remote) ? COUNTER.guest : 0); // 같이 하기: 손님 피해가 늦게 오는 만큼
    return;
  }
  let busy = use(n);
  const from = w.mods.overlap === 2 ? o.phase2 : o.phase3;
  const rest = free(avail).filter(m => m !== n && !o.solo.includes(m));
  if (w.mods.overlap && w.bosses.length === 1 && ratio <= from && !o.solo.includes(n) && rest.length)
    busy = Math.max(busy, use(pick(w, rest)));
  b.nextPatternAt = w.t + busy * w.mods.warn + gap; // easy 는 예고가 길어서 쉬는 시간도 같이 늘림
}

export interface LineOpts { count: number; spacing: number; r: number; speed: number; gapCount: number; gaps: number; lead: number; dmg: number; fx?: 'water' }

/** 투기장 한쪽 밖에서 반대쪽으로 지나가는 탄 한 줄 (풍뎅이 떼, 해일). gaps 개의 틈이 각각 연속 gapCount 칸.
 *  틈 가운데는 투기장 가운데에서 ARENA_R - 100 안, 틈끼리는 한 칸 이상 떨어짐.
 *  lead × 예고 배율 초만큼 밖에서 시작해 다가오는 게 보이게 한다(가장자리에 선 사람이 바로 맞지 않게) */
export function bulletLine(w: World, angle: number, from: number, o: LineOpts) {
  const dx = Math.cos(angle), dy = Math.sin(angle), n = o.count, mid = (n - 1) / 2;
  const start = ARENA_R + o.speed * o.lead * w.mods.warn;
  const ok = Array.from({ length: n - o.gapCount + 1 }, (_, g) => g).filter(g => Math.abs((g + (o.gapCount - 1) / 2 - mid) * o.spacing) <= ARENA_R - 100);
  const gaps: number[] = [];
  while (gaps.length < o.gaps) {
    const g = ok[Math.floor(w.rng() * ok.length)];
    if (gaps.every(x => Math.abs(g - x) > o.gapCount)) gaps.push(g);
  }
  for (let i = 0; i < n; i++) {
    if (gaps.some(g => i >= g && i < g + o.gapCount)) continue;
    const off = (i - mid) * o.spacing;
    w.bullets.push({ x: -dx * start - dy * off, y: -dy * start + dx * off, vx: dx * o.speed, vy: dy * o.speed,
      r: o.r, dmg: o.dmg, from, until: from + (start + ARENA_R) / o.speed, ...(o.fx ? { fx: o.fx } : {}) });
  }
}

/** 체력 구간별로 쓸 수 있는 패턴 수: 1구간 4, 2구간 6, 3구간 8 */
export const phaseMax = (b: Boss, phase2: number, phase3: number) => {
  const ratio = b.hp / b.maxHp;
  return ratio > phase2 ? 4 : ratio > phase3 ? 6 : 8;
};

export interface SafeOpts { count: number; r: number; within: number; apart: number; reach: number; anchorJitter: number }

/** 숲의 분노 안전 원: 반지름 within 안, 서로 apart 이상, 살아 있는 사람마다 reach 안에 하나.
 *  아직 닿는 원이 없는 사람 쪽에 먼저 놓는다. 100번 안에 apart 를 못 맞추면 닿는 것만 지킨 마지막 후보 */
export function safeSpots(w: World, o: SafeOpts): { x: number; y: number; r: number }[] {
  const { count, r, within, apart, anchorJitter } = o;
  const reach = (o.reach - r) * Math.min(1, w.mods.warn) + r; // 예고가 짧으면(expert) 갈 수 있는 거리도 짧다
  const ps = alive(w);
  const inside = (x: number, y: number) => { const d = Math.hypot(x, y), k = d > within ? within / d : 1; return { x: x * k, y: y * k, r }; };
  let last: { x: number; y: number; r: number }[] = [];
  for (let tries = 0; tries < 100; tries++) {
    const cs: { x: number; y: number; r: number }[] = [];
    for (let i = 0; i < count; i++) {
      const open = ps.find(p => cs.every(c => Math.hypot(c.x - p.x, c.y - p.y) > reach));
      const a = w.rng() * Math.PI * 2, d = Math.sqrt(w.rng());
      cs.push(open
        ? inside(inside(open.x, open.y).x + Math.cos(a) * d * anchorJitter, inside(open.x, open.y).y + Math.sin(a) * d * anchorJitter)
        : inside(Math.cos(a) * d * within, Math.sin(a) * d * within));
    }
    const covered = ps.every(p => cs.some(c => Math.hypot(c.x - p.x, c.y - p.y) <= reach));
    if (covered) last = cs;
    if (covered && cs.every((c, i) => cs.every((o, j) => j <= i || Math.hypot(c.x - o.x, c.y - o.y) >= apart))) return cs;
  }
  return last;
}

export const groggy = (w: World, b: Boss) => b.groggyUntil !== undefined && w.t < b.groggyUntil;

function startGroggy(w: World, b: Boss) {
  b.groggyUntil = w.t + GROGGY.time;
  b.stunUntil = Math.max(b.stunUntil ?? 0, b.groggyUntil);
  b.charge = undefined;
  b.counter = undefined; // 준비하던 카운터 패턴은 버림
  b.gauge = 0;
  b.groggyWait = false;
}

/** 게이지 n 을 채우고, 가득 차면 그로기 (공략 중·땅속이면 기다림). 그로기 중에는 안 참 */
function fill(w: World, b: Boss, n: number) {
  if (groggy(w, b) || b.groggyWait) return;
  b.gauge = (b.gauge ?? 0) + n;
  if (b.gauge < GROGGY.full) return;
  if (b.mech || hidden(w, b)) b.groggyWait = true;
  else startGroggy(w, b);
}

/** 준 피해로 게이지를 채움 (기절 스킬은 stunMul 배) */
export const addGauge = (w: World, b: Boss, dmg: number, stun?: number) =>
  fill(w, b, (dmg / b.maxHp) * GROGGY.perHp * (stun ? GROGGY.stunMul : 1));

/** 방장 폰만: W·E 가 틈(손님 피해는 + guest 초) 안에 맞으면 카운터 — 패턴 취소, 기절, 게이지 +gauge */
/** 지금이 b 의 파란 틈인지 (손님이면 여유까지) */
export const counterOpen = (w: World, b: Boss, guest: boolean) => !!b.counter && w.t >= b.counter.from && w.t <= b.counter.until + (guest ? COUNTER.guest : 0);

export function tryCounter(w: World, b: Boss, guest: boolean): boolean {
  if (w.follower || !counterOpen(w, b, guest)) return false;
  b.counter = undefined;
  b.charge = undefined;
  b.stunUntil = Math.max(b.stunUntil ?? 0, w.t + COUNTER.stun);
  b.counterAt = w.t;
  b.nextPatternAt = w.t + COUNTER.stun + COUNTER.rest;
  fill(w, b, COUNTER.gauge);
  return true;
}

/** 방장 폰만, 매 step: 공략이 끝났으면 성공 판정(+mechBonus), 기다리던 그로기 시작 */
export function bossTick(w: World, b: Boss) {
  const m = b.mech;
  if (m && w.t >= m.until) {
    b.mech = undefined;
    if (m.alive.every(id => w.players[id]?.alive) && !groggy(w, b) && !b.groggyWait) {
      b.gauge = (b.gauge ?? 0) + GROGGY.mechBonus;
      if (b.gauge >= GROGGY.full) b.groggyWait = true;
    }
  }
  if (b.groggyWait && !b.mech && !hidden(w, b)) startGroggy(w, b);
}

/** 공략 패턴 n 을 돌리고, 새로 생긴 장판·탄에 mech 표시, 끝나는 시각·산 사람을 기록. 묶이는 시간(초)을 돌려준다 */
export function runMech(w: World, b: Boss, n: number, run: (w: World, b: Boss, n: number) => number): number {
  const h0 = w.hazards.length, b0 = w.bullets.length;
  const busy = run(w, b, n);
  for (const h of w.hazards.slice(h0)) h.mech = true;
  for (const x of w.bullets.slice(b0)) x.mech = true;
  b.mech = { n, t0: w.t, until: w.t + busy * w.mods.warn, alive: alive(w).map(p => p.id) };
  return busy;
}
