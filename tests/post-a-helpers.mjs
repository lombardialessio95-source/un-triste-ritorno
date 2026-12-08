// Exercise the same controls as a player; capture only synthetic codes.
export async function createCampaign(tablet,title,names,{validate=false}={}){
 const click=id=>tablet.locator('#'+id).click({timeout:15000});
 const codeField=i=>tablet.locator('#player-code-'+(i+1));
 await click('choose-new');await tablet.locator('#campaign-name').fill(title);await click('new-campaign');
 await tablet.locator('#player-count').selectOption(String(names.length));await click('new-campaign');
 const codes=names.map((_,i)=>'a'+String(i+1).padStart(4,'0'));
 for(const [i,name] of names.entries()){
  await tablet.locator('#player-name-'+(i+1)).fill(name);
  await codeField(i).fill(codes[i]);
 }
 if(validate){
  const message=tablet.locator('#campaign-status');
  await codeField(0).fill('AB12');await click('new-campaign');
  if(!await codeField(0).isVisible()||!/lettera|cifre|numeri/i.test(await message.textContent()))throw Error('Invalid format was not explained');
  await codeField(0).fill(codes[0].toUpperCase());await codeField(1).fill(codes[0]);await click('new-campaign');
  if(!await codeField(1).isVisible()||!/divers|duplicat|già/i.test(await message.textContent()))throw Error('Case-insensitive duplicate was not explained');
  await codeField(1).fill(codes[1]);
  if(await codeField(1).getAttribute('type')==='password')throw Error('Short code must be visible while typing');
 }
 await click('new-campaign');await click('new-campaign');
 return codes.map((code,i)=>i%2?code.toUpperCase():code.toLowerCase());
}
export async function downloadCampaign(tablet){
 const options=tablet.locator('details.options');
 if(!await options.evaluate(el=>el.open))await options.locator('summary').click();
 const event=tablet.waitForEvent('download');
 await tablet.locator('#export-backup').click();
 return (await event).path();
}
