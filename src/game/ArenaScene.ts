// 보스전 장면: 실제 프레임마다 규칙 조각을 돌리고 그린다. 판(run)을 받아 끝나면 캠프로, 판이 끝나면 제목으로
// 멀티(session + fight): 방장 폰이 보스를 돌리고 나머지는 따라 함(follower). 다른 사람은 인형(remote), 초당 15번 주고받음
// 주소 옵션(판 없이 확인용): ?boss=queen·deep (보스 고르기, 기본 버섯왕), ?char=guard·astro·archer (스킬을 다 배운 채로), ?pattern=N (그 보스 패턴 N 만 반복), ?perf=1 (성능 시험)
import Phaser from 'phaser';
import type { Boss, CharId, PlayerInput, RunState, SkillKey, World } from '../core/types';
import { canPay, createWorld, enrageMul, readyAt, step } from '../core/world';
import { runMech } from '../core/boss';
import { BOSSES, type BossId } from '../core/bosses';
import { advanceFrame, STEP } from '../core/clock';
import { loseStage, newRun, playerSpec, stageSeed, winDead, winStage, worldMods } from '../core/run';
import { applyPeer, applySnap, hostSnap, peerState, smoothRemotes, type Dmg } from '../core/sync';
import { Controls, type SkillView } from './input';
import { Drawer } from './draw';
import { loadArt, loadItems, portrait } from './art';
import { stage } from '../view/stage';
import { Perf } from './perf';
import { PauseMenu } from './pause';
import { vibeOn } from './settings';
import { HIT_FEEL } from './hitfeel';
import { bar, button, COLOR, label, panel, veil } from './ui';
import { CHARS } from '../data/characters';
import { clearRun, saveRun } from './save';
import { STAGES } from '../data/stages';
import { EQUIP } from '../data/equip';
import { SHOP } from '../data/items';
import { DEFAULT_SPEC } from '../data/player';
import { RUNES } from '../data/runes';
import { NET } from '../data/net';
import type { Session } from '../net/session';
import type { InMsg, PeerMsg } from '../net/protocol';

const params = new URLSearchParams(location.search);
type Fight = Extract<PeerMsg, { t: 'fight' }>;
type Data = { run?: RunState; session?: Session; fight?: Fight };
const bossIdOf = ({ run: r, fight: f }: Data = {}): BossId =>
  f ? STAGES[f.stage].boss : r ? STAGES[r.stage].boss : (params.get('boss') as BossId) in BOSSES ? params.get('boss') as BossId : 'mushroom';
/** 사람 번호마다 캐릭터: 같이 하기면 자리마다 고른 것, 혼자면 판의 캐릭터, 판 없이 확인용이면 궁수 */
const tryChar = (params.get('char') as CharId) in CHARS ? params.get('char') as CharId : undefined;
const charsOf = ({ run: r, session: s, fight: f }: Data = {}): CharId[] =>
  f && s ? f.fighters.map(seat => s.picks.get(seat) ?? 'archer') : [r?.char ?? tryChar ?? 'archer'];
const HIDDEN_MS = 10_000; // 보스전 중 화면이 이만큼 가려져 있으면 연결을 끊음

export class ArenaScene extends Phaser.Scene {
  private w!: World;
  private run?: RunState;
  private acc = 0;
  private controls?: Controls; // 구경(멀티에서 목숨 0)이면 없음
  private drawer?: Drawer; // 3D 모델을 다 받으면 생김. 그 전에는 세계가 멈춰 있음
  private perf?: Perf;
  private pause?: PauseMenu;
  private paused = false; // 혼자 할 때 메뉴가 열려 있으면 세계 시간이 멈춤
  private think!: (w: World, b: Boss) => void;
  private hud!: Phaser.GameObjects.Graphics;
  private hudText!: Phaser.GameObjects.Text;
  private rageText!: Phaser.GameObjects.Text;
  private banner!: Phaser.GameObjects.Text;
  private small!: Phaser.GameObjects.Text;
  private bannerUntil = 0; private smallUntil = 0;
  private seenMech?: number; private seenGroggy?: number; private seenCounter?: number; private seenPerfect = 0;
  private mechNames: Record<number, string> = {}; private bossName = '';
  private heartText!: Phaser.GameObjects.Text;
  private bossFull = 1;
  private ended = false;
  private me = 0; // 내 사람 번호, 구경이면 -1
  // 멀티
  private session?: Session;
  private fight?: Fight;
  private sendAcc = 0;
  private dmg: Dmg[] = [];
  private sentSnap = new WeakSet<object>();
  private sentMe = new WeakSet<object>();
  private endSent = false;
  private endWait = 0;

  constructor() { super('arena'); }

  /** 초상화·아이템 칸 그림. 3D 모델은 create 에서 받고, 다 올 때까지 세계를 멈춰 둔다 */
  preload() {
    loadArt(this, [...new Set(charsOf(this.scene.settings.data as Data))]);
    loadItems(this, Object.keys(SHOP)); // 아이템 칸 그림
  }

  create(data: Data) {
    const isPerf = params.get('perf') === '1';
    this.run = data?.run;
    this.session = data?.session;
    this.fight = data?.fight;
    const r = this.run, f = this.fight, s = this.session;
    const id = bossIdOf(data);
    const boss = BOSSES[id];
    this.me = f && s ? f.fighters.indexOf(s.net.seat) : 0;
    if (r && f && s) {
      const n = f.fighters.length, mine = (i: number) => i === this.me;
      this.w = createWorld(f.seed, n, boss.create, {
        specs: f.fighters.map((_, i) => mine(i) ? playerSpec(r) : DEFAULT_SPEC),
        items: f.fighters.map((_, i) => mine(i) ? r.items : []),
        mods: worldMods({ ...r, stage: f.stage }, n),
      });
      for (const p of this.w.players) if (!mine(p.id)) p.remote = { x: p.x, y: p.y };
      this.w.follower = !s.net.host;
      s.net.onMsg = m => this.onNet(m);
      // 앱을 바꾸거나 화면이 꺼지면 이 폰의 게임이 멈춘다. 오래 가면 연결을 끊어 다른 사람이 기다리지 않게 (나간 것 = 죽음)
      let away = 0;
      const vis = () => {
        clearTimeout(away);
        if (document.hidden && !this.ended) away = window.setTimeout(() => this.onNet({ t: 'lost' }), HIDDEN_MS);
      };
      document.addEventListener('visibilitychange', vis);
      this.events.once('shutdown', () => { clearTimeout(away); document.removeEventListener('visibilitychange', vis); });
    } else {
      if (r) { r.fighting = true; saveRun(r); } // 이 채로 창이 닫히면 다음에 열 때 패배
      this.w = r
        ? createWorld(stageSeed(r), 1, boss.create, { specs: [playerSpec(r)], items: [r.items], mods: worldMods(r) })
        : createWorld(Date.now() % 1e9, isPerf ? 4 : 1, boss.create, tryChar ? { specs: [playerSpec({ ...newRun(tryChar, 'hard', 1), level: 10, skills: { q: 3, w: 3, e: 3, r: 2 } })] } : undefined);
    }
    this.bossFull = this.w.bosses.reduce((s, b) => s + b.maxHp, 0);
    this.acc = 0; this.sendAcc = 0; this.dmg = [];
    this.sentSnap = new WeakSet(); this.sentMe = new WeakSet();
    this.ended = false; this.endSent = false; this.endWait = 0;
    const only = Number(params.get('pattern'));
    this.think = this.w.follower ? () => {} // 보스는 방장 폰이 돌림
      : only >= 1 && only <= 10 // 확인용: 그 패턴만 (공략이면 판정까지)
        ? (w, b) => { if (w.t >= b.nextPatternAt) { b.nextPatternAt = w.t + (only in boss.mechs ? runMech(w, b, only, boss.runPattern) : boss.runPattern(w, b, only)) * w.mods.warn + boss.gap; } }
        : boss.think;
    this.drawer = undefined;
    const wait = label(this, 640, 360, '투기장으로 들어가는 중…', 30).setStroke('#000000', 5).setOrigin(0.5).setDepth(95);
    let open = true;
    this.events.once('shutdown', () => { open = false; });
    stage.cut();
    void Promise.all([stage.setTheme(id), stage.load([...charsOf(data), id, ...(id === 'queen' ? ['beetle'] : [])])]).then(() => {
      if (!open) return; // 받는 동안 나감
      wait.destroy();
      this.drawer = new Drawer(this, id, charsOf(data));
    });
    const char = CHARS[charsOf(data)[Math.max(0, this.me)]];
    this.controls = this.me >= 0 ? new Controls(this, { q: char.q.name, w: char.w.name, e: char.e.name, r: char.r.name },
      k => this.w.players[this.me]?.spec[k], () => this.w.players[this.me], (s, x, y) => this.drawer?.aimAt(s, x, y)) : undefined;
    // 위 HUD (설계 4.2): 왼쪽 위 초상화·체력·마나·Lv·♥, 가운데 보스 이름 → 체력바 → 분노. 보스 그림에 이름이 가리지 않게 바 위에 이름
    this.hud = this.add.graphics().setScrollFactor(0).setDepth(90);
    if (this.me >= 0) portrait(this, 58, 56, char.id, char.name[0], 84);
    this.hudText = label(this, 110, 66, '', 20).setStroke('#000000', 4).setDepth(91);
    this.heartText = label(this, 0, 66, '', 20, COLOR.heart).setDepth(91);
    label(this, 640, 6, boss.name, 28).setStroke('#000000', 5).setOrigin(0.5, 0).setDepth(91); // 외곽선: 밝은 보스 그림 위에서도 읽히게 (판을 깔면 경고를 더 가림)
    this.rageText = label(this, 640, 80, '', 18, COLOR.warn).setStroke('#000000', 4).setOrigin(0.5, 0).setDepth(91);
    // 알림 (설계 8단계 4절): 공략 이름, 그로기!, 완벽!. 보스 값(mech·groggyUntil)을 보므로 손님 폰도 같음
    this.banner = label(this, 640, 170, '', 40, COLOR.gold).setStroke('#000000', 6).setOrigin(0.5).setDepth(92).setVisible(false);
    this.small = label(this, 640, 228, '', 26, COLOR.gold).setStroke('#000000', 5).setOrigin(0.5).setDepth(92).setVisible(false);
    this.bannerUntil = this.smallUntil = 0; this.seenMech = this.seenGroggy = this.seenCounter = undefined; this.seenPerfect = 0;
    this.mechNames = boss.mechs; this.bossName = boss.name;
    if (this.me < 0) label(this, 640, 110, '구경 중', 26).setOrigin(0.5, 0);
    this.perf = isPerf ? new Perf(this, this.w) : undefined;
    this.paused = false;
    // 혼자 전투에서 나가면 저장된 fighting 표시가 남아 제목의 이어 하기가 패배로 정리한다 (saveRun 을 부르지 않음)
    this.pause = new PauseMenu(this, {
      shared: !!s,
      confirm: s ? (s.net.host ? '방에서 나갑니다\n방이 모두에게 끝납니다' : '방에서 나갑니다') : r ? '나가면 이번 보스전은\n패배 (♥ 하나 잃음)입니다' : null,
      onToggle: open => { this.controls?.setBlocked(open); if (!s) this.paused = open; },
      onAlpha: a => this.controls?.setAlpha(a),
      onExit: () => { s?.net.close(); this.scene.start('title'); },
    });
  }

  update(_time: number, delta: number) {
    const { steps, acc } = this.paused || !this.drawer ? { steps: 0, acc: 0 } : advanceFrame(this.acc, delta / 1000);
    this.acc = acc;
    const mine = this.w.players[this.me];
    for (let i = 0; i < steps; i++) {
      const inputs: PlayerInput[] = [...(this.controls && mine?.alive ? [this.controls.read(this.me)] : []), ...(this.perf?.inputs() ?? [])];
      for (const e of step(this.w, STEP, inputs, this.think)) {
        if (e.type === 'pattern') console.log(`[boss] 패턴 ${e.pattern}`);
        if (e.type === 'hit' && e.playerId === this.me) { // 큰 피해일수록 세게 흔들림, 잠깐 빨갛게
          stage.shake(160, 0.004 + 0.014 * Math.min(1, e.dmg / (mine?.maxHp ?? 1)));
          this.drawer?.hurt(this.me, this.w.t + 0.15);
        }
        if (e.type === 'dmg') {
          if (this.session) this.dmg.push(e);
          if (this.drawer?.hit(this.w, e.target, e.dmg, !!e.tick)) { // 큰 타격: 작은 흔들림 + 진동
            stage.shake(80, 0.0025);
            if (vibeOn()) navigator.vibrate?.(HIT_FEEL.vibe);
          }
        }
      }
      smoothRemotes(this.w, STEP);
    }
    this.alerts();
    if (this.session) this.netSend(delta / 1000);
    this.perf?.update();
    const me = this.w.players[this.me];
    // 나와 가장 가까운 보스의 가운데를 본다 (투기장이 화면보다 커서 나만 따라가면 보스가 화면 밖). 구경이면 보스
    const from = me ?? this.w.bosses[0] ?? { x: 0, y: 0 };
    const boss = this.w.bosses.reduce<Boss | undefined>((a, b) =>
      !a || Math.hypot(b.x - from.x, b.y - from.y) < Math.hypot(a.x - from.x, a.y - from.y) ? b : a, undefined);
    if (boss) stage.follow((from.x + boss.x) / 2, (from.y + boss.y) / 2 - 55, Math.hypot(from.x - boss.x, (from.y - boss.y) * 1.5)); // 위아래로 멀 때 더 물러남
    this.drawer?.draw(this.w, this.me);
    if (this.w.result === 'win') this.drawer?.fall(delta / 1000);
    if (me && this.controls) {
      const left = (until: number, cd: number) => Math.min(1, Math.max(0, (until - this.w.t) / cd));
      const view = (k: SkillKey): SkillView => {
        const s = me.spec[k];
        return s ? { learned: true, cd: left(readyAt(me, k, s), s.cd), noMana: !canPay(me, s.mana) } : { learned: false, cd: 0, noMana: false };
      };
      const q = { learned: true, cd: left(me.nextShotAt, me.spec.q.cd), noMana: !canPay(me, me.spec.q.mana) };
      this.controls.draw(me.items, { q, w: view('w'), e: view('e'), r: view('r') });
    }
    this.drawHud();
    if (this.w.result !== 'playing' && !this.ended && (this.endWait += delta) > (this.w.result === 'win' ? 1600 : 900)) this.showResult(); // 쓰러지는 것을 보고 나서 결과
  }

  /** 초당 NET.sendHz 번: 내 상태(싸우는 사람), 보스 상태(방장). 방장은 승패가 나면 end 를 한 번 */
  private netSend(dt: number) {
    const s = this.session!, net = s.net;
    if (net.host && this.w.result !== 'playing' && !this.endSent) {
      this.endSent = true;
      net.send({ t: 'end', win: this.w.result === 'win' });
    }
    this.sendAcc += dt;
    if (this.sendAcc < 1 / NET.sendHz || this.w.result !== 'playing') return;
    this.sendAcc = 0;
    net.send({
      t: 'tick',
      me: this.me >= 0 ? peerState(this.w, this.me, this.sentMe, this.dmg.splice(0)) : undefined,
      snap: net.host ? hostSnap(this.w, this.sentSnap) : undefined,
    });
  }

  private onNet(m: InMsg) {
    const s = this.session!, f = this.fight!;
    if (m.t === 'tick') {
      const i = f.fighters.indexOf(m.from);
      if (m.me && i >= 0 && i !== this.me) applyPeer(this.w, i, m.me, s.net.host);
      if (m.snap && !s.net.host) applySnap(this.w, m.snap);
    } else if (m.t === 'leave') {
      const p = this.w.players[f.fighters.indexOf(m.seat)];
      if (p) p.alive = false; // 나간 사람은 죽은 것으로
      s.ready.delete(m.seat);
    } else if (m.t === 'end' && !s.net.host && this.w.result === 'playing') this.w.result = m.win ? 'win' : 'lose';
    else if (m.t === 'ready' && s.net.host) s.ready.set(m.from, { stage: m.stage, out: m.out }); // 결과 화면에 있는 동안 온 준비
    else if (m.t === 'closed' || m.t === 'lost') {
      if (this.run?.state === 'cleared') return; // 클리어 뒤 방장이 먼저 나감
      s.net.close();
      this.ended = true;
      this.pause?.destroy();
      veil(this, 0.8, 300);
      panel(this, 390, 230, 500, 250).setDepth(300);
      label(this, 640, 300, m.t === 'closed' ? '방장이 나갔습니다' : '연결이 끊겼습니다', 40, COLOR.heart).setOrigin(0.5).setDepth(301);
      button(this, 640, 420, '처음으로', () => this.scene.start('title'), 30).setDepth(301);
    }
  }

  private drawHud() {
    const g = this.hud.clear();
    const hp = this.w.bosses.reduce((s, b) => s + Math.max(0, b.hp), 0);
    bar(g, 380, 46, 520, 24, hp / this.bossFull, 0xf0604a, 0x8a1c10);
    const me = this.w.players[this.me];
    if (me) {
      bar(g, 108, 24, 250, 20, me.hp / me.maxHp, 0x7ee07a, 0x2f8a2c);
      if (me.spec.maxMana > 0) bar(g, 108, 48, 250, 13, me.mana / me.spec.maxMana, 0x7aaef0, 0x2c4f9a);
    }
    if (this.run) {
      this.hudText.setText(`Lv ${this.run.level}`);
      this.heartText.setText('♥ '.repeat(Math.max(0, this.run.lives))).setX(this.hudText.x + this.hudText.width + 14);
    }
    const rage = enrageMul(this.w); // expert 분노 시간
    this.rageText.setText(rage > 1 ? `분노 ×${rage.toFixed(2)}` : '');
  }

  /** 공략 시작 이름, 카운터!·그로기!(번쩍임·진동), 완벽! — 보스 값이 새로 바뀐 것을 보고 띄움 (시각은 화면 시계: 일시정지 중에도 사라짐) */
  private alerts() {
    const now = this.time.now / 1000, m = this.w.bosses.find(b => b.mech)?.mech;
    if (m && m.t0 !== this.seenMech) {
      this.seenMech = m.t0;
      this.banner.setText(`${this.bossName}의 ${this.mechNames[m.n] ?? '공략'}!`).setColor(COLOR.warn).setFontSize(36).setVisible(true);
      this.bannerUntil = now + 1.2;
    }
    const c = Math.max(-1, ...this.w.bosses.map(b => b.counterAt ?? -1)); // 같은 프레임 그로기면 그로기 글자가 이김 (뒤에 씀)
    if (c >= 0 && c !== this.seenCounter) {
      this.seenCounter = c;
      this.banner.setText('카운터!').setColor('#7cc4ff').setFontSize(52).setVisible(true);
      this.bannerUntil = now + 0.9;
      this.flash(0x5aaaff);
      if (vibeOn()) navigator.vibrate?.(40);
    }
    const g = this.w.bosses.find(b => b.groggyUntil !== undefined && this.w.t < b.groggyUntil)?.groggyUntil;
    if (g !== undefined && g !== this.seenGroggy) {
      this.seenGroggy = g;
      this.banner.setText('그로기!').setColor(COLOR.gold).setFontSize(56).setVisible(true);
      this.bannerUntil = now + 1;
      this.flash(0xffe6a0);
      if (vibeOn()) navigator.vibrate?.(60);
    }
    const perfect = this.w.players[this.me]?.perfect ?? 0;
    if (perfect > this.seenPerfect) { this.small.setText('완벽!').setVisible(true); this.smallUntil = now + 0.8; }
    this.seenPerfect = perfect;
    if (now >= this.bannerUntil) this.banner.setVisible(false);
    if (now >= this.smallUntil) this.small.setVisible(false);
  }

  /** 번쩍: 화면을 다 가리지 않게 옅게 */
  private flash(color: number) {
    const r = this.add.rectangle(640, 360, 1280, 720, color, 0.28).setScrollFactor(0).setDepth(90);
    this.tweens.add({ targets: r, alpha: 0, duration: 200, onComplete: () => r.destroy() });
  }

  private showResult() {
    this.ended = true;
    this.pause?.destroy();
    const win = this.w.result === 'win', r = this.run, s = this.session, me = this.w.players[this.me];
    let title = win ? '승리' : '패배', next = '다시 하기', go = (): void => { this.scene.restart(); };
    if (r && s) { // 멀티: 저장 없음, 구경(목숨 0)은 판을 바꾸지 않음
      if (me) r.items = me.items.map(x => ({ ...x }));
      if (r.state !== 'over') { if (!win) loseStage(r); else if (me?.alive) winStage(r, me.perfect); else winDead(r); }
      if (r.state === 'cleared') { title = '클리어!'; next = '처음으로'; go = () => { s.net.close(); this.scene.start('title'); }; }
      else { next = '캠프로'; go = () => this.scene.start('camp', { run: r, session: s }); }
    } else if (r) {
      r.fighting = false;
      r.items = this.w.players[0].items.map(x => ({ ...x }));
      if (win) winStage(r, this.w.players[0].perfect); else loseStage(r);
      if (r.state === 'camp') {
        saveRun(r); // 결과 화면에서 창이 닫혀도 승패가 남게
        next = '캠프로'; go = () => this.scene.start('camp', { run: r });
      }
      else {
        clearRun();
        title = r.state === 'cleared' ? '클리어!' : '판 끝';
        next = '처음으로'; go = () => this.scene.start('title');
      }
    }
    veil(this, 0.6, 200);
    panel(this, 370, 210, 540, 270);
    label(this, 640, 280, title, 72, win ? COLOR.gold : COLOR.heart)
      .setOrigin(0.5).setScrollFactor(0).setDepth(201);
    const got = r?.last?.win ? [...(r.last.drops ?? []).map(id => EQUIP[id].name), ...(r.last.dropGold ? [`+${r.last.dropGold} 골드(겹친 장비)`] : [])] : [];
    if (r?.last?.win && r.last.perfect) label(this, 640, 322, `완벽 공략 ×${r.last.perfect}: 장비 ${r.last.perfect}개 더`, 20, COLOR.gold)
      .setOrigin(0.5).setScrollFactor(0).setDepth(201);
    if (got.length) label(this, 640, 356, `얻은 장비: ${got.join(', ')}`, 22).setAlign('center').setWordWrapWidth(500)
      .setOrigin(0.5).setScrollFactor(0).setDepth(201);
    if (r?.last?.win && r.last.runes?.length) label(this, 640, 384, `얻은 룬: ${r.last.runes.map(id => RUNES[id].name).join(', ')}`, 20, COLOR.muted)
      .setOrigin(0.5).setScrollFactor(0).setDepth(201);
    button(this, 640, 436, next, go, 34, 'gold');
  }
}
