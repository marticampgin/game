import { previewReward, rewardInMatch, STATUSES } from '/src/game/index.js';
import { esc, glyph, rewardIcon } from './art.js';
import { draftPartner } from '../src/game/reward-links.js';

const categories = {
  shard: 'Stat shard', ability: 'Ability', artifact: 'Artifact', item: 'Active item',
  consumable: 'Consumable', chest: 'Chest', modifier: 'Modifier',
};

function fullSlotWarning(reward, player) {
  if (reward.category === 'consumable' && player.consumableCount >= player.consumableCapacity)
    return 'Replace a consumable (' + player.consumableCount + '/' + player.consumableCapacity + ')';
  if (['ability','item'].includes(reward.category) && player.abilities.length >= player.abilityCapacity)
    return 'Replace equipment (' + player.abilities.length + '/' + player.abilityCapacity + ')';
  return '';
}

function offerCard({reward, caption, partner, full}, selected) {
  const descriptionId = 'offer-' + reward.id;
  return `<button type="button" class="reward-card draft-card ${reward.rarity}" data-draft-select="${reward.id}"
      aria-label="Inspect ${esc(reward.name)}" aria-pressed="${selected}" aria-controls="draft-inspection" aria-describedby="${descriptionId}">
    <span class="offer-mount"><span class="draft-art">${rewardIcon(reward)}</span>
      <span class="offer-sigil" aria-hidden="true">${selected ? glyph('check') : '◆'}</span>
      <span class="draft-meta">${esc(reward.rarity)}<span> · ${categories[reward.category]}</span></span>
      <strong class="offer-name">${esc(reward.name)}</strong>
      <span class="offer-preview${full ? ' offer-full' : partner ? ' offer-connection' : ''}" id="${descriptionId}">${full ? esc(full) : partner
        ? '<span class="offer-with">Pairs with</span> <span class="offer-piece">' + rewardIcon(partner) + '<span>' + esc(partner.name) + '</span></span>'
        : caption.split(' · ').map(part => '<span>' + esc(part) + '</span>').join(' · ')}</span>
    </span></button>`;
}

function review({reward, lines, partner, full, caption}, player) {
  const consumable = reward.category === 'consumable';
  const copies = consumable ? (player.consumables || []).filter(id => id === reward.id).length : 0;
  const facts = [...lines];
  if (copies) facts.push(`Already carrying ${copies} ${copies === 1 ? 'copy' : 'copies'} of ${reward.name}.`);
  const glossary = reward.tags.filter(tag => Object.hasOwn(STATUSES, tag));
  return `<section class="draft-review" id="draft-inspection" aria-label="Selected reward">
    <div class="draft-review-copy" id="draft-notes" tabindex="0" role="region" aria-labelledby="draft-name">
      <p class="draft-rule"><strong id="draft-name">${esc(reward.name)}</strong><span class="draft-kind">${categories[reward.category]}</span> ${esc(reward.description)}</p>
      ${facts.length ? `<ul class="draft-facts">${facts.map(text => `<li${text === caption && !partner && !full ? ' class="offer-summary"' : ''}>${esc(text)}</li>`).join('')}${full && partner ? '<li><span>Pairs with</span> <strong>' + esc(partner.name) + '</strong></li>' : ''}</ul>` : ''}
      ${glossary.length ? `<details class="draft-glossary"><summary>How ${glossary.map(tag => STATUSES[tag].name).join(', ')} ${glossary.length === 1 ? 'works' : 'work'}</summary>
        <dl>${glossary.map(tag => `<div><dt>${STATUSES[tag].name}</dt><dd>${esc(STATUSES[tag].description)}</dd></div>`).join('')}</dl></details>` : ''}
    </div>
    <button type="button" class="primary draft-confirm" data-pick="${reward.id}" aria-label="${full ? 'Choose replacement for' : 'Take'} ${esc(reward.name)}">
      ${full ? 'Choose replacement' : 'Take ' + esc(reward.name)} ${glyph('right')}</button>
  </section>`;
}

export function draftHTML(view, player, selectedId, receipts = []) {
  const carried = [...new Set([...player.abilities.map(slot => slot.id), ...player.artifacts, ...(player.consumables || [])])]
    .map(id => rewardInMatch(view, id));
  const choices = view.offers.map(id => {
    const reward = rewardInMatch(view, id);
    const {lines,caption} = previewReward(view, player.id, id);
    return { reward, lines, caption, partner: draftPartner(reward, carried), full: fullSlotWarning(reward,player) };
  });
  const selected = choices.find(choice => choice.reward.id === selectedId);
  const deck = player.abilities.find(a => a.id === 'cut-the-deck');
  const canAct = player.classId === 'gambler' && !player.statuses.freeze && (!view.bonusDraft || view.remainingActions > 1);
  const rerollCanReadyDeck = player.artifacts.includes('crossroads-charm') && deck?.cooldown === 1;
  const canThrow = canAct && deck && (!deck.cooldown || rerollCanReadyDeck);
  const loaded = canThrow && !deck.cooldown && player.stackedDeckTurn === player.personalTurn;
  const prompt = loaded ? 'High card loaded for this turn. Choose a reward.' :
    canThrow && player.rerolls ? 'Reroll to load a high card, or inspect a reward from this hand.' : 'Select a reward to inspect it.';
  const rerollHint = ['Draw three new offers.',canThrow ? 'Guarantees a high card this turn.' : '',
    player.artifacts.includes('marked-deck') ? 'Marked Deck adds 5 shield.' : '',
    player.artifacts.includes('crossroads-charm') ? 'Crossroads Charm advances your cooldowns.' : ''].filter(Boolean).join(' ');
  const outcome = receipts.length ? '<div class="draft-reroll-result" role="status">' + receipts.map(receipt => {
    const source = rewardInMatch(view, receipt.source);
    return '<div>' + rewardIcon(source) + '<strong>' + esc(source.name) + '</strong>' +
      receipt.facts.map(fact => '<span>' + esc(fact) + '</span>').join('') + '</div>';
  }).join('') + '</div>' : '';
  return `<div class="loot-draft">
    <header class="dock-heading draft-heading"><h2>${view.bonusDraft ? 'Scavenge · ' : ''}Choose a reward</h2>
      <button type="button" class="tool-btn draft-reroll" data-ui="reroll" title="${esc(rerollHint)}" ${player.rerolls > 0 ? '' : 'disabled'}>${glyph('cycle')} Reroll (${player.rerolls})</button></header>
    <div class="draft-options" role="group" aria-label="Reward offers">
      ${choices.map(choice => offerCard(choice, choice === selected)).join('')}
    </div>
    ${selected ? review(selected, player) :
      `<div class="draft-review draft-prompt" id="draft-inspection">${outcome}<p>${esc(prompt)}</p><button type="button" class="primary draft-confirm" disabled>Take reward ${glyph('right')}</button></div>`}
  </div>`;
}
