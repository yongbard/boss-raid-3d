import type { PlayerSpec } from '../core/types';

// 1단계 캐릭터: 바람 궁수 기본 공격만 (설계 5.4 #9)
export const PLAYER = {
  hp: 500,
  r: 20,
  speed: 260,        // 초당 (6a: 220 → 260)
  knock: 50,         // 맞으면 밀려나는 거리
  knockSpeed: 700,
  shotEvery: 0.33,   // 초
  shotSpeed: 700,
  shotDmg: 20,
  range: 600,
  invuln: 0.5,       // 맞은 뒤 무적(초)
  startY: 400,
  spacing: 60,       // 시작할 때 사람 사이 간격
};

// 1단계 값으로 만든 기본 능력 (시험·perf 용, 판 없이 투기장을 열 때)
export const DEFAULT_SPEC: PlayerSpec = {
  maxHp: PLAYER.hp, hpRegen: 0, maxMana: 0, manaRegen: 0, armor: 0, speed: PLAYER.speed, passive: { kind: 'none' },
  q: { kind: 'shot', dmg: PLAYER.shotDmg, cd: PLAYER.shotEvery, mana: 0, range: PLAYER.range, speed: PLAYER.shotSpeed, pierce: false },
};
