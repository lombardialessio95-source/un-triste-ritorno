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
  return panel('Galassia · Settore ' + model.sector, list,
    node('p', 'f5-muted', '● Attuale · ✓ Visitata · × Esclusa · ◇ Candidata'),
    ...(model.cells.length ? [scroll] : [node('p', undefined, 'Nessuna coordinata disponibile.')]));
}

function dungeon(ui: Elements, title: string, rooms: readonly PublicRoom[], paths: readonly PublicPath[] = []) {
  const { node, wrap, panel } = ui;
  const cells=rooms.filter(r=>Number.isSafeInteger(r.column)&&r.column>0&&r.column<=32&&Number.isSafeInteger(r.row)&&r.row>0&&r.row<=32);
  if(!cells.length)return panel(title,node('p','f5-muted','Nessuna stanza esplorabile al momento.'));
  const left=Math.min(...cells.map(r=>r.column)),top=Math.min(...cells.map(r=>r.row));
  const xy=(r:PublicRoom)=>[(r.column-left)*126+63,(r.row-top)*87+43];
  const width=(Math.max(...cells.map(r=>r.column))-left+1)*126;
  const height=(Math.max(...cells.map(r=>r.row))-top+1)*87;
  type Attr=Record<string,string|number>;
  const svg=(tag:string,attrs:Attr={},label?:string)=>{
    const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));
    if(label!==undefined)el.textContent=label;
    return el;
  };
  const map=svg('svg',{width,height,viewBox:`0 0 ${width} ${height}`,role:'img','aria-label':'Mappa di stanze e corridoi noti'});
  const byId=new Map(cells.filter(r=>r.id!==undefined).map(r=>[r.id,r]));
  // Only projected, open passages; geometric adjacency is never a passage.
  for(const path of paths){
    const from=byId.get(path.a),to=byId.get(path.b);
    if(!from||!to)continue;
    const [x1,y1]=xy(from),[x2,y2]=xy(to);
    map.append(svg('line',{x1:x1!,y1:y1!,x2:x2!,y2:y2!,stroke:'#94DFD2','stroke-width':5}));
  }
  const descriptions=node('ul','f5-dungeon-summary');
  for(const room of cells){
    const [x,y]=xy(room) as [number,number];
    const known=room.visibility==='known';
    // The slot on the procedural 6-column grid is stable as exploration expands.
    const name='Stanza '+((room.row-1)*6+room.column);
    const members=known?(room.occupants??[]):[],enemies=known?(room.enemies?.length??0):0;
    const marks=[members.length?'◆ '+members.length:'',enemies?'✥ '+enemies:'',known&&room.hint?'✦':''].filter(Boolean).join('   ');
    const detail=known?[members.length?'Equipaggio: '+members.join(', '):'',enemies?'Nemici: '+enemies:'',room.hint??''].filter(Boolean).join(' · '):'inesplorata';
    const group=svg('g');group.append(svg('title',{},[name,detail].filter(Boolean).join(' · ')),
      svg('rect',{x:x-53,y:y-30,width:106,height:60,rx:9,fill:known?'#10191D':'#080E12',stroke:known?'#94DFD2':'#B5C7C9',
        'stroke-width':2,...(known?{}:{'stroke-dasharray':'5 5'})}),
      svg('text',{x,y:y-5,fill:'#F3EFE4','font-size':14,'text-anchor':'middle'},name),
      svg('text',{x,y:y+15,fill:'#FFC369','font-size':14,'text-anchor':'middle'},known?marks:'?'));
    map.append(group);
    descriptions.append(node('li',undefined,[name,detail].filter(Boolean).join(' · ')));
  }
  const scroll=wrap('div','f5-scroll',map);
  scroll.tabIndex=0;
  scroll.setAttribute('role','region');scroll.setAttribute('aria-label','Planimetria conosciuta');
  const summary=node('details','f5-muted');summary.append(node('summary',undefined,'Elenco delle stanze e delle squadre'),descriptions);
  return panel(title,node('p','f5-muted','◆ Equipaggio · ✥ Nemici · ✦ Risorse · ? Inesplorata'),scroll,summary);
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
    case 'dungeon': return dungeon(ui, model.title, model.rooms, model.paths);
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

export const mountTablet = (host: HTMLElement) => surface<TabletScreen, TabletIntents>(host, 'UN TRISTE RITORNO · Plancia', view);
