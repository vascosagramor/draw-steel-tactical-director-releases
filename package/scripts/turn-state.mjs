// GM-local activation ledger and immutable selected plan. No Foundry documents mutated.
// A chat card is evidence of an ability invocation, not proof of action completion.
import {checkTurnBudget} from './rules.mjs';
const copy=x=>JSON.parse(JSON.stringify(x));
const finite=Number.isFinite;
const slots=new Set(['main','move','maneuver','defend','triggered','malice','extra-main','free']);
const countable=new Set(['main','move','maneuver','defend']);
export function activationIdentity(r){
  const c=r.combat;
  if(!c?.started||r.defaultInitiativeMode!==true||!r.scene?.id||c.turn==null)return null;
  const ms=(c.combatants??[]).filter(m=>m.id===c.current?.combatantId||m.active===true);
  if(ms.length!==1||ms[0].groupId||ms[0].defeated||!ms[0].tokenId)return null;
  const t=r.tokens?.find(t=>t.id===ms[0].tokenId);
  if(t?.side!=='enemy'||t.hidden||t.actorType!=='npc')return null;
  return {key:JSON.stringify([r.scene.id,c.id,c.round,c.turn,ms[0].id,t.id]),actorId:t.id,name:t.name,round:c.round};
}
export function consumedActions(s){return (s?.events??[]).filter(e=>countable.has(e.slot)).map(e=>e.slot);}
export function extraMain(s){return (s?.events??[]).filter(e=>e.slot==='extra-main').length;}
export function remainingBudget(t,s,actions=[]){
  return checkTurnBudget({organization:t.actor.organization==='minion'?'minion':'normal',conditions:t.actor.status??[],actions:[...consumedActions(s),...actions],extraMain:extraMain(s),dying:false});
}
export function stepSlot(s){
  if(s.action==='Main Action')return s.name==='Defend'?'defend':'main';
  if(s.action==='Move Action')return 'move';
  if(s.action==='Maneuver')return 'maneuver';
  if(s.action==='Malice Feature')return 'malice';
  return null;
}
export function candidateActions(c){return c.plan==='advance'||c.plan==='advance-charge'?['move','main']:['main'];}
export function optionKey(p,type){
  return JSON.stringify(type==='plan'?['plan',p.actorId,p.id]:['attack',p.actorId,p.abilityId,p.targetId,p.plan]);
}
function fromCandidate(c){
  const p=c.spatial,route=p?.status==='path-found'?p:null;
  const steps=[];
  if(candidateActions(c).includes('move'))steps.push({name:'Advance',action:'Move Action',cost:0,detail:route?route.advanceCost+' squares de custo; destino '+coord(route.advancePath?.at(-1)):'Caminho/custo a confirmar.'});
  const charge=c.plan==='charge'||c.plan==='advance-charge';
  steps.push({name:charge?'Charge + '+c.ability:c.ability,abilityName:c.ability,abilityId:c.abilityId,action:'Main Action',cost:c.cost??0,detail:'Alvo: '+c.target+(charge&&route?' · Charge '+route.chargeCost+' squares':'')});
  return {id:optionKey(c,'attack'),actorId:c.actorId,actor:c.actor,role:c.role,title:c.ability+' → '+c.target,steps,target:c.target,targetId:c.targetId,directDamage:c.estimate?.expectedNet??null,spatial:route,notes:c.notes??[],beneficiaries:[],cost:c.cost??0};
}
const coord=p=>p?'('+p.i+', '+p.j+')':'—';
const at=t=>t?.cells?.length?t.cells.map(p=>p.i+','+p.j).sort().join(';'):null;
const distance=(a,b)=>a?.cells?.length&&b?.cells?.length?Math.min(...a.cells.flatMap(p=>b.cells.map(q=>Math.max(Math.abs(p.i-q.i),Math.abs(p.j-q.j))))):null;
export function planForChoice(report,choice){
  const a=report.advisor??{};
  const plan=a.activePlans?.find(p=>optionKey(p,'plan')===choice);
  const candidate=a.activeCandidates?.find(c=>optionKey(c,'attack')===choice);
  if(!plan&&!candidate)return null;
  const p=copy(plan??fromCandidate(candidate));
  if(!p.steps?.length||p.steps.some(s=>!stepSlot(s)||!finite(s.cost)||s.cost<0))return null;
  const t=report.tokens.find(t=>t.id===p.actorId);
  if(!t)return null;
  const targetMatches=report.tokens.filter(t=>t.name===p.target);
  if(!p.targetId&&targetMatches.length===1)p.targetId=targetMatches[0].id;
  const target=report.tokens.find(t=>t.id===p.targetId);
  p.initialPosition=at(t);p.initialTargetPosition=at(target);p.initialSpeed=t.actor.speed;
  p.initialStatus=[...(t.actor.status??[])].sort();
  p.initialMalice=report.malice?.value??null;
  const members=new Set((report.combat?.combatants??[]).map(m=>m.tokenId));
  p.verificationSpec={squareGrid:report.scene?.grid?.isSquare??null,speedTargets:report.tokens.filter(o=>members.has(o.id)&&o.actor?.rawSystem?.monster?.keywords?.includes('goblin')).map(o=>({id:o.id,name:o.name,base:o.actor.speed}))};
  p.steps=p.steps.map((s,index)=>({...s,index,slot:stepSlot(s)}));
  return p;
}
export function planAllowed(t,s,p){
  if(!p?.steps?.length||p.steps.some(x=>!stepSlot(x)))return false;
  if(s?.timing==='closed'&&p.steps.some(x=>stepSlot(x)==='malice'))return false;
  return remainingBudget(t,s,p.steps.map(stepSlot).filter(x=>countable.has(x))).status!=='illegal';
}
export class TurnTracker{
  constructor(onEvent=()=>{}){this.state=null;this.serial=0;this.onEvent=onEvent;}
  emit(type,data={}){if(this.state)this.onEvent(type,this.snapshot(),data);}
  sync(report){
    const a=activationIdentity(report);
    if(!a||this.state?.key!==a.key){
      if(this.state)this.emit('ACTIVATION_ENDED',{reason:a?'next-activation':'activation-no-longer-observed',finalState:this.snapshot()});
      this.state=null;
      if(a){this.state={...a,serial:++this.serial,revision:0,baseline:'unknown',timing:'unknown',events:[],observations:[],locked:null,nextLock:0};this.emit('ACTIVATION_STARTED',{baseline:'unknown'});}
    }
    if(!a)return null;
    return this.snapshot();
  }
  snapshot(){return this.state?copy(this.state):null;}
  assert(expected){
    const s=this.state;
    if(!s||!expected||s.key!==expected.key||s.serial!==expected.serial||s.revision!==expected.revision)throw Error('A ativação ou o registro mudou. Confira a tela atualizada.');
    return s;
  }
  change(expected,command,data={}){
    const s=this.assert(expected),l=s.locked;let journal=null;
    const event=(slot,name,extra={})=>{if(!slots.has(slot))throw Error('Tipo de ação inválido.');s.events.push({slot,name,...extra});if(countable.has(slot))s.timing='closed';};
    if(command==='baseline'){
      if(s.events.length||s.baseline==='confirmed'||s.timing==='closed')throw Error('Não é possível reiniciar o orçamento de uma ativação em andamento.');
      s.baseline='confirmed';s.timing='open';journal=['BASELINE_CONFIRMED',{}];
    }else if(command==='close-timing'){s.timing='closed';journal=['MALICE_WINDOW_CLOSED',{}];}
    else if(command==='lock'){
      if(l)throw Error('Já existe um plano fixado.');
      const p=data.plan;
      if(p?.actorId!==s.actorId||!p.steps?.length||!p.steps.every(x=>slots.has(x.slot)))throw Error('Plano incompatível com a ativação.');
      s.locked={id:++s.nextLock,plan:copy(p),cursor:0};journal=['PLAN_SELECTED',{lockId:s.locked.id,plan:copy(p)}];
    }else if(command==='complete'){
      const step=l?.plan.steps[l.cursor];
      if(!step||data.index!==l.cursor)throw Error('Etapa não corresponde à próxima ação do roteiro.');
      event(step.slot,step.name,{lockId:l.id,index:l.cursor,plannedCost:step.cost});l.cursor++;journal=['STEP_CONFIRMED',{lockId:l.id,index:data.index,step:copy(step),cursor:l.cursor,total:l.plan.steps.length}];
    }else if(command==='record'){
      event(data.slot,data.name??data.slot,{manual:true});journal=['ACTION_RECORDED',{event:copy(s.events.at(-1))}];
    }else if(command==='undo'){
      const prev=s.events.pop();
      if(!prev)throw Error('Nenhum registro para desfazer.');
      if(l&&prev.lockId===l.id)l.cursor=prev.index;
      journal=['RECORD_UNDONE',{event:copy(prev),cursor:l?.cursor??null}];
      // Undoing a record is not evidence that the native start-of-turn window reopened.
    }else if(command==='abandon'){
      if(!l)throw Error('Nenhum plano fixado.');
      journal=[l.cursor===l.plan.steps.length?'PLAN_RELEASED':'PLAN_ABANDONED',{lockId:l.id,cursor:l.cursor,total:l.plan.steps.length,title:l.plan.title}];s.locked=null;
    }else throw Error('Comando de turno desconhecido.');
    s.revision++;if(journal)this.emit(...journal);
    if(command==='complete'&&l.cursor===l.plan.steps.length)this.emit('PLAN_COMPLETED',{lockId:l.id,title:l.plan.title,total:l.plan.steps.length});
    return this.snapshot();
  }
  observe({id,name,abilityId,slot}){
    const s=this.state;
    if(!s||!id||s.observations.some(x=>x.id===id))return;
    s.observations.push({id,name,abilityId,slot});s.observations=s.observations.slice(-20);
    this.emit('ABILITY_OBSERVED',{id,name,abilityId,slot,confirmed:false});
    // Do not mark actions spent solely because a chat message was created.
  }
}
export function lockedChecks(report,s){
  const l=s?.locked;
  if(!l)return null;
  const p=l.plan,t=report.tokens.find(t=>t.id===s.actorId),target=report.tokens.find(t=>t.id===p.targetId);
  const pending=p.steps.slice(l.cursor),messages=[];
  const remainingCost=pending.reduce((n,x)=>n+x.cost,0),pool=report.malice?.value;
  if(!t||!t.actor)return {pendingCost:remainingCost,messages:['Criatura não encontrada. Não execute o roteiro.']};
  if(pending.length){
    if(t.actorType==='npc'&&finite(t.actor.stamina)&&t.actor.stamina<=0||t.actor.status?.some(x=>['dead','unconscious'].includes(x)))messages.push('Criatura possivelmente incapacitada; não execute ações sem verificar.');
    if(remainingCost>0&&(!finite(pool)||pool<remainingCost))messages.push('Malice atual não cobre as etapas pendentes. Se o gasto já ocorreu, confirme a etapa executada; caso contrário, replaneje.');
    if(s.timing==='closed'&&pending.some(x=>x.slot==='malice'))messages.push('Janela de Malice de início de turno marcada como encerrada.');
    if(remainingBudget(t,s,pending.map(x=>x.slot).filter(x=>countable.has(x))).status==='illegal')messages.push('As ações registradas/condições atuais conflitam com o orçamento do roteiro.');
    if(JSON.stringify([...(t.actor.status??[])].sort())!==JSON.stringify(p.initialStatus))messages.push('Condições da criatura mudaram desde a escolha; confirme a legalidade das etapas restantes.');
    // Expected movement can change speed through Goblin Mode. Show difference, never add speed twice.
    const expectedSpeed=p.initialSpeed+(p.steps.slice(0,l.cursor).some(x=>x.name==='Goblin Mode')?2:0);
    if(t.actor.speed!==p.initialSpeed&&t.actor.speed!==expectedSpeed)messages.push('Speed mudou desde a escolha. Confira custos do caminho pendente.');
    const next=pending[0],advanceDone=p.steps.slice(0,l.cursor).some(x=>x.slot==='move');
    const plannedPosition=advanceDone?p.spatial?.advancePath?.at(-1):null;
    if(plannedPosition&&at(t)!==plannedPosition.i+','+plannedPosition.j&&!(next.name.includes('Charge')&&p.spatial?.chargePath?.some(q=>at(t)===q.i+','+q.j)))messages.push('Posição atual diverge do destino original do Advance.');
    else if(!advanceDone&&at(t)!==p.initialPosition&&!(next.slot==='move'&&p.spatial?.advancePath?.some(q=>at(t)===q.i+','+q.j))&&!(next.name.includes('Charge')&&p.spatial?.chargePath?.some(q=>at(t)===q.i+','+q.j)))messages.push('Posição atual mudou. Pode ser movimento já realizado; confirme a etapa ou revise o caminho.');
    if(p.targetId&&(!target||target.hidden||target.side!=='hero'||report.combat?.combatants?.find(x=>x.tokenId===p.targetId)?.defeated||target.actor?.status?.includes('dead')))messages.push('Alvo original ausente, oculto, derrotado ou mudou de lado. Reavalie antes de atacar.');
    else if(target&&at(target)!==p.initialTargetPosition)messages.push('Alvo original mudou de posição; confirme alcance e Line of Effect.');
    if(next.slot==='main'&&target&&p.spatial?.kind!=='charge'&&p.spatial?.kind!=='advance-charge'&&!next.name.includes('Charge')){
      const a=t.actor.abilities?.find(a=>a.id===next.abilityId||a.name===(next.abilityName??next.name)),d=distance(t,target);
      if(d!==null&&finite(Number(a?.distance?.primary))&&d>Number(a.distance.primary))messages.push('Alvo fora do alcance geométrico da próxima habilidade.');
    }
    if(pending.some(x=>x.name==='Get Reckless!')){
      const lost=(p.beneficiaries??[]).filter(b=>{const o=report.tokens.find(x=>x.id===b.id),d=distance(t,o);return !o||o.side!=='enemy'||o.hidden||d===null||d>5||o.elevation!==t.elevation||o.levelId!==t.levelId;});
      if(lost.length)messages.push('Beneficiários originais de Get Reckless! podem estar fora da área: '+lost.map(x=>x.name).join(', ')+'.');
    }
    for(const x of pending){
      const a=t.actor.abilities?.find(a=>a.id===x.abilityId||a.name===(x.abilityName??x.name));
      const r=t.actor.prepared?.restrictions;
      if(r?.types?.includes(x.slot==='defend'?'main':x.slot)||a&&r?.dsids?.includes(a.dsid))messages.push('Restrição preparada pode bloquear '+x.name+'.');
    }
  }
  return {pendingCost:remainingCost,messages:[...new Set(messages)]};
}
