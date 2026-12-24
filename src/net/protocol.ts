// 방 메시지 (계획 docs/2026-12-09-phase3a-plan.md "메시지"). 서버는 t 와 from 만 본다
import type { CharId, Difficulty } from '../core/types';
import type { HostSnap, PeerState } from '../core/sync';

export type Why = 'taken' | 'none' | 'full' | 'started' | 'bad' | 'conn';
export type ServerMsg =
  | { t: 'welcome'; seat: number; host: boolean; seats: number[] }
  | { t: 'error'; why: Why }
  | { t: 'join'; seat: number }
  | { t: 'leave'; seat: number }
  | { t: 'closed' }  // 방장이 나가서 방이 닫힘
  | { t: 'lost' };   // 이 폰에서만: 연결이 끊김
export type Picks = Record<number, CharId>;
export type PeerMsg =
  | { t: 'pick'; char: CharId }
  | { t: 'lobby'; diff: Difficulty; picks: Picks }
  | { t: 'begin'; seed: number; diff: Difficulty; picks: Picks }
  | { t: 'ready'; stage: number; out: boolean }
  | { t: 'fight'; stage: number; seed: number; fighters: number[] } // fighters 순서 = World 의 사람 번호
  | { t: 'tick'; me?: PeerState; snap?: HostSnap }
  | { t: 'end'; win: boolean }
  | { t: 'over' };
export type Relayed<T> = T & { from: number };
export type InMsg = ServerMsg | Relayed<PeerMsg>;

/** 빌드 변수가 없으면(개발) 지금 주소의 호스트 8787 (같은 와이파이 폰도 됨) */
export const SERVER_URL: string = import.meta.env.VITE_SERVER_URL || `ws://${location.hostname}:8787`;
