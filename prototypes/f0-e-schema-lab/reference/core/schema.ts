export type Command = Readonly<{ id: string; epoch: string; kind: 'PING' }>;
export type State = Readonly<{ schema: 1; epoch: string; counter: number; accepted: readonly string[] }>;
export type PublicState = Readonly<{ epoch: string; counter: number }>;
export const token = (x: unknown): x is string => typeof x === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(x);
export function isCommand(x: unknown): x is Command {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return false;
  const proto = Object.getPrototypeOf(x);
  if (proto !== Object.prototype && proto !== null) return false;
  const keys = Reflect.ownKeys(x);
  if (keys.length !== 3) return false;
  const fields = ['id', 'epoch', 'kind'].map(k => Object.getOwnPropertyDescriptor(x, k));
  if (fields.some(d => !d || !d.enumerable || !Object.hasOwn(d, 'value'))) return false;
  return token(fields[0]?.value) && token(fields[1]?.value) && fields[2]?.value === 'PING';
}
export function command(epoch: string, id: string): Command {
  const c = { epoch, id, kind: 'PING' } as const;
  if (!isCommand(c)) throw new Error('Invalid command');
  return c;
}
