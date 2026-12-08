import type { Choice, Message, Resource, Session } from './models.js';
import { styles } from './style.js';

export function elements(doc: Document, signal: AbortSignal) {
  function node<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, value?: string): HTMLElementTagNameMap[K] {
    const el = doc.createElement(tag);
    if (cls) el.className = cls;
    if (value !== undefined) el.textContent = value;
    return el;
  }
  function wrap(tag: 'div' | 'section' | 'main', cls: string, ...children: Node[]) {
    const el = node(tag, cls);
    el.append(...children);
    return el;
  }
  function button(label: string, invoke?: () => void, selected?: boolean) {
    const el = node('button', 'f5-button', label);
    el.type = 'button';
    if (selected !== undefined) el.setAttribute('aria-pressed', String(selected));
    el.disabled = !invoke;
    if (invoke) el.addEventListener('click', invoke, { signal });
    return el;
  }
  function panel(title: string, ...children: Node[]) {
    return wrap('section', 'f5-panel', node('h2', undefined, title), ...children);
  }
  function choices(items: readonly Choice[], onPick?: (id: string) => void) {
    const group = wrap('div', 'f5-row');
    for (const { id, label, disabled, hint } of items) {
      const control = button(label, onPick && !disabled ? () => onPick(id) : undefined);
      group.append(hint ? wrap('div', 'f5-choice', control, node('small', 'f5-muted', hint)) : control);
    }
    return group;
  }
  function resources(items: readonly Resource[]) {
    const dl = node('dl', 'f5-grid f5-resources');
    for (const { label, value, icon } of items) {
      const title = node('dt', 'f5-muted', label);
      const art=icon?{hull:'unit-1',fuel:'gear-4',materials:'gear-5',medical:'gear-6'}[icon]:undefined;
      if(art){const img=node('img','f5-stock-icon');img.src=new URL('../../local-game/assets/'+art+'.svg',import.meta.url).href;
        img.alt='';img.loading='lazy';title.prepend(img);}
      dl.append(wrap('div', 'f5-panel', title, node('dd', 'f5-data', value)));
    }
    return dl;
  }
  function messages(items: readonly Message[], heading = 'Messaggi') {
    return panel(heading, ...items.map(({ title, text }) =>
      wrap('div', 'f5-message', node('h3', undefined, title), node('p', undefined, text))));
  }
  function session(model: Session, reconnect?: () => void) {
    const wording = {
      active: ['Sessione attiva', 'Terminali collegati.'],
      paused: ['Partita sospesa', 'Le azioni sono sospese.'],
      disconnected: ['Connessione interrotta', 'In attesa di riconnessione.'],
      aligning: ['Riallineamento in corso', 'In attesa della conferma della plancia.'],
    } as const;
    const [title, fallback] = wording[model.state];
    const body = node('p', model.state === 'active' ? 'f5-muted' : 'f5-warning', model.detail ?? fallback);
    body.setAttribute('role', 'status');
    return panel(title, body, ...(model.state === 'disconnected' && reconnect ? [button('Riconnetti', reconnect)] : []));
  }
  return { node, wrap, button, panel, choices, resources, messages, session };
}

export type Elements = ReturnType<typeof elements>;

/** No game state: owns only its DOM and the listeners associated with the current render. */
export function surface<M, I>(host: HTMLElement, title: string, view: (ui: Elements, model: M, intents: I, signal: AbortSignal) => HTMLElement) {
  const doc = host.ownerDocument;
  const Controller = doc.defaultView?.AbortController ?? AbortController;
  const shell = doc.createElement('div');
  shell.className = 'utr-f5';
  const sheet = doc.createElement('style');
  sheet.textContent = styles;
  const head = doc.createElement('h1');
  head.className = 'f5-brand';
  head.textContent = title;
  const content = doc.createElement('div');
  shell.append(sheet, head, content);
  host.append(shell);
  let current: AbortController | undefined;
  let disposed = false;
  return {
    update(model: M, intents: I) {
      if (disposed) return;
      const next = new Controller();
      let output: HTMLElement;
      try {
        output = view(elements(doc, next.signal), model, intents, next.signal);
      } catch (error) {
        next.abort();
        throw error;
      }
      current?.abort();
      current = next;
      content.replaceChildren(output);
    },
    dispose() {
      disposed = true;
      current?.abort();
      shell.remove();
    }
  };
}
