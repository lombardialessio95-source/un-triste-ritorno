import type { Transport } from './rooms.js';
export function openEmulator(role?: 'tablet'|'phone', active?:()=>boolean): Promise<Transport>;

export function openGame(role:'tablet'|'phone',active?:()=>boolean,demo?:string): Promise<Transport>;
