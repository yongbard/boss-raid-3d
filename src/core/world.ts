// 규칙 한 조각(dt) 진행. 화면·서버와 무관한 순수 코드
import type { Add, Aim, Boss, Bullet, CastKey, Fx, Src, GameEvent, Hazard, Mods, Player, PlayerInput, PlayerSpec, Shape, Shot, SkillKey, SkillSpec, Slot, World } from './types';
import { ITEM } from '../data/items';
import { makeRng } from './rng';
import { clampToArena, contains } from './geom';
import { DEFAULT_SPEC, PLAYER } from '../data/player';
import { HARD_MODS } from '../data/difficulty';
import { armorFactor } from './stats';
import { aimAt, hidden, targets } from './aim';
import { addGauge, bossTick, counterOpen, groggy, tryCounter } from './boss';
import { GROGGY } from '../data/groggy';
import { RUNE } from '../data/runes';

export function createWorld(seed: number, playerCount: number, bossFactory: (w: World) => Boss[],
  opts: { specs?: PlayerSpec[]; items?: Slot[][]; mods?: Mods } = {}): World {
  const w: World = {
    t: 0, rng: makeRng(seed), nextId: playerCount, players: [], bosses: [], hazards: [], bullets: [], adds: [], shots: [],
    split: false, result: 'playing', bossInvulnerable: false, pendingEvents: [], mods: opts.mods ?? HARD_MODS, fogUntil: 0,
  };
  for (let i = 0; i < playerCount; i++) {
    const spec = opts.specs?.[i] ?? DEFAULT_SPEC;
    w.players.push({
      id: i, x: (i - (playerCount - 1) / 2) * PLAYER.spacing, y: PLAYER.startY,
      hp: spec.maxHp, maxHp: spec.maxHp, alive: true, invulnUntil: 0, nextShotAt: 0, spec,
      dirX: 0, dirY: -1, shieldUntil: 0, rageUntil: 0, items: (opts.items?.[i] ?? []).map(s => ({ ...s })),
      mana: spec.maxMana, cds: { w: 0, e: 0, r: 0 }, stacks: 0, stackUntil: 0, inkUntil: 0, cleanUntil: 0,
    });
  }
  w.bosses = bossFactory(w);
  return w;
}

export function addHazard(w: World, shape: Shape,
  o: { warn: number; active: number; dmg: number; tick?: number; slow?: number; byPlayer?: boolean; stun?: number; fx?: Fx; delay?: number }): Hazard {
  const k = o.byPlayer ? 1 : w.mods.warn, warn = o.warn * k; // 난이도 예고 배율은 보스 장판만
  const from = w.t + (o.delay ?? 0) * k; // delay = 예고가 보이기 시작할 때까지 (공략 패턴의 다음 조각)
  const h: Hazard = {
    id: w.nextId++, shape, warnFrom: from, warnUntil: from + warn, activeUntil: from + warn + o.active, dmg: o.dmg, byPlayer: o.byPlayer,
    tick: o.tick, slow: o.slow, stun: o.stun, fx: o.fx, hit: new Set(), lastTick: new Map(),
  };
  w.hazards.push(h);
  return h;
}

/** 도는 사각형(회전 촉수)의 t 시각 각도: 시각으로만 계산해 폰마다 같다 */
export const spinAngle = (h: Hazard, t: number) => {
  const s = h.spin!;
  return s.a0 + s.v * (Math.min(t, s.flip) - s.t0) - s.v * Math.max(0, t - s.flip);
};

/** 늦게 시작하는 탄(from)은 그 전에는 멈춰 있고 맞지 않는다 */
export const started = (w: World, b: Bullet) => b.from === undefined || b.from <= w.t;
export const isActive = (w: World, h: Hazard) => w.t >= h.warnUntil && w.t < h.activeUntil;

/** 분노 시간(expert): enrage.at 초가 지나면 받는 피해가 초마다 perSec 씩 늘어남 */
export const enrageMul = (w: World) => {
  const e = w.mods.enrage;
  return e && w.t > e.at ? 1 + (w.t - e.at) * e.perSec : 1;
};

/** invuln: 맞은 뒤 무적을 따지고 새로 건다 (탄·졸개). 장판은 자기 규칙(한 번 / tick)이 있어 따지지 않는다.
 *  from 이 있으면 그 반대쪽으로 knock 만큼 밀림 (돌진·도약 중이면 안 밀림) */
export function damage(w: World, p: Player, dmg: number, ev: GameEvent[], invuln: boolean, from?: { x: number; y: number }) {
  if (!p.alive || dmg <= 0 || w.t < p.shieldUntil) return;
  if (invuln) {
    if (w.t < p.invulnUntil) return;
    p.invulnUntil = w.t + PLAYER.invuln;
  }
  if (p.spec.dodge && w.rng() < p.spec.dodge) return; // 장비 회피: 무적 검사 뒤라 피해도 무적은 걸림
  dmg *= w.mods.bossDmg * enrageMul(w) * armorFactor(p.spec.armor) * (p.spec.passive.kind === 'tough' ? p.spec.passive.mul : 1);
  p.hp = Math.max(0, p.hp - dmg);
  ev.push({ type: 'hit', playerId: p.id, dmg });
  const d = from ? Math.hypot(p.x - from.x, p.y - from.y) : 0;
  if (from && d > 0 && !p.dash) p.dash = { dx: (p.x - from.x) / d, dy: (p.y - from.y) / d, left: PLAYER.knock, speed: PLAYER.knockSpeed, dmg: 0, stun: 0, noHit: true };
}

/** 스킬 피해 배율: 분노 물약 × 점성술사 쌓기 (쓰는 순간 계산) */
function power(w: World, p: Player): number {
  const pv = p.spec.passive, stacks = pv.kind === 'stack' && w.t < p.stackUntil ? p.stacks : 0;
  return (w.t < p.rageUntil ? ITEM.rageMul : 1) * (1 + (pv.kind === 'stack' ? pv.per : 0) * stacks) * (1 + (p.amp ?? 0))
    * (p.spec.legend === 'pact' ? RUNE.pact.dmg : 1);
}

/** 스킬 값 치르기: 보통 마나, 전설 피의 계약이면 체력 (값보다 많을 때만) */
export const canPay = (p: Player, mana: number) => p.spec.legend === 'pact' ? p.hp > mana * RUNE.pact.hpPerMana : p.mana >= mana;
function pay(p: Player, mana: number) {
  if (p.spec.legend === 'pact') p.hp -= mana * RUNE.pact.hpPerMana;
  else p.mana -= mana;
}

/** 소비 아이템 한 칸 쓰기. 빈 칸이면 아무 일 없음, 다 쓰면 칸을 지워 뒤 칸이 당겨진다 */
function useItem(w: World, p: Player, i: number, ev: GameEvent[]) {
  const s = p.items[i];
  if (!s) return;
  if (s.id === 'hp') p.hp = Math.min(p.maxHp, p.hp + p.maxHp * ITEM.hpHeal);
  else if (s.id === 'mana') p.mana = Math.min(p.spec.maxMana, p.mana + p.spec.maxMana * ITEM.manaHeal);
  else if (s.id === 'cleanse') { p.inkUntil = 0; p.cleanUntil = w.t + ITEM.cleanseTime; for (const a of w.adds) if (a.trap === p.id && a.hp > 0) hurt(w, a, a.hp, ev); } // 방장 폰에서도 풀리게 피해로
  else if (s.id === 'shield') p.shieldUntil = w.t + ITEM.shieldTime;
  else if (s.id === 'rage') p.rageUntil = w.t + ITEM.rageTime;
  else { p.x += p.dirX * ITEM.blinkDist; p.y += p.dirY * ITEM.blinkDist; clampToArena(p, PLAYER.r); }
  if (--s.n <= 0) p.items.splice(i, 1);
  ev.push({ type: 'item', playerId: p.id, item: s.id });
}

/** 보스·졸개 피해는 모두 여기로. 보스 무적(성능 시험)이면 보스는 안 깎는다. stun 은 보스만 기절.
 *  ev 를 주면 dmg 사건을 넣는다 (멀티에서 방장에게 보냄). tick = 계속 장판의 한 번 (그리는 쪽이 타격감을 작게), 'first' = 그 대상 첫 틱(카운터 됨).
 *  src = 낸 스킬(카운터는 W·E, 룬 맞음 효과), g = 게이지 배율(손님 분쇄) */
export function hurt(w: World, t: Boss | Add, dmg: number, ev?: GameEvent[], stun?: number, tick?: boolean | 'first', src?: Src, guest = false, g = 1) {
  const isBoss = w.bosses.includes(t as Boss), m = src?.mod, gm = g * (m?.gauge ?? 1), b = t as Boss;
  if (isBoss && m?.exec && b.hp < b.maxHp * RUNE.execAt) dmg *= 1 + m.exec; // 룬 처형 (사건에 곱한 값: 방장은 다시 안 곱함)
  if (isBoss && src && groggy(w, b) && w.players[src.by]?.spec.legend === 'reaper') dmg *= RUNE.reaper; // 전설 처형자 (방장 applyDmg 는 by -1 이라 다시 안 곱함)
  if (!(w.bossInvulnerable && isBoss)) t.hp -= dmg * (isBoss && groggy(w, b) ? GROGGY.dmgMul : 1); // 그로기 중 2배 (사건은 곱하기 전 값: 방장이 다시 곱함)
  if (isBoss && !w.follower) addGauge(w, b, dmg * gm, stun); // 손님은 방장 값을 받음
  if (stun && isBoss) b.stunUntil = Math.max(b.stunUntil ?? 0, w.t + stun);
  if (m?.frost && isBoss) b.slowUntil = Math.max(b.slowUntil ?? 0, w.t + m.frost);
  const we = src?.key === 'w' || src?.key === 'e' ? src.key : undefined; // 카운터는 W·E 만, 틱 장판은 첫 틱만
  const countered = !!we && isBoss && tick !== true && (w.follower ? counterOpen(w, b, true) : tryCounter(w, b, guest)); // 손님은 받은 틈으로 미리 봄 (룬 카운터 강화)
  ev?.push({ type: 'dmg', target: t.id, dmg, ...(stun ? { stun } : {}), ...(tick ? { tick: true as const } : {}), ...(we ? { key: we } : {}), ...(gm !== 1 ? { g: gm } : {}), ...(m?.frost ? { slow: m.frost } : {}) });
  if (m) onHit(w, t, dmg, src!, !!tick);
  if (countered && m?.riposte) { // 룬 카운터 강화: 덤 피해(출처 없음) + 이 스킬 쿨 초기화
    hurt(w, t, dmg * m.riposte, ev);
    const p = w.players[src!.by];
    if (p && !p.remote) p.cds[we!] = w.t;
  }
}

/** 룬 맞음 효과 (효과로 생긴 피해는 src 가 없어 다시 부르지 않음). 불꽃은 틱에도, 나머지는 틱이 아닐 때만 */
function onHit(w: World, t: Boss | Add, dmg: number, src: Src, tick: boolean) {
  const m = src.mod!, p = w.players[src.by], mine = !!p && !p.remote && p.alive; // 흡혈·마나 흡수·증폭·이어치기는 이 폰의 사람만
  if (mine && m.leech) p.hp = Math.min(p.maxHp, p.hp + dmg * m.leech);
  if (m.burn) {
    const n = Math.round(RUNE.burn.time / RUNE.burn.tick);
    (w.burns ??= []).push({ target: t.id, per: (dmg * m.burn) / n, next: w.t + RUNE.burn.tick, until: w.t + RUNE.burn.time });
  }
  if (tick) return;
  if (m.bolt) addHazard(w, { k: 'circle', x: t.x, y: t.y, r: RUNE.bolt.r }, { warn: RUNE.bolt.delay, active: 0.1, dmg: dmg * m.bolt, byPlayer: true, fx: 'shock' });
  if (m.blast) addHazard(w, { k: 'circle', x: t.x, y: t.y, r: RUNE.blastR }, { warn: 0, active: 0.1, dmg: dmg * m.blast, byPlayer: true, fx: 'blast' });
  if (!mine) return;
  if (m.siphon) p.mana = Math.min(p.spec.maxMana, p.mana + m.siphon);
  if (m.amp) p.amp = Math.max(p.amp ?? 0, m.amp);
  if (m.link) p.nextShotAt = Math.min(p.nextShotAt, w.t);
}

/** 내 스킬 장판 (메아리면 echoDelay 뒤 같은 자리에 하나 더, 메아리의 메아리는 없음) */
function myZone(w: World, shape: Shape, o: { warn: number; active: number; dmg: number; tick?: number; stun?: number; fx?: Fx }, src: Src) {
  addHazard(w, shape, { ...o, byPlayer: true }).src = src;
  const e = src.mod?.echo;
  if (e) addHazard(w, structuredClone(shape), { ...o, warn: o.warn + RUNE.echoDelay, dmg: o.dmg * e, byPlayer: true }).src = { ...src, mod: { ...src.mod, echo: undefined } };
}

/** 움직임 스킬이 끝남: 룬 잔상(지나간 길 장판)·착지 충격 */
function moveEnd(w: World, p: Player, from: { x: number; y: number }, src?: Src) {
  const m = src?.mod;
  if (!m?.base) return;
  const s = { key: src!.key, by: p.id };
  const len = Math.hypot(p.x - from.x, p.y - from.y);
  if (m.trail && len > 1)
    addHazard(w, { k: 'rect', x: from.x, y: from.y, angle: Math.atan2(p.y - from.y, p.x - from.x), len, w: RUNE.trail.w },
      { warn: 0, active: RUNE.trail.time, dmg: m.base * m.trail, tick: RUNE.trail.tick, byPlayer: true }).src = s;
  if (m.quake) addHazard(w, { k: 'circle', x: p.x, y: p.y, r: RUNE.quakeR }, { warn: 0, active: 0.1, dmg: m.base * m.quake, byPlayer: true, fx: 'shock' }).src = s;
}

export { hidden };

/** 쓸 수 있는 시각: cds = 모두 찼을 시각, 룬 충전이면 그보다 (충전 - 1) × 쿨 앞서 한 번 */
export const readyAt = (p: Player, k: SkillKey, s: SkillSpec) => p.cds[k] - ((s.mod?.charges ?? 1) - 1) * s.cd;

/** 스킬을 쓴 뒤: 룬 희생(체력, 1 아래로 안 감), 증폭은 썼으니 지움 */
function spent(p: Player, s: SkillSpec) {
  if (s.mod?.blood) p.hp = Math.max(1, p.hp - p.maxHp * s.mod.blood);
  p.amp = undefined;
}

/** W·E·R: 배웠고, 대기가 끝났고, 마나가 있고, 효과를 냈을 때만 마나·대기를 쓴다 */
function castSkill(w: World, p: Player, k: SkillKey, aim?: Aim) {
  const s = p.spec[k];
  if (!s || w.t < readyAt(p, k, s) || !canPay(p, s.mana) || !applySkill(w, p, s, k, aim)) return;
  pay(p, s.mana);
  p.cds[k] = Math.max(p.cds[k], w.t) + s.cd;
  spent(p, s);
  if (k !== 'r') mirror(w, p, k, aim);
  else if (p.spec.legend === 'rewind') { p.cds.w = Math.min(p.cds.w, w.t); p.cds.e = Math.min(p.cds.e, w.t); p.nextShotAt = Math.min(p.nextShotAt, w.t); }
  else if (p.spec.legend === 'shadow') p.shadow = { x: p.x, y: p.y, until: w.t + RUNE.shadow.time };
  if (s.mod?.repeat) p.repeat = { at: w.t + RUNE.repeatDelay, k, to: aimAt(w, p, s, aim), mul: s.mod.repeat };
  const pv = p.spec.passive;
  if (pv.kind === 'stack') { // 이번 스킬은 쌓기 전 배율, 다음 스킬부터 +1
    p.stacks = Math.min(pv.max, (w.t < p.stackUntil ? p.stacks : 0) + 1);
    p.stackUntil = w.t + pv.keep;
  }
}

/** 스킬 효과. 쓰지 못하면 false. mul = 피해 배율(룬 반복) */
function applySkill(w: World, p: Player, s: SkillSpec, k: SkillKey, aim?: Aim, mul = 1): boolean {
  const src: Src = { key: k, by: p.id, ...(s.mod ? { mod: s.mod } : {}) }, pow = power(w, p) * mul;
  switch (s.kind) {
    case 'blink': {
      const t = aimAt(w, p, s, aim), d = Math.hypot(t.x - p.x, t.y - p.y), from = { x: p.x, y: p.y };
      if (d > 0) { p.x += (t.x - p.x) / d * s.dist; p.y += (t.y - p.y) / d * s.dist; clampToArena(p, PLAYER.r); }
      p.shieldUntil = Math.max(p.shieldUntil, w.t + s.time);
      moveEnd(w, p, from, src);
      return true;
    }
    case 'wave': wave(w, p, s, src, pow, aim); return true;
    case 'dash': case 'leap': {
      const t = aimAt(w, p, s, aim), d = Math.hypot(t.x - p.x, t.y - p.y), from = { x: p.x, y: p.y };
      const dx = d > 0 ? (t.x - p.x) / d : p.dirX, dy = d > 0 ? (t.y - p.y) / d : p.dirY;
      p.dash = s.kind === 'dash' ? { dx, dy, left: s.dist, speed: s.speed, dmg: s.dmg * pow, stun: s.stun, src, from }
        : { dx, dy, left: d, speed: s.speed, dmg: 0, stun: 0, noHit: true, land: { dmg: s.dmg * pow, r: s.r, stun: s.stun }, src, from };
      return true;
    }
    case 'zone': {
      const t = aimAt(w, p, s, aim);
      const shape: Shape = s.shape === 'circle' ? { k: 'circle', x: t.x, y: t.y, r: s.size }
        : { k: 'tri', pts: [0, 1, 2].map(i => ({ x: t.x + Math.cos(-Math.PI / 2 + i * 2 * Math.PI / 3) * s.size, y: t.y + Math.sin(-Math.PI / 2 + i * 2 * Math.PI / 3) * s.size })) };
      myZone(w, shape, { warn: 0, active: s.time, dmg: s.dmg * pow, tick: s.tick, fx: s.shape === 'tri' ? 'stars' : s.tick ? 'rain' : 'blast' }, src);
      return true;
    }
    case 'meteors': {
      const t = aimAt(w, p, s, aim);
      for (let i = 0; i < s.count; i++) {
        const a = w.rng() * Math.PI * 2, d = Math.sqrt(w.rng()) * s.spread;
        myZone(w, { k: 'circle', x: t.x + Math.cos(a) * d, y: t.y + Math.sin(a) * d, r: s.r },
          { warn: s.over * i / s.count, active: 0.2, dmg: s.dmg * pow, fx: 'meteor' }, src);
      }
      return true;
    }
    case 'backshot': { // 겨눈 쪽 반대로 뛰면서 겨눈 쪽으로 화살을 부채꼴로 (룬 갈래·다중은 화살 수)
      const t = aimAt(w, p, s, aim);
      const a = Math.atan2(t.y - p.y, t.x - p.x), n = s.arrows + (s.mod?.extra ?? 0);
      p.dash = { dx: -Math.cos(a), dy: -Math.sin(a), left: s.dist, speed: s.speed, dmg: 0, stun: 0, noHit: true, src, from: { x: p.x, y: p.y } };
      for (let i = 0; i < n; i++) {
        const b = a + (i - (n - 1) / 2) * s.spread;
        w.shots.push({ x: p.x, y: p.y, vx: Math.cos(b) * s.speed, vy: Math.sin(b) * s.speed, dmg: s.dmg * pow, until: w.t + s.range / s.speed, by: p.id, src, back: s.mod?.ret && s.range / s.speed });
      }
      return true;
    }
    default: return false; // 쏘기는 Q 전용
  }
}

/** 방패 강타·대지 가르기: 내 자리에서 겨눈 쪽 사각형, 바로 한 번 */
function wave(w: World, p: Player, s: Extract<SkillSpec, { kind: 'wave' }>, src: Src, pow: number, aim?: Aim) {
  const t = aimAt(w, p, s, aim);
  myZone(w, { k: 'rect', x: p.x, y: p.y, angle: Math.atan2(t.y - p.y, t.x - p.x), len: s.len, w: s.w },
    { warn: 0, active: 0.1, dmg: s.dmg * pow, fx: s.len <= 200 ? 'slash' : 'fissure' }, src);
}

/** Q 효과: 쏘기(룬 갈래·다중이면 부채꼴로 더) 또는 강타. mul = 피해 배율(룬 반복) */
function fireQ(w: World, p: Player, aim: Aim | undefined, mul: number) {
  const q = p.spec.q, src: Src = { key: 'q', by: p.id, ...(q.mod ? { mod: q.mod } : {}) }, pow = power(w, p) * mul;
  const t = aimAt(w, p, q, aim), a = Math.atan2(t.y - p.y, t.x - p.x);
  if (q.kind !== 'shot') return wave(w, p, q, src, pow, aim);
  const n = 1 + (q.mod?.extra ?? 0);
  for (let i = 0; i < n; i++) {
    const b = a + (i - (n - 1) / 2) * RUNE.fan;
    w.shots.push({ x: p.x, y: p.y, vx: Math.cos(b) * q.speed, vy: Math.sin(b) * q.speed,
      dmg: q.dmg * pow, until: w.t + q.range / q.speed, pierce: q.pierce || undefined, hit: q.pierce ? new Set() : undefined, by: p.id, src, back: q.mod?.ret && q.range / q.speed });
  }
}

/** Q: 한 번 누르면 한 번. 겨눈 쪽으로 쏘기 또는 강타, 마나가 모자라면 안 나감 */
function castQ(w: World, p: Player, moving: boolean, aim?: Aim) {
  const q = p.spec.q;
  if (!canPay(p, q.mana)) return;
  pay(p, q.mana);
  fireQ(w, p, aim, 1);
  if (q.mod?.repeat) p.repeat = { at: w.t + RUNE.repeatDelay, k: 'q', to: aimAt(w, p, q, aim), mul: q.mod.repeat };
  if (p.spec.legend === 'twin' && p.spec.w) applySkill(w, p, p.spec.w, 'w', aim, RUNE.twin); // 쌍둥이 별: W 도 (쿨·마나 없이)
  mirror(w, p, 'q', aim);
  spent(p, q);
  const pv = p.spec.passive;
  p.nextShotAt = w.t + q.cd * (moving && pv.kind === 'moveCd' ? pv.mul : 1); // 궁수: 움직이며 쏘면 빨리
}

/** 전설 그림자 분신: 분신 자리에서 같은 곳으로 한 번 더 (피해 × 0.5). 움직이는 스킬(돌진·도약·별걸음·뒤로 뛰기)은 안 따라 함 */
function mirror(w: World, p: Player, k: CastKey, aim?: Aim) {
  const sh = p.shadow, s = k === 'q' ? p.spec.q : p.spec[k];
  if (!sh || w.t >= sh.until || !s || !(s.kind === 'shot' || s.kind === 'wave' || s.kind === 'zone' || s.kind === 'meteors')) return;
  const to = aimAt(w, p, s, aim), x = p.x, y = p.y, a = { x: to.x - sh.x, y: to.y - sh.y };
  p.x = sh.x; p.y = sh.y; // 스킬은 쓰는 사람 자리에서 나가므로 잠깐 옮김
  if (k === 'q') fireQ(w, p, a, RUNE.shadow.mul);
  else applySkill(w, p, s, k, a, RUNE.shadow.mul);
  p.x = x; p.y = y;
}

/** 룬 반복: 기다리던 스킬을 같은 곳으로 한 번 더 (마나·쿨 없이, 반복의 반복은 없음) */
function repeatCast(w: World, p: Player) {
  const r = p.repeat!, aim = { x: r.to.x - p.x, y: r.to.y - p.y };
  p.repeat = undefined;
  if (r.k === 'q') fireQ(w, p, aim, r.mul);
  else { const s = p.spec[r.k]; if (s) applySkill(w, p, s, r.k, aim, r.mul); }
}

/** 돌진 한 조각: 남은 거리만큼 가다가 보스·졸개에 닿으면 한 번 맞히고 그 자리에서 멈춘다. 도약(land)은 끝난 자리에 원 피해 */
function dashStep(w: World, p: Player, dt: number, ev: GameEvent[]) {
  const d = p.dash!, s = Math.min(d.speed * dt, d.left);
  p.x += d.dx * s; p.y += d.dy * s; d.left -= s;
  clampToArena(p, PLAYER.r);
  const hit = d.noHit ? undefined : targets(w).find(t => Math.hypot(t.x - p.x, t.y - p.y) <= t.r + PLAYER.r);
  if (hit) hurt(w, hit, d.dmg, ev, d.stun, undefined, d.src);
  if (hit || d.left <= 1e-9) {
    p.dash = undefined;
    if (d.land) myZone(w, { k: 'circle', x: p.x, y: p.y, r: d.land.r }, { warn: 0, active: 0.1, dmg: d.land.dmg, stun: d.land.stun, fx: 'shock' }, d.src ?? { key: 'r', by: p.id });
    if (d.from) moveEnd(w, p, d.from, d.src);
  }
}

/** 내 장판이 보스·졸개 몸(t.r)에 닿는지. 사각형은 길이·폭을 몸 반지름만큼 넓혀 봄 (모서리는 조금 후함) */
function touches(s: Shape, t: { x: number; y: number; r: number }): boolean {
  if (s.k === 'circle') return Math.hypot(t.x - s.x, t.y - s.y) <= s.r + t.r;
  if (s.k !== 'rect') return contains(s, t.x, t.y);
  const c = Math.cos(s.angle), n = Math.sin(s.angle), dx = t.x - s.x, dy = t.y - s.y, along = dx * c + dy * n;
  return along >= -t.r && along <= s.len + t.r && Math.abs(-dx * n + dy * c) <= s.w / 2 + t.r;
}

/** 완벽 판정 (폰마다 자기 사람): 공략이 시작되면 mechHit 를 지우고, 끝나면 살아 있고 안 닿은 사람 perfect + 1 */
function trackMech(w: World) {
  const m = w.bosses.find(b => b.mech)?.mech;
  if (m && w.mechSeen !== m.t0) {
    w.mechSeen = m.t0;
    for (const p of w.players) p.mechHit = false;
  } else if (!m && w.mechSeen !== undefined) {
    w.mechSeen = undefined;
    for (const p of w.players) if (!p.remote && p.alive && !p.mechHit) p.perfect = (p.perfect ?? 0) + 1;
  }
}

/** 룬 귀환: 탄을 거꾸로 돌려 back 초 더, 피해 × ret, 다시 맞힐 수 있게 (except = 방금 맞은 대상은 빼고). 한 번만 */
function turn(w: World, s: Shot, except?: number): boolean {
  s.vx = -s.vx; s.vy = -s.vy; s.until = w.t + s.back!; s.back = undefined;
  s.dmg *= s.src?.mod?.ret ?? 1;
  s.hit = new Set(except === undefined ? [] : [except]);
  return true;
}

/** 밀어내는 곳: 원 장판의 가운데 (사각형·안전 원·삼각형은 안 밀림) */
const center = (h: Hazard) => h.shape.k === 'circle' ? h.shape : undefined;

export function step(w: World, dt: number, inputs: PlayerInput[], think: (w: World, b: Boss) => void): GameEvent[] {
  if (w.result !== 'playing') return [];
  const ev: GameEvent[] = [];
  w.t += dt;
  for (const h of w.hazards) if (h.spin && h.shape.k === 'rect') h.shape.angle = spinAngle(h, w.t);

  for (const p of w.players) {
    const inp = inputs.find(i => i.id === p.id);
    if (!p.alive || !inp) continue;
    if (inp.item !== undefined) useItem(w, p, inp.item, ev);
    if (inp.cast && inp.cast !== 'q') castSkill(w, p, inp.cast, inp.aim);
    const len = Math.hypot(inp.mx, inp.my), k = len > 1 ? 1 / len : 1;
    if (len > 0) { p.dirX = inp.mx / len; p.dirY = inp.my / len; }
    const slow = w.t < p.cleanUntil ? 0 : Math.max(0, ...w.hazards
      .filter(h => h.slow && isActive(w, h) && contains(h.shape, p.x, p.y)).map(h => h.slow!));
    if (p.dash) dashStep(w, p, dt, ev);
    else {
      const v = p.spec.speed * (1 - slow) * dt * k;
      p.x += inp.mx * v; p.y += inp.my * v;
      for (const h of w.hazards) // 모래 늪: 가운데로 끌림 (끌림 면역 빼고)
        if (h.pull && !p.spec.pullImmune && w.t >= p.cleanUntil && h.shape.k === 'circle' && isActive(w, h) && contains(h.shape, p.x, p.y)) {
          const c = h.shape, d = Math.hypot(c.x - p.x, c.y - p.y), s = Math.min(h.pull * dt, d);
          if (d > 0) { p.x += (c.x - p.x) / d * s; p.y += (c.y - p.y) / d * s; }
        }
      clampToArena(p, PLAYER.r);
    }
    const bubble = w.adds.find(a => a.trap === p.id && a.hp > 0); // 물방울 감옥: 가운데에 묶임 (돌진·뒤로 뛰기도)
    if (bubble) { p.x = bubble.x; p.y = bubble.y; p.dash = undefined; }
    if (inp.cast === 'q' && w.t >= p.nextShotAt && !p.dash) castQ(w, p, len > 0, inp.aim);
    if (p.repeat && w.t >= p.repeat.at - 1e-9) repeatCast(w, p);
  }
  if (w.burns?.length) { // 룬 불꽃 화상
    for (const b of w.burns) {
      const t = targets(w).find(x => x.id === b.target);
      for (; t && b.next <= w.t + 1e-9 && b.next <= b.until + 1e-9; b.next += RUNE.burn.tick) hurt(w, t, b.per, ev, undefined, true);
      if (!t) b.next = Infinity;
    }
    w.burns = w.burns.filter(b => b.next <= b.until + 1e-9);
  }
  for (const p of w.players) if (p.alive && !p.remote) {
    p.hp = Math.min(p.maxHp, p.hp + p.spec.hpRegen * dt);
    p.mana = Math.min(p.spec.maxMana, p.mana + p.spec.manaRegen * dt);
  }

  for (const h of w.hazards) if (h.carry !== undefined && w.t >= h.warnUntil && h.shape.k === 'circle') {
    const b = w.bosses.find(x => x.id === h.carry);
    if (b) { b.x = h.shape.x; b.y = h.shape.y; clampToArena(b, b.r); }
    h.carry = undefined;
  }
  for (const b of w.bosses) {
    if (b.move && w.t >= b.move.at) { b.x = b.move.x; b.y = b.move.y; b.move = undefined; clampToArena(b, b.r); }
    if (!w.follower) bossTick(w, b); // 공략 끝·그로기 판정은 방장 폰만 (손님은 보스 값을 받음)
    if (hidden(w, b) || (b.stunUntil !== undefined && w.t < b.stunUntil)) continue;
    think(w, b);
    const c = b.charge;
    const k = b.slowUntil !== undefined && w.t < b.slowUntil ? 1 - RUNE.frostSlow : 1; // 룬 서리
    if (c && w.t >= c.from && w.t < c.until) { b.x += c.vx * dt * k; b.y += c.vy * dt * k; clampToArena(b, b.r); }
  }

  for (const a of w.adds) {
    let near: Player | undefined, nd = Infinity;
    for (const p of w.players) {
      const d = Math.hypot(p.x - a.x, p.y - a.y);
      if (p.alive && d < nd) { nd = d; near = p; }
    }
    if (near && nd > 0) { const s = Math.min(a.speed * dt, nd); a.x += (near.x - a.x) / nd * s; a.y += (near.y - a.y) / nd * s; }
  }
  for (const b of w.bullets) if (started(w, b)) { b.x += b.vx * dt; b.y += b.vy * dt; }
  for (const s of w.shots) { s.x += s.vx * dt; s.y += s.vy * dt; }
  for (const h of w.hazards) { // 회오리·매장: 가장 가까운 산 사람 쪽으로
    const v = h.chase ?? (h.stalk && w.t < h.stalk.until ? h.stalk.v : 0);
    if (!v || h.shape.k !== 'circle') continue;
    const c = h.shape;
    let near: Player | undefined, nd = Infinity;
    for (const p of w.players) { const d = Math.hypot(p.x - c.x, p.y - c.y); if (p.alive && d < nd) { nd = d; near = p; } }
    if (near && nd > 0) { const s = Math.min(v * dt, nd); c.x += (near.x - c.x) / nd * s; c.y += (near.y - c.y) / nd * s; clampToArena(c, c.r); }
  }

  // 내 탄 → 보스·졸개
  w.shots = w.shots.filter(s => {
    if (w.t >= s.until) return !!s.back && !s.ghost && turn(w, s);
    if (s.ghost) return true; // 다른 사람 탄: 그 사람 폰이 맞힘을 계산
    const hit = targets(w).find(t => !s.hit?.has(t.id) && Math.hypot(t.x - s.x, t.y - s.y) <= t.r);
    if (!hit) return true;
    hurt(w, hit, s.dmg, ev, undefined, undefined, s.src);
    s.hit?.add(hit.id);
    return !!s.pierce || (!!s.back && turn(w, s, hit.id));
  });

  // 장판·탄 → 사람
  for (const p of w.players) {
    if (p.remote) continue; // 인형은 그 사람 폰이 판정
    for (const h of w.hazards) {
      if (h.byPlayer || !isActive(w, h) || !contains(h.shape, p.x, p.y)) continue;
      if (h.mech && h.dmg > 0) p.mechHit = true; // 끌림만 하는 장판은 맞음이 아님
      if (h.tick) {
        const last = h.lastTick.get(p.id);
        if (last === undefined || w.t - last >= h.tick - 1e-9) { h.lastTick.set(p.id, w.t); damage(w, p, h.dmg, ev, false); } // 계속 아픈 장판은 안 밀림 (끌어당기는 늪과 싸움)
      } else if (!h.hit.has(p.id)) { h.hit.add(p.id); damage(w, p, h.dmg, ev, false, center(h)); if (h.ink && w.t >= p.shieldUntil) p.inkUntil = w.t + h.ink; }
    }
    for (const b of w.bullets)
      if (started(w, b) && Math.hypot(b.x - p.x, b.y - p.y) <= b.r + PLAYER.r) { if (b.mech) p.mechHit = true; damage(w, p, b.dmg, ev, true, b); }
    for (const a of w.adds)
      if (a.hp > 0 && Math.hypot(a.x - p.x, a.y - p.y) <= a.r + PLAYER.r) damage(w, p, a.dmg, ev, true, a);
  }

  // 내 스킬 장판 → 보스·졸개 (사람과 같은 tick / 한 번 규칙). 원·사각형은 몸에 닿으면, 삼각형은 중심이 안에 있으면
  for (const h of w.hazards) {
    if (!h.byPlayer || h.ghost || !isActive(w, h)) continue;
    const s = h.shape;
    for (const t of targets(w)) {
      if (!touches(s, t)) continue;
      if (h.tick) {
        const last = h.lastTick.get(t.id);
        if (last === undefined || w.t - last >= h.tick - 1e-9) { h.lastTick.set(t.id, w.t); hurt(w, t, h.dmg, ev, undefined, last === undefined ? 'first' : true, h.src); } // 카운터는 첫 틱만
      } else if (!h.hit.has(t.id)) { h.hit.add(t.id); hurt(w, t, h.dmg, ev, h.stun, undefined, h.src); }
    }
  }

  trackMech(w);
  w.hazards = w.hazards.filter(h => w.t < h.activeUntil);
  w.bullets = w.bullets.filter(b => w.t < b.until);
  w.adds = w.adds.filter(a => a.hp > 0 && (a.until === undefined || w.t < a.until));

  ev.push(...w.pendingEvents.splice(0));
  for (const p of w.players) if (p.hp <= 0 && !p.remote) p.alive = false;
  if (w.follower) return ev; // 보스를 지우고 승패를 정하는 것은 방장 폰
  for (const b of w.bosses) if (b.hp <= 0) ev.push({ type: 'bossDown', bossId: b.id });
  w.bosses = w.bosses.filter(b => b.hp > 0);
  if (w.bosses.length === 0) { w.result = 'win'; ev.push({ type: 'win' }); }
  else if (w.players.every(p => !p.alive)) { w.result = 'lose'; ev.push({ type: 'lose' }); }
  return ev;
}
