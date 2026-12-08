import { surface } from './elements.js';
import type { Elements } from './elements.js';
import type { PhoneCharacter, PhoneScreen, PhoneIntents } from './models.js';

function character(ui: Elements, model: PhoneCharacter) {
  const { node, wrap, panel, resources } = ui;
  const portrait = node('span', 'f5-portrait');
  if(Number.isInteger(model.portrait)&&model.portrait!>=1&&model.portrait!<=7){
    const img=node('img');img.src=new URL('../../local-game/assets/portrait-'+model.portrait+'.svg',import.meta.url).href;
    img.alt='';img.loading='lazy'; portrait.append(img);
  } else portrait.textContent=model.symbol??'◈';
  portrait.setAttribute('aria-hidden', 'true');
  const inventory = node('ul', 'f5-list');
  for (const item of model.equipment) inventory.append(node('li', undefined, item));
  return panel('Scheda personaggio',
    wrap('div', 'f5-crew', portrait, wrap('div', 'f5-stack',
      node('h3', undefined, model.name), node('span', 'f5-muted', model.role))),
    resources(model.stats),
    node('h3', undefined, 'Equipaggiamento'),
    model.equipment.length ? inventory : node('p', 'f5-muted', 'Nessun equipaggiamento visualizzato.'));
}

function view(ui: Elements, model: PhoneScreen, intents: PhoneIntents, signal: AbortSignal) {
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
        roster.append(button(name + ' · ' + role, pick ? () => pick(id) : undefined, id === model.selected?.id));
      }
      const active = model.session.state === 'active';
      return wrap('div', 'f5-stack', panel(model.title, roster),
        session(model.session, intents.onReconnect),
        ...(model.selected ? [character(ui, model.selected)] : []),
        panel('Azioni', model.actions.length ? choices(model.actions, active ? intents.onAction : undefined)
          : node('p', 'f5-muted', 'Nessuna azione visualizzata.')),
        ...(model.messages?.length ? [ui.messages(model.messages)] : []));
    }
  }
}

export const mountPhone = (host: HTMLElement) => surface<PhoneScreen, PhoneIntents>(host, 'UN TRISTE RITORNO · Telefono', view);
