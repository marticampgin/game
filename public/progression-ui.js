import { CLASSES, REWARDS } from '../src/game/catalog.js';
import { SHOP, MASTERY_TARGET, MATCH_QUESTS, LIFETIME_QUESTS, newProfile, owns, nextLicense, isDraftUnlocked } from '../src/game/progression.js';
import { readProfile, readCareerStatus, loadProfile, subscribeProfile, buyItem, equipSkin, trackReward } from './career-client.js';
import { actionIcon, esc, glyph, rewardIcon } from './art.js';
import { fighterModel, fighterPortrait, fighterKit, fighterLayout } from './fighter-kit.js';
import { playArenaAction, playFittingPose } from './animation.js';
import { createSkinPreview } from './skin-preview.js';
import { reconcile } from './arena-render.js';
import { coin, number, objectiveRows, licenseGoal } from './progression-objectives.js';
import { draftPartner } from '../src/game/reward-links.js';
export { objectiveRows };

const roles = Object.values(CLASSES);
const rewards = SHOP.filter(item => item.kind === 'reward').sort((a,b) => a.price-b.price);
const starterCount = Object.keys(REWARDS).length - rewards.length;
const tabs = [['quests', 'Quests', 'atlas'], ['skins', 'Skins', 'mail'], ['rewards', 'Reward unlocks', 'chest']];
const conditions = fighterLayout.health;
const icon = id => '<img class="pg-icon" src="/assets/i-' + esc(id) + '.png" alt="">';
const paid = (profile, item) => item.skinId === 'founder' || owns(profile, item);
const button = (text, action, value, attrs = '') =>
  '<button type="button" data-pg="' + esc(action) + '" data-value="' + esc(value) + '" ' + attrs + '>' + text + '</button>';
const chip = text => '<span class="pg-tag">' + esc(text) + '</span>';
const price = amount => coin() + '<span>' + number(amount) + ' coins</span>';

function outfits(classId) {
  return [{id:'founder', skinId:'founder', classId, name:'Founder', price:0},
    ...SHOP.filter(item => item.kind === 'skin' && item.classId === classId)];
}

function matchQuests(career) {
  if (career?.objectives?.length) return `<section class="pg-match pg-panel">
    <div class="pg-section-head"><h2>Match objectives</h2><span class="pg-coin-label">${price(career.earnedCoins)} earned</span></div>
    ${objectiveRows(career.objectives)}</section>`;
  return `<section class="pg-match pg-next pg-panel"><div class="pg-book">${icon('atlas')}</div><div>
    <h2>Match objectives</h2><p>Each match deals you two personal objectives. Complete them to earn coins.</p>
    <details class="pg-pool"><summary>View objective pool <span>${MATCH_QUESTS.length}</span></summary><ul>${MATCH_QUESTS.map(q =>
      '<li><div><strong>' + esc(q.name) + '</strong><p>' + esc(q.description) + '</p></div><span class="pg-coin-label">' + price(q.coins) + '</span></li>').join('')}</ul></details></div></section>`;
}

function masteryRow(role, profile) {
  const matches = profile.classes[role.id]?.matches || 0;
  const outfit = SHOP.find(i => i.classId === role.id && i.mastery);
  const goal = outfit?.mastery ?? MASTERY_TARGET;
  const tally = Math.min(matches, goal);
  const portrait = fighterPortrait({classId:role.id,skinId:profile.equipped[role.id]});
  const prize = outfit && (owns(profile, outfit) ? outfit.name + ' owned' : outfit.name);
  return `<button type="button" class="pg-mastery-row" data-pg="mastery" data-value="${esc(role.id)}" title="View ${esc(prize || role.name)}">
    <img class="pg-portrait" src="${esc(portrait)}" alt=""><span class="pg-mastery-body">
    <span><strong>${esc(role.name)}</strong><small>${number(tally)} / ${number(goal)}<span class="sr-turn"> matches</span></small></span>
    <progress aria-label="${esc(role.name)} mastery" max="${goal}" value="${tally}"></progress>
    <span class="pg-prize">${esc(prize || '')}</span></span>${glyph('right')}</button>`;
}

function journal(profile, career) {
  const quests = LIFETIME_QUESTS.map(q => ({...q,value:profile.totals[q.metric] || 0,complete:profile.claimed.includes(q.id)}));
  return `<div class="pg-journal-top">${matchQuests(career)}${licenseGoal(profile)}</div>
    <div class="pg-journal-grid"><section class="pg-panel pg-lifetimes">
    <div class="pg-section-head"><h2>Lifetime quests</h2><small>${quests.filter(q => q.complete).length} / ${quests.length} complete</small></div>
    ${objectiveRows(quests)}</section>
    <section class="pg-panel pg-mastery"><div class="pg-section-head"><h2>Class mastery</h2>${icon('crown')}</div>
    <p>Finish matches with a class to earn its mastery outfit.</p><div class="pg-mastery-list">${roles.map(role => masteryRow(role,profile)).join('')}</div></section></div>`;
}

function availability(item, profile) {
  if (item.classId && (profile.equipped[item.classId] || 'founder') === item.skinId) return 'Equipped';
  if (paid(profile,item)) return 'Owned';
  return number(item.price) + ' coins';
}

function purchase(item, profile, busy) {
  const owned = paid(profile,item);
  const equipped = item.skinId && (profile.equipped[item.classId] || 'founder') === item.skinId;
  if (owned && !item.skinId) return '<p class="pg-acquired">' + glyph('check') + ' Unlocked for future drafts</p>';
  if (equipped) return '<p class="pg-acquired">' + glyph('check') + ' Equipped</p>';
  const waiting = busy || readCareerStatus() !== 'online';
  if (owned) return button('Equip outfit','equip',item.skinId, 'class="pg-primary"' + (waiting ? ' disabled' : ''));
  const short = Math.max(0,item.price - profile.coins);
  return button('Unlock for ' + price(item.price), 'buy', item.id, 'class="pg-primary"' + (short || waiting ? ' disabled' : '')) +
    (short ? '<p class="pg-short">' + number(short) + ' more coins needed</p>' : '');
}

function classRail(state, profile) {
  return '<section class="pg-class-panel"><h2>Classes</h2><div class="pg-class-list" role="group" aria-label="Choose a class">' + roles.map(role =>
    button('<img class="pg-portrait" src="' + esc(fighterPortrait({classId:role.id,skinId:profile.equipped[role.id]})) +
      '" alt=""><span>' + esc(role.name) + '</span>', 'class', role.id, 'class="pg-class" aria-pressed="' + (role.id === state.classId) + '"')).join('') + '</div></section>';
}

function fittingControls(state) {
  const signature = CLASSES[state.classId].ability;
  const actions = [
    ['attack','Strike',actionIcon('attack')], [signature,REWARDS[signature].name,actionIcon(signature)],
    ['defend','Defend',actionIcon('defend')], ['scavenge','Scavenge',actionIcon('scavenge')], ['red-tonic','Drink',actionIcon('red-tonic')],
  ];
  const poses = [
    ['rest','Breathing',icon('feather')], ['check','Check gear',icon('mail')], ['focus','Flourish',rewardIcon({icon:fighterKit(state.classId).emblem})],
    ['interrupted','Recoil',icon('shield')], ['victory','Victory',icon('crown')], ['fallen','Fallen',icon('skull')],
  ];
  const choices = state.rehearsal === 'poses' ? poses : actions;
  return `<div class="pg-preview-controls"><div class="pg-preview-toolbar">
    <div class="pg-control-line" role="group" aria-label="Rehearsal library">${button('Actions','library','actions','aria-pressed="' + (state.rehearsal === 'actions') + '"')}${button('Poses','library','poses','aria-pressed="' + (state.rehearsal === 'poses') + '"')}</div>
    <div class="pg-control-line" role="group" aria-label="Preview condition">${conditions.map(({id,name:label}) =>
      button(label,'condition',id,'aria-pressed="' + (id === state.tier) + '"')).join('')}</div></div>
    <div class="pg-gesture-hand" role="group" aria-label="Preview gesture" style="--gestures:${choices.length}">${choices.map(([id,label,art]) =>
      button(art + '<span>' + esc(label) + '</span>','gesture',id,'class="pg-gesture"')).join('')}</div></div>`;
}

function skinPage(state, profile, canPractice) {
  const options = outfits(state.classId);
  const item = options.find(s => s.skinId === state.skinId) || options[0];
  const className = CLASSES[state.classId].name;
  const condition = conditions.find(c => c.id === state.tier);
  const matches = Math.min(profile.classes[state.classId]?.matches || 0, item.mastery || MASTERY_TARGET);
  return `<div class="pg-shop-layout">${classRail(state,profile)}
    <section class="pg-showcase pg-panel" aria-label="Costume preview">
      <header class="pg-stage-heading"><small>${esc(className)}</small><h2>${esc(item.name)}</h2></header><div class="pg-skin-stage">
        <div class="pg-fitting" role="img" aria-label="${esc(item.name + ' ' + className + ', ' + condition.name.toLowerCase())}">
          <div class="pg-mannequin" data-seat="preview" data-facing="right"><span class="fighter-art"></span></div>
        </div></div>
      ${fittingControls(state)}
    </section><section class="pg-panel pg-wardrobe"><div class="pg-section-head"><h2>Wardrobe</h2><small>${options.filter(i => paid(profile,i)).length} / ${options.length} owned</small></div>
      <div class="pg-outfits" role="group" aria-label="${esc(className)} outfits">${options.map(outfit =>
        button('<img class="pg-outfit-model" src="' + esc(fighterModel({classId:state.classId,skinId:outfit.skinId})) + '" alt=""><span><strong>' + esc(outfit.name) +
          '</strong><small>' + esc(availability(outfit,profile)) + '</small></span>' + glyph('right'), 'outfit', outfit.skinId,
          'class="pg-outfit" aria-pressed="' + (outfit.skinId === item.skinId) + '"')).join('')}</div>
      <div class="pg-outfit-order"><div class="pg-section-head"><h3>${esc(item.name)}</h3>${item.mastery ? chip('Mastery') : ''}</div>
      <p>${item.skinId === 'founder' ? esc(fighterKit(state.classId).title) + ' · Original class outfit.' : esc(item.description)}</p>
      ${item.mastery ? '<p>Earn in ' + item.mastery + ' completed ' + esc(className) + ' matches, or unlock with coins.</p><div class="pg-meter-row"><progress aria-label="Class mastery" value="' + matches + '" max="' + item.mastery + '"></progress><span>' + matches + ' / ' + item.mastery + '</span></div>' : ''}
      ${purchase(item,profile,state.busy)}${canPractice ? button('Try in Sandbox ' + glyph('right'),'practice',item.skinId,'class="pg-try"') : ''}</div></section></div>`;
}

function rewardPage(state, profile) {
  const item = rewards.find(i => i.id === state.rewardId) || rewards[0];
  if (!item) return '<section class="pg-panel"><h2>All rewards are available</h2></section>';
  const def = REWARDS[item.rewardId];
  const companions = Object.values(REWARDS).filter(r => !r.exclusive && isDraftUnlocked(r.id,profile.unlocks))
    .sort((a,b) => (b.sinceEdition || 1) - (a.sinceEdition || 1));
  const partner = draftPartner(def,companions);
  return `<div class="pg-reward-layout"><section class="pg-panel pg-reward-list">
    <div class="pg-section-head"><h2>Draft collection</h2><small>${rewards.filter(i => paid(profile,i)).length} / ${rewards.length} unlocked</small></div>
    <p>${starterCount} rewards are available from the start. Unlock more for your future drafts.</p>
    <div class="pg-reward-grid" role="group" aria-label="Choose a reward">${rewards.map(r =>
      button(rewardIcon(REWARDS[r.rewardId]) + '<strong>' + esc(r.name) + '</strong><small>' + esc(availability(r,profile)) + '</small>',
        'reward', r.id, 'aria-pressed="' + (r.id === item.id) + '"')).join('')}</div>
    </section><section class="pg-panel pg-reward-detail" aria-label="Reward details">
      <div class="pg-relic-stage">${rewardIcon(def)}</div><div class="pg-relic-information">
      <small class="pg-category">${esc(def.rarity)} · ${esc(def.category)}</small><h2>${esc(item.name)}</h2><p>${esc(def.description)}</p>
      ${partner ? `<div class="pg-partner"><small>Pairs with</small>${rewardIcon(partner)}<strong>${esc(partner.name)}</strong></div>` : ''}
      ${purchase(item,profile,state.busy)}
      ${!paid(profile,item) ? button(profile.trackedRewardId === item.id ? glyph('check') + ' Tracked reward' : 'Track this reward',
        'track',item.id,'class="pg-track" aria-pressed="' + (profile.trackedRewardId === item.id) + '"' +
        (state.busy || readCareerStatus() !== 'online' || profile.trackedRewardId === item.id ? ' disabled' : '')) : ''}</div></section></div>`;
}

/** Full-screen journal and shop. The live match displays objectiveRows directly. */
export function mountProgression(host, {initialTab='quests', initialClassId, initialSkinId, initialRewardId, initialTier, returnToPractice=false, career, onPractice, onCue, onBack} = {}) {
  const abort = new AbortController();
  const {signal} = abort;
  const root = document.createElement('section');
  root.className = 'pg-screen';
  root.setAttribute('aria-labelledby','pg-heading');
  const classId = Object.hasOwn(CLASSES,initialClassId) ? initialClassId : roles[0].id;
  let profile = readProfile() || newProfile();
  const state = {tab:tabs.some(t => t[0] === initialTab) ? initialTab : 'quests',classId,rehearsal:'actions',
    skinId:initialSkinId || profile.equipped[classId] || 'founder',tier:conditions.some(({id}) => id === initialTier) ? initialTier : 'healthy',
    rewardId:initialRewardId || nextLicense(profile)?.id || rewards[0]?.id,busy:false};
  let message = '', issue = false, preview, fitting, queuedGesture = '', followEquipped = !initialSkinId;
  let followGoal = !initialRewardId;
  host.replaceChildren(root);

  function render() {
    if (signal.aborted) return;
    const focused = root.contains(document.activeElement) ? document.activeElement : null;
    const focus = focused?.closest('[data-pg]');
    const focusTarget = focused?.matches('summary') ? '.pg-pool summary' : '#pg-heading';
    const openPool = !!root.querySelector('.pg-pool[open]');
    const template = document.createElement('template');
    template.innerHTML = `<div class="pg-wrap"><header class="pg-header">${button(glyph('back') + ' Back','back','','class="pg-back"')}
      <h1 tabindex="-1" id="pg-heading">${state.tab === 'quests' ? 'Quest journal' : 'Outfitter'}</h1>
      <div class="pg-wallet" aria-label="${number(profile.coins)} coins">${coin()}<span><small>Coins</small><strong>${number(profile.coins)}</strong></span></div></header>
      <nav class="pg-tabs" aria-label="Progression sections">${tabs.map(([id,label,image]) =>
        button(icon(image) + label, 'tab', id, 'aria-current="' + (id === state.tab ? 'page' : 'false') + '"')).join('')}</nav>
      <div class="pg-connection-slot">${readCareerStatus() === 'offline' ? '<div class="pg-connection" role="status">Offline · Showing saved progress.' + button(state.busy ? 'Connecting…' : 'Reconnect','retry','','class="pg-retry"' + (state.busy ? ' disabled' : '')) + '</div>' : ''}</div>
      <div class="pg-content">${state.tab === 'quests' ? journal(profile,career) : state.tab === 'skins' ? skinPage(state,profile,!!onPractice) : rewardPage(state,profile)}</div>
      <p class="pg-feedback${issue ? ' pg-error' : ''}" role="status">${esc(message)}</p></div>`;
    const next = template.content.firstElementChild;
    if (root.firstElementChild) reconcile(root.firstElementChild,next,(live,wanted) => live.classList?.contains('pg-fitting') && wanted.classList?.contains('pg-fitting'));
    else root.append(next);
    if (state.tab === 'skins' && issue && root.querySelector('.pg-fitting')?.dataset.failed) root.querySelector('.pg-feedback').insertAdjacentHTML('beforeend',button('Retry preview','retry-fit','','class="pg-retry"'));
    if (openPool && root.querySelector('.pg-pool')) root.querySelector('.pg-pool').open = true;
    if (focus) {
      const same = [...root.querySelectorAll('[data-pg]')].find(el => el.dataset.pg === focus.dataset.pg && el.dataset.value === focus.dataset.value && !el.disabled);
      (same || root.querySelector('.pg-outfit[aria-pressed=true], .pg-reward-grid [aria-pressed=true]'))?.focus({preventScroll:true});
    } else if (focused) {
      (root.querySelector(focusTarget) || root.querySelector('#pg-heading')).focus({preventScroll:true});
    }
    updateFitting();
  }
  function performGesture(stage, actionId) {
    preview?.cancel();
    if (state.rehearsal === 'poses' && actionId !== 'interrupted') {
      preview = playFittingPose(stage.querySelector('.pg-mannequin .arena-sprite'),actionId);
      return;
    }
    preview = playArenaAction(stage,{actorId:'preview',targetId:'preview',actionId,events:[]},{rehearsal:true,onCue});
  }
  function updateFitting() {
    const stage = root.querySelector('.pg-fitting');
    if (!stage) { fitting?.dispose(); fitting = null; queuedGesture = ''; preview?.cancel(); return; }
    const {classId, skinId, tier} = state;
    const key = classId + '/' + skinId + '/' + tier;
    if (stage.dataset.requested === key) return;
    queuedGesture = '';
    preview?.cancel();
    const mannequin = stage.querySelector('.pg-mannequin .fighter-art');
    fitting ??= createSkinPreview(stage,mannequin,'pg-previous',{withEffects:true});
    const condition = conditions.find(({id}) => id === tier);
    const player = {id:'preview',classId,skinId,hp:Math.round(100 * condition.previewRatio),maxHp:100,alive:true};
    const item = outfits(classId).find(item => item.skinId === skinId);
    const label = (item?.name || 'Founder') + ' ' + CLASSES[classId].name + ', ' + condition.name.toLowerCase();
    fitting.show(player,key,label,() => !queuedGesture).then(result => {
      if (result === 'failed') { message = 'The full gesture set could not load.'; issue = true; render(); }
      if (result === 'ready' && queuedGesture) {
        const action = queuedGesture; queuedGesture = ''; performGesture(stage,action);
      }
    });
  }
  function pickClass(id, skinId) {
    followEquipped = !skinId;
    state.classId = id;
    state.skinId = skinId || profile.equipped[id] || 'founder';
  }
  function refreshProfile(next) {
    if (next) profile = next;
    if (followEquipped) state.skinId = profile.equipped[state.classId] || 'founder';
    if (followGoal) state.rewardId = nextLicense(profile)?.id || rewards[0]?.id;
    render();
  }
  const unsubscribe = subscribeProfile(refreshProfile);
  function destroy() {
    abort.abort();
    unsubscribe?.();
    fitting?.dispose();
    preview?.cancel();
    root.remove();
  }
  function back() { destroy(); onBack?.(); }
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('dialog[open]')) { event.preventDefault(); back(); }
  }, {signal});
  root.addEventListener('click', async event => {
    const el = event.target.closest('[data-pg]');
    if (!el || !root.contains(el)) return;
    const {pg, value} = el.dataset;
    if (pg === 'back') return back();
    if (state.busy) return;
    message = ''; issue = false;
    if (pg === 'retry') {
      state.busy = true;
      render();
      await loadProfile();
      state.busy = false;
      if (readCareerStatus() === 'offline') { issue = true; message = 'The progression server is still unavailable.'; }
    }
    if (pg === 'practice') { onPractice?.({classId:state.classId,skinId:state.skinId,tier:state.tier}); return; }
    if (pg === 'retry-fit') { const stage = root.querySelector('.pg-fitting'); delete stage.dataset.requested; delete stage.dataset.failed; }
    if (pg === 'tab') state.tab = value;
    if (pg === 'class') pickClass(value);
    if (pg === 'outfit') pickClass(state.classId,value);
    if (pg === 'library') { preview?.cancel(); queuedGesture = ''; state.rehearsal = value; }
    if (pg === 'condition') state.tier = value;
    if (pg === 'reward' || pg === 'license') {
      followGoal = false;
      state.rewardId = value;
      state.tab = 'rewards';
    }
    if (pg === 'mastery') {
      state.tab = 'skins';
      pickClass(value, SHOP.find(i => i.classId === value && i.mastery)?.skinId);
    }
    if (pg === 'gesture') {
      const stage = root.querySelector('.pg-fitting');
      if (stage.getAttribute('aria-busy') === 'true') queuedGesture = value;
      else if (!stage.dataset.failed) performGesture(stage,value);
      return;
    }
    if (pg === 'buy' || pg === 'equip' || pg === 'track') {
      if (state.tab === 'rewards') followGoal = false;
      state.busy = true;
      const name = pg === 'equip' ? outfits(state.classId).find(i => i.skinId === value)?.name : SHOP.find(i => i.id === value)?.name;
      render();
      try {
        if (pg === 'track') {
          profile = await trackReward(value);
          message = 'Tracking ' + name + '.';
        } else {
          profile = await (pg === 'buy' ? buyItem(value) : equipSkin(state.classId,value));
          message = name + (pg === 'buy' ? ' unlocked.' : ' equipped.');
        }
      } catch (error) { message = error.message; issue = true; }
      finally { state.busy = false; }
    }
    render();
  }, {signal});
  render();
  (returnToPractice && root.querySelector('[data-pg="practice"]') || root.querySelector('h1')).focus({preventScroll:true});
  loadProfile().then(next => { if (next && next !== profile) refreshProfile(next); })
    .catch(error => { message = error.message; issue = true; render(); });
  return destroy;
}
