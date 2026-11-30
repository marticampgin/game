import { test, expect } from '@playwright/test';
import { applyCommand, botCommand, createMatch, getActions } from '../src/game/index.js';
import { combatTiming } from '../public/combat-timing.js';

const duo = [
  {id:'p1', name:'Moss', classId:'guardian', bot:false},
  {id:'p2', name:'Cinder', classId:'alchemist', bot:true},
];

async function verifiedPost(page, headers, endpoint, data) {
  const response = await page.request.post('/api/profile' + endpoint, {headers, data});
  expect(response.ok(), await response.text()).toBe(true);
  return response.json();
}

function winningDuel() {
  // Draft balance can change which seat wins a particular seed. Select a real
  // duel whose last basic attack can be performed through the ordinary HUD.
  for (let i = 0; i < 32; i++) {
    const seed = 'career-finish-' + i;
    let state = createMatch({seed,players:duo,career:{runId:'fixture',seats:{p1:[]}}});
    const commands = [];
    while (state.phase !== 'finished' && commands.length < 400) {
      if (state.activeId === 'p1' && state.phase === 'action' &&
          getActions(state,'p1').some(action => action.id === 'attack' && !action.disabled) &&
          applyCommand(state,'p1',{type:'act',actionId:'attack',targetId:'p2'}).winnerId === 'p1')
        return {seed,commands};
      const command = botCommand(state);
      commands.push(command);
      state = applyCommand(state,state.activeId,command);
    }
  }
  throw Error('No playable Guardian finishing blow across 32 seeded duels.');
}

for (const lang of ['en','ru']) test('the '+lang+' finishing blow settles coins and carries the tracked goal to the Outfitter', async ({page},testInfo) => {
  await page.setViewportSize({width:1280,height:720});
  await page.goto('/');
  await page.locator('.menu-language').selectOption(lang);
  await page.locator('[data-ui="quests"]').click();
  await page.locator('.pg-license-goal').click();
  await page.locator('[data-pg="reward"][data-value="crossroads-charm"]').click();
  await page.locator('[data-pg="track"]').click();
  await expect(page.locator('[data-pg="track"]')).toHaveAttribute('aria-pressed','true');
  await page.locator('[data-pg="back"]').click();
  const headers = await page.evaluate(async () => {
    const client = await import('/career-client.js');
    await client.initCareer();
    return client.profileHeaders();
  });
  const {seed,commands} = winningDuel();
  const start = await verifiedPost(page, headers, '/solo', {seed,players:duo});
  const state = commands.reduce((prior,cmd) => applyCommand(prior,prior.activeId,cmd), start.state);
  expect(state.activeId).toBe('p1');
  expect(state.phase).toBe('action');
  for (let from = 0; from < commands.length; from += 48) {
    await verifiedPost(page, headers, '/solo/' + state.career.runId, {from,commands:commands.slice(from,from+48)});
  }
  await page.evaluate(save => {
    const preferences=JSON.parse(localStorage.getItem('rift-preferences') || '{}');
    localStorage.setItem('rift-preferences',JSON.stringify({...preferences,reduce:true}));
    sessionStorage.setItem('rift-solo',JSON.stringify({state:save,viewerId:'p1'}));
  }, {...state,careerJournal:commands});
  await page.reload();
  await page.locator('[data-execute="attack"]').click();
  const finish=await page.evaluate(async () => {
    const {viewMatch}=await import('/src/game/index.js');
    const save=JSON.parse(sessionStorage.getItem('rift-solo'));
    const {winnerId,lastAction}=viewMatch(save.state,save.viewerId);
    return {winnerId,lastAction};
  });
  expect(finish.winnerId).toBe('p1');
  // Reduced motion still plays the status receipts. Give the browser its
  // normal assertion window after this particular action's authored runtime.
  const timing=combatTiming(finish.lastAction,40,true);
  await expect(page.locator('.result h2')).toBeVisible({timeout:timing.last+timing.tail+5000});
  await expect(page.locator('.result-purse')).toContainText(lang==='ru' ? 'Монеты за долгосрочные задания' : 'lifetime quest coins');
  const verified = await (await page.request.get('/api/profile',{headers})).json();
  expect(verified.totals.wins).toBe(1);
  expect(verified.lastSettlement.lifetimeCoins).toBeGreaterThanOrEqual(35);
  const goal=page.locator('.result [data-ui="license"]');
  const item=lang==='ru' ? 'Оберег перепутья' : 'Crossroads Charm';
  await expect(goal).toContainText(item);
  await expect(goal).toHaveAttribute('data-value','crossroads-charm');
  await expect(page.locator('.result [data-ui="replay"]')).toBeInViewport({ratio:1});
  await page.screenshot({path:testInfo.outputPath('result-'+lang+'.png')});
  await goal.click();
  await expect(page.locator('.pg-relic-information h2')).toHaveText(item);
  await page.locator('[data-pg="back"]').click();
  await expect(goal).toBeFocused();
  await page.locator('.result [data-ui="outfitter"]').click();
  await expect(page.locator('.pg-wallet strong')).toHaveText(String(verified.coins));
  await page.locator('[data-pg="back"]').click();
  await expect(page.locator('.result h2')).toBeVisible();
  await page.locator('.result [data-ui="replay"]').click();
  await expect(page.getByRole('button',{name:lang==='ru' ? 'Начать матч' : 'Start match'})).toBeVisible();
});

for (const count of [2,8]) {
  test(count + ' contenders can read personal quests, draft, act and see progress after reload',async ({page}) => {
    await page.setViewportSize(count===2 ? {width:1280,height:720} : {width:1440,height:900});
    await page.goto('/');
    await page.getByRole('button',{name:'Enter the arena'}).click();
    await page.getByRole('button',{name:'Match setup'}).click();
    await page.getByLabel('Contenders').selectOption(String(count));
    await page.getByLabel('Match seed (optional)').fill(count === 2 ? 'career-draft-2-0' : 'career-draft-8-3');
    await page.getByRole('button',{name:'Start match'}).click();
    await expect(page.locator('[data-seat]')).toHaveCount(count);
    await page.locator('[data-ui="objectives"]').click();
    const quests = page.getByRole('dialog').locator('.pg-objective-head strong');
    const assigned = await quests.allTextContents();
    expect(assigned).toHaveLength(2);
    await page.getByRole('button',{name:'Close dialog'}).click();
    await page.locator('[data-draft-select]').first().click({timeout:30_000});
    await page.locator('[data-pick]').first().click();
    if (count > 2) await page.locator('#target-select').selectOption({index:1});
    await page.locator('[data-execute="attack"]').click();
    await expect.poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem('rift-solo')).state.career.seats.p1.metrics.damage)).toBeGreaterThan(0);
    await page.reload();
    await page.locator('[data-ui="objectives"]').click();
    expect(await quests.allTextContents()).toEqual(assigned);
  });
}
