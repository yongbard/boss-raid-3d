// 캐릭터 3 (설계 5.4, 16절, 6a 재구성 docs/2026-12-10-phase6a-design.md 5절). Q 기본(마나), W·E·R 중 보조 1 + 공격 2, 패시브 1. base·growth 는 힘/지능/민첩
// 스킬 수치에서 배열은 스킬 레벨별 값(Q·W·E 5칸, R 3칸), 숫자는 모든 레벨 같은 값. base 는 기본 피해, coef 는 주 능력치 계수
import type { CharId, Passive, SkillSpec, StatKey, Stats } from '../core/types';

export interface SkillDef {
  name: string; kind: SkillSpec['kind']; base?: number[]; coef?: number;
  [param: string]: string | number | boolean | number[] | undefined;
}
export interface CharDef {
  id: CharId; name: string; main: StatKey; base: Stats; growth: Stats;
  q: SkillDef; w: SkillDef; e: SkillDef; r: SkillDef;
  passive: Passive; passiveText: string; pullImmune?: boolean;
}

export const CHARS: Record<CharId, CharDef> = {
  guard: {
    id: 'guard', name: '강철 수문장', main: 'str',
    base: { str: 24, int: 10, agi: 12 }, growth: { str: 2.2, int: 1.0, agi: 1.2 },
    q: { name: '방패 강타', kind: 'wave', base: [96, 144, 192, 240, 288], coef: 2.4, len: 130, w: 160, cd: 2.0, mana: 12 },
    w: { name: '방패 돌진', kind: 'dash', base: [105, 135, 165, 195, 225], coef: 1.5, dist: 220, speed: 900, stun: 0.5, cd: 12, mana: 20 },
    e: { name: '대지 가르기', kind: 'wave', base: [225, 300, 375, 450, 525], coef: 3.75, len: 600, w: 90, cd: 13.5, mana: 35 },
    r: { name: '심판의 일격', kind: 'leap', base: [400, 650, 900], coef: 4, range: 450, r: 180, stun: 1.5, speed: 1200, cd: 45, mana: 80 },
    passive: { kind: 'tough', mul: 0.9 }, passiveText: '강철 피부: 받는 피해 -10%, 끌어당김 면역', pullImmune: true,
  },
  astro: {
    id: 'astro', name: '별빛 점성술사', main: 'int',
    base: { str: 12, int: 18, agi: 10 }, growth: { str: 1.4, int: 3.6, agi: 1.0 },
    q: { name: '별똥 화살', kind: 'shot', base: [36, 60, 84, 108, 132], coef: 5.76, cd: 1.5, mana: 12, range: 450, speed: 600, pierce: false },
    w: { name: '성좌', kind: 'zone', shape: 'tri', size: 130, base: [30, 45, 60, 75, 90], coef: 0.9, time: 3, tick: 0.5, range: 650, cd: 13.5, mana: 40 },
    e: { name: '별걸음', kind: 'blink', dist: 220, time: 0.5, cd: 8, mana: 25 },
    r: { name: '유성우', kind: 'meteors', count: 10, over: 2.5, spread: 220, r: 90, base: [80, 120, 160], coef: 2.0, range: 650, cd: 60, mana: 100 },
    passive: { kind: 'stack', per: 0.1, max: 5, keep: 6 }, passiveText: 'W·E·R 을 쓸 때마다 스킬 피해 +10% (최대 5번, 6초)',
  },
  archer: {
    id: 'archer', name: '바람 궁수', main: 'agi',
    base: { str: 14, int: 12, agi: 18 }, growth: { str: 1.6, int: 1.4, agi: 2.8 },
    q: { name: '관통 화살', kind: 'shot', base: [60, 84, 108, 132, 156], coef: 3.6, cd: 1.4, mana: 11, range: 500, speed: 900, pierce: true },
    w: { name: '폭발 화살', kind: 'zone', shape: 'circle', size: 110, base: [180, 240, 300, 360, 420], coef: 3, time: 0.15, range: 650, cd: 10.5, mana: 30 },
    e: { name: '뒤로 뛰며 쏘기', kind: 'backshot', dist: 200, speed: 1000, arrows: 3, spread: 0.25, range: 700, base: [45, 67.5, 90, 112.5, 135], coef: 1.5, cd: 10.5, mana: 30 },
    r: { name: '폭풍 화살비', kind: 'zone', shape: 'circle', size: 200, base: [25, 35, 45], coef: 0.5, time: 3, tick: 0.25, range: 700, cd: 50, mana: 90 },
    passive: { kind: 'moveCd', mul: 0.8 }, passiveText: '움직이는 동안 Q 대기 20% 빨라짐',
  },
};
