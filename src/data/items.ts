// 판 시작 값, 소비 아이템 효과, 상점 (설계 4절, 8.2). 정화 물약은 먹물·물방울 감옥·느림·끌림 (독·화상 상태가 생기면 같이)
import type { ShopId } from '../core/types';

export const RUN = {
  startGold: 300, startLives: 2, maxLives: 3, deathGold: 0.5, // 죽으면 그 스테이지 처치 골드의 이 비율
  multiHp: 0.7, // 멀티 보스 체력 × (1 + 이 값 × (싸우는 인원 - 1)) (설계 6.1)
  slots: 4, stackMax: 5, equipSlots: 6, freePerLevel: 3, skillPerLevel: 1, maxLevel: 20, maxSkill: 5,
};

export const ITEM = {
  hpHeal: 0.4,     // 최대 체력 비율
  manaHeal: 0.5,   // 최대 마나 비율
  cleanseTime: 3,  // 초, 정화 물약 뒤 느림·끌림 안 받음
  shieldTime: 3,   // 초, 그동안 모든 피해 막음
  rageTime: 30, rageMul: 1.25,
  blinkDist: 180,
  elixir: 2,       // 능력치 비약 +2
  bookExp: 100,
};

// text: 정비 화면에서 카드를 누르면 나오는 설명 (숫자는 위 값에서)
export const SHOP: Record<ShopId, { name: string; price: number; text: string }> = {
  hp: { name: '체력 물약', price: 50, text: `최대 체력의 ${ITEM.hpHeal * 100}% 회복` },
  mana: { name: '마나 물약', price: 50, text: `최대 마나의 ${ITEM.manaHeal * 100}% 회복` },
  cleanse: { name: '정화 물약', price: 60, text: `먹물·물방울 감옥을 풀고 ${ITEM.cleanseTime}초 동안 느림·끌림을 막음` },
  shield: { name: '보호막 물약', price: 80, text: `${ITEM.shieldTime}초 동안 모든 피해를 막음` },
  rage: { name: '분노 물약', price: 120, text: `${ITEM.rageTime}초 동안 주는 피해 ×${ITEM.rageMul}` },
  blink: { name: '순간이동 두루마리', price: 70, text: `보는 쪽으로 ${ITEM.blinkDist} 순간이동` },
  elixirStr: { name: '능력치 비약 (힘)', price: 200, text: `힘 +${ITEM.elixir}, 바로 오름` },
  elixirInt: { name: '능력치 비약 (지능)', price: 200, text: `지능 +${ITEM.elixir}, 바로 오름` },
  elixirAgi: { name: '능력치 비약 (민첩)', price: 200, text: `민첩 +${ITEM.elixir}, 바로 오름` },
  book: { name: '경험의 책', price: 150, text: `경험 +${ITEM.bookExp}, 바로 오름` },
  feather: { name: '생명의 깃털', price: 600, text: `목숨 +1 (스테이지마다 1개, 최대 ${RUN.maxLives}개)` },
};
