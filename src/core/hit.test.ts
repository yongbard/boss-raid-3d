import { expect, test } from 'vitest';
import { addHazard, createWorld, step } from './world';
import { specOf, statsOf } from './stats';
import { CHARS } from '../data/characters';
import { DIFFICULTY } from '../data/difficulty';
import { HIT } from '../data/hit';
import { MUSHROOM } from '../data/mushroom';
import { QUEEN } from '../data/queen';
import { DEEP } from '../data/deep';
import type { Boss, PlayerSpec, World } from './types';

const DT = 1 / 60;
const far = (w: World): Boss[] => [{ id: w.nextId++, x: 0, y: -300, r: 70, hp: 1e9, maxHp: 1e9, nextPatternAt: Infinity, lastPattern: 0 }];
const archer = (): PlayerSpec => specOf(CHARS.archer, statsOf(CHARS.archer, 1, { str: 0, int: 0, agi: 0 }), { q: 1, w: 0, e: 0, r: 0 });

/** 내 자리에 dmg 한 방 장판을 n 번, 0.2초 간격 */
function hits(w: World, dmg: number, n: number) {
  const p = w.players[0];
  for (let i = 0; i < n; i++) {
    addHazard(w, { k: 'circle', x: p.x, y: p.y, r: 40 }, { warn: 0, active: 0.1, dmg });
    for (let j = 0; j < 12; j++) step(w, DT, [{ id: 0, mx: 0, my: 0 }], () => {});
  }
}

test('보통 3대는 버티고 4대째 죽는다 (기본 궁수, 보통)', () => {
  const w = createWorld(1, 1, far, { specs: [archer()], mods: DIFFICULTY.hard });
  hits(w, HIT.normal, 3);
  expect(w.players[0].alive).toBe(true);
  hits(w, HIT.normal, 1);
  expect(w.players[0].alive).toBe(false);
});

test('절반 2대에 죽는다', () => {
  const w = createWorld(1, 1, far, { specs: [archer()], mods: DIFFICULTY.hard });
  hits(w, HIT.half, 1);
  expect(w.players[0].alive).toBe(true);
  hits(w, HIT.half, 1);
  expect(w.players[0].alive).toBe(false);
});

test('즉사는 체력과 상관없이, 쉬움에서도', () => {
  const w = createWorld(1, 1, far, { specs: [{ ...archer(), maxHp: 5000 }], mods: DIFFICULTY.easy });
  hits(w, HIT.lethal, 1);
  expect(w.players[0].alive).toBe(false);
});

test('즉사도 보호막 중에는 막힌다', () => {
  const w = createWorld(1, 1, far, { specs: [archer()], mods: DIFFICULTY.hard });
  w.players[0].shieldUntil = 10;
  hits(w, HIT.lethal, 1);
  expect(w.players[0].alive).toBe(true);
});

test('즉사 장판은 JSON 을 거쳐도 즉사 (멀티로 보낼 때)', () => {
  const w = createWorld(1, 1, far);
  const h = addHazard(w, { k: 'circle', x: 0, y: 0, r: 40 }, { warn: 0, active: 1, dmg: HIT.lethal });
  expect(JSON.parse(JSON.stringify({ dmg: h.dmg })).dmg).toBe(HIT.lethal);
});

test('보스 패턴 피해는 등급표대로 (계획 6a 과제 1)', () => {
  const { small, normal, half, lethal } = HIT;
  expect([MUSHROOM.p1.dmg, MUSHROOM.p2.dmg, MUSHROOM.p3.dmg, MUSHROOM.p4.dmg, MUSHROOM.p6.dmg, MUSHROOM.p8.dmg])
    .toEqual([small, normal, normal, half, small, lethal]);
  expect([QUEEN.p1.dmg, QUEEN.p2.dmg, QUEEN.p3.dmg, QUEEN.p4.dmg, QUEEN.p7.dmg, QUEEN.p8.dmg]) // 매장 p8.dmg 는 앞 두 솟음, 마지막은 HIT.lethal (queen.test)
    .toEqual([small, normal, half, small, small, half]);
  expect([DEEP.p1.dmg, DEEP.p2.dmg, DEEP.p3.dmg, DEEP.p4.dmg, DEEP.p5.dmg, DEEP.p6.dmg, DEEP.p7.dmg])
    .toEqual([half, small, small, small / 4, normal, lethal, small]);
  expect(DIFFICULTY.hard.name).toBe('보통');
});
