// Prefer interactions that change an actual command or spend a resource.
// Broad affinities such as physical and equipment still influence the draw.
const ingredients = ['shield-spent', 'status-consumed', 'armor-strike', 'chill', 'burn', 'shock', 'bleed', 'consumable', 'shield', 'fortune'];

const wantsReroll = r => r.rules?.some(rule => rule.on === 'reroll') || r.effects?.some(e => e.cardBonus);

export function connectionIngredients(source, receiver) {
  return source.produces.filter(tag => receiver.consumes.includes(tag) && eligibleLink(source, receiver, tag));
}

function eligibleLink(source, receiver, tag) {
  if (tag === 'fortune' && wantsReroll(receiver)) {
    const effects = [...(source.effects || []), ...(source.rules || []).flatMap(rule => rule.effects)];
    return effects.some(e => e.kind === 'stat' && e.key === 'rerolls');
  }
  if (tag === 'status-consumed' && receiver.rules?.some(rule => rule.condition === 'three')) {
    // Three Chill turn into Freeze immediately. A Chill-only shatter can
    // never pay a three-stack price, even though both use status consumption.
    if (source.effects?.some(e => e.kind === 'consumeHit' && e.key === 'chill')) return false;
  }
  // A debuff on the opponent cannot fuel a cleanse or Poison reaction on its caster.
  const cleansesSelf = receiver.effects?.some(e => e.kind === 'cleanse' && e.keys.includes(tag) ||
    e.kind === 'purify' && tag === 'poison') || receiver.rules?.some(r => r.on === 'poisoned' && tag === 'poison');
  if (cleansesSelf) {
    const applications = [...(source.effects || []), ...(source.rules || []).flatMap(rule => rule.effects)]
      .filter(e => e.kind === 'status' && e.key === tag);
    if (applications.length && applications.every(e => e.target === 'enemy')) return false;
  }
  return true;
}

export function draftPartner(offer, carried) {
  const pairs = carried.filter(piece => piece.id !== offer.id).map(piece => {
    return { piece, tags: [...draftIngredients(piece, offer), ...draftIngredients(offer, piece)] };
  });
  for (const tag of ingredients) {
    const partner = pairs.find(pair => pair.tags.includes(tag));
    if (partner) return partner.piece;
  }
  return null;
}

function draftIngredients(source, receiver) {
  return connectionIngredients(source, receiver).filter(tag => tag !== 'fortune' || wantsReroll(receiver));
}
