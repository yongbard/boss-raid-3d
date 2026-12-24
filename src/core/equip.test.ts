import { expect, test } from 'vitest';
import { addDrops, rollDrops, sellEquip } from './equip';
import { newRun, parseSave, playerSpec, runStats, winStage } from './run';
import { specOf, statsOf } from './stats';
import { EQUIP, RARITY, type EquipId } from '../data/equip';
import { RUN } from '../data/items';
import { CHARS } from '../data/characters';
import { PLAYER } from '../data/player';
import type { Difficulty } from './types';

const IDS = Object.keys(EQUIP) as EquipId[];

test('드랍표: 보스마다 일반 2·희귀 1·영웅 1, 여왕·군주는 전설 1', () => {
  for (const [boss, legend] of [['mushroom', 0], ['queen', 1], ['deep', 1]] as const) {
    const rs = IDS.filter(i => EQUIP[i].boss === boss).map(i => EQUIP[i].rarity);
    expect((['common', 'rare', 'epic', 'legend'] as const).map(k => rs.filter(x => x === k).length)).toEqual([2, 1, 1, legend]);
  }
});

test('전설은 expert 에서만', () => {
  const legends = (d: Difficulty) => {
    let n = 0;
    for (let s = 0; s < 2000; s++) n += rollDrops('queen', d, s).filter(i => EQUIP[i].rarity === 'legend').length;
    return n;
  };
  expect([legends('easy'), legends('hard')]).toEqual([0, 0]);
  expect(legends('expert')).toBeGreaterThan(0);
});

test('hard: 1개 또는 2개, 그 보스 것만, 희귀 이상 15 ~ 25%', () => {
  let all = 0, high = 0, two = 0;
  for (let s = 0; s < 3000; s++) {
    const d = rollDrops('mushroom', 'hard', s);
    expect(d.length === 1 || d.length === 2).toBe(true);
    expect(d.every(i => EQUIP[i].boss === 'mushroom')).toBe(true);
    all += d.length; two += d.length === 2 ? 1 : 0;
    high += d.filter(i => EQUIP[i].rarity !== 'common').length;
  }
  expect(high / all).toBeGreaterThan(0.15);
  expect(high / all).toBeLessThan(0.25);
  expect(two / 3000).toBeCloseTo(0.3, 1);
});

test('같은 시드 같은 드랍', () => {
  expect(rollDrops('deep', 'expert', 42)).toEqual(rollDrops('deep', 'expert', 42));
});

test('겹치거나 6칸이 차면 판매 가격만큼 골드', () => {
  const r = newRun('archer', 'hard', 1);
  expect(addDrops(r, ['sporeCloak', 'sporeCloak'])).toBe(RARITY.common.sell);
  expect([r.equip, r.gold]).toEqual([['sporeCloak'], RUN.startGold + RARITY.common.sell]);
  r.equip = ['sporeCloak', 'myceliumRing', 'mushroomCrown', 'sporeHeart', 'desertSandals', 'sandCharm'];
  expect(addDrops(r, ['inkDagger'])).toBe(RARITY.rare.sell);
  expect(r.equip.length).toBe(RUN.equipSlots);
});

test('팔기: 판매 가격 골드, 칸이 빔. 없는 칸은 false', () => {
  const r = newRun('archer', 'hard', 1);
  r.equip = ['inkDagger', 'sandCharm'];
  expect(sellEquip(r, 0)).toBe(true);
  expect([r.gold, r.equip]).toEqual([RUN.startGold + RARITY.rare.sell, ['sandCharm']]);
  expect(sellEquip(r, 5)).toBe(false);
});

test('장비 효과가 캠프·보스전 spec 에: 체력·방어·속도·회피·회복', () => {
  const r = newRun('archer', 'hard', 1), base = playerSpec(r);
  r.equip = ['sporeCloak', 'sandCharm', 'desertSandals', 'mirageCloak', 'myceliumRing', 'kelpBelt'];
  const p = playerSpec(r);
  expect(p.maxHp).toBeCloseTo(base.maxHp + 80);
  expect(p.armor).toBeCloseTo(base.armor + 4);
  expect(p.speed).toBeCloseTo(PLAYER.speed * 1.1);
  expect(p.dodge).toBeCloseTo(0.12);
  expect(p.hpRegen).toBeCloseTo(base.hpRegen + 1.5);
  expect(p.manaRegen).toBeCloseTo(base.manaRegen + 1.5);
});

test('장비 효과: 스킬 피해는 더해서 곱하고, 대기는 줄이고, 능력치는 runStats 에', () => {
  const r = newRun('astro', 'hard', 1);
  r.skills.w = 1;
  const base = playerSpec(r);
  r.equip = ['inkDagger', 'tidalTrident'];
  expect(playerSpec(r).q.dmg).toBeCloseTo(base.q.dmg * 1.37);
  r.equip = ['hourglassCrown', 'mushroomCrown'];
  const s = statsOf(CHARS.astro, r.level, r.alloc), rs = runStats(r);
  expect([rs.str - s.str, rs.int - s.int, rs.agi - s.agi]).toEqual([7, 7, 7]);
  expect(playerSpec(r).w!.cd).toBeCloseTo(specOf(CHARS.astro, rs, r.skills).w!.cd * 0.85);
});

test('승리하면 그 보스 드랍을 굴려 장비에 넣고 last 에 남김', () => {
  const r = newRun('archer', 'hard', 1);
  winStage(r);
  const drops = r.last!.drops!;
  expect(drops.length).toBeGreaterThan(0);
  expect(drops.every(i => EQUIP[i].boss === 'mushroom')).toBe(true);
  expect(r.equip).toEqual([...new Set(drops)]);
});

test('저장의 장비: 옛 저장은 [], 모르는 id·겹침·문자열 아님은 빼고 6개까지', () => {
  const r = newRun('archer', 'hard', 1) as unknown as Record<string, unknown>;
  delete r.equip;
  expect(parseSave(JSON.stringify(r))!.equip).toEqual([]);
  r.equip = 'sporeCloak';
  expect(parseSave(JSON.stringify(r))!.equip).toEqual([]);
  r.equip = ['sporeCloak', 'nope', 3, 'sporeCloak', 'sandCharm', 'kelpBelt', 'inkDagger', 'deepPearl', 'clamShield', 'beetleArmor'];
  expect(parseSave(JSON.stringify(r))!.equip).toEqual(['sporeCloak', 'sandCharm', 'kelpBelt', 'inkDagger', 'deepPearl', 'clamShield']);
});

test('결과의 drops 는 실제로 들어간 장비만, 겹친 것은 dropGold 로', () => {
  const r = newRun('archer', 'hard', 1);
  r.equip = ['sporeCloak', 'myceliumRing', 'mushroomCrown', 'sporeHeart']; // 버섯왕 장비를 다 가짐
  winStage(r);
  expect(r.last!.drops).toEqual([]);
  expect(r.last!.dropGold).toBeGreaterThan(0);
});

test('Object.hasOwn 이 없는 옛 브라우저(iOS 15.4 전)에서도 저장의 장비를 읽음', () => {
  const r = newRun('archer', 'hard', 1);
  (r as { equip: string[] }).equip = ['sporeCloak', 'toString'];
  const keep = Object.hasOwn;
  delete (Object as { hasOwn?: unknown }).hasOwn;
  let equip: unknown;
  try { equip = parseSave(JSON.stringify(r))!.equip; } finally { Object.hasOwn = keep; } // expect 도 hasOwn 을 써서 되돌린 뒤 비교
  expect(equip).toEqual(['sporeCloak']);
});
