// 능력치 → 보스전에서 쓰는 값. 스킬 피해 = 기본 피해 + 계수 × 주 능력치 (설계 5.1)
import type { EquipMods, PlayerSpec, QSpec, SkillLevels, SkillSpec, Stats } from './types';
import type { CharDef, SkillDef } from '../data/characters';
import { STAT } from '../data/stats';
import { PLAYER } from '../data/player';
import { applyRunes } from './runes';
import { RUNE, RUNES, type LegendId, type RuneId } from '../data/runes';

export function statsOf(c: CharDef, level: number, alloc: Stats): Stats {
  const g = (k: keyof Stats) => c.base[k] + c.growth[k] * (level - 1) + alloc[k];
  return { str: g('str'), int: g('int'), agi: g('agi') };
}

/** 스킬 정의 + 레벨 → 최종 값. 배열은 레벨별 값, dmg = (base[레벨] + coef × 주 능력치) × (1 + 장비 dmg), 대기는 민첩·장비 cd 로 줄임. 레벨 0 이면 없음 */
function skillOf(c: CharDef, d: SkillDef, lv: number, s: Stats, m: EquipMods): SkillSpec | undefined {
  if (lv <= 0) return undefined;
  const o: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(d))
    if (k !== 'name' && k !== 'base' && k !== 'coef') o[k] = Array.isArray(v) ? v[lv - 1] : v;
  if (d.base) o.dmg = (d.base[lv - 1] + (d.coef ?? 0) * s[c.main]) * (1 + (m.dmg ?? 0));
  o.cd = (o.cd as number) / (1 + s.agi * STAT.cdPerAgi) * (1 - (m.cd ?? 0));
  return o as SkillSpec;
}

export type RuneSlots = Partial<Record<'q' | 'w' | 'e' | 'r', readonly (RuneId | null)[]>>;

/** s 는 장비 능력치까지 더한 값(run.runStats), m 은 장비의 나머지 효과, runes = 홈 (앞 칸부터, R 은 전설) */
export function specOf(c: CharDef, s: Stats, lv: SkillLevels, m: EquipMods = {}, runes: RuneSlots = {}): PlayerSpec {
  const q = skillOf(c, c.q, lv.q, s, m) as QSpec;
  const r0 = runes.r?.[0], legend = r0 && RUNES[r0]?.rarity === 'legend' ? r0 as LegendId : undefined;
  const rune = <T extends SkillSpec | undefined>(k: 'q' | 'w' | 'e', x: T): T => {
    const o = x && runes[k]?.some(Boolean) ? applyRunes(x, runes[k]!, k, c[k].cd as number, q.dmg) as T : x;
    if (!o || legend !== 'frenzy') return o;
    const f = { ...o, cd: Math.max(RUNE.frenzy.floor, o.cd * RUNE.frenzy.cd) } as SkillSpec; // 폭주: 쿨 바닥 40% 대신 0.5초
    if ('dmg' in f) f.dmg *= RUNE.frenzy.dmg;
    return f as T;
  };
  return {
    maxHp: STAT.hpBase + s.str * STAT.hpPerStr + (m.hp ?? 0), hpRegen: s.str * STAT.regenPerStr + (m.regen ?? 0),
    maxMana: STAT.manaBase + s.int * STAT.manaPerInt, manaRegen: STAT.manaRegenBase + s.int * STAT.manaRegenPerInt + (m.manaRegen ?? 0),
    armor: s.agi * STAT.armorPerAgi + (m.armor ?? 0), speed: PLAYER.speed * (1 + (m.speed ?? 0)),
    passive: c.passive, pullImmune: c.pullImmune, dodge: m.dodge || undefined, ...(legend ? { legend } : {}),
    q: rune('q', q), w: rune('w', skillOf(c, c.w, lv.w, s, m)), e: rune('e', skillOf(c, c.e, lv.e, s, m)), r: skillOf(c, c.r, lv.r, s, m),
  };
}

/** 받는 피해 배율: 방어가 커질수록 줄지만 0 이 되지는 않는다 */
export function armorFactor(a: number): number {
  const x = a * STAT.armorK;
  return 1 - x / (1 + x);
}
