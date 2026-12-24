// 모든 장면이 같이 쓰는 글자·버튼·틀·막대. 워크풍: 나무 틀, 금테, 명조 (설계 docs/2026-12-10-ui-design.md 4.1)
import Phaser from 'phaser';

export const FONT = "'Gowun Batang', serif";
export const COLOR = { gold: '#f2d98c', muted: '#b9a678', warn: '#ff8a70', heart: '#ff6b5a', dark: '#2a1606' };
export type BtnKind = 'wood' | 'gold' | 'red';

const KIND: Record<BtnKind, { top: number; bottom: number; edge: number; text: string }> = {
  wood: { top: 0x5c4a36, bottom: 0x2a1e12, edge: 0xc9a35a, text: COLOR.gold },
  gold: { top: 0xf2cf6e, bottom: 0xa8741e, edge: 0xfbe7a8, text: COLOR.dark },
  red: { top: 0x8a2a1a, bottom: 0x3a0d06, edge: 0xd0805a, text: '#ffd8c8' },
};
const MIN_H = 56; // 폰에서 손가락으로 누를 수 있는 가장 작은 높이 (게임 좌표)

const style = (size: number, color: string, align = 'left'): Phaser.Types.GameObjects.Text.TextStyle =>
  ({ fontFamily: FONT, fontSize: `${size}px`, color, align });

/** 글자 버튼. 크기는 글자 + 여백(opts 로 고정 가능), 높이는 MIN_H 이상. 누르는 순간(pointerdown) onClick */
export class Btn extends Phaser.GameObjects.Container {
  private bg: Phaser.GameObjects.Graphics;
  private text: Phaser.GameObjects.Text;
  private enabled = true;

  constructor(scene: Phaser.Scene, x: number, y: number, text: string, onClick: () => void,
    size: number, private kind: BtnKind, private opts: { w?: number; h?: number }) {
    super(scene, x, y);
    this.bg = scene.add.graphics();
    this.text = scene.add.text(0, 0, text, style(size, KIND[kind].text, 'center')).setOrigin(0.5);
    this.add([this.bg, this.text]);
    scene.add.existing(this);
    this.setScrollFactor(0).setDepth(201);
    this.layout();
    this.on('pointerdown', () => {
      if (!this.enabled) return;
      scene.tweens.add({ targets: this, scale: 0.94, duration: 60, yoyo: true });
      onClick();
    });
  }

  setText(s: string): this { this.text.setText(s); this.layout(); return this; }
  setKind(k: BtnKind): this { if (k !== this.kind) { this.kind = k; this.layout(); } return this; }
  setEnabled(on: boolean): this { this.enabled = on; return this; }

  private layout() {
    const k = KIND[this.kind];
    const w = this.opts.w ?? Math.ceil(this.text.width) + 36, h = Math.max(MIN_H, this.opts.h ?? Math.ceil(this.text.height) + 20);
    this.text.setColor(k.text);
    this.bg.clear()
      .fillStyle(0x000000, 0.5).fillRect(-w / 2 + 2, -h / 2 + 4, w, h)
      .fillGradientStyle(k.top, k.top, k.bottom, k.bottom, 1).fillRect(-w / 2, -h / 2, w, h)
      .lineStyle(3, k.edge, 1).strokeRect(-w / 2, -h / 2, w, h);
    this.setSize(w, h);
    if (!this.input) this.setInteractive({ useHandCursor: true });
    else (this.input.hitArea as Phaser.Geom.Rectangle).setSize(w, h);
  }
}

export const button = (scene: Phaser.Scene, x: number, y: number, text: string, onClick: () => void,
  size = 26, kind: BtnKind = 'wood', opts: { w?: number; h?: number } = {}) => new Btn(scene, x, y, text, onClick, size, kind, opts);

export const label = (scene: Phaser.Scene, x: number, y: number, text: string, size = 24, color = COLOR.gold) =>
  scene.add.text(x, y, text, style(size, color)).setShadow(0, 2, '#000000', 3, false, true).setScrollFactor(0).setDepth(201);

/** 틀 (왼쪽 위 기준): 나무 바탕 + 금테 + 안쪽 어두운 줄 + 그림자 */
export function panel(scene: Phaser.Scene, x: number, y: number, w: number, h: number): Phaser.GameObjects.Graphics {
  return scene.add.graphics().setScrollFactor(0).setDepth(200)
    .fillStyle(0x000000, 0.55).fillRect(x + 3, y + 5, w, h)
    .fillGradientStyle(0x3b2b19, 0x3b2b19, 0x1d140b, 0x1d140b, 1).fillRect(x, y, w, h)
    .lineStyle(2, 0x120c06, 1).strokeRect(x + 3, y + 3, w - 6, h - 6)
    .lineStyle(3, 0xb48c4c, 1).strokeRect(x, y, w, h);
}

/** 틀 있는 막대 (체력·마나·경험). frac 0 ~ 1, 위 → 아래 색 */
export function bar(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, frac: number, top: number, bottom: number): void {
  const f = Phaser.Math.Clamp(frac, 0, 1);
  g.fillStyle(0x1a0f08, 1).fillRect(x, y, w, h);
  if (f > 0) g.fillGradientStyle(top, top, bottom, bottom, 1).fillRect(x + 2, y + 2, (w - 4) * f, h - 4);
  g.lineStyle(2, 0xb48c4c, 1).strokeRect(x, y, w, h);
}

let veilNow: unknown;
/** 화면 전체 어둡게. 캔버스 밖 여백(3D 가 이어지는 곳)도 같은 진하기로 */
export function veil(scene: Phaser.Scene, alpha: number, depth: number) {
  const r = scene.add.rectangle(640, 360, 1280, 720, 0x000000, alpha).setScrollFactor(0).setDepth(depth), css = scene.game.canvas.style;
  veilNow = r; css.boxShadow = `0 0 0 100vmax rgba(0,0,0,${alpha})`;
  r.once('destroy', () => { if (veilNow === r) css.boxShadow = ''; });
  return r;
}
