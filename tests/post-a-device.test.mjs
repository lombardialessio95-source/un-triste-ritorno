import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setupTabletDevice } from '../dist/ui/game-tablet-device.js';

function setup(t, { supportsFullscreen = true, requestWake } = {}) {
  const dom = Object.assign(new EventTarget(), {
    fullscreenElement: null, fullscreenEnabled: supportsFullscreen, visibilityState: 'visible',
  });
  const page = new EventTarget();
  dom.documentElement = {
    async requestFullscreen() {
      dom.fullscreenElement = dom.documentElement;
      dom.dispatchEvent(new Event('fullscreenchange'));
    },
  };
  dom.exitFullscreen = async () => {
    dom.fullscreenElement = null;
    dom.dispatchEvent(new Event('fullscreenchange'));
  };
  for (const [key, value] of [['document', dom], ['window', page], ['navigator', {
    wakeLock: requestWake ? { request: requestWake } : undefined,
  }]]) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else delete globalThis[key];
    });
  }
  const fullscreenButton = Object.assign(new EventTarget(), {
    textContent: '', attributes: new Map(),
    setAttribute(name, value) { this.attributes.set(name, value); },
  });
  const fullscreenMessage = { hidden: true };
  const wakeMessage = { hidden: true };
  const device = setupTabletDevice({ fullscreenButton, fullscreenMessage, wakeMessage });
  return { ...device, fullscreenButton, fullscreenMessage, wakeMessage, dom, page };
}

function sentinel() {
  return Object.assign(new EventTarget(), {
    released: false,
    async release() {
      this.released = true;
      this.dispatchEvent(new Event('release'));
    },
  });
}

const settle = () => new Promise(resolve => setImmediate(resolve));

test('POST-01: enter, Escape-equivalent event, exit and a rejected fullscreen request', async t => {
  const { fullscreenButton: button, fullscreenMessage: message, dom } = setup(t);
  const click = async () => { button.dispatchEvent(new Event('click')); await settle(); };
  assert.equal(button.textContent, 'Schermo intero');
  await click();
  assert.equal(button.textContent, 'Esci dallo schermo intero');
  assert.equal(button.attributes.get('aria-pressed'), 'true');
  await dom.exitFullscreen();
  assert.equal(button.attributes.get('aria-pressed'), 'false');
  await click();
  await click();
  assert.equal(dom.fullscreenElement, null);
  dom.documentElement.requestFullscreen = async () => { throw new DOMException('Denied'); };
  await click();
  assert.equal(message.hidden, false);
  assert.match(message.textContent, /Puoi giocare lo stesso/);
});

test('POST-03: idle, active, hidden, visible, page cache and finish', async t => {
  const locks = [];
  const { setKeepAwake, wakeMessage, dom, page } = setup(t, {
    async requestWake(kind) { assert.equal(kind, 'screen'); const next = sentinel(); locks.push(next); return next; },
  });
  await settle();
  assert.equal(locks.length, 0);
  setKeepAwake(true);
  setKeepAwake(true);
  await settle();
  assert.equal(locks.length, 1);
  assert.equal(wakeMessage.hidden, true);

  dom.visibilityState = 'hidden';
  dom.dispatchEvent(new Event('visibilitychange'));
  assert.equal(locks[0].released, true);
  assert.equal(locks.length, 1);
  dom.visibilityState = 'visible';
  dom.dispatchEvent(new Event('visibilitychange'));
  await settle();
  assert.equal(locks.length, 2);

  page.dispatchEvent(new Event('pagehide'));
  assert.equal(locks[1].released, true);
  page.dispatchEvent(new Event('pageshow'));
  await settle();
  assert.equal(locks.length, 3);

  await locks[2].release();
  assert.equal(wakeMessage.hidden, false);
  await settle();
  assert.equal(locks.length, 3, 'a system release must not cause a retry loop');
  dom.dispatchEvent(new Event('visibilitychange'));
  await settle();
  assert.equal(locks.length, 4);
  setKeepAwake(false);
  assert.equal(locks[3].released, true);
  assert.equal(wakeMessage.hidden, true);
});

test('POST-03: ending during a pending wake request releases the late result', async t => {
  const late = sentinel();
  let grant;
  let requests = 0;
  const { setKeepAwake, wakeMessage } = setup(t, {
    requestWake() { requests++; return new Promise(resolve => { grant = resolve; }); },
  });
  setKeepAwake(true);
  setKeepAwake(false);
  grant(late);
  await settle();
  assert.equal(late.released, true);
  assert.equal(requests, 1);
  assert.equal(wakeMessage.hidden, true);
});

test('POST-01/03: no browser support leaves playable controls and usable advice', async t => {
  const { setKeepAwake, wakeMessage, fullscreenButton, fullscreenMessage, dom } =
    setup(t, { supportsFullscreen: false });
  delete dom.fullscreenElement;
  dom.dispatchEvent(new Event("fullscreenchange"));
  assert.equal(fullscreenButton.textContent, "Schermo intero");
  fullscreenButton.dispatchEvent(new Event('click'));
  setKeepAwake(true);
  await settle();
  assert.match(fullscreenMessage.textContent, /Puoi giocare lo stesso/);
  assert.match(wakeMessage.textContent, /impostazioni del tablet/);
  setKeepAwake(false);
  assert.equal(wakeMessage.hidden, true);
});
