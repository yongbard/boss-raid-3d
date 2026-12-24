import { expect, test } from 'vitest';
import { CODE_CHARS, newCode, normalizeCode } from './code';

test('새 코드는 헷갈리는 글자 없는 5자리', () => {
  for (let i = 0; i < 200; i++) {
    const c = newCode();
    expect(c).toHaveLength(5);
    expect([...c].every(ch => CODE_CHARS.includes(ch))).toBe(true);
  }
  expect(CODE_CHARS).not.toMatch(/[IO01L]/);
});

test('입력 코드: 대문자로, 공백 빼고, 틀리면 null', () => {
  expect(normalizeCode(' ab c2d ')).toBe('ABC2D');
  expect(normalizeCode('ABCD')).toBeNull();
  expect(normalizeCode('ABCD0')).toBeNull();
  expect(normalizeCode('ABCDEF')).toBeNull();
});
