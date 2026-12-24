// 룬 (설계 docs/2026-12-11-phase9-design.md 6절, 계획 docs/2026-12-14-phase9b-plan.md)
import { expect, test } from 'vitest';
import { applyRunes, canSlot } from './runes';
import { specOf, statsOf } from './stats';
import { CHARS } from '../data/characters';
import type { SkillSpec } from './types';

const zone = { kind: 'zone', shape: 'circle', size: 100, dmg: 100, time: 0.15, range: 650, cd: 10, mana: 30 } as SkillSpec;
const tick = { ...zone, tick: 0.5, time: 3 } as SkillSpec;
const shot = { kind: 'shot', dmg: 100, range: 500, speed: 900, pierce: true, cd: 1.4, mana: 11 } as SkillSpec;
const dash = { kind: 'dash', dmg: 100, dist: 220, speed: 900, stun: 0.5, cd: 12, mana: 20 } as SkillSpec;
const blink = { kind: 'blink', dist: 220, time: 0.5, cd: 8, mana: 25 } as SkillSpec;
const back = { kind: 'backshot', dmg: 45, dist: 200, speed: 1000, arrows: 3, spread: 0.25, range: 700, cd: 10.5, mana: 30 } as SkillSpec;
const leap = { kind: 'leap', dmg: 400, range: 450, r: 180, stun: 1.5, speed: 1200, cd: 45, mana: 80 } as SkillSpec;
const wave = { kind: 'wave', dmg: 100, len: 130, w: 160, cd: 2, mana: 12 } as SkillSpec;
const v = (s: SkillSpec) => s as unknown as Record<string, number>;

test('집중: 첫 칸 크기 0.65 피해 1.4, 셋째 칸 피해 1.24 크기 그대로 0.65', () => {
  expect(v(applyRunes(zone, ['focus'], 'w', 10, 50))).toMatchObject({ size: 65, dmg: 140 });
  const third = v(applyRunes(zone, [null, null, 'focus'], 'w', 10, 50));
  expect(third.size).toBeCloseTo(65); expect(third.dmg).toBeCloseTo(124);
  expect(v(applyRunes(wave, ['focus'], 'q', 2, 50)).w).toBeCloseTo(104);
});

test('확산·효율·신속 칸 배율', () => {
  const s = v(applyRunes(zone, [null, 'spread'], 'w', 10, 50));
  expect(s.size).toBeCloseTo(140); expect(s.dmg).toBeCloseTo(80);
  expect(applyRunes(zone, ['thrift'], 'w', 10, 50).mana).toBeCloseTo(18);
  const h = v(applyRunes(zone, ['haste'], 'w', 10, 50));
  expect(h.cd).toBeCloseTo(7.5); expect(h.dmg).toBeCloseTo(85);
});

test('쿨 바닥: 데이터 쿨 × 0.4 아래로 안 감', () => {
  const fast = { ...zone, cd: 3 } as SkillSpec; // 장비·민첩으로 이미 줄어든 쿨
  expect(applyRunes(fast, ['haste'], 'w', 10, 50).cd).toBeCloseTo(4);
});

test('갈래 + 다중: 3발 더, 각 피해 0.75 × 0.6', () => {
  const s = applyRunes(shot, ['fork', 'multi'], 'q', 1.4, 100);
  expect(s.mod?.extra).toBe(3);
  expect(v(s).dmg).toBeCloseTo(45);
});

test('같은 룬 둘째는 무시', () => {
  expect(applyRunes(shot, ['fork', 'fork'], 'q', 1.4, 100).mod?.extra).toBe(1);
});

test('태그', () => {
  expect([shot, back, zone, dash].map(s => canSlot('fork', s, 'w'))).toEqual([true, true, false, false]);
  expect([shot, zone, wave, dash, blink, back].map(s => canSlot('repeat', s, 'w'))).toEqual([true, true, true, false, false, false]);
  expect(canSlot('link', shot, 'q')).toBe(false);
  expect(canSlot('link', shot, 'w')).toBe(true);
  expect([dash, leap, blink, back, zone].map(s => canSlot('trail', s, 'e'))).toEqual([true, true, true, true, false]);
  expect([shot, zone, dash, blink].every(s => canSlot('thrift', s, 'e'))).toBe(true);
  expect(canSlot('burn', blink, 'e')).toBe(false);
  expect(canSlot('burn', tick, 'w')).toBe(true);
});

test('행동 값 칸 배율', () => {
  expect(applyRunes(zone, [null, 'repeat'], 'w', 10, 50).mod?.repeat).toBeCloseTo(0.48);
  expect(applyRunes(zone, ['bolt'], 'w', 10, 50).mod?.bolt).toBeCloseTo(0.4);
  const c = applyRunes(zone, [null, null, 'crush'], 'w', 10, 50);
  expect(c.mod?.gauge).toBeCloseTo(1.3); expect(v(c).dmg).toBeCloseTo(90);
  expect(applyRunes(blink, ['quake'], 'e', 8, 77).mod).toEqual({ quake: 0.6, base: 77 });
  expect(applyRunes(zone, ['link'], 'w', 10, 50).mod).toEqual({ link: true });
});

test('specOf 가 홈을 적용, 빈 홈이면 그대로', () => {
  const s = statsOf(CHARS.archer, 1, { str: 0, int: 0, agi: 0 }), lv = { q: 1, w: 1, e: 0, r: 0 };
  const p = specOf(CHARS.archer, s, lv, {}, { q: ['fork', null, null], w: [null, null, null] });
  expect(p.q.mod?.extra).toBe(1);
  expect(p.w).toEqual(specOf(CHARS.archer, s, lv).w);
});

// ── 행동 (world) ──
import { createWorld, hurt, step } from './world';
import { applyDmg } from './sync';
import type { Boss, CastKey, CharId, PlayerInput, World } from './types';
import type { RuneSlots } from './stats';
import { GROGGY } from '../data/groggy';

const DT = 1 / 60;
const fight = (char: CharId, runes: RuneSlots, lv = { q: 1, w: 1, e: 1, r: 0 }) => {
  const spec = specOf(CHARS[char], statsOf(CHARS[char], 5, { str: 0, int: 0, agi: 0 }), lv, {}, runes);
  spec.maxMana = 9999;
  const w = createWorld(1, 1, (w2: World): Boss[] => [{ id: w2.nextId++, x: 0, y: -200, r: 70, hp: 1e6, maxHp: 1e6, nextPatternAt: Infinity, lastPattern: 0 }], { specs: [spec] });
  const p = w.players[0], b = w.bosses[0];
  p.x = 0; p.y = 50; p.mana = 9999;
  const ev: ReturnType<typeof step> = [];
  const run = (s: number, inp: Partial<PlayerInput> = {}) => { for (let i = 0; i < Math.round(s * 60); i++) { ev.push(...step(w, DT, [{ id: 0, mx: 0, my: 0, ...(i === 0 ? inp : {}) }], () => {})); p.mana = 9999; } };
  const cast = (k: CastKey, s = DT) => run(s, { cast: k, aim: { x: b.x - p.x, y: b.y - p.y } });
  const dmgs = () => ev.filter(e => e.type === 'dmg') as Extract<typeof ev[number], { type: 'dmg' }>[];
  return { w, p, b, run, cast, dmgs, spec };
};
const mine = (w: World) => w.hazards.filter(h => h.byPlayer);

test('갈래: 화살 2발 / 갈래 + 다중: 4발, 각 피해는 spec 피해', () => {
  const f = fight('archer', { q: ['fork', null, null] });
  f.cast('q');
  expect(f.w.shots.length).toBe(2);
  expect(f.w.shots.every(s => s.dmg === f.spec.q.dmg)).toBe(true);
  const g = fight('archer', { q: ['fork', 'multi', null] });
  g.cast('q');
  expect(g.w.shots.length).toBe(4);
});

test('반복: 0.4초 뒤 같은 곳에 한 번 더 (피해 0.6), 다시 써도 하나만 기다림', () => {
  const f = fight('archer', { w: ['repeat', null, null] });
  f.cast('w');
  const first = mine(f.w)[0];
  expect(mine(f.w).length).toBe(1);
  f.run(0.4);
  const again = f.w.hazards.find(h => h.byPlayer && h !== first && h.warnFrom > 0.3)!;
  expect(again.dmg).toBeCloseTo(first.dmg * 0.6);
  expect(again.shape).toMatchObject({ x: (first.shape as { x: number }).x, y: (first.shape as { y: number }).y });
  expect(f.p.repeat).toBeUndefined();
});

test('메아리: 폭발 화살 장판이 1초 뒤 같은 자리, 피해 0.5', () => {
  const f = fight('archer', { w: ['echo', null, null] });
  f.cast('w');
  const [a, b] = mine(f.w);
  expect(b.warnUntil - a.warnUntil).toBeCloseTo(1);
  expect(b.dmg).toBeCloseTo(a.dmg * 0.5);
});

test('잔상: 방패 돌진 길에 1.5초 장판 (틱 0.5)', () => {
  const f = fight('guard', { w: ['trail', null, null] });
  f.b.x = 600; // 안 닿게 옆으로
  f.cast('w', 0.5);
  const t = mine(f.w).find(h => h.shape.k === 'rect')!;
  expect(t.tick).toBe(0.5);
  expect(t.activeUntil - t.warnUntil).toBeCloseTo(1.5);
  expect(t.dmg).toBeCloseTo(f.spec.w!.mod!.base! * 0.3);
});

test('착지 충격: 별걸음 끝 자리 원 r120, 피해 = Q 피해 × 0.6', () => {
  const f = fight('astro', { e: ['quake', null, null] });
  f.cast('e');
  const q = mine(f.w).find(h => h.shape.k === 'circle')!;
  expect(q.shape).toMatchObject({ r: 120, x: f.p.x, y: f.p.y });
  expect(q.dmg).toBeCloseTo(f.spec.q.dmg * 0.6);
});

test('불꽃: 3초 동안 피해 × 0.3 을 나눠, 다 끝나면 목록 비움', () => {
  const f = fight('archer', { w: ['burn', null, null] });
  f.cast('w');
  f.run(0.2);
  const hit = f.dmgs().find(d => !d.tick)!.dmg;
  f.run(3.2);
  const burn = f.dmgs().filter(d => d.tick).reduce((a, d) => a + d.dmg, 0);
  expect(burn).toBeCloseTo(hit * 0.3);
  expect(f.w.burns ?? []).toEqual([]);
});

test('번개: 0.3초 뒤 r60 낙뢰 피해 × 0.4, 효과 피해는 효과를 다시 안 부름', () => {
  const f = fight('archer', { w: ['bolt', 'burn', null] });
  f.cast('w');
  f.run(0.1);
  const hit = f.dmgs().find(d => !d.tick)!.dmg;
  const bolt = mine(f.w).find(h => h.shape.k === 'circle' && (h.shape as { r: number }).r === 60)!;
  expect(bolt.warnUntil - f.w.t).toBeGreaterThan(0.1);
  expect(bolt.dmg).toBeCloseTo(hit * 0.4);
  f.run(1);
  expect((f.w.burns ?? []).length).toBe(1); // 첫 맞음의 화상 하나만 (낙뢰는 화상을 안 만듦)
});

test('폭발: 관통 화살 맞은 자리 r80, 피해 × 0.5', () => {
  const f = fight('archer', { q: ['blast', null, null] });
  f.cast('q', 0.5);
  const hit = f.dmgs()[0].dmg;
  const bl = f.w.hazards.concat().find(h => h.byPlayer && h.shape.k === 'circle' && (h.shape as { r: number }).r === 80);
  const sum = f.dmgs().reduce((a, d) => a + d.dmg, 0);
  expect(bl ?? sum).toBeTruthy();
  expect(sum).toBeCloseTo(hit * 1.5);
});

test('분쇄: 게이지 × 1.5, 사건에 g', () => {
  const f = fight('archer', {});
  const ev: ReturnType<typeof step> = [];
  hurt(f.w, f.b, 1000, ev, undefined, undefined, { key: 'w', by: 0, mod: { gauge: 1.5 } });
  expect(f.b.gauge).toBeCloseTo((1000 / 1e6) * GROGGY.perHp * 1.5);
  expect(ev[0]).toMatchObject({ type: 'dmg', key: 'w', g: 1.5 });
});

test('손님 분쇄 피해의 게이지 배율이 방장에 듦', () => {
  const f = fight('archer', {});
  applyDmg(f.w, [{ type: 'dmg', target: f.b.id, dmg: 1000, g: 1.5 }]);
  expect(f.b.gauge).toBeCloseTo((1000 / 1e6) * GROGGY.perHp * 1.5);
});

test('이어치기: W 가 맞으면 Q 쿨 지금으로', () => {
  const f = fight('archer', { w: ['link', null, null] });
  f.p.nextShotAt = 99;
  f.cast('w', 0.1);
  expect(f.p.nextShotAt).toBeLessThan(1);
});

// ── 9c 룬 15 ──
import { canPay } from './world';

test('9c 숫자: 가속·무거움·길게·빠른 틱·먼 걸음·기절 강화', () => {
  expect(v(applyRunes(shot, ['swift'], 'q', 1.4, 100))).toMatchObject({ speed: 900 * 1.6, range: 600 });
  const h = v(applyRunes(shot, ['heavy'], 'q', 1.4, 100));
  expect(h.speed).toBeCloseTo(540); expect(h.dmg).toBeCloseTo(135);
  const t = v(applyRunes(tick, ['linger', 'quick'], 'w', 10, 50));
  expect(t.time).toBeCloseTo(4.8); expect(t.tick).toBeCloseTo(0.5 * (1 - 0.24));
  expect([dash, blink, back].map(s => v(applyRunes(s, ['stride'], 'e', 10, 50)).dist)).toEqual([308, 308, 280]);
  expect(v(applyRunes(leap, ['stride'], 'e', 45, 50)).range).toBeCloseTo(630);
  expect(v(applyRunes(dash, ['daze'], 'w', 12, 50)).stun).toBeCloseTo(0.75);
  expect(applyRunes(dash, ['charge', 'blood'], 'w', 12, 50).mod).toMatchObject({ charges: 2, blood: 0.05 });
});

test('9c 태그·전설 칸', () => {
  expect(canSlot('linger', zone, 'w')).toBe(false);
  expect(canSlot('linger', tick, 'w')).toBe(true);
  expect(canSlot('daze', dash, 'w')).toBe(true);
  expect(canSlot('daze', shot, 'w')).toBe(false);
  expect(canSlot('riposte', shot, 'q')).toBe(false);
  expect(canSlot('charge', wave, 'q')).toBe(false);
  expect(canSlot('charge', blink, 'e')).toBe(true);
  expect(canSlot('frenzy', leap, 'r')).toBe(true);
  expect(canSlot('frenzy', shot, 'q')).toBe(false);
  expect(canSlot('fork', leap, 'r')).toBe(false);
});

test('귀환: 관통 화살은 끝에서 돌아와 다시 맞힘 (0.7)', () => {
  const f = fight('archer', { q: ['boomer', null, null] });
  f.cast('q', 2);
  const d = f.dmgs().map(e => e.dmg);
  expect(d.length).toBe(2);
  expect(d[1]).toBeCloseTo(d[0] * 0.7);
});

test('귀환: 안 꿰뚫는 별똥은 맞은 곳에서 돌아섬, 같은 보스를 바로 다시 안 맞힘', () => {
  const f = fight('astro', { q: ['boomer', null, null] });
  f.cast('q', 0.5);
  expect(f.dmgs().length).toBe(1);
  expect(f.w.shots.length).toBe(1);
  expect(f.w.shots[0].vy).toBeGreaterThan(0); // 위로 쐈다가 아래로
});

test('서리: 보스 slowUntil, 사건 slow, 손님 서리는 방장이 검', () => {
  const f = fight('archer', {});
  const ev: ReturnType<typeof step> = [];
  hurt(f.w, f.b, 10, ev, undefined, undefined, { key: 'w', by: 0, mod: { frost: 2 } });
  expect(f.b.slowUntil).toBeCloseTo(f.w.t + 2);
  expect(ev[0]).toMatchObject({ slow: 2 });
  const g = fight('archer', {});
  applyDmg(g.w, [{ type: 'dmg', target: g.b.id, dmg: 10, slow: 1.6 }]);
  expect(g.b.slowUntil).toBeCloseTo(1.6);
});

test('처형: 보스 체력 30% 아래면 피해 × 1.4', () => {
  const f = fight('archer', {});
  f.b.hp = 2e5;
  hurt(f.w, f.b, 100, undefined, undefined, undefined, { key: 'q', by: 0, mod: { exec: 0.4 } });
  expect(f.b.hp).toBeCloseTo(2e5 - 140);
  f.b.hp = 5e5;
  hurt(f.w, f.b, 100, undefined, undefined, undefined, { key: 'q', by: 0, mod: { exec: 0.4 } });
  expect(f.b.hp).toBeCloseTo(5e5 - 100);
});

test('카운터 강화: 틈에 맞으면 같은 피해 한 번 더 + 이 스킬 쿨 초기화', () => {
  const f = fight('archer', {});
  f.b.counter = { n: 1, from: 0, until: 1 };
  f.p.cds.w = 50;
  const ev: ReturnType<typeof step> = [];
  hurt(f.w, f.b, 100, ev, undefined, undefined, { key: 'w', by: 0, mod: { riposte: 1 } });
  expect(ev.filter(e => e.type === 'dmg').map(e => (e as { dmg: number }).dmg)).toEqual([100, 100]);
  expect(f.p.cds.w).toBe(f.w.t);
  expect(f.b.counterAt).toBe(f.w.t);
});

test('흡혈·마나 흡수·증폭', () => {
  const f = fight('archer', {});
  f.p.hp = 100; f.p.mana = 0;
  hurt(f.w, f.b, 1000, undefined, undefined, undefined, { key: 'q', by: 0, mod: { leech: 0.02, siphon: 5, amp: 0.3 } });
  expect(f.p.hp).toBeCloseTo(120);
  expect(f.p.mana).toBe(5);
  expect(f.p.amp).toBe(0.3);
  hurt(f.w, f.b, 1000, undefined, undefined, true, { key: 'q', by: 0, mod: { siphon: 5 } }); // 틱은 마나 흡수 없음
  expect(f.p.mana).toBe(5);
  f.p.mana = 9999;
  f.cast('q');
  expect(f.w.shots[0].dmg).toBeCloseTo(f.spec.q.dmg * 1.3);
  expect(f.p.amp).toBeUndefined();
});

test('충전: W 두 번 바로, 셋째는 쿨', () => {
  const f = fight('archer', { w: ['charge', null, null] });
  f.cast('w'); f.cast('w'); f.cast('w');
  expect(mine(f.w).length).toBe(2);
  expect(f.p.cds.w).toBeCloseTo(f.w.t - 2 * DT + 2 * f.spec.w!.cd, 1);
});

test('희생: 쓸 때 최대 체력 5%', () => {
  const f = fight('archer', { q: ['blood', null, null] });
  f.p.spec.hpRegen = 0;
  const hp = f.p.hp;
  f.cast('q');
  expect(f.p.hp).toBeCloseTo(hp - f.p.maxHp * 0.05);
});

// ── 전설 ──
const R1 = { q: 1, w: 1, e: 1, r: 1 };

test('폭주: Q·W·E 쿨 × 0.5 (바닥 0.5초), 피해 × 0.7, legend', () => {
  const s = statsOf(CHARS.archer, 5, { str: 0, int: 0, agi: 0 });
  const base = specOf(CHARS.archer, s, R1), f = specOf(CHARS.archer, s, R1, {}, { r: ['frenzy'] });
  expect(f.legend).toBe('frenzy');
  expect(f.w!.cd).toBeCloseTo(base.w!.cd * 0.5);
  expect(f.q.dmg).toBeCloseTo(base.q.dmg * 0.7);
  expect(f.q.cd).toBeCloseTo(Math.max(0.5, base.q.cd * 0.5));
  expect(f.r).toEqual(base.r);
  expect(specOf(CHARS.archer, s, R1, {}, { r: ['fork'] }).legend).toBeUndefined();
});

test('쌍둥이 별: Q 를 쓰면 W 장판도 (피해 0.5, W 쿨 그대로)', () => {
  const f = fight('archer', { r: ['twin'] }, R1);
  f.cast('q');
  const z = mine(f.w)[0];
  expect(z.dmg).toBeCloseTo(v(f.spec.w!).dmg * 0.5);
  expect(f.p.cds.w).toBe(0);
});

test('되감기: R 을 쓰면 Q·W·E 쿨 초기화', () => {
  const f = fight('archer', { r: ['rewind'] }, R1);
  f.cast('w'); f.cast('e', 0.3);
  expect(f.p.cds.w).toBeGreaterThan(f.w.t);
  f.cast('r');
  expect(f.p.cds.w).toBeLessThanOrEqual(f.w.t);
  expect(f.p.cds.e).toBeLessThanOrEqual(f.w.t);
});

test('그림자 분신: R 자리에 8초, Q 를 분신 자리에서 한 번 더 (0.5)', () => {
  const f = fight('archer', { r: ['shadow'] }, R1);
  f.cast('r');
  expect(f.p.shadow).toMatchObject({ x: f.p.x, y: f.p.y });
  expect(f.p.shadow!.until).toBeCloseTo(f.w.t + 8);
  const sx = f.p.shadow!.x;
  f.p.x += 200;
  f.w.shots = [];
  f.cast('q');
  expect(f.w.shots.length).toBe(2);
  expect(f.w.shots.map(s => s.dmg).sort((a, b) => a - b)[0]).toBeCloseTo(f.spec.q.dmg * 0.5);
  expect(f.p.x).toBeCloseTo(sx + 200); // 잠깐 옮겼다 돌아옴
});

test('피의 계약: 마나 대신 체력, 피해 × 1.6', () => {
  const f = fight('archer', { r: ['pact'] }, R1);
  f.p.mana = 0; f.p.spec.hpRegen = 0;
  const hp = f.p.hp;
  f.run(DT, { cast: 'q', aim: { x: 0, y: -1 } });
  expect(f.p.hp).toBeCloseTo(hp - f.spec.q.mana);
  expect(f.w.shots[0].dmg).toBeCloseTo(f.spec.q.dmg * 1.6);
  f.p.hp = 5;
  expect(canPay(f.p, f.spec.q.mana)).toBe(false);
});

test('처형자: 그로기 보스에게 × 1.5 (그로기 2배와 따로)', () => {
  const f = fight('archer', { r: ['reaper'] }, R1);
  f.b.groggyUntil = 99;
  const ev: ReturnType<typeof step> = [];
  hurt(f.w, f.b, 100, ev, undefined, undefined, { key: 'q', by: 0 });
  expect(f.b.hp).toBeCloseTo(1e6 - 100 * 1.5 * GROGGY.dmgMul);
  expect(ev[0]).toMatchObject({ dmg: 150 });
});
