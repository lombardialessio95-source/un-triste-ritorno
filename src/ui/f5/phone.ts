import { surface } from './elements.js';
import {personalDiary,type PersonalMessage} from './phone-diary.js';
import type { Elements } from './elements.js';
import type { PhoneCharacter, PhoneScreen, PhoneIntents } from './models.js';

type Appearance = 'uomo' | 'donna';
const appearances = new Map<number, Appearance>();
function portraitPreference(role: number): Appearance {
  if (appearances.has(role)) return appearances.get(role)!;
  try { return localStorage.getItem('utr.look.role.' + role) === 'donna' ? 'donna' : 'uomo'; }
  catch { return 'uomo'; }
}

function character(ui: Elements, model: PhoneCharacter, signal: AbortSignal) {
  const { node, wrap, panel, resources } = ui;
  const portrait = node('span', 'f5-portrait');
  const role = model.portrait ?? 0;
  let appearance: HTMLLabelElement | undefined;
  if (Number.isInteger(role) && role >= 1 && role <= 7) {
    const current = portraitPreference(role);
    const select = node('select');
    for (const [value, label] of [['uomo', 'Uomo'], ['donna', 'Donna']] as const) {
      const option = node('option', undefined, label); option.value = value; select.append(option);
    }
    select.value = current;
    appearance = node('label', 'f5-appearance', 'Ritratto su questo dispositivo');
    appearance.append(select);
    function load(variant: Appearance) {
      const img = node('img'); img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
      img.width = 224; img.height = 280;
      img.addEventListener('error', () => {
        if (portrait.firstChild === img) portrait.textContent = model.symbol ?? '◈';
      }, { once: true, signal });
      portrait.replaceChildren(img);
      img.src = new URL('../../local-game/assets/crew-' + role + '-' + variant + '.webp', import.meta.url).href;
    }
    load(current);
    select.addEventListener('change', () => {
      const value: Appearance = select.value === 'donna' ? 'donna' : 'uomo';
      appearances.set(role, value);
      try { localStorage.setItem('utr.look.role.' + role, value); } catch { /* selection stays in memory */ }
      load(value);
    }, { signal });
  } else portrait.textContent = model.symbol ?? '◈';
  portrait.setAttribute('aria-hidden', 'true');
  return panel('Scheda personaggio',
    wrap('div', 'f5-crew', portrait, wrap('div', 'f5-stack',
      node('h3', undefined, model.name), ...(model.name === model.role ? [] : [node('span', 'f5-muted', model.role)]),
      ...(appearance ? [appearance] : []))),
    resources(model.stats));
}

function secondary(ui: Elements, title: string, ...content: Node[]) {
  const box = ui.node('details', 'f5-panel f5-secondary');
  box.append(ui.node('summary', undefined, title), ...content);
  return box;
}

function equipment(ui: Elements, model: PhoneCharacter) {
  const inventory = ui.node('ul', 'f5-list');
  for (const item of model.equipment) inventory.append(ui.node('li', undefined, item));
  return secondary(ui, 'Equipaggiamento', model.equipment.length ? inventory :
    ui.node('p', 'f5-muted', 'Nessun equipaggiamento visualizzato.'));
}

function view(ui: Elements, model: PhoneScreen, intents: PhoneIntents, signal: AbortSignal, diary:ReturnType<typeof personalDiary>) {
  const { node, wrap, button, panel, choices, session } = ui;
  switch (model.view) {
    case 'join': {
      const form = node('form', 'f5-stack f5-form');
      const room = node('input'); room.name = 'room'; room.required = true; room.autocomplete = 'off';
      room.setAttribute('autocapitalize', 'characters');
      const name = node('input'); name.name = 'name'; name.required = true; name.setAttribute('autocomplete', 'nickname');
      const roomLabel = node('label', 'f5-muted', 'Codice stanza');
      roomLabel.append(room);
      const nameLabel = node('label', 'f5-muted', 'Nome');
      nameLabel.append(name);
      const submit = node('button', 'f5-button', model.submitting ? 'Accesso in corso' : 'Entra');
      submit.type = 'submit';
      submit.disabled = model.submitting === true || !intents.onJoin;
      form.append(roomLabel, nameLabel, submit);
      form.addEventListener('submit', event => {
        event.preventDefault();
        if (submit.disabled || !form.checkValidity()) return;
        const roomCode = room.value.trim(), playerName = name.value.trim();
        if (roomCode && playerName) intents.onJoin?.({ roomCode, name: playerName });
      }, { signal });
      return panel('Accedi alla partita', ...(model.detail ? [node('p', undefined, model.detail)] : []), form);
    }
    case 'pause': return session(model.session, intents.onReconnect);
    case 'terminal': {
      const roster = wrap('div', 'f5-row');
      for (const { id, name, role } of model.characters) {
        const pick = intents.onCharacter;
        roster.append(button(name === role ? name : name + ' · ' + role, pick ? () => pick(id) : undefined, id === model.selected?.id));
      }
      const active = model.session.state === 'active';
      const mail=diary.render(ui,(model.messages??[]) as readonly PersonalMessage[],signal);
      const event=(model.messages as readonly PersonalMessage[]|undefined)?.find(m=>m.id?.startsWith('event:'));
      const guidance=event&&model.actions.some(a=>a.id.startsWith('event'))?
        [wrap('div','f5-event-guide',node('strong',undefined,event.title),node('p',undefined,event.text))]:[];
      const actions=panel('Azioni',...guidance,model.actions.length?choices(model.actions,active?intents.onAction:undefined):
        node('p','f5-muted','Per ora non devi scegliere nulla. Segui le indicazioni sulla plancia.'));
      actions.classList.add('f5-phone-actions');
      return wrap('div', 'f5-stack', panel(model.title, roster,mail.notice),
        ...(active ? [] : [session(model.session, intents.onReconnect)]),
        actions,
        ...(model.selected ? [character(ui, model.selected, signal)] : []),
        ...(model.selected ? [equipment(ui, model.selected)] : []),mail.details);
    }
  }
}

export const mountPhone = (host: HTMLElement) => {
 const diary=personalDiary();
 const display=surface<PhoneScreen,PhoneIntents>(host,'UN TRISTE RITORNO · Telefono',
  (ui,model,intents,signal)=>view(ui,model,intents,signal,diary));
 return {...display,setDiaryScope:diary.select};
};
