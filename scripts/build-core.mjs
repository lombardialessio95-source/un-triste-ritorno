import { rmSync, cpSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
rmSync('dist', { recursive: true, force: true });
const result = spawnSync(process.platform === 'win32' ? 'tsc.cmd' : 'tsc', ['-p', 'tsconfig.json'], { stdio: 'inherit', shell: process.platform === 'win32' });
if (result.error || result.status !== 0) throw result.error ?? new Error('TypeScript build failed');
cpSync('static', 'dist', { recursive: true });
