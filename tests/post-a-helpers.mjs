// Exercise the same controls as a player; capture only synthetic codes.
export async function createCampaign(tablet,title,names){
 const click=id=>tablet.locator('#'+id).click({timeout:15000});
 await click('choose-new');await tablet.locator('#campaign-name').fill(title);await click('new-campaign');
 await tablet.locator('#player-count').selectOption(String(names.length));await click('new-campaign');
 for(const [i,name] of names.entries())await tablet.locator('#player-name-'+(i+1)).fill(name);
 await click('new-campaign');await click('new-campaign');
 const codes=[];
 for(const name of names){
  await tablet.locator('#code-dialog').waitFor({state:'visible'});
  const heading=await tablet.locator('#code-name').textContent();
  if(!heading.endsWith(name)||await tablet.locator('#personal-code').textContent())throw Error('Private code not masked');
  await click('code-reveal');const code=await tablet.locator('#personal-code').textContent();
  if(!/^[a-f0-9]{32}$/.test(code))throw Error('Missing synthetic code');
  codes.push(code);await click('code-delivered');
 }
 return codes;
}
export async function downloadCampaign(tablet){
 const options=tablet.locator('details.options');
 if(!await options.evaluate(el=>el.open))await options.locator('summary').click();
 const event=tablet.waitForEvent('download');
 await tablet.locator('#export-backup').click();
 return (await event).path();
}
