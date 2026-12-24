// 같이 하기 방: 만들기 / 코드로 들어가기 → 방 코드·링크, 자리 4줄, 내 캐릭터, (방장) 난이도·시작 → 각자 캠프
// 방장이 고른 것(lobby)의 주인. 다른 사람은 pick 을 보내고 lobby 를 받아 그린다
import Phaser from 'phaser';
import type { CharId, Difficulty } from '../core/types';
import { newRun } from '../core/run';
import { CHARS } from '../data/characters';
import { DIFFICULTY } from '../data/difficulty';
import { normalizeCode } from '../net/code';
import { connectRoom, createRoom, type Net } from '../net/room';
import { Session } from '../net/session';
import type { InMsg, PeerMsg } from '../net/protocol';
import { button, COLOR, label, panel } from './ui';
import { stage } from '../view/stage';
import { lobby } from '../view/lobby';

const FIRST: CharId = 'archer';
const SEAT_SEED = 7919; // 각자의 판 시드 = 방 시드 + 자리 × 이 값 (드랍을 사람마다 따로)
const ERR: Record<string, string> = {
  none: '방이 없습니다', full: '방이 가득 찼습니다 (4명)', started: '이미 시작한 방입니다', taken: '방을 만들지 못했습니다',
  conn: '서버에 연결하지 못했습니다. 혼자 하기는 됩니다.', closed: '방장이 나갔습니다', lost: '연결이 끊겼습니다', code: '코드는 5자리입니다',
};

export class RoomScene extends Phaser.Scene {
  private s?: Session;
  private menu: Phaser.GameObjects.GameObject[] = [];
  private status!: Phaser.GameObjects.Text;
  private rows: Phaser.GameObjects.Text[] = [];
  private paint = () => {};

  constructor() { super('room'); }

  create(data: { join?: string | null }) {
    stage.shot(0, 1.2, 0, 0.2, 0.25, 8, true);
    this.events.once('shutdown', lobby('mushroom', [], { x: 0, z: -2, face: 0.2 }));
    this.s = undefined; this.menu = []; this.rows = []; this.paint = () => {};
    label(this, 640, 60, '같이 하기', 48).setStroke('#000000', 5).setOrigin(0.5);
    this.status = label(this, 640, 640, '', 26).setOrigin(0.5);
    if (data?.join !== undefined) {
      if (data.join) this.enter(connectRoom(data.join, false)); else this.fail('code');
      return;
    }
    this.menu = [
      panel(this, 420, 190, 440, 360),
      button(this, 640, 260, '방 만들기', () => this.enter(createRoom()), 30, 'gold', { w: 320, h: 68 }),
      button(this, 640, 370, '코드로 들어가기', () => {
        const code = normalizeCode(window.prompt('방 코드 5자리') ?? '');
        if (code) this.enter(connectRoom(code, false)); else this.status.setText(ERR.code);
      }, 30, 'wood', { w: 320, h: 68 }),
      button(this, 640, 480, '처음으로', () => this.scene.start('title'), 26, 'wood', { w: 320 }),
    ];
  }

  private async enter(p: Promise<Net>) {
    for (const o of this.menu) o.destroy();
    this.status.setText('연결 중…');
    let net: Net;
    try { net = await p; } catch (why) { this.fail(String(why)); return; }
    if (!this.scene.isActive()) { net.close(); return; }
    const s = this.s = new Session(net);
    this.status.setText('');
    for (const seat of net.seats) s.picks.set(seat, FIRST); // 방장이 곧 lobby 로 맞춰 줌
    net.onMsg = m => this.onMsg(m);
    this.lobbyUi();
  }

  private onMsg(m: InMsg) {
    const s = this.s!, net = s.net;
    if (m.t === 'closed' || m.t === 'lost') return this.fail(m.t);
    if (net.host) {
      if (m.t === 'join' || m.t === 'pick') s.picks.set(m.t === 'join' ? m.seat : m.from, m.t === 'pick' ? m.char : FIRST);
      if (m.t === 'leave') s.picks.delete(m.seat);
      if (m.t === 'join' || m.t === 'pick' || m.t === 'leave') this.sendLobby();
    } else if (m.t === 'lobby') {
      s.diff = m.diff;
      s.picks = new Map(Object.entries(m.picks).map(([k, v]) => [Number(k), v]));
    } else if (m.t === 'begin') return this.begin(m);
    this.paint();
  }

  private sendLobby() {
    const s = this.s!;
    s.net.send({ t: 'lobby', diff: s.diff, picks: Object.fromEntries(s.picks) });
  }

  private begin(m: Extract<PeerMsg, { t: 'begin' }>) {
    const s = this.s!;
    s.diff = m.diff;
    s.run = newRun(m.picks[s.net.seat] ?? FIRST, m.diff, m.seed + s.net.seat * SEAT_SEED);
    s.net.onMsg = undefined;
    this.scene.start('camp', { run: s.run, session: s });
  }

  private lobbyUi() {
    const s = this.s!, net = s.net;
    label(this, 640, 130, `방 코드  ${net.code}`, 40).setOrigin(0.5);
    const link = `${location.origin}${location.pathname}?room=${net.code}`;
    const share = button(this, 1060, 130, '링크 보내기', async () => {
      try {
        if (navigator.share) await navigator.share({ title: '보스 레이드', url: link });
        else { await navigator.clipboard.writeText(link); share.setText('복사함'); }
      } catch { /* 보내기 창을 닫음 */ }
    }, 22);
    panel(this, 130, 180, 640, 190);
    this.rows = [0, 1, 2, 3].map(i => label(this, 160, 200 + i * 44, '', 26));
    const chars = (Object.keys(CHARS) as CharId[]).map((c, i) => ({ c, b: button(this, 340 + i * 300, 420, CHARS[c].name, () => {
      s.picks.set(net.seat, c);
      if (net.host) this.sendLobby(); else net.send({ t: 'pick', char: c });
      this.paint();
    }, 26) }));
    const diffs = net.host ? (['easy', 'hard', 'expert'] as Difficulty[]).map((d, i) => ({ d, b: button(this, 440 + i * 200, 520, DIFFICULTY[d].name, () => {
      s.diff = d; this.sendLobby(); this.paint();
    }) })) : [];
    const diffText = net.host ? undefined : label(this, 640, 520, '', 26).setOrigin(0.5);
    if (net.host) button(this, 1150, 640, '시작', () => {
      const m = { t: 'begin', seed: Date.now() % 1e9, diff: s.diff, picks: Object.fromEntries(s.picks) } as const;
      net.send(m);
      this.begin(m);
    }, 34, 'gold');
    button(this, 120, 640, '나가기', () => { net.close(); this.scene.start('title'); }, 22, 'red');
    this.paint = () => {
      this.rows.forEach((t, i) => {
        const c = s.picks.get(i);
        t.setText(net.seats.has(i) ? `${i + 1}P${i === 0 ? ' 방장' : ''}${i === net.seat ? ' (나)' : ''} · ${c ? CHARS[c].name : '-'}` : `${i + 1}P  -`);
      });
      for (const { c, b } of chars) b.setKind(c === s.picks.get(net.seat) ? 'gold' : 'wood');
      for (const { d, b } of diffs) b.setKind(d === s.diff ? 'gold' : 'wood');
      diffText?.setText(`난이도 ${DIFFICULTY[s.diff].name} (방장이 고름)`);
    };
    this.paint();
  }

  private fail(why: string) {
    this.s?.net.close();
    this.s = undefined;
    this.children.removeAll(true);
    panel(this, 340, 230, 600, 250);
    label(this, 640, 300, ERR[why] ?? ERR.conn, 34, COLOR.heart).setOrigin(0.5);
    button(this, 640, 420, '처음으로', () => this.scene.start('title'), 30);
  }
}
