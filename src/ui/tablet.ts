import { initial, apply, project } from '../core/engine.js';
import { command } from '../core/schema.js';
import { encode } from '../saves/checkpoint.js';
let state = initial(crypto.randomUUID());
const view = document.querySelector<HTMLPreElement>('#state')!;
function render() { view.textContent = JSON.stringify(project(state), null, 2); }
document.querySelector<HTMLButtonElement>('#ping')!.addEventListener('click', () => {
  state = apply(state, 'tablet-demo', command(state.epoch, crypto.randomUUID())).state;
  render();
});
document.querySelector<HTMLButtonElement>('#snapshot')!.addEventListener('click', () => {
  document.querySelector<HTMLPreElement>('#json')!.textContent = encode(state);
});
render();
