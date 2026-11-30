import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCommand, botCommand, CLASSES, createMatch, eligible, previewAction, previewReward, REWARDS, viewMatch } from '../src/game/index.js';
import { deal, executeEffects, grantReward } from '../src/game/combat.js';
import { publicEvent } from '../src/game/recap.js';
import { translate } from '../public/i18n.js';

const seat = (id,classId) => ({id,name:id,classId});
const current = s => s.players.find(p => p.id === s.activeId);
const other = s => s.players.find(p => p.id !== s.activeId);
const act = (s,id) => applyCommand(s,s.activeId,{type:'act',actionId:id,targetId:other(s).id});
function table(action=true) {
  let s = createMatch({seed:'road-and-rime',players:[seat('A','guardian'),seat('B','guardian')],config:{abilitySlots:4}});
  if (action) {
    s.offers=['fang-shard'];
    s=applyCommand(s,s.activeId,{type:'pick',rewardId:'fang-shard'});
  }
  return s;
}
function forecast(s,id) {
  const view = viewMatch(s,s.activeId);
  const before = JSON.stringify(view);
  const result = previewAction(view,view.activeId,id,other(s).id);
  assert.deepEqual(result,previewAction(s,s.activeId,id,other(s).id));
  assert.equal(JSON.stringify(view),before);
  assert.doesNotMatch(translate(result.text,'ru'),/[a-zA-Z]/);
  return result;
}
const events = s => viewMatch(s,null).lastAction.events;

test('the nine new pieces can be drafted by every class and produce translated previews',()=>{
  const additions=Object.values(REWARDS).filter(r=>r.sinceEdition===4);
  assert.equal(additions.length,9);
  for (const classId of Object.keys(CLASSES)) {
    const state=createMatch({seed:'any-seat',players:[seat('A',classId),seat('B',classId)]});
    for (const r of additions) {
      assert.ok(eligible(current(state),r));
      state.offers=[r.id];
      const preview=previewReward(viewMatch(state,state.activeId),state.activeId,r.id);
      assert.ok(preview.lines.length);
      for(const line of preview.lines) assert.doesNotMatch(translate(line,'ru'),/[a-zA-Z]/);
      assert.deepEqual(previewReward(viewMatch(state,null),state.activeId,r.id).lines,[]);
    }
  }
});

test('Bulwark previews the shield sacrificed and its threshold before a mitigated and modified hit',()=>{
  for(const [shield,spent,expectedRefund] of [[0,0,0],[7,7,0],[8,8,1],[23,16,1]]) {
    const state=table(), p=current(state), enemy=other(state);
    p.shield=shield;
    enemy.shield=4;
    enemy.armor=10;
    grantReward(state,p,'bulwark-discharge');
    p.abilities.at(-1).modifiers=['amplify'];
    grantReward(state,p,'return-spring');
    const predicted=forecast(state,'bulwark-discharge');
    assert.equal(predicted.shieldSpent,spent);
    assert.match(predicted.text,new RegExp('Spend '+spent+' shield'));
    assert.equal(predicted.text.includes('draft reroll'),Boolean(expectedRefund));
    const next=act(state,'bulwark-discharge'), owner=next.players.find(x=>x.id===p.id);
    assert.equal(owner.shield,shield-spent);
    assert.equal(owner.rerolls-p.rerolls,expectedRefund);
    assert.equal(owner.abilities.at(-1).cooldown,2);
    const receipts=events(next);
    const damage=receipts.find(e=>e.type==='damage');
    assert.deepEqual([damage.healthDamage,damage.shieldDamage],[predicted.healthDamage,predicted.shieldDamage]);
    const cost=receipts.find(e=>e.shieldSpent);
    if (spent) {
      assert.deepEqual([cost.amount,cost.shieldSpent,cost.targetId],[-spent,spent,p.id]);
      assert.ok(cost.id<damage.id);
    } else assert.equal(cost,undefined);
    const gain=receipts.find(e=>e.statKey==='rerolls');
    assert.equal(gain?.sourceRewardId,expectedRefund?'return-spring':undefined);
  }
});

test('holding a shield, losing it to damage, and an interrupted discharge never trigger Return Spring',()=>{
  const state=table(), p=current(state), rival=other(state);
  grantReward(state,p,'bulwark-discharge');
  grantReward(state,p,'return-spring');
  p.shield=9;
  deal(state,rival,p,9,'Enemy attack',{direct:true,trueDamage:true});
  assert.deepEqual([p.shield,p.rerolls],[0,1]);
  p.hp=1;
  p.shield=8;
  executeEffects(state,rival,p,[{kind:'status',key:'bleed',amount:30}]);
  assert.match(forecast(state,'bulwark-discharge').text,/Bleed interrupts this action/);
  const next=act(state,'bulwark-discharge');
  assert.ok(!next.players.find(q=>q.id===p.id).alive);
  assert.equal(events(next).some(e=>e.shieldSpent || e.sourceRewardId==='return-spring'),false);
  assert.equal(next.players.find(q=>q.id===p.id).abilities.at(-1).cooldown,0);
});

test('Bleed rounds per author before forecasting a shield discharge and its reroll threshold',()=>{
  for (const split of [false,true]) {
    const state=table(), p=current(state), rival=other(state);
    for (const id of ['bulwark-discharge','return-spring']) grantReward(state,p,id);
    p.shield=9;
    p.armor=state.config.armorConstant;
    const inflict = source => executeEffects(state,source,p,[{kind:'status',key:'bleed',amount:1}],{label:'Blood Cleave'});
    inflict(rival);
    inflict(split ? p : rival);
    const packetDamage=split ? 2 : 1;
    assert.equal(viewMatch(state,p.id).players.find(x=>x.id===p.id).bleedBeforeStrike,packetDamage);
    assert.equal(viewMatch(state,rival.id).players.find(x=>x.id===p.id).bleedBeforeStrike,undefined);
    const before=forecast(state,'bulwark-discharge');
    assert.match(before.text,new RegExp('Bleed first: '+packetDamage+' shield lost'));
    assert.equal(before.shieldSpent,9-packetDamage);
    assert.equal(before.text.includes('Gain 1 draft reroll'),!split);
    const rows=events(act(state,'bulwark-discharge'));
    assert.equal(rows.find(e=>e.shieldSpent)?.shieldSpent,before.shieldSpent);
    assert.equal(rows.some(e=>e.sourceRewardId==='return-spring'),!split);
  }
});

test('pre-strike threshold and revival reactions keep the shield payment conditional',()=>{
  const state=table(), p=current(state), rival=other(state);
  for (const id of ['bulwark-discharge','return-spring','emergency-ward']) grantReward(state,p,id);
  executeEffects(state,rival,p,[{kind:'status',key:'bleed',amount:3}],{label:'Blood Cleave'});
  p.hp=20;
  let forecasted=forecast(state,'bulwark-discharge');
  assert.match(forecasted.text,/Spend up to 16 shield after Bleed/);
  assert.match(forecasted.text,/requires 8 shield spent/);
  assert.equal(forecasted.shieldSpent,undefined);
  assert.equal(events(act(state,'bulwark-discharge')).find(e=>e.shieldSpent)?.shieldSpent,16);
  p.hp=1;
  grantReward(state,p,'second-breath');
  forecasted=forecast(state,'bulwark-discharge');
  assert.match(forecasted.text,/Bleed may interrupt/);
  assert.ok(events(act(state,'bulwark-discharge')).some(e=>e.type==='revival'));
});

test('two Chill can be cashed out now or converted to Freeze, and Meltwater pays only once per consumed type',()=>{
  const state=table(), p=current(state), rival=other(state);
  for(const id of ['rime-needle','thawhammer','meltwater-lens']) grantReward(state,p,id);
  rival.statuses.chill=2;
  const shatter=forecast(state,'thawhammer');
  assert.match(shatter.text,/Consume 2 Chill/);
  assert.match(shatter.text,/gain 5 shield/);
  assert.match(forecast(state,'rime-needle').text,/Freezes the rival/);
  const hammerResult=act(state,'thawhammer');
  const hammerEvents=events(hammerResult);
  const removed=hammerEvents.find(e=>e.statusChange==='consumed');
  const ward=hammerEvents.filter(e=>e.type==='shield' && e.sourceRewardId==='meltwater-lens');
  const hit=hammerEvents.find(e=>e.type==='damage');
  assert.deepEqual([removed.cause,removed.amount,removed.statusRemaining],['chill',2,0]);
  assert.deepEqual(ward.map(e=>[e.amount,e.targetId]),[[5,p.id]]);
  assert.equal(hit.healthDamage,shatter.healthDamage);
  assert.ok(removed.id<hit.id);
  const freezeResult=act(state,'rime-needle');
  assert.equal(current(freezeResult).statuses.freeze,1);
  assert.equal(events(freezeResult).some(e=>e.sourceRewardId==='meltwater-lens'),false);
  rival.statuses={freeze:1};
  assert.match(forecast(state,'thawhammer').text,/Consume 0 Chill/);
  const empty=act(state,'thawhammer');
  assert.equal(events(empty).some(e=>e.statusChange==='consumed' || e.sourceRewardId==='meltwater-lens'),false);
  assert.equal(current(empty).statuses.freeze,1);
});

test('a cleanse, a drink, and a hidden reaction each grant only the appropriate kit passives',()=>{
  const state=table(), p=current(state), rival=other(state);
  for(const id of ['ward-stitch','meltwater-lens','antidote']) grantReward(state,p,id);
  for(const key of ['poison','bleed']) executeEffects(state,rival,p,[{kind:'status',key,amount:3}]);
  assert.equal(forecast(state,'antidote').shieldGain,17);
  const result=act(state,'antidote');
  assert.deepEqual(events(result).filter(e=>e.type==='shield').map(e=>[e.amount,e.sourceRewardId]),
    [[7,'ward-stitch'],[5,'meltwater-lens'],[5,'meltwater-lens']]);
  grantReward(state,p,'emergency-ward');
  p.hp=12;
  deal(state,rival,p,1,'Hit',{trueDamage:true});
  assert.deepEqual([p.shield,p.consumables], [25,['antidote']]);
  assert.equal(state.log.filter(e=>e.sourceRewardId==='ward-stitch' && e.type==='shield').length,1);
  assert.equal(publicEvent({type:'shield',sourceRewardId:'antidote',shieldSpent:2,amount:7}).sourceRewardId,undefined);
  assert.equal(publicEvent({type:'shield',shieldSpent:2,amount:7}).shieldSpent,undefined);
  for (const id of ['spark-bottle','pocket-eclipse','widows-brew']) {
    p.consumables=[id];
    const preview=forecast(state,id);
    assert.equal(preview.shieldGain,7);
    assert.ok(preview.text.includes(REWARDS[id].description));
  }
});

test('Field Provisions heals at the start of a real bonus draft and its receipt survives the later pick',()=>{
  const state=table(), p=current(state);
  grantReward(state,p,'field-provisions');
  assert.match(forecast(state,'scavenge').text,/already at full health/);
  p.hp-=40;
  p.statuses.curse=2;
  assert.equal(forecast(state,'scavenge').healing,6);
  const offered=act(state,'scavenge');
  assert.equal(offered.bonusDraft,true);
  assert.equal(current(offered).hp,p.hp+6);
  const health=events(offered).find(e=>e.type==='heal');
  assert.equal(health.sourceRewardId,'field-provisions');
  assert.ok(health.id<events(offered).find(e=>e.type==='timing').id);
  const closed=applyCommand(offered,p.id,{type:'pick',rewardId:offered.offers[0],replaceIndex:0});
  assert.equal(events(closed).filter(e=>e.type==='heal' && e.sourceRewardId==='field-provisions').length,1);
  assert.equal(closed.bonusDraft,false);
});

test('Wayfarer grants its reroll even at full health, and Crossroads spends it to advance fitted cooldowns',()=>{
  const state=table(), p=current(state);
  grantReward(state,p,'ward-stitch');
  grantReward(state,p,'wayfarer-flask');
  const predicted=forecast(state,'wayfarer-flask');
  assert.deepEqual([predicted.healing,predicted.shieldGain,predicted.rerollGain],[0,7,1]);
  const consumed=act(state,'wayfarer-flask');
  const paid=events(consumed).find(e=>e.statKey==='rerolls');
  assert.deepEqual([paid.amount,paid.targetId,paid.sourceRewardId],[1,p.id,undefined]);
  assert.equal(consumed.players.find(a=>a.id===p.id).consumables.length,0);
  const draft=table(false), owner=current(draft);
  grantReward(draft,owner,'crossroads-charm');
  grantReward(draft,owner,'thawhammer');
  owner.abilities[0].cooldown=1;
  owner.abilities[1].cooldown=0;
  draft.offers=['heartwood'];
  const rerolled=applyCommand(draft,owner.id,{type:'reroll'});
  assert.deepEqual(current(rerolled).abilities.map(a=>a.cooldown),[0,0]);
  assert.equal(current(rerolled).rerolls,0);
  assert.throws(()=>applyCommand(rerolled,owner.id,{type:'reroll'}),/No rerolls remain/);
  assert.equal(rerolled.log.filter(e=>e.type==='cooldown' && e.sourceRewardId==='crossroads-charm').length,1);
  assert.equal(botCommand(rerolled).type,'pick');
  assert.equal(events(consumed).some(e=>e.type==='heal'),false);
});

test('a bot fits the frost partner it sees on the card and can still pivot to an unrelated offer',()=>{
  const state=table(false), p=current(state);
  state.config.abilitySlots=3;
  grantReward(state,p,'thawhammer');
  grantReward(state,p,'ward-lantern');
  state.offers=['rime-needle','spring-seed','fortune-chip'];
  p.personalTurn=3;
  const choice=botCommand(state);
  assert.deepEqual(choice,{type:'pick',rewardId:'rime-needle',replaceIndex:2});
  assert.deepEqual(current(applyCommand(state,p.id,choice)).abilities.map(a=>a.id),['bastion-bash','thawhammer','rime-needle']);
  const accepted=new Set();
  for (let i=1;i<=32;i++) {
    p.personalTurn=i;
    accepted.add(botCommand(state).rewardId);
  }
  assert.ok(accepted.size>1);
  // When no new piece is offered or owned, the two decision policies agree.
  p.abilities[1].id='whiteout';
  state.offers=['blood-cleave','spring-seed','fortune-chip'];
  for (let i=1;i<=32;i++) {
    p.personalTurn=i;
    state.config.rulesEdition=4;
    const previous=botCommand(state);
    state.config.rulesEdition=5;
    assert.deepEqual(botCommand(state),previous);
  }
});
