// 제목: 난이도·캐릭터 카드 고르고 시작, 저장이 있으면 이어 하기, 같이 하기. 주소에 ?room=코드 면 바로 그 방으로
// 뒤의 3D 무대에 캐릭터 셋이 서 있고, 누르면 그 사람을 고른다. 글자·버튼을 먼저 그리고 3D 는 받는 대로
import Phaser from 'phaser';
import type { CharId, Difficulty } from '../core/types';
import { newRun } from '../core/run';
import { CHARS } from '../data/characters';
import { DIFFICULTY } from '../data/difficulty';
import { button, COLOR, label } from './ui';
import { stage } from '../view/stage';
import { lobby } from '../view/lobby';
import { loadRun } from './save';
import { normalizeCode } from '../net/code';

const MAIN = { str: '힘', int: '지능', agi: '민첩' } as const;
const IDS = Object.keys(CHARS) as CharId[];
const CARD_X = [356, 640, 924], CARD_Y = 200, CARD_W = 250, CARD_H = 360, PLATE = 486; // 누르는 칸, 이름판 위쪽

export class TitleScene extends Phaser.Scene {
  private diff: Difficulty = 'hard';
  private char: CharId = 'archer';

  constructor() { super('title'); }

  create() {
    const room = new URLSearchParams(location.search).get('room');
    if (room !== null) { // 링크로 옴: 주소에서 room 을 지워 새로고침해도 다시 들어가지 않게
      history.replaceState(null, '', location.pathname);
      this.scene.start('room', { join: normalizeCode(room) });
      return;
    }
    label(this, 640, 26, '보스 레이드', 78, '#f6dc8a').setStroke('#000000', 6).setOrigin(0.5, 0);
    const diffs = (['easy', 'hard', 'expert'] as Difficulty[]).map((d, i) =>
      ({ d, b: button(this, 490 + i * 150, 160, DIFFICULTY[d].name, () => { this.diff = d; paint(); }, 21, 'wood', { w: 150 }) }));
    const glow = this.add.graphics().setDepth(100);
    IDS.forEach((c, i) => {
      const def = CHARS[c], x = CARD_X[i];
      label(this, x, PLATE + 26, def.name, 24).setOrigin(0.5);
      label(this, x, PLATE + 54, MAIN[def.main], 16, COLOR.muted).setOrigin(0.5); // 초반·후반은 해 보며 느끼게 (6a)
      this.add.zone(x, CARD_Y + CARD_H / 2, CARD_W, CARD_H).setInteractive({ useHandCursor: true }).on('pointerdown', () => { this.char = c; paint(); });
    });
    const paint = () => {
      for (const { d, b } of diffs) b.setKind(d === this.diff ? 'gold' : 'wood');
      glow.clear();
      IDS.forEach((c, i) => { // 이름판: 고른 사람은 금빛 테두리
        const x = CARD_X[i] - 100, on = c === this.char;
        glow.fillStyle(0x140c06, 0.72).fillRect(x, PLATE, 200, 74).lineStyle(on ? 3 : 1, on ? 0xfbe7a8 : 0x7a6238, 1).strokeRect(x, PLATE, 200, 74);
      });
    };
    paint();
    const saved = loadRun();
    const start = () => this.scene.start('camp', { run: newRun(this.char, this.diff, Date.now() % 1e9) });
    if (saved) {
      button(this, 390, 628, '이어 하기', () => this.scene.start('camp', { run: saved }), 24, 'wood', { w: 200, h: 60 });
      button(this, 640, 628, '시작', start, 34, 'gold', { w: 260, h: 76 });
      button(this, 890, 628, '같이 하기', () => this.scene.start('room', {}), 24, 'wood', { w: 200, h: 60 });
    } else {
      button(this, 520, 628, '시작', start, 34, 'gold', { w: 260, h: 76 });
      button(this, 790, 628, '같이 하기', () => this.scene.start('room', {}), 24, 'wood', { w: 200, h: 60 });
    }
    // 낮은 자리에서 보는 카메라. 사람 사이 간격은 이름판 간격(284)에 맞춘 값
    stage.shot(0, 0.72, 0, 0.12, 0, 6.6, true);
    this.events.once('shutdown', lobby('mushroom', IDS.map((id, i) => ({ id, x: (i - 1) * 1.36, z: 0.25 })), { x: 0, z: -3.4, face: 0 }, () => this.char));
  }
}
