import { expect, test } from 'vitest';
import { armorFactor, specOf, statsOf } from './stats';
import { CHARS } from '../data/characters';

const zero = { str: 0, int: 0, agi: 0 };

test('바람 궁수 1레벨', () => {
  const s = statsOf(CHARS.archer, 1, zero);
  expect(s).toEqual({ str: 14, int: 12, agi: 18 });
  const p = specOf(CHARS.archer, s, { q: 1, w: 0, e: 0, r: 0 });
  expect(p.maxHp).toBe(480);
  expect(p.hpRegen).toBeCloseTo(0.7);
  expect(p.armor).toBeCloseTo(2.7);
  expect(p.q).toMatchObject({ kind: 'shot', range: 500, pierce: true });
  expect(p.q.dmg).toBeCloseTo(60 + 3.6 * 18);
  expect(p.q.cd).toBeCloseTo(1.4 / 1.18);
  expect(p.q.mana).toBe(11);
});

test('레벨 자동 성장 + 분배', () => {
  expect(statsOf(CHARS.archer, 3, { str: 0, int: 0, agi: 3 }).agi).toBeCloseTo(18 + 2.8 * 2 + 3);
});

test('Q 레벨은 기본 피해만 바꿈', () => {
  const s = statsOf(CHARS.archer, 1, zero);
  expect(specOf(CHARS.archer, s, { q: 3, w: 0, e: 0, r: 0 }).q.dmg).toBeCloseTo(108 + 3.6 * 18);
});

test('주 능력치가 아닌 것은 스킬 피해를 바꾸지 않음', () => {
  const lv = { q: 1, w: 0, e: 0, r: 0 };
  const a = specOf(CHARS.guard, statsOf(CHARS.guard, 1, zero), lv);
  const b = specOf(CHARS.guard, statsOf(CHARS.guard, 1, { str: 0, int: 10, agi: 0 }), lv);
  expect(b.q.dmg).toBe(a.q.dmg);
  expect(b.maxMana - a.maxMana).toBe(120);
});

test('방어 0 이면 그대로, 커져도 0 은 아님', () => {
  expect(armorFactor(0)).toBe(1);
  expect(armorFactor(10)).toBeCloseTo(1 - 0.6 / 1.6);
  expect(armorFactor(1000)).toBeGreaterThan(0);
});

test('배우지 않은 스킬은 없음, 마나에 기본값, 수문장 Q 강타·W 돌진·패시브 강철 피부', () => {
  const p = specOf(CHARS.guard, statsOf(CHARS.guard, 1, zero), { q: 1, w: 1, e: 0, r: 0 });
  expect(p.e).toBeUndefined();
  expect([p.q.kind, p.w?.kind, p.passive]).toEqual(['wave', 'dash', { kind: 'tough', mul: 0.9 }]);
  expect(p.maxMana).toBe(60 + 10 * 12);
  expect(p.manaRegen).toBeCloseTo(10 + 10 * 0.04);
  expect(p.armor).toBeCloseTo(12 * 0.15);
});

test('레벨별 값: 대지 가르기 3레벨, 대기는 민첩으로 줄어듦', () => {
  const s = statsOf(CHARS.guard, 1, zero);
  const e = specOf(CHARS.guard, s, { q: 1, w: 0, e: 3, r: 0 }).e!;
  expect(e).toMatchObject({ kind: 'wave', dmg: 375 + 3.75 * 24, len: 600, mana: 35 });
  expect(e.cd).toBeCloseTo(13.5 / 1.12);
});

test('끌림 면역은 수문장만', () => {
  const lv = { q: 1, w: 0, e: 0, r: 0 };
  expect(specOf(CHARS.guard, statsOf(CHARS.guard, 1, zero), lv).pullImmune).toBe(true);
  expect(specOf(CHARS.archer, statsOf(CHARS.archer, 1, zero), lv).pullImmune).toBeFalsy();
});

test('Q 너프: 쿨 길게, 한 방 세게, 원거리 사거리 줄임 (설계 8단계 6절)', () => {
  const want = {
    guard: { cd: 2.0, base: [96, 144, 192, 240, 288], coef: 2.4, mana: 12, old: 40 / 0.7 },
    astro: { cd: 1.5, base: [36, 60, 84, 108, 132], coef: 5.76, mana: 12, range: 450, old: 15 / 0.5 },
    archer: { cd: 1.4, base: [60, 84, 108, 132, 156], coef: 3.6, mana: 11, range: 500, old: 25 / 0.45 },
  } as const;
  for (const [id, w] of Object.entries(want)) {
    const q = CHARS[id as keyof typeof want].q as unknown as Record<string, unknown>;
    expect(q).toMatchObject({ cd: w.cd, base: w.base, coef: w.coef, mana: w.mana, ...('range' in w ? { range: w.range } : {}) });
    const ratio = w.base[0] / w.cd / w.old; // 1레벨 Q 초당 피해, 예전 대비
    expect(ratio).toBeGreaterThan(0.75);
    expect(ratio).toBeLessThan(0.85);
  }
});

test('W·E 공격 스킬 쿨·피해 1.5배, 마나 그대로 (설계 9단계 5.1절)', () => {
  const want = [
    ['guard', 'w', 12, 105, 1.5, 20], ['guard', 'e', 13.5, 225, 3.75, 35],
    ['astro', 'w', 13.5, 30, 0.9, 40],
    ['archer', 'w', 10.5, 180, 3, 30], ['archer', 'e', 10.5, 45, 1.5, 30],
  ] as const;
  for (const [id, k, cd, base0, coef, mana] of want) {
    const s = CHARS[id][k] as unknown as { cd: number; base: number[]; coef: number; mana: number };
    expect([s.cd, s.base[0], s.coef, s.mana]).toEqual([cd, base0, coef, mana]);
  }
  expect(CHARS.astro.e).toMatchObject({ kind: 'blink', cd: 8 });
});
