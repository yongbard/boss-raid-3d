// 멀티 상태 주고받기 (설계 10절). 방장 폰은 보스·졸개 상태와 새로 생긴 보스 장판·탄을, 각 폰은 내 사람 상태와
// 준 피해·새로 쏜 탄·장판을 보낸다. 받은 쪽에서 다른 사람 공격은 ghost(보이기만), 다른 사람 캐릭터는 remote(인형)
import type { Add, Boss, Bullet, GameEvent, Hazard, Shot, Src, World } from './types';
import { hurt } from './world';
import { NET } from '../data/net';

export type Dmg = Extract<GameEvent, { type: 'dmg' }>;
export type HazardData = Omit<Hazard, 'hit' | 'lastTick'>;
export interface PeerState { x: number; y: number; hp: number; maxHp: number; alive: boolean; shots: Shot[]; zones: HazardData[]; dmg: Dmg[] }
/** hazards·bullets 는 지난 snap 뒤 새로 생긴 것만 */
export interface HostSnap { t: number; fogUntil: number; bosses: Boss[]; adds: Add[]; hazards: HazardData[]; bullets: Bullet[] }

/** 아직 안 보낸 것만 골라 sent 에 넣는다 */
const fresh = <T extends object>(xs: T[], sent: WeakSet<object>): T[] => xs.filter(x => !sent.has(x) && !!sent.add(x));
const data = ({ hit: _h, lastTick: _l, ...h }: Hazard): HazardData => h;
const revive = (h: HazardData, ghost?: boolean): Hazard => ({ ...h, ...(ghost ? { ghost } : {}), hit: new Set(), lastTick: new Map() });

export function hostSnap(w: World, sent: WeakSet<object>): HostSnap {
  return {
    t: w.t, fogUntil: w.fogUntil, bosses: w.bosses.map(b => ({ ...b })), adds: w.adds.map(a => ({ ...a })),
    hazards: fresh(w.hazards.filter(h => !h.byPlayer && !h.ghost), sent).map(data),
    bullets: fresh(w.bullets, sent),
  };
}

export function applySnap(w: World, s: HostSnap): void {
  w.bosses = s.bosses;
  w.adds = s.adds;
  w.fogUntil = s.fogUntil;
  w.hazards.push(...s.hazards.map(h => revive(h)));
  w.bullets.push(...s.bullets);
  if (Math.abs(w.t - s.t) > NET.clockSnap) w.t = s.t;
}

export function peerState(w: World, me: number, sent: WeakSet<object>, dmg: Dmg[]): PeerState {
  const p = w.players[me];
  return {
    x: p.x, y: p.y, hp: p.hp, maxHp: p.maxHp, alive: p.alive, dmg,
    shots: fresh(w.shots.filter(s => !s.ghost), sent).map(({ hit: _h, ...s }) => s),
    zones: fresh(w.hazards.filter(h => h.byPlayer && !h.ghost), sent).map(data),
  };
}

export function applyPeer(w: World, id: number, s: PeerState, isHost: boolean): void {
  const p = w.players[id];
  p.remote = { x: s.x, y: s.y };
  p.hp = s.hp; p.maxHp = s.maxHp; p.alive = s.alive;
  w.shots.push(...s.shots.map(x => ({ ...x, ghost: true })));
  w.hazards.push(...s.zones.map(h => revive(h, true)));
  if (isHost) applyDmg(w, s.dmg);
}

/** 방장: 다른 사람이 준 피해. 이미 없는 보스·졸개는 무시 */
export function applyDmg(w: World, list: Dmg[]): void {
  for (const d of list) {
    const t = w.bosses.find(b => b.id === d.target) ?? w.adds.find(a => a.id === d.target);
    const src: Src | undefined = d.key || d.slow ? { key: d.key ?? 'q', by: -1, ...(d.slow ? { mod: { frost: d.slow } } : {}) } : undefined; // 서리는 방장이 보스에 검
    if (t) hurt(w, t, d.dmg, undefined, d.stun, d.tick, src, true, d.g ?? 1);
  }
}

export function smoothRemotes(w: World, dt: number): void {
  const k = Math.min(1, dt * NET.smooth);
  for (const p of w.players) {
    const r = p.remote;
    if (!r) continue;
    if (Math.hypot(r.x - p.x, r.y - p.y) > NET.teleport) { p.x = r.x; p.y = r.y; }
    else { p.x += (r.x - p.x) * k; p.y += (r.y - p.y) * k; }
  }
}
