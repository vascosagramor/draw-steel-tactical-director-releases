// Draw Steel 1.2.3 adapter. Explicit prepared-field reads; no live roll execution.
// Supported shape based on upstream 1.2.3 base-actor, ability and power-roll-effect models.
// Capture data only; pure evaluation below. Unknown fields stay unknown.
import {powerDistribution,checkPotency,conditionRollModifiers,resolveDamage,applyDamageToStamina,checkTurnBudget} from './rules.mjs';
const finite=Number.isFinite, own=(o,k)=>Object.prototype.hasOwnProperty.call(o??{},k);
const list=x=>Array.isArray(x)?x:x instanceof Set||typeof x?.values==='function'?[...x.values()]:null;
const entries=x=>list(x)??(x&&typeof x==='object'?Object.values(x):null);
const number=x=>finite(x)?x:null;
const formula=x=>typeof x==='string'||finite(x)?x:null;
const types=['acid','cold','corruption','fire','holy','lightning','poison','psychic','sonic'];
const chars=['might','agility','reason','intuition','presence'];
const round=x=>Math.round(x*100)/100;
export const INTEGRATION_SCHEMA='draw-steel-1.2.3-prepared-v1';
function damageMap(obj,keys,immunity=false){
  if(!obj)return null;
  return Object.fromEntries(keys.map(k=>{
    const v=obj[k];return [k,immunity&&v===Infinity?'all':finite(v)&&v>=0?v:null];
  }));
}
export function capturePreparedActor(actor){
  const s=actor.system??{},sources={};
  for(const id of ['frightened','grabbed','taunted'])sources[id]=list(s.statuses?.[id]?.sources);
  return {schema:INTEGRATION_SCHEMA,uuid:actor.uuid??null,
    speed:number(s.movement?.value),rawSpeed:number(actor._source?.system?.movement?.value),
    targetModifiers:{edges:number(s.combat?.targetModifiers?.edges),banes:number(s.combat?.targetModifiers?.banes)},
    damage:{immunities:damageMap(s.damage?.immunities,['all','untyped',...types],true),weaknesses:damageMap(s.damage?.weaknesses,['all',...types])},
    conditionSources:sources,conditionImmunities:list(s.statuses?.immunities),
    restrictions:{types:list(s.restrictions?.type),dsids:list(s.restrictions?.dsid)}};
}
function tierData(t,type){
  if(!t)return null;
  const out={value:formula(t.value),potency:{characteristic:t.potency?.characteristic??null,value:formula(t.potency?.value)}};
  if(type==='damage'){out.types=list(t.types);out.ignoredImmunities=list(t.ignoredImmunities);}
  if(type==='applied'){out.display=typeof t.display==='string'?t.display:null;out.effects=t.effects?Object.entries(t.effects).map(([id,e])=>({id,condition:e.condition??null,end:e.end??null,properties:list(e.properties)})):null;}
  return out;
}
export function capturePreparedAbility(item){
  const s=item.system??{},p=s.power??{},r=p.roll??{},rd={};
  // Only capture numeric roll-data references we explicitly support. Never eval arbitrary formula.
  try{const d=item.getRollData?.();rd.chr=number(d?.chr);for(const k of ['weak','average','strong'])rd['potency.'+k]=number(d?.potency?.[k]);}catch{}
  const effects=entries(p.effects)?.map(e=>{
    const type=e.type??e.constructor?.TYPE??null;
    return {type,tiers:[1,2,3].map(n=>tierData(e[type]?.['tier'+n],type))};
  })??null;
  return {schema:INTEGRATION_SCHEMA,roll:{enabled:r.enabled??null,reactive:r.reactive??null,formula:formula(r.formula),characteristic:number(p.characteristic?.value),edges:number(r.edges),banes:number(r.banes),criticalThreshold:number(r.criticalThreshold),dice:{number:number(r.dice?.number),faces:number(r.dice?.faces),mode:r.dice?.mode??null}},rollData:rd,effects};
}
// Deliberately restricted arithmetic. No execution, randomness, property traversal or JS.
export function numericFormula(value,refs={}){
  if(finite(value))return value;
  if(typeof value!=='string'||!value.trim())return null;
  const s=value.trim(),m=s.match(/^([+-]?\d+(?:\.\d+)?|@[a-zA-Z.]+)(?:\s*([+-])\s*(\d+(?:\.\d+)?|@[a-zA-Z.]+))?$/);
  if(!m)return null;
  const read=x=>x.startsWith('@')?(own(refs,x.slice(1))?number(refs[x.slice(1)]):null):Number(x);
  const a=read(m[1]),b=m[3]?read(m[3]):0;
  return a===null||b===null?null:a+(m[2]==='-'?-b:b);
}
function relation(affected,source,id){
  const sources=affected?.prepared?.conditionSources?.[id],uuid=source?.prepared?.uuid;
  return Array.isArray(sources)&&sources.length&&typeof uuid==='string'?sources.includes(uuid):null;
}
export function pairModifiers(attacker,target,ability,extraEdge=0,extraBane=0){
  const r=ability.prepared?.roll,t=target.prepared?.targetModifiers;
  if(![r?.edges,r?.banes,t?.edges,t?.banes,extraEdge,extraBane].every(finite))return null;
  const a=attacker.status??[],b=target.status??[];
  const c=conditionRollModifiers({attacker:a,target:b,strike:ability.keywords?.includes('strike')===true,melee:ability.distance?.type==='melee',
    targetsFearSource:relation(attacker,target,'frightened'),fearSourceIsAttacker:relation(target,attacker,'frightened'),
    targetsGrabSource:relation(attacker,target,'grabbed'),targetsTauntSource:relation(attacker,target,'taunted'),tauntSourceInLineOfEffect:null});
  const knownStatuses=new Set(['bleeding','dazed','frightened','grabbed','prone','restrained','slowed','taunted','weakened','unconscious','dead','winded','dying','surprised']);
  const unknown=[...c.unknown,...[...new Set([...a,...b])].filter(s=>!knownStatuses.has(s)).map(s=>'status:'+s)];
  // Negative prepared modifiers require separate normalization; don't silently clamp them.
  if([r.edges,r.banes,t.edges,t.banes,extraEdge,extraBane].some(x=>!Number.isInteger(x)||x<0))return null;
  // The system adds these conditions at roll time, not in the prepared roll counters.
  return {edges:r.edges+t.edges+c.edges+extraEdge+(b.includes('surprised')?1:0),banes:r.banes+t.banes+c.banes+extraBane,unknown,complete:unknown.length===0,source:'prepared ability + prepared target counters + pair conditions; explicit spatial modifiers when available'};
}
function potency(t,ability,target){
  const p=t?.potency;
  if(p?.characteristic==='none')return {status:'applies',threshold:null};
  if(!chars.includes(p?.characteristic))return {status:'unknown'};
  const threshold=numericFormula(p.value,ability.prepared.rollData);
  return checkPotency({threshold,targetScore:target.characteristics?.[p.characteristic]});
}
function modifiersForDamage(target,type,ignored){
  const d=target.prepared?.damage;
  if(!d||!Array.isArray(ignored)||!ignored.every(x=>x==='all'||x==='untyped'||types.includes(x)))return null;
  const w=[d.weaknesses?.all,...(type==='untyped'?[]:[d.weaknesses?.[type]])];
  const i=ignored.includes('all')?[]:['all',type].filter(k=>!ignored.includes(k)).map(k=>d.immunities?.[k]);
  if(!w.every(v=>finite(v)&&v>=0)||!i.every(v=>v==='all'||finite(v)&&v>=0))return null;
  return {weaknesses:w,immunities:i};
}
/** Single structured damage component only for net estimate; no claim about complete ability effects. */
export function evaluatePreparedAttack(attacker,target,ability,extraEdge=0,extraBane=0){
  if([attacker.prepared,target.prepared,ability.prepared].some(x=>x?.schema!==INTEGRATION_SCHEMA))return null;
  const p=ability.prepared,r=p.roll;
  if(r.enabled!==true||r.reactive!==false||r.formula!=='@chr'||!finite(r.characteristic)||r.dice.number!==2||r.dice.faces!==10||
    (r.dice.mode!=null&&!['','kh','kl','normal','standard'].includes(r.dice.mode))||!Array.isArray(p.effects))return null;
  const mods=pairModifiers(attacker,target,ability,extraEdge,extraBane);if(!mods)return null;
  const probabilities=powerDistribution({modifier:r.characteristic,edges:mods.edges,banes:mods.banes,mainAbility:ability.action==='main'});
  if(!probabilities)return null;
  const damage=p.effects.filter(e=>e.type==='damage'),applied=p.effects.filter(e=>e.type==='applied'),unknown=[...mods.unknown];
  if(r.criticalThreshold!==19)unknown.push('nonstandard-critical-threshold');
  if(p.effects.some(e=>!['damage','applied'].includes(e.type)))unknown.push('unsupported-power-effect');
  if(damage.length!==1)unknown.push('multiple-or-no-damage-components');
  const branches=[];
  for(let i=0;i<3;i++){
    let gross=0,net=null,transition=null,damageKnown=damage.length>0;
    for(const effect of damage){
      const t=effect.tiers[i],gate=potency(t,ability,target),v=numericFormula(t?.value,p.rollData);
      if(v===null||gate.status==='unknown'){damageKnown=false;break;}
      gross+=gate.status==='resisted'?0:Math.max(0,v);
    }
    if(damageKnown&&damage.length===1){
      const t=damage[0].tiers[i],ts=t?.types,dt=Array.isArray(ts)&&ts.length<=1?(ts[0]??'untyped'):null;
      const dm=dt&&(dt==='untyped'||types.includes(dt))?modifiersForDamage(target,dt,t.ignoredImmunities):null;
      if(gross===0)net=0;
      else if(dm)net=resolveDamage({damage:gross,...dm})?.net??null;
      if(net!==null)transition=applyDamageToStamina({stamina:target.stamina,temporary:target.temporary,damage:net});
      if(net===null)unknown.push('damage-type-or-immunity-unresolved');
    }
    const effects=applied.map(e=>{const t=e.tiers[i],gate=potency(t,ability,target);return {display:t?.display??null,gate:gate.status,threshold:gate.threshold??null,characteristic:t?.potency?.characteristic??null,effects:t?.effects??null};});
    if(effects.some(e=>e.gate==='unknown'))unknown.push('potency-unresolved');
    branches.push({tier:i+1,probability:probabilities.tiers[i],gross:damageKnown?gross:null,net,transition,effects});
  }
  const expectation=fn=>branches.every(b=>finite(fn(b)))?round(branches.reduce((n,b)=>n+b.probability*fn(b),0)):null;
  const gates=applied.map((_,i)=>{
    const b=branches.map(x=>x.effects[i]);
    return {effectIndex:i,potencyProbability:b.every(e=>e.gate!=='unknown')?round(branches.reduce((n,x)=>n+(x.effects[i].gate==='applies'?x.probability:0),0)):null,
      note:'Probability of passing the potency gate, not guaranteed condition application; effect immunity and other predicates not evaluated.'};
  });
  return {tiers:branches.map(b=>b.gross),probabilities:probabilities.tiers,expected:expectation(b=>b.gross),expectedNet:expectation(b=>b.net),expectedStaminaLoss:expectation(b=>b.transition?.staminaLoss),criticalProbability:r.criticalThreshold===19?probabilities.criticalProbability:null,
    branches,gates,modifiers:mods,unknown:[...new Set(unknown)],scope:'structured, conditional estimate; not full ability resolution'};
}
/** Fresh future activation only. No inference about spent actions from current initiative. */
export function candidateBudget(actor,plan){
  const actions=plan==='in-range'||plan==='charge'?['main']:['move','main'];
  const conditions=actor.status??[];
  const r=checkTurnBudget({organization:actor.organization==='minion'?'minion':'normal',conditions,actions,dying:actor.stamina<=0});
  return {...r,actions,scope:'fresh activation baseline; current turn action history unknown'};
}
