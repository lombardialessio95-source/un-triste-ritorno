import {tablet,phone,crew,themes,themeColors,sectorCells} from './data.js';
const nav=document.querySelector('#routes'), view=document.querySelector('#view'), status=document.querySelector('#status');
const screens={tablet,phone}, S={sector:1,theme:0,role:'tecnico',mode:'sospesa',vote:false,target:null,selected:null,count:3,room:'Raccordo',combat:null,advice:null,executive:null};
let generation=0, previous='';
const panel=(title,body,cls='')=>'<section class="panel '+cls+'"><h2>'+title+'</h2>'+body+'</section>';
const grid=(...items)=>'<div class="grid">'+items.join('')+'</div>';
const p=s=>'<p>'+s+'</p>';
const tag=s=>'<span class="badge">'+s+'</span>';
const row=(...body)=>'<div class="row">'+body.join('')+'</div>';
const link=(route,label)=>'<a class="button" href="#'+route+'">'+label+'</a>';
const act=(id,label,attrs='')=>'<button type="button" data-action="'+id+'" '+attrs+'>'+label+'</button>';
const pick=(action,value,label,selected)=>act(action,label,'data-value="'+value+'" aria-pressed="'+selected+'"');
const roles=()=>row(pick('role','comando','Capitana Mara',S.role==='comando'),pick('role','tecnico','Tecnico Neri',S.role==='tecnico'));
const face=c=>'<div class="crew"><div class="portrait '+c[3]+'" aria-hidden="true">'+c[0]+'</div><div><h3>'+c[2]+'</h3><span class="muted">'+c[1]+'</span></div></div>';
const art=()=>'<div class="illustration" role="img" aria-label="Bozza astratta di un ponte di comando">◈ &nbsp; PONTE DI COMANDO</div>';
const enemy=i=>'<span class="enemy" role="img" aria-label="Nemico vivente '+i+'">✥</span>';
const scroll=(label,inside)=>'<div class="scroll" tabindex="0" aria-label="'+label+'">'+inside+'</div>';
function dungeon(){
 const rooms=[['Ingresso','◈ Mara',''],['Raccordo','⚙ Neri',''],['Officina','◉ Risorsa',''],['','',''],['Sala ostile',Array.from({length:S.count},(_,i)=>enemy(i+1)).join(''),'hostile'],['Sbocco ignoto','?','unknown']];
 return scroll('Planimetria scorribile','<div class="dungeon" aria-label="Dungeon noto"><svg class="links" viewBox="0 0 300 200" preserveAspectRatio="none" aria-hidden="true"><path fill="none" d="M50 50H250 M150 50V150H250"/></svg>'+rooms.map(([a,b,c])=>a?'<section class="room '+c+'" style="background-color:'+themeColors[S.theme]+'"><h3>'+a+'</h3><span>'+b+'</span></section>':'<div aria-hidden="true"></div>').join('')+'</div>');
}
function map(){
 const symbols={attuale:'●',visitata:'✓',esclusa:'×',candidata:'◇'};
 return row(...Array.from({length:9},(_,i)=>act('sector',String(i+1),'data-value="'+(i+1)+'" aria-label="Settore '+(i+1)+'" aria-pressed="'+(S.sector===i+1)+'"')))+p('● Attuale · ✓ Visitata · × Esclusa dagli indizi · ◇ Candidata')+scroll('Griglia scorribile delle coordinate','<div class="sector">'+sectorCells(S.sector).map(({coord,kind})=>act('coordinate','<strong>'+coord+'</strong><span aria-hidden="true">'+symbols[kind]+'</span>','data-value="'+coord+'" data-kind="'+kind+'" aria-label="'+coord+' '+kind+'" aria-pressed="'+(coord===S.selected)+'"'+(['attuale','visitata'].includes(kind)?' disabled':''))).join('')+'</div>')+'<p id="coord-selection">Selezione pubblica dimostrativa, senza salto o costo.</p>';
}
const mode=()=>panel('Stato del terminale',p(({sospesa:'Partita sospesa. Nessuna azione accettata.',errore:'Connessione non disponibile. I dati dimostrativi restano invariati.',allineamento:'Verifica di riallineamento. In attesa della plancia.'})[S.mode])+row(...[['sospesa','Pausa'],['errore','Errore'],['allineamento','Riallineamento']].map(([value,label])=>pick('session',value,label,S.mode===value))));
const content={
 tablet:{
 menu:()=>panel('Riprendi il viaggio',art()+p('Una nave dispersa. Una rotta da ritrovare.')+row(link('tablet/lobby','Apri lobby'),link('tablet/salvataggi','Apri salvataggi'))),
 lobby:()=>panel('Equipaggio atteso',p('3 / 3 partecipanti · Stanza dimostrativa RITORNO')+grid(...crew.slice(0,3).map(c=>panel(c[1],face(c))))+row(link('tablet/nave','Apri plancia'),link('phone/accesso','Vai al terminale'))),
 galassia:()=>panel('Settore '+S.sector,map()),
 nave:()=>grid(...[['Scafo','84 / 100'],['Carburante','9'],['Materiali','6'],['Scorte mediche','4']].map(([k,v])=>panel(k,'<strong class="data">'+v+'</strong>')))+panel('Turno 07',row(tag('FASE OPERATIVA'),link('tablet/galassia','Rotta'),link('tablet/dungeon','Squadra planetaria'),link('tablet/evento','Evento'))),
 dungeon:()=>panel('Zona esplorata',row(...themes.map((t,i)=>pick('theme',i,t,S.theme===i)))+row(...[1,2,3,4,5,6].map(n=>pick('count',n,n+' nemici',S.count===n)))+dungeon()+p('Sul tablet le risorse sono generiche. Gli sbocchi non rivelano l’interno.')),
 evento:()=>panel('Evento spaziale · anteprima',art()+p('Contenuto pubblico dimostrativo. L’illustrazione non anticipa esiti o identità.')+row(link('tablet/voti','Apri consultazione'))),
 voti:()=>panel('Consultazione pubblica',p('Alzata di mano reale. Si mostra solo il suggerimento collettivo. I controlli sotto impostano una fixture visiva, non registrano voti reali.')+row(tag('Suggerimento: '+(S.advice??'non ancora esposto')),tag('Decisione: '+(S.executive??'non ancora esposta')))+row(pick('advice','proseguire','Simula suggerimento: proseguire',S.advice==='proseguire'),pick('advice','ritirarsi','Simula suggerimento: ritirarsi',S.advice==='ritirarsi'))+(S.advice?row(pick('executive','proseguire','Simula decisione: proseguire',S.executive==='proseguire'),pick('executive','ritirarsi','Simula decisione: ritirarsi',S.executive==='ritirarsi')):'')+(S.executive?p(S.executive===S.advice?'La decisione segue il suggerimento.':'La decisione diverge dal suggerimento.'):'') ),
 diario:()=>panel('Cronologia pubblica','<ol class="list"><li>Turno 05 · rientro della squadra.</li><li>Turno 06 · rotta confermata.</li><li>Turno 07 · ingresso nella fase operativa.</li></ol>'),
 indizi:()=>panel('Registro comune',p('La prima cifra non è 8. Solo indizi condivisi nel registro.')+row(link('tablet/galassia','Apri mappa'))),
 campagna:()=>panel('Impostazioni tra turni',p('Esempio dei posti e dei rispettivi controllanti. Nessuna riassegnazione reale.')+grid(...crew.map(c=>panel(c[1],face(c))))+row(act('preview','Anteprima gestione'),link('tablet/salvataggi','Salvataggi'))),
 salvataggi:()=>panel('Snapshot locale · esempio',p('Turno consolidato: 06. Il prototipo non salva, importa o esporta campagne reali.')+row(act('preview','Verifica anteprima'),link('tablet/lobby','Torna alla lobby'))),
 finale:()=>panel('Destinazione raggiunta',tag('ESITO DIMOSTRATIVO')+p('Esito collettivo: vittoria. Record finale fittizio, senza identità segrete reali.')+row(link('tablet/menu','Torna al menu')),'end')
 },
 phone:{
 accesso:()=>panel('Collega il terminale','<form data-form="accesso"><label for="stanza">Codice stanza dimostrativo</label><input id="stanza" maxlength="12" autocomplete="off" value="RITORNO" required>'+row('<button type="submit">Continua nella demo</button>')+'</form>'+row(link('phone/riconnessione','Riconnessione'))),
 riconnessione:()=>mode()+panel('Ritorna al tuo terminale',p('Nessuna rete o credenziale reale viene utilizzata.')+row(link('phone/personaggi','Apri profilo demo'))),
 personaggi:()=>panel('Cambia profilo di anteprima',p('Questi profili sono fixture distinte, non una riassegnazione di campagna.')+roles()+row(link('phone/scheda','Apri scheda'))),
 scheda:()=>panel('Terminale personale',roles()+face(crew[S.role==='comando'?0:2])+row(tag('Operativo'),tag('PV 74 / 100'),tag('ATT 25'),tag('DIF 10'))+p('Tre slot: arma · armatura · accessorio.')+row(link('phone/armeria','Equipaggiamento'))),
 bordo:()=>panel('Azioni contestuali',p('Anteprima di un’azione operativa; non aggiorna risorse o turno.')+row(act('preview','Cura'),act('preview','Riparazione'),link('phone/decifrazione','Decifrazione'))),
 pianeta:()=>panel('Stanza: '+S.room,dungeon()+p(S.room==='Officina'?'Dettaglio contestuale dimostrativo: terminale locale da esaminare.':'Scegli un collegamento rivelato per cambiare stanza in anteprima.')+row(S.room==='Officina'?pick('room','Raccordo','Torna al raccordo',false):pick('room','Officina','Vai all’officina',false),S.room==='Officina'?act('preview','Esamina terminale'):'',link('phone/combattimento','Apri combattimento'))),
 combattimento:()=>panel('Round 02 · scelte',row(tag('PV 74 / 100'),tag('ATT 25'),tag('DIF 10'))+p('Scegli il bersaglio e un’azione dimostrativa.')+row(...[1,2,3].map(i=>pick('enemy',i,enemy(i)+' Nemico '+i+' · PV '+[40,60,30][i-1],S.target===i)))+row(...['Attacco','Difesa','Abilità speciale','Fuga'].map(x=>pick('combat',x,x,S.combat===x)))+p(S.combat?'Scelta dimostrativa: '+S.combat+'. In attesa delle altre scelte; il round non avanza.':'Gli esiti restano fittizi; il round non avanza.')),
 armeria:()=>panel('Dotazione e commercio',grid(panel('Arma',p('Lama da bordo')),panel('Armatura',p('Piastra composita')),panel('Accessorio',p('Modulo vitale')))+p('Offerta dimostrativa autorizzata. Nessun saldo viene aggiornato.')+row(act('preview','Anteprima acquisto'))),
 decifrazione:()=>panel('Sequenza dimostrativa',p('Esempio di interfaccia: 2, 4, 6, …')+row(...[7,8,9].map(n=>act('preview',String(n))))+p('Non assegna indizi o ricompense.')),
 messaggi:data=>panel(data.label,p(data.text)+roles()),
 voto:()=>panel('Scheda personale',p(S.vote?'Scelta dimostrativa sigillata. La scelta non appare sulla plancia.':'Esprimi la tua scelta dimostrativa una volta.')+row(act('vote','Sì',S.vote?'disabled':''),act('vote','No',S.vote?'disabled':''))),
 indagine:data=>data?panel(data.label,p(data.text)+row(act('preview','Interroga Elio'),act('preview','Interroga Vera'),act('preview','Anteprima accusa'))+roles()):panel('Non autorizzato',p('L’interrogatorio e l’accusa sono disponibili soltanto al comandante effettivo nella fixture.')+roles()),
 decisione:()=>S.role==='comando'?panel('Conferma di rotta','<form data-form="rotta"><label for="rotta">Coordinata (tre cifre da 1 a 9)</label><input id="rotta" name="rotta" inputmode="numeric" maxlength="3" required pattern="[1-9]{3}">'+row('<button type="submit">Verifica anteprima</button>')+'</form>'+p('Non modifica la plancia o il carburante.')+roles()):panel('Decisione non disponibile',p('Questa rotta richiede il comandante effettivo.')+roles()),
 pausa:()=>mode()+row(link('phone/riconnessione','Apri riconnessione'))
 }
};
function revealCurrentRoute(){
 const a=nav.querySelector('[aria-current=page]');
 if(!a||nav.scrollWidth<=nav.clientWidth)return;
 const item=a.getBoundingClientRect(), box=nav.getBoundingClientRect(), gutter=3;
 if(item.left<box.left+gutter)nav.scrollLeft+=item.left-box.left-gutter;
 else if(item.right>box.right-gutter)nav.scrollLeft+=item.right-box.right+gutter;
}
async function render(){
 const raw=location.hash.slice(1).split('/'), type=raw[0]==='phone'?'phone':'tablet', routes=screens[type];
 const [screen,title]=routes.find(([id])=>id===raw[1])??routes[0], key=type+'/'+screen, next=++generation;
 const changed=previous!==key; previous=key;
 view.dataset.screen=''; view.replaceChildren();
 if(changed){
  status.textContent='';
  nav.innerHTML=routes.map(([id,n])=>'<a href="#'+type+'/'+id+'"'+(id===screen?' aria-current="page"':'')+'>'+n+'</a>').join('');
  revealCurrentRoute();
  for(const a of document.querySelectorAll('[data-device]')){if(a.dataset.device===type)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}
 }
 let data=null, unavailable=false;
 if(type==='phone'&&(screen==='messaggi'||(screen==='indagine'&&S.role==='comando'))){
  try{
   const {privateDemo}=await import('./personal.js');
   if(next!==generation)return false;
   data=privateDemo(S.role,screen);
  }catch{
   if(next!==generation)return false;
   unavailable=true;
  }
 }
 view.innerHTML='<header class="page-head"><div class="eyebrow">'+(type==='tablet'?'PLANCIA PUBBLICA':'TERMINALE DI ANTEPRIMA')+'</div><h1>'+title+'</h1></header>'+ (unavailable?panel('Contenuto non disponibile',p('Il contenuto dimostrativo non è stato caricato.')+row(link('phone/personaggi','Torna alla scelta profilo'))):content[type][screen](data));
 view.dataset.screen=key;document.title=title+' | Un triste ritorno';if(changed)view.focus({preventScroll:true});
 return true;
}
function focusAfter(selector){void render().then(current=>{if(current)(view.querySelector(selector)??view).focus({preventScroll:true});});}
document.addEventListener('click',e=>{
 if(e.target.closest('.skip')){e.preventDefault();view.focus();return;}
 const b=e.target.closest('button[data-action]'); if(!b||b.disabled)return;
 const {action,value}=b.dataset;
 if(action==='coordinate'){
  S.selected=value;view.querySelector('[data-action=coordinate][aria-pressed=true]')?.setAttribute('aria-pressed','false');
  b.setAttribute('aria-pressed','true');view.querySelector('#coord-selection').textContent='Coordinata evidenziata: '+value+' (solo anteprima).';
 }else if(action==='vote'){
  S.vote=true;status.textContent='Una scelta dimostrativa registrata; nessun voto reale.';focusAfter('[data-action=vote]:not(:disabled)');
 }else if(action==='preview'){
  status.textContent='Anteprima selezionata: '+b.textContent.trim()+'. Nessun effetto di gioco.';
 }else if(['sector','theme','role','session','enemy','count','room','combat','advice','executive'].includes(action)){
  S[{session:'mode',enemy:'target'}[action]??action]=['sector','theme','enemy','count'].includes(action)?Number(value):value;
  if(action==='sector')S.selected=null;if(action==='advice')S.executive=null;if(action==='role')status.textContent='';focusAfter('[data-action='+action+'][aria-pressed=true]');
 }
});
document.addEventListener('submit',e=>{
 const form=e.target;if(!form.matches('[data-form]'))return;e.preventDefault();if(!form.reportValidity())return;
 if(form.dataset.form==='accesso')location.hash='phone/personaggi';
 if(form.dataset.form==='rotta'){
  const coord=new FormData(form).get('rotta'), cell=sectorCells(Number(coord[0])).find(x=>x.coord===coord);
  status.textContent=['attuale','visitata'].includes(cell?.kind)?'Coordinata non selezionabile in questa fixture.':'Coordinata valida per anteprima. Nessun salto eseguito.';
 }
});
window.addEventListener('hashchange',()=>void render());
window.addEventListener('resize',revealCurrentRoute,{passive:true});
void render();
