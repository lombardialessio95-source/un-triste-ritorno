export type ExpeditionSheet={medical:number;capacity:number;slots:readonly {id:string;label:string;portrait:number}[]};

/** UI selection only. The session motor remains responsible for authorization and capacity. */
export function expeditionForm(sheet:ExpeditionSheet,ready:boolean,draft:Map<string,string|boolean>,
 send:(slots:string[],medical:number)=>void,single=false,label='Invia e sbarca'):HTMLElement {
 const field=document.createElement('fieldset');
 field.className='expedition-launch';
 field.disabled=!ready;
 const legend=document.createElement('legend');legend.textContent='Squadra di sbarco';field.append(legend);
 const desc=document.createElement('p');desc.textContent='Tocca i ritratti, poi conferma. Dopo lo sbarco la mappa si apre sulla plancia.';
 field.append(desc);
 const grid=document.createElement('div');grid.style.cssText='display:flex;flex-wrap:wrap;gap:.45rem';field.append(grid);
 const active=new Set(sheet.slots.filter(s=>draft.get('dispatch:'+s.id)??(single&&sheet.slots.length===1)).slice(0,sheet.capacity).map(s=>s.id));
 const confirm=document.createElement('button');confirm.type='submit';confirm.textContent=label;
 const buttons=new Map<string,HTMLButtonElement>();
 const paint=()=>{confirm.disabled=!active.size||!ready;for(const [id,b] of buttons){b.setAttribute('aria-pressed',String(active.has(id)));b.disabled=!active.has(id)&&active.size>=sheet.capacity;}};
 for(const unit of sheet.slots){
  const tile=document.createElement('button');tile.type='button';tile.setAttribute('aria-label',unit.label);tile.style.cssText='display:grid;justify-items:center;gap:.25rem;min-width:5rem';buttons.set(unit.id,tile);
  const img=document.createElement('img');img.src=new URL('../../local-game/assets/crew-'+unit.portrait+'-uomo.webp',import.meta.url).href;img.alt='';img.width=46;img.height=57;
  tile.append(img,document.createTextNode(unit.label));
  tile.onclick=()=>{if(active.has(unit.id))active.delete(unit.id);else if(active.size<sheet.capacity)active.add(unit.id);draft.set('dispatch:'+unit.id,active.has(unit.id));paint();};grid.append(tile);
 }
 const medLabel=document.createElement('label');medLabel.textContent='Scorte mediche ';
 const medical=document.createElement('input');medical.type='number';medical.required=true;medical.min='0';medical.max=String(sheet.medical);medical.step='1';
 medical.value=String(draft.get('dispatch:medical')??'0');
 medical.oninput=()=>draft.set('dispatch:medical',medical.value);
 medLabel.append(medical);
 const form=document.createElement('form');field.append(medLabel,confirm);form.append(field);
 form.onsubmit=e=>{e.preventDefault();if(!ready||!active.size||!medical.checkValidity())return;send([...active],medical.valueAsNumber);};
 paint();
 return form;
}
