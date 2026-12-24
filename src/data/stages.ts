// 첫 공개판 스테이지 3 (설계 16절). 보스마다 자기 체력이라 hpMul 은 1. 골드는 난이도 배율 전
import type { BossId } from '../core/bosses';

export const STAGES: readonly { boss: BossId; name: string; hpMul: number; gold: number; exp: number }[] = [
  { boss: 'mushroom', name: '버섯왕', hpMul: 1.0, gold: 200, exp: 250 },
  { boss: 'queen', name: '모래 여왕', hpMul: 1.0, gold: 300, exp: 450 },
  { boss: 'deep', name: '심해 군주', hpMul: 1.0, gold: 400, exp: 650 },
];

/** 레벨 lv 에서 다음 레벨까지 경험치. 스테이지마다 약 2레벨 (1 → 3 → 5 → 7) */
export const needExp = (lv: number) => 100 + 50 * (lv - 1);
