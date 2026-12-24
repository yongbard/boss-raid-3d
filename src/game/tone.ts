// 장판 색 규칙 (Phaser 없음, 시험): 위험은 빨강, 즉사 진홍, 조작 장판은 종류마다, 안전 초록, 내 스킬 청록. 보스 색은 연출에만(fx.ts THEME)
import type { Hazard } from '../core/types';
import { HIT } from '../data/hit';

export type Tone = 'danger' | 'lethal' | 'slow' | 'pull' | 'water' | 'wind' | 'ink' | 'safe' | 'mine';

export const TONE: Record<Tone, number> = {
  danger: 0xff4a2a, lethal: 0xc01018, slow: 0xa060ff, pull: 0xd08a30, water: 0x30a0e0, wind: 0xe8dca0, ink: 0x6a5aff, safe: 0x50ff90, mine: 0x40c8ff,
};
export const LETHAL_BLINK = 0xff2020; // 즉사 깜빡임 (0.15초마다 TONE.lethal 과 번갈아)

/** water = 끌림 장판을 물색으로 (심해 군주) */
export function toneOf(h: Hazard, water: boolean): Tone {
  if (h.dmg >= HIT.lethal) return 'lethal';
  if (h.shape.k === 'safe') return 'safe';
  if (h.byPlayer) return 'mine';
  if (h.ink) return 'ink';
  if (h.pull) return water ? 'water' : 'pull';
  if (h.chase) return 'wind';
  if (h.slow) return 'slow';
  return 'danger';
}

/** 효과 그림 이름 (src/public/art/fx/{이름}.svg, 텍스처 키 'fx_' + 이름) */
export const FX_ART = ['tele_circle', 'tele_fill', 'tele_rect', 'arrows', 'rune', 'crack', 'skull', 'ring',
  'slash', 'fissure', 'shock', 'spark', 'streak',
  'root', 'blob', 'puddle', 'pillar', 'shard', 'tentacle', 'bolt', 'wave'] as const;
