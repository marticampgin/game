import { expect, test } from '@playwright/test';
import { makeExperiment } from '../public/sandbox.js';
import { applyCommand, sandboxEdit } from '../src/game/index.js';

async function playPreset(page, {preset, seed, seats, language}) {
  await page.goto('/');
  if (language === 'ru') await page.getByRole('combobox', {name:'Language'}).selectOption('ru');
  await page.locator('[data-ui="sandbox"]').click();
  const form = page.locator('.rb-preset');
  await form.locator('[name="preset"]').selectOption(preset);
  await form.locator('[name="seed"]').fill(seed);
  await form.locator('[name="count"]').selectOption(String(seats));
  await form.locator('[type="submit"]').click();
  await page.locator('[data-play]').click();
  await expect(page.locator('.combatant')).toHaveCount(seats);
  await expect(page.locator('.draft-card')).toHaveCount(3);
}

function savedHero(page) {
  return page.evaluate(() => {
    const {state, viewerId} = JSON.parse(sessionStorage.getItem('rift-solo'));
    return state.players.find(p => p.id === viewerId);
  });
}

const routes = [
  {preset:'discharge', seed:'starfall', seats:2, language:'en', offer:'ward-lantern',
    partner:'Bulwark Discharge', move:'bulwark-discharge', width:1280, height:720},
  {preset:'shatter', seed:'reward-trails-22', seats:8, language:'ru', offer:'bulwark-discharge',
    partner:'Линза талой воды', move:'thawhammer', width:1440, height:900},
];

for (const route of routes) {
  test(route.preset + ' experiment connects a real draft to a playable ' + route.seats + '-seat battle', async ({page}) => {
    await page.setViewportSize({width:route.width, height:route.height});
    const faults = [];
    page.on('pageerror', e => faults.push(e.message));
    await playPreset(page, route);
    const card = page.locator('[data-draft-select="' + route.offer + '"]');
    const pairing = card.locator('.offer-connection');
    await expect(pairing).toContainText(route.partner);
    await expect(pairing).toContainText(route.language === 'ru' ? 'Связка' : 'Pairs with');
    expect(await pairing.evaluate(el => {
      const r = el.getBoundingClientRect(), card = el.closest('button').getBoundingClientRect();
      return r.left >= card.left && r.right <= card.right + 1 && r.bottom <= card.bottom + 1;
    })).toBe(true);
    await card.press('Enter');
    await page.locator('[data-pick="' + route.offer + '"]').click();
    const before = await savedHero(page);
    await page.locator('[data-action="' + route.move + '"]').click();
    if (route.seats > 2) await page.locator('#target-select').selectOption('rival');
    await page.locator('[data-execute="' + route.move + '"]').click();
    await expect(page.locator('.recap-handoff')).toBeVisible();
    const after = await savedHero(page);
    if (route.preset === 'discharge') {
      expect(after.shield).toBe(before.shield - 16);
      expect(after.rerolls).toBe(before.rerolls + 1);
    } else {
      expect(after.shield).toBe(before.shield + 5);
    }
    expect(faults).toEqual([]);
  });
}

test('Supply run previews the Gambler cooldown trade and heals before the second draft', async ({page}) => {
  await page.setViewportSize({width:1280, height:720});
  await playPreset(page, {preset:'provisions', seed:'reward-trails-2', seats:2, language:'en'});
  const reroll = page.locator('[data-ui="reroll"]');
  await expect(reroll).toHaveAttribute('title', /Guarantees a high card.*Crossroads Charm advances/);
  await reroll.click();
  await expect(page.locator('.draft-prompt')).toContainText('High card loaded');
  await expect(page.locator('.draft-reroll-result')).toContainText('Crossroads Charm');
  await expect(page.locator('.draft-reroll-result')).toContainText('Cut the Deck is ready');
  await page.locator('[data-draft-select]').first().click();
  await page.locator('[data-pick]').click();
  await expect(page.locator('[data-action="cut-the-deck"]')).toBeEnabled();
  const before = await savedHero(page);
  await page.locator('[data-action="scavenge"]').click();
  await page.locator('[data-execute="scavenge"]').click();
  await expect(page.locator('.draft-heading')).toContainText('Scavenge');
  await expect(page.locator('.draft-reroll-result')).toHaveCount(0);
  expect((await savedHero(page)).hp).toBe(before.hp + 10);
});

test('a single Russian reroll reports both paid relics and only the skills it readied', async ({page}) => {
  let state = makeExperiment('provisions','reward-trails-2',2);
  for (const rewardId of ['marked-deck','thawhammer']) {
    state = sandboxEdit(state,{type:'grant',playerId:'experimenter',rewardId});
  }
  state = sandboxEdit(state,{type:'cooldown',playerId:'experimenter',abilityId:'thawhammer',value:2});
  await page.setViewportSize({width:1280,height:720});
  await page.goto('/');
  await page.getByRole('combobox',{name:'Language'}).selectOption('ru');
  await page.evaluate(s => sessionStorage.setItem('rift-solo',JSON.stringify({state:s,viewerId:'experimenter'})),state);
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('[data-ui="reroll"]').click();
  const receipt = page.locator('.draft-reroll-result');
  await expect(receipt).toContainText('Щит: +5');
  await expect(receipt).toContainText('Ускорена перезарядка: 2');
  await expect(receipt).toContainText('Снова доступны: 1');
  await expect(receipt).toBeInViewport({ratio:1});
  await expect(page.locator('.draft-confirm')).toBeInViewport({ratio:1});
});

test('a bleeding attacker previews the shield trade before the real discharge resolves', async ({page}) => {
  let state = makeExperiment('discharge','starfall',2);
  state = sandboxEdit(state,{type:'stat',playerId:'experimenter',stat:'shield',value:8});
  state = sandboxEdit(state,{type:'status',playerId:'experimenter',status:'bleed',value:2});
  state = applyCommand(state,'experimenter',{type:'pick',rewardId:'astral-shard'});
  await page.setViewportSize({width:1280,height:720});
  await page.goto('/');
  await page.evaluate(s => sessionStorage.setItem('rift-solo',JSON.stringify({state:s,viewerId:'experimenter'})),state);
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('[data-action="bulwark-discharge"]').click();
  const preview = page.locator('.command-estimate .preview');
  await expect(preview).toContainText(/Bleed/i);
  await expect(preview).toContainText('Spend 6 shield');
  await expect(preview).not.toContainText('Gain 1 draft reroll');
  const before = await savedHero(page);
  await page.locator('[data-execute="bulwark-discharge"]').click();
  await expect(page.locator('.recap-handoff')).toBeVisible();
  const payments = await page.evaluate(() => {
    const {state} = JSON.parse(sessionStorage.getItem('rift-solo'));
    return state.recentActions.find(a => a.actionId === 'bulwark-discharge').events
      .filter(e => (e.cause === 'bleed' && e.shieldDamage) || e.shieldSpent)
      .map(e => e.shieldSpent || e.shieldDamage);
  });
  expect(payments).toEqual([2,6]);
  expect((await savedHero(page)).rerolls).toBe(before.rerolls);
});
