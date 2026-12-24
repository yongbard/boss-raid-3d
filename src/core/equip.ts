// 장비: 드랍 굴리기, 얻기(겹침·가득은 골드), 팔기, 효과 합 (설계 8.1, docs/2026-12-09-phase2d-plan.md)
import type { Difficulty, EquipMods, RunState } from './types';
import type { BossId } from './bosses';
import { makeRng } from './rng';
import { DROP, EQUIP, RARITY, type EquipId } from '../data/equip';
import { DIFFICULTY } from '../data/difficulty';
import { RUN } from '../data/items';

const IDS = Object.keys(EQUIP) as EquipId[];

/** 그 보스 표에서 1개, DROP.second 확률로 1개 더. 희귀 이상은 × 난이도 drop, 전설은 expert 만 */
export function rollDrops(boss: BossId, diff: Difficulty, seed: number): EquipId[] {
  const rng = makeRng(seed), mul = DIFFICULTY[diff].drop;
  const table = IDS.filter(i => EQUIP[i].boss === boss && (EQUIP[i].rarity !== 'legend' || diff === 'expert'))
    .map(id => ({ id, w: RARITY[EQUIP[id].rarity].weight * (EQUIP[id].rarity === 'common' ? 1 : mul) }));
  const total = table.reduce((s, e) => s + e.w, 0);
  const one = (): EquipId => {
    let x = rng() * total;
    for (const e of table) if ((x -= e.w) < 0) return e.id;
    return table[table.length - 1].id;
  };
  const out = [one()];
  if (rng() < DROP.second) out.push(one());
  return out;
}

const sellPrice = (id: EquipId) => RARITY[EQUIP[id].rarity].sell;

/** 장비에 넣는다. 이미 있거나 칸이 차면 판매 가격만큼 골드. 받은 골드를 돌려줌 */
export function addDrops(r: RunState, ids: EquipId[]): number {
  let gold = 0;
  for (const id of ids)
    if (r.equip.includes(id) || r.equip.length >= RUN.equipSlots) gold += sellPrice(id);
    else r.equip.push(id);
  r.gold += gold;
  return gold;
}

export function sellEquip(r: RunState, i: number): boolean {
  const id = r.equip[i];
  if (!id) return false;
  r.gold += sellPrice(id);
  r.equip.splice(i, 1);
  return true;
}

/** 가진 장비 효과를 모두 더함 */
export function equipMods(ids: EquipId[]): Required<EquipMods> {
  const m: Required<EquipMods> = { str: 0, int: 0, agi: 0, hp: 0, armor: 0, speed: 0, regen: 0, manaRegen: 0, dmg: 0, cd: 0, dodge: 0 };
  for (const id of ids) for (const [k, v] of Object.entries(EQUIP[id].mods)) m[k as keyof EquipMods] += v;
  return m;
}
