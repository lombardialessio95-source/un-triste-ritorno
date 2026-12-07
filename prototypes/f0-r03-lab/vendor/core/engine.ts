import { isCommand, token, type State, type PublicState } from './schema.js';
export function initial(epoch: string): State {
  if (!token(epoch)) throw new Error('Invalid epoch');
  return { schema: 1, epoch, counter: 0, accepted: [] };
}
// Tablet only. Sender identity is supplied by the trusted transport, not the payload.
export function apply(state: State, sender: string, input: unknown): { state: State; result: 'accepted' | 'duplicate' | 'rejected' } {
  if (!token(sender) || !isCommand(input) || input.epoch !== state.epoch) return { state, result: 'rejected' };
  const key = `${sender}:${input.id}`;
  if (state.accepted.includes(key)) return { state, result: 'duplicate' };
  if (state.counter >= Number.MAX_SAFE_INTEGER) return { state, result: 'rejected' };
  return { state: { ...state, counter: state.counter + 1, accepted: [...state.accepted, key] }, result: 'accepted' };
}
export function project(state: State): PublicState {
  return { epoch: state.epoch, counter: state.counter };
}
