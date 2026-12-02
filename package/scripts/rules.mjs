// Draw Steel v1.01 rules kernel. Pure functions; normalized inputs only.
// No Foundry globals or live mutations. Unknown is not legal.
// Printed source pages: Heroes (H), Monsters (M), supplied errata (E).
export const RULESET = 'draw-steel-1.01';
const finite = Number.isFinite;
const count = v => Number.isInteger(v) && v >= 0;
const known = v => v !== null && v !== undefined;
const verdict = (status,reason,rule) => ({status,reason,rule});
const statuses = v => new Set(Array.isArray(v) ? v : []);
const clamp = (n,lo,hi) => Math.max(lo,Math.min(hi,n));

/** H4–5,75: automatic tiers and critical results are independent. */
export function resolvePowerRoll({dice,modifier=0,edges=0,banes=0,automaticTiers=[],mainAbility=false}={}) {
  if(!Array.isArray(dice)||dice.length!==2||!dice.every(d=>Number.isInteger(d)&&d>=1&&d<=10)||
    !finite(modifier)||!count(edges)||!count(banes)||!Array.isArray(automaticTiers)||
    !automaticTiers.every(t=>[1,2,3].includes(t))||typeof mainAbility!=='boolean')return null;
  const automatic=[...new Set(automaticTiers)],net=Math.min(edges,2)-Math.min(banes,2);
  const natural=dice[0]+dice[1],total=natural+modifier+(Math.abs(net)===1?2*net:0);
  let tier=total<=11?1:total<=16?2:3;
  if(Math.abs(net)===2)tier=clamp(tier+Math.sign(net),1,3);
  if(natural>=19)tier=3;
  if(automatic.length===1)tier=automatic[0];
  return {tier,natural,total,net,automaticTier:automatic.length===1?automatic[0]:null,critical:mainAbility&&natural>=19};
}
export function powerDistribution(options={}) {
  const counts=[0,0,0],criticalByTier=[0,0,0];
  for(let a=1;a<=10;a++)for(let b=1;b<=10;b++){
    const r=resolvePowerRoll({...options,dice:[a,b]});if(!r)return null;
    counts[r.tier-1]++;if(r.critical)criticalByTier[r.tier-1]++;
  }
  return {tiers:counts.map(n=>n/100),criticalByTier:criticalByTier.map(n=>n/100),criticalProbability:criticalByTier.reduce((s,n)=>s+n,0)/100};
}

/** H74–75: equality resists. Caller supplies actual numeric potency. */
export function checkPotency({threshold,targetScore,adjustment=0}={}) {
  if(![threshold,targetScore,adjustment].every(finite))return verdict('unknown','Missing numeric potency or target characteristic','H74–75');
  return {...verdict(targetScore<threshold+adjustment?'applies':'resisted','Strict comparison','H74–75'),threshold:threshold+adjustment,targetScore};
}
/** Only for a resolved single-target expenditure; multi-target/compound effects need separate adjudication. */
export function potencyResourceCost({cost,entirelyPotencyDependent,resisted}={}) {
  if(!count(cost)||typeof entirelyPotencyDependent!=='boolean'||typeof resisted!=='boolean')return null;
  return entirelyPotencyDependent&&resisted?0:cost;
}

/** H278 and H6 rounding. Unconscious/dead are explicit statuses, not inferred from zero alone. */
export function creatureState({actorType,stamina,maxStamina,conditions=[],defeated=false,npcZeroException=false}={}) {
  const s=statuses(conditions);
  const result=(state,canAct,targetable,winded=null)=>({state,canAct,targetable,winded});
  if(s.has('dead'))return result('dead',false,false);
  if(defeated)return result('defeated',false,false);
  const windedValue=finite(maxStamina)&&maxStamina>0?Math.floor(maxStamina/2):null;
  const winded=finite(stamina)&&windedValue!==null?stamina<=windedValue:null;
  if(s.has('unconscious'))return result('unconscious',false,true,winded);
  if(!finite(stamina)||!['hero','npc'].includes(actorType))return result('unknown',null,null,winded);
  if(stamina<=0){
    if(actorType==='npc')return npcZeroException?result('unknown',null,null,winded):result('dead',false,false,winded);
    if(stamina<0&&windedValue===null)return result('unknown',null,null,winded);
    if(stamina<0&&stamina<=-windedValue)return result('dead',false,false,winded);
    return result('dying',true,true,true);
  }
  return result(winded===null?'living':winded?'winded':'healthy',true,true,winded);
}

/** H267,77–78,278; M5,8. Validate baseline turn budget, not ability legality. 
 * Each entry describes a whole action, not a segment of split movement.
 * Extra main actions must already have been granted by a resolved effect/critical.
 */
export function checkTurnBudget({organization='normal',conditions=[],actions=[],extraMain=0,dying=false}={}) {
  if(!Array.isArray(actions)||!Array.isArray(conditions)||!count(extraMain)||!['normal','minion'].includes(organization)||typeof dying!=='boolean')
    return verdict('unknown','Unrecognized budget input','H267/M8');
  const allowed=['main','move','maneuver','defend','catchBreath','standUp','knockback','freeManeuver'];
  if(actions.some(a=>!allowed.includes(a)))return verdict('unknown','Action outside baseline budget','H267');
  const s=statuses(conditions),m=actions.filter(a=>a==='main'||a==='defend').length,
    v=actions.filter(a=>a==='move').length,n=actions.filter(a=>['maneuver','catchBreath','standUp','knockback'].includes(a)).length,
    free=actions.filter(a=>a==='freeManeuver').length;
  if(s.has('dead')||s.has('unconscious'))return actions.length?verdict('illegal','Creature cannot take actions','H278'):verdict('legal','No actions','H278');
  if(actions.includes('catchBreath')&&dying)return verdict('illegal','Dying creature cannot Catch Breath in combat','H278');
  if(actions.includes('standUp')&&s.has('restrained'))return verdict('illegal','Restrained creature cannot Stand Up','H78');
  if(actions.includes('knockback')&&s.has('grabbed'))return verdict('illegal','Grabbed creature cannot Knockback','H77');
  if(actions.includes('defend')&&m>1)return verdict('illegal','Defend excludes other main actions absent specific override','M5');
  if(s.has('dazed')){
    if(free||m+v+n>1+extraMain||v+n>1||m>1+extraMain||Math.max(0,m-extraMain)+v+n>1)
      return verdict('illegal','Dazed limits baseline to one action and blocks free maneuvers','H77');
    return verdict('legal','Within dazed baseline and explicitly granted extra main actions','H77/H75');
  }
  if(organization==='minion'){
    if(free)return verdict('unknown','Free maneuver for minion needs adjudication','M8');
    if(Math.max(0,m-extraMain)+n>1||v>2||Math.max(0,m-extraMain)+n+v>2)
      return verdict('illegal','Minion baseline is move + main, move + maneuver, or two moves','M8');
  }else{
    // One native main, move and maneuver; the native main can convert once.
    const baseMain=Math.max(0,m-extraMain);
    if(baseMain>1||Math.max(0,v-1)+Math.max(0,n-1)>1-baseMain)
      return verdict('illegal','Exceeds baseline or attempts two main-action conversions','H267');
  }
  return verdict('legal','Within baseline action budget only','H267/M8');
}
/** H267,77,278: trigger occurrence must be confirmed independently. */
export function checkTriggeredAction({free=false,usedThisRound=false,triggerOccurred,conditions=[]}={}) {
  const s=statuses(conditions);
  if(s.has('dazed')||s.has('unconscious')||s.has('dead'))return verdict('illegal','Condition prevents triggered actions','H77/H278');
  if(!free&&usedThisRound)return verdict('illegal','Regular triggered action already spent','H267');
  if(typeof triggerOccurred!=='boolean')return verdict('unknown','Trigger occurrence unknown','H267');
  return verdict(triggerOccurred?'legal':'illegal',triggerOccurred?'Trigger confirmed':'Trigger not met','H267');
}

/** H77–78,278. Supply BASE speed, not already prepared speed. */
export function movementRestrictions({baseSpeed,conditions=[]}={}) {
  if(!finite(baseSpeed)||baseSpeed<0||!Array.isArray(conditions))return null;
  const s=statuses(conditions),immobile=['grabbed','restrained','unconscious','dead'].some(x=>s.has(x));
  return {speed:immobile?0:s.has('slowed')?Math.min(baseSpeed,2):baseSpeed,
    canShift:!immobile&&!s.has('slowed'),crawlCost:s.has('prone')||s.has('unconscious')?2:1,
    canClimbJumpSwimFly:!immobile&&!s.has('prone'),
    forcedMovement:s.has('restrained')?'blocked':s.has('grabbed')?'grab-source-only':s.has('dead')?'unknown':'normal',
    requiresFearSourceCheck:s.has('frightened')};
}

/** H77–78,278. Additional condition modifiers only, not total roll modifiers.
 * Source context is explicit; a null predicate is unresolved, not false.
 */
export function conditionRollModifiers({attacker=[],target=[],strike=false,melee=false,targetsFearSource=null,fearSourceIsAttacker=null,targetsGrabSource=null,targetsTauntSource=null,tauntSourceInLineOfEffect=null}={}) {
  const a=statuses(attacker),t=statuses(target),unknown=[];
  let edges=0,banes=0;
  if(a.has('weakened'))banes++;
  if(a.has('restrained'))banes++;
  if(a.has('prone')&&strike)banes++;
  if(t.has('restrained'))edges++;
  if(t.has('prone')&&melee)edges++;
  if(t.has('unconscious'))edges+=2;
  if(a.has('frightened')){if(targetsFearSource===true)banes++;else if(targetsFearSource!==false)unknown.push('fear-source');}
  if(t.has('frightened')){if(fearSourceIsAttacker===true)edges++;else if(fearSourceIsAttacker!==false)unknown.push('target-fear-source');}
  if(a.has('grabbed')){if(targetsGrabSource===false)banes++;else if(targetsGrabSource!==true)unknown.push('grab-source');}
  if(a.has('taunted')&&targetsTauntSource!==true&&tauntSourceInLineOfEffect!==false){
    if(targetsTauntSource===false&&tauntSourceInLineOfEffect===true)banes+=2;
    else unknown.push('taunt-source-or-line-of-effect');
  }
  return {edges,banes,complete:unknown.length===0,unknown};
}
/** H77: unavoidable loss after resolution, at most once per action. */
export function bleedingLoss({bleeding,level,actionType,rollCharacteristic=null,alreadyApplied=false,die}={}) {
  if(bleeding===false||alreadyApplied===true)return 0;
  if(bleeding!==true||!known(actionType))return null;
  const qualifies=['main','triggered'].includes(actionType)||['might','agility'].includes(rollCharacteristic);
  if(!qualifies)return 0;
  if(!count(level)||!Number.isInteger(die)||die<1||die>6)return null;
  return die+level;
}
export function saveEnds(die) {return Number.isInteger(die)&&die>=1&&die<=10?die>=6:null;}

/** H277–278. Caller supplies only matching, applicable numeric values or 'all'
 * and damage after other modifiers. Arrays must be explicit, even if empty.
 * Separate damage types, triggered reactions and special multipliers are upstream concerns.
 */
export function resolveDamage({damage,weaknesses,immunities}={}) {
  if(!finite(damage)||damage<0||!Array.isArray(weaknesses)||!Array.isArray(immunities)||
    !weaknesses.every(count)||!immunities.every(x=>x==='all'||count(x)))return null;
  const weakness=Math.max(0,...weaknesses),immunity=immunities.includes('all')?'all':Math.max(0,...immunities);
  return {damage,weakness,immunity,net:immunity==='all'?0:Math.max(0,damage+weakness-immunity)};
}
export function applyDamageToStamina({stamina,temporary,damage}={}) {
  if(!finite(stamina)||!finite(temporary)||temporary<0||!finite(damage)||damage<0)return null;
  const absorbed=Math.min(temporary,damage);
  return {stamina:stamina-(damage-absorbed),temporary:temporary-absorbed,absorbed,staminaLoss:damage-absorbed};
}
export function grantTemporaryStamina(current,grant) {return [current,grant].every(v=>finite(v)&&v>=0)?Math.max(current,grant):null;}
