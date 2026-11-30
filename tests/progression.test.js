import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCommand, CLASSES, createMatch, sandboxEdit, viewMatch, REWARDS } from '../src/game/index.js';
import { deal, executeEffects, grantReward } from '../src/game/combat.js';
import { drawOffers } from '../src/game/draft.js';
import { SHOP, awardLifetimeQuests, buy, credit, equip, newProfile, MASTERY_TARGET, isDraftUnlocked, nextLicense, trackLicense } from '../src/game/progression.js';

const players = [{id:'a',name:'Moss',classId:'guardian'},{id:'b',name:'June',classId:'alchemist'}];
const tracked = (seats={a:[],b:[]}) => createMatch({seed:'ticket',players,career:{runId:'unique-run',seats}});

test('a goal survives a profile reload and spending, without opening a draft or charging coins until purchase',()=>{
  const profile = newProfile();
  assert.equal(nextLicense(profile).id,'return-spring');
  assert.throws(()=>trackLicense(profile,'wolf-tracker'));
  assert.throws(()=>trackLicense(profile,'ward-stitch'));
  assert.ok(trackLicense(profile,'crossroads-charm'));
  assert.equal(trackLicense(profile,'crossroads-charm'),false);
  const loaded = JSON.parse(JSON.stringify(profile));
  assert.equal(nextLicense(loaded).id,'crossroads-charm');
  assert.throws(()=>buy(loaded,'crossroads-charm'));
  assert.equal(loaded.coins,0);
  assert.deepEqual(loaded.unlocks,[]);
  loaded.coins = 105;
  buy(loaded,'return-spring');
  assert.equal(nextLicense(loaded).id,'crossroads-charm');
  buy(loaded,'crossroads-charm');
  assert.equal(loaded.coins,0);
  assert.equal(loaded.trackedRewardId,undefined);
  assert.throws(()=>trackLicense(loaded,'crossroads-charm'));
  assert.equal(nextLicense(loaded).id,'meltwater-lens');
  loaded.unlocks = SHOP.filter(i=>i.kind==='reward').map(i=>i.id);
  assert.equal(nextLicense(loaded),undefined);
});

test('the same Scavenge pays a new Trail Seeker but preserves the two-Scavenge contract on existing runs',()=>{
  for (const edition of [3,4]) {
    const state=createMatch({seed:'contract',players,config:{rulesEdition:edition},career:{runId:'contract',seats:{a:[],b:[]}}});
    const seat=state.career.seats.a;
    // Select a specific objective for both versions, preserving their original counters and terms.
    seat.objectives=['trail-seeker'];
    seat.metrics.scavenges=1;
    const {objectives:[quest],earnedCoins}=viewMatch(JSON.parse(JSON.stringify(state)),'a').career;
    assert.equal(quest.complete,edition===4);
    assert.equal(quest.target,edition===4 ? 1 : 2);
    assert.equal(earnedCoins,edition===4 ? 20 : 0);
    assert.equal(Object.hasOwn(seat.metrics,'rerolls'),edition===4);
  }
});

test('only accepted rerolls and chosen consumables advance the new objectives',()=>{
  let game=tracked();
  const id=game.activeId;
  game.career.seats[id].objectives=['second-opinion','travel-light'];
  game=applyCommand(game,id,{type:'reroll'});
  assert.throws(()=>applyCommand(game,id,{type:'reroll'}),/No rerolls/);
  assert.equal(viewMatch(game,id).career.earnedCoins,20);
  game.offers=['red-tonic','iron-shard','heartwood'];
  game=applyCommand(game,id,{type:'pick',rewardId:'red-tonic'});
  const actor=game.players.find(p=>p.id===id), rival=game.players.find(p=>p!==actor);
  grantReward(game,actor,'emergency-ward');
  actor.hp=15;
  deal(game,rival,actor,2,'Test hit',{trueDamage:true});
  assert.ok(!actor.consumables.includes('emergency-ward'));
  assert.equal(viewMatch(game,id).career.metrics.consumables,0);
  const interrupted=structuredClone(game), vulnerable=interrupted.players.find(p=>p.id===id);
  vulnerable.hp=1; vulnerable.shield=0;
  executeEffects(interrupted,interrupted.players.find(p=>p.id===rival.id),vulnerable,[{kind:'status',key:'bleed',amount:3}],{label:'Bleed'});
  grantReward(interrupted,vulnerable,'spark-bottle');
  const stopped=applyCommand(interrupted,id,{type:'act',actionId:'spark-bottle',targetId:rival.id});
  assert.equal(viewMatch(stopped,id).career.metrics.consumables,0);
  game=applyCommand(game,id,{type:'act',actionId:'red-tonic',targetId:id});
  assert.equal(viewMatch(game,id).career.earnedCoins,40);
});

test('each class has two distinct purchasable outfits and earns its own final outfit through mastery',()=>{
  for(const classId of Object.keys(CLASSES)) {
    const choices=SHOP.filter(i=>i.kind==='skin' && i.classId===classId);
    assert.equal(choices.length,2);
    const p=newProfile();
    assert.ok(choices[0].price<choices[1].price);
    p.coins=choices[0].price;
    buy(p,choices[0].id);
    equip(p,classId,choices[0].id);
    assert.equal(p.equipped[classId],choices[0].id);
    assert.throws(()=>equip(p,classId,choices[1].id));
    const game=createMatch({seed:'award',players:[{id:'p1',name:'Moss',classId},{id:'p2',name:'June',classId:'guardian'}],career:{runId:'award',seats:{p1:[]}}});
    game.phase='finished'; game.players[0].personalTurn=1;
    p.classes[classId]={matches:MASTERY_TARGET-1,damage:0,wins:0};
    credit(p,{},game,'p1');
    equip(p,classId,choices[1].id);
    assert.equal(p.equipped[classId],choices[1].id);
    assert.deepEqual(p.unlocks,[choices[0].id,choices[1].id]);
  }
});

test('two private objectives for each seat survive reloads and consume no combat randomness', () => {
  const eight = Array.from({length:8},(_,i)=>({...players[i%2],id:'p'+i}));
  const args = {seed:11,players:eight,career:{runId:'one-ticket',seats:Object.fromEntries(eight.map(p=>[p.id,[]]))}};
  const game=createMatch(args), other=createMatch({...args,career:{...args.career,runId:'next-ticket'}});
  assert.deepEqual(game.offers, other.offers);
  assert.equal(game.rng, other.rng);
  const keys=eight.map(p=>viewMatch(game,p.id).career.objectives.map(o=>o.id).sort().join(','));
  assert.equal(new Set(keys).size,8);
  assert.equal(viewMatch(game).career,undefined);
  assert.equal(viewMatch(game,'p0').players.some(p=>'unlocks' in p || 'metrics' in p),false);
  const who=game.activeId;
  const after=applyCommand(JSON.parse(JSON.stringify(game)),who,{type:'pick',rewardId:game.offers[0]});
  assert.equal(viewMatch(after,who).career.metrics.drafts,1);
  const sandbox=sandboxEdit(game,{type:'stat',playerId:who,stat:'armor',value:30});
  assert.equal(viewMatch(sandbox,who).career,undefined);
  assert.equal(viewMatch({...game,careerUnavailable:true},who).career,undefined);
  assert.equal(viewMatch(game,'__proto__').career,undefined);
});

test('career health damage excludes shield, overkill, self damage and environmental damage', () => {
  const state=tracked(), [a,b]=state.players;
  b.hp=10; b.shield=3;
  deal(state,a,b,6,'Hit',{trueDamage:true});
  deal(state,null,b,1,'Terrain',{trueDamage:true});
  deal(state,a,a,8,'Self',{trueDamage:true});
  deal(state,a,b,1000,'Hit',{trueDamage:true});
  assert.equal(viewMatch(state,'a').career.metrics.damage,9);
  assert.equal(viewMatch(state,'b').career.metrics.damage,0);
});

test('iron shard objectives count real shards without treating armor buffs as pickups', () => {
  const state=tracked(), p=state.players[0];
  grantReward(state,p,'iron-shard');
  grantReward(state,p,'stillwater-ring');
  for(let i=0;i<15;i++) grantReward(state,p,'pilgrim-cache');
  assert.ok(viewMatch(state,p.id).career.metrics.ironShards>1);
});

test('locked rewards are absent from all draft slots, and one seat can unlock them independently', () => {
  const gated=SHOP.filter(i=>i.kind==='reward').map(i=>i.rewardId);
  const state=tracked({a:[], b:gated}), seen=new Set();
  state.round=40;
  for(let i=0;i<800;i++){
    assert.ok(drawOffers(state,state.players[0]).every(id=>isDraftUnlocked(id,[])));
    drawOffers(state,state.players[1]).forEach(id=>seen.add(id));
  }
  assert.ok(gated.every(id=>seen.has(id)));
  assert.equal(Object.keys(REWARDS).filter(id=>isDraftUnlocked(id,[])).length,Object.keys(REWARDS).length-gated.length);
});

test('repeated/out-of-order receipts pay once, lifetime and class awards grant once and purchases are atomic', () => {
  const profile=newProfile(), receipt={}, state=tracked();
  const a=state.players[0]; a.personalTurn=1;
  const older=structuredClone(state);
  state.career.seats.a.metrics.damage=100000;
  state.career.seats.a.metrics.defends=8;
  state.phase='finished'; state.winnerId='a';
  assert.ok(credit(profile,receipt,state,'a'));
  const exact=structuredClone(profile);
  assert.equal(credit(profile,receipt,state,'a'),false);
  assert.equal(credit(profile,receipt,older,'a'),false);
  assert.deepEqual(profile,exact);
  assert.ok(profile.claimed.includes('century'));
  assert.throws(()=>equip(profile,'guardian','harbor-warden'));
  const purchase=SHOP.find(i=>i.id==='harbor-warden');
  const before=profile.coins;
  assert.ok(buy(profile,purchase.id)); assert.equal(buy(profile,purchase.id),false);
  assert.equal(profile.coins,before-purchase.price);
  equip(profile,'guardian','harbor-warden');
  assert.equal(profile.equipped.guardian,'harbor-warden');
  state.career.seats.a.metrics.damage=0;
  for(let i=1;i<MASTERY_TARGET;i++) credit(profile,{},state,'a');
  assert.equal(profile.classes.guardian.matches,MASTERY_TARGET);
  assert.ok(profile.unlocks.includes('sunspire-paladin'));
  assert.equal(profile.unlocks.includes('glass-oracle'),false);
  const fresh=newProfile(); assert.throws(()=>buy(fresh,'echo-rune'),/more coins/);
  assert.deepEqual(fresh,newProfile());
});

test('end-of-match settlement includes lifetime coins earned earlier in the same match and a new mastery outfit', () => {
  const p=newProfile(), receipt={}, game=tracked();
  p.classes.guardian={matches:MASTERY_TARGET-1,damage:995,wins:0};
  p.totals={...p.classes.guardian};
  p.claimed=['first-steps'];
  game.players[0].personalTurn=1;
  game.career.seats.a.metrics.damage=7;
  credit(p,receipt,game,'a');
  assert.equal(p.lastSettlement,undefined);
  assert.equal(receipt.lifetimeCoins,75);
  game.phase='finished';
  credit(p,receipt,game,'a');
  assert.deepEqual(p.lastSettlement,{runId:'unique-run',classId:'guardian',lifetimeCoins:75,objectiveCoins:0,masterySkinId:'sunspire-paladin'});
});

test('a veteran profile crosses the recalibrated milestone once and keeps any old award', () => {
  const profile = newProfile();
  profile.totals.damage = 11999;
  profile.claimed.push('blood-and-iron');
  assert.equal(awardLifetimeQuests(profile),0);
  profile.totals.damage++;
  assert.equal(awardLifetimeQuests(profile),140);
  assert.equal(awardLifetimeQuests(profile),0);
  profile.coins = 1000;
  assert.equal(awardLifetimeQuests(profile),0);
  assert.equal(profile.coins,1000);
});
