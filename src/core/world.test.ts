import { expect, test } from 'vitest';
import { addHazard, createWorld, enrageMul, step } from './world';
import type { Boss, CharId, PlayerInput, PlayerSpec, SkillSpec, World } from './types';
import { ARENA_R } from '../data/arena';
import { DEFAULT_SPEC, PLAYER } from '../data/player';
import { armorFactor, specOf, statsOf } from './stats';
import { CHARS } from '../data/characters';
import { HARD_MODS } from '../data/difficulty';

const DT = 1 / 60;
const idle = () => {};
function dummy(hp = 100): (w: World) => Boss[] {
  return w => [{ id: w.nextId++, x: 0, y: -200, r: 70, hp, maxHp: hp, nextPatternAt: Infinity, lastPattern: 0 }];
}
function run(w: World, seconds: number, input: Partial<PlayerInput> = {}) {
  const events = [];
  for (let i = 0; i < Math.round(seconds * 60); i++)
    events.push(...step(w, DT, [{ id: 0, mx: 0, my: 0, ...input }], idle));
  return events;
}

test('오른쪽 입력 1초면 speed 만큼 간다', () => {
  const w = createWorld(1, 1, dummy());
  const x0 = w.players[0].x;
  run(w, 1, { mx: 1 });
  expect(w.players[0].x - x0).toBeCloseTo(PLAYER.speed, 0);
});

test('투기장 밖으로 못 나간다', () => {
  const w = createWorld(1, 1, dummy());
  run(w, 10, { mx: 1, my: 1 });
  const p = w.players[0];
  expect(Math.hypot(p.x, p.y)).toBeLessThanOrEqual(ARENA_R - PLAYER.r + 1e-6);
});

test('공격하면 탄 피해만큼 보스 체력이 준다', () => {
  const w = createWorld(1, 1, dummy(1000));
  run(w, 2, { cast: 'q' });
  const lost = 1000 - w.bosses[0].hp;
  expect(lost).toBeGreaterThan(0);
  expect(lost % PLAYER.shotDmg).toBe(0);
});

test('보스 무적이면 체력이 그대로', () => {
  const w = createWorld(1, 1, dummy(1000));
  w.bossInvulnerable = true;
  run(w, 2, { cast: 'q' });
  expect(w.bosses[0].hp).toBe(1000);
});

test('한 번 맞는 장판은 한 번만, 예고 중에는 0', () => {
  const w = createWorld(1, 1, dummy());
  const p = w.players[0];
  addHazard(w, { k: 'circle', x: p.x, y: p.y, r: 50 }, { warn: 0.5, active: 2, dmg: 60 });
  run(w, 0.4);
  expect(p.hp).toBe(PLAYER.hp);
  run(w, 2.1);
  expect(p.hp).toBe(PLAYER.hp - 60);
});

test('tick 장판은 tick 마다', () => {
  const w = createWorld(1, 1, dummy());
  const p = w.players[0];
  addHazard(w, { k: 'circle', x: p.x, y: p.y, r: 50 }, { warn: 0, active: 2, dmg: 12, tick: 0.5 });
  run(w, 1.9);
  expect(p.hp).toBe(PLAYER.hp - 48);
});

test('탄에 맞은 뒤 무적 동안은 피해 없음', () => {
  const w = createWorld(1, 1, dummy());
  const p = w.players[0];
  w.bullets.push({ x: p.x, y: p.y, vx: 0, vy: 0, r: 10, dmg: 40, until: 99 });
  run(w, 0.2);
  w.bullets.push({ x: p.x, y: p.y, vx: 0, vy: 0, r: 10, dmg: 40, until: 99 });
  run(w, 0.2);
  expect(p.hp).toBe(PLAYER.hp - 40);
});

test('보스가 모두 죽으면 win, 그 뒤 step 은 멈춤', () => {
  const w = createWorld(1, 1, dummy());
  w.bosses[0].hp = 0;
  const ev = run(w, DT);
  expect(ev.map(e => e.type)).toEqual(['bossDown', 'win']);
  expect(w.result).toBe('win');
  const t = w.t;
  expect(run(w, 1)).toEqual([]);
  expect(w.t).toBe(t);
});

test('사람이 모두 죽으면 lose', () => {
  const w = createWorld(1, 2, dummy());
  w.players.forEach(p => (p.hp = 0));
  expect(run(w, DT).map(e => e.type)).toContain('lose');
  expect(w.result).toBe('lose');
});

test('보스 피해 배율과 방어', () => {
  const w = createWorld(1, 1, dummy(), { specs: [{ ...DEFAULT_SPEC, armor: 10 }], mods: { ...HARD_MODS, bossDmg: 0.6 } });
  const p = w.players[0];
  addHazard(w, { k: 'circle', x: p.x, y: p.y, r: 50 }, { warn: 0, active: 1, dmg: 100 });
  run(w, DT);
  expect(p.hp).toBeCloseTo(500 - 100 * 0.6 * armorFactor(10));
});

test('체력 회복은 최대 체력까지', () => {
  const w = createWorld(1, 1, dummy(), { specs: [{ ...DEFAULT_SPEC, hpRegen: 10 }] });
  w.players[0].hp = 495;
  run(w, 1);
  expect(w.players[0].hp).toBe(500);
});

const withSkill = (k: 'w' | 'e' | 'r', s: SkillSpec): PlayerSpec => ({ ...DEFAULT_SPEC, maxMana: 100, manaRegen: 0, [k]: s });
const dashW = { kind: 'dash', dmg: 94, cd: 1, mana: 0, dist: 220, speed: 900, stun: 0.5 } as const;

test('방패 돌진: 닿으면 한 번 맞히고 기절, 그 자리에서 멈춤', () => {
  const w = createWorld(1, 1, dummy(1000), { specs: [withSkill('w', dashW)] });
  const p = w.players[0], b = w.bosses[0];
  p.x = 0; p.y = b.y + b.r + PLAYER.r + 150;
  run(w, DT, { cast: 'w' }); run(w, 0.4);
  expect(b.hp).toBe(1000 - 94);
  expect(b.stunUntil).toBeGreaterThan(w.t);
  expect(p.y).toBeGreaterThan(b.y + b.r);
});

test('돌진이 닿지 않으면 dist 만큼만 감', () => {
  const w = createWorld(1, 1, dummy(1000), { specs: [withSkill('w', dashW)] });
  const p = w.players[0], y0 = p.y;
  run(w, DT, { cast: 'w' }); run(w, 0.4);
  expect(y0 - p.y).toBeCloseTo(220, 0);
  expect(w.bosses[0].hp).toBe(1000);
});

test('기절한 보스는 생각하지 않음', () => {
  const w = createWorld(1, 1, dummy());
  w.bosses[0].stunUntil = 10;
  let n = 0;
  for (let i = 0; i < 60; i++) step(w, DT, [], () => { n++; });
  expect(n).toBe(0);
  w.bosses[0].stunUntil = 0;
  step(w, DT, [], () => { n++; });
  expect(n).toBe(1);
});

test('관통 화살: 줄 선 졸개 둘 다 한 번씩', () => {
  const pierceQ = { kind: 'shot', dmg: 30, cd: 5, mana: 0, range: 700, speed: 900, pierce: true } as const;
  const w = createWorld(1, 1, dummy(1000), { specs: [{ ...DEFAULT_SPEC, q: pierceQ }] });
  const p = w.players[0];
  for (const dy of [100, 200]) w.adds.push({ id: w.nextId++, x: p.x, y: p.y - dy, r: 22, hp: 100, speed: 0, dmg: 0 });
  run(w, 1, { cast: 'q' });
  expect(w.adds.map(a => a.hp)).toEqual([70, 70]);
});

test('체력 물약 40%, 다 쓰면 칸이 빠짐', () => {
  const w = createWorld(1, 1, dummy(), { items: [[{ id: 'hp', n: 1 }, { id: 'blink', n: 2 }]] });
  const p = w.players[0]; p.hp = 100;
  run(w, DT, { item: 0 });
  expect(p.hp).toBe(300);
  expect(p.items).toEqual([{ id: 'blink', n: 2 }]);
});

test('보호막 중에는 피해 없음', () => {
  const w = createWorld(1, 1, dummy(), { items: [[{ id: 'shield', n: 1 }]] });
  const p = w.players[0];
  run(w, DT, { item: 0 });
  addHazard(w, { k: 'circle', x: p.x, y: p.y, r: 50 }, { warn: 0, active: 1, dmg: 100 });
  run(w, DT);
  expect(p.hp).toBe(500);
});

test('순간이동: 움직인 방향으로 180', () => {
  const w = createWorld(1, 1, dummy(), { items: [[{ id: 'blink', n: 1 }]] });
  const p = w.players[0];
  run(w, DT, { mx: 1 });
  const x0 = p.x;
  run(w, DT, { item: 0 });
  expect(p.x - x0).toBeCloseTo(180);
});

test('분노: Q 피해 1.25배', () => {
  const w = createWorld(1, 1, dummy(1000), { items: [[{ id: 'rage', n: 1 }]] });
  run(w, DT, { item: 0 });
  run(w, 1.0, { cast: 'q' }); // 첫 탄만 닿는 시간
  expect(w.bosses[0].hp).toBe(975);
});

test('죽은 사람·빈 칸은 아무 일 없음', () => {
  const w = createWorld(1, 1, dummy(), { items: [[{ id: 'hp', n: 1 }]] });
  const p = w.players[0]; p.alive = false; p.hp = 0;
  run(w, DT, { item: 0 }); run(w, DT, { item: 3 });
  expect(p.items).toEqual([{ id: 'hp', n: 1 }]);
});

const blinkW = { kind: 'blink', cd: 10, mana: 30, dist: 220, time: 0.5 } as const;

test('W: 마나·대기를 쓰고, 대기 중이거나 마나가 모자라면 아무 일 없음', () => {
  const w = createWorld(1, 1, dummy(), { specs: [withSkill('w', blinkW)] });
  const p = w.players[0], y0 = p.y;
  run(w, DT, { cast: 'w', aim: { x: 0, y: -1 } });
  expect([p.mana, Math.round(y0 - p.y)]).toEqual([70, 220]);
  run(w, DT, { cast: 'w', aim: { x: 0, y: -1 } });
  expect(p.mana).toBe(70);
  p.mana = 10; p.cds.w = 0;
  const y1 = p.y;
  run(w, DT, { cast: 'w', aim: { x: 0, y: -1 } });
  expect([p.mana, p.y]).toEqual([10, y1]);
});

test('배우지 않은 스킬은 아무 일 없음', () => {
  const w = createWorld(1, 1, dummy(), { specs: [{ ...DEFAULT_SPEC, maxMana: 100 }] });
  run(w, DT, { cast: 'e' });
  expect(w.players[0].mana).toBe(100);
});

test('마나 회복은 최대까지', () => {
  const w = createWorld(1, 1, dummy(), { specs: [{ ...DEFAULT_SPEC, maxMana: 100, manaRegen: 10 }] });
  w.players[0].mana = 95;
  run(w, 1);
  expect(w.players[0].mana).toBe(100);
});

test('내 장판은 보스만 때리고 나는 안 맞음, 보스 장판은 보스를 안 때림', () => {
  const w = createWorld(1, 1, dummy(1000)), p = w.players[0], b = w.bosses[0];
  addHazard(w, { k: 'circle', x: b.x, y: b.y, r: 2000 }, { warn: 0, active: 1, dmg: 50, byPlayer: true });
  addHazard(w, { k: 'circle', x: b.x, y: b.y, r: 2000 }, { warn: 0, active: 1, dmg: 70 });
  run(w, 0.1);
  expect(b.hp).toBe(950);
  expect(p.hp).toBe(430);
});

test('easy 여도 내 장판 예고는 그대로', () => {
  const w = createWorld(1, 1, dummy(), { mods: { ...HARD_MODS, warn: 1.5 } });
  const h = addHazard(w, { k: 'circle', x: 0, y: 0, r: 10 }, { warn: 0.5, active: 1, dmg: 1, byPlayer: true });
  expect(h.warnUntil).toBeCloseTo(0.5);
});

test('성좌: 대상 둘레 삼각형, 0.5초마다', () => {
  const zone = { kind: 'zone', dmg: 30, cd: 9, mana: 0, shape: 'tri', size: 130, time: 3, tick: 0.5, range: 2000 } as const;
  const w = createWorld(1, 1, dummy(1000), { specs: [withSkill('w', zone)] });
  run(w, DT, { cast: 'w' });
  expect(w.hazards[0].shape.k).toBe('tri');
  run(w, 1.1);
  expect(w.bosses[0].hp).toBe(1000 - 30 * 3);
});

test('유성우: spread 0 이면 count 개 모두 맞음, 대상이 없어도 보는 쪽에 씀', () => {
  const met = { kind: 'meteors', dmg: 50, cd: 60, mana: 40, count: 4, over: 1, spread: 0, r: 90, range: 2000 } as const;
  const w = createWorld(1, 1, dummy(1000), { specs: [withSkill('r', met)] });
  run(w, DT, { cast: 'r' });
  run(w, 1.5);
  expect(w.bosses[0].hp).toBe(800);
  const w2 = createWorld(1, 2, () => [], { specs: [withSkill('r', met)] });
  w2.result = 'playing';
  step(w2, DT, [{ id: 0, mx: 0, my: 0, cast: 'r' }], idle);
  expect(w2.players[0].mana).toBe(60);
});

test('쌓기: W 두 번 뒤 Q 피해 1.2배, keep 지나면 1배', () => {
  const spec: PlayerSpec = { ...withSkill('w', { kind: 'blink', cd: 0, mana: 0, dist: 0, time: 0 }), passive: { kind: 'stack', per: 0.1, max: 5, keep: 6 } };
  const w = createWorld(1, 1, dummy(1000), { specs: [spec] });
  run(w, DT, { cast: 'w' }); run(w, DT, { cast: 'w' });
  run(w, DT, { cast: 'q' }); run(w, 1.0); // 한 발만 쏘고 닿을 때까지
  expect(w.bosses[0].hp).toBeCloseTo(1000 - 24);
  run(w, 7);
  run(w, DT, { cast: 'q' }); run(w, 1.0);
  expect(w.bosses[0].hp).toBeCloseTo(1000 - 24 - 20);
});

test('뒤로 뛰며 쏘기: 적 반대로 200, 화살 3발', () => {
  const back = { kind: 'backshot', dmg: 30, cd: 7, mana: 0, dist: 200, speed: 1000, arrows: 3, spread: 0.25, range: 2000 } as const;
  const w = createWorld(1, 1, dummy(1000), { specs: [withSkill('e', back)] });
  const p = w.players[0]; p.x = 0; p.y = 100;
  run(w, DT, { cast: 'e' });
  expect(w.shots.length).toBe(3);
  run(w, 0.3);
  expect(p.y).toBeCloseTo(300, 0);
  expect(p.x).toBeCloseTo(0);
});

test('움직이며 쏘면 Q 대기 0.8배, 서서 쏘면 그대로', () => {
  const spec: PlayerSpec = { ...DEFAULT_SPEC, passive: { kind: 'moveCd', mul: 0.8 } };
  const w = createWorld(1, 1, dummy(1000), { specs: [spec] });
  const p = w.players[0]; p.y = 200; // 옆으로 움직여도 사거리 안
  run(w, DT, { cast: 'q', mx: 1 });
  expect(p.nextShotAt - w.t).toBeCloseTo(DEFAULT_SPEC.q.cd * 0.8);
  run(w, 1);
  run(w, DT, { cast: 'q' });
  expect(p.nextShotAt - w.t).toBeCloseTo(DEFAULT_SPEC.q.cd);
});

test('마나 물약: 최대 마나 50%', () => {
  const w = createWorld(1, 1, dummy(), { specs: [{ ...DEFAULT_SPEC, maxMana: 200 }], items: [[{ id: 'mana', n: 1 }]] });
  const p = w.players[0]; p.mana = 10;
  run(w, DT, { item: 0 });
  expect(p.mana).toBe(110);
});

test('내 원 장판은 보스 몸에 닿기만 해도 맞음 (중심이 밖이어도)', () => {
  const w = createWorld(1, 1, dummy(1000)), b = w.bosses[0];
  addHazard(w, { k: 'circle', x: b.x + b.r + 60, y: b.y, r: 90 }, { warn: 0, active: 0.2, dmg: 50, byPlayer: true });
  addHazard(w, { k: 'circle', x: b.x + b.r + 100, y: b.y, r: 90 }, { warn: 0, active: 0.2, dmg: 7, byPlayer: true }); // 몸에서 10 떨어짐
  run(w, 0.1);
  expect(b.hp).toBe(950);
});

test('끌림 장판: 가운데로 끌림, 끌림 면역은 안 끌림', () => {
  for (const immune of [false, true]) {
    const w = createWorld(1, 1, dummy(), { specs: [{ ...DEFAULT_SPEC, pullImmune: immune }] });
    const p = w.players[0];
    addHazard(w, { k: 'circle', x: p.x + 100, y: p.y, r: 200 }, { warn: 0, active: 5, dmg: 0 }).pull = 90;
    const x0 = p.x;
    run(w, 1);
    expect(p.x - x0).toBeCloseTo(immune ? 0 : 90, 0);
  }
});

test('쫓는 장판: 가장 가까운 사람 쪽으로, 투기장 안', () => {
  const w = createWorld(1, 1, dummy());
  const p = w.players[0];
  const h = addHazard(w, { k: 'circle', x: p.x, y: p.y - 300, r: 60 }, { warn: 0, active: 5, dmg: 0 });
  h.chase = 140;
  run(w, 1);
  expect((h.shape as { y: number }).y).toBeCloseTo(p.y - 160, 0);
  p.x = 590; p.y = 0; h.shape = { k: 'circle', x: 500, y: 0, r: 60 };
  run(w, 2);
  expect(Math.hypot((h.shape as { x: number }).x, 0)).toBeLessThanOrEqual(ARENA_R - 60 + 1e-6);
});

test('숨은 보스: Q 표적이 아니고 탄도 지나감, 생각도 안 함', () => {
  const w = createWorld(1, 1, dummy(1000));
  const b = w.bosses[0]; b.hiddenUntil = 5;
  let n = 0;
  for (let i = 0; i < 60; i++) step(w, DT, [{ id: 0, mx: 0, my: 0, cast: 'q' }], () => { n++; });
  expect([b.hp, n]).toEqual([1000, 0]); // 숨은 동안 쏜 탄은 보는 쪽으로 지나감
  w.shots.push({ x: b.x, y: b.y + 5, vx: 0, vy: 0, dmg: 50, until: 10 });
  run(w, DT);
  expect(b.hp).toBe(1000);
});

test('보스 순간 이동: at 시각에 그 자리로, 투기장 안', () => {
  const w = createWorld(1, 1, dummy());
  const b = w.bosses[0]; b.move = { x: 2000, y: 0, at: 0.5 };
  run(w, 0.4);
  expect(b.x).toBe(0);
  run(w, 0.2);
  expect([Math.round(b.x), b.move]).toEqual([ARENA_R - b.r, undefined]);
});

test('가짜 보스(decoy): 한 대에 사라지고 until 지나면 없어짐, 보스만 죽으면 승리', () => {
  const w = createWorld(1, 1, dummy(1000));
  w.adds.push({ id: w.nextId++, x: 300, y: 0, r: 70, hp: 1, speed: 0, dmg: 0, decoy: true, until: 0.5 });
  run(w, 0.6);
  expect(w.adds.length).toBe(0);
  w.adds.push({ id: w.nextId++, x: 300, y: 0, r: 70, hp: 1, speed: 0, dmg: 0, decoy: true, until: 99 });
  w.bosses[0].hp = 0;
  run(w, DT);
  expect(w.result).toBe('win');
});

const bubble = (w: World, hp = 50) => {
  const p = w.players[0];
  w.adds.push({ id: w.nextId++, x: p.x, y: p.y, r: 40, hp, speed: 0, dmg: 0, trap: 0, until: w.t + 4 });
};

test('먹물 장판에 맞으면 inkUntil, 보호막 중이면 안 걸림', () => {
  const w = createWorld(1, 2, dummy()), [a, b] = w.players;
  b.shieldUntil = 10;
  for (const p of [a, b]) addHazard(w, { k: 'circle', x: p.x, y: p.y, r: 30 }, { warn: 0, active: 0.2, dmg: 10 }).ink = 5;
  run(w, 0.1);
  expect(a.inkUntil).toBeGreaterThan(5);
  expect(b.inkUntil).toBe(0);
});

test('물방울에 갇히면 움직이거나 뛰어도 그 자리, 4초 뒤 풀림', () => {
  const w = createWorld(1, 1, dummy()), p = w.players[0], x0 = p.x;
  bubble(w, 1e9);
  run(w, 1, { mx: 1 });
  p.dash = { dx: 1, dy: 0, left: 200, speed: 900, dmg: 0, stun: 0, noHit: true };
  run(w, 0.5);
  expect(p.x).toBe(x0);
  run(w, 2.6, { mx: 1 });
  expect(p.x).toBeGreaterThan(x0);
});

test('물방울은 Q 표적: 때려서 터뜨리면 풀림', () => {
  const w = createWorld(1, 1, dummy()), p = w.players[0], x0 = p.x;
  bubble(w, 30);
  run(w, 1, { cast: 'q' });
  expect(w.adds.length).toBe(0);
  run(w, 0.5, { mx: 1 });
  expect(p.x).toBeGreaterThan(x0);
});

test('정화 물약: 먹물·물방울을 풀고, 잠깐 느림·끌림을 안 받음', () => {
  const w = createWorld(1, 1, dummy(), { items: [[{ id: 'cleanse', n: 1 }]] }), p = w.players[0];
  p.inkUntil = 99;
  bubble(w, 1e9);
  run(w, DT, { item: 0 });
  expect([p.inkUntil, w.adds.length, p.items.length]).toEqual([0, 0, 0]);
  const h = addHazard(w, { k: 'circle', x: p.x + 100, y: p.y, r: 200 }, { warn: 0, active: 5, dmg: 0, slow: 0.5 });
  h.pull = 90;
  const x0 = p.x;
  run(w, 1, { mx: -1 });
  expect(x0 - p.x).toBeCloseTo(PLAYER.speed, 0);
});

test('분노: 정한 시각 뒤부터 받는 피해가 초마다 늘고, 분노 없는 난이도는 1', () => {
  const w = createWorld(1, 1, dummy(), { mods: { ...HARD_MODS, enrage: { at: 240, perSec: 0.01 } } }), p = w.players[0];
  w.t = 200; expect(enrageMul(w)).toBe(1);
  w.t = 250; expect(enrageMul(w)).toBeCloseTo(1.1);
  addHazard(w, { k: 'circle', x: p.x, y: p.y, r: 30 }, { warn: 0, active: 0.2, dmg: 100 });
  run(w, 0.05);
  expect(p.hp).toBeCloseTo(PLAYER.hp - 110, 0);
  const h = createWorld(1, 1, dummy()); h.t = 999;
  expect(enrageMul(h)).toBe(1);
});

test('회피: 무적 검사 뒤에 굴리고 피해도 무적이 걸림, 회피 없으면 난수를 안 씀', () => {
  const w = createWorld(1, 1, dummy(), { specs: [{ ...DEFAULT_SPEC, dodge: 1 }] }), p = w.players[0];
  w.bullets.push({ x: p.x, y: p.y, vx: 0, vy: 0, r: 10, dmg: 50, until: 5 });
  run(w, 0.1);
  expect(p.hp).toBe(PLAYER.hp);
  expect(p.invulnUntil).toBeGreaterThan(0);
  const a = createWorld(1, 1, dummy()), b = createWorld(1, 1, dummy());
  a.bullets.push({ x: a.players[0].x, y: a.players[0].y, vx: 0, vy: 0, r: 10, dmg: 50, until: 5 });
  run(a, 0.1); run(b, 0.1);
  expect(a.rng()).toBe(b.rng());
});

// 멀티 (3a): 준 피해 사건, 인형(remote), 따라 하는 폰(follower), 보이기만 하는 공격(ghost)
test('쏜 탄이 보스 id 로 dmg 사건을 낸다', () => {
  const w = createWorld(1, 1, dummy(1000)), b = w.bosses[0];
  const ev = run(w, 2, { cast: 'q' });
  const d = ev.filter(e => e.type === 'dmg');
  expect(d.length).toBeGreaterThan(0);
  expect(d.every(e => e.type === 'dmg' && e.target === b.id && e.dmg > 0)).toBe(true);
});

test('방패 돌진의 dmg 사건에는 기절 시간', () => {
  const w = createWorld(1, 1, dummy(1000), { specs: [withSkill('w', dashW)] });
  const p = w.players[0], b = w.bosses[0];
  p.x = 0; p.y = b.y + b.r + PLAYER.r + 150;
  const ev = [...run(w, DT, { cast: 'w' }), ...run(w, 0.4)];
  expect(ev).toContainEqual({ type: 'dmg', target: b.id, dmg: 94, stun: 0.5, key: 'w' });
});

test('내 장판(성좌)도 dmg 사건', () => {
  const w = createWorld(1, 1, dummy(1000)), b = w.bosses[0];
  addHazard(w, { k: 'circle', x: b.x, y: b.y, r: 50 }, { warn: 0, active: 0.1, dmg: 25, byPlayer: true });
  expect(run(w, 0.05)).toContainEqual({ type: 'dmg', target: b.id, dmg: 25 });
});

test('remote 인 사람은 이 폰에서 맞지 않고 회복하지 않는다', () => {
  const w = createWorld(1, 2, dummy()), [a, r] = w.players;
  r.x = a.x; r.y = a.y; r.remote = { x: r.x, y: r.y }; r.hp = 50;
  w.bullets.push({ x: a.x, y: a.y, vx: 0, vy: 0, r: 10, dmg: 40, until: 99 });
  const ev = run(w, 0.5);
  expect(r.hp).toBe(50);
  expect(ev.filter(e => e.type === 'hit').map(e => e.type === 'hit' && e.playerId)).toEqual([0]);
});

test('follower 는 보스 체력이 0 아래로 가도 혼자 이기지 않는다', () => {
  const w = createWorld(1, 1, dummy(1)); w.follower = true;
  const ev = run(w, 2, { cast: 'q' });
  expect(w.result).toBe('playing');
  expect(w.bosses.length).toBe(1);
  expect(ev.some(e => e.type === 'bossDown' || e.type === 'win')).toBe(false);
});

test('ghost 탄·장판은 피해를 주지 않는다', () => {
  const w = createWorld(1, 1, dummy(1000)), b = w.bosses[0];
  w.shots.push({ x: b.x, y: b.y, vx: 0, vy: 0, dmg: 50, until: 99, ghost: true });
  addHazard(w, { k: 'circle', x: b.x, y: b.y, r: 50 }, { warn: 0, active: 1, dmg: 25, byPlayer: true }).ghost = true;
  const ev = run(w, 0.5);
  expect(b.hp).toBe(1000);
  expect(ev.some(e => e.type === 'dmg')).toBe(false);
});

test('정화 물약은 감옥을 dmg 사건으로 없애고, 그 조각에 다시 묶지 않는다', () => {
  const w = createWorld(1, 1, dummy(), { items: [[{ id: 'cleanse', n: 1 }]] }), p = w.players[0];
  bubble(w, 1e9);
  const id = w.adds[0].id, x0 = p.x;
  const ev = run(w, DT, { item: 0, mx: 1 });
  expect(w.adds.length).toBe(0);
  expect(ev).toContainEqual({ type: 'dmg', target: id, dmg: 1e9 });
  expect(p.x).toBeGreaterThan(x0);
});

test('정화 물약을 쓴 조각에 풀린 감옥이 닿기 피해를 주지 않는다', () => {
  const w = createWorld(1, 1, dummy(), { items: [[{ id: 'cleanse', n: 1 }]] }), p = w.players[0];
  w.adds.push({ id: w.nextId++, x: p.x, y: p.y, r: 40, hp: 1e9, speed: 0, dmg: 15, trap: 0, until: w.t + 4 });
  p.invulnUntil = 0;
  const ev = run(w, DT, { item: 0 });
  expect(ev.some(e => e.type === 'hit')).toBe(false);
  expect(p.hp).toBe(PLAYER.hp);
});

test('Q 는 한 번 누르면 한 발', () => {
  const w = createWorld(1, 1, dummy(1000));
  run(w, DT, { cast: 'q' });
  expect(w.shots.length).toBe(1);
  run(w, 1);
  expect(w.shots.length).toBe(0);
  expect(w.bosses[0].hp).toBe(1000 - PLAYER.shotDmg);
});

test('Q 는 마나를 쓰고, 모자라면 안 나감', () => {
  const w = createWorld(1, 1, dummy(1000), { specs: [{ ...DEFAULT_SPEC, maxMana: 15, manaRegen: 0, q: { ...DEFAULT_SPEC.q, mana: 10 } }] });
  const p = w.players[0];
  run(w, DT, { cast: 'q' });
  expect([w.shots.length, p.mana]).toEqual([1, 5]);
  run(w, 1);
  run(w, DT, { cast: 'q' });
  expect([w.shots.length, p.mana]).toEqual([0, 5]);
});

test('Q 는 겨눈 쪽으로 (보스가 반대쪽이어도)', () => {
  const w = createWorld(1, 1, dummy(1000));
  run(w, DT, { cast: 'q', aim: { x: 0, y: 300 } });
  expect(w.shots[0].vy).toBeGreaterThan(0);
  expect(w.shots[0].vx).toBeCloseTo(0);
});

test('대상이 없으면 Q 는 보는 쪽으로', () => {
  const w = createWorld(1, 1, () => []);
  w.result = 'playing';
  run(w, DT, { cast: 'q' });
  expect(w.shots[0].vy).toBeLessThan(0);
});

test('성좌는 겨눈 자리에', () => {
  const zone = { kind: 'zone', dmg: 30, cd: 9, mana: 0, shape: 'tri', size: 130, time: 3, tick: 0.5, range: 2000 } as const;
  const w = createWorld(1, 1, dummy(1000), { specs: [withSkill('w', zone)] });
  const p = w.players[0];
  run(w, DT, { cast: 'w', aim: { x: 200, y: -100 } });
  const s = w.hazards[0].shape as { pts: { x: number; y: number }[] };
  expect(s.pts.reduce((a, q) => a + q.x, 0) / 3).toBeCloseTo(p.x + 200);
  expect(s.pts.reduce((a, q) => a + q.y, 0) / 3).toBeCloseTo(p.y - 100);
});

test('방패 강타: 앞 사각형 안 적만 한 번', () => {
  const wave = { kind: 'wave', dmg: 50, cd: 0.7, mana: 0, len: 130, w: 160 } as const;
  const w = createWorld(1, 1, w0 => [
    { id: w0.nextId++, x: 0, y: 300, r: 40, hp: 1000, maxHp: 1000, nextPatternAt: Infinity, lastPattern: 0 },
    { id: w0.nextId++, x: 0, y: 500, r: 40, hp: 1000, maxHp: 1000, nextPatternAt: Infinity, lastPattern: 0 }] , { specs: [{ ...DEFAULT_SPEC, q: wave }] });
  const p = w.players[0]; p.x = 0; p.y = 400;
  run(w, DT, { cast: 'q', aim: { x: 0, y: -1 } }); run(w, 0.3);
  expect(w.bosses.map(b => b.hp)).toEqual([950, 1000]);
});

test('심판의 일격: 겨눈 자리로 뛰어 내려앉으며 원 피해와 기절', () => {
  const leap = { kind: 'leap', dmg: 400, cd: 45, mana: 0, range: 450, r: 180, stun: 1.5, speed: 1200 } as const;
  const w = createWorld(1, 1, dummy(1000), { specs: [withSkill('r', leap)] });
  const p = w.players[0], b = w.bosses[0]; p.x = 0; p.y = 100; // 보스 (0,-200)
  run(w, DT, { cast: 'r', aim: { x: 0, y: -250 } });
  run(w, 0.5);
  expect(p.y).toBeCloseTo(-150, 0);
  expect(b.hp).toBe(600);
  expect(b.stunUntil).toBeGreaterThan(w.t);
});

test('별걸음: 겨눈 쪽 순간이동, 그동안 피해 없음', () => {
  const w = createWorld(1, 1, dummy(), { specs: [withSkill('e', { kind: 'blink', cd: 8, mana: 0, dist: 220, time: 0.5 })] });
  const p = w.players[0], x0 = p.x;
  run(w, DT, { cast: 'e', aim: { x: 1, y: 0 } });
  expect(p.x - x0).toBeCloseTo(220);
  addHazard(w, { k: 'circle', x: p.x, y: p.y, r: 50 }, { warn: 0, active: 0.1, dmg: 100 });
  run(w, 0.2);
  expect(p.hp).toBe(500);
});

test('폭발 화살: tick 없는 장판은 한 번만', () => {
  const bomb = { kind: 'zone', dmg: 120, cd: 7, mana: 0, shape: 'circle', size: 110, time: 0.15, range: 650 } as const;
  const w = createWorld(1, 1, dummy(1000), { specs: [withSkill('w', bomb)] });
  run(w, DT, { cast: 'w' }); run(w, 0.5);
  expect(w.bosses[0].hp).toBe(880);
});

test('강철 피부: 받는 피해 × 0.9', () => {
  const w = createWorld(1, 1, dummy(), { specs: [{ ...DEFAULT_SPEC, passive: { kind: 'tough', mul: 0.9 } }] });
  const p = w.players[0];
  addHazard(w, { k: 'circle', x: p.x, y: p.y, r: 50 }, { warn: 0, active: 0.1, dmg: 100 });
  run(w, 0.1);
  expect(p.hp).toBeCloseTo(410);
});

test('원 장판에 맞으면 가운데 반대쪽으로 밀린다', () => {
  const w = createWorld(1, 1, dummy());
  const p = w.players[0], x0 = p.x;
  addHazard(w, { k: 'circle', x: p.x - 30, y: p.y, r: 60 }, { warn: 0, active: 0.1, dmg: 10 });
  run(w, 0.3);
  expect(p.x - x0).toBeCloseTo(PLAYER.knock, 0);
});

test('도약 중에 맞아도 도약은 끝까지 간다', () => {
  const leap = { kind: 'leap', dmg: 1, cd: 45, mana: 0, range: 450, r: 50, stun: 0, speed: 1200 } as const;
  const w = createWorld(1, 1, dummy(), { specs: [withSkill('r', leap)] });
  const p = w.players[0]; p.x = 0; p.y = 100;
  run(w, DT, { cast: 'r', aim: { x: 300, y: 0 } });
  addHazard(w, { k: 'circle', x: p.x, y: p.y - 20, r: 80 }, { warn: 0, active: 0.1, dmg: 10 });
  run(w, 0.5);
  expect([Math.round(p.x), Math.round(p.y)]).toEqual([300, 100]);
});

test('방패 강타: 큰 보스는 가운데가 밖이어도 몸이 닿으면 맞는다', () => {
  const wave = { kind: 'wave', dmg: 50, cd: 0.7, mana: 0, len: 130, w: 160 } as const;
  const w = createWorld(1, 1, w0 => [{ id: w0.nextId++, x: 0, y: 220, r: 85, hp: 1000, maxHp: 1000, nextPatternAt: Infinity, lastPattern: 0 }], { specs: [{ ...DEFAULT_SPEC, q: wave }] });
  const p = w.players[0]; p.x = 0; p.y = 400; // 가운데까지 180, 몸까지 95
  run(w, DT, { cast: 'q' }); run(w, 0.3);
  expect(w.bosses[0].hp).toBe(950);
});

test('내 스킬 장판에는 연출 이름(fx)이 붙는다', () => {
  const fxOf = (c: CharId, k: 'q' | 'w' | 'e' | 'r') => {
    const spec = { ...specOf(CHARS[c], statsOf(CHARS[c], 5, { str: 0, int: 0, agi: 0 }), { q: 1, w: 1, e: 1, r: 1 }), maxMana: 1e4 };
    const w = createWorld(1, 1, dummy(1e9), { specs: [spec] });
    const seen = new Set<string | undefined>(); // 장판은 금방 사라지니 프레임마다 모음
    run(w, DT, { cast: k, aim: { x: 0, y: -150 } });
    for (let i = 0; i < 60; i++) { run(w, DT); for (const h of w.hazards) if (h.byPlayer) seen.add(h.fx); }
    return [...seen];
  };
  expect(fxOf('guard', 'q')).toEqual(['slash']);
  expect(fxOf('guard', 'e')).toEqual(['fissure']);
  expect(fxOf('guard', 'r')).toEqual(['shock']);
  expect(fxOf('archer', 'w')).toEqual(['blast']);
  expect(fxOf('archer', 'r')).toEqual(['rain']);
  expect(fxOf('astro', 'w')).toEqual(['stars']);
  expect(fxOf('astro', 'r')).toEqual(['meteor']);
});

test('틱 장판 피해 사건에는 tick 표시, 한 번 장판·탄에는 없음 (타격감)', () => {
  const w = createWorld(1, 1, dummy(1e6)), b = w.bosses[0];
  addHazard(w, { k: 'circle', x: b.x, y: b.y, r: 50 }, { warn: 0, active: 1, dmg: 10, tick: 0.25, byPlayer: true });
  const ticks = run(w, 1).filter(e => e.type === 'dmg');
  expect(ticks.length).toBeGreaterThan(1);
  expect(ticks.every(e => e.type === 'dmg' && e.tick === true)).toBe(true);
  addHazard(w, { k: 'circle', x: b.x, y: b.y, r: 50 }, { warn: 0, active: 0.1, dmg: 25, byPlayer: true });
  const shots = [...run(w, 0.05), ...run(w, 2, { cast: 'q' })].filter(e => e.type === 'dmg');
  expect(shots.length).toBeGreaterThan(1);
  expect(shots.some(e => 'tick' in e)).toBe(false);
});

test('w·e 피해 사건에 key, Q·R 은 없음 (카운터 판정용)', () => {
  const lv = { q: 1, w: 1, e: 1, r: 1 };
  const keys = (char: CharId, cast: 'q' | 'w' | 'e' | 'r') => {
    const spec = specOf(CHARS[char], statsOf(CHARS[char], 1, { str: 0, int: 0, agi: 0 }), lv);
    spec.maxMana = 1000;
    const w = createWorld(1, 1, dummy(1e6), { specs: [spec] });
    const p = w.players[0], b = w.bosses[0];
    p.mana = 1000; p.x = 0; p.y = b.y + 250;
    const ev = [...run(w, DT, { cast, aim: { x: 0, y: -250 } }), ...run(w, 3)];
    return [...new Set(ev.filter(e => e.type === 'dmg').map(e => (e as { key?: string }).key ?? '-'))];
  };
  expect(keys('archer', 'w')).toEqual(['w']);
  expect(keys('archer', 'e')).toEqual(['e']);
  expect(keys('guard', 'w')).toEqual(['w']);
  expect(keys('guard', 'e')).toEqual(['e']);
  expect(keys('archer', 'q')).toEqual(['-']);
  expect(keys('guard', 'r')).toEqual(['-']);
});
