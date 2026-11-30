import { REWARDS, STATUSES } from './catalog.js';
import { armorPromotionChance, eligible, modifiedSlot } from './draft.js';
import { rewardInMatch, rulesEdition } from './rules-edition.js';
import { appliedStacks, capacity, castCooldown, currentAttack, defendShield, echoDamage, findPlayer, fittingCount, highCardReady, rawHit, receivedHealing, scaled, shieldCost, statGain } from './combat.js';

const statNames = {armor:'Armor',attack:'Attack',spellPower:'Spell power',maxHp:'Maximum health',regen:'Regeneration',rerolls:'Rerolls'};
const noStatuses = {statuses:{}};
const change = (name,from,to) => name + ' ' + from + ' → ' + to;
const hitEffect = reward => reward.effects?.find(e => e.kind === 'hit' || e.kind === 'consumeHit');
function baseHits(player,hit,slot) {
  const low=rawHit(player,noStatuses,hit,slot);
  return hit.cardBonus && !highCardReady(player) ? [low,rawHit(player,noStatuses,hit,slot,true)] : [low];
}
function range(values) {
  const low=Math.min(...values), high=Math.max(...values);
  return low===high ? String(low) : low+'–'+high;
}

function statPreview(state,player,reward) {
  const after = {...player};
  const lines = [];
  for (const e of reward.effects) {
    if (e.kind !== 'stat') continue;
    const gain = statGain(after,e.key,e.amount);
    after[e.key] += gain;
    lines.push(change(statNames[e.key],player[e.key],after[e.key]) + ' (+' + gain + ')');
    if (e.key === 'maxHp') {
      after.hp = Math.min(after.maxHp,after.hp + receivedHealing(after,gain));
      if (after.hp !== player.hp) lines.push(change('Health',player.hp,after.hp));
    }
  }
  for (const slot of player.abilities) {
    const ability = rewardInMatch(state,slot.id);
    const hit = hitEffect(ability);
    if (hit) {
      const beforeHit = range(baseHits(player,hit,slot));
      const afterHit = range(baseHits(after,hit,slot));
      if (beforeHit !== afterHit) lines.push(change(ability.name,beforeHit,afterHit) + ' base damage');
    }
    const heal = ability.effects.find(e => e.kind === 'heal' && e.scale);
    if (heal) {
      const beforeHeal = receivedHealing(player,scaled(player,heal.amount,heal.scale,heal.factor));
      const afterHeal = receivedHealing(after,scaled(after,heal.amount,heal.scale,heal.factor));
      if (beforeHeal !== afterHeal) lines.push(change(ability.name,beforeHeal,afterHeal) + ' healing before the health cap');
    }
  }
  if (currentAttack(player) !== currentAttack(after)) lines.push(change('Basic Attack',currentAttack(player),currentAttack(after)) + ' base damage');
  const edition=rulesEdition(state), beforeShield=defendShield(player,edition), afterShield=defendShield(after,edition);
  if (beforeShield !== afterShield) lines.push(change('Defend',beforeShield,afterShield) + ' shield');
  return lines;
}

function modifierPreview(state,p,r) {
  const slot = modifiedSlot(p,r.modifier);
  if (!slot) return [];
  const ability = rewardInMatch(state,slot.id);
  const next = {...slot,modifiers:[...slot.modifiers,r.modifier]};
  const e = hitEffect(ability);
  const before = range(baseHits(p,e,slot));
  const fitted = {...p,abilities:p.abilities.map(a => a === slot ? next : a)};
  const afterHits = baseHits(fitted,e,next);
  const after = range(afterHits);
  const suffix = e.kind === 'consumeHit' ? ' base damage at 0 stacks' : ' base damage';
  const lines = ['Applies to ' + ability.name];
  if (castCooldown(ability,slot) !== castCooldown(ability,next)) {
    const cooldown = castCooldown(ability,next);
    lines.push(change('Cooldown',castCooldown(ability,slot),cooldown) + (cooldown === 1 ? ' personal turn' : ' personal turns'));
  }
  if (before !== after) lines.push(change(ability.name,before,after) + suffix);
  if (r.modifier === 'echo') lines.push('Next global turn: ' + range(afterHits.map(echoDamage)) + suffix + ' as an echo');
  return lines;
}

const statusCaption = (p,e) => appliedStacks(p,e.key,e.amount) + ' ' + STATUSES[e.key].name;
const healCaption = (p,e) => 'Heal up to ' + receivedHealing(p,scaled(p,e.amount,e.scale,e.factor));

function consumableCaption(p,r) {
  if (r.reaction === 'lethal') return 'Survive a lethal hit';
  if (r.reaction === 'wounded') return 'Survive at low health · +' + r.effects[0].amount + ' shield';
  if (r.oncePerRound && r.effects.some(e => e.kind === 'extraTurn')) return 'Another full turn and draft · once per round';
  const parts = [];
  let recipient = p;
  for (const e of r.effects) {
    switch (e.kind) {
      case 'cleanse':
        parts.push('Cleanses ' + e.keys.length + ' status types');
        if (e.keys.includes('curse')) recipient = {...p,statuses:{...p.statuses,curse:0}};
        break;
      case 'heal': parts.push(healCaption(recipient,e)); break;
      case 'stat':
        parts.push(e.key === 'rerolls' ? '+' + e.amount + (e.amount === 1 ? ' reroll' : ' rerolls') :
          'Permanently gain ' + statGain(p,e.key,e.amount) + ' ' + statNames[e.key].toLowerCase());
        break;
      case 'status':
        parts.push(e.target === 'self' ? 'Self: ' + statusCaption(p,e) : statusCaption(p,e));
        break;
      default: return r.description;
    }
  }
  return parts.length ? parts.join(' · ') : r.description;
}

function activeCaption(p,r,hit,damage) {
  if (hit) {
    const base = damage + ' base damage';
    if (hit.kind === 'consumeHit') return base + ' + ' + hit.factor + ' per ' + STATUSES[hit.key].name + ' consumed';
    const parts = [base];
    if (hit.trueDamage) parts.push('Ignores armor');
    if (hit.spendShield) parts.push('Costs ' + shieldCost(p,hit) + ' shield');
    for (const e of r.effects)
      if (e.kind === 'status' && e.target === 'enemy') parts.push(statusCaption(p,e));
    return parts.join(' · ');
  }
  if (r.effects.length && r.effects.every(e => e.kind === 'status')) return r.effects.map(e => statusCaption(p,e)).join(' · ');
  if (r.effects.some(e => e.kind === 'purify')) return 'Turn your Poison into healing and regeneration';
  if (r.effects.length === 1) {
    const e = r.effects[0];
    if (e.kind === 'shield') return 'Gain ' + scaled(p,e.amount,e.scale,e.factor) + ' shield';
    if (e.kind === 'heal') return healCaption(p,e);
  }
  return r.description;
}

function inventoryPreview(state,p,r,replaceIndex) {
  const carried = r.category === 'consumable';
  const kind = carried ? 'consumables' : 'abilities';
  const items = p[kind];
  const limit = capacity(state,p,kind);
  const label = carried ? 'Consumable slots' : 'Equipment slots';
  const lines = [];
  if (items.length < limit) lines.push(change(label,items.length + '/' + limit,(items.length + 1) + '/' + limit));
  else if (Number.isInteger(replaceIndex) && items[replaceIndex]) {
    const old = carried ? items[replaceIndex] : items[replaceIndex].id;
    lines.push('Replaces ' + REWARDS[old].name + ' in slot ' + (replaceIndex + 1));
  } else lines.push(label + ' full (' + limit + '/' + limit + ') · choose a slot to replace');
  let caption = r.description;
  if (carried) {
    lines.push(r.reaction ? 'Hidden until its automatic reaction triggers' : 'Hidden until you use it');
    caption = consumableCaption(p,r);
  } else {
    const hit = hitEffect(r);
    let loadouts = [p];
    if (hit?.fittingBonus && items.length >= limit) {
      const replaced = Number.isInteger(replaceIndex) && items[replaceIndex] ? [replaceIndex] : items.map((_,i)=>i);
      loadouts = replaced.map(index=>({...p,abilities:items.map((slot,i)=>i===index ? {id:r.id,modifiers:[]} : slot)}));
    }
    const damage = hit ? range(loadouts.flatMap(owner=>baseHits(owner,hit))) : null;
    const value = hit ? damage + ' base damage' + (hit.kind === 'consumeHit' ? ' at 0 stacks' : '') + ' · ' : '';
    const cooldown = castCooldown(r);
    lines.push(value + 'ready immediately · cooldown ' + cooldown + (cooldown === 1 ? ' personal turn' : ' personal turns'));
    caption = activeCaption(p,r,hit,damage);
    if (hit?.spendShield) {
      const spent = shieldCost(p,hit);
      lines.push('Spend ' + spent + ' shield (' + (p.shield-spent) + ' left)');
    }
  }
  return {lines,caption};
}

// Use the same trigger and effect definitions as combat. A new passive with
// unfamiliar rules falls back to its authored description.
const triggerLabels = {
  burnTick:'Your Burn ticks', bleedTick:'Your Bleed ticks', poisoned:'Take Poison damage',
  defend:'Defend', usedConsumable:'Use a consumable', reroll:'Reroll', scavenge:'Scavenge',
  imitation:'Copy a status', fitted:'Fit gear or a rune', struck:'Survive a direct hit',
  consumedStatus:'Consume or cleanse a status',
};
const conditionLabels = {
  'hit/armor-strike':'Armor-scaling hit', 'hit/wounded':'Hit below half health',
  'overheal/four':'Overheal by 4 or more', 'consumedStatus/three':'Consume 3 or more stacks',
};
function passiveCaption(p,r,lines) {
  if (r.armorFortune) return 'Rarity promotion chance at current armor: ' + Math.round(100*armorPromotionChance(p.armor)) + '%';
  if (r.consumableCapacity) return lines[0];
  if (r.rules?.length !== 1 || r.rules[0].effects.length !== 1) return r.description;
  const rule=r.rules[0], e=rule.effects[0];
  let trigger = rule.condition ? conditionLabels[rule.on + '/' + rule.condition] : triggerLabels[rule.on];
  if (rule.on === 'applyStatus' && STATUSES[rule.condition]) trigger = 'Apply ' + STATUSES[rule.condition].name;
  if (rule.on === 'spendShield') trigger = 'Spend at least ' + rule.minAmount + ' shield';
  let effect;
  switch (e.kind) {
    case 'heal': effect=healCaption(p,e); break;
    case 'shield': effect='+' + e.amount + ' shield'; break;
    case 'status': effect=statusCaption(p,e); break;
    case 'stat': effect=e.key === 'rerolls' ? 'Gain ' + e.amount + ' draft reroll' : 'Permanently gain ' + statGain(p,e.key,e.amount) + ' ' + statNames[e.key].toLowerCase(); break;
    case 'cooldown': effect='Cooldowns −' + e.amount; break;
    case 'retaliate': effect=e.amount + ' piercing damage'; break;
    case 'extraAction': effect='Extra action once per turn'; break;
  }
  return trigger && effect ? trigger + ' · ' + effect : r.description;
}

function artifactPreview(state,p,r) {
  const owned = [...p.abilities.map(a => rewardInMatch(state,a.id)),...p.consumables.map(id => rewardInMatch(state,id))];
  if (r.consumableCapacity) {
    const count = capacity(state,p,'consumables');
    return [change('Consumable capacity',count,count*r.consumableCapacity)];
  }
  if (r.armorFortune) return ['At ' + p.armor + ' armor: ' + Math.round(100*armorPromotionChance(p.armor)) + '% rarity promotion per draw'];
  const rule = r.rules?.[0];
  const effect = rule?.effects?.[0];
  if (rule?.on === 'scavenge' && effect.kind === 'heal')
    return ['Scavenge would recover ' + Math.min(p.maxHp-p.hp,receivedHealing(p,effect.amount)) + ' health now'];
  if (rule?.on === 'reroll' && effect.kind === 'cooldown') {
    const cooling = p.abilities.filter(slot => slot.cooldown > 0);
    return ['Draft rerolls available: ' + p.rerolls, 'Skills cooling down: ' + cooling.length];
  }
  if (rule?.on === 'defend') {
    if (effect.kind === 'stat') return ['Defend adds ' + statGain(p,effect.key,effect.amount) + ' permanent ' + statNames[effect.key].toLowerCase()];
    if (effect.kind === 'heal') return ['Defend heals up to ' + receivedHealing(p,scaled(p,effect.amount,effect.scale,effect.factor)) + ' at your current armor'];
    if (effect.kind === 'cooldown') return ['Defend advances your ' + REWARDS[p.abilities[0].id].name + ' cooldown'];
  }
  if (rule?.on === 'hit' && rule.condition === 'armor-strike') {
    const source = owned.find(a => a.effects.some(e => e.flavor === rule.condition));
    if (source) return [source.name + ' will apply ' + appliedStacks(p,effect.key,effect.amount) + ' ' + STATUSES[effect.key].name];
  }
  if (rule?.on === 'poisoned') {
    if (p.statuses.poison) return ['You currently carry ' + p.statuses.poison + ' Poison'];
    const source = owned.find(a => a.effects.some(e => e.kind === 'status' && e.key === 'poison' && e.target === 'self'));
    if (source) return [source.name + ' applies Poison to you'];
  }
  const status = r.burnMultiplier || rule?.on === 'burnTick' ? 'burn'
    : rule?.on === 'bleedTick' ? 'bleed' : rule?.on === 'applyStatus' ? rule.condition : null;
  if (status) {
    const source = owned.find(a => a.effects.some(e => e.kind === 'status' && e.key === status && e.target === 'enemy'));
    if (source) return [source.name + ' applies ' + STATUSES[status].name + ' to rivals'];
  }
  const count = p.artifacts.length;
  return [change('Passive artifacts',count,count+1) + ' · no equipment slot needed'];
}

// Accept only a draft visible to its owner. Random bundles describe their draw
// count; no forecast, private rival inventory, or mutable random stream is read.
export function previewReward(view,viewerId,rewardId,replaceIndex) {
  const p = findPlayer(view,viewerId);
  const r = Object.hasOwn(REWARDS,rewardId) && rewardInMatch(view,rewardId);
  if (!r || !p?.consumables || view.phase !== 'acquire' || view.activeId !== viewerId ||
    !view.offers.includes(rewardId) || !eligible(p,r)) return {text:'',lines:[],caption:''};
  let lines,caption;
  switch (r.category) {
    case 'shard': lines=statPreview(view,p,r); break;
    case 'modifier': lines=modifierPreview(view,p,r); break;
    case 'artifact': lines=artifactPreview(view,p,r); caption=passiveCaption(p,r,lines); break;
    case 'chest': {
      const draws = r.effects.find(e => e.kind === 'shards');
      lines = ['Draws ' + draws.amount + ' random stat shards · no slot needed'];
      for (const e of r.effects.filter(e => e.kind === 'stat')) lines.push(change(statNames[e.key],p[e.key],p[e.key] + statGain(p,e.key,e.amount)));
      break;
    }
    default: ({lines,caption}=inventoryPreview(view,p,r,replaceIndex));
  }
  if (p.classId === 'artificer' && ['artifact','modifier','item'].includes(r.category)) {
    lines.push('Workshop grants 6 shield');
    if (r.id === 'ratchet-spring' || p.artifacts.includes('ratchet-spring')) lines.push('Ratchet Spring grants 1 permanent armor');
  }
  const drive = p.abilities.find(a => a.id === 'rivet-drive');
  if (drive && ['ability','item','artifact','modifier'].includes(r.category)) {
    let difference = Number(['item','artifact','modifier'].includes(r.category));
    const full = p.abilities.length === capacity(view,p,'abilities');
    const replacing = full && ['ability','item'].includes(r.category);
    const old = replacing && p.abilities[replaceIndex];
    if (old) difference -= old.modifiers.length + Number(REWARDS[old.id].category === 'item');
    if ((!replacing || old) && old !== drive && difference) {
      const hit = hitEffect(REWARDS[drive.id]);
      const before = Math.min(hit.maxFittings,fittingCount(p));
      const after = Math.min(hit.maxFittings,fittingCount(p) + difference);
      if (after !== before) lines.push(change('Rivet Drive fittings',before,after) + ' of ' + hit.maxFittings);
    }
  }
  return {lines,caption:caption || lines[0],text:lines.join(' · ')};
}
