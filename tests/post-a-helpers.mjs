// Create through the same controls as the tablet owner.
export async function createCampaign(tablet,title,names){
 const click=id=>tablet.locator('#'+id).click({timeout:15000});
 await click('choose-new');await tablet.locator('#campaign-name').fill(title);await click('new-campaign');
 await tablet.locator('#player-count').selectOption(String(names.length));await click('new-campaign');
 for(const [i,name] of names.entries())await tablet.locator('#player-name-'+(i+1)).fill(name);
 await click('new-campaign');await click('new-campaign');
}
export async function downloadCampaign(tablet){
 const options=tablet.locator('details.options');
 if(!await options.evaluate(el=>el.open))await options.locator('summary').click();
 const event=tablet.waitForEvent('download');
 await tablet.locator('#export-backup').click();
 return (await event).path();
}
