// 멀티 한 판 동안 장면 사이에 들고 다니는 것: 연결, 고른 캐릭터·난이도, 내 판, 캠프 준비 (방장이 모음)
import type { CharId, Difficulty, RunState } from '../core/types';
import type { Net } from './room';

export interface Ready { stage: number; out: boolean }

export class Session {
  picks = new Map<number, CharId>();
  diff: Difficulty = 'hard';
  run?: RunState;
  ready = new Map<number, Ready>();
  constructor(public net: Net) {}
}

/** 방장: 지금 방에 있는 사람(present)이 모두 준비했으면 싸움(구경 빼고 아무나의 스테이지), 모두 구경이면 판 끝 */
export function campDecision(present: number[], ready: Map<number, Ready>): 'wait' | { fight: number } | 'over' {
  const rs = present.map(s => ready.get(s));
  if (rs.some(r => !r)) return 'wait';
  const fighter = rs.find(r => !r!.out);
  return fighter ? { fight: fighter.stage } : 'over';
}
