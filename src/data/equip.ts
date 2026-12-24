// 보스 드랍 장비 (설계 8.1, 효과·수치는 docs/2026-12-09-phase2d-plan.md). 가지면 낌(6칸), 그 판 동안만
import type { BossId } from '../core/bosses';
import type { EquipMods } from '../core/types';

export type Rarity = 'common' | 'rare' | 'epic' | 'legend';
/** weight = 드랍 무게(희귀 이상은 × 난이도 drop, 전설은 expert 만), sell = 판매·겹침 골드 */
export const RARITY: Record<Rarity, { name: string; weight: number; sell: number; color: string }> = {
  common: { name: '일반', weight: 40, sell: 40, color: '#e8f0e0' },
  rare: { name: '희귀', weight: 10, sell: 100, color: '#6ab0ff' },
  epic: { name: '영웅', weight: 2.5, sell: 200, color: '#c08aff' },
  legend: { name: '전설', weight: 0.5, sell: 300, color: '#ffb040' },
};
export const DROP = { second: 0.3 }; // 보스를 잡으면 1개, 이 확률로 1개 더

export interface EquipDef { name: string; boss: BossId; rarity: Rarity; text: string; mods: EquipMods }
export const EQUIP = {
  sporeCloak: { name: '포자 망토', boss: 'mushroom', rarity: 'common', text: '체력 +80', mods: { hp: 80 } },
  myceliumRing: { name: '균사 반지', boss: 'mushroom', rarity: 'common', text: '초당 체력 회복 +1.5', mods: { regen: 1.5 } },
  mushroomCrown: { name: '버섯 왕관', boss: 'mushroom', rarity: 'rare', text: '힘·지능·민첩 +3', mods: { str: 3, int: 3, agi: 3 } },
  sporeHeart: { name: '포자 심장', boss: 'mushroom', rarity: 'epic', text: '체력 +120, 초당 체력 회복 +3', mods: { hp: 120, regen: 3 } },
  desertSandals: { name: '사막 샌들', boss: 'queen', rarity: 'common', text: '이동 속도 +10%', mods: { speed: 0.1 } },
  sandCharm: { name: '모래 부적', boss: 'queen', rarity: 'common', text: '방어 +4', mods: { armor: 4 } },
  beetleArmor: { name: '풍뎅이 갑옷', boss: 'queen', rarity: 'rare', text: '방어 +6, 체력 +60', mods: { armor: 6, hp: 60 } },
  mirageCloak: { name: '신기루 망토', boss: 'queen', rarity: 'epic', text: '피해를 12% 확률로 피함', mods: { dodge: 0.12 } },
  hourglassCrown: { name: '모래시계 왕관', boss: 'queen', rarity: 'legend', text: '재사용 대기 -15%, 힘·지능·민첩 +4', mods: { cd: 0.15, str: 4, int: 4, agi: 4 } },
  clamShield: { name: '조개 방패', boss: 'deep', rarity: 'common', text: '방어 +3, 체력 +50', mods: { armor: 3, hp: 50 } },
  kelpBelt: { name: '해초 허리띠', boss: 'deep', rarity: 'common', text: '초당 마나 회복 +1.5', mods: { manaRegen: 1.5 } },
  inkDagger: { name: '먹물 단검', boss: 'deep', rarity: 'rare', text: '스킬 피해 +12%', mods: { dmg: 0.12 } },
  deepPearl: { name: '심해의 진주', boss: 'deep', rarity: 'epic', text: '초당 마나 회복 +4', mods: { manaRegen: 4 } },
  tidalTrident: { name: '해일의 삼지창', boss: 'deep', rarity: 'legend', text: '스킬 피해 +25%', mods: { dmg: 0.25 } },
} satisfies Record<string, EquipDef>;
export type EquipId = keyof typeof EQUIP;
