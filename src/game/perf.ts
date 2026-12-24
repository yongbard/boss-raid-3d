// ?perf=1 성능 시험: 봇 3명, 탄 300개 유지, 보스 무적, 왼쪽 위에 초당 프레임
import Phaser from 'phaser';
import type { PlayerInput, World } from '../core/types';
import { newFrameStats, recordFrame } from './frames';

const TARGET_BULLETS = 300;

export class Perf {
  private text: Phaser.GameObjects.Text;
  private spin = 0;
  private stats = newFrameStats();

  constructor(private scene: Phaser.Scene, private w: World) {
    w.bossInvulnerable = true;
    this.text = scene.add.text(24, 50, '', { fontSize: '20px', color: '#ffffff', backgroundColor: '#000000aa' })
      .setScrollFactor(0).setDepth(300);
  }

  inputs(): PlayerInput[] {
    return this.w.players.slice(1).map((p, i) => {
      const a = this.w.t * (0.6 + i * 0.35) + i * 2;
      return { id: p.id, mx: Math.cos(a), my: Math.sin(a), cast: 'q' };
    });
  }

  update() {
    const w = this.w, b = w.bosses[0];
    // 시험 전용: 규칙 밖에서 탄을 직접 채운다
    while (b && w.bullets.length < TARGET_BULLETS) {
      this.spin += 0.37;
      w.bullets.push({ x: b.x, y: b.y, vx: Math.cos(this.spin) * 160, vy: Math.sin(this.spin) * 160, r: 10, dmg: 0, until: w.t + 4 });
    }
    for (const p of w.players) { p.hp = p.maxHp; p.alive = true; } // 시험이 끝나지 않게
    const loop = this.scene.game.loop;
    if (w.t > 3) recordFrame(this.stats, loop.rawDelta); // 처음 3초는 읽기·준비라 뺀다
    const s = this.stats;
    this.text.setText(`fps ${loop.actualFps.toFixed(0)}  가장 긴 프레임 ${s.worst.toFixed(0)}ms  20ms 넘음 ${s.over20}/${s.frames}  탄 ${w.bullets.length}`);
  }
}
