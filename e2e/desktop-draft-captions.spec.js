import { expect, test } from '@playwright/test';
import { createMatch, sandboxEdit } from '../src/game/index.js';
import { expectDraftCaptionsToFit } from './draft-layout.js';

function hand(seats,offers,full) {
  const players = Array.from({length:seats},(_,i) => ({id:'seat'+i,name:'Fighter '+(i+1),classId:'guardian'}));
  let state = createMatch({seed:'read-the-hand',players,config:full ? {abilitySlots:1,consumableSlots:1} : {}});
  if (full) {
    for (const rewardId of ['ward-stitch','red-tonic'])
      state = sandboxEdit(state,{type:'grant',playerId:state.activeId,rewardId});
  }
  state.offers = offers;
  return {state,viewerId:state.activeId};
}

test('a Russian supplies hand fits wide Cyrillic metrics with its full flask rule available', async ({page}) => {
  await page.setViewportSize({width:1280,height:720});
  await page.goto('/');
  await page.getByRole('combobox',{name:'Language'}).selectOption('ru');
  const offers = ['field-provisions','wayfarer-flask','spark-bottle'];
  await page.evaluate(save => sessionStorage.setItem('rift-solo',JSON.stringify(save)),hand(2,offers,false));
  await page.reload({waitUntil:'domcontentloaded'});
  // Linux falls back to DejaVu for Cyrillic on the draft cards. Verdana
  // exercises similarly wide letters on Windows, including when zoomed.
  await page.addStyleTag({content:`
    .loot-draft .offer-preview { font: 600 14px/1.2 "DejaVu Sans", Verdana, sans-serif; letter-spacing:.02em; }
    .loot-draft .draft-meta { font-family:"DejaVu Sans", Verdana, sans-serif; }
  `});
  await page.locator('[data-draft-select="field-provisions"]').click();
  const flask=page.locator('[data-draft-select="wayfarer-flask"]');
  await expect(flask.locator('.offer-preview')).toHaveText('Лечение до 12 · Смен наград: +1');
  for (const [width,height] of [[1280,720],[1440,900]]) {
    await page.setViewportSize({width,height});
    await expectDraftCaptionsToFit(page);
    expect(await flask.evaluate(card => card.getBoundingClientRect().bottom -
      card.querySelector('.offer-preview').getBoundingClientRect().bottom)).toBeGreaterThanOrEqual(6);
    await expect(page.locator('.battle-bottom')).toBeInViewport({ratio:1});
  }
  await flask.click();
  await expect(page.locator('.draft-rule')).toContainText('Выпейте, чтобы восстановить 12 здоровья и получить одну смену наград.');
});

for (const language of ['en','ru']) {
  test(language + ' desktop draft compares effects and preserves replacement costs',async ({page}) => {
    const ru = language === 'ru';
    const seats = ru ? 8 : 2;
    await page.goto('/');
    await page.getByRole('combobox',{name:'Language'}).selectOption(language);
    const cases = [
      {offers:['time-bolt','spark-bottle','blood-compass'],
        labels:ru ? ['Шок ×1','Шок ×2','кровотечение'] : ['1 Shock','2 Shock','Your Bleed'],
        inspect:'spark-bottle',detail:ru ? '0/5 → 1/5' : 'Consumable slots 0/5 → 1/5'},
      {offers:['ward-lantern','pilgrim-cache','thawhammer'],
        labels:ru ? ['12 щита','осколков','9 за заряд'] : ['12 shield','2 random stat shards','9 per Chill'],
        inspect:'ward-lantern',detail:ru ? '1/6 → 2/6' : 'Equipment slots 1/6 → 2/6'},
      {offers:['cinder-orb','wayfarer-flask','antidote'],full:true,
        labels:ru ? ['Замените снаряжение (1/1)','Замените расходник (1/1)','Замените расходник (1/1)'] :
          ['Replace equipment (1/1)','Replace a consumable (1/1)','Replace a consumable (1/1)'],
        inspect:'wayfarer-flask',detail:ru ? 'Оберегающий стежок' : 'Ward Stitch'},
    ];
    for (const c of cases) {
      await page.evaluate(save => sessionStorage.setItem('rift-solo',JSON.stringify(save)),hand(seats,c.offers,c.full));
      await page.reload({waitUntil:'domcontentloaded'});
      const cards = page.locator('[data-draft-select]');
      await expect(cards).toHaveCount(3);
      for (const [i,label] of c.labels.entries()) await expect(cards.nth(i).locator('.offer-preview')).toContainText(label);
      await page.locator('[data-draft-select="'+c.inspect+'"]').click();
      await expect(page.locator('.draft-facts li:visible').filter({hasText:c.detail})).toBeVisible();
      if (c.full) await expect(page.locator('.draft-confirm')).toHaveText(ru ? /замен/i : /replacement/);
      for (const [width,height] of [[1280,720],[1440,900]]) {
        await page.setViewportSize({width,height});
        await expectDraftCaptionsToFit(page);
        expect(await page.locator('.draft-confirm').evaluate(node => node.getBoundingClientRect().bottom)).toBeLessThanOrEqual(height);
        expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(height);
      }
      if (c.full) {
        await page.setViewportSize({width:1280,height:720});
        await page.locator('[data-draft-select="antidote"]').click();
        await page.locator('.draft-glossary summary').click();
        const notes = page.locator('#draft-notes');
        await notes.focus();
        await page.keyboard.press('End');
        await expect.poll(() => notes.evaluate(el => el.scrollTop + el.clientHeight >= el.scrollHeight - 2 && el.scrollTop > 0)).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(720);
        await expect(page.locator('.draft-confirm')).toBeInViewport();
      }
    }
  });
}
