import { token, type State } from '../core/schema.js';
// F0-A codec only: no automatic save or session recovery yet.
export function decode(json: string): State {
  const x: unknown = JSON.parse(json);
  if (!x || typeof x !== 'object') throw new Error('Invalid checkpoint');
  const s = x as Record<string, unknown>;
  if (Object.keys(s).length !== 4 || s.schema !== 1 || !token(s.epoch) ||
      typeof s.counter !== 'number' || !Number.isSafeInteger(s.counter) || s.counter < 0 ||
      !Array.isArray(s.accepted) || s.accepted.length !== s.counter ||
      !s.accepted.every(k => typeof k === 'string' && k.split(':').length === 2 && k.split(':').every(token)) ||
      new Set(s.accepted).size !== s.accepted.length) throw new Error('Invalid checkpoint');
  return { schema: 1, epoch: s.epoch, counter: s.counter, accepted: [...s.accepted] as string[] };
}
export function encode(state: State): string { return JSON.stringify(decode(JSON.stringify(state))); }
