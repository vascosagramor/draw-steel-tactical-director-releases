// Conditional turn-plan preview. H267/274/275, M4/160/163.
// Explicit handlers for official goblin features, not general text interpretation.
import {checkTurnBudget,resolveDamage,applyDamageToStamina} from './rules.mjs';
import {remainingBudget} from './turn-state.mjs';
import {evaluatePreparedAttack} from './integration.mjs';
const finite=Number.isFinite;
const dist=(a,b)=>a.cells?.length&&b.cells?.length?Math.min(...a.cells.flatMap(p=>b.cells.map(q=>Math.max(Math.abs(p.i-q.i),Math.abs(p.j-q.j))))):Infinity;
const same=(a,b)=>a.elevation===b.elevation&&(a.levelId??null)===(b.levelId??null);
const ds=(t,id)=>t.actor.abilities?.find(a=>a.dsid===id&&a.rawSystem?.source?.book==='Monsters');
const restriction=(t,action,id)=>t.actor.prepared?.restrictions?.types?.includes(action)||t.actor.prepared?.restrictions?.dsids?.includes(id);
const status=t=>t.actor.status??[];
const budget=(t,actions)=>checkTurnBudget({organization:t.actor.organization==='minion'?'minion':'normal',conditions:status(t),actions});
const step=(name,action,cost=0,detail='')=>({name,action,cost,detail});
const canMove=t=>finite(t.actor.speed)&&t.actor.speed>0&&!restriction(t,'move','advance');
const goblin=t=>t.actor.rawSystem?.monster?.keywords?.includes('goblin')===true;
function freeStrike(t,h){
  const a=t.actor,d=h.actor.prepared?.damage,raw=a.rawSystem?.monster?.freeStrikeType;
  if(!finite(a.freeStrike)||!d||typeof raw!=='string')return {gross:a.freeStrike??null,net:null,stamina:null};
  const type=raw||'untyped',weak=[d.weaknesses?.all,...(type==='untyped'?[]:[d.weaknesses?.[type]])],imm=[d.immunities?.all,d.immunities?.[type]];
  const net=resolveDamage({damage:a.freeStrike,weaknesses:weak,immunities:imm})?.net??null;
  return {gross:a.freeStrike,net,stamina:net===null?null:applyDamageToStamina({stamina:h.actor.stamina,temporary:h.actor.temporary,damage:net})?.staminaLoss??null};
}
function route(spatial,t,h,a){try{return spatial?.plan(t,h,a)??null;}catch{return null;}}
function attackSteps(p,name,h){
  return [...(p.advanceCost>0?[step('Advance','Move Action',0,p.advanceCost+' squares de custo')]:[]),step(name,'Main Action',0,h.name+(p.chargeCost>0?' · Charge '+p.chargeCost:''))];
}
export function planTurn({actor:t,allies,heroes,members,pool,spatial,active,turn=null,modeObserved=false,hasAttack}){
  if(!spatial||t.actorType!=='npc'||members.get(t.id)?.groupId||status(t).includes('surprised'))return [];
  const out=[],baseNotes=['Prévia de turno completo; confirmar ações restantes, timing, reações, cobertura, terreno e regras específicas.'];
  const emit=(id,title,steps,actions,extra={})=>{
    const b=turn?remainingBudget(t,turn,actions):budget(t,actions),cost=steps.reduce((n,s)=>n+s.cost,0);
    if(b.status!=='legal'||(cost>0&&(!finite(pool)||cost>pool)))return;
    out.push({id,actorId:t.id,actor:t.name,role:t.actor.role,scope:active?'active-preview':'future',title,steps,cost,remaining:finite(pool)?pool-cost:null,budget:b,legality:'conditional',beneficiaries:[],directDamage:null,notes:[...baseNotes],...extra});
  };
  const reck=ds(t,'get-reckless'),mode=ds(t,'goblin-mode'),sword=ds(t,'swordplay');
  const affected=reck?.action==='maneuver'&&reck.distance?.type==='burst'&&reck.target?.type==='ally'&&!restriction(t,'maneuver',reck.dsid)?allies.filter(a=>a.id!==t.id&&!a.hidden&&same(t,a)&&dist(t,a)<=Number(reck.distance.primary)&&spatial.hasCurrentLineOfEffect?.(t,a)===true):[];
  const benefits=affected.map(a=>({id:a.id,name:a.name,remainingActivation:(members.get(a.id)?.initiative??0)>0&&!members.get(a.id)?.active}));
  const optional=reck?.effects?.find(e=>e.type==='spend')?.raw?.resource?.value;
  const buff=(paid)=>step('Get Reckless!','Maneuver',paid?optional:0,paid?'Edge nos strikes dos aliados, sem Edge contra eles.':'Edge nos strikes dos aliados; strikes contra eles também recebem Edge.');
  const noteBuff='Até o início do próximo turno do Underboss; ativações restantes são apenas um indicador de benefício. Efeito não aplicado automaticamente.';
  const canBuff=t.actor.organization!=='minion'&&benefits.length>0&&budget(t,['maneuver']).status==='legal'&&(!turn||remainingBudget(t,turn,['maneuver']).status==='legal');
  const paid=optional===2&&finite(pool)&&pool>=2;
  // A hypothetical speed boost is only evaluated for a known goblin with no conflicting
  // speed condition and no active effects (which might already contain the bonus).
  const canBoost=!modeObserved&&canBuff&&goblin(t)&&mode?.category==='maliceAncestry'&&mode.resource===3&&sword?.action==='main'&&canMove(t)&&!restriction(t,'main',sword.dsid)&&!status(t).some(x=>['slowed','grabbed','restrained','prone'].includes(x))&&!(t.actor.activeEffects??[]).some(e=>!e.disabled&&!e.isSuppressed)&&finite(pool)&&pool>=3;
  if(canBoost){
    const boosted={...t,actor:{...t.actor,speed:t.actor.speed+2}};
    for(const h of [...heroes].sort((a,b)=>dist(t,a)-dist(t,b))){
      if(!same(t,h)||dist(t,h)-Number(sword.distance.primary)>boosted.actor.speed)continue;
      const p=route(spatial,boosted,h,sword);
      if(p?.status!=='path-found'||p.kind!=='advance'||p.advanceCost<=t.actor.speed)continue;
      const e=evaluatePreparedAttack(t.actor,h.actor,sword);
      const safe=paid&&pool>=5;
      emit('boost-sword-'+h.id,'Suporte ofensivo + Goblin Mode',[step('Goblin Mode','Malice Feature',3,'+2 Speed aos goblins até o fim da rodada; confirmar início do turno e não duplicar efeito.'),buff(safe),...attackSteps(p,'Swordplay',h)],['maneuver','move','main'],{beneficiaries:benefits,directDamage:e?.expectedNet??null,spatial:p,target:h.name,targetId:h.id,notes:[...baseNotes,noteBuff,'Speed simulada '+boosted.actor.speed+'; não altera o token. Swordplay pode conceder Free Strike a um aliado adjacente ao alvo; não incluído no dano.']});
      break;
    }
  }
  // Baseline melee Free Strike charge, even without a Charge-keyword signature.
  // Only generate fallback for actors without a supported direct attack, or the support handler.
  if((!hasAttack||canBuff)&&canMove(t)&&!restriction(t,'main','charge')&&!restriction(t,'main','melee-free-strike')&&finite(t.actor.freeStrike)&&!status(t).includes('prone')){
    const reach=Math.max(1,...(t.actor.abilities??[]).filter(a=>a.category==='signature'&&a.distance?.type==='melee'&&finite(Number(a.distance.primary))).map(a=>Number(a.distance.primary)));
    const a={distance:{type:'melee',primary:reach},keywords:['charge','strike'],chargeOnly:true};
    for(const h of [...heroes].sort((a,b)=>dist(t,a)-dist(t,b))){
      if(!same(t,h)||dist(t,h)-reach>2*t.actor.speed)continue;
      const p=route(spatial,t,h,a);
      if(p?.status!=='path-found'||!['charge','advance-charge'].includes(p.kind))continue;
      const actions=p.kind==='charge'?['main']:['move','main'],fs=freeStrike(t,h),withBuff=canBuff&&budget(t,['maneuver',...actions]).status==='legal';
      emit('charge-'+h.id,withBuff?'Suporte + Charge':'Charge com Free Strike',[...(withBuff?[buff(paid)]:[]),...attackSteps(p,'Charge (Melee Free Strike)',h)],withBuff?['maneuver',...actions]:actions,{beneficiaries:withBuff?benefits:[],directDamage:fs.net,rawDamage:fs.gross,spatial:p,target:h.name,targetId:h.id,notes:[...baseNotes,...(t.actor.organization==='minion'?['Minion individual sem squad/captain; conferir ativação e ação conjunta.']:[]),...(withBuff?[noteBuff]:[]),'Free Strike de NPC usa dano fixo, sem Power Roll; Edge não aumenta esse dano.']});
      break;
    }
  }
  if(canBuff){
    if(turn?.events?.length)for(const safe of paid?[true,false]:[false])emit('buff-only-'+safe,safe?'Get Reckless! protegido':'Get Reckless! sem custo',[buff(safe)],['maneuver'],{beneficiaries:benefits,directDamage:0,notes:[...baseNotes,noteBuff]});
    const h=[...heroes].filter(h=>same(t,h)).sort((a,b)=>dist(t,a)-dist(t,b))[0];
    let p=null;try{if(h&&canMove(t))p=spatial.approach?.(t,h);}catch{}
    const advance=p&&budget(t,['maneuver','move']).status==='legal';
    const defend=!restriction(t,'main','defend')&&budget(t,['maneuver',...(advance?['move']:[]),'defend']).status==='legal';
    for(const safe of paid?[true,false]:[false]){
      emit('buff-'+safe,safe?'Suporte protegido':'Suporte sem gastar Malice',[buff(safe),...(advance?[step('Advance','Move Action',0,p.cost+' squares de custo · destino ('+p.destination.i+', '+p.destination.j+')')]:[]),...(defend?[step('Defend','Main Action',0,'Double Bane contra habilidades; confirmar que não há alvo Taunted pela criatura.')]:[])],['maneuver',...(advance?['move']:[]),...(defend?['defend']:[])],{beneficiaries:benefits,directDamage:0,spatial:advance?{status:'path-found',destination:p.destination,advancePath:p.path,totalCost:p.cost}:null,notes:[...baseNotes,noteBuff,'Não pressupõe que o buff afete o próprio Underboss.']});
    }
  }else if(!hasAttack){
    const h=[...heroes].filter(h=>same(t,h)).sort((a,b)=>dist(t,a)-dist(t,b))[0];let p=null;
    try{if(h&&canMove(t))p=spatial.approach?.(t,h);}catch{}
    const actions=p?['move']:[],defend=t.actor.organization!=='minion'&&!restriction(t,'main','defend')&&budget(t,[...actions,'defend']).status==='legal';
    if(turn?.events?.length){
      if(p)emit('move-only','Advance restante',[step('Advance','Move Action',0,p.cost+' squares de custo · destino ('+p.destination.i+', '+p.destination.j+')')],['move'],{directDamage:0,spatial:{status:'path-found',destination:p.destination,advancePath:p.path,totalCost:p.cost}});
      if(t.actor.organization!=='minion'&&!restriction(t,'main','defend'))emit('defend-only','Defend',[step('Defend','Main Action',0,'Confirmar condições de Defend.')],['defend'],{directDamage:0});
    }
    if(p||defend)emit('reposition',p&&defend?'Reposicionar / defender':p?'Reposicionar':'Defend',[...(p?[step('Advance','Move Action',0,p.cost+' squares de custo · destino ('+p.destination.i+', '+p.destination.j+')')]:[]),...(defend?[step('Defend','Main Action',0,'Confirmar condições de Defend.')]:[])],[...actions,...(defend?['defend']:[])],{directDamage:0,target:h?.name,targetId:h?.id,spatial:p?{status:'path-found',destination:p.destination,advancePath:p.path,totalCost:p.cost,distanceAtAttack:p.distance}:null,notes:[...baseNotes,'Aproximação sem garantir ataque posterior; escolha de destino não otimiza cobertura ou flanking.']});
  }
  return out;
}
