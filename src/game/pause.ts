// 일시정지: 오른쪽 위 버튼(PC 는 Esc) → 계속하기 / 버튼 진하기 / 조이스틱 / 조준 / 나가기. 전투·정비가 같이 씀 (설계 4.3)
// 게임을 멈추는 것은 부르는 장면이 onToggle 로 한다 (같이 하기는 멈추지 않음)
import Phaser from 'phaser';
import { aimMode, nextUiAlpha, prevUiAlpha, setAimMode, setStickMode, setVibeOn, stickMode, uiAlpha, vibeOn, type AimMode, type StickMode } from './settings';
import { button, COLOR, label, panel, veil } from './ui';

const D = 400; // 결과 화면(200), 연결 끊김(300) 보다 위

export interface PauseOpts {
  shared: boolean;           // 같이 하기: "멈추지 않습니다" 안내
  confirm: string | null;    // 나가기 전에 물을 글. null 이면 바로 나감
  onExit: () => void;
  onToggle?: (open: boolean) => void;
  onAlpha?: (a: number) => void;
}

export class PauseMenu {
  isOpen = false;
  private corner: Phaser.GameObjects.GameObject;
  private menu: Phaser.GameObjects.GameObject[] = [];
  private ask: Phaser.GameObjects.GameObject[] = [];
  private esc = () => (this.isOpen ? this.close() : this.open());

  constructor(private scene: Phaser.Scene, private opts: PauseOpts) {
    const b = button(scene, 1236, 44, '', () => this.open(), 26, 'wood', { w: 64, h: 64 }).setDepth(D - 1);
    b.add(scene.add.graphics().fillStyle(0xf2d98c, 1).fillRect(-11, -14, 8, 28).fillRect(3, -14, 8, 28)); // ❚❚ (글꼴에 없음)
    this.corner = b;
    scene.input.keyboard?.on('keydown-ESC', this.esc);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.input.keyboard?.off('keydown-ESC', this.esc));
  }

  open() {
    if (this.isOpen) return;
    this.isOpen = true;
    const s = this.scene, m = this.menu;
    // 덮개가 아래 장면 버튼으로 가는 누름을 막는다 (맨 위 하나만 누름을 받음)
    m.push(veil(s, 0.6, D).setInteractive());
    m.push(panel(s, 400, 90, 480, 540).setDepth(D));
    m.push(label(s, 640, 140, '일시정지', 40).setOrigin(0.5).setDepth(D + 1));
    if (this.opts.shared) m.push(label(s, 640, 182, '같이 하기 중에는 게임이 멈추지 않습니다', 17, COLOR.muted).setOrigin(0.5).setDepth(D + 1));
    m.push(button(s, 640, 245, '계속하기', () => this.close(), 28, 'gold', { w: 408, h: 64 }).setDepth(D + 1));
    m.push(s.add.rectangle(640, 419, 440, 262, 0x000000, 0.35).setStrokeStyle(1, 0x5a4426).setScrollFactor(0).setDepth(D));
    // 버튼 진하기 ◀ 값 ▶ (◀ = 더 흐리게)
    const pct = (a: number) => `${Math.round(a * 100)}%`;
    m.push(label(s, 444, 320, '버튼 진하기', 21).setOrigin(0, 0.5).setDepth(D + 1));
    const val = label(s, 752, 320, pct(uiAlpha()), 21).setOrigin(0.5).setDepth(D + 1);
    const setA = (a: number) => { val.setText(pct(a)); this.opts.onAlpha?.(a); };
    m.push(val, button(s, 690, 320, '◀', () => setA(nextUiAlpha()), 20, 'wood', { w: 56 }).setDepth(D + 1),
      button(s, 814, 320, '▶', () => setA(prevUiAlpha()), 20, 'wood', { w: 56 }).setDepth(D + 1));
    // 조이스틱 떠다님 | 고정
    m.push(label(s, 444, 386, '조이스틱', 21).setOrigin(0, 0.5).setDepth(D + 1));
    const modes: [StickMode, string, number][] = [['float', '떠다님', 700], ['fixed', '고정', 800]];
    const btns = modes.map(([mode, text, x]) => button(s, x, 386, text, () => { setStickMode(mode); paint(); }, 19, 'wood', { w: 96 }).setDepth(D + 1));
    // 조준 자동 | 실제
    m.push(label(s, 444, 452, '조준', 21).setOrigin(0, 0.5).setDepth(D + 1));
    const aims: [AimMode, string, number][] = [['auto', '자동', 700], ['manual', '실제', 800]];
    const aimBtns = aims.map(([mode, text, x]) => button(s, x, 452, text, () => { setAimMode(mode); paint(); }, 19, 'wood', { w: 96 }).setDepth(D + 1));
    // 진동 켜짐 | 꺼짐 (안드로이드, 큰 타격)
    m.push(label(s, 444, 518, '진동', 21).setOrigin(0, 0.5).setDepth(D + 1));
    const vibes: [boolean, string, number][] = [[true, '켜짐', 700], [false, '꺼짐', 800]];
    const vibeBtns = vibes.map(([on, text, x]) => button(s, x, 518, text, () => { setVibeOn(on); paint(); }, 19, 'wood', { w: 96 }).setDepth(D + 1));
    const paint = () => {
      btns.forEach((b, i) => b.setKind(modes[i][0] === stickMode() ? 'gold' : 'wood'));
      aimBtns.forEach((b, i) => b.setKind(aims[i][0] === aimMode() ? 'gold' : 'wood'));
      vibeBtns.forEach((b, i) => b.setKind(vibes[i][0] === vibeOn() ? 'gold' : 'wood'));
    };
    paint();
    m.push(...btns, ...aimBtns, ...vibeBtns);
    m.push(button(s, 640, 592, '나가기', () => this.exit(), 24, 'red', { w: 408, h: 58 }).setDepth(D + 1));
    this.opts.onToggle?.(true);
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    for (const o of [...this.ask, ...this.menu]) o.destroy();
    this.ask = []; this.menu = [];
    this.opts.onToggle?.(false);
  }

  /** 결과 화면·연결 끊김: 메뉴를 닫고 버튼도 없앰 */
  destroy() {
    this.close();
    this.corner.destroy();
    this.scene.input.keyboard?.off('keydown-ESC', this.esc);
  }

  private exit() {
    if (this.opts.confirm === null) return this.opts.onExit();
    const s = this.scene, a = this.ask;
    a.push(s.add.rectangle(640, 360, 1280, 720, 0x000000, 0.4).setScrollFactor(0).setDepth(D + 10).setInteractive());
    a.push(panel(s, 450, 250, 380, 230).setDepth(D + 10));
    a.push(label(s, 640, 320, this.opts.confirm, 22).setAlign('center').setOrigin(0.5).setDepth(D + 11));
    a.push(button(s, 560, 420, '나가기', () => this.opts.onExit(), 22, 'red', { w: 140 }).setDepth(D + 11));
    a.push(button(s, 720, 420, '취소', () => { for (const o of this.ask) o.destroy(); this.ask = []; }, 22, 'wood', { w: 140 }).setDepth(D + 11));
  }
}
