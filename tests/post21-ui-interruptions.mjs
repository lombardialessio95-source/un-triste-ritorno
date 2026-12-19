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
