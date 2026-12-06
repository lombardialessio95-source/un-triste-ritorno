import { token } from '../core/schema.js';
function segment(value: string): string {
  if (!token(value)) throw new Error('Invalid path segment');
  return value;
}
export function roomPath(room: string): string { return `rooms/${segment(room)}`; }
export function commandPath(room: string, uid: string, id: string): string {
  return `${roomPath(room)}/commands/${segment(uid)}/${segment(id)}`;
}
export function privatePath(room: string, uid: string): string {
  return `${roomPath(room)}/private/${segment(uid)}`;
}
