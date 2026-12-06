import { command } from '../core/schema.js';
const epoch = document.querySelector<HTMLInputElement>('#epoch')!;
const output = document.querySelector<HTMLPreElement>('#output')!;
document.querySelector<HTMLButtonElement>('#prepare')!.addEventListener('click', () => {
  try { output.textContent = JSON.stringify(command(epoch.value.trim(), crypto.randomUUID()), null, 2); }
  catch { output.textContent = 'Epoca non valida.'; }
});
