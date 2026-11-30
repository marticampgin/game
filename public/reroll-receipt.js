// A room can acknowledge a command after the local prediction would have
// played. Build the receipt from the two accepted player views.
export function rerollReceipts(before, after, rewards) {
  if (!before || !after) return [];
  const receipts = [];
  const shield = after.shield - before.shield;
  if (after.artifacts.includes('marked-deck') && shield > 0) {
    receipts.push({source:'marked-deck', facts:['+' + shield + ' shield']});
  }
  if (after.artifacts.includes('crossroads-charm')) {
    const changed = after.abilities.filter(slot =>
      before.abilities.some(old => old.id === slot.id && old.cooldown > slot.cooldown));
    if (changed.length === 1) {
      const slot = changed[0], name = rewards[slot.id].name;
      const fact = slot.cooldown ? name + ' · cooldown ' + slot.cooldown : name + ' is ready';
      receipts.push({source:'crossroads-charm', facts:[fact]});
    } else if (changed.length > 1) {
      const ready = changed.filter(slot => slot.cooldown === 0).length;
      const facts = ['Cooldowns advanced: ' + changed.length];
      if (ready) facts.push('Ready now: ' + ready);
      receipts.push({source:'crossroads-charm', facts});
    }
  }
  return receipts;
}
