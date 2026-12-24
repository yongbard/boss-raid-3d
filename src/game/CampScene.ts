// 캠프(보스전 사이): 위 띠(스테이지·지난 결과·♥·골드), 왼쪽 캐릭터(능력치·스킬), 오른쪽 상점/장비/룬 탭 + 설명 띠, 아래 가방·출발. 들어올 때와 바꿀 때마다 저장
// 멀티(session): 저장 없음, 출발 대신 준비. 방장이 모두 준비하면 다음 보스전, 모두 구경이면 판 끝. 목숨 0개면 구경 화면만
// 배치: docs/2026-12-10-ui-mockup/screens.html 2번
import Phaser from 'phaser';
import type { BuyResult, RunState, ShopId, SkillLevels, SkillSpec, StatKey } from '../core/types';
import { buy, buyRune, isCard, offerOf, playerSpec, price, runePrice, runesOf, runStats, sellRune, shopRunes, slotRune, spend, spendSkill, takeOffer, unslotRune } from '../core/run';
import { canSlot, type RuneKey } from '../core/runes';
import { CARDS, RUNE, RUNES } from '../data/runes';
import { drawRune, fitsText, modLine, offerOverlay, RARITY_NAME, runeMark, type RuneMark } from './runeUi';
import { sellEquip } from '../core/equip';
import { CHARS } from '../data/characters';
import { RUN, SHOP } from '../data/items';
import { EQUIP, RARITY } from '../data/equip';
import { STAGES, needExp } from '../data/stages';
import { STAT } from '../data/stats';
import { DIFFICULTY } from '../data/difficulty';
import { bar, Btn, button, COLOR, label, panel } from './ui';
import { itemKey, loadArt, loadItems, loadRunes, portrait } from './art';
import { saveRun } from './save';
import { stage } from '../view/stage';
import { lobby } from '../view/lobby';
import { PauseMenu } from './pause';
import { campDecision, type Session } from '../net/session';
import type { InMsg } from '../net/protocol';

const KEYS: StatKey[] = ['str', 'int', 'agi'];
const SKILLS: (keyof SkillLevels)[] = ['q', 'w', 'e', 'r'];
const STAT_NAME: Record<StatKey, string> = { str: '힘', int: '지능', agi: '민첩' };
const WHY: Record<Exclude<BuyResult, 'ok'>, string> = {
  gold: '골드가 모자랍니다',
  full: `가방이 가득 찼습니다 (${RUN.slots}칸, 같은 것 ${RUN.stackMax}개까지)`,
  max: `목숨은 ${RUN.maxLives}개까지`,
  once: '생명의 깃털은 스테이지마다 1개',
};
const IDS = Object.keys(SHOP) as ShopId[];
const CARD = { x: 660, y: 156, w: 140, h: 124, gap: 10 }; // 상점 카드 4열
const card = (i: number) => ({ x: CARD.x + (i % 4) * (CARD.w + CARD.gap), y: CARD.y + Math.floor(i / 4) * (CARD.h + 6) });
const SKILL_X = [102, 248, 394, 540];
const RKEYS: RuneKey[] = ['q', 'w', 'e', 'r'];
const RSLOT = { x: 860, gap: 56, y: 196, dy: 52, r: 22, sum: 1062 }; // 룬 칸: 스킬 줄마다 홈 3(홈 카드면 4), R 은 전설 1. sum = 바뀐 값 x
const BAG = { x: 690, y: 446, gap: 54, row: 52, per: 8, max: 16, r: 20 }; // 룬 가방
const RSHOP = { x: 1150, gap: 76, y: 452, r: 22 }; // 룬 상점 2
const rslot = (ki: number, j: number) => ({ x: RSLOT.x + j * RSLOT.gap, y: RSLOT.y + ki * RSLOT.dy });
const bagAt = (i: number) => ({ x: BAG.x + (i % BAG.per) * BAG.gap, y: BAG.y + Math.floor(i / BAG.per) * BAG.row });

/** 스킬 한 줄: 피해·대기·마나 중 있는 것만 */
function skillLine(s: SkillSpec): string {
  const parts = 'dmg' in s ? [`피해 ${Math.round(s.dmg)}`] : [];
  parts.push(`대기 ${s.cd.toFixed(1)}초`);
  if (s.mana > 0) parts.push(`마나 ${s.mana}`);
  return parts.join(' · ');
}

type TextKey = 'head' | 'last' | 'lives' | 'gold' | 'name' | 'exp' | 'pts' | 'skillHead' | 'info';

export class CampScene extends Phaser.Scene {
  private run!: RunState;
  private session?: Session;
  private t!: Record<TextKey, Phaser.GameObjects.Text>;
  private stat!: Record<StatKey, { value: Phaser.GameObjects.Text; plus: Btn }>;
  private derived: Phaser.GameObjects.Text[] = [];
  private skill!: Record<keyof SkillLevels, { plus: Btn; lock: Phaser.GameObjects.Text }>;
  private dyn!: Phaser.GameObjects.Graphics; // 바뀌는 것: 경험 바, 스킬 동그라미, 카드 테두리, 가방
  private tab: 'shop' | 'equip' | 'rune' = 'shop';
  private pick?: ShopId; // 고른 상점 카드
  private runePick?: number; // 고른 가방 룬 (가방 번호)
  private shopPick?: number; // 고른 상점 룬 (0 ~ 1)
  private runeObjs: Phaser.GameObjects.Text[] = [];
  private rowSum: Phaser.GameObjects.Text[] = [];
  private pct: Phaser.GameObjects.Text[] = [];
  private slotMark: RuneMark[] = []; // 줄마다 4 (안 쓰는 칸은 숨김)
  private bagMark: RuneMark[] = [];
  private shopMark: RuneMark[] = [];
  private shopPrice: Phaser.GameObjects.Text[] = [];
  private runeBtn!: Btn;
  private bagHead!: Phaser.GameObjects.Text;
  private sellLock = 0;
  private pause!: PauseMenu;
  private tabBtn!: Record<'shop' | 'equip' | 'rune', Btn>;
  private shopObjs: (Phaser.GameObjects.Text | Phaser.GameObjects.Image)[] = [];
  private buyBtn!: Btn;
  private eqRows: { pic: Phaser.GameObjects.Image; name: Phaser.GameObjects.Text; text: Phaser.GameObjects.Text; sell: Btn }[] = [];
  private bagText: Phaser.GameObjects.Text[] = [];
  private bagPic: Phaser.GameObjects.Image[] = [];

  constructor() { super('camp'); }

  /** 뒤에 다음 보스가 서 있다 (판 위아래 틈으로 보임) */
  private camp3d() {
    stage.shot(0, 1.3, 0, 0.22, 0, 7.4, true);
    this.events.once('shutdown', lobby(STAGES[this.run.stage].boss, [], { x: 0, z: -1.5, face: 0 }));
  }

  preload() { // 초상화, 아이템 그림
    loadArt(this, [(this.scene.settings.data as { run: RunState }).run.char]);
    loadItems(this, [...Object.keys(SHOP), ...Object.keys(EQUIP)]);
    loadRunes(this, Object.keys(RUNES));
  }

  create(data: { run: RunState; session?: Session }) {
    this.run = data.run;
    const s = this.session = data.session;
    // 혼자면 이미 저장돼 있어 묻지 않고 나감
    this.pause = new PauseMenu(this, {
      shared: !!s,
      confirm: s ? (s.net.host ? '방에서 나갑니다\n방이 모두에게 끝납니다' : '방에서 나갑니다') : null,
      onExit: () => { s?.net.close(); this.scene.start('title'); },
    });
    if (s) {
      s.net.onMsg = m => this.onNet(m);
      if (this.run.state === 'over') { // 목숨 0개: 판이 끝날 때까지 구경
        label(this, 640, 300, '구경 중 — 다른 사람을 기다립니다', 34).setOrigin(0.5);
        this.ready(true);
        return;
      }
    } else saveRun(this.run);
    const r = this.run, c = CHARS[r.char];
    this.camp3d();
    panel(this, 12, 10, 1256, 60); panel(this, 12, 82, 620, 540); panel(this, 644, 82, 624, 540);
    const box = (x: number, y: number, w: number, h: number) => this.add.rectangle(x, y, w, h, 0x000000, 0.35).setOrigin(0).setStrokeStyle(1, 0x5a4426).setDepth(200);
    box(30, 196, 380, 204); box(424, 196, 190, 204); box(656, 550, 600, 64);
    this.dyn = this.add.graphics().setDepth(200);
    this.t = {
      head: label(this, 34, 40, '', 22).setOrigin(0, 0.5), last: label(this, 330, 40, '', 20).setOrigin(0, 0.5),
      lives: label(this, 990, 40, '', 22, COLOR.heart).setOrigin(0, 0.5), gold: label(this, 1090, 40, '', 22).setOrigin(0, 0.5),
      name: label(this, 120, 104, '', 28), exp: label(this, 120, 162, '', 15, COLOR.muted),
      pts: label(this, 44, 206, '', 18), skillHead: label(this, 30, 412, '', 18),
      info: label(this, 670, 582, '', 17).setOrigin(0, 0.5).setWordWrapWidth(440),
    };
    portrait(this, 64, 134, r.char, c.name[0], 84, 201);
    // 능력치 + 는 남은 점수가 있을 때만
    this.stat = {} as typeof this.stat;
    KEYS.forEach((k, i) => {
      const y = 254 + i * 60;
      label(this, 44, y, STAT_NAME[k] + (k === c.main ? ' ★' : ''), 22).setOrigin(0, 0.5);
      this.stat[k] = {
        value: label(this, 310, y, '', 22).setOrigin(1, 0.5),
        plus: button(this, 364, y, '+', () => { spend(this.run, k); this.changed(); }, 26, 'gold', { w: 56 }),
      };
    });
    this.derived = ['체력', '방어', '마나', '초당'].map((n, i) => {
      label(this, 440, 228 + i * 42, n, 18, i === 3 ? COLOR.muted : COLOR.gold).setOrigin(0, 0.5);
      return label(this, 600, 228 + i * 42, '', 18, i === 3 ? COLOR.muted : COLOR.gold).setOrigin(1, 0.5);
    });
    // 스킬 동그라미 4: 누르면 설명 띠에 피해·대기·마나, 단계는 점(refresh), + 는 포인트가 있고 더 배울 수 있을 때
    this.skill = {} as typeof this.skill;
    SKILLS.forEach((k, i) => {
      const x = SKILL_X[i];
      label(this, x, 462, k.toUpperCase(), 22).setOrigin(0.5);
      label(this, x, 504, c[k].name, 16).setOrigin(0.5);
      this.add.zone(x, 462, 72, 72).setInteractive().on('pointerdown', () => {
        const spec = playerSpec(this.run)[k];
        this.say(`${k.toUpperCase()} ${c[k].name} — ${spec ? skillLine(spec) : '아직 안 배움'}`);
      });
      this.skill[k] = {
        plus: button(this, x, 562, '+', () => { spendSkill(this.run, k); this.changed(); }, 26, 'gold', { w: 56 }),
        lock: label(this, x, 562, '', 14, COLOR.muted).setOrigin(0.5),
      };
    });
    label(this, 30, 598, `지속 · ${c.passiveText}`, 15, COLOR.muted).setWordWrapWidth(590);
    // 오른쪽: 상점 / 장비 탭. 방금 장비를 얻었으면 장비 탭부터
    const tabTo = (t: 'shop' | 'equip' | 'rune') => { this.tab = t; this.runePick = this.shopPick = undefined; this.refresh(); };
    this.tabBtn = { shop: button(this, 726, 116, '상점', () => tabTo('shop'), 20, 'wood', { w: 130 }), equip: button(this, 880, 116, '', () => tabTo('equip'), 20, 'wood', { w: 160 }),
      rune: button(this, 1040, 116, '', () => tabTo('rune'), 20, 'wood', { w: 140 }) };
    const last = r.last;
    this.tab = last?.drops?.length ? 'equip' : 'shop';
    this.shopObjs = [];
    IDS.forEach((id, i) => {
      const { x, y } = card(i), cx = x + CARD.w / 2;
      this.shopObjs.push(
        this.textures.exists(itemKey(id)) ? this.pic(cx, y + 34, id, 48) : label(this, cx, y + 34, SHOP[id].name[0], 20).setOrigin(0.5), // 그림이 없으면 첫 글자
        label(this, cx, y + 80, SHOP[id].name, 15).setOrigin(0.5).setAlign('center').setWordWrapWidth(CARD.w - 12),
        label(this, cx, y + 110, `◉ ${SHOP[id].price}`, 15).setOrigin(0.5));
      this.add.zone(x, y, CARD.w, CARD.h).setOrigin(0).setInteractive().on('pointerdown', () => {
        if (this.tab !== 'shop') return;
        this.pick = id;
        this.say(`${SHOP[id].name} — ${SHOP[id].text}`);
        this.refresh();
      });
    });
    this.buyBtn = button(this, 1186, 582, '', () => {
      if (!this.pick) return;
      const res = buy(this.run, this.pick);
      this.say(res === 'ok' ? `${SHOP[this.pick].name} 샀습니다` : WHY[res]);
      this.changed();
    }, 18, 'gold', { w: 128 });
    this.eqRows = Array.from({ length: RUN.equipSlots }, (_, i) => {
      const y = 156 + i * 64;
      return {
        pic: this.pic(692, y + 29, 'hp', 48).setVisible(false),
        name: label(this, 724, y + 16, '', 19).setOrigin(0, 0.5), text: label(this, 724, y + 42, '', 14, COLOR.muted).setOrigin(0, 0.5),
        sell: button(this, 1192, y + 29, '', () => {
          if (this.time.now < this.sellLock) return; // 두 번 빨리 누르면 위로 올라온 다음 장비까지 팔리지 않게
          this.sellLock = this.time.now + 400;
          const id = this.run.equip[i];
          if (id && sellEquip(this.run, i)) this.say(`${EQUIP[id].name} 팔아 +${RARITY[EQUIP[id].rarity].sell} 골드`);
          this.changed();
        }, 17, 'wood', { w: 120 }),
      };
    });
    this.makeRuneTab();
    const gotRunes = last?.runes?.length ? `룬 ${last.runes.map(id => RUNES[id].name).join(', ')} 을 얻었습니다. ` : '';
    this.say(gotRunes + (last?.dropGold ? `겹치거나 칸이 차서 장비 대신 +${last.dropGold} 골드` : gotRunes ? '' : '카드를 누르면 설명이 나옵니다'));
    // 아래: 가방 4칸, 출발(멀티는 준비)
    label(this, 24, 670, '가방', 20).setOrigin(0, 0.5);
    this.bagPic = Array.from({ length: RUN.slots }, (_, i) => this.pic(112 + i * 70, 670, 'hp', 44).setVisible(false));
    this.bagText = Array.from({ length: RUN.slots }, (_, i) => label(this, 112 + i * 70, 670, '', 15).setOrigin(0.5).setAlign('center').setDepth(202)); // 개수는 그림 위
    if (s) {
      const b = button(this, 1154, 670, '준비', () => {
        b.setEnabled(false).setText('준비함').setKind('wood');
        this.ready(false);
      }, 30, 'gold', { w: 228, h: 72 });
    } else button(this, 1154, 670, '출발 ▶', () => this.scene.start('arena', { run: this.run }), 30, 'gold', { w: 228, h: 72 });
    this.refresh();
    this.offer();
  }

  /** 3택1 차례면 덮개 (골라야 닫힘) */
  private offer() {
    const r = this.run, o = offerOf(r);
    if (!o) return;
    offerOverlay(this, r.char, o, runesOf(r).picked + 1, RUNE.picks, i => {
      takeOffer(r, i);
      const x = o[i];
      this.say(isCard(x) ? `${CARDS[x].name}: ${CARDS[x].text}` : `${RUNES[x].name} 룬을 가방에 넣었습니다. 룬 칸에서 스킬에 끼웁니다`);
      this.tab = 'rune';
      this.changed();
    });
  }

  /** 룬 탭: 스킬 줄(이름·홈·바뀐 값), R 전설 칸, 가방, 룬 상점 2. 가방·상점 룬을 누르면 고르고(아래 단추로 팔기·사기), 홈을 누르면 낌(고른 것 없으면 뺌) */
  private makeRuneTab() {
    const c = CHARS[this.run.char], on = () => this.tab === 'rune';
    // 장면을 다시 열면(보스전 뒤) 같은 객체라 지난 장면의 지워진 글자가 남아 있음 → 비우고 시작
    this.runeObjs = []; this.rowSum = []; this.slotMark = []; this.bagMark = []; this.shopMark = []; this.shopPrice = [];
    this.runePick = this.shopPick = undefined;
    this.runeObjs.push(label(this, 670, 164, '앞 칸일수록 셈', 14, COLOR.muted).setOrigin(0, 0.5));
    this.pct = RUNE.slotMul.map((m, j) => label(this, rslot(0, j).x, 164, `${m * 100}%`, 13, COLOR.muted).setOrigin(0.5));
    RKEYS.forEach((k, ki) => {
      const y = rslot(ki, 0).y;
      this.runeObjs.push(label(this, 670, y, k === 'r' ? 'R 전설' : `${k.toUpperCase()} ${c[k].name}`, 18).setOrigin(0, 0.5).setWordWrapWidth(170));
      this.rowSum.push(label(this, RSLOT.sum, y, '', 13, COLOR.muted).setOrigin(0, 0.5).setWordWrapWidth(196));
      for (let j = 0; j < RUNE.slotMul.length; j++) {
        const { x } = rslot(ki, j);
        this.slotMark.push(runeMark(this, x, y, RSLOT.r * 1.3, 202));
        this.add.zone(x, y, RSLOT.r * 2 + 8, RSLOT.r * 2 + 8).setInteractive().on('pointerdown', () => { if (on()) this.tapSlot(k, j); });
      }
    });
    this.bagHead = label(this, 670, 408, '', 17).setOrigin(0, 0.5);
    for (let i = 0; i < BAG.max; i++) {
      const { x, y } = bagAt(i);
      this.bagMark.push(runeMark(this, x, y, BAG.r * 1.3, 202));
      this.add.zone(x, y, BAG.gap - 4, BAG.row - 4).setInteractive().on('pointerdown', () => { if (on()) this.tapBag(i); });
    }
    this.runeObjs.push(label(this, RSHOP.x + RSHOP.gap / 2, 408, '룬 상점', 16).setOrigin(0.5));
    for (let i = 0; i < RUNE.shop; i++) {
      const x = RSHOP.x + i * RSHOP.gap;
      this.shopMark.push(runeMark(this, x, RSHOP.y, RSHOP.r * 1.3, 202));
      this.shopPrice.push(label(this, x, RSHOP.y + 36, '', 14).setOrigin(0.5));
      this.add.zone(x, RSHOP.y, RSHOP.r * 2 + 12, RSHOP.r * 2 + 12).setInteractive().on('pointerdown', () => { if (on()) this.tapShop(i); });
    }
    this.runeBtn = button(this, 1186, 582, '', () => this.runeAct(), 18, 'gold', { w: 128 });
    this.runeObjs.push(...this.pct, ...this.rowSum, ...this.shopPrice, this.bagHead);
  }

  private runeInfo(id: keyof typeof RUNES) {
    const d = RUNES[id];
    return `${d.name} (${RARITY_NAME[d.rarity]}) — ${d.text}. 낄 수 있는 곳: ${fitsText(this.run.char, id) || '없음'}`;
  }

  private tapBag(i: number) {
    const id = runesOf(this.run).bag[i];
    if (!id) return;
    this.shopPick = undefined;
    this.runePick = this.runePick === i ? undefined : i;
    this.say(this.runePick === undefined ? '' : this.runeInfo(id));
    this.refresh();
  }

  private tapShop(i: number) {
    const id = shopRunes(this.run)[i];
    if (!id) { this.say('이번 캠프에서는 다 샀습니다'); return; }
    this.runePick = undefined;
    this.shopPick = this.shopPick === i ? undefined : i;
    this.say(this.shopPick === undefined ? '' : this.runeInfo(id));
    this.refresh();
  }

  /** 아래 단추: 상점 룬이면 사기, 가방 룬이면 팔기 */
  private runeAct() {
    const r = this.run;
    if (this.shopPick !== undefined) {
      const id = shopRunes(r)[this.shopPick], res = buyRune(r, this.shopPick);
      this.say(res === 'ok' && id ? `${RUNES[id].name} 샀습니다 (가방으로)` : res === 'gold' ? WHY.gold : '이번 캠프에서는 다 샀습니다');
      if (res !== 'gold') this.shopPick = undefined;
    } else if (this.runePick !== undefined) {
      if (this.time.now < this.sellLock) return; // 두 번 빨리 누르면 다음 룬까지 팔리지 않게
      this.sellLock = this.time.now + 400;
      const id = runesOf(r).bag[this.runePick], g = sellRune(r, this.runePick);
      if (id) this.say(`${RUNES[id].name} 팔아 +${g} 골드`);
      this.runePick = undefined;
    }
    this.changed();
  }

  private tapSlot(k: RuneKey, j: number) {
    const r = this.run, R = runesOf(r);
    if (j >= R.slots[k].length) return; // 없는 칸 (홈 카드 없는 4칸째, R 2칸째 ~)
    if (this.runePick !== undefined) {
      const id = R.bag[this.runePick];
      const ok = slotRune(r, this.runePick, k, j);
      const legend = RUNES[id].rarity === 'legend';
      this.say(ok ? `${RUNES[id].name} → ${k.toUpperCase()} ${j + 1}칸` : R.slots[k].includes(id) ? '같은 룬은 한 스킬에 하나'
        : k === 'r' ? 'R 칸에는 전설 룬만' : legend ? '전설 룬은 R 칸에' : '이 스킬에는 못 낍니다');
      if (ok) this.runePick = undefined;
    } else if (R.slots[k][j]) {
      const id = R.slots[k][j]!;
      unslotRune(r, k, j);
      this.say(`${RUNES[id].name} 을 뺐습니다 (가방으로)`);
    } else this.say('가방에서 룬을 먼저 고르세요');
    this.changed();
  }

  /** 설명·알림 띠 (오른쪽 칸 아래 한 줄) */
  private say(text: string) { this.t.info.setText(text); }

  private changed() { if (!this.session) saveRun(this.run); this.refresh(); }

  private ready(out: boolean) {
    const s = this.session!, m = { t: 'ready', stage: this.run.stage, out } as const;
    if (s.net.host) { s.ready.set(s.net.seat, m); this.decide(); }
    else s.net.send(m);
  }

  /** 방장: 지금 있는 사람이 모두 준비했으면 다음 보스전(구경 빼고) 또는 판 끝 */
  private decide() {
    const s = this.session!, net = s.net, d = campDecision([...net.seats], s.ready);
    if (d === 'wait') return;
    const fighters = [...net.seats].filter(seat => !s.ready.get(seat)!.out).sort((a, b) => a - b);
    s.ready.clear();
    if (d === 'over') { net.send({ t: 'over' }); return this.end('판 끝'); }
    const f = { t: 'fight', stage: d.fight, seed: Date.now() % 1e9, fighters } as const;
    net.send(f);
    this.scene.start('arena', { run: this.run, session: s, fight: f });
  }

  private onNet(m: InMsg) {
    const s = this.session!;
    if (m.t === 'fight') this.scene.start('arena', { run: this.run, session: s, fight: m });
    else if (m.t === 'over') this.end('판 끝');
    else if (m.t === 'closed' || m.t === 'lost') this.end(m.t === 'closed' ? '방장이 나갔습니다' : '연결이 끊겼습니다');
    else if (s.net.host && (m.t === 'ready' || m.t === 'leave' || m.t === 'join')) {
      if (m.t === 'ready') s.ready.set(m.from, { stage: m.stage, out: m.out });
      if (m.t === 'leave') s.ready.delete(m.seat);
      if (s.ready.has(s.net.seat)) this.decide(); // 방장이 아직 준비 안 했으면 기다림
    }
  }

  /** 멀티 판 끝: 연결을 닫고 처음으로 */
  private end(text: string) {
    this.session!.net.close();
    this.pause.destroy();
    this.children.removeAll(true);
    panel(this, 390, 230, 500, 250);
    label(this, 640, 300, text, 48).setOrigin(0.5);
    button(this, 640, 420, '처음으로', () => this.scene.start('title'), 30);
  }


  private refresh() {
    const r = this.run, c = CHARS[r.char], s = runStats(r), p = playerSpec(r), g = this.dyn.clear();
    this.t.head.setText(`스테이지 ${r.stage + 1} / ${STAGES.length} · ${DIFFICULTY[r.diff].name}`);
    this.t.last.setText(!r.last ? `다음 보스  ${STAGES[r.stage].name}`
      : r.last.win ? `지난 보스전 승리  +${r.last.gold} 골드  +${r.last.exp} 경험`
      : `지난 보스전 패배  목숨 -1  +${r.last.gold} 골드`);
    this.t.lives.setText('♥ '.repeat(r.lives).trim());
    this.t.gold.setText(`◉ ${r.gold}`);
    this.t.name.setText(`${c.name}  Lv ${r.level}`);
    const top = r.level >= RUN.maxLevel;
    bar(g, 120, 142, 490, 14, top ? 1 : r.exp / needExp(r.level), 0xe8d070, 0x9a7a20);
    this.t.exp.setText(top ? '경험 최대' : `경험 ${r.exp} / ${needExp(r.level)}`);
    this.t.pts.setText(`능력치  남은 점수 ${r.free}`);
    for (const k of KEYS) { this.stat[k].value.setText(`${Math.floor(s[k])}`); this.stat[k].plus.setVisible(r.free > 0); }
    [Math.round(p.maxHp), p.armor.toFixed(1), Math.round(p.maxMana), p.manaRegen.toFixed(1)].forEach((v, i) => this.derived[i].setText(`${v}`));
    this.t.skillHead.setText(`스킬  포인트 ${r.skillPts}`);
    SKILLS.forEach((k, i) => {
      const lv = r.skills[k], max = k === 'r' ? STAT.rUnlock.filter(l => r.level >= l).length : RUN.maxSkill;
      const x = SKILL_X[i], pips = k === 'r' ? STAT.rUnlock.length : RUN.maxSkill;
      g.fillStyle(0x1b130b, 1).fillCircle(x, 462, 32).fillStyle(0x4a3a28, lv ? 1 : 0.35).fillCircle(x, 459, 25)
        .lineStyle(3, 0xc9a35a, lv ? 1 : 0.4).strokeCircle(x, 462, 32);
      for (let j = 0; j < pips; j++) { // 배운 단계: 점
        const px = x + (j - (pips - 1) / 2) * 14;
        g.lineStyle(2, 0xc9a35a, 1).strokeCircle(px, 526, 5);
        if (j < lv) g.fillStyle(0xf2cf6e, 1).fillCircle(px, 526, 5);
      }
      const can = r.skillPts > 0 && lv < max, next = STAT.rUnlock[lv];
      this.skill[k].plus.setVisible(can);
      this.skill[k].lock.setVisible(!can).setText(k === 'r' && next !== undefined && r.level < next ? `${next}레벨부터` : '');
    });
    // 오른쪽 칸
    const shop = this.tab === 'shop';
    this.tabBtn.shop.setKind(shop ? 'gold' : 'wood');
    const rune = this.tab === 'rune', R = runesOf(r);
    this.tabBtn.equip.setText(`장비 ${r.equip.length} / ${RUN.equipSlots}`).setKind(this.tab === 'equip' ? 'gold' : 'wood');
    this.tabBtn.rune.setText(`룬 ${R.bag.length}`).setKind(rune ? 'gold' : 'wood');
    for (const o of this.runeObjs) o.setVisible(rune);
    for (const m of [...this.slotMark, ...this.bagMark, ...this.shopMark]) m.set(); // 룬 탭이면 아래에서 다시 채움
    this.runeBtn.setVisible(rune && (this.runePick !== undefined || this.shopPick !== undefined));
    if (rune) {
      const pickId = this.runePick !== undefined ? R.bag[this.runePick] : undefined, cols = Math.max(...RKEYS.map(k => R.slots[k].length));
      this.pct.forEach((t, j) => t.setVisible(j < cols));
      RKEYS.forEach((k, ki) => {
        const spec = k === 'r' ? undefined : p[k];
        this.rowSum[ki].setText(k === 'r' ? (p.legend ? RUNES[p.legend].text : '전설 룬만, 효과는 판 전체')
          : spec ? [skillLine(spec), modLine(spec.mod)].filter(Boolean).join('\n') : '아직 안 배움');
        R.slots[k].forEach((id, j) => {
          const { x, y } = rslot(ki, j), fit = !pickId || canSlot(pickId, c[k], k);
          g.fillStyle(0x1b130b, fit ? 1 : 0.4).fillCircle(x, y, RSLOT.r + 4).lineStyle(2, pickId && fit ? 0xfbe7a8 : 0x5a4426, fit ? 1 : 0.4).strokeCircle(x, y, RSLOT.r + 4);
          if (id) drawRune(g, x, y, RSLOT.r, id, fit ? 1 : 0.4);
          this.slotMark[ki * RUNE.slotMul.length + j].set(id ?? undefined, fit ? 1 : 0.4);
        });
      });
      this.bagHead.setText(`가방 ${R.bag.length}${R.bag.length > BAG.max ? ` (앞 ${BAG.max}개만 보임)` : ''}`);
      for (let i = 0; i < BAG.max; i++) {
        const id = R.bag[i], { x, y } = bagAt(i);
        if (id) drawRune(g, x, y, BAG.r, id);
        if (i === this.runePick) g.lineStyle(3, 0xfbe7a8, 1).strokeCircle(x, y, BAG.r + 5);
        this.bagMark[i].set(id);
      }
      shopRunes(r).forEach((id, i) => {
        const x = RSHOP.x + i * RSHOP.gap, a = id && r.gold >= runePrice(r, id) ? 1 : 0.45;
        g.fillStyle(0x1b130b, 1).fillCircle(x, RSHOP.y, RSHOP.r + 4).lineStyle(2, i === this.shopPick ? 0xfbe7a8 : 0x5a4426, 1).strokeCircle(x, RSHOP.y, RSHOP.r + 4);
        if (id) drawRune(g, x, RSHOP.y, RSHOP.r, id, a);
        this.shopMark[i].set(id ?? undefined, a);
        this.shopPrice[i].setText(id ? `◉ ${runePrice(r, id)}` : '산 것').setAlpha(a);
      });
      if (this.shopPick !== undefined) { const id = shopRunes(r)[this.shopPick]; this.runeBtn.setText(id ? `사기 ◉ ${runePrice(r, id)}` : ''); }
      else if (pickId) this.runeBtn.setText(`팔기 ${RUNE.sell[RUNES[pickId].rarity]}`);
    }
    for (const o of this.shopObjs) o.setVisible(shop);
    if (shop) IDS.forEach((id, i) => {
      const { x, y } = card(i), on = id === this.pick, cx = x + CARD.w / 2;
      g.fillStyle(0x000000, 0.35).fillRect(x, y, CARD.w, CARD.h).lineStyle(on ? 3 : 1, on ? 0xfbe7a8 : 0x5a4426, 1).strokeRect(x, y, CARD.w, CARD.h);
      g.fillStyle(0x1b130b, 1).fillCircle(cx, y + 34, 24).lineStyle(2, 0xc9a35a, 1).strokeCircle(cx, y + 34, 24);
      (this.shopObjs[i * 3 + 2] as Phaser.GameObjects.Text).setText(`◉ ${price(r, id)}`); // 판 카드 단골이면 할인 값
      for (const o of this.shopObjs.slice(i * 3, i * 3 + 3)) o.setAlpha(r.gold >= price(r, id) ? 1 : 0.45); // 돈이 모자라면 흐리게
    });
    this.buyBtn.setVisible(shop && !!this.pick);
    if (this.pick) this.buyBtn.setText(`사기 ◉ ${price(r, this.pick)}`);
    const eq = this.tab === 'equip';
    this.eqRows.forEach((row, i) => {
      const id = r.equip[i], d = id && EQUIP[id], isNew = !!id && !!r.last?.drops?.includes(id), y = 156 + i * 64;
      if (eq) g.fillStyle(0x000000, 0.35).fillRect(656, y, 600, 58)
        .lineStyle(d ? 2 : 1, d ? Phaser.Display.Color.HexStringToColor(RARITY[d.rarity].color).color : 0x5a4426, 1).strokeRect(656, y, 600, 58);
      const pic = eq && !!d && this.textures.exists(itemKey(id));
      if (pic) row.pic.setTexture(itemKey(id)).setDisplaySize(48, 48);
      row.pic.setVisible(pic);
      row.name.setVisible(eq).setText(d ? `${isNew ? '★ ' : ''}${d.name} (${RARITY[d.rarity].name})` : '빈 칸').setColor(d ? RARITY[d.rarity].color : COLOR.muted);
      row.text.setVisible(eq).setText(d ? d.text : '');
      row.sell.setVisible(eq && !!d).setText(d ? `팔기 ${RARITY[d.rarity].sell}` : '');
    });
    // 가방 4칸
    for (let i = 0; i < RUN.slots; i++) {
      const it = r.items[i], x = 112 + i * 70;
      g.fillStyle(0x1b130b, 1).fillCircle(x, 670, 29).fillStyle(0x4a3a28, it ? 1 : 0.35).fillCircle(x, 667, 23)
        .lineStyle(3, 0xc9a35a, it ? 1 : 0.4).strokeCircle(x, 670, 29);
      const pic = !!it && this.textures.exists(itemKey(it.id)); // 그림이 있으면 그림 + 오른쪽 아래 개수, 없으면 첫 글자
      if (pic) this.bagPic[i].setTexture(itemKey(it.id)).setDisplaySize(44, 44);
      this.bagPic[i].setVisible(pic);
      this.bagText[i].setText(pic ? `×${it.n}` : it ? `${SHOP[it.id].name[0]}\n×${it.n}` : `${i + 1}`).setAlpha(it ? 1 : 0.5)
        .setFontSize(pic ? 13 : 15).setPosition(x + (pic ? 17 : 0), 670 + (pic ? 18 : 0));
    }
  }

  /** 아이템 그림 한 장 (가운데 x, y, 크기 d) */
  private pic(x: number, y: number, id: string, d: number) {
    return this.add.image(x, y, this.textures.exists(itemKey(id)) ? itemKey(id) : '__DEFAULT').setDisplaySize(d, d).setScrollFactor(0).setDepth(201);
  }
}
