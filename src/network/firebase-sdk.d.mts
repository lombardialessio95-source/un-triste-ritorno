import type { Transport } from './rooms.js';
export function openEmulator(role?: 'tablet'|'phone', active?:()=>boolean): Promise<Transport>;
