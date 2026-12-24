// 모든 캐릭터 공통 능력치 효과 (설계 5.1)
export const STAT = {
  hpBase: 200,
  hpPerStr: 20,
  regenPerStr: 0.05,     // 초당 체력
  manaPerInt: 12,
  manaRegenPerInt: 0.04, // 초당 마나
  cdPerAgi: 0.01,        // 재사용 대기 ÷ (1 + 민첩 × 이 값)
  armorPerAgi: 0.15,
  armorK: 0.06,          // 받는 피해 = 1 - a*k / (1 + a*k)
  manaBase: 60,          // 지능만으로는 마나 회복이 너무 느려 모두에게 더함 (2b 계획 8번)
  manaRegenBase: 10,     // Q 도 마나를 써서 (6a): Q 만 쉬지 않고 쓰면 약 25초에 바닥, 그 뒤 Q 절반쯤 계속
  rUnlock: [5, 10, 15],  // R 을 1·2·3레벨로 배울 수 있는 캐릭터 레벨 (설계 6·11·16 → 3스테이지 판에서 쓰게 5·10·15)
};
