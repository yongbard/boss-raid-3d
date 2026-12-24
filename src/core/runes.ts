// 룬 규칙: 태그, 낄 수 있는지, 홈의 룬을 스킬 값에 (설계 9단계 6절). 행동은 mod 로 달고 world.ts 가 처리
import type { SkillMod, SkillSpec } from './types';
import { RUNE, RUNES, type RuneId, type Tag } from '../data/runes';

export type RuneKey = 'q' | 'w' | 'e' | 'r';

/** 스킬 종류 → 태그 (틱 장판이면 지속) */
export function skillTags(s: { kind: string; tick?: unknown }): Tag[] {
  switch (s.kind) {
    case 'shot': return ['proj', 'atk'];
    case 'backshot': return ['proj', 'move', 'atk'];
    case 'wave': return ['area', 'atk'];
    case 'dash': return ['move', 'atk', 'stun'];
    case 'leap': return ['move', 'area', 'atk', 'stun'];
    case 'blink': return ['move'];
    case 'zone': return s.tick ? ['area', 'dot', 'atk'] : ['area', 'atk'];
    case 'meteors': return ['area', 'atk'];
    default: return [];
  }
}

export function canSlot(id: RuneId, s: { kind: string; tick?: unknown }, key: RuneKey): boolean {
  const d = RUNES[id], t = skillTags(s);
  if ((d.rarity === 'legend') !== (key === 'r')) return false; // R 칸은 전설만, 전설은 R 칸만
  if (key === 'r') return true;
  if (d.notQ && key === 'q') return false;
  if (d.not?.some(x => t.includes(x))) return false;
  return d.tags.includes('all') || d.tags.some(x => t.includes(x));
}

const SIZE: Partial<Record<SkillSpec['kind'], string>> = { wave: 'w', zone: 'size', leap: 'r', meteors: 'r' };
const DIST: Partial<Record<SkillSpec['kind'], string>> = { dash: 'dist', backshot: 'dist', blink: 'dist', leap: 'range' }; // 먼 걸음

/** 홈의 룬(앞 칸부터)을 적용한 새 스킬 값. 같은 룬 둘째·못 끼는 룬은 무시. baseCd = 데이터 쿨(쿨 바닥 기준), qDmg = 피해 없는 스킬의 기준 피해 */
export function applyRunes(s: SkillSpec, ids: readonly (RuneId | null)[], key: RuneKey, baseCd: number, qDmg: number): SkillSpec {
  const o = { ...s } as Record<string, number> & SkillSpec, mod: SkillMod = {};
  const sizeKey = SIZE[s.kind], base = 'dmg' in s ? s.dmg : qDmg;
  const mulDmg = (m: number) => { if ('dmg' in o) o.dmg *= m; };
  const mulSize = (m: number) => { if (sizeKey) o[sizeKey] *= m; };
  const mul = (k: string | undefined, m: number) => { if (k && k in o) o[k] *= m; };
  const seen = new Set<RuneId>();
  ids.forEach((id, i) => {
    if (!id || seen.has(id) || !(id in RUNES) || !canSlot(id, s, key)) return;
    seen.add(id);
    const d = RUNES[id], g = (d.good ?? 0) * (RUNE.slotMul[i] ?? RUNE.slotMul[RUNE.slotMul.length - 1]);
    switch (id) {
      case 'fork': case 'multi': mod.extra = (mod.extra ?? 0) + d.n!; mulDmg(d.cost!); break;
      case 'repeat': mod.repeat = g; break;
      case 'echo': mod.echo = g; break;
      case 'focus': mulSize(d.cost!); mulDmg(1 + g); break;
      case 'spread': mulSize(1 + g); mulDmg(d.cost!); break;
      case 'trail': mod.trail = g; mod.base = base; break;
      case 'quake': mod.quake = g; mod.base = base; break;
      case 'burn': mod.burn = g; break;
      case 'bolt': mod.bolt = g; break;
      case 'blast': mod.blast = g; break;
      case 'crush': mod.gauge = 1 + g; mulDmg(d.cost!); break;
      case 'thrift': o.mana *= 1 - g; break;
      case 'haste': o.cd *= 1 - g; mulDmg(d.cost!); break;
      case 'link': mod.link = true; break;
      case 'swift': mul('speed', 1 + g); mul('range', RUNE.swiftRange); break;
      case 'heavy': mul('speed', d.cost!); mulDmg(1 + g); break;
      case 'boomer': mod.ret = g; break;
      case 'linger': mul('time', 1 + g); break;
      case 'quick': mul('tick', 1 - g); break;
      case 'stride': mul(DIST[s.kind], 1 + g); break;
      case 'frost': mod.frost = g; break;
      case 'exec': mod.exec = g; break;
      case 'daze': mul('stun', 1 + g); break;
      case 'riposte': mod.riposte = g; break;
      case 'leech': mod.leech = g; break;
      case 'siphon': mod.siphon = g; break;
      case 'charge': mod.charges = d.n; break;
      case 'blood': mod.blood = d.cost; mulDmg(1 + g); break;
      case 'amp': mod.amp = g; break;
    }
  });
  o.cd = Math.max(o.cd, baseCd * RUNE.cdFloor);
  if (Object.keys(mod).length) o.mod = mod;
  return o;
}
