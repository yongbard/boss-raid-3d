// 솔로 판 로컬 저장 (캠프에서만). 사생활 모드·막힌 저장소에서는 저장 없이 그냥 진행
import type { RunState } from '../core/types';
import { parseSave, settleQuit } from '../core/run';

const KEY = 'boss-raid-3d-run';

export function saveRun(r: RunState): void {
  try { localStorage.setItem(KEY, JSON.stringify(r)); } catch { /* 저장 못 해도 게임은 계속 */ }
}

/** 보스전 도중에 나갔던 판은 패배로 정리해서 돌려준다. 그 패배로 판이 끝났으면 null */
export function loadRun(): RunState | null {
  let r: RunState | null;
  try { r = parseSave(localStorage.getItem(KEY)); } catch { return null; }
  if (r && settleQuit(r)) {
    if (r.state !== 'camp') { clearRun(); return null; }
    saveRun(r);
  }
  return r;
}

export function clearRun(): void {
  try { localStorage.removeItem(KEY); } catch { /* 없음 */ }
}
