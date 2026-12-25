import { dungeonIso, type DungeonCamera } from './dungeon-iso.js';
import { surface } from './elements.js';
import type { Elements } from './elements.js';
import type { Galaxy, PublicPath, PublicRoom, SectorId, TabletScreen, TabletIntents } from './models.js';

const sectors = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const satisfies readonly SectorId[];
const legend = {
  current: ['●', 'attuale'],
  visited: ['✓', 'visitata'],
  excluded: ['×', 'esclusa'],
  candidate: ['◇', 'candidata']
} as const;

export function galaxy(ui: Elements, model: Galaxy, intents: TabletIntents, active: boolean) {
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
  const chart=panel('Settore ' + model.sector, list,
    node('p', 'f5-muted', '◇ Destinazione possibile · ● Sei qui · ✓ Già visitata · × Esclusa'),
    ...(model.cells.length ? [scroll] : [node('p', undefined, 'Nessuna coordinata disponibile.')]));
  chart.classList.add('f5-chart');
  return chart;
}

function view(ui: Elements, model: TabletScreen, intents: TabletIntents, signal: AbortSignal, camera: DungeonCamera) {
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
    case 'dungeon': return dungeonIso(ui, model.title, model.rooms, model.paths??[], model.theme??'', camera,signal,model.units,intents.onDungeonAction);
    case 'log':
    case 'event': return ui.messages(model.entries, model.title);
    case 'pause': return session(model.session, intents.onReconnect);
    case 'board': {
      const active = model.session.state === 'active';
      const meeting=wrap('section','f5-panel f5-brief',node('h2',undefined,model.title),node('p','f5-badge',model.phase),
        node('p',active?'f5-muted':'f5-warning',active?'In gioco':'Partita sospesa'));
      meeting.dataset.state=model.session.state;
      const decision=model.choices?.length?panel('Scelta corrente',choices(model.choices,active?intents.onChoice:undefined)):undefined;
      decision?.classList.add('f5-decision');
      const map=model.showGalaxy===false?undefined:galaxy(ui,model.galaxy,intents,active);
      return wrap('div','f5-stack',meeting,...(active?[]:[session(model.session,intents.onReconnect)]),
        ui.resources(model.resources), ...(map&&decision?[wrap('div','f5-board-columns',map,decision)]:map?[map]:decision?[decision]:[]),
        ...(model.messages?.length?[ui.messages(model.messages)]:[]));
    }
  }
}

export const mountTablet = (host: HTMLElement,camera:DungeonCamera={zoom:1}) => {
 return surface<TabletScreen,TabletIntents>(host,'UN TRISTE RITORNO · Plancia',(ui, model, intents, signal)=>view(ui,model,intents,signal,camera));
};
