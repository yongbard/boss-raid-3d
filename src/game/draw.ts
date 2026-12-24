// 세계 상태 → 3D 화면. 규칙은 그대로 두고 그리기만 한다. 체력 막대·피해 숫자는 Phaser 글자를 3D 자리에 맞춰 띄운다
import Phaser from 'phaser';
import type { Bullet, CharId, Hazard, SkillSpec, World } from '../core/types';
import type { BossId } from '../core/bosses';
import { areaR, isPoint } from '../core/aim';
import { hidden, isActive, started } from '../core/world';
import { groggy } from '../core/boss';
import { GROGGY } from '../data/groggy';
import { COUNTER } from '../data/counter';
import { QUEEN } from '../data/queen';
import { DEEP } from '../data/deep';
import { ARENA_R } from '../data/arena';
import { PLAYER } from '../data/player';
import { HIT } from '../data/hit';
import { Actor, TALL } from '../view/actor';
import { Fx } from '../view/fx';
import { stage } from '../view/stage';
import { newLook, pick, updateLook, type Look } from './look';
import { LETHAL_BLINK, TONE, toneOf } from './tone';
import { HIT_FEEL, hitStyle } from './hitfeel';
import { FONT } from './ui';

const CYCLE = 0.6; // 공격 동작 한 번(초)
const BURST = 0.4; // 터진 뒤 연출 시간(초)
const COUNTER_BLUE = 0x40a0ff, GOLD = 0xffc860, BLAST = 0xffa040, PALE = 0x9fd0ff;
const RING = { me: 0x50ff90, ally: 0x50a8ff }; // 발밑 고리
const THEME: Record<BossId, { dust: number; shard: number }> = { mushroom: { dust: 0xa060d0, shard: 0x7a5a3a }, queen: { dust: 0xe0b070, shard: 0xd8a860 }, deep: { dust: 0x50c8e0, shard: 0x6f9aa6 } };
type Show = 'slash' | 'fissure' | 'shock' | 'blast' | 'boom' | 'trail' | 'spark' | 'hit';
const SHOW_LIFE: Record<Show, number> = { slash: 0.25, fissure: 0.6, shock: 0.5, blast: 0.4, boom: 0.4, trail: 0.25, spark: 0.4, hit: 0.18 };
const HUMAN = ['idle', 'walk', 'attack', 'cast', 'death'], BOSS = ['idle', 'walk', 'attack'];
const BOSS_LEN: Record<BossId, { walk: number; idle: number }> = { mushroom: { walk: 0.55, idle: 2.6 }, queen: { walk: 1.4, idle: 3 }, deep: { walk: 1.4, idle: 3 } };

/** 장판마다 같은 무작위 0 ~ 1 (폰마다 같게 보이도록 id 로) */
const rnd = (id: number, j: number) => { const v = Math.sin(id * 12.9898 + j * 78.233) * 43758.5453; return v - Math.floor(v); };
/** 예고 진행도 0 ~ 1 (다 차면 터짐) */
const progress = (w: World, h: Hazard) => Math.min(1, Math.max(0, (w.t - h.warnFrom) / Math.max(1e-6, h.warnUntil - h.warnFrom)));
/** 솟았다 들어감: 앞 25% 동안 0 → 1, 나머지 동안 1 → 0 */
const up = (k: number) => (k < 0.25 ? 1 - (1 - k / 0.25) ** 3 : 1 - ((k - 0.25) / 0.75) ** 2);
type Puppet = { actor: Actor; look: Look; name: string; seen: boolean; goneAt?: number; x: number; y: number };

export class Drawer {
  private fx: Fx;
  private bars: Phaser.GameObjects.Graphics;
  private puppets = new Map<string, Puppet>();
  private t = -1; private dt = 0;
  private dustAt = new Map<number, number>(); // 사람마다 마지막 먼지 시각
  private hurtUntil = new Map<number, number>(); // 사람마다 빨갛게 보일 때까지
  private burstSeen = new Set<number>(); // 이미 터짐 연출을 낸 장판 id (지금 있는 것만)
  private shows: { kind: Show; x: number; y: number; a: number; len: number; w: number; h: number; t0: number }[] = []; // 한 번 띄우는 연출 (장판·움직임이 끝난 뒤에도 잠깐)
  private shown = new WeakSet<Hazard>(); // 이미 한 번 연출을 띄운 내 스킬 장판 (같이 하기 id 겹침 없이 객체로)
  private lastPos = new Map<number, { x: number; y: number; t: number }>(); // 사람마다 지난 프레임 자리 (빠른 움직임·순간이동)
  private marks: { s: Hazard['shape']; t0: number; crack: boolean; tint: number }[] = []; // 터진 자리: 번쩍임, 금 자국 (장판이 사라진 뒤에도)
  // 타격감 (키 'b'/'a' + id): 지난 프레임 체력, 흰 번쩍임·밀림 시작, 히트스톱 끝
  private lastHp = new Map<string, number>();
  private flashAt = new Map<string, { t: number; dx: number; dy: number }>();
  private stopUntil = new Map<string, number>();
  private nums: { text: Phaser.GameObjects.Text; t0: number; x: number; y: number; h: number }[] = [];
  private numNext = 0;
  private sight?: { x: number; y: number; r: number }; // 모래 폭풍·먹물 중: 이 원 밖의 막대·숫자도 숨김
  private preview?: { s: SkillSpec; x: number; y: number };

  /** chars = 사람 번호마다 캐릭터 (모델 이름) */
  constructor(private scene: Phaser.Scene, private boss: BossId, private chars: CharId[]) {
    this.fx = new Fx(boss);
    this.bars = scene.add.graphics().setDepth(4);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.fx.dispose(); for (const p of this.puppets.values()) p.actor.dispose(); });
  }

  /** 스킬 버튼을 끄는 동안 바닥에 보일 겨눔 (내 자리 기준). 없으면 지움 */
  aimAt(s?: SkillSpec, x = 0, y = 0) { this.preview = s && { s, x, y }; }

  draw(w: World, me: number) {
    const fx = this.fx, m = w.players[me], real = w.bosses[0];
    this.dt = this.t < 0 ? 0 : Math.min(0.05, Math.max(0, w.t - this.t)); this.t = w.t;
    fx.begin(w.t, this.dt);
    this.bars.clear();
    this.sight = m && w.t < m.inkUntil ? { x: m.x, y: m.y, r: DEEP.p2.sight } : m && w.t < w.fogUntil ? { x: m.x, y: m.y, r: QUEEN.p6.sight } : undefined;
    for (const h of w.hazards) {
      if (w.t < h.warnFrom) continue; // 공략 패턴의 다음 조각: 앞 조각이 터질 때 보임
      const blink = h.spin && w.t >= h.spin.flip - 1 && w.t < h.spin.flip && Math.floor(w.t * 10) % 2; // 회전 촉수: 방향이 바뀌기 1초 전 깜빡임
      if (h.byPlayer && h.fx && this.skill(w, h)) continue;
      if (!blink) this.ground(w, h);
      this.body3d(w, h);
    }
    this.bursts(w, me);
    this.drawMarks(w);
    this.drawShows(w);
    this.drawNums(w);
    for (const p of this.puppets.values()) p.seen = false;

    for (const a of w.adds) {
      if (a.trap !== undefined) { fx.put('bubble', a.x, a.y, 62 + Math.sin(w.t * 2.4) * 6, 0.86 + Math.sin(w.t * 5) * 0.03); continue; } // 물방울 감옥
      // 신기루 가짜: 진짜와 똑같이 (진짜가 공격하면 같이, 체력 막대도 진짜 비율)
      const face = this.faceNear(w, a.x, a.y);
      this.puppet('a' + a.id, this.boss, w, a.x, a.y, real?.nextPatternAt ?? 0, face, face, true);
      this.struck(w, me, 'a' + a.id, a.hp, a.x, a.y);
      this.hpBar(a.x, a.y, a.r, real ? real.hp / real.maxHp : 1);
    }
    for (const b of w.bosses) {
      if (hidden(w, b)) { // 땅속: 지나가는 자리에 흙먼지
        if (Math.random() < 0.5) fx.burst(b.x, b.y, 8, 3, { color: THEME[this.boss].dust, up: 1.2, speed: 0.8, size: 0.3, life: 0.6, spread: 50 });
        continue;
      }
      const face = b.charge ? { x: b.charge.vx, y: b.charge.vy } : this.faceNear(w, b.x, b.y); // 돌진 중이면 돌진 쪽
      const pp = this.puppet('b' + b.id, this.boss, w, b.x, b.y, b.nextPatternAt, face, face, true);
      this.struck(w, me, 'b' + b.id, b.hp, b.x, b.y);
      this.daze(w, b, pp);
      this.poised(w, b, pp);
      if (b.charge && w.t >= b.charge.from) fx.burst(b.x, b.y, 10, 2, { color: THEME[this.boss].dust, up: 1.6, speed: 1.4, size: 0.34, life: 0.6, spread: 50 });
      this.hpBar(b.x, b.y, b.r, b.hp / b.maxHp);
    }
    for (const p of w.players) this.person(w, p, me);

    for (const s of w.shots) {
      const astro = this.chars[s.by ?? -1] === 'astro', a = Math.atan2(s.vy, s.vx);
      fx.put(astro ? 'star' : 'arrow', s.x, s.y, 62, astro ? 1 : [1, 1, 1], a, 0, astro ? w.t * 9 : 0);
      fx.img('fx_streak', s.x, s.y, astro ? 130 : 100, astro ? 26 : 14, { rot: a, ox: 1, tint: astro ? 0x60b8ff : 0xffe0a0, alpha: 0.75, add: true, depth: 9 });
      if (astro && Math.random() < 0.35) fx.burst(s.x, s.y, 62, 1, { color: 0x70c0ff, speed: 0.3, up: 0.2, grav: 0.5, size: 0.14, add: true });
    }
    for (const b of w.bullets) if (started(w, b)) this.bullet(w, b);
    this.aimMark(m);
    if (this.sight) fx.fog(this.sight.x, this.sight.y, this.sight.r, m && w.t < m.inkUntil ? 0x030814 : 0x3a2814);
    // 쓰러진 보스: 이번에 안 그려진 인물은 가라앉으며 사라짐 (땅속이면 바로 숨김)
    for (const [k, p] of this.puppets) {
      if (p.seen) { p.goneAt = undefined; p.actor.root.visible = true; continue; }
      if (k[0] === 'b' && w.bosses.some(b => 'b' + b.id === k)) { if (p.actor.root.visible) this.poof(p, 40); p.actor.root.visible = false; continue; }
      if (p.goneAt === undefined) { p.goneAt = w.t; this.poof(p, k[0] === 'b' ? 90 : 40); if (k[0] === 'a') p.actor.root.visible = false; }
    }
    fx.end();
  }

  /** 승패가 난 뒤에는 세계가 멈추므로 쓰러지는 보스만 화면 시계로 움직인다 */
  fall(dt: number) {
    for (const [k, p] of this.puppets) if (k[0] === 'b' && p.goneAt !== undefined) {
      const b = p.actor.body; b.rotation.x = Math.max(-1.35, b.rotation.x - dt * (0.4 - b.rotation.x * 2)); b.position.y = Math.max(-0.7, b.position.y - dt * 0.18);
    }
  }
  private poof(p: Puppet, n: number) {
    const c = THEME[this.boss];
    this.fx.burst(p.x, p.y, 60, n, { color: c.dust, speed: 3, up: 3, size: 0.42, life: 1, spread: 60 });
    this.fx.light(p.x, p.y, 120, c.dust, 30);
  }

  private person(w: World, p: World['players'][number], me: number) {
    const fx = this.fx, sh = p.shadow, boss = w.bosses[0], mine = p.id === me;
    if (sh && w.t < sh.until) { // 전설 그림자 분신: 보라 고리 + 빛기둥 (끝 1초 전 옅게)
      const a = sh.until - w.t < 1 ? 0.4 : 1;
      fx.img('fx_ring', sh.x, sh.y, 100, 100, { tint: 0xb48cff, alpha: a, add: true });
      fx.put('column', sh.x, sh.y, 0, [0.5, 1.4 * a, 0.5], 0, 0, 0, 0x7a4ad0);
    }
    const pp = this.puppet('p' + p.id, this.chars[p.id] ?? 'archer', w, p.x, p.y, p.nextShotAt, { x: p.dirX, y: p.dirY }, boss ? { x: boss.x - p.x, y: boss.y - p.y } : undefined, p.alive, p.cds.w + p.cds.e + p.cds.r);
    const hurt = p.alive && w.t < (this.hurtUntil.get(p.id) ?? 0), safe = w.t < p.invulnUntil;
    pp.actor.paint(p.alive ? 1.5 : 0.45, 0xff2010, hurt ? 0.7 : 0, mine ? 0x9affc0 : 0x90c8ff, p.alive ? (safe ? 1.6 : 0.5) : 0);
    this.motion(w, p.id, p.x, p.y, p.alive);
    if (!p.alive) return;
    if (pp.look.moving && w.t - (this.dustAt.get(p.id) ?? -1) >= 0.1) { this.dustAt.set(p.id, w.t); fx.burst(p.x, p.y, 4, 2, { color: this.boss === 'deep' ? 0x8fd0dc : 0xc8b48c, speed: 0.4, up: 0.5, size: 0.2, life: 0.5, grav: 0.6 }); }
    fx.img('fx_ring', p.x, p.y, PLAYER.r * 4, PLAYER.r * 4, { tint: mine ? RING.me : RING.ally, alpha: safe ? 0.4 : 0.95, depth: 3 });
    if (w.t < p.shieldUntil) { // 보호막 물약·별걸음
      fx.img('fx_ring', p.x, p.y, PLAYER.r * 5, PLAYER.r * 5, { rot: w.t * 2, tint: 0xffd34a, add: true, depth: 3 });
      fx.put('bubble', p.x, p.y, 66, 0.78);
    }
  }

  private bullet(w: World, b: Bullet) {
    const a = Math.atan2(b.vy, b.vx), fx = this.fx;
    if (b.fx === 'water') { // 해일 벽 조각: 이어져 보이게 폭을 조금 넘침
      if (b.dmg >= HIT.lethal) fx.img('fx_tele_fill', b.x, b.y, b.r * 3, b.r * 3, { tint: 0xff2020, alpha: 0.6, add: true });
      fx.put('wave', b.x, b.y, 0, [0.8, 0.68 + 0.06 * Math.sin(w.t * 7 + b.x * 0.02 + b.y * 0.03), b.r * 0.0175], a);
      for (let j = 0; j < 3; j++) { const o = (j - 1) * b.r * 0.55, q = Math.sin(w.t * 9 + j * 2 + b.x * 0.05); fx.put('foam', b.x + Math.cos(a) * 30 - Math.sin(a) * o, b.y + Math.sin(a) * 30 + Math.cos(a) * o, 76 + q * 5, 0.85 + q * 0.25); }
      return;
    }
    if (this.boss === 'queen') { fx.put('beetle', b.x, b.y, 3 + 5 * Math.abs(Math.sin(w.t * 14 + b.x)), b.r * 0.0115, a, 0, Math.sin(w.t * 18 + b.y) * 0.12); return; }
    fx.put('orb', b.x, b.y, 34, b.r * 0.0085 * (1 + 0.08 * Math.sin(w.t * 11 + b.x)), 0, 0, 0, this.boss === 'deep' ? 0x60c8ff : 0xa050f0);
    fx.img('fx_tele_fill', b.x, b.y, b.r * 2.6, b.r * 2.6, { tint: this.boss === 'deep' ? 0x40b0ff : 0xa040ff, alpha: 0.45, add: true });
  }

  /** 보스 장판이 터지는 순간 한 번: 알갱이·파편·빛, 절반 이상이 내 근처면 화면 흔들림 */
  private bursts(w: World, me: number) {
    const seen = new Set<number>(), m = w.players[me], T = THEME[this.boss], fx = this.fx;
    for (const h of w.hazards) {
      if (h.byPlayer || h.ghost || w.t < h.warnUntil || w.t > h.warnUntil + BURST) continue;
      seen.add(h.id);
      if (this.burstSeen.has(h.id)) continue;
      const s = h.shape, tint = TONE[toneOf(h, this.boss === 'deep')];
      if (!h.tick && (s.k === 'circle' || s.k === 'rect')) this.marks.push({ s, t0: h.warnUntil, crack: h.dmg >= HIT.normal, tint });
      const at = s.k === 'circle' ? { x: s.x, y: s.y, r: s.r } : s.k === 'rect' ? { x: s.x + Math.cos(s.angle) * s.len / 2, y: s.y + Math.sin(s.angle) * s.len / 2, r: s.len / 2 } : undefined;
      if (!at) continue;
      if (s.k === 'circle' && !h.pull) {
        fx.burst(s.x, s.y, 10, 10, { color: T.dust, speed: s.r * 0.03, up: 3, size: 0.36, life: 0.8, spread: s.r * 0.5 });
        if (h.dmg >= HIT.normal) { fx.burst(s.x, s.y, 20, 8, { color: tint, speed: s.r * 0.035, up: 4, size: 0.13, life: 0.7, add: true, spread: s.r * 0.4 }); fx.light(s.x, s.y, 70, tint, 14); }
      } else if (s.k === 'rect') for (let j = 0; j < 9; j++) {
        const d = s.len * (j + 0.5) / 9; fx.burst(s.x + Math.cos(s.angle) * d, s.y + Math.sin(s.angle) * d, 10, 3, { color: T.dust, speed: 1.8, up: 2.6, size: 0.32, life: 0.7, spread: s.w * 0.4 });
      }
      if (m && h.dmg >= HIT.half && Math.hypot(m.x - at.x, m.y - at.y) < 300 + at.r) stage.shake(200, 0.009);
    }
    this.burstSeen = seen;
  }

  /** 내가 보스·졸개(target)를 때림 (ArenaScene 이 내 dmg 사건에서 부름): 숫자, 큰 타격이면 히트스톱 + 불꽃.
   *  대상이 없거나 땅속이면 false, 큰 타격이면 true (부른 쪽이 흔들림·진동) */
  hit(w: World, target: number, dmg: number, tick: boolean): boolean {
    const b = w.bosses.find(x => x.id === target), t = b ?? w.adds.find(x => x.id === target);
    if (!t || (b && hidden(w, b))) return false;
    const dz = !!b && groggy(w, b), st = hitStyle(dmg, (b ?? w.bosses[0])?.maxHp ?? t.hp, tick, dz), key = (b ? 'b' : 'a') + t.id;
    if (dz) dmg *= GROGGY.dmgMul; // 사건은 곱하기 전 값
    if (this.nums.length < HIT_FEEL.maxNums)
      this.nums.push({ text: this.scene.add.text(0, 0, '', { fontFamily: FONT, fontSize: '20px', color: '#ffffff', stroke: '#000000', strokeThickness: 5 }).setOrigin(0.5).setDepth(6), t0: 0, x: 0, y: 0, h: 0 });
    const n = this.nums[this.numNext++ % this.nums.length]; // 다 쓰면 가장 오래된 것을 다시
    const tall = this.puppets.has(key) ? TALL[this.boss] * 100 : t.r * 1.4, jx = (Math.random() - 0.5) * t.r;
    n.text.setText(String(Math.round(dmg))).setFontSize(st.size).setColor('#' + st.color.toString(16).padStart(6, '0'));
    Object.assign(n, { t0: w.t, x: t.x + jx, y: t.y, h: tall * 0.72 });
    if (!st.big) return false;
    this.stopUntil.set(key, w.t + HIT_FEEL.stop);
    this.shows.push({ kind: 'hit', x: t.x + jx * 0.5, y: t.y + t.r * 0.5, a: Math.random() * Math.PI, len: 0, w: 0, h: tall * 0.42, t0: w.t });
    this.fx.burst(t.x + jx * 0.5, t.y + t.r * 0.6, tall * 0.42, 7, { color: 0xffd890, speed: 3.2, up: 2, size: 0.13, life: 0.35, add: true });
    return true;
  }

  /** 체력이 줄었으면 흰 번쩍임 + 나(meId, 구경이면 위쪽)의 반대쪽으로 밀렸다 돌아옴 (누가 때렸든). puppet 다음에 부름 */
  private struck(w: World, meId: number, key: string, hp: number, x: number, y: number) {
    const last = this.lastHp.get(key), pp = this.puppets.get(key);
    this.lastHp.set(key, hp);
    if (last !== undefined && hp < last) {
      const me = w.players[meId], d = me ? Math.hypot(x - me.x, y - me.y) || 1 : 1;
      this.flashAt.set(key, { t: w.t, dx: me ? (x - me.x) / d : 0, dy: me ? (y - me.y) / d : -1 });
    }
    if (!pp) return;
    const f = this.flashAt.get(key), age = f ? w.t - f.t : 9;
    pp.actor.paint(1.15, 0xffffff, age < HIT_FEEL.flash ? 0.55 : 0, this.boss === 'mushroom' ? 0xffd0a0 : this.boss === 'queen' ? 0xffb060 : 0x60e0ff, 0.3);
    if (f && age < HIT_FEEL.knockBack) { const k = HIT_FEEL.knock * (1 - age / HIT_FEEL.knockBack) * 0.02; pp.actor.root.position.x += f.dx * k; pp.actor.root.position.z += f.dy * k; }
  }

  /** 그로기: 어둡게, 기울고, 머리 위에 별 셋이 돎 (끝나기 1초 전 깜빡임) */
  private daze(w: World, b: World['bosses'][number], pp: Puppet) {
    const on = groggy(w, b), body = pp.actor.body, left = (b.groggyUntil ?? 0) - w.t;
    body.rotation.z += ((on ? 0.28 + Math.sin(w.t * 2.2) * 0.05 : 0) - body.rotation.z) * (1 - Math.exp(-8 * this.dt));
    if (!on) return;
    pp.actor.paint(0.55, 0xffffff, 0, 0xffe070, 0.8);
    if (left < 1 && Math.floor(w.t * 8) % 2) return;
    for (let i = 0; i < 3; i++) {
      const a = w.t * 3 + (i * Math.PI * 2) / 3;
      this.fx.img('fx_spark', b.x + Math.cos(a) * 62, b.y + Math.sin(a) * 62, 46, 46, { rot: w.t * 4, tint: 0xffe070, add: true, up: TALL[this.boss] * 100 + 12 });
    }
  }

  /** 카운터: 준비 동안 발밑에 흰 원이 차오르고, 틈 동안 몸이 파랗게 + 파란 고리 */
  private poised(w: World, b: World['bosses'][number], pp: Puppet) {
    const c = b.counter;
    if (!c || w.t > c.until) return;
    const r = b.r * 1.35;
    if (w.t < c.from) { this.fx.circle(b.x, b.y, r, 0xffffff, { p: Math.max(0.1, 1 - (c.from - w.t) / COUNTER.prep), time: w.t }); return; }
    pp.actor.paint(0.8, COUNTER_BLUE, 1.1, COUNTER_BLUE, 3);
    this.fx.circle(b.x, b.y, r * 1.15, COUNTER_BLUE, { on: true, time: w.t, style: 1 });
    this.fx.put('column', b.x, b.y, 0, [r * 0.022, 2.4, r * 0.022], 0, 0, 0, COUNTER_BLUE);
  }

  /** 피해 숫자: 떠오르며 사라짐 */
  private drawNums(w: World) {
    for (const n of this.nums) {
      const a = (w.t - n.t0) / HIT_FEEL.numLife;
      if (a >= 1 || a < 0 || !this.visible(n.x, n.y)) { n.text.setVisible(false); continue; }
      const p = stage.toScreen(n.x, n.y, n.h);
      n.text.setVisible(true).setPosition(p.x, Math.max(120, p.y) - 46 * a).setAlpha(a < 0.6 ? 1 : 1 - (a - 0.6) / 0.4).setScale(a < 0.1 ? 1.5 - 5 * a : 1);
    }
  }
  private visible(x: number, y: number) { const s = this.sight; return !s || Math.hypot(x - s.x, y - s.y) < s.r + 40; }

  /** 머리 위 체력 막대 */
  private hpBar(x: number, y: number, r: number, ratio: number) {
    if (!this.visible(x, y)) return;
    const p = stage.toScreen(x, y, TALL[this.boss] * 100 + 22);
    if (p.y < 104) return; // 위쪽 보스 막대와 겹치면 안 그림
    this.bars.fillStyle(0x000000, 0.65).fillRect(p.x - r - 2, p.y - 2, r * 2 + 4, 10).fillStyle(0xe0503a, 1).fillRect(p.x - r, p.y, r * 2 * Math.max(0, ratio), 6);
  }

  /** 맞았을 때 잠깐 빨갛게 (ArenaScene 이 내 hit 사건에서 부름) */
  hurt(id: number, until: number) { this.hurtUntil.set(id, until); }

  /** 가장 가까운 산 사람 쪽 (없으면 아래) */
  private faceNear(w: World, x: number, y: number) {
    const near = w.players.filter(p => p.alive).sort((p, q) => Math.hypot(p.x - x, p.y - y) - Math.hypot(q.x - x, q.y - y))[0];
    return near ? { x: near.x - x, y: near.y - y } : { x: 0, y: 1 };
  }

  /** (x, y) 에 인물을 세운다. act 가 바뀌면 공격, cast 가 바뀌면 기술 동작, 그동안 aim 쪽, 아니면 face 쪽을 본다 */
  private puppet(key: string, name: string, w: World, x: number, y: number, act: number,
    face: { x: number; y: number }, aim: { x: number; y: number } | undefined, alive: boolean, cast = 0): Puppet {
    let p = this.puppets.get(key);
    if (!p) { p = { actor: new Actor(name), look: newLook(x, y, w.t, act, cast), name, seen: true, x, y }; this.puppets.set(key, p); }
    const human = key[0] === 'p';
    updateLook(p.look, w.t, x, y, act, human ? 0.45 : 0.6, cast, alive);
    const { anim, phase } = pick(p.look, w.t, human ? HUMAN : BOSS, human ? CYCLE : 0.9, human ? undefined : BOSS_LEN[this.boss]);
    const v = (anim === 'attack' || anim === 'cast') && aim ? aim : face;
    if (w.t >= (this.stopUntil.get(key) ?? 0)) p.actor.pose(anim, phase, this.dt || 0.016); // 히트스톱 중에는 그 자세에 멈춤
    if (alive) p.actor.face(v.x, v.y, this.dt);
    p.actor.root.position.set(x * 0.01, 0, y * 0.01);
    p.x = x; p.y = y; p.seen = true;
    return p;
  }

  private color(w: World, h: Hazard) {
    const tone = toneOf(h, this.boss === 'deep');
    return tone === 'lethal' && Math.floor(w.t / 0.15) % 2 === 0 ? LETHAL_BLINK : TONE[tone];
  }

  /** 바닥 장판: 예고는 가운데(사각형은 시작점)에서 차오르고 다 차면 터짐. 다 차기 0.3초 전부터 깜빡임, 즉사는 해골, 안전 원은 숨 쉬는 초록 */
  private ground(w: World, h: Hazard) {
    const s = h.shape, fx = this.fx, on = isActive(w, h), p = progress(w, h), color = this.color(w, h), lethal = h.dmg >= HIT.lethal;
    if (!on && h.fx === 'puddle') return; // 포자 비 독 장판: 덩어리 예고와 겹침
    const soon = !on && h.warnUntil - w.t < 0.3 ? (Math.floor(w.t / 0.06) % 2 ? 1 : 0.5) : 1, o = { p, on, time: w.t, alpha: (on ? 1 : 0.92) * soon };
    if (s.k === 'safe') {
      fx.field(ARENA_R, s.circles, 0xc01818, { ...o, alpha: 0.9 });
      for (const c of s.circles) { fx.circle(c.x, c.y, c.r * (1 + 0.03 * Math.sin(w.t * 5)), TONE.safe, { on: true, time: w.t, alpha: c.r > 200 ? 0.45 : 0.9, lift: 1 }); if (c.r <= 200) fx.put('column', c.x, c.y, 0, [c.r * 0.02, 1.1, c.r * 0.02], 0, 0, 0, 0x209050); }
    } else if (s.k === 'circle') {
      fx.circle(s.x, s.y, s.r, color, { ...o, style: h.pull ? 2 : on && h.tick ? 1 : 0 });
      if (lethal) fx.img('fx_skull', s.x, s.y, Math.min(s.r * 0.8, 120), Math.min(s.r * 0.8, 120), { alpha: 0.95, depth: 3 });
    } else if (s.k === 'rect') {
      fx.rect(s.x, s.y, s.len, s.w, s.angle, color, { ...o, style: 3 });
      if (lethal) { const k = Math.min(s.w * 0.8, 100); fx.img('fx_skull', s.x + Math.cos(s.angle) * s.len / 2, s.y + Math.sin(s.angle) * s.len / 2, k, k, { alpha: 0.95, depth: 3 }); }
    } else fx.tri(s.pts, color, o);
  }

  /** 보스 장판에서 솟는 것: 뿌리·모래 기둥·솟음·촉수·번개·떨어지는 덩어리·회오리 */
  private body3d(w: World, h: Hazard) {
    const s = h.shape, fx = this.fx, k = (w.t - h.warnUntil) / BURST, T = THEME[this.boss]; // k < 0 예고 중, 0 ~ 1 터진 뒤
    if (s.k === 'circle') {
      const { x, y, r } = s;
      if (h.chase && k >= 0) { fx.storm(x, y, r, w.t, 0xe0b878); if (Math.random() < 0.5) fx.burst(x, y, 10, 1, { color: 0xe0b878, speed: 1.6, up: 2.4, size: 0.24, life: 0.7, spread: r }); }
      if (h.fx === 'drop' && k < 0) { // 하늘에서 떨어지는 홀씨 덩어리
        const p = progress(w, h), z = 700 * (1 - p * p);
        fx.put('orb', x, y, z + 20, r * 0.0052, 0, w.t * 3, 0, 0x9040d0);
        fx.img('fx_tele_fill', x, y, r * 2 * p, r * 2 * p, { tint: 0x000000, alpha: 0.6, depth: 1 });
        if (Math.random() < 0.3) fx.burst(x, y, z + 30, 1, { color: 0xb060ff, speed: 0.4, up: 0.3, size: 0.2, add: true });
      } else if (h.fx === 'puddle' && k >= 0) {
        fx.img('fx_puddle', x, y, r * 2.1, r * 2.1, { rot: w.t * 0.3, tint: 0x9a40d0, alpha: 0.8, depth: 1 });
        if (Math.random() < 0.12) fx.burst(x, y, 6, 1, { color: 0xc070ff, speed: 0.2, up: 0.9, grav: -0.3, size: 0.2, life: 0.9, spread: r * 0.8, add: true });
      } else if (h.fx === 'root' && k >= 0 && k < 1) {
        const n = 5 + Math.round(r / 40);
        for (let j = 0; j < n; j++) { const a = rnd(h.id, j) * 6.283, d = r * 0.78 * Math.sqrt(rnd(h.id, j + 9)), u = up(k); fx.put('root', x + Math.cos(a) * d, y + Math.sin(a) * d, -10, [r * 0.011, r * 0.017 * u * (0.7 + 0.6 * rnd(h.id, j + 30)) + 0.01, r * 0.011], a, 0.3 * Math.sin(j * 3), 0.25 * Math.cos(j * 5)); }
      } else if (h.fx === 'pillar' && k >= 0 && k < 1) fx.put('pillar', x, y, -4, [r * 0.0165, r * 0.027 * up(k) + 0.01, r * 0.0165], h.id);
      else if (h.fx === 'rise') {
        if (k < 0) { // 들끓는 모래
          fx.img('fx_puddle', x, y, r * 1.9 * (0.94 + 0.06 * Math.sin(w.t * 14)), r * 1.9, { rot: w.t * 2, tint: 0xd09a50, alpha: 0.85, depth: 1 });
          if (Math.random() < 0.6) fx.burst(x, y, 6, 2, { color: T.dust, speed: 0.6, up: 2, size: 0.26, spread: r * 0.8 });
        } else if (k < 1) fx.put('pillar', x, y, -4, [r * 0.013, r * 0.02 * up(k) + 0.01, r * 0.013], h.id);
      }
      if (k >= 0 && k < 1 && !h.tick && !h.pull && h.dmg >= HIT.normal) for (let j = 0; j < 9; j++) { // 튀는 돌
        const a = (j / 9) * 6.283 + rnd(h.id, j), d = r * (0.3 + (0.7 + 0.5 * rnd(h.id, j + 40)) * k);
        fx.put('shard', x + Math.cos(a) * d, y + Math.sin(a) * d, 90 * Math.sin(k * Math.PI) * (0.5 + rnd(h.id, j + 50)), (0.6 + rnd(h.id, j + 60)) * (1 - k * k * 0.8), a, k * 8 + j, k * 6, T.shard);
      }
    } else if (s.k === 'rect') {
      if (h.fx === 'tentacle') { // 예고 끝무렵 치켜들었다가 터지는 순간 내리침, 끝나면 빠져나감
        const left = h.warnUntil - w.t, rise = Math.min(1, Math.max(0, 1 - (left - 0.12) / 0.55)), slam = Math.min(1, Math.max(0, 1 - left / 0.12)), out = Math.min(1, Math.max(0, (h.activeUntil - w.t) / 0.12));
        if (rise > 0) fx.tentacle(s.x, s.y, s.angle, s.len * rise * (0.35 + 0.65 * slam) * (0.3 + 0.7 * out), s.w * 0.95, 0.95 * (1 - slam * slam), w.t);
      } else if (h.fx === 'bolt' && k >= 0 && k < 1) {
        const f = Math.floor(w.t * 30) % 3;
        fx.img('fx_bolt', s.x, s.y, s.len, s.w * (1.5 + 0.3 * f), { rot: s.angle, ox: 0, tint: 0xfff080, alpha: (1 - k) * (f ? 1 : 0.6), add: true, depth: 9 });
        for (let j = 0; j < 4; j++) { const d = s.len * rnd(h.id + Math.floor(w.t * 20), j); fx.img('fx_spark', s.x + Math.cos(s.angle) * d, s.y + Math.sin(s.angle) * d, 70, 70, { rot: j, tint: 0xc0f0ff, alpha: 1 - k, add: true, up: 30 }); }
      }
    }
  }

  /** 터진 자리: 0.15초 밝은 번쩍임, 피해가 보통 이상이면 빛나는 금 자국 0.9초 */
  private drawMarks(w: World) {
    const fx = this.fx;
    this.marks = this.marks.filter(m => w.t - m.t0 < 0.9);
    for (const m of this.marks) {
      const k = w.t - m.t0, s = m.s;
      if (k < 0) continue;
      if (s.k === 'circle') {
        if (k < 0.2) { fx.img('fx_tele_fill', s.x, s.y, s.r * 2.1, s.r * 2.1, { alpha: 0.7 * (1 - k / 0.2), add: true }); fx.img('fx_shock', s.x, s.y, s.r * (1.4 + 5 * k), s.r * (1.4 + 5 * k), { tint: m.tint, alpha: 1 - k / 0.2, add: true }); }
        if (m.crack) fx.img('fx_crack', s.x, s.y, s.r * 1.9, s.r * 1.9, { tint: m.tint, alpha: 0.9 * (1 - k / 0.9), add: true, depth: 1.9 });
      } else if (s.k === 'rect') {
        if (k < 0.15) fx.rect(s.x, s.y, s.len, s.w, s.angle, 0xffffff, { on: true, alpha: 0.7 * (1 - k / 0.15) });
        if (m.crack) fx.img('fx_crack', s.x + Math.cos(s.angle) * s.len / 2, s.y + Math.sin(s.angle) * s.len / 2, s.len, s.w * 1.4, { rot: s.angle, tint: m.tint, alpha: 0.8 * (1 - k / 0.9), add: true, depth: 1.9 });
      }
    }
  }

  /** 내 스킬 장판: 범위 대신 연출. 한 번 띄우는 것(베기·갈라짐·충격파·폭발·유성 떨어짐)은 shows 에, 남는 것(화살비·성좌·유성 예고)은 매 프레임 */
  private skill(w: World, h: Hazard): boolean {
    const s = h.shape, fx = this.fx, c = TONE.mine;
    const once = (kind: Show, x: number, y: number, a: number, len: number, wd: number) => {
      if (this.shown.has(h)) return;
      this.shown.add(h);
      this.shows.push({ kind, x, y, a, len, w: wd, h: 0, t0: w.t });
      if (kind === 'fissure') for (let j = 1; j <= 6; j++) fx.burst(x + Math.cos(a) * len * j / 6, y + Math.sin(a) * len * j / 6, 8, 5, { color: j % 2 ? GOLD : 0xc8b48c, speed: 1.4, up: 3.4, size: 0.2, add: j % 2 === 1 });
      else if (kind === 'shock' || kind === 'blast' || kind === 'boom') { const t = kind === 'shock' ? GOLD : kind === 'blast' ? BLAST : PALE; fx.burst(x, y, 20, 26, { color: t, speed: len * 0.045, up: 4, size: 0.2, life: 0.6, add: true }); fx.light(x, y, 80, t, 24); }
    };
    if (s.k === 'rect' && (h.fx === 'slash' || h.fx === 'fissure')) { once(h.fx, s.x, s.y, s.angle, s.len, s.w); return true; }
    if (s.k === 'tri' && h.fx === 'stars') { // 세 별 + 잇는 빛줄 + 옅은 채움
      fx.tri(s.pts, c, { on: true, alpha: 0.75, time: w.t });
      s.pts.forEach((p, i) => {
        const k = 74 + 12 * Math.sin(w.t * 6 + i * 2);
        fx.img('fx_spark', p.x, p.y, k, k, { rot: w.t * 1.5 + i, tint: 0xd0f0ff, add: true, up: 60 });
        fx.put('column', p.x, p.y, 0, [0.22, 2.2, 0.22], 0, 0, 0, 0x60b8ff);
      });
      if (Math.random() < 0.5) { const p = s.pts[Math.floor(Math.random() * 3)]; fx.burst(p.x, p.y, 20, 1, { color: PALE, speed: 0.8, up: 1.4, grav: 0, add: true, spread: 60 }); }
      return true;
    }
    if (s.k !== 'circle') return false;
    if (h.fx === 'rain') { // 도는 룬 + 쏟아지는 화살
      fx.circle(s.x, s.y, s.r, c, { on: true, alpha: 0.7, time: w.t, style: 1 });
      for (let j = 0; j < 14; j++) {
        const ph = (w.t * 2.6 + rnd(h.id, j)) % 1, i = Math.floor(w.t * 2.6 + rnd(h.id, j)), a = rnd(h.id + i, j + 9) * 6.283, r = Math.sqrt(rnd(h.id + i, j + 19)) * s.r * 0.9, x = s.x + Math.cos(a) * r, y = s.y + Math.sin(a) * r;
        fx.put('arrow', x, y, 420 * (1 - ph), 1, 0, -Math.PI / 2);
        if (ph > 0.9) fx.img('fx_shock', x, y, 60, 60, { tint: c, alpha: 0.6, add: true });
      }
      return true;
    }
    if (h.fx === 'meteor') { // 떨어질 자리: 옅은 원 + 떨어지는 별, 떨어지면 번쩍임 + 충격파
      if (w.t < h.warnUntil) {
        const p = progress(w, h), z = 650 * (1 - p);
        fx.circle(s.x, s.y, s.r, c, { p, alpha: 0.6, time: w.t });
        fx.put('star', s.x + z * 0.35, s.y - z * 0.25, z, 2.2, w.t * 5, w.t * 6);
        fx.burst(s.x + z * 0.35, s.y - z * 0.25, z, 1, { color: 0x70c0ff, speed: 0.3, up: 0.6, grav: 0, size: 0.32, life: 0.4, add: true });
      } else once('boom', s.x, s.y, 0, s.r, 0);
      return true;
    }
    if (h.fx === 'shock' || h.fx === 'blast') { once(h.fx, s.x, s.y, 0, s.r, 0); return true; }
    return false;
  }

  /** 빠르게 움직이면(초당 600 넘게) 뒤에 바람 줄기, 한 번에 150 넘게 옮기면 떠난·도착한 자리에 반짝임 */
  private motion(w: World, id: number, x: number, y: number, alive: boolean) {
    const last = this.lastPos.get(id);
    this.lastPos.set(id, { x, y, t: w.t });
    if (!last || !alive || w.t <= last.t) return;
    const d = Math.hypot(x - last.x, y - last.y), o = { a: 0, len: 0, w: 0, h: 60, t0: w.t };
    if (d > 150) {
      for (const p of [last, { x, y }]) { this.shows.push({ kind: 'spark', ...o, x: p.x, y: p.y }); this.fx.burst(p.x, p.y, 60, 16, { color: PALE, speed: 2, up: 2, size: 0.18, add: true, grav: 1 }); }
      return;
    }
    if (d / (w.t - last.t) > 600) this.shows.push({ ...o, kind: 'trail', x, y, a: Math.atan2(y - last.y, x - last.x) });
  }

  private drawShows(w: World) {
    const fx = this.fx;
    this.shows = this.shows.filter(o => w.t - o.t0 < SHOW_LIFE[o.kind]);
    for (const o of this.shows) {
      const k = (w.t - o.t0) / SHOW_LIFE[o.kind], c = Math.cos(o.a), n = Math.sin(o.a);
      switch (o.kind) {
        case 'slash': { // 앞쪽 초승달 (흰빛 두 겹)
          const d = o.len * (0.45 + 0.25 * k);
          for (let j = 0; j < 2; j++) fx.img('fx_slash', o.x + c * d, o.y + n * d, o.len * 1.1, o.w * (1.2 + 0.2 * k), { rot: o.a, tint: j ? 0xffffff : PALE, alpha: 1 - k * k, add: true, depth: 8 + j * 3 });
          break;
        }
        case 'fissure': { // 앞으로 뻗는 금빛 땅 갈라짐 + 솟는 돌
          const L = o.len * Math.min(1, k / 0.35), a = k < 0.6 ? 1 : (1 - k) / 0.4;
          fx.img('fx_fissure', o.x, o.y, L, o.w * 0.95, { rot: o.a, ox: 0, tint: GOLD, alpha: a, add: true, depth: 2.3 });
          for (let j = 1; j <= 8; j++) if (j / 8 * o.len <= L) { const q = Math.min(1, Math.max(0, k / 0.35 - j / 8) * 3), side = j % 2 ? 1 : -1; fx.put('shard', o.x + c * o.len * j / 8 - n * side * o.w * 0.22, o.y + n * o.len * j / 8 + c * side * o.w * 0.22, 6, [1.2, 3.4 * q * a + 0.01, 1.2], j, 0.3 * side, 0.2, 0xb8a080); }
          break;
        }
        case 'shock': // 심판의 일격 착지: 퍼지는 금빛 고리 + 빛나는 금
          fx.img('fx_shock', o.x, o.y, o.len * 2 * (0.4 + 0.8 * k), o.len * 2 * (0.4 + 0.8 * k), { tint: GOLD, alpha: 1 - k, add: true, depth: 2.4 });
          fx.img('fx_crack', o.x, o.y, o.len * 1.8, o.len * 1.8, { tint: GOLD, alpha: 0.9 * (1 - k), add: true, depth: 1.9 });
          fx.put('column', o.x, o.y, 0, [o.len * 0.016 * (1 + k), 2.6 * (1 - k), o.len * 0.016 * (1 + k)], 0, 0, 0, GOLD);
          break;
        case 'blast': // 폭발 화살: 주황 번쩍임 + 고리
        case 'boom': { // 유성: 청록 번쩍임 + 고리
          const t = o.kind === 'blast' ? BLAST : PALE, d = o.len * 2;
          fx.img('fx_tele_fill', o.x, o.y, d * (0.6 + 0.5 * k), d * (0.6 + 0.5 * k), { tint: t, alpha: 0.8 * (1 - k), add: true, depth: 2.4 });
          fx.img('fx_shock', o.x, o.y, d * (0.5 + 0.7 * k), d * (0.5 + 0.7 * k), { tint: t, alpha: 1 - k, add: true, depth: 2.6 });
          fx.img('fx_tele_fill', o.x, o.y, d * (0.5 + 0.5 * k), d * (0.5 + 0.5 * k), { tint: t, alpha: 0.7 * (1 - k) ** 2, add: true, up: 45 });
          break;
        }
        case 'trail': // 지나간 뒤쪽 바람 줄기
          fx.img('fx_streak', o.x, o.y, 90, 40, { rot: o.a, ox: 1, tint: 0xffffff, alpha: 0.6 * (1 - k), add: true, depth: 7 });
          break;
        case 'spark': { const z = 110 * (0.6 + 0.6 * k); fx.img('fx_spark', o.x, o.y, z, z, { rot: k * 2, tint: PALE, alpha: 1 - k, add: true, up: o.h }); break; } // 순간이동 별가루
        case 'hit': { const z = 130 * (0.5 + 0.7 * k); fx.img('fx_spark', o.x, o.y, z, z, { rot: o.a, tint: 0xfff0b0, alpha: 1 - k, add: true, up: o.h }); break; } // 내 타격: 맞은 자리 불꽃
      }
    }
  }

  /** 실제조준으로 끄는 동안: 방향 스킬은 내 자리에서 닿는 데까지 띠, 자리 스킬은 떨어질 원 */
  private aimMark(m?: { x: number; y: number }) {
    const a = this.preview;
    if (!a || !m) return;
    if (isPoint(a.s)) this.fx.circle(m.x + a.x, m.y + a.y, areaR(a.s), 0xffffff, { on: true, alpha: 0.6, lift: 2 });
    else this.fx.rect(m.x, m.y, Math.hypot(a.x, a.y), a.s.kind === 'wave' ? a.s.w : 26, Math.atan2(a.y, a.x), 0xffffff, { on: true, alpha: 0.55, lift: 2 });
  }
}
