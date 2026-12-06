import type { Transport } from './rooms.js';
export function openEmulator(role?: 'tablet'|'phone'): Promise<Transport>;
