import { expect, test } from 'vitest';
import { newFrameStats, recordFrame } from './frames';

test('가장 긴 프레임과 20ms 넘은 프레임 수를 센다', () => {
  const s = newFrameStats();
  for (const ms of [16.7, 16.7, 45, 16.7, 21, 33]) recordFrame(s, ms);
  expect(s.worst).toBe(45);
  expect(s.over20).toBe(3);
  expect(s.frames).toBe(6);
});
