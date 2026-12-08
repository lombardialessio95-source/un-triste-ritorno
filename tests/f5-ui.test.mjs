import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const modules = new Set(['index', 'tablet', 'phone', 'elements', 'style', 'models']);
let browser, server, origin;
const html = '<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>F5 UI · test</title><main id="surface"></main><aside id="outside"><button>Esterno</button></aside></html>';
before(async () => {
  server = createServer(async (req, res) => {
    const url = req.url ?? '';
    if (req.method === 'GET' && url === '/') return res.writeHead(200, { 'Content-Type': 'text/html' }).end(html);
    const name = /^\/ui\/f5\/([a-z]+)\.js$/.exec(url)?.[1];
    if (req.method !== 'GET' || !name || !modules.has(name)) return res.writeHead(404).end();
    try {
      const data = await readFile(new URL('../dist/ui/f5/' + name + '.js', import.meta.url));
      res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(data);
    } catch {
      res.writeHead(500).end('Missing build output; run npm run build:core first.');
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE,
    args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  console.log('Chromium', browser.version());
});
after(async () => {
  await browser?.close();
  if (server?.listening) await new Promise(resolve => server.close(resolve));
});

async function open(t, width = 390, height = 844) {
  const page = await browser.newPage({ viewport: { width, height } });
  const pageErrors = [], external = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.route('**/*', route => {
    const url = route.request().url();
    if (new URL(url).origin === origin) return route.continue();
    external.push(url);return route.abort();
  });
  t.after(async () => { await page.close(); assert.deepEqual(pageErrors, []); assert.deepEqual(external, []); });
  await page.goto(origin);
  await page.evaluate(async () => {
    window.api = await import('/ui/f5/index.js');
    window.host = document.querySelector('#surface');
    window.calls = [];
    window.session = { state: 'active' };
    const cells = Array.from({ length: 81 }, (_, i) => ({
      id: 'x' + i, label: '1' + (Math.floor(i / 9) + 1) + (i % 9 + 1),
      kind: i === 0 ? 'current' : i === 1 ? 'excluded' : 'candidate', selectable: i > 1
    }));
    window.board = { view: 'board', title: 'Turno 07', phase: 'Fase operativa', session, galaxy: { sector: 1, cells },
      resources: [{ label: 'Scafo', value: '84 / 100' }, { label: 'Carburante', value: '9' },
        { label: 'Materiali', value: '6' }, { label: 'Scorte mediche', value: '4' }],
      choices: [{ id: 'publicChoice', label: 'Scelta pubblica' }] };
    window.terminal = { view: 'terminal', title: 'Equipaggio', session, selected: {
      id: 'technician', name: 'Neri', role: 'Tecnico', stats: [{ label: 'PV', value: '9 / 10' }], equipment: ['Kit']
    }, characters: [{ id: 'technician', name: 'Neri', role: 'Tecnico' }], actions: [
      { id: 'action', label: 'Proponi azione' }, { id: 'disabled', label: 'Non disponibile', disabled: true, hint: 'Attendi conferma' }
    ] };
  });
  return page;
}
test('tablet menu and lobby: reflect input; dispatch only explicit callback; remove stale listeners', async t => {
  const p = await open(t);
  await p.evaluate(() => {
    window.view = api.mountTablet(host);
    window.intents = { onChoice: id => calls.push(id) };
    view.update({ view: 'menu', intro: 'Una rotta da ritrovare', choices: [{ id: 'lobby', label: 'Apri lobby' }] }, intents);
    window.old = host.querySelector('button');
  });
  await p.getByRole('button', { name: 'Apri lobby' }).click();
  await p.evaluate(() => {
    view.update({ view: 'lobby', title: 'Equipaggio atteso', roomCode: 'STANZA', attendance: '1 / 3',
      roster: [{ name: 'Neri', status: 'Pronto' }], choices: [{ id: 'board', label: 'Apri plancia' }] }, intents);
    old.click();
  });
  assert.match(await p.locator('#surface').innerText(), /STANZA[\s\S]*Neri[\s\S]*Pronto/);
  await p.getByRole('button', { name: 'Apri plancia' }).click();
  assert.deepEqual(await p.evaluate(() => calls), ['lobby', 'board']);
  await p.evaluate(() => { window.old = host.querySelector('button'); view.dispose(); old.click(); view.update(board, intents); });
  assert.equal(await p.locator('#surface .utr-f5').count(), 0);
  assert.deepEqual(await p.evaluate(() => calls), ['lobby', 'board']);
});

test('tablet: nine sectors, map and events are controlled by the caller', async t => {
  const p = await open(t, 1024, 768);
  await p.evaluate(() => {
    window.view = api.mountTablet(host);
    window.intents = { onSector: n => calls.push(['sector', n]), onCoordinate: id => calls.push(['cell', id]), onChoice: id => calls.push(['choice', id]) };
    view.update(board, intents);
  });
  assert.equal(await p.getByRole('group', { name: 'Settori galattici' }).getByRole('button').count(), 9);
  assert.equal(await p.locator('.f5-sector button').count(), 81);
  assert.equal(await p.getByRole('button', { name: '112 · esclusa' }).isDisabled(), true);
  await p.getByRole('button', { name: 'Settore 4', exact: true }).click();
  await p.getByRole('button', { name: '113 · candidata' }).click();
  await p.getByRole('button', { name: 'Scelta pubblica' }).click();
  assert.deepEqual(await p.evaluate(() => calls), [['sector', 4], ['cell', 'x2'], ['choice', 'publicChoice']]);
  assert.equal(await p.getByRole('button', { name: 'Settore 1', exact: true }).getAttribute('aria-pressed'), 'true');
  await p.evaluate(() => view.update({ ...board, galaxy: { ...board.galaxy, sector: 4, selected: 'x2' },
    session: { state: 'paused' } }, intents));
  assert.equal(await p.getByRole('button', { name: 'Settore 4', exact: true }).getAttribute('aria-pressed'), 'true');
  assert.equal(await p.getByRole('button', { name: '113 · candidata' }).isDisabled(), true);
  assert.equal(await p.getByRole('button', { name: 'Scelta pubblica' }).isDisabled(), true);
});

test('phone: accessible join, private character view and safe reconnection states', async t => {
  const p = await open(t);
  await p.evaluate(() => {
    window.phone = api.mountPhone(host);
    window.intents = { onJoin: v => calls.push(v), onAction: id => calls.push(id),
      onReconnect: () => calls.push('reconnect') };
    phone.update({ view: 'join' }, intents);
  });
  await p.getByRole('button', { name: 'Entra' }).click();
  assert.deepEqual(await p.evaluate(() => calls), []);
  await p.getByLabel('Codice stanza').fill(' STANZA ');
  await p.getByLabel('Nome').fill(' Neri ');
  await p.getByLabel('Nome').press('Enter');
  assert.deepEqual(await p.evaluate(() => calls), [{ roomCode: 'STANZA', name: 'Neri' }]);
  await p.evaluate(() => phone.update(terminal, intents));
  assert.match(await p.locator('#surface').innerText(), /9 \/ 10[\s\S]*Kit/);
  assert.equal(await p.getByRole('button', { name: 'Non disponibile' }).isDisabled(), true);
  await p.getByRole('button', { name: 'Proponi azione' }).click();
  await p.evaluate(() => phone.update({ ...terminal, session: { state: 'disconnected' } }, intents));
  assert.equal(await p.getByRole('button', { name: 'Proponi azione' }).isDisabled(), true);
  await p.getByRole('button', { name: 'Riconnetti' }).click();
  await p.evaluate(() => phone.update({ ...terminal, session: { state: 'aligning' } }, intents));
  assert.equal(await p.getByRole('button', { name: 'Riconnetti' }).count(), 0);
  assert.equal(await p.getByRole('button', { name: 'Proponi azione' }).isDisabled(), true);
  assert.match(await p.getByRole('status').innerText(), /conferma della plancia/);
  assert.deepEqual(await p.evaluate(() => calls), [{ roomCode: 'STANZA', name: 'Neri' }, 'action', 'reconnect']);
});

test('projection rendering: no extra fields, no markup evaluation, unknown rooms stay unknown', async t => {
  const p = await open(t);
  await p.evaluate(() => {
    window.view = api.mountTablet(host);
    window.payload = '<img src="https://invalid.test" onerror="window.leaked=true">';
    view.update({ ...board, title: payload, selected: terminal.selected, secret: 'PROVA-PRIVATA' }, {});
  });
  assert.equal(await p.locator('#surface img').count(), 0);
  assert.equal(await p.locator('#surface').textContent().then(s => s.includes('PROVA-PRIVATA')), false);
  assert.equal(await p.getByRole('heading', { name: '<img src="https://invalid.test" onerror="window.leaked=true">' }).count(), 1);
  await p.evaluate(() => view.update({ view: 'dungeon', title: 'Esplorazione', rooms: [
    { visibility: 'known', row: 1, column: 1, title: 'Ingresso', enemies: ['Nemico 1', 'Nemico 2'] },
    { visibility: 'unexplored', row: 1, column: 2, title: 'NON-SVELARE', hint: 'NON-SVELARE', enemies: ['NON-SVELARE'] }
  ] }, {}));
  assert.equal(await p.getByRole('img', { name: /^Nemico/ }).count(), 2);
  assert.match(await p.locator('#surface').innerText(), /Stanza inesplorata/);
  assert.doesNotMatch(await p.locator('#surface').innerHTML(), /NON-SVELARE/);
  await p.evaluate(() => view.update({ view: 'log', title: 'Diario', entries: [{ title: 'Pubblico', text: 'Letto', private: 'NON-SVELARE' }] }, {}));
  assert.match(await p.locator('#surface').innerText(), /Diario[\s\S]*Letto/);
  assert.doesNotMatch(await p.locator('#surface').innerHTML(), /NON-SVELARE/);
});

test('responsive board/phone: narrow to desktop, internal scroll, 44 px controls and scoped black style', async t => {
  const p = await open(t);
  await p.evaluate(() => { window.tabletView = api.mountTablet(host); window.phoneView = api.mountPhone(host);
    tabletView.update(board, { onSector() {}, onCoordinate() {} }); phoneView.update(terminal, { onAction() {} }); });
  const profiles = [[320, 640], [390, 844], [430, 932], [844, 390], [768, 1024], [1440, 900]];
  const evidence = [];
  for (const [width, height] of profiles) {
    await p.setViewportSize({ width, height });
    const m = await p.evaluate(() => {
      const wrap = document.querySelector('.utr-f5');
      const scroll = document.querySelector('.f5-scroll');
      const rgb = style => style.match(/\d+/g).slice(0, 3).map(Number);
      const lum = style => rgb(style).map(x => x / 255).map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4)
        .reduce((n, x, i) => n + x * [.2126, .7152, .0722][i], 0);
      const style = getComputedStyle(wrap);
      const panel = getComputedStyle(wrap.querySelector('.f5-panel'));
      const projected = [...document.querySelectorAll('.utr-f5 button')].map(b => b.getBoundingClientRect());
      return { page: document.documentElement.scrollWidth, inner: scroll.clientWidth, grid: scroll.scrollWidth,
        smallest: Math.min(...projected.flatMap(r => [r.height, r.width])),
        black: style.backgroundColor, outside: getComputedStyle(document.querySelector('#outside button')).backgroundColor,
        contrast: (lum(panel.color) + .05) / (lum(panel.backgroundColor) + .05) };
    });
    assert.ok(m.page <= width, 'no page overflow at ' + width);
    assert.ok(m.smallest >= 44, 'touch targets at ' + width);
    assert.ok(m.contrast >= 4.5);
    assert.equal(m.black, 'rgb(0, 0, 0)');
    assert.notEqual(m.outside, m.black);
    if (width === 320) assert.ok(m.grid > m.inner, 'horizontal map scroll stays local');
    evidence.push({ width, height, ...m, contrast: Number(m.contrast.toFixed(2)) });
  }
  console.log('Viewport evidence:', JSON.stringify(evidence));
});
