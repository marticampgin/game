import { expect } from '@playwright/test';

export async function expectDraftCaptionsToFit(page) {
  const cards = await page.locator('[data-draft-select]').evaluateAll(async offers => {
    // The staggered deal moves the caption's mount while the button frame
    // stays put. Compare them once every card has landed at this viewport.
    const deals = offers.flatMap(card => card.querySelector('.offer-mount').getAnimations());
    await Promise.all([document.fonts.ready, ...deals.map(animation => animation.finished)]);
    await new Promise(requestAnimationFrame);
    return offers.map(card => {
      const frame = card.getBoundingClientRect();
      const text = card.querySelector('.offer-preview').getBoundingClientRect();
      return {id:card.dataset.draftSelect, left:text.left-frame.left, right:frame.right-text.right, bottom:frame.bottom-text.bottom};
    });
  });
  expect(cards).toHaveLength(3);
  for (const card of cards) {
    expect(card.left,card.id + ' caption crosses its left edge').toBeGreaterThanOrEqual(0);
    expect(card.right,card.id + ' caption crosses its right edge').toBeGreaterThanOrEqual(0);
    expect(card.bottom,card.id + ' caption reaches its bottom edge').toBeGreaterThan(0);
  }
}
