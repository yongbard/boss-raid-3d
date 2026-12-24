// 조작: 조이스틱(떠다님 = 왼쪽 절반 아무 곳, 고정 = 왼쪽 아래 한 곳. stick.ts), 오른쪽 아래 = Q·W·E·R 버튼, 그 위 = 아이템 4칸.
// 스킬 버튼은 놓을 때 한 번: 톡 = 가장 가까운 적, 끌기 = 실제조준이면 끈 쪽(바닥에 미리보기), 끌었다 버튼으로 돌아오면 취소 (drag.ts)
// PC 는 방향키 이동 + Q·스페이스·W·E·R(누를 때 한 번, 실제조준이면 마우스 쪽) + 1 ~ 4. W 가 위쪽 이동과 겹쳐서 WASD 는 쓰지 않는다
import Phaser from 'phaser';
import type { Aim, CastKey, PlayerInput, SkillKey, SkillSpec, Slot } from '../core/types';
import { isPoint, reach } from '../core/aim';
import { cancelled, dragAim } from './drag';
import { SHOP } from '../data/items';
import { aimMode, stickMode, uiAlpha } from './settings';
import { STICK_HOME, STICK_R, stickStart } from './stick';
import { label } from './ui';
import { itemKey } from './art';
import { stage } from '../view/stage';

const BTN = { x: 1280 - 140, y: 720 - 130, r: 70 };
const SKILL_BTN: Record<SkillKey, { x: number; y: number; r: number }> = {
  w: { x: 985, y: 640, r: 44 }, e: { x: 1015, y: 520, r: 44 }, r: { x: 1115, y: 455, r: 44 },
};
const SKILL_KEYS: SkillKey[] = ['w', 'e', 'r'];
const CAST_BTN: Record<CastKey, { x: number; y: number; r: number }> = { q: BTN, ...SKILL_BTN };
const HIT_R: Record<CastKey, number> = { q: 1.3, w: 1.15, e: 1.15, r: 1.15 }; // 버튼보다 조금 넓게 눌림
// 아래 가운데는 보스전 시작 때 내 캐릭터가 서는 곳이라 오른쪽 스킬 버튼 위에 둔다
const ITEM_BTN = [0, 1, 2, 3].map(i => ({ x: 1020 + 75 * i, y: 375, r: 30 }));

/** 스킬 버튼 그릴 때 필요한 것: 배웠는지, 남은 대기 비율 0 ~ 1, 마나 모자람 */
export type SkillView = { learned: boolean; cd: number; noMana: boolean };

export class Controls {
  private stickId = -1;
  private stickBase = { x: 0, y: 0 };
  private stick = { x: 0, y: 0 };
  private press?: { id: number; key: CastKey; x: number; y: number; dragged: boolean }; // 누르고 있는 스킬 버튼, x·y = 지금 손가락
  private item?: number;     // 다음 read() 한 번만 돌려줌
  private cast?: CastKey;    // 다음 read() 한 번만 돌려줌
  private aim?: Aim;
  private keys: Record<string, Phaser.Input.Keyboard.Key>;
  private gfx: Phaser.GameObjects.Graphics;
  private body!: Phaser.GameObjects.Image;
  private ghost!: Phaser.GameObjects.Image;
  private itemText: Phaser.GameObjects.Text[];
  private texts: Phaser.GameObjects.Text[] = [];
  private itemImg: Phaser.GameObjects.Image[];
  private blocked = false; // 일시정지 메뉴가 열려 있는 동안

  /** names: 버튼 안에 쓸 기술 이름 (Q 는 한 줄, W·E·R 은 띄어쓰기에서 두 줄). spec·me: 조준 거리·미리보기에 쓸 내 스킬과 내 자리, aimAt: 3D 바닥에 미리보기 (내 자리 기준, 없으면 지움) */
  constructor(private scene: Phaser.Scene, names: Record<CastKey, string>,
    private spec: (k: CastKey) => SkillSpec | undefined, private me: () => { x: number; y: number } | undefined,
    private aimAt: (s?: SkillSpec, x?: number, y?: number) => void) {
    this.keys = scene.input.keyboard!.addKeys('UP,DOWN,LEFT,RIGHT,SPACE,Q,W,E,R,ONE,TWO,THREE,FOUR') as Record<string, Phaser.Input.Keyboard.Key>;
    this.drawStatic(scene);
    this.gfx = scene.add.graphics().setScrollFactor(0).setDepth(100);
    const text = (x: number, y: number, s: string, size: number) => {
      const t = label(scene, x, y, s, size, '#ffffff').setOrigin(0.5).setDepth(101);
      this.texts.push(t);
      return t;
    };
    text(BTN.x, BTN.y, names.q, 20);
    text(BTN.x + BTN.r * 0.62, BTN.y + BTN.r * 0.62, 'Q', 17);
    for (const k of SKILL_KEYS) {
      const b = SKILL_BTN[k];
      text(b.x, b.y, names[k].replace(' ', '\n'), 15);
      text(b.x + b.r * 0.68, b.y + b.r * 0.68, k.toUpperCase(), 14);
    }
    this.itemImg = ITEM_BTN.map(b => scene.add.image(b.x, b.y, '__DEFAULT').setScrollFactor(0).setDepth(101).setVisible(false));
    this.itemText = ITEM_BTN.map(b => text(b.x, b.y, '', 18).setDepth(102)); // 개수는 그림 위
    ['ONE', 'TWO', 'THREE', 'FOUR'].forEach((k, i) => this.keys[k].on('down', () => { this.item = i; }));
    for (const [key, k] of [['Q', 'q'], ['SPACE', 'q'], ['W', 'w'], ['E', 'e'], ['R', 'r']] as [string, CastKey][])
      this.keys[key].on('down', () => { if (!this.blocked) { this.cast = k; this.aim = this.mouseAim(); } });
    this.setAlpha(uiAlpha()); // 고른 진하기. 버튼이 투기장을 가리지 않게

    // 버튼(일시정지·결과)을 누른 손가락은 조작으로 치지 않는다. 메뉴를 닫는 누름도 이 뒤에 와서 blocked 만으로는 못 막음
    scene.input.on('pointerdown', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (this.blocked || over.length) return;
      const it = ITEM_BTN.findIndex(b => Math.hypot(p.x - b.x, p.y - b.y) <= b.r * 1.2);
      const sk = (['q', ...SKILL_KEYS] as CastKey[]).find(k => Math.hypot(p.x - CAST_BTN[k].x, p.y - CAST_BTN[k].y) <= CAST_BTN[k].r * HIT_R[k]);
      if (it >= 0) this.item = it;
      else if (sk) { if (!this.press) this.press = { id: p.id, key: sk, x: p.x, y: p.y, dragged: false }; }
      else if (this.stickId < 0) {
        const base = stickStart(stickMode(), p.x, p.y);
        if (base) { this.stickId = p.id; this.stickBase = base; this.stick = { x: 0, y: 0 }; }
      }
    });
    scene.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      const pr = this.press;
      if (pr && p.id === pr.id) {
        pr.x = p.x; pr.y = p.y;
        if (dragAim(p.x - CAST_BTN[pr.key].x, p.y - CAST_BTN[pr.key].y, CAST_BTN[pr.key].r)) pr.dragged = true;
      }
      if (p.id !== this.stickId) return;
      const dx = p.x - this.stickBase.x, dy = p.y - this.stickBase.y, d = Math.hypot(dx, dy), k = d > STICK_R ? STICK_R / d : 1;
      this.stick = { x: (dx * k) / STICK_R, y: (dy * k) / STICK_R };
    });
    const up = (p: Phaser.Input.Pointer) => {
      if (p.id === this.stickId) { this.stickId = -1; this.stick = { x: 0, y: 0 }; }
      const pr = this.press;
      if (pr && p.id === pr.id) {
        this.press = undefined;
        const b = CAST_BTN[pr.key];
        if (!cancelled(p.x, p.y, b, pr.dragged)) { this.cast = pr.key; this.aim = this.dragTo(pr.key, p.x - b.x, p.y - b.y); }
      }
    };
    scene.input.on('pointerup', up);
    scene.input.on('pointerupoutside', up);
    // 전화·앱 전환이면 손을 뗀 신호가 안 올 수 있어서 모두 놓은 것으로 한다
    const release = () => this.releaseAll();
    scene.game.events.on(Phaser.Core.Events.HIDDEN, release);
    scene.game.events.on(Phaser.Core.Events.BLUR, release);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.game.events.off(Phaser.Core.Events.HIDDEN, release);
      scene.game.events.off(Phaser.Core.Events.BLUR, release);
    });
  }

  releaseAll() { this.stickId = -1; this.press = undefined; this.stick = { x: 0, y: 0 }; }

  /** 실제조준에서 끈 만큼의 겨눔 (내 자리 기준). 자동이거나 톡이면 없음 = 가장 가까운 적 */
  private dragTo(k: CastKey, dx: number, dy: number): Aim | undefined {
    const d = dragAim(dx, dy, CAST_BTN[k].r), s = this.spec(k);
    if (aimMode() !== 'manual' || !d || !s) return undefined;
    const len = isPoint(s) ? Math.max(1, d.k * reach(s)) : reach(s);
    return { x: d.x * len, y: d.y * len };
  }

  /** PC 실제조준: 마우스 자리 - 내 자리 */
  private mouseAim(): Aim | undefined {
    const m = this.me();
    if (aimMode() !== 'manual' || !m) return undefined;
    const ptr = this.scene.input.activePointer, wp = stage.toGround(ptr.x, ptr.y);
    return { x: wp.x - m.x, y: wp.y - m.y };
  }

  /** 버튼 진하기 (일시정지 메뉴에서 바꾸면 바로) */
  setAlpha(a: number) { for (const o of [this.body, this.ghost, this.gfx, ...this.texts, ...this.itemImg]) o.setAlpha(a); }

  /** 메뉴가 열려 있는 동안: 누름을 무시하고 read() 는 가만히 서 있기 */
  setBlocked(on: boolean) { this.blocked = on; if (on) this.releaseAll(); }

  read(id: number): PlayerInput {
    const k = this.keys;
    const kx = (k.RIGHT.isDown ? 1 : 0) - (k.LEFT.isDown ? 1 : 0);
    const ky = (k.DOWN.isDown ? 1 : 0) - (k.UP.isDown ? 1 : 0);
    const { item, cast, aim } = this;
    this.item = undefined; this.cast = undefined; this.aim = undefined;
    if (this.blocked) return { id, mx: 0, my: 0 };
    return { id, mx: kx || this.stick.x, my: ky || this.stick.y, cast, aim, item };
  }

  /** 바뀌지 않는 것(버튼 몸체·손 뗐을 때 조이스틱)은 그림으로 한 번 구워 둔다. Phaser 는 Graphics 를 매 프레임 다시 그려서 원·테두리를 그대로 두면 1.5ms 더 듦 (?perf=1, PC) */
  private drawStatic(scene: Phaser.Scene) {
    const bake = (key: string, x: number, y: number, w: number, h: number, draw: (g: Phaser.GameObjects.Graphics, ox: number, oy: number) => void) => {
      if (!scene.textures.exists(key)) {
        const g = scene.make.graphics({}, false);
        draw(g, -x, -y);
        g.generateTexture(key, w, h).destroy();
      }
      return scene.add.image(x, y, key).setOrigin(0).setScrollFactor(0).setDepth(100);
    };
    // 워크풍 동그라미: 어두운 바탕 + 밝은 안쪽 + 금테. Q 는 붉게
    this.body = bake('ui:controls', 930, 336, 350, 384, (g, ox, oy) => {
      const round = (b: { x: number; y: number; r: number }, out: number, inn: number) =>
        g.fillStyle(out, 0.9).fillCircle(b.x + ox, b.y + oy, b.r).fillStyle(inn, 0.9).fillCircle(b.x + ox, b.y + oy - b.r * 0.08, b.r * 0.78)
          .lineStyle(b.r > 40 ? 4 : 3, 0xc9a35a, 0.9).strokeCircle(b.x + ox, b.y + oy, b.r);
      round(BTN, 0x3a0d06, 0x8a2a1a);
      for (const k of SKILL_KEYS) round(SKILL_BTN[k], 0x1b130b, 0x4a3a28);
      for (const b of ITEM_BTN) round(b, 0x1b130b, 0x4a3a28);
    });
    // 손 뗐을 때도 기본 자리에 흐리게: 어디를 누르면 움직이는지
    const R = STICK_R + 4;
    this.ghost = bake('ui:stick', STICK_HOME.x - R, STICK_HOME.y - R, R * 2, R * 2, g =>
      g.fillStyle(0x000000, 0.1).fillCircle(R, R, STICK_R).lineStyle(3, 0xc9a35a, 0.3).strokeCircle(R, R, STICK_R)
        .fillStyle(0xc9a35a, 0.22).fillCircle(R, R, 36));
  }

  /** 대기는 어두운 부채꼴, 마나 부족은 파랗게, 안 배운 스킬·빈 아이템 칸은 어둡게 덮음. 끄는 중이면 바닥에 미리보기 */
  draw(items: Slot[], skills: Record<CastKey, SkillView>) {
    const g = this.gfx.clear();
    this.preview();
    this.ghost.setVisible(this.stickId < 0);
    if (this.stickId >= 0) {
      g.fillStyle(0xffffff, 0.12).fillCircle(this.stickBase.x, this.stickBase.y, STICK_R);
      g.fillStyle(0xffffff, 0.35).fillCircle(this.stickBase.x + this.stick.x * STICK_R, this.stickBase.y + this.stick.y * STICK_R, 36);
    }
    const pie = (b: { x: number; y: number; r: number }, left: number) => {
      if (left > 0) g.fillStyle(0x000000, 0.55).beginPath().moveTo(b.x, b.y)
        .arc(b.x, b.y, b.r, -Math.PI / 2, -Math.PI / 2 + left * Math.PI * 2).closePath().fillPath();
    };
    const dim = (b: { x: number; y: number; r: number }, a: number) => g.fillStyle(0x000000, a).fillCircle(b.x, b.y, b.r + 2);
    if (this.press) { const b = CAST_BTN[this.press.key]; g.fillStyle(0xffffff, 0.18).fillCircle(b.x, b.y, b.r); }
    for (const k of ['q', ...SKILL_KEYS] as CastKey[]) {
      const b = CAST_BTN[k], s = skills[k];
      if (!s.learned) dim(b, 0.6);
      else if (s.noMana) g.fillStyle(0x2a5ad0, 0.5).fillCircle(b.x, b.y, b.r);
      if (s.learned) pie(b, s.cd);
    }
    ITEM_BTN.forEach((b, i) => {
      const s = items[i];
      if (!s) dim(b, 0.5);
      const pic = !!s && this.scene.textures.exists(itemKey(s.id)); // 그림이 있으면 그림 + 오른쪽 아래 개수, 없으면 첫 글자
      if (pic) this.itemImg[i].setTexture(itemKey(s.id)).setDisplaySize(44, 44);
      this.itemImg[i].setVisible(pic);
      this.itemText[i].setText(pic ? `×${s.n}` : s ? `${SHOP[s.id].name[0]}\n×${s.n}` : `${i + 1}`).setFontSize(pic ? 15 : 18)
        .setPosition(b.x + (pic ? b.r * 0.55 : 0), b.y + (pic ? b.r * 0.62 : 0));
    });
  }

  /** 실제조준으로 끄는 동안: 3D 바닥에 닿는 데를 보임 (draw.ts aimMark) */
  private preview() {
    const pr = this.press, m = this.me();
    if (!pr || !pr.dragged || !m) { this.aimAt(); return; }
    const b = CAST_BTN[pr.key], aim = this.dragTo(pr.key, pr.x - b.x, pr.y - b.y), s = this.spec(pr.key);
    if (aim && s) this.aimAt(s, aim.x, aim.y); else this.aimAt();
  }
}
