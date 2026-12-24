// 난이도 (설계 7절). bossHp 는 스테이지 배율과 곱한다. finale = 3구간에 패턴 8 사용, overlap·enrage = expert 겹치기·분노 (설계 7절), drop = 희귀 이상 드랍 무게 배율
import type { Difficulty, Mods } from '../core/types';

export const DIFFICULTY: Record<Difficulty, Mods & { name: string; gold: number; drop: number }> = {
  easy: { name: '쉬움', bossHp: 0.7, bossDmg: 0.6, warn: 1.5, finale: false, gold: 1.0, drop: 1 },
  hard: { name: '보통', bossHp: 1.0, bossDmg: 1.0, warn: 1.0, finale: true, overlap: 3, gold: 1.5, drop: 1.5 },
  expert: { name: '전문가', bossHp: 1.4, bossDmg: 1.5, warn: 0.75, finale: true, gold: 2.0, drop: 2, overlap: 2, enrage: { at: 240, perSec: 0.01 } },
};

export const HARD_MODS: Mods = { bossHp: 1, bossDmg: 1, warn: 1, finale: true };
