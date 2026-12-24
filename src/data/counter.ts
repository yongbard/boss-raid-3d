// 카운터 (설계 9단계 5.2절, 출발값). 보스가 prep 초 준비 → window 초 파란 틈, 틈 안에 W·E 가 맞으면 패턴 취소·기절·그로기 게이지
export const COUNTER = {
  prep: 0.8, window: 0.4, easyWindow: 0.6, // 쉬움(예고 배율 > 1)은 틈이 김
  stun: 1.5, gauge: 35, rest: 0.7,         // rest = 기절이 끝나고 다음 패턴까지
  guest: 0.15,                             // 같이 하기: 손님 피해가 늦게 오는 만큼 틈 뒤로 더 받음 (패턴도 그만큼 늦게)
};
