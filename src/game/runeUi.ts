// 룬 그리기(갈래별 모양·색 + 기호 그림 + 등급 테두리), 바뀐 값 한 줄, 3택1 덮개 (설계 9단계 6.6절)
import Phaser from 'phaser';
import type { CharId, SkillMod } from '../core/types';
import { canSlot } from '../core/runes';
import { isCard, type Offer } from '../core/run';
import { runeKey } from './art';
import { CHARS } from '../data/characters';
import { CARDS, RUNES, type RuneCat, type RuneId } from '../data/runes';
import { COLOR, label, panel, veil } from './ui';

const CAT: Record<RuneCat, number> = { shape: 0x3a78b8, effect: 0xc0602a, res: 0x3f8a3f, link: 0x8a48b0, legend: 0x8a6a1a };
const EDGE = { common: 0xc9a35a, rare: 0x7cc4ff, legend: 0xff9a3a };
export const RARITY_NAME = { common: '일반', rare: '희귀', legend: '전설' };

/** 갈래별 모양: 모양 원, 효과 마름모, 자원 육각, 연계 네모, 전설 팔각 (n = 0 이면 원, k = 같은 크기로 보이게) */
const SHAPE: Record<RuneCat, { n: number; rot: number; k: number }> = {
  shape: { n: 0, rot: 0, k: 1 }, effect: { n: 4, rot: -Math.PI / 2, k: 1.18 }, res: { n: 6, rot: 0, k: 1.06 },
  link: { n: 4, rot: Math.PI / 4, k: 1.14 }, legend: { n: 8, rot: Math.PI / 8, k: 1.06 },
};
const pts = (x: number, y: number, r: number, c: typeof SHAPE[RuneCat]) =>
  Array.from({ length: c.n }, (_, i) => new Phaser.Math.Vector2(x + Math.cos(c.rot + (i * 2 * Math.PI) / c.n) * r * c.k, y + Math.sin(c.rot + (i * 2 * Math.PI) / c.n) * r * c.k));
const fillShape = (g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, cat: RuneCat) =>
  SHAPE[cat].n ? g.fillPoints(pts(x, y, r, SHAPE[cat]), true) : g.fillCircle(x, y, r);

/** 룬 바탕 (가운데 x, y, 반지름 r). 기호는 따로(runeMark) */
export function drawRune(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, id: RuneId, alpha = 1) {
  const d = RUNES[id], c = SHAPE[d.cat];
  fillShape(g.fillStyle(0x000000, 0.5 * alpha), x + 2, y + 3, r, d.cat);
  fillShape(g.fillStyle(CAT[d.cat], alpha), x, y, r, d.cat);
  g.fillStyle(0xffffff, 0.18 * alpha).fillCircle(x - r * 0.25, y - r * 0.3, r * 0.45).lineStyle(Math.max(2, r / 9), EDGE[d.rarity], alpha);
  if (c.n) g.strokePoints(pts(x, y, r, c), true); else g.strokeCircle(x, y, r);
}

/** 룬 기호 자리 하나: 그림이 있으면 그림, 없으면 이름 첫 글자. set() 이면 숨김 */
export function runeMark(scene: Phaser.Scene, x: number, y: number, d: number, depth: number) {
  const img = scene.add.image(x, y, '__DEFAULT').setDisplaySize(d, d).setScrollFactor(0).setDepth(depth).setVisible(false);
  const txt = label(scene, x, y, '', Math.round(d * 0.75), '#ffffff').setOrigin(0.5).setDepth(depth);
  return {
    objs: [img, txt],
    set(id?: RuneId, alpha = 1) {
      const pic = !!id && scene.textures.exists(runeKey(id));
      if (pic) img.setTexture(runeKey(id)).setDisplaySize(d, d);
      img.setVisible(pic).setAlpha(alpha);
      txt.setText(id && !pic ? RUNES[id].name[0] : '').setAlpha(alpha);
    },
  };
}
export type RuneMark = ReturnType<typeof runeMark>;

/** 룬 행동 한 줄: "+1발 · 반복 60%" */
export function modLine(m?: SkillMod): string {
  if (!m) return '';
  const pct = (x: number) => `${Math.round(x * 100)}%`, out: string[] = [];
  if (m.extra) out.push(`+${m.extra}발`);
  if (m.repeat) out.push(`반복 ${pct(m.repeat)}`);
  if (m.echo) out.push(`메아리 ${pct(m.echo)}`);
  if (m.trail) out.push(`잔상 ${pct(m.trail)}`);
  if (m.quake) out.push(`충격 ${pct(m.quake)}`);
  if (m.burn) out.push(`화상 ${pct(m.burn)}`);
  if (m.bolt) out.push(`낙뢰 ${pct(m.bolt)}`);
  if (m.blast) out.push(`폭발 ${pct(m.blast)}`);
  if (m.gauge) out.push(`게이지 ×${m.gauge.toFixed(2)}`);
  if (m.link) out.push('Q 초기화');
  if (m.ret) out.push(`귀환 ${pct(m.ret)}`);
  if (m.frost) out.push(`서리 ${m.frost.toFixed(1)}초`);
  if (m.exec) out.push(`처형 +${pct(m.exec)}`);
  if (m.riposte) out.push(`카운터 +${pct(m.riposte)}`);
  if (m.leech) out.push(`흡혈 ${(m.leech * 100).toFixed(1)}%`);
  if (m.siphon) out.push(`마나 +${m.siphon.toFixed(1)}`);
  if (m.charges) out.push(`충전 ${m.charges}`);
  if (m.blood) out.push(`체력 -${pct(m.blood)}`);
  if (m.amp) out.push(`증폭 +${pct(m.amp)}`);
  return out.join(' · ');
}

/** 이 캐릭터에서 룬을 낄 수 있는 스킬 이름: "Q 관통 화살 · E 뒤로 뛰며 쏘기", 전설은 "R 칸 (판 전체)" */
export const fitsText = (char: CharId, id: RuneId) => RUNES[id].rarity === 'legend' ? 'R 칸 (판 전체)'
  : (['q', 'w', 'e'] as const).filter(k => canSlot(id, CHARS[char][k], k)).map(k => `${k.toUpperCase()} ${CHARS[char][k].name}`).join(' · ');

/** 3택1 덮개: 화면을 막고 카드 셋(룬 또는 판 카드), 누르면 onPick(i) 하고 사라짐 */
export function offerOverlay(scene: Phaser.Scene, char: CharId, ids: Offer[], nth: number, total: number, onPick: (i: number) => void) {
  const objs: Phaser.GameObjects.GameObject[] = [];
  const add = <T extends Phaser.GameObjects.GameObject>(o: T) => { objs.push(o); return o; };
  add(veil(scene, 0.72, 300).setInteractive()); // 아래를 막음
  add(label(scene, 640, 96, `룬 고르기  ${nth} / ${total}`, 40).setOrigin(0.5).setDepth(302));
  add(label(scene, 640, 142, '하나를 고릅니다. 룬은 가방으로, 정비의 룬 칸에서 스킬에 끼웁니다', 18, COLOR.muted).setOrigin(0.5).setDepth(302));
  const g = add(scene.add.graphics().setScrollFactor(0).setDepth(302)); // 카드 틀(301) 위
  ids.forEach((id, i) => {
    const cx = 340 + i * 300, top = 190, card = isCard(id);
    const d = card ? { name: CARDS[id].name, text: CARDS[id].text } : RUNES[id];
    add(panel(scene, cx - 130, top, 260, 380).setDepth(301));
    g.lineStyle(3, card ? 0xf2cf6e : EDGE[RUNES[id].rarity], 1).strokeRect(cx - 130, top, 260, 380);
    if (card) { // 판 카드: 금빛 원 + 첫 글자
      g.fillStyle(0x6a4a12, 1).fillCircle(cx, top + 80, 48).lineStyle(4, 0xf2cf6e, 1).strokeCircle(cx, top + 80, 48);
      add(label(scene, cx, top + 80, d.name[0], 40, '#ffffff').setOrigin(0.5).setDepth(303));
    } else {
      drawRune(g, cx, top + 80, 48, id);
      const m = runeMark(scene, cx, top + 80, 62, 303);
      m.set(id);
      for (const o of m.objs) add(o);
    }
    const sub = card ? '판 카드' : RARITY_NAME[RUNES[id].rarity];
    const subColor = card ? COLOR.gold : RUNES[id].rarity === 'common' ? COLOR.muted : RUNES[id].rarity === 'rare' ? '#7cc4ff' : '#ff9a3a';
    add(label(scene, cx, top + 160, d.name, 30).setOrigin(0.5).setDepth(302));
    add(label(scene, cx, top + 196, sub, 17, subColor).setOrigin(0.5).setDepth(302));
    add(label(scene, cx, top + 250, d.text, 18).setOrigin(0.5).setAlign('center').setWordWrapWidth(230).setDepth(302));
    if (!card) add(label(scene, cx, top + 330, fitsText(char, id), 14, COLOR.muted).setOrigin(0.5).setAlign('center').setWordWrapWidth(230).setDepth(302));
    add(scene.add.zone(cx - 130, top, 260, 380).setOrigin(0).setScrollFactor(0).setDepth(303).setInteractive()
      .on('pointerdown', () => { for (const o of objs) o.destroy(); onPick(i); }));
  });
}
