import assert from 'node:assert/strict';

/**
 * Simulate one ordinary phone being suspended at a completed turn.
 * Only the deliberate lifecycle fault is injected. All observations and the
 * reconnect are through the actual player-facing browser interface.
 */
export async function exerciseInterruption({tablet,phones,turn,trace,once}) {
 if(turn<3||once.has('phone-suspension'))return;
 assert.ok(phones.length>=4,'multiplayer rehearsal requires real browser phone pages');
 const disconnected=phones.at(-1), observer=phones[0];
 const phase=tablet.locator('#post16-next');
 const isReady=p=>p.locator('#surface[data-ready="true"]');
 await Promise.all(phones.map(p=>isReady(p).waitFor({state:'visible',timeout:15000})));
 const begin=tablet.getByRole('button',{name:'Apri il turno seguente',exact:true});
 await begin.waitFor({state:'visible',timeout:15000});
 const ship=tablet.locator('#game-board').innerText();
 const before=await ship;

 const start=Date.now();
 await disconnected.evaluate(()=>document.dispatchEvent(new Event('freeze')));
 await phase.filter({hasText:'Partita in pausa'}).waitFor({state:'visible',timeout:15000});
 await observer.locator('#surface[data-sync="paused"]').waitFor({state:'visible',timeout:15000});
 assert.equal(await observer.getByRole('heading',{name:'Scheda personaggio',exact:true}).count(),0);
 assert.equal(await isReady(disconnected).count(),0);
 const pausedMs=Date.now()-start;
 const resume=Date.now();
 await disconnected.locator('#retry').click();
 await Promise.all(phones.map(p=>isReady(p).waitFor({state:'visible',timeout:15000})));

 await begin.waitFor({state:'visible',timeout:15000});
 assert.equal(await tablet.locator('#game-board').innerText(),before,'public board unchanged after reconnect before the next player action');
 once.add('phone-suspension');
 trace.push(`Turno ${turn}: sospensione simulata di un telefono; pausa osservata in ${pausedMs} ms; riconnessione dal pulsante in ${Date.now()-resume} ms; plancia invariata.`);
}

/** Voluntary close and reload: only visible catalog and original browser identities. */
export async function exerciseColdResume({tablet,phones,turn,trace,once,link,names,campaignName,enabled=false}){
 if(!enabled||turn<4||once.has('cold-resume'))return;
 assert.equal(names.length,phones.length);
 assert.ok(campaignName&&link,'required campaign label and original invitation');
 const begin=tablet.getByRole('button',{name:'Apri il turno seguente',exact:true});
 await begin.waitFor({state:'visible',timeout:15000});
 const before=await tablet.locator('#game-board').innerText();
 await tablet.locator('#post17-tools-open').click();
 await tablet.locator('.options summary').click();
 await tablet.locator('#terminate-managed').click();
 await tablet.locator('#campaign-status').filter({hasText:'Partita chiusa.'}).waitFor({state:'visible',timeout:15000});

 await tablet.reload();
 await tablet.locator('#choose-resume').click();
 await tablet.getByRole('radio',{name:campaignName,exact:false}).check({timeout:15000});
 await tablet.locator('#open-campaign').click();
 await tablet.locator('#share-invite').click();
 assert.equal(await tablet.locator('#invite-link').inputValue(),link,'same visible invitation after cold reopen');
 for(const [index,phone] of phones.entries()){
  if(phone.url()===link)await phone.reload();else await phone.goto(link);
  await phone.locator('#phone-seat').selectOption({label:names[index]});
  await phone.locator('#join').click();
 }
 await tablet.locator('#begin-managed').click({timeout:30000});
 await Promise.all(phones.map(p=>p.locator('#surface[data-ready="true"]').waitFor({state:'visible',timeout:15000})));
 await begin.waitFor({state:'visible',timeout:15000});
 assert.equal(await tablet.locator('#game-board').innerText(),before,'public checkpoint after reopen matches the closed boundary');
 once.add('cold-resume');
 trace.push(`Turno ${turn}: chiusura dalla plancia, ricaricamento e ripresa dal catalogo con lo stesso link; tutti i telefoni di nuovo pronti, plancia invariata.`);
}
