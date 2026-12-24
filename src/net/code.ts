// 방 코드: 영문 대문자·숫자 5자리, 헷갈리는 글자(I L O 0 1) 뺌
export const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LEN = 5;

export const newCode = (rnd = Math.random): string =>
  Array.from({ length: CODE_LEN }, () => CODE_CHARS[Math.floor(rnd() * CODE_CHARS.length)]).join('');

/** 사람이 친 코드 → 대문자·공백 뺌. 길이나 글자가 틀리면 null (믿지 않는 입력) */
export function normalizeCode(s: string): string | null {
  const c = s.replace(/\s+/g, '').toUpperCase();
  return c.length === CODE_LEN && [...c].every(ch => CODE_CHARS.includes(ch)) ? c : null;
}
