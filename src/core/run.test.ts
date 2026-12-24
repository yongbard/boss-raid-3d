import { expect, test } from 'vitest';
import { addExp, buy, loseStage, newRun, parseSave, settleQuit, spend, spendSkill, winDead, winStage, worldMods } from './run';

test('새 판', () => {
  const r = newRun('archer', 'hard', 1);
  expect([r.lives, r.gold, r.level, r.stage, r.skills.q, r.skillPts, r.state]).toEqual([2, 300, 1, 0, 1, 0, 'camp']);
});

test('스테이지 1 승리(hard): 골드 300, 경험치 250 → 3레벨', () => {
  const r = newRun('archer', 'hard', 1);
  expect(winStage(r)).toEqual({ gold: 300, exp: 250 });
  expect([r.gold, r.level, r.exp, r.free, r.skillPts, r.stage]).toEqual([600, 3, 0, 6, 2, 1]);
});

test('죽음: 목숨 -1, 처치 골드 절반, 같은 스테이지. 두 번째는 판 끝', () => {
  const r = newRun('archer', 'expert', 1);
  expect(loseStage(r)).toEqual({ gold: 200 });
  expect([r.lives, r.stage, r.attempt, r.state]).toEqual([1, 0, 1, 'camp']);
  loseStage(r);
  expect([r.lives, r.state]).toEqual([0, 'over']);
});

test('세 번 이기면 클리어', () => {
  const r = newRun('guard', 'easy', 1);
  winStage(r); winStage(r); winStage(r);
  expect(r.state).toBe('cleared');
});

test('20레벨 위로 안 오름', () => {
  const r = newRun('archer', 'hard', 1);
  addExp(r, 1e9);
  expect([r.level, r.free, r.skillPts]).toEqual([20, 57, 19]);
});

test('분배는 남은 점수 안에서, Q 는 5까지', () => {
  const r = newRun('archer', 'hard', 1); r.free = 1; r.skillPts = 10;
  expect([spend(r, 'str'), spend(r, 'str')]).toEqual([true, false]);
  for (let i = 0; i < 4; i++) expect(spendSkill(r, 'q')).toBe(true);
  expect(spendSkill(r, 'q')).toBe(false);
  expect([r.skills.q, r.skillPts]).toEqual([5, 6]);
});

test('상점: 겹치기 5, 칸 4, 골드 딱 맞으면 삼', () => {
  const r = newRun('archer', 'hard', 1); r.gold = 10000;
  for (let i = 0; i < 5; i++) expect(buy(r, 'hp')).toBe('ok');
  expect(buy(r, 'hp')).toBe('full');
  buy(r, 'shield'); buy(r, 'rage'); buy(r, 'blink');
  expect(r.items.length).toBe(4);
  r.gold = 79; expect(buy(r, 'shield')).toBe('gold');
  r.gold = 80; expect(buy(r, 'shield')).toBe('ok'); expect(r.gold).toBe(0);
});

test('깃털: 목숨 3이면 max, 같은 스테이지 두 번째는 once', () => {
  const r = newRun('archer', 'hard', 1); r.gold = 10000;
  expect(buy(r, 'feather')).toBe('ok'); expect(r.lives).toBe(3);
  r.lives = 2; expect(buy(r, 'feather')).toBe('once');
  r.stage = 1; r.lives = 3; expect(buy(r, 'feather')).toBe('max');
});

test('비약은 alloc, 책은 경험치', () => {
  const r = newRun('archer', 'hard', 1); r.gold = 10000;
  buy(r, 'elixirInt'); buy(r, 'book');
  expect([r.alloc.int, r.level, r.exp]).toEqual([2, 2, 0]);
});

test('저장 형식', () => {
  const r = newRun('astro', 'hard', 5); winStage(r);
  expect(parseSave(JSON.stringify(r))).toEqual(r);
  for (const bad of [null, '{망가짐', JSON.stringify({ ...r, v: 0 }), JSON.stringify({ ...r, state: 'over' }), JSON.stringify({ ...r, char: 'nobody' })])
    expect(parseSave(bad)).toBeNull();
});

test('expert 보스 체력 1.4 (스테이지 2·3 은 보스 자체 체력이라 배율 1)', () => {
  const r = newRun('archer', 'expert', 1); r.stage = 2;
  expect(worldMods(r).bossHp).toBeCloseTo(1.4);
  r.stage = 1;
  expect(worldMods(r).bossHp).toBeCloseTo(1.4);
});

test('보스전 도중에 나갔던 판은 읽을 때 패배로 친다', () => {
  const r = newRun('archer', 'hard', 1);
  r.fighting = true;
  const back = parseSave(JSON.stringify(r))!;
  expect(settleQuit(back)).toBe(true);
  expect([back.lives, back.attempt, back.gold, back.fighting, back.state]).toEqual([1, 1, 300 + 150, false, 'camp']);
  expect(settleQuit(back)).toBe(false);          // 이미 정리한 판은 그대로
  back.fighting = true;
  settleQuit(back);
  expect(back.state).toBe('over');
});

test('R 은 5·10·15레벨에', () => {
  const r = newRun('guard', 'hard', 1); r.skillPts = 10;
  r.level = 4; expect(spendSkill(r, 'r')).toBe(false);
  r.level = 5; expect(spendSkill(r, 'r')).toBe(true); expect(spendSkill(r, 'r')).toBe(false);
  r.level = 10; expect(spendSkill(r, 'r')).toBe(true);
  expect(r.skills).toEqual({ q: 1, w: 0, e: 0, r: 2 });
});

test('옛 저장(스킬이 q 만)은 w·e·r 을 0 으로 채워 읽음', () => {
  const r = newRun('astro', 'hard', 5) as unknown as { skills: unknown };
  r.skills = { q: 2 };
  expect(parseSave(JSON.stringify(r))!.skills).toEqual({ q: 2, w: 0, e: 0, r: 0 });
});

test('마나 물약은 가방 칸으로 삼', () => {
  const r = newRun('astro', 'hard', 1);
  expect(buy(r, 'mana')).toBe('ok');
  expect([r.gold, r.items]).toEqual([250, [{ id: 'mana', n: 1 }]]);
});

test('겹치기는 보통 3구간·전문가 2구간부터, 분노는 expert 만', () => {
  const e = worldMods(newRun('archer', 'expert', 1)), h = worldMods(newRun('archer', 'hard', 1));
  expect([e.overlap, e.enrage]).toEqual([2, { at: 240, perSec: 0.01 }]);
  expect([h.overlap, h.enrage]).toEqual([3, undefined]);
});

test('정화 물약은 60골드, 가방 칸으로 삼', () => {
  const r = newRun('astro', 'hard', 1);
  expect(buy(r, 'cleanse')).toBe('ok');
  expect([r.gold, r.items]).toEqual([240, [{ id: 'cleanse', n: 1 }]]);
});

test('멀티 보스 체력: 4명이면 3.1배', () => {
  const r = newRun('archer', 'hard', 1);
  expect(worldMods(r, 4).bossHp / worldMods(r).bossHp).toBeCloseTo(3.1, 6);
});

test('팀이 이겼는데 나는 죽음: 목숨 0 → 1, 다음 스테이지, 경험치, 골드 절반, 드랍 없음', () => {
  const r = newRun('archer', 'hard', 1); r.lives = 1;
  winDead(r);
  expect([r.lives, r.stage, r.attempt, r.level, r.gold, r.equip]).toEqual([1, 1, 0, 3, 450, []]);
  expect(r.last).toEqual({ win: true, gold: 150, exp: 250, drops: [] });
  r.lives = 2; winDead(r);
  expect(r.lives).toBe(1);
  winDead(r);
  expect(r.state).toBe('cleared');
});

test('완벽 공략 횟수만큼 장비를 더 굴리고 2 에서 멈춤 (8b)', async () => {
  const { stageDrops } = await import('./run');
  const r = newRun('archer', 'hard', 7);
  const base = stageDrops(r, 0).length;
  expect(stageDrops(r, 1)).toHaveLength(base + 1);
  expect(stageDrops(r, 3)).toHaveLength(base + 2);
  expect(stageDrops(r, 0)).toEqual(stageDrops(r, 0)); // 같은 판·같은 시도면 같은 드랍
  winStage(r, 3);
  expect(r.last?.perfect).toBe(2);
  const z = newRun('archer', 'hard', 7);
  winStage(z);
  expect(z.last?.perfect).toBeUndefined();
});

// ── 룬 (9b) ──
import { buyRune, hasCard, isCard, offerOf, playerSpec, price, runePrice, runesOf, sellRune, shopRunes, slotRune, takeOffer, unslotRune, type Offer } from './run';
import { canSlot } from './runes';
import { CHARS } from '../data/characters';
import { RUNE, RUNES, type CardId } from '../data/runes';

test('판 시작에 3택1, 고르면 가방에, 다음은 1보스 뒤', () => {
  const r = newRun('archer', 'hard', 5);
  const o = offerOf(r)!;
  expect(o.length).toBe(3);
  expect(new Set(o).size).toBe(3);
  for (const id of o) expect(isCard(id) || (['q', 'w', 'e', 'r'] as const).some(k => canSlot(id, CHARS.archer[k], k))).toBe(true);
  expect(takeOffer(r, 1)).toBe(true);
  expect(runesOf(r).bag).toEqual([o[1]]);
  expect(offerOf(r)).toBeNull();
  winStage(r);
  expect(offerOf(r)?.length).toBe(3);
});

test('수문장 카드에는 투사체 룬이 없음', () => {
  for (let seed = 0; seed < 30; seed++) {
    const o = offerOf(newRun('guard', 'hard', seed))!;
    expect(o.some(id => id === 'fork' || id === 'multi' || id === 'blast')).toBe(false);
  }
});

test('같은 판·같은 스테이지면 같은 카드', () => {
  expect(offerOf(newRun('astro', 'hard', 9))).toEqual(offerOf(newRun('astro', 'hard', 9)));
});

test('3번 고르면 끝', () => {
  const r = newRun('archer', 'hard', 1);
  takeOffer(r, 0); winStage(r); takeOffer(r, 0); winStage(r); takeOffer(r, 0);
  expect(runesOf(r).picked).toBe(RUNE.picks);
  expect(offerOf(r)).toBeNull();
});

test('이기면 룬 2개, last.runes', () => {
  const r = newRun('archer', 'hard', 1);
  takeOffer(r, 0);
  winStage(r);
  expect(r.last?.runes?.length).toBe(RUNE.drops);
  expect(runesOf(r).bag.length).toBe(1 + RUNE.drops);
});

test('끼우기·빼기·바꿔 끼기', () => {
  const r = newRun('archer', 'hard', 1), R = runesOf(r);
  R.bag = ['fork', 'fork', 'multi', 'focus'];
  expect(slotRune(r, 0, 'q', 0)).toBe(true);             // 갈래 → Q 1칸
  expect(R.bag).toEqual(['fork', 'multi', 'focus']);
  expect(slotRune(r, 0, 'q', 1)).toBe(false);            // 같은 스킬에 갈래 또
  expect(slotRune(r, 0, 'w', 0)).toBe(false);            // 갈래는 폭발 화살(범위)에 못 낌
  expect(slotRune(r, 1, 'q', 0)).toBe(true);             // 다중으로 바꿔 끼기 → 갈래는 가방으로
  expect(R.slots.q[0]).toBe('multi');
  expect(R.bag).toEqual(['fork', 'focus', 'fork']);
  expect(unslotRune(r, 'q', 0)).toBe(true);
  expect(R.slots.q[0]).toBeNull();
  expect(R.bag).toContain('multi');
  expect(unslotRune(r, 'q', 0)).toBe(false);
});

test('playerSpec 에 홈이 듦', () => {
  const r = newRun('archer', 'hard', 1);
  runesOf(r).bag = ['fork'];
  slotRune(r, 0, 'q', 0);
  expect(playerSpec(r).q.mod?.extra).toBe(1);
});

test('parseSave 룬 검사', () => {
  const r = newRun('archer', 'hard', 1);
  const bad = { ...r, runes: { bag: ['fork', 'nope', 3], slots: { q: ['fork', 'fork', 'xx', 'blast'], w: ['fork'], e: 'x' }, picked: 7.5 } };
  const s = parseSave(JSON.stringify(bad))!;
  expect(s.runes!.slots.q).toEqual(['fork', null, null]);       // 겹친 갈래 → 가방, 모르는 것 지움, 3칸
  expect(s.runes!.slots.w).toEqual([null, null, null]);         // 못 끼는 갈래 → 가방
  expect(s.runes!.slots.e).toEqual([null, null, null]);
  expect([...s.runes!.bag].sort()).toEqual(['fork', 'fork', 'fork']);
  expect(s.runes!.picked).toBe(0);
  expect(parseSave(JSON.stringify(newRun('archer', 'hard', 1)))!.runes).toEqual({ bag: [], slots: { q: [null, null, null], w: [null, null, null], e: [null, null, null], r: [null] }, picked: 0 });
});

// ── 9c 판 카드·상점 룬·팔기·R 칸 ──
/** c 카드가 나오는 판을 찾아 그 카드를 고름 */
function withCard(c: CardId) {
  for (let seed = 0; seed < 2000; seed++) {
    const r = newRun('archer', 'hard', seed), i = offerOf(r)!.indexOf(c as Offer);
    if (i >= 0) { const before = structuredClone(r); expect(takeOffer(r, i)).toBe(true); return { r, before }; }
  }
  throw new Error('no ' + c);
}

test('판 카드: 목숨·홈·룬 꾸러미, 같은 카드는 다시 안 나옴', () => {
  const life = withCard('life');
  expect(life.r.lives).toBe(life.before.lives + 1);
  expect(runesOf(life.r).picked).toBe(1);
  const slot = withCard('slotW');
  expect(runesOf(slot.r).slots.w.length).toBe(4);
  const pack = withCard('runes');
  expect(runesOf(pack.r).bag.length).toBe(2);
  expect(runesOf(pack.r).bag.every(id => RUNES[id].rarity !== 'legend')).toBe(true);
  for (let i = 0; i < 2; i++) { winStage(slot.r); expect(offerOf(slot.r)!.some(x => x === 'slotQ' || x === 'slotW' || x === 'slotE')).toBe(false); takeOffer(slot.r, 0); }
});

test('판 카드: 황금 골드 × 1.5, 강인함 체력 × 1.15, 단골 상점 × 0.7', () => {
  const g = withCard('gold'), plain = structuredClone(g.before);
  expect(winStage(g.r).gold).toBe(Math.round(winStage(plain).gold * 1.5));
  const h = withCard('hp');
  expect(playerSpec(h.r).maxHp).toBeCloseTo(playerSpec(h.before).maxHp * 1.15);
  const d = withCard('discount');
  expect(hasCard(d.r, 'discount')).toBe(true);
  expect(price(d.r, 'feather')).toBe(420);
  d.r.gold = 1000;
  expect(buy(d.r, 'hp')).toBe('ok');
  expect(d.r.gold).toBe(1000 - 35);
});

test('3택1 에 판 카드가 가끔 (20% 안팎)', () => {
  let cards = 0;
  for (let seed = 0; seed < 300; seed++) cards += offerOf(newRun('astro', 'hard', seed))!.filter(isCard).length;
  expect(cards / 900).toBeGreaterThan(0.12);
  expect(cards / 900).toBeLessThan(0.28);
});

test('상점 룬 2개: 같은 캠프면 같고, 사면 빈 칸, 다시 하기면 새로', () => {
  const r = newRun('archer', 'hard', 3);
  const s = shopRunes(r);
  expect(s.length).toBe(RUNE.shop);
  expect(shopRunes(r)).toEqual(s);
  r.gold = 0;
  expect(buyRune(r, 0)).toBe('gold');
  r.gold = 1000;
  expect(buyRune(r, 0)).toBe('ok');
  expect(r.gold).toBe(1000 - runePrice(r, s[0]!));
  expect(runesOf(r).bag).toEqual([s[0]]);
  expect(shopRunes(r)).toEqual([null, s[1]]);
  expect(buyRune(r, 0)).toBe('gone');
  loseStage(r);
  expect(shopRunes(r).every(Boolean)).toBe(true);
});

test('룬 팔기: 일반 20·희귀 40·전설 100', () => {
  const r = newRun('archer', 'hard', 1);
  runesOf(r).bag = ['fork', 'multi', 'twin'];
  const g = r.gold;
  expect([sellRune(r, 0), sellRune(r, 0), sellRune(r, 0), sellRune(r, 0)]).toEqual([20, 40, 100, 0]);
  expect(r.gold).toBe(g + 160);
});

test('드랍에는 전설이 없음, 3택1 에는 가끔', () => {
  let legend = 0;
  for (let seed = 0; seed < 200; seed++) {
    const r = newRun('guard', 'hard', seed);
    legend += offerOf(r)!.filter(x => !isCard(x) && RUNES[x].rarity === 'legend').length;
    winStage(r);
    expect(r.last!.runes!.every(id => RUNES[id].rarity !== 'legend')).toBe(true);
  }
  expect(legend).toBeGreaterThan(0);
});

test('R 칸: 전설만, playerSpec.legend', () => {
  const r = newRun('archer', 'hard', 1);
  runesOf(r).bag = ['fork', 'frenzy'];
  expect(slotRune(r, 0, 'r', 0)).toBe(false);
  expect(slotRune(r, 1, 'q', 0)).toBe(false);
  expect(slotRune(r, 1, 'r', 0)).toBe(true);
  expect(playerSpec(r).legend).toBe('frenzy');
});

test('parseSave: 홈 카드 4칸·전설·판 카드·산 칸', () => {
  const r = newRun('archer', 'hard', 1);
  const raw = { ...r, runes: { bag: [], picked: 2, cards: ['slotQ', 'slotE', 'gold', 'nope', 'gold'], bought: { at: 5, i: [1, 'x'] },
    slots: { q: ['fork', 'multi', 'blast', 'swift', 'heavy'], w: [], e: [], r: ['fork'] } } };
  const s = parseSave(JSON.stringify(raw))!.runes!;
  expect(s.cards).toEqual(['slotQ', 'gold']);
  expect(s.slots.q).toEqual(['fork', 'multi', 'blast', 'swift']);
  expect(s.slots.e.length).toBe(3);
  expect(s.slots.r).toEqual([null]);
  expect(s.bag).toEqual(['fork']);
  expect(s.bought).toEqual({ at: 5, i: [1] });
  const leg = parseSave(JSON.stringify({ ...r, runes: { bag: [], picked: 0, slots: { r: ['twin'] } } }))!.runes!;
  expect(leg.slots.r).toEqual(['twin']);
});
