// Paired normal-bot games measure which drafted interactions actually resolve.
// Reverse the same lineup at the same seed for each pool and rules edition.
import { applyCommand, botCommand, CLASSES, createMatch, REWARDS } from '../src/game/index.js';
import { seedNumber, shuffled } from '../src/game/draft.js';
import { SHOP } from '../src/game/progression.js';
import { currentRulesEdition } from '../src/game/rules-edition.js';

const [pairs='8',prefix='build-paths',compare='3',candidate=String(currentRulesEdition)] = process.argv.slice(2);
if (!/^\d+$/.test(pairs) || +pairs < 1 || +pairs > 100 ||
    ![compare,candidate].every(n=>/^\d+$/.test(n) && +n>=3 && +n<=currentRulesEdition)) {
  console.error('Usage: node scripts/playtest-builds.js [seed pairs, 1–100] [prefix] [baseline edition] [candidate edition]');
  process.exit(1);
}
const buildIds = Object.values(REWARDS).filter(r=>r.sinceEdition===4).map(r=>r.id);
const licenses = SHOP.filter(item=>item.kind==='reward').map(item=>item.id);
const counts = () => Object.fromEntries(buildIds.map(id=>[id,0]));
function summary(values) {
  const sorted=[...values].sort((a,b)=>a-b);
  const median=(sorted[Math.floor((sorted.length-1)/2)]+sorted[Math.floor(sorted.length/2)])/2;
  return {min:sorted[0],median,max:sorted.at(-1)};
}

function cohort(size,rulesEdition,unlocks) {
  const offered=counts(), picked=counts(), casts=counts(), paid=counts();
  const rounds=[], drops=[];
  let successfulDischarges=0, successfulShatters=0, fewestDistinctOffers=Infinity, draws=0;
  for(let i=0;i<Number(pairs);i++) {
    const seed=[prefix,size,i].join('/');
    const lineup=shuffled({rng:seedNumber(seed)},Object.keys(CLASSES)).slice(0,size);
    for (const seats of [lineup,[...lineup].reverse()]) {
      const players=seats.map((classId,index)=>({id:'s'+index,name:classId,classId,bot:true}));
      const career={runId:seed,seats:Object.fromEntries(players.map(p=>[p.id,unlocks]))};
      let state=createMatch({seed,players,career,config:{rulesEdition}});
      const distinct=new Set();
      let firstDrop, commands=0;
      while(state.phase!=='finished') {
        if (++commands>20000) throw new Error('Command limit exceeded at '+seed);
        const cmd=botCommand(state);
        for (const id of state.offers) {
          distinct.add(id);
          if (Object.hasOwn(offered,id)) offered[id]++;
        }
        if (cmd.type==='pick' && Object.hasOwn(picked,cmd.rewardId)) picked[cmd.rewardId]++;
        const before=state.logSequence;
        state=applyCommand(state,state.activeId,cmd);
        let struck=false,spent=false,shattered=false;
        // Count outcomes, including cooldowns paid during the draft and
        // start-of-turn reactions. A trigger at full health pays no healing.
        for (let j=state.log.length-1; j>=0 && state.log[j].id>before; j--) {
          const e=state.log[j];
          if (e.type==='damage' && !e.cause && e.actorId) struck=true;
          if (e.shieldSpent>0) spent=true;
          if (e.statusChange==='consumed' && e.cause==='chill') shattered=true;
          if (Object.hasOwn(paid,e.sourceRewardId) && e.amount>0 && ['heal','shield','stat','cooldown'].includes(e.type))
            paid[e.sourceRewardId]++;
        }
        if (cmd.type==='act' && Object.hasOwn(casts,cmd.actionId) &&
            (REWARDS[cmd.actionId].target==='self' || struck)) casts[cmd.actionId]++;
        if (cmd.actionId==='bulwark-discharge' && spent) successfulDischarges++;
        if (cmd.actionId==='thawhammer' && shattered) successfulShatters++;
        if (!firstDrop && state.players.some(p=>!p.alive)) firstDrop=state.round;
      }
      draws+=Number(!state.winnerId);
      rounds.push(state.round);
      drops.push(firstDrop ?? state.round);
      fewestDistinctOffers=Math.min(fewestDistinctOffers,distinct.size);
    }
  }
  return {size,rulesEdition,pool:unlocks.length?'licensed':'starter',matches:rounds.length,rounds:summary(rounds),
    firstElimination:summary(drops),draws,fewestDistinctOffers,
    ...(rulesEdition>=4 ? {offered,picked,casts,paid,successfulDischarges,successfulShatters} : {})};
}
for(const size of [2,4,8]) {
  const cohorts=Number(compare)===Number(candidate) ? [] : [[Number(compare),[]]];
  for(const [edition,unlocks] of [...cohorts,[Number(candidate),[]],[Number(candidate),licenses]])
    console.log(JSON.stringify(cohort(size,edition,unlocks)));
}
