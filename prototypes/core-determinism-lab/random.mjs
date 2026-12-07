export const XORSHIFT = 'xorshift32-lab/1';
export const WEYL = 'mulberry32-lab/1';
const U32 = 0x1_0000_0000;
const uint32 = x => Number.isInteger(x) && x >= 0 && x < U32 && !Object.is(x, -0);

export function readRandom(value) {
  if (!value || Object.keys(value).sort().join() !== 'algorithm,cursor,word' ||
      ![XORSHIFT, WEYL].includes(value.algorithm) || !uint32(value.word) ||
      (value.algorithm === XORSHIFT && value.word === 0) ||
      !Number.isSafeInteger(value.cursor) || value.cursor < 0 || Object.is(value.cursor, -0)) {
    throw new TypeError('rng-incompatible');
  }
  return Object.freeze({algorithm: value.algorithm, word: value.word, cursor: value.cursor});
}

export function seeded(seed, algorithm = XORSHIFT) {
  return readRandom({algorithm, word: seed, cursor: 0});
}

export function next(value) {
  const {algorithm, word, cursor} = readRandom(value);
  if (cursor === Number.MAX_SAFE_INTEGER) throw new RangeError('rng-counter');
  if (algorithm === XORSHIFT) {
    let n = word;
    n ^= n << 13;
    n ^= n >>> 17;
    n ^= n << 5;
    n >>>= 0;
    return Object.freeze({number: n, state: readRandom({algorithm, word: n, cursor: cursor + 1})});
  }
  const n = (word + 0x6d2b79f5) >>> 0;
  let t = Math.imul(n ^ (n >>> 15), n | 1);
  t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
  const number = (t ^ (t >>> 14)) >>> 0;
  return Object.freeze({number, state: readRandom({algorithm, word: n, cursor: cursor + 1})});
}
