// 메뉴 뒤에 서 있는 인물들. 제목 = 캐릭터 셋과 뒤의 버섯왕, 캠프·방 = 다음 보스
import type { BossId } from '../core/bosses';
import type { CharId } from '../core/types';
import { Actor } from './actor';
import { stage } from './stage';

const HUMAN_LEN = { idle: 2.4, attack: 0.9 }, BOSS_IDLE = 3;

/** 인물을 세우고 stage.onFrame 에서 움직인다. 돌려준 함수로 치운다. picked = 고른 사람(금빛 테두리, 고르는 순간 한 번 휘두름) */
export function lobby(boss: BossId, people: { id: CharId; x: number; z: number }[], bossAt: { x: number; z: number; face: number }, picked?: () => CharId): () => void {
  let open = true, last: CharId | undefined, swing = -9;
  let men: { id: CharId; a: Actor }[] = [], king: Actor | undefined;
  void Promise.all([stage.setTheme(boss), stage.load([...people.map(p => p.id), boss])]).then(() => {
    if (!open) return;
    men = people.map(p => { const a = new Actor(p.id); a.root.position.set(p.x, 0, p.z); a.face(-p.x * 0.12, 1, 9); return { id: p.id, a }; });
    king = new Actor(boss);
    king.root.position.set(bossAt.x, 0, bossAt.z); king.face(bossAt.face, 1, 9);
    king.paint(1.1, 0, 0, 0xffb070, 0.3);
  });
  stage.onFrame = (dt, now) => {
    const sel = picked?.();
    if (sel !== last) { if (last) swing = now; last = sel; }
    for (const { id, a } of men) {
      const hit = id === sel && now - swing < HUMAN_LEN.attack;
      a.pose(hit ? 'attack' : 'idle', hit ? (now - swing) / HUMAN_LEN.attack : (now / HUMAN_LEN.idle + a.root.position.x) % 1, dt);
      a.paint(!sel || id === sel ? 1.25 : 0.62, 0, 0, id === sel ? 0xffd070 : 0x90b8ff, id === sel ? 0.9 : 0.25);
    }
    king?.pose('idle', (now / BOSS_IDLE) % 1, dt);
  };
  return () => { open = false; stage.onFrame = undefined; for (const m of men) m.a.dispose(); king?.dispose(); };
}
