// 보는 사람마다의 설정 (판 저장과 따로). 저장이 막혀 있으면 기본값으로
const KEY = 'boss-raid-3d-ui-alpha';
const STEPS = [1, 0.75, 0.5, 0.25]; // 보스전 조작 버튼(조이스틱·Q·아이템) 불투명도

export function uiAlpha(): number {
  try {
    const v = Number(localStorage.getItem(KEY));
    return STEPS.includes(v) ? v : 1;
  } catch { return 1; }
}

/** 다음 단계로 바꾸고 새 값을 돌려준다 (100% → 75% → 50% → 25% → 100%) */
export function nextUiAlpha(): number {
  const v = STEPS[(STEPS.indexOf(uiAlpha()) + 1) % STEPS.length];
  try { localStorage.setItem(KEY, String(v)); } catch { /* 이번 판만 적용 안 됨 */ }
  return v;
}

export type StickMode = 'float' | 'fixed';
const STICK_KEY = 'boss-raid-3d-stick';

/** 조이스틱: 떠다님(기본, 왼쪽 절반 누른 자리) / 고정(왼쪽 아래 한 곳) */
export function stickMode(): StickMode {
  try { return localStorage.getItem(STICK_KEY) === 'fixed' ? 'fixed' : 'float'; } catch { return 'float'; }
}

export function setStickMode(m: StickMode): void {
  try { localStorage.setItem(STICK_KEY, m); } catch { /* 이번 판만 적용 안 됨 */ }
}

/** 반대 방향 (25% → 50% → 75% → 100% → 25%) */
export function prevUiAlpha(): number {
  const v = STEPS[(STEPS.indexOf(uiAlpha()) + STEPS.length - 1) % STEPS.length];
  try { localStorage.setItem(KEY, String(v)); } catch { /* 이번 판만 적용 안 됨 */ }
  return v;
}

export type AimMode = 'auto' | 'manual';
const AIM_KEY = 'boss-raid-3d-aim';

/** 조준: 자동(기본, 가장 가까운 적) / 실제(버튼을 끈 쪽, PC 는 마우스 쪽) */
export function aimMode(): AimMode {
  try { return localStorage.getItem(AIM_KEY) === 'manual' ? 'manual' : 'auto'; } catch { return 'auto'; }
}

export function setAimMode(m: AimMode): void {
  try { localStorage.setItem(AIM_KEY, m); } catch { /* 이번 판만 적용 안 됨 */ }
}

const VIBE_KEY = 'boss-raid-3d-vibe';

/** 진동(안드로이드, 큰 타격): 켜짐(기본) / 꺼짐 */
export function vibeOn(): boolean {
  try { return localStorage.getItem(VIBE_KEY) !== 'off'; } catch { return true; }
}

export function setVibeOn(on: boolean): void {
  try { localStorage.setItem(VIBE_KEY, on ? 'on' : 'off'); } catch { /* 이번 판만 적용 안 됨 */ }
}
