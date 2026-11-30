import { esc, glyph, rewardIcon } from './art.js';
import { REWARDS } from '../src/game/catalog.js';
import { nextLicense } from '../src/game/progression.js';

export const number = value => Number(value || 0).toLocaleString('en-US');
export const coin = () => '<img class="pg-coin" src="/assets/i-coin.png" alt="">';

export function licenseGoal(profile, inMatch = false) {
  const item = profile && nextLicense(profile);
  if (!item) return '';
  const short = Math.max(0,item.price - profile.coins);
  const open = inMatch ? 'data-ui="license"' : 'data-pg="license"';
  return `<button type="button" class="pg-license-goal" ${open} data-value="${esc(item.id)}">
    ${rewardIcon(REWARDS[item.rewardId])}<span class="pg-goal-copy"><small>${item.id === profile.trackedRewardId ? 'Tracked reward' : 'Next unlock'}</small>
    <strong>${esc(item.name)}</strong><span>${short ? number(short) + ' more coins needed' : 'Ready to unlock'}</span></span>${glyph('right')}</button>`;
}

export function objectiveRows(objectives) {
  return '<ul class="pg-objectives">' + objectives.map(quest => {
    const done = quest.complete || quest.value >= quest.target;
    const progress = Math.min(quest.value || 0, quest.target);
    return `<li class="pg-objective${done ? ' is-complete' : ''}">
      <div class="pg-objective-head"><strong>${esc(quest.name)}</strong><span class="pg-coin-label" aria-label="${number(quest.coins)} coins">${coin()}${number(quest.coins)}</span></div>
      <p>${esc(quest.description)}</p>
      <div class="pg-meter-row"><progress aria-label="${esc(quest.name)} progress" value="${progress}" max="${quest.target}"></progress>
      <span>${done ? glyph('check') + ' Complete' : number(progress) + ' / ' + number(quest.target)}</span></div>
    </li>`;
  }).join('') + '</ul>';
}
