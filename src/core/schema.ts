export type Command = Readonly<{ id: string; epoch: string; kind: 'PING' }>;
export type State = Readonly<{ schema: 1; epoch: string; counter: number; accepted: readonly string[] }>;
export type PublicState = Readonly<{ epoch: string; counter: number }>;
export const token = (x: unknown): x is string => typeof x === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(x);
export function isCommand(x: unknown): x is Command {
  if (!x || typeof x !== 'object') return false;
  const c = x as Record<string, unknown>;
  return Object.keys(c).length === 3 && token(c.id) && token(c.epoch) && c.kind === 'PING';
}
export function command(epoch: string, id: string): Command {
  const c = { epoch, id, kind: 'PING' } as const;
  if (!isCommand(c)) throw new Error('Invalid command');
  return c;
}
