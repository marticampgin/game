import { expect, test } from '@playwright/test';
import { applyCommand, createMatch, sandboxEdit, viewMatch } from '../src/game/index.js';

const roles = ['artificer','berserker','chronomancer','alchemist','guardian','gambler','necromancer','trickster'];
const names = ['Aster','Cinder','Vesper','Flint','Moss','Finch','Rowan','Juniper'];
const builds = {
  ward: {move:'bulwark-discharge', relic:'return-spring', setup:'ward-draw', impact:'ward-impact', actor:true},
  ice: {move:'thawhammer', relic:'meltwater-lens', setup:'rime-crack', impact:'rime-shatter', actor:false},
};

function encounter(count, build, charged) {
  const players = roles.slice(0,count).map((classId,i) => ({id:'p'+i, name:names[i], classId, bot:false}));
  let state = createMatch({seed:'resource-playback-'+count,players});
  const owner = state.activeId, rival = players.find(p => p.id !== owner).id;
  for (const rewardId of [build.move, build.relic])
    state = sandboxEdit(state,{type:'grant',playerId:owner,rewardId});
  state = build.actor ? sandboxEdit(state,{type:'stat',playerId:owner,stat:'shield',value:charged ? 20 : 0})
    : sandboxEdit(state,{type:'status',playerId:rival,status:'chill',value:charged ? 2 : 0});
  if (charged) state = sandboxEdit(state,{type:'stat',playerId:rival,stat:'shield',value:count===8 ? 36 : 3});
  // A stat shard avoids introducing an unrelated passive reaction on this turn.
  state.offers = ['iron-shard','heartwood','astral-shard'];
  state = applyCommand(state,owner,{type:'pick',rewardId:'iron-shard'});
  const after = applyCommand(state,owner,{type:'act',actionId:build.move,targetId:rival});
  return {state, owner, rival, after, recap:viewMatch(after,owner).lastAction};
}

async function open(page, count, build, charged, reduced = false) {
  const scene = encounter(count,build,charged);
  await page.setViewportSize(count === 2 ? {width:1280,height:720} : {width:1440,height:900});
  await page.emulateMedia({reducedMotion:reduced ? 'reduce' : 'no-preference'});
  await page.goto('/');
  await page.evaluate(save => sessionStorage.setItem('rift-solo',JSON.stringify(save)),{state:scene.state,viewerId:scene.owner});
  await page.reload();
  await page.evaluate(async players => (await import('/animation.js')).preloadArenaSkins(players),scene.state.players);
  await page.locator('[data-action="'+build.move+'"]').click();
  await page.locator('#target-select').selectOption(scene.rival);
  await page.evaluate(({owner,rival}) => {
    const records = window.payoffRead = {effects:[], trail:[]}, seen = new WeakSet();
    const shield = selector => {
      const node=document.querySelector(selector+' .shield-reserve');
      return node && !node.hidden ? Number(node.querySelector('[data-shield-count]').textContent) : 0;
    };
    new MutationObserver(() => {
      for (const el of document.querySelectorAll('.arena-fx-burst[data-recipient],.effect-receipt')) {
        if (seen.has(el)) continue;
        seen.add(el);
        if (el.matches('.effect-receipt')) records.trail.push(el.textContent);
        else records.effects.push({id:el.dataset.effect, seat:el.dataset.recipient, time:performance.now(),
          ownerShield:shield('[data-seat="'+owner+'"]'), rivalShield:shield('[data-seat="'+rival+'"]'), hudShield:shield('.command-player'),
          animated:getComputedStyle(el).animationName !== 'none'});
      }
    }).observe(document.querySelector('.battle-shell'),{childList:true,subtree:true});
  }, {owner:scene.owner,rival:scene.rival});
  return scene;
}

for (const [key,build] of Object.entries(builds)) {
  for (const count of [2,8]) {
    test(key + ' payoff shows its source, passive and hit in a '+count+'-seat PC battle', async ({page}) => {
      const {owner,rival,state,after} = await open(page,count,build,true);
      const plate = id => page.locator('[data-seat="'+id+'"] .shield-reserve');
      if(build.actor) {
        await expect(plate(owner).locator('[data-shield-count]')).toHaveText('20');
        await expect(page.locator('.command-hp .shield-reserve')).toBeVisible();
      }
      await page.locator('[data-execute="'+build.move+'"]').click();
      await expect(page.locator('.recap-handoff')).toBeVisible();
      const read = await page.evaluate(() => window.payoffRead);
      expect(read.effects.map(e => [e.id,e.seat])).toEqual([[build.setup,build.actor ? owner : rival],[build.impact,rival]]);
      expect(read.effects[1].time-read.effects[0].time).toBeGreaterThan(390);
      expect(read.trail.join(' | ')).toContain(build.actor ? 'Return Spring' : 'Meltwater Lens');
      const receiver = after.players.find(p => p.id === rival);
      expect(read.effects[0].rivalShield).toBe(state.players.find(p=>p.id===rival).shield);
      const startingShield = state.players.find(p=>p.id===owner).shield;
      const reserves = build.actor ? [startingShield-16,startingShield-16] : [startingShield,startingShield+5];
      expect(read.effects.map(e=>[e.ownerShield,e.hudShield])).toEqual(reserves.map(value=>[value,value]));
      expect(read.effects[1].rivalShield).toBe(receiver.shield);
      if(receiver.shield) await expect(plate(rival).locator('[data-shield-count]')).toHaveText(String(receiver.shield));
      else await expect(plate(rival)).toBeHidden();
      await expect(page.locator('[data-seat="'+rival+'"] .fighter-hp')).toHaveText(receiver.hp+' / '+receiver.maxHp);
    });
  }
  test(key + ' without fuel keeps its physical hit and omits the conversion', async ({page}) => {
    const {rival,after} = await open(page,2,build,false);
    await page.locator('[data-execute="'+build.move+'"]').click();
    await expect(page.locator('.recap-handoff')).toBeVisible();
    expect(await page.evaluate(() => window.payoffRead.effects)).toEqual([]);
    const receiver = after.players.find(p => p.id === rival);
    await expect(page.locator('[data-seat="'+rival+'"] .fighter-hp')).toHaveText(receiver.hp+' / '+receiver.maxHp);
  });
}

test('reduced motion keeps the actual shield cost visible and Skip settles the final state', async ({page}) => {
  const build = builds.ward, {owner,rival,after} = await open(page,8,build,true,true);
  await page.locator('[data-execute="'+build.move+'"]').click();
  await page.waitForFunction(() => window.payoffRead.effects.length);
  const first = await page.evaluate(() => window.payoffRead.effects[0]);
  expect(first).toMatchObject({id:'ward-draw',seat:owner,animated:false});
  await page.locator('[data-ui="skip-effects"]').press('Enter');
  await expect(page.locator('.arena-fx')).toHaveCount(0);
  const receiver = after.players.find(p => p.id === rival);
  await expect(page.locator('[data-seat="'+owner+'"] [data-shield-count]')).toHaveText('4');
  await expect(page.locator('[data-seat="'+rival+'"] [data-shield-count]')).toHaveText(String(receiver.shield));
  await expect(page.locator('[data-seat="'+rival+'"] .fighter-hp')).toHaveText(receiver.hp+' / '+receiver.maxHp);
  await expect(page.locator('[data-ui="toggle-recap"]')).toBeFocused();
});

test('six actions keep complete words under their icons in English and Russian', async ({page}) => {
  const {state,owner} = encounter(8,builds.ice,true);
  const loadout = sandboxEdit(state,{type:'grant',playerId:owner,rewardId:'combustion'});
  await page.goto('/');
  await page.evaluate(save => sessionStorage.setItem('rift-solo',JSON.stringify(save)),{state:loadout,viewerId:owner});
  for (const language of ['en','ru']) {
    await page.evaluate(language => localStorage.setItem('rift-preferences',JSON.stringify({language})),language);
    await page.reload();
    const captions = page.locator('.action-choice .command-name');
    await expect(captions).toHaveCount(6);
    await page.evaluate(() => document.fonts.ready);
    for (const width of [1280,1440]) {
      await page.setViewportSize({width,height:width === 1280 ? 720 : 900});
      const issues = await captions.evaluateAll(labels => {
        const issues = [];
        for (const label of labels) {
          const node=label.firstChild, slot=label.closest('button').getBoundingClientRect();
          for (const match of node.textContent.matchAll(/\S+/g)) {
            const word=document.createRange();
            word.setStart(node,match.index);
            word.setEnd(node,match.index+match[0].length);
            const rects=word.getClientRects(), bounds=word.getBoundingClientRect();
            if (rects.length!==1 || bounds.left<slot.left-1 || bounds.right>slot.right+1) issues.push(match[0]);
          }
        }
        const hand=labels[0].closest('.action-grid'), target=hand.closest('.command-deck').querySelector('.target-panel');
        if (labels.at(-1).closest('button').getBoundingClientRect().right > target.getBoundingClientRect().left) issues.push('target overlap');
        return issues;
      });
      expect(issues,language+' at '+width).toEqual([]);
    }
  }
});

for (const [action, preset, paint, receipt] of [
  ['rime-needle','shatter','[data-missile="frost"]','Frozen'],
  ['wayfarer-flask','provisions','[data-prop="bottle"][data-icon="tonic"]','+1 reroll'],
  ['scavenge','provisions','[data-prop="cache"]','Field Provisions'],
]) {
  test(action + ' pairs its gesture with the live outcome', async ({page}) => {
    await page.goto('/');
    await page.evaluate(async preset => {
      const {makeExperiment} = await import('/sandbox.js');
      const {applyCommand} = await import('/src/game/index.js');
      const opening = makeExperiment(preset,preset==='shatter'?'Winter-4':'Winter-44',2);
      const state = applyCommand(opening,'experimenter',{type:'pick',rewardId:'iron-shard'});
      sessionStorage.setItem('rift-solo',JSON.stringify({state,viewerId:'experimenter'}));
    },preset);
    await page.reload();
    await page.locator('[data-action="'+action+'"]').click();
    await page.evaluate(selector => {
      const read=window.supplyRead={painted:false,receipts:[]},seen=new WeakSet();
      new MutationObserver(() => {
        if(document.querySelector('.arena-fx ' + selector)) read.painted=true;
        for(const row of document.querySelectorAll('.effect-receipt')) {
          if (!seen.has(row)) {read.receipts.push(row.textContent); seen.add(row);}
        }
      }).observe(document.querySelector('.battle-shell'),{childList:true,subtree:true});
    },paint);
    await page.locator('[data-execute="'+action+'"]').click();
    await expect.poll(() => page.evaluate(() => window.supplyRead.receipts.join(' / '))).toContain(receipt);
    expect(await page.evaluate(() => window.supplyRead.painted)).toBe(true);
    if (action==='scavenge') await expect(page.locator('[data-draft-select]')).toHaveCount(3);
  });
}
