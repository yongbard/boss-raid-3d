// 룬 (설계 9단계 6절, 9b 15개 + 9c 15개 + 전설 6). 숫자는 출발값. good = 칸 배율을 받는 좋은 쪽, cost = 대가(그대로), n = 더 나가는 발 수
export type Tag = 'proj' | 'area' | 'move' | 'dot' | 'atk' | 'stun' | 'all';
export type RuneId = 'fork' | 'multi' | 'repeat' | 'echo' | 'focus' | 'spread' | 'trail' | 'quake'
  | 'burn' | 'bolt' | 'blast' | 'crush' | 'thrift' | 'haste' | 'link'
  | 'swift' | 'heavy' | 'boomer' | 'linger' | 'quick' | 'stride' | 'frost' | 'exec' | 'daze' | 'riposte'
  | 'leech' | 'siphon' | 'charge' | 'blood' | 'amp'
  | LegendId;
export type LegendId = 'frenzy' | 'twin' | 'rewind' | 'shadow' | 'pact' | 'reaper';
export type RuneCat = 'shape' | 'effect' | 'res' | 'link' | 'legend';

export interface RuneDef {
  name: string; rarity: 'common' | 'rare' | 'legend'; cat: RuneCat;
  tags: Tag[]; not?: Tag[]; notQ?: boolean; // tags 중 하나라도 맞으면 낌, not 이 하나라도 맞으면 안 됨, notQ = Q 에는 못 낌
  good?: number; cost?: number; n?: number;
  text: string;
}

export const RUNES: Record<RuneId, RuneDef> = {
  fork: { name: '갈래', rarity: 'common', cat: 'shape', tags: ['proj'], n: 1, cost: 0.75, text: '투사체 +1발, 각 피해 75%' },
  multi: { name: '다중', rarity: 'rare', cat: 'shape', tags: ['proj'], n: 2, cost: 0.6, text: '투사체 +2발(부채꼴), 각 피해 60%' },
  repeat: { name: '반복', rarity: 'rare', cat: 'shape', tags: ['proj', 'area'], not: ['move'], good: 0.6, text: '0.4초 뒤 같은 곳에 한 번 더 (피해 60%)' },
  echo: { name: '메아리', rarity: 'common', cat: 'shape', tags: ['area'], good: 0.5, text: '장판이 1초 뒤 같은 자리에서 다시 (피해 50%)' },
  focus: { name: '집중', rarity: 'common', cat: 'shape', tags: ['area'], good: 0.4, cost: 0.65, text: '범위 -35%, 피해 +40%' },
  spread: { name: '확산', rarity: 'common', cat: 'shape', tags: ['area'], good: 0.5, cost: 0.8, text: '범위 +50%, 피해 -20%' },
  trail: { name: '잔상', rarity: 'common', cat: 'shape', tags: ['move'], good: 0.3, text: '지나간 길에 1.5초 장판 (0.5초마다 피해 30%)' },
  quake: { name: '착지 충격', rarity: 'common', cat: 'shape', tags: ['move'], good: 0.6, text: '움직임이 끝난 자리에 충격파 (피해 60%)' },
  burn: { name: '불꽃', rarity: 'common', cat: 'effect', tags: ['atk'], good: 0.3, text: '맞은 대상이 3초 동안 피해 30% 를 더 받음 (화상)' },
  bolt: { name: '번개', rarity: 'rare', cat: 'effect', tags: ['atk'], good: 0.4, text: '맞고 0.3초 뒤 그 자리에 낙뢰 (피해 40%)' },
  blast: { name: '폭발', rarity: 'common', cat: 'effect', tags: ['proj'], good: 0.5, text: '맞은 자리에 작은 폭발 (피해 50%)' },
  crush: { name: '분쇄', rarity: 'rare', cat: 'effect', tags: ['atk'], good: 0.5, cost: 0.9, text: '그로기 게이지 +50%, 피해 -10%' },
  thrift: { name: '효율', rarity: 'common', cat: 'res', tags: ['all'], good: 0.4, text: '마나 -40%' },
  haste: { name: '신속', rarity: 'rare', cat: 'res', tags: ['all'], good: 0.25, cost: 0.85, text: '쿨 -25%, 피해 -15%' },
  link: { name: '이어치기', rarity: 'rare', cat: 'link', tags: ['atk'], notQ: true, text: '맞히면 Q 쿨 초기화 (Q 에는 못 낌)' },
  swift: { name: '가속', rarity: 'common', cat: 'shape', tags: ['proj'], good: 0.6, text: '투사체 속도 +60%, 사거리 +20%' },
  heavy: { name: '무거움', rarity: 'common', cat: 'shape', tags: ['proj'], good: 0.35, cost: 0.6, text: '투사체 속도 -40%, 피해 +35%' },
  boomer: { name: '귀환', rarity: 'rare', cat: 'shape', tags: ['proj'], good: 0.7, text: '끝(안 꿰뚫으면 맞은 곳)에서 돌아오며 다시 맞힘 (피해 70%)' },
  linger: { name: '길게', rarity: 'common', cat: 'shape', tags: ['dot'], good: 0.6, text: '장판 시간 +60%' },
  quick: { name: '빠른 틱', rarity: 'rare', cat: 'shape', tags: ['dot'], good: 0.3, text: '틱 간격 -30%' },
  stride: { name: '먼 걸음', rarity: 'common', cat: 'shape', tags: ['move'], good: 0.4, text: '움직이는 거리 +40%' },
  frost: { name: '서리', rarity: 'common', cat: 'effect', tags: ['atk'], good: 2, text: '맞은 보스의 이동·돌진이 2초 동안 40% 느림' },
  exec: { name: '처형', rarity: 'common', cat: 'effect', tags: ['atk'], good: 0.4, text: '보스 체력 30% 아래면 피해 +40%' },
  daze: { name: '기절 강화', rarity: 'common', cat: 'effect', tags: ['stun'], good: 0.5, text: '기절 시간 +50%' },
  riposte: { name: '카운터 강화', rarity: 'rare', cat: 'effect', tags: ['atk'], notQ: true, good: 1, text: '카운터 성공 때 같은 피해 한 번 더, 이 스킬 쿨 초기화 (Q 에는 못 낌)' },
  leech: { name: '흡혈', rarity: 'common', cat: 'res', tags: ['atk'], good: 0.02, text: '준 피해 2% 만큼 체력 회복' },
  siphon: { name: '마나 흡수', rarity: 'common', cat: 'res', tags: ['atk'], good: 5, text: '맞히면 마나 +5' },
  charge: { name: '충전', rarity: 'rare', cat: 'res', tags: ['all'], notQ: true, n: 2, text: '쿨이 2번 쌓임 (Q 에는 못 낌)' },
  blood: { name: '희생', rarity: 'rare', cat: 'res', tags: ['atk'], good: 0.5, cost: 0.05, text: '쓸 때 최대 체력 5% 를 내고 피해 +50%' },
  amp: { name: '증폭', rarity: 'common', cat: 'link', tags: ['atk'], good: 0.3, text: '맞히면 다음에 쓰는 스킬 피해 +30%' },
  frenzy: { name: '폭주', rarity: 'legend', cat: 'legend', tags: [], text: 'Q·W·E 쿨 -50% (쿨 바닥 0.5초), 피해 -30%' },
  twin: { name: '쌍둥이 별', rarity: 'legend', cat: 'legend', tags: [], text: 'Q 를 쓰면 W 도 같이 나감 (쿨·마나 없이, 피해 50%)' },
  rewind: { name: '되감기', rarity: 'legend', cat: 'legend', tags: [], text: 'R 을 쓰면 Q·W·E 쿨 초기화' },
  shadow: { name: '그림자 분신', rarity: 'legend', cat: 'legend', tags: [], text: 'R 을 쓰면 그 자리에 분신 8초, 내 공격 스킬을 같은 곳으로 따라 씀 (피해 50%)' },
  pact: { name: '피의 계약', rarity: 'legend', cat: 'legend', tags: [], text: '마나 대신 체력을 씀, 피해 +60%' },
  reaper: { name: '처형자', rarity: 'legend', cat: 'legend', tags: [], text: '그로기 중인 보스에게 피해 ×1.5' },
};

export const RUNE = {
  slots: 3, slotMul: [1, 0.8, 0.6, 0.5], cdFloor: 0.4, // 칸 배율(앞 칸일수록 셈), 쿨 바닥 = 데이터 쿨 × cdFloor
  fan: 0.15,                                // 더 나가는 발 사이 각도 (라디안)
  repeatDelay: 0.4, echoDelay: 1,
  trail: { time: 1.5, tick: 0.5, w: 80 }, quakeR: 120,
  burn: { time: 3, tick: 0.5 }, bolt: { delay: 0.3, r: 60 }, blastR: 80,
  swiftRange: 1.2, frostSlow: 0.4, execAt: 0.3,
  frenzy: { cd: 0.5, floor: 0.5, dmg: 0.7 }, twin: 0.5, shadow: { time: 8, mul: 0.5 }, pact: { hpPerMana: 1, dmg: 1.6 }, reaper: 1.5,
  weight: { common: 3, rare: 1, legend: 0.5 }, // 3택1·상점 무게 (드랍은 전설 없음)
  picks: 3, drops: 2,                       // 한 판 3택1 횟수, 보스 드랍 수
  price: { common: 80, rare: 160, legend: 400 }, sell: { common: 20, rare: 40, legend: 100 }, shop: 2,
  cardChance: 0.2,                          // 3택1 카드 한 장이 판 카드일 확률
};

/** 판 카드 (3택1 에 가끔, 한 판에 같은 카드 한 번, 홈 카드는 셋 중 하나만) */
export type CardId = 'life' | 'gold' | 'hp' | 'slotQ' | 'slotW' | 'slotE' | 'runes' | 'discount';
export const CARDS: Record<CardId, { name: string; text: string }> = {
  life: { name: '목숨', text: '목숨 +1' },
  gold: { name: '황금', text: '이번 판 처치 골드 +50%' },
  hp: { name: '강인함', text: '최대 체력 +15%' },
  slotQ: { name: 'Q 홈 하나 더', text: 'Q 홈 4칸 (넷째 칸 50%)' },
  slotW: { name: 'W 홈 하나 더', text: 'W 홈 4칸 (넷째 칸 50%)' },
  slotE: { name: 'E 홈 하나 더', text: 'E 홈 4칸 (넷째 칸 50%)' },
  runes: { name: '룬 꾸러미', text: '무작위 룬 2개' },
  discount: { name: '단골', text: '이번 판 상점 값 -30%' },
};
export const CARD_RULE = { goldMul: 1.5, hpMul: 1.15, discount: 0.7, runes: 2 };
