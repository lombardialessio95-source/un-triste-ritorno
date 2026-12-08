import { surface } from './elements.js';
import type { Elements } from './elements.js';
import type { Galaxy, PublicRoom, SectorId, TabletScreen, TabletIntents } from './models.js';

const sectors = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const satisfies readonly SectorId[];
const legend = {
  current: ['●', 'attuale'],
  visited: ['✓', 'visitata'],
  excluded: ['×', 'esclusa'],
  candidate: ['◇', 'candidata']
} as const;

function galaxy(ui: Elements, model: Galaxy, intents: TabletIntents, active: boolean) {
  const { node, wrap, button, panel } = ui;
  const list = wrap('div', 'f5-row f5-sectors');
  list.setAttribute('role', 'group');
  list.setAttribute('aria-label', 'Settori galattici');
  for (const sector of sectors) {
    const pick = intents.onSector;
    list.append(button('Settore ' + sector, pick ? () => pick(sector) : undefined, model.sector === sector));
  }
  const cells = wrap('div', 'f5-sector');
  for (const { id, label, kind, selectable } of model.cells) {
    const [symbol, meaning] = legend[kind];
    const pick = intents.onCoordinate;
    const cell = button(label, active && selectable && pick ? () => pick(id) : undefined, id === model.selected);
    cell.dataset.kind = kind;
    cell.setAttribute('aria-label', label + ' · ' + meaning);
    const mark = node('span', undefined, symbol);
    mark.setAttribute('aria-hidden', 'true');
    cell.append(mark);
    cells.append(cell);
  }
  const scroll = wrap('div', 'f5-scroll', cells);
  scroll.tabIndex = 0;
  scroll.setAttribute('role', 'region');
  scroll.setAttribute('aria-label', 'Coordinate del settore ' + model.sector);
  return panel('Galassia · Settore ' + model.sector, list,
    node('p', 'f5-muted', '● Attuale · ✓ Visitata · × Esclusa · ◇ Candidata'),
    ...(model.cells.length ? [scroll] : [node('p', undefined, 'Nessuna coordinata disponibile.')]));
}

function dungeon(ui: Elements, title: string, rooms: readonly PublicRoom[]) {
  const { node, wrap, panel } = ui;
  const grid = wrap('div', 'f5-dungeon');
  for (const room of rooms) {
    if (!Number.isInteger(room.column) || room.column < 1 ||
        !Number.isInteger(room.row) || room.row < 1) continue;
    const cell = wrap('section', 'f5-room');
    cell.style.gridColumnStart = String(room.column);
    cell.style.gridRowStart = String(room.row);
    if (room.visibility === 'unexplored') {
      cell.classList.add('f5-unknown');
      cell.append(node('h3', undefined, 'Stanza inesplorata'), node('p', undefined, '?'));
    } else {
      cell.append(node('h3', undefined, room.title));
      if (room.hint) cell.append(node('p', 'f5-muted', room.hint));
      for (const label of room.enemies ?? []) {
        const mark = node('span', 'f5-enemy', '✥');
        mark.setAttribute('role', 'img');
        mark.setAttribute('aria-label', label);
        cell.append(mark);
      }
    }
    grid.append(cell);
  }
  const scroll = wrap('div', 'f5-scroll', grid);
  scroll.tabIndex = 0;
  scroll.setAttribute('role', 'region');
  scroll.setAttribute('aria-label', 'Planimetria conosciuta');
  return panel(title, scroll);
}

function view(ui: Elements, model: TabletScreen, intents: TabletIntents) {
  const { node, wrap, panel, choices, session } = ui;
  switch (model.view) {
    case 'menu': {
      const art = node('div', 'f5-illustration', '◈  PONTE DI COMANDO');
      art.setAttribute('aria-hidden', 'true');
      return panel('Riprendi il viaggio', art, node('p', undefined, model.intro), choices(model.choices, intents.onChoice));
    }
    case 'lobby': {
      const roster = node('ul', 'f5-roster');
      for (const { name, status } of model.roster) {
        const row = node('li', 'f5-panel');
        row.append(node('strong', undefined, name), node('span', 'f5-badge', status));
        roster.append(row);
      }
      return panel(model.title, ...(model.roomCode ? [node('p', 'f5-badge', 'Stanza: ' + model.roomCode)] : []),
        node('p', undefined, model.attendance), roster, choices(model.choices, intents.onChoice));
    }
    case 'dungeon': return dungeon(ui, model.title, model.rooms);
    case 'log':
    case 'event': return ui.messages(model.entries, model.title);
    case 'pause': return session(model.session, intents.onReconnect);
    case 'board': {
      const active = model.session.state === 'active';
      return wrap('div', 'f5-stack', panel(model.title, node('p', 'f5-badge', model.phase)),
        session(model.session, intents.onReconnect),
        ui.resources(model.resources), ...(model.showGalaxy===false?[]:[galaxy(ui, model.galaxy, intents, active)]),
        ...(model.choices?.length ? [panel('Scelte', choices(model.choices, active ? intents.onChoice : undefined))] : []),
        ...(model.messages?.length ? [ui.messages(model.messages)] : []));
    }
  }
}

export const mountTablet = (host: HTMLElement) => surface<TabletScreen, TabletIntents>(host, 'UN TRISTE RITORNO · Plancia', view);
