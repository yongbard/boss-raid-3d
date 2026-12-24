import type { EquipId } from '../data/equip';
import type { CardId, LegendId, RuneId } from '../data/runes';

export type Shape =
  | { k: 'circle'; x: number; y: number; r: number }
  | { k: 'rect'; x: number; y: number; angle: number; len: number; w: number } // (x,y) 에서 angle 방향으로 len, 폭 w
  | { k: 'safe'; circles: { x: number; y: number; r: number }[] }             // 투기장에서 원들 밖이 모두 위험
  | { k: 'tri'; pts: { x: number; y: number }[] };                              // 꼭짓점 3개 (성좌)

export type Fx = 'root' | 'drop' | 'puddle' | 'pillar' | 'rise' | 'tentacle' | 'bolt' // 보스 장판 연출 이름 (그리기만)
  | 'slash' | 'fissure' | 'shock' | 'blast' | 'meteor' | 'rain' | 'stars'; // 내 스킬 연출: 강타·대지 가르기·도약 착지·폭발 화살·유성·화살비·성좌
export interface Hazard {
  id: number; shape: Shape; warnFrom: number; warnUntil: number; activeUntil: number; dmg: number;
  tick?: number; slow?: number; hit: Set<number>; lastTick: Map<number, number>;
  byPlayer?: boolean; // 내 스킬 장판: 보스·졸개만 때림 (hit·lastTick 키는 그 id)
  stun?: number;      // 내 장판이 보스를 맞히면 이 초만큼 기절 (심판의 일격)
  pull?: number;      // 원 안에 있으면 가운데로 초당 이만큼 끌림 (모래 늪)
  chase?: number;     // 원이 가장 가까운 산 사람 쪽으로 초당 이만큼 움직임 (회오리)
  ink?: number;       // 한 번 맞으면 이 초만큼 내 둘레만 보임 (먹물)
  ghost?: boolean;    // 다른 사람의 장판(멀티): 보이기만
  fx?: Fx;            // 연출 이름: 터질 때 뿌리·기둥 등을 그림
  stalk?: { v: number; until: number }; // until 까지 가장 가까운 산 사람 쪽으로 초당 v 만큼 (원만, 매장). 그 뒤 굳음
  carry?: number;     // 보스 id: 이 장판이 터지는 순간 그 보스가 가운데로 옮김 (매장 마지막 솟음)
  mech?: true;        // 공략 패턴의 조각 (완벽 판정)
  spin?: { a0: number; v: number; t0: number; flip: number }; // 도는 사각형(회전 촉수): 각도 = a0 + v × 지난 시각, flip 뒤 반대로 (spinAngle)
  src?: Src;          // 내 장판을 낸 스킬 (카운터·룬 맞음 효과)
}
export interface Player {
  id: number; x: number; y: number; hp: number; maxHp: number; alive: boolean;
  invulnUntil: number; nextShotAt: number; spec: PlayerSpec;
  dirX: number; dirY: number; // 마지막 이동 방향 (순간이동), 처음 위쪽
  shieldUntil: number; rageUntil: number; items: Slot[];
  dash?: { dx: number; dy: number; left: number; speed: number; dmg: number; stun: number; noHit?: boolean; land?: { dmg: number; r: number; stun: number }; src?: Src; from?: { x: number; y: number } }; // 돌진·뒤로 뛰기·도약 중. dx,dy 단위 방향, left 남은 거리, noHit = 닿아도 안 멈춤, land = 끝난 자리에 원 피해(도약)
  mana: number; cds: { w: number; e: number; r: number }; // cds = 다시 쓸 수 있는 시각
  stacks: number; stackUntil: number;        // 점성술사 쌓기
  inkUntil: number;                          // 먹물: 이때까지 내 둘레 밖이 어두움 (보기만)
  cleanUntil: number;                        // 정화 물약: 이때까지 느림·끌림 안 받음
  remote?: { x: number; y: number };         // 다른 폰이 계산하는 사람(멀티 인형): 받은 위치 = 따라갈 목표. 이 폰에서는 안 맞고 회복·죽음 판정 없음
  mechHit?: boolean;                         // 이번 공략 패턴 조각에 닿음
  perfect?: number;                          // 이번 보스전에서 맞지 않고 깬 공략 수 (이기면 장비 더)
  repeat?: { at: number; k: CastKey; to: Aim; mul: number }; // 룬 반복: at 에 같은 곳(to, 절대 좌표)으로 한 번 더
  amp?: number;                              // 룬 증폭: 다음에 쓰는 스킬 피해 × (1 + amp)
  shadow?: { x: number; y: number; until: number }; // 전설 그림자 분신: 그 자리에서 내 공격 스킬을 따라 씀
}
export interface Boss {
  id: number; x: number; y: number; r: number; hp: number; maxHp: number;
  nextPatternAt: number; lastPattern: number; charge?: { vx: number; vy: number; from: number; until: number };
  stunUntil?: number; // 이때까지 패턴·돌진 멈춤
  hiddenUntil?: number; // 이때까지 땅속: 안 보이고 표적·피해·생각 없음
  move?: { x: number; y: number; at: number }; // at 에 그 자리로 순간 이동
  readyAt?: Record<number, number>; // 패턴 → 다시 쓸 수 있는 시각 (쿨)
  finaleDone?: boolean; // 3구간 들어가며 공략 2 를 한 번 썼음
  mech1Done?: boolean;  // 2구간 들어가며 공략 1 을 한 번 썼음
  mech?: { n: number; t0: number; until: number; alive: number[] }; // 진행 중인 공략 패턴: 끝나는 시각, 시작 때 산 사람
  gauge?: number;       // 그로기 게이지 (안 보임)
  groggyUntil?: number; // 이때까지 그로기 (기절 + 받는 피해 배율)
  groggyWait?: boolean; // 가득 찼지만 공략 중·땅속이라 기다림
  counter?: { n: number; from: number; until: number }; // 카운터 준비 중인 패턴 n: from ~ until 이 파란 틈
  counterAt?: number;   // 마지막 카운터 성공 시각 (알림)
  slowUntil?: number;   // 룬 서리: 이때까지 돌진이 느림
}
export interface Bullet { x: number; y: number; vx: number; vy: number; r: number; dmg: number; until: number; from?: number; fx?: 'water'; mech?: true } // from 전에는 멈춤·안 맞음·안 보임, fx water = 해일 벽 조각
export interface Add { id: number; x: number; y: number; r: number; hp: number; speed: number; dmg: number; decoy?: boolean; until?: number; trap?: number } // decoy = 가짜 보스(신기루), until 지나면 사라짐, trap = 이 사람을 가둔 물방울
export interface Shot { x: number; y: number; vx: number; vy: number; dmg: number; until: number; pierce?: boolean; hit?: Set<number>; ghost?: boolean; by?: number; src?: Src; back?: number } // back = 룬 귀환: 돌아올 때 날아갈 시간 (돌아오면 지움) // pierce: 맞혀도 지나감, 같은 대상은 hit 에 넣어 한 번만, ghost: 다른 사람 탄(보이기만), by = 쏜 사람 번호(그림 고르기)
export interface World {
  t: number; rng: () => number; nextId: number; players: Player[]; bosses: Boss[];
  hazards: Hazard[]; bullets: Bullet[]; adds: Add[]; shots: Shot[]; split: boolean;
  result: 'playing' | 'win' | 'lose'; bossInvulnerable: boolean;
  pendingEvents: GameEvent[]; // think 가 넣고 step 이 비우며 내보냄
  mods: Mods;
  fogUntil: number; // 모래 폭풍: 이때까지 내 둘레 밖이 어두움 (보기만)
  follower?: boolean; // 방장 아닌 폰(멀티): 보스를 지우거나 승패를 정하지 않음 (방장이 알려 줌)
  mechSeen?: number;  // 지금 세고 있는 공략의 t0 (완벽 판정, 폰마다)
  burns?: { target: number; per: number; next: number; until: number }[]; // 룬 불꽃 화상: next 마다 per (이 폰의 사람이 건 것만)
}
// mx,my 는 -1 ~ 1, 길이 1 넘으면 1로. cast = 이번 조각에 누른 스킬(Q 포함, 한 번 = 한 번), aim = 겨눈 곳(내 자리 기준 상대 좌표, 없으면 자동), item = 이번 조각에 쓸 칸 0 ~ 3
export type Aim = { x: number; y: number };
export type CastKey = 'q' | SkillKey;
export interface PlayerInput { id: number; mx: number; my: number; cast?: CastKey; aim?: Aim; item?: number }
export type GameEvent =
  | { type: 'hit'; playerId: number; dmg: number }
  | { type: 'pattern'; bossId: number; pattern: number }
  | { type: 'bossDown'; bossId: number }
  | { type: 'item'; playerId: number; item: ItemId }
  | { type: 'dmg'; target: number; dmg: number; stun?: number; tick?: true; key?: 'w' | 'e'; g?: number; slow?: number } // g = 그로기 게이지 배율(룬 분쇄), slow = 룬 서리 초 // 이 폰의 사람이 보스·졸개(target = id)에 준 피해 (멀티에서 방장에게 보냄), tick = 계속 장판의 한 번(타격감 작게)
  | { type: 'win' }
  | { type: 'lose' };

export type StatKey = 'str' | 'int' | 'agi';
export type Stats = Record<StatKey, number>;
export type CharId = 'guard' | 'astro' | 'archer';
export type SkillKey = 'w' | 'e' | 'r';
export type SkillLevels = { q: number; w: number; e: number; r: number };
/** 레벨·능력치를 반영한 최종 스킬 값. dmg 는 이미 레벨·주 능력치 반영, cd 는 민첩 반영 */
/** 룬 행동 (src/core/runes.ts applyRunes 가 채우고 world.ts 가 씀). 배율은 칸 배율까지 곱한 값, base = 잔상·착지 충격의 기준 피해 */
/** 피해 출처: 어느 스킬(카운터), 누구(이어치기), 룬 행동 */
export interface Src { key: CastKey; by: number; mod?: SkillMod }
export interface SkillMod { extra?: number; repeat?: number; echo?: number; trail?: number; quake?: number; burn?: number; bolt?: number; blast?: number; gauge?: number; link?: true; base?: number;
  ret?: number; frost?: number; exec?: number; riposte?: number; leech?: number; siphon?: number; charges?: number; blood?: number; amp?: number } // ret = 귀환 피해, frost = 서리 초, charges = 충전 수, blood = 희생 체력 비율
export type SkillSpec = { cd: number; mana: number; mod?: SkillMod } & (
  | { kind: 'shot'; dmg: number; range: number; speed: number; pierce: boolean }        // Q 별똥·관통
  | { kind: 'wave'; dmg: number; len: number; w: number }                               // 방패 강타(Q)·대지 가르기: 겨눈 쪽 사각형 한 번
  | { kind: 'dash'; dmg: number; dist: number; speed: number; stun: number }            // 방패 돌진: 처음 닿은 적 기절
  | { kind: 'leap'; dmg: number; range: number; r: number; stun: number; speed: number } // 심판의 일격: 겨눈 자리로 뛰어 원 피해 + 기절
  | { kind: 'blink'; dist: number; time: number }                                       // 별걸음: 겨눈 쪽 순간이동 + time 초 무적
  | { kind: 'zone'; dmg: number; shape: 'tri' | 'circle'; size: number; time: number; tick?: number; range: number } // 성좌·화살비, tick 없으면 한 번(폭발 화살)
  | { kind: 'meteors'; dmg: number; count: number; over: number; spread: number; r: number; range: number } // 유성우
  | { kind: 'backshot'; dmg: number; dist: number; speed: number; arrows: number; spread: number; range: number }); // 뒤로 뛰며 쏘기
export type QSpec = Extract<SkillSpec, { kind: 'shot' | 'wave' }>; // Q 는 쏘기·강타만
export type Passive = { kind: 'stack'; per: number; max: number; keep: number } | { kind: 'moveCd'; mul: number } | { kind: 'tough'; mul: number } | { kind: 'none' }; // tough = 받는 피해 × mul
export interface PlayerSpec {
  maxHp: number; hpRegen: number; maxMana: number; manaRegen: number; armor: number; speed: number;
  q: QSpec; w?: SkillSpec; e?: SkillSpec; r?: SkillSpec; passive: Passive; // 배우지 않은 스킬은 없음
  pullImmune?: boolean; // 끌어당김 면역 (강철 수문장)
  dodge?: number;       // 피해를 이 확률로 피함 (장비)
  legend?: LegendId;    // R 칸의 전설 룬 (판 전체 효과)
}
/** 장비 효과 합. hp·armor·regen·manaRegen 은 더함, speed·dmg 는 배율 +, cd 는 대기 -비율, dodge 는 피할 확률 */
export interface EquipMods { str?: number; int?: number; agi?: number; hp?: number; armor?: number; speed?: number; regen?: number; manaRegen?: number; dmg?: number; cd?: number; dodge?: number }
export type Difficulty = 'easy' | 'hard' | 'expert';
export interface Mods { bossHp: number; bossDmg: number; warn: number; finale: boolean;
  overlap?: 2 | 3; enrage?: { at: number; perSec: number } } // 난이도 × 스테이지. finale = 패턴 8 사용, overlap = 이 구간부터 패턴 둘 겹치기, enrage = at 초 뒤 받는 피해 × (1 + 지난 초 × perSec)
export type ItemId = 'hp' | 'mana' | 'cleanse' | 'shield' | 'rage' | 'blink';
export interface Slot { id: ItemId; n: number }
export type ShopId = ItemId | 'elixirStr' | 'elixirInt' | 'elixirAgi' | 'book' | 'feather';
export type BuyResult = 'ok' | 'gold' | 'full' | 'max' | 'once';
/** 한 판 상태. 캠프에서 로컬 저장하므로 JSON 으로 그대로 쓸 수 있는 값만 */
/** 룬 가방(안 낀 것), 홈(Q·W·E 앞 칸부터, R 은 전설 1칸), 3택1 고른 수, 고른 판 카드, 상점 룬을 산 칸(at = 그 캠프의 stageSeed) */
export interface RunRunes { bag: RuneId[]; slots: Record<'q' | 'w' | 'e' | 'r', (RuneId | null)[]>; picked: number; cards?: CardId[]; bought?: { at: number; i: number[] } }
export interface RunState {
  v: 1; seed: number; char: CharId; diff: Difficulty;
  stage: number; attempt: number;          // stage 0 부터, attempt = 같은 스테이지 다시 한 횟수
  lives: number; gold: number; level: number; exp: number;
  alloc: Stats; free: number;              // alloc = 자유 점수 + 비약으로 더한 값
  skills: SkillLevels; skillPts: number;
  items: Slot[]; featherStage: number;     // 깃털을 산 스테이지, 처음 -1
  equip: EquipId[];                        // 가진 장비 = 낀 장비 (6칸)
  runes?: RunRunes;                        // 룬 (9b 전 저장은 없음 → runesOf 가 빈 것을 붙임)
  state: 'camp' | 'over' | 'cleared';
  fighting?: boolean;                      // 보스전 중 저장. 이 채로 다시 열리면 나간 것 = 패배
  last?: { win: boolean; gold: number; exp: number; drops?: EquipId[]; dropGold?: number; perfect?: number; runes?: RuneId[] }; // 캠프 위쪽에 보일 지난 보스전. dropGold = 겹치거나 가득 차서 골드로 바뀐 것, perfect = 완벽 공략으로 더 굴린 수
}
