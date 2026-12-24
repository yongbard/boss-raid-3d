import { expect, test } from 'vitest';
import { addHazard, createWorld, step } from './world';
import { applyDmg, applyPeer, applySnap, hostSnap, peerState, smoothRemotes, type Dmg, type HostSnap, type PeerState } from './sync';
import { DEFAULT_SPEC } from '../data/player';
import { HIT } from '../data/hit';
import { BOSSES } from './bosses';
import type { Boss, World } from './types';

const DT = 1 / 60;
const idle = () => {};
const dummy = (hp = 1000) => (w: World): Boss[] => [{ id: w.nextId++, x: 0, y: -200, r: 70, hp, maxHp: hp, nextPatternAt: Infinity, lastPattern: 0 }];
const wire = <T>(x: T): T => JSON.parse(JSON.stringify(x)); // 실제로는 JSON 으로 오간다

/** 방장 World(버섯왕, 나 + 인형 1)를 보스 장판이나 탄이 생길 때까지 */
function hostWithSpawns(): World {
  const w = createWorld(7, 2, BOSSES.mushroom.create);
  w.players[1].remote = { x: w.players[1].x, y: w.players[1].y };
  for (let i = 0; i < 60 * 20 && !(w.hazards.length + w.bullets.length); i++)
    step(w, DT, [{ id: 0, mx: 0, my: 0 }], BOSSES.mushroom.think);
  return w;
}

function follower(): World {
  const w = createWorld(1, 2, BOSSES.mushroom.create);
  w.follower = true;
  w.players[0].remote = { x: w.players[0].x, y: w.players[0].y }; // 0 = 방장, 1 = 나
  return w;
}

test('snap 왕복: 보스 장판·탄·보스가 같고, 두 번째 snap 은 새것만(빈 배열)', () => {
  const h = hostWithSpawns(), f = follower(), sent = new WeakSet<object>();
  expect(h.hazards.length + h.bullets.length).toBeGreaterThan(0);
  applySnap(f, wire(hostSnap(h, sent)));
  expect(f.hazards.length).toBe(h.hazards.filter(z => !z.byPlayer).length);
  expect(f.bullets.length).toBe(h.bullets.length);
  expect(f.bosses.map(b => [b.id, b.hp, b.x, b.y])).toEqual(h.bosses.map(b => [b.id, b.hp, b.x, b.y]));
  expect(f.hazards.every(z => z.hit instanceof Set && z.lastTick instanceof Map)).toBe(true);
  const again = hostSnap(h, sent);
  expect([again.hazards, again.bullets]).toEqual([[], []]);
});

test('follower 의 내 사람은 받은 탄에 맞고, 같은 자리의 인형은 안 맞는다', () => {
  const f = follower(), [host, me] = f.players;
  host.x = me.x; host.y = me.y;
  const s: HostSnap = { t: f.t, fogUntil: 0, bosses: f.bosses, adds: [], hazards: [], bullets: [{ x: me.x, y: me.y, vx: 0, vy: 0, r: 10, dmg: 40, until: 99 }] };
  applySnap(f, wire(s));
  const ev = step(f, DT, [{ id: 1, mx: 0, my: 0 }], idle);
  expect(ev.filter(e => e.type === 'hit').map(e => e.type === 'hit' && e.playerId)).toEqual([1]);
});

test('방장은 받은 피해를 보스에서 빼고 기절, 방장 아니면 그대로, 없는 id 는 무시', () => {
  const w = createWorld(1, 2, dummy()), b = w.bosses[0];
  const st: PeerState = { x: 0, y: 0, hp: 100, maxHp: 100, alive: true, shots: [], zones: [], dmg: [{ type: 'dmg', target: b.id, dmg: 30, stun: 1 }, { type: 'dmg', target: 999, dmg: 5 }] };
  applyPeer(w, 1, wire(st), false);
  expect(b.hp).toBe(1000);
  applyPeer(w, 1, wire(st), true);
  expect(b.hp).toBe(970);
  expect(b.stunUntil).toBe(w.t + 1);
});

test('감옥 풀림이 방장에게: follower 의 정화 → dmg 사건 → 방장 World 에서 감옥이 없어짐', () => {
  const h = createWorld(1, 2, dummy()), f = createWorld(1, 2, dummy(), { items: [[], [{ id: 'cleanse', n: 1 }]] });
  f.follower = true;
  const me = f.players[1];
  for (const w of [h, f]) w.adds.push({ id: 50, x: me.x, y: me.y, r: 40, hp: 1e9, speed: 0, dmg: 0, trap: 1, until: 4 });
  const dmg = step(f, DT, [{ id: 1, mx: 0, my: 0, item: 0 }], idle).filter(e => e.type === 'dmg');
  applyDmg(h, wire(dmg));
  step(h, DT, [], idle);
  expect(h.adds.length).toBe(0);
});

test('다른 사람 탄·장판은 ghost 로 받고 보스를 안 깎는다. 같은 sent 로 다시 보내면 빈 배열', () => {
  const a = createWorld(1, 2, dummy()), b = createWorld(1, 2, dummy()), sent = new WeakSet<object>();
  const boss = b.bosses[0];
  a.shots.push({ x: boss.x, y: boss.y, vx: 0, vy: 0, dmg: 50, until: 99 });
  addHazard(a, { k: 'circle', x: boss.x, y: boss.y, r: 50 }, { warn: 0, active: 1, dmg: 25, byPlayer: true, fx: 'blast' });
  const st = peerState(a, 0, sent, []);
  expect([st.shots.length, st.zones.length]).toEqual([1, 1]);
  applyPeer(b, 0, wire(st), true);
  expect(b.shots[0].ghost).toBe(true);
  expect(b.hazards[0].ghost).toBe(true);
  expect(b.hazards[0].fx).toBe('blast'); // 연출 이름도 그대로 (다른 사람 화면에서도 같은 연출)
  step(b, 0.5, [], idle);
  expect(boss.hp).toBe(1000);
  const again = peerState(a, 0, sent, []);
  expect([again.shots, again.zones]).toEqual([[], []]);
});

test('인형은 목표 쪽으로 부드럽게, 멀면 바로', () => {
  const w = createWorld(1, 2, dummy()), p = w.players[1];
  p.x = 0; p.y = 0; p.remote = { x: 100, y: 0 };
  smoothRemotes(w, DT);
  expect(p.x).toBeGreaterThan(0);
  expect(p.x).toBeLessThan(100);
  p.remote = { x: 500, y: 0 };
  smoothRemotes(w, DT);
  expect(p.x).toBe(500);
});

test('applyPeer 는 인형의 목표·체력·살아 있음을 바꾼다', () => {
  const w = createWorld(1, 2, dummy()), p = w.players[1];
  applyPeer(w, 1, { x: 30, y: 40, hp: 12, maxHp: 99, alive: false, shots: [], zones: [], dmg: [] }, true);
  expect([p.remote, p.hp, p.maxHp, p.alive]).toEqual([{ x: 30, y: 40 }, 12, 99, false]);
});

test('시계: 조금 차이는 그대로, 많이 차이 나면 방장 시각으로', () => {
  const f = follower(), s = (t: number): HostSnap => ({ t, fogUntil: 0, bosses: f.bosses, adds: [], hazards: [], bullets: [] });
  f.t = 10; applySnap(f, s(10.1));
  expect(f.t).toBe(10);
  applySnap(f, s(11));
  expect(f.t).toBe(11);
});

test('손님의 심판의 일격: 장판은 방장에게 ghost 로, 피해·기절은 dmg 사건으로 방장 보스에', () => {
  const g = createWorld(1, 2, dummy(), { specs: [DEFAULT_SPEC, { ...DEFAULT_SPEC, r: { kind: 'leap', dmg: 300, cd: 45, mana: 0, range: 450, r: 180, stun: 1.5, speed: 1200 } }] });
  g.follower = true;
  const h = createWorld(1, 2, dummy(100000)), b = h.bosses[0], me = g.players[1];
  me.x = g.bosses[0].x; me.y = g.bosses[0].y + 300;
  const sent = new WeakSet<object>(), zones: unknown[] = [], dmg: Dmg[] = [];
  for (let i = 0; i < 24; i++) { // 실제처럼 4조각(15Hz)마다 보냄: 0.1초 장판도 한 번은 실림
    const ev = step(g, DT, [{ id: 1, mx: 0, my: 0, ...(i === 0 ? { cast: 'r' as const, aim: { x: 0, y: -250 } } : {}) }], idle);
    dmg.push(...ev.filter((e): e is Dmg => e.type === 'dmg'));
    if (i % 4 === 3) zones.push(...peerState(g, 1, sent, []).zones);
  }
  expect(zones.some(z => (z as { stun?: number }).stun === 1.5)).toBe(true);
  const st = peerState(g, 1, sent, dmg);
  applyPeer(h, 1, wire(st), true);
  expect(b.hp).toBe(99700); // 보스 체력이 크면 그로기(게이지)가 기절을 덮지 않음
  expect(b.stunUntil).toBeCloseTo(h.t + 1.5);
});

test('즉사 장판은 방장 → 손님 통신을 거쳐도 즉사', () => {
  const f = follower(), me = f.players[1];
  const s: HostSnap = { t: f.t, fogUntil: 0, bosses: f.bosses, adds: [], bullets: [],
    hazards: [{ id: 77, shape: { k: 'circle', x: me.x, y: me.y, r: 50 }, warnFrom: 0, warnUntil: 0, activeUntil: 1, dmg: HIT.lethal }] };
  applySnap(f, wire(s));
  step(f, DT, [{ id: 1, mx: 0, my: 0 }], idle);
  expect(me.alive).toBe(false);
});

test('보스 장판의 fx·stalk·carry·warnFrom 과 탄의 fx 가 손님에게 간다', () => {
  const h = createWorld(7, 2, BOSSES.queen.create), f = follower();
  const z = addHazard(h, { k: 'circle', x: 0, y: 0, r: 90 }, { warn: 1, active: 0.3, dmg: HIT.half, fx: 'rise' });
  z.stalk = { v: 400, until: h.t + 0.4 }; z.carry = h.bosses[0].id;
  h.bullets.push({ x: 0, y: 0, vx: 1, vy: 0, r: 45, dmg: HIT.lethal, until: 9, fx: 'water' });
  applySnap(f, wire(hostSnap(h, new WeakSet())));
  const g = f.hazards[f.hazards.length - 1];
  expect([g.fx, g.stalk, g.carry, g.warnFrom]).toEqual(['rise', z.stalk, z.carry, z.warnFrom]);
  expect(f.bullets[f.bullets.length - 1].fx).toBe('water');
});
