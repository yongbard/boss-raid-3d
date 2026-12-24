import { expect, test } from 'vitest';
import { TONE, toneOf } from './tone';
import { HIT } from '../data/hit';
import type { Hazard, Shape } from '../core/types';

const circle: Shape = { k: 'circle', x: 0, y: 0, r: 50 };
const hz = (o: Partial<Hazard>): Hazard => ({ id: 1, shape: circle, warnFrom: 0, warnUntil: 1, activeUntil: 2, dmg: HIT.normal, hit: new Set(), lastTick: new Map(), ...o });

test('즉사는 다른 성질이 같이 있어도 lethal', () => {
  expect(toneOf(hz({ dmg: HIT.lethal, pull: 100, slow: 0.5 }), false)).toBe('lethal');
  expect(toneOf(hz({ dmg: HIT.lethal, shape: { k: 'rect', x: 0, y: 0, angle: 0, len: 100, w: 40 } }), true)).toBe('lethal');
});

test('종류마다 색 이름', () => {
  expect(toneOf(hz({ shape: { k: 'safe', circles: [] } }), false)).toBe('safe');
  expect(toneOf(hz({ byPlayer: true }), false)).toBe('mine');
  expect(toneOf(hz({ ink: 3, slow: 0.5 }), false)).toBe('ink');
  expect(toneOf(hz({ pull: 100 }), false)).toBe('pull');
  expect(toneOf(hz({ pull: 100 }), true)).toBe('water');
  expect(toneOf(hz({ chase: 100 }), false)).toBe('wind');
  expect(toneOf(hz({ slow: 0.5 }), false)).toBe('slow');
  expect(toneOf(hz({}), false)).toBe('danger');
  expect(toneOf(hz({ tick: 0.5, dmg: HIT.small }), false)).toBe('danger');
});

test('색 값', () => {
  expect(TONE.danger).toBe(0xff4a2a);
  expect(TONE.lethal).toBe(0xc01018);
  expect(TONE.safe).toBe(0x50ff90);
  expect(TONE.mine).toBe(0x40c8ff);
});
