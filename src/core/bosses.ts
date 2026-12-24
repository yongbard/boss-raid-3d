// 스테이지의 boss 이름 → 보스 만들기·생각·패턴 (STAGES 가 고름)
import type { Boss, World } from './types';
import { createMushroom, runPattern as mushroomPattern, thinkMushroom } from './mushroom';
import { createQueen, runQueen, thinkQueen } from './queen';
import { createDeep, runDeep, thinkDeep } from './deep';
import { MUSHROOM } from '../data/mushroom';
import { QUEEN } from '../data/queen';
import { DEEP } from '../data/deep';

export interface BossDef {
  name: string; gap: number;
  create: (w: World) => Boss[];
  think: (w: World, b: Boss) => void;
  runPattern: (w: World, b: Boss, n: number) => number;
  mechs: Record<number, string>; // 공략 패턴 번호 → 이름 (시작 알림)
}

export const BOSSES = {
  mushroom: { name: '버섯왕', gap: MUSHROOM.gap, create: createMushroom, think: thinkMushroom, runPattern: mushroomPattern, mechs: { 9: '포자 심장', 8: '숲의 분노' } },
  queen: { name: '모래 여왕', gap: QUEEN.gap, create: createQueen, think: thinkQueen, runPattern: runQueen, mechs: { 9: '모래 나선', 8: '매장' } },
  deep: { name: '심해 군주', gap: DEEP.gap, create: createDeep, think: thinkDeep, runPattern: runDeep, mechs: { 9: '회전 촉수', 10: '해일' } },
} satisfies Record<string, BossDef>;
export type BossId = keyof typeof BOSSES;
