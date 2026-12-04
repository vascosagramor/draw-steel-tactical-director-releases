// Observational comparison, never proof of causality, action legality or consumption.
// Sequence numbers, not chat timestamps, define windows. No world mutation.
import {checkTurnBudget} from './rules.mjs';
import {advanceRecords,consumedActions,extraMain} from './turn-state.mjs';
const finite=Number.isFinite;
const num=x=>finite(x)?x:null;
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const cell=p=>p&&Number.isInteger(p.i)&&Number.isInteger(p.j)?p:null;
const distance=(a,b)=>a&&b?Math.max(Math.abs(a.i-b.i),Math.abs(a.j-b.j)):null;
const slot=x=>x.slot??({'Move Action':'move','Main Action':'main','Maneuver':'maneuver','Malice Feature':'malice'}[x.action]);
const name=x=>x.abilityName??x.name;
const matching=(s,e)=>s.abilityId?e.abilityId===s.abilityId:e.name===name(s);
const check=(kind,status,detail,data={})=>({...data,kind,status,detail});
const frameToken=(frame,id)=>frame?.tokens?.find(t=>t.id===id);
const position=p=>p?.cells?.length===1?cell(p.cells[0]):null;
export function movementEvidence(events,actorId){
  const rows=events.filter(e=>e.type==='POSITION_CHANGED'&&e.tokenId===actorId);
  let total=0,unknown=0,prior=null,first=null,last=null;
  for(const e of rows){
    const a=position(e.before),b=position(e.after);
    const d=distance(a,b);
    // Different elevations, layers, footprints or discontinuous samples cannot
    // be interpreted as planar distance. Retain known contributions separately.
    if(d===null||!finite(e.before?.elevation)||!finite(e.after?.elevation)||e.before.elevation!==e.after.elevation||(e.before.levelId??null)!==(e.after.levelId??null)||prior&&!eq(prior,e.before)){unknown++;}
    else total+=d;
    first??=a;last=b;prior=e.after;
  }
  return {observed:total,events:rows.length,unknown,first,last,metric:'sampled-geometric-lower-bound',causality:'unassigned'};
}
export function maliceEvidence(events,baseline,end){
  const rows=events.filter(e=>e.type==='MALICE_CHANGED');
  let spent=0,gained=0,unknown=0,previous=num(baseline);
  for(const e of rows){
    if(!finite(e.before)||!finite(e.after)||!finite(e.delta)||e.delta!==e.after-e.before||previous!==null&&previous!==e.before){unknown++;}
    if(finite(e.delta)){spent+=Math.max(0,-e.delta);gained+=Math.max(0,e.delta);}
    previous=num(e.after);
  }
  const net=finite(baseline)&&finite(end)?baseline-end:null;
  const reliable=net!==null&&unknown===0&&net===spent-gained;
  return {baseline:num(baseline),end:num(end),decreases:spent,increases:gained,netDecrease:net,events:rows.length,unknown,consistent:reliable,causality:'unassigned'};
}
function plannedMove(p,s){
  if(slot(s)==='move')return num(p.spatial?.advanceCost??(p.spatial?.chargeCost>0?null:p.spatial?.totalCost));
  if(slot(s)==='main'&&p.spatial?.chargeCost>0)return num(p.spatial.chargeCost);
  return null;
}
function moveCap(p,s,index){
  if(plannedMove(p,s)===null||!finite(p.initialSpeed))return null;
  return p.initialSpeed+(p.steps.slice(0,index).some(x=>x.name==='Goblin Mode')?2:0);
}
function stateAt(frame,id){return frameToken(frame,id)?.speed??null;}
function speedEvidence(p,window,begin,end){
  const targets=p.verificationSpec?.speedTargets??[{id:p.actorId,name:p.actor,base:p.initialSpeed}];
  return targets.map(t=>{
    const baseline=stateAt(begin,t.id)??num(t.base),expected=finite(baseline)?baseline+2:null,actual=stateAt(end,t.id);
    const changes=window.filter(e=>e.type==='ACTOR_STATE_CHANGED'&&e.tokenId===t.id);
    const observed=expected!==null&&actual===expected;
    return {id:t.id,name:t.name,baseline,expected,actual:num(actual),observed,transientMatch:expected!==null&&changes.some(e=>e.after?.speed===expected),changeEvents:changes.length};
  });
}
const flags=rows=>rows.some(x=>x.status==='divergence')?'divergence':rows.some(x=>x.status==='unknown')?'unknown':rows.some(x=>x.status==='pending')?'pending':'consistent';
function resourceCheck(cost,resource,confirmed,quality){
  if(!finite(cost)||!quality||!resource.consistent)return check('malice','unknown','Saldo ou janela de observação incompletos.',resource);
  if(cost===0&&!resource.decreases)return check('malice','consistent','Sem redução de Malice observada na janela.',resource);
  if(resource.decreases===cost&&resource.increases===0)return check('malice','consistent','Redução observada compatível com o custo; autoria não comprovada.',resource);
  return check('malice',confirmed?'divergence':'pending','Custo planejado e reduções observadas diferem ou houve ganhos simultâneos. Confira outros gastos/ganhos e o efeito aplicado.',resource);
}
function isGeometrySupported(p){return p.verificationSpec?.squareGrid===true||p.spatial?.status==='path-found'&&p.verificationSpec?.squareGrid!==false;}
export function verifyPlan(selection,events,{cursor=0,frame=null,partial=false,status='active',undone=false}={}){
  const p=selection.plan,baseline=selection.verificationFrame;
  const scoped=events.filter(e=>e.seq>selection.seq&&e.activation?.serial===selection.activation?.serial);
  const steps=p.steps??[],confirmed=new Map(),skipped=new Map();
  // A correction invalidates that confirmation, but cannot undo native events.
  for(const e of scoped){
    if(e.type==='STEP_CONFIRMED'&&e.lockId===selection.lockId)confirmed.set(e.index,e);
    if(e.type==='STEP_SKIPPED'&&e.lockId===selection.lockId)skipped.set(e.index,e);
    if(e.type==='RECORD_UNDONE'&&e.event?.lockId===selection.lockId&&e.event.slot!=='target'){confirmed.delete(e.event.index);skipped.delete(e.event.index);}
  }
  const decisions=[...confirmed.values(),...skipped.values()].sort((a,b)=>a.seq-b.seq);
  const endpoint=cursor===steps.length&&steps.length?decisions.at(-1)?.verificationFrame??frame:frame;
  const firstPool=baseline?.malice??p.initialMalice??null;
  const endPool=endpoint?.malice??null;
  const aggregate=maliceEvidence(scoped,firstPool,endPool);
  const plannedTotal=steps.reduce((n,s)=>n+(finite(s.cost)?s.cost:0),0);
  const confirmedCost=steps.reduce((n,s,i)=>n+(confirmed.has(i)&&finite(s.cost)?s.cost:0),0);
  const overallMove=movementEvidence(scoped,p.actorId);
  const movementSteps=steps.map((s,i)=>({i,cost:plannedMove(p,s),cap:moveCap(p,s,i)})).filter(x=>x.cost!==null);
  const cap=movementSteps.length&&movementSteps.every(x=>x.cap!==null)?movementSteps.reduce((n,x)=>n+x.cap,0):null;
  const quality=!partial&&!undone&&!!baseline&&!!endpoint&&baseline.partial!==true&&endpoint.partial!==true;
  const extensionIds=new Map();for(const e of scoped){if(e.type==='ACTION_EXTENDED'){const i=e.event?.actionIndex;if(!extensionIds.has(i))extensionIds.set(i,new Set());for(const id of e.event.evidenceSeqs??[])extensionIds.get(i).add(id);}if(e.type==='RECORD_UNDONE'&&e.event?.slot==='extension')for(const id of e.event.evidenceSeqs??[])extensionIds.get(e.event.actionIndex)?.delete(id);}
  const claims=new Map();for(const e of scoped){if(e.type==='STEP_CONFIRMED')for(const id of e.evidenceSeqs??[])claims.set(id,e.seq);if(['ACTION_RECORDED','ACTION_RECONCILED','ACTION_EXTENDED'].includes(e.type))for(const id of e.event?.evidenceSeqs??[])claims.set(id,e.seq);if(e.type==='RECORD_UNDONE')for(const id of e.event?.evidenceSeqs??[])claims.delete(id);}
  const boundaries=scoped.filter(e=>['STEP_CONFIRMED','STEP_SKIPPED','ACTION_RECORDED','ACTION_RECONCILED','RECORD_UNDONE'].includes(e.type));
  const results=steps.map((s,i)=>{
    const conf=confirmed.get(i),done=!!conf,next=i===cursor&&status==='active'&&!skipped.has(i);
    if(skipped.has(i))return {index:i,name:s.name,confirmed:false,state:'skipped',status:'skipped',checks:[]};
    if(!done&&!next)return {index:i,name:s.name,confirmed:false,state:'pending',status:'pending',checks:[]};
    const previous=boundaries.filter(e=>!conf||e.seq<conf.seq).at(-1);
    const priorSeq=previous?.seq??selection.seq,priorFrame=previous?.verificationFrame??baseline??{malice:firstPool};
    const boundary=conf?.verificationFrame??(next?endpoint:null);
    const window=scoped.filter(e=>e.seq>priorSeq&&(!conf||e.seq<conf.seq));
    const missingEvidence=conf?.evidenceSeqs?.some(id=>!scoped.some(e=>e.seq===id))??false;
    const stepQuality=quality&&!missingEvidence&&!!priorFrame&&!!boundary&&priorFrame.partial!==true&&boundary.partial!==true;
    const checks=[],cost=resourceCheck(s.cost,maliceEvidence(window,priorFrame?.malice,boundary?.malice),done,stepQuality);
    if(s.cost>0||cost.decreases>0)checks.push(cost);
    if(missingEvidence)checks.push(check('evidence','unknown','Parte da evidência associada ocorreu fora deste roteiro ou não foi retida. Consulte a ativação.'));
    // Match the original ability within the whole plan, allowing delayed step
    // confirmations. Repeated names/IDs or multiple uses are ambiguous.
    if(s.abilityId||!['Advance','Charge (Melee Free Strike)'].includes(s.name)){
      const observed=scoped.filter(e=>e.type==='ABILITY_OBSERVED'&&matching(s,e)&&(!claims.has(e.seq)||claims.get(e.seq)===conf?.seq));
      const repeated=steps.filter(x=>s.abilityId&&x.abilityId?s.abilityId===x.abilityId:name(s)===name(x)).length!==1;
      const unique=observed.length===1&&!repeated;
      const outside=unique&&!window.some(e=>e.seq===observed[0].seq);
      checks.push(check('ability',unique?'consistent':done?'unknown':'pending',unique?(outside?'Habilidade observada fora da janela de confirmação; execução não comprovada.':'Habilidade observada; resolução não comprovada.'):observed.length?'Invocações ambíguas; não atribuídas à etapa.':'Invocação não observada.',{eventIds:observed.map(e=>e.id),outsideWindow:outside}));
    }
    if(s.name==='Goblin Mode'){
      const speed=speedEvidence(p,window,priorFrame,boundary);
      const all=speed.length>0&&speed.every(x=>x.observed);
      const missing=speed.some(x=>x.expected!==null&&!x.observed&&x.actual!==null);
      checks.push(check('speed',!stepQuality?'unknown':all?'consistent':done?(missing?'divergence':'unknown'):'pending',all?'Speed compatível com +2 observado; não prova origem ou duração.':'Aumento de Speed esperado não observado para todos os goblins. Confirme aplicação manual.',{targets:speed}));
    }
    if(s.name==='Defend')checks.push(check('effect',done?'unknown':'pending','Double Bane defensivo não verificado pela invocação da habilidade. Confirme aplicação e duração.'));
    if(s.name==='Get Reckless!')checks.push(check('effect',done?'unknown':'pending','Edge nos aliados e proteção opcional não são verificáveis pelo saldo ou carta de habilidade. Confirme os efeitos.'));
    if(conf?.target){const g=conf.targetGeometry;checks.push(check('target',g?.status==='conflict'?'divergence':'unknown',(conf.target.changed?'Alvo declarado diferente do original. ':'')+'Geometria na confirmação: '+(g?.status??'desconhecida')+'. '+(g?.note??'Alvo real não verificado.'),{target:conf.target,geometry:g??null}));}
    const assessment=scoped.filter(e=>e.type==='CONSISTENCY_CHANGED'&&e.lockId===selection.lockId&&e.assessment?.index===i&&(!conf||e.seq<conf.seq)).at(-1)?.assessment;
    if(done&&assessment?.status==='conflict')checks.push(check('historical-conflict','divergence','Última avaliação antes da confirmação registrou conflito; a confirmação não prova resolução.',{messages:assessment.messages}));
    if(plannedMove(p,s)!==null){
      const assignedIds=[...(conf?.evidenceSeqs??[]),...(extensionIds.get(conf?.actionIndex)??[])];
      const moveWindow=Array.isArray(conf?.evidenceSeqs)?scoped.filter(e=>assignedIds.includes(e.seq)&&e.type==='POSITION_CHANGED'):window.filter(e=>!claims.has(e.seq)||claims.get(e.seq)===conf?.seq);
      const m=movementEvidence(moveWindow,p.actorId),max=moveCap(p,s,i),planned=plannedMove(p,s);
      const goal=slot(s)==='move'?cell(p.spatial?.advancePath?.at(-1)):cell(p.spatial?.chargePath?.at(-1));
      const actual=m.last??position(frameToken(boundary,p.actorId)?.position);
      const off=goal&&actual?!eq(goal,actual):null;
      const startSpeed=stateAt(priorFrame,p.actorId),endSpeed=stateAt(boundary,p.actorId);
      const speedChanges=window.filter(e=>e.type==='ACTOR_STATE_CHANGED'&&e.tokenId===p.actorId&&e.before?.speed!==e.after?.speed);
      const sampledSpeeds=moveWindow.filter(e=>e.type==='POSITION_CHANGED'&&e.tokenId===p.actorId).flatMap(e=>[e.observedSpeed?.before,e.observedSpeed?.after]);
      const stableSamples=sampledSpeeds.length>0&&sampledSpeeds.every(finite)&&new Set(sampledSpeeds).size===1;
      const stable=stepQuality&&!m.unknown&&isGeometrySupported(p)&&(sampledSpeeds.length&&sampledSpeeds.every(finite)?stableSamples:finite(startSpeed)&&startSpeed===endSpeed&&!speedChanges.length);
      const observedCap=stable?(stableSamples?sampledSpeeds[0]:startSpeed):null,observedExcess=stable?Math.max(0,m.observed-observedCap):null;
      const possibleExcessObserved=observedExcess!==null&&observedExcess>0;
      const over=max!==null&&m.observed>max;
      const moveStatus=!isGeometrySupported(p)||!stepQuality||m.unknown?'unknown':over||possibleExcessObserved?'divergence':!done?'pending':off?'divergence':m.events&&off===false?'consistent':'unknown';
      checks.push(check('movement',moveStatus,'Deslocamento geométrico amostrado; não é custo de movimento nem identifica Advance, Charge, Shift ou Forced Movement.',{...m,plannedCost:planned,simulatedCap:max,remainingUpperBound:max!==null&&!m.unknown&&stepQuality&&isGeometrySupported(p)?Math.max(0,max-m.observed):null,recordedSpeed:endSpeed,observedCap,observedExcess,possibleExcessObserved,remainingObservedUpperBound:stable?Math.max(0,observedCap-m.observed):null,destination:goal,actualDestination:actual,destinationDiffers:off,possibleExcess:over}));
    }
    return {index:i,name:s.name,confirmed:done,state:done?'completed':'pending',status:done?flags(checks.length?checks:[check('execution','unknown','Sem evidência mecânica específica.')]):'pending',checks};
  });
  const declaredTargets=[...confirmed.values()].filter(e=>e.target).map(e=>({index:e.index,...e.target,geometry:e.targetGeometry??null}));
  const ids=new Set([p.targetId,...declaredTargets.map(t=>t.id)]);
  const otherStamina=scoped.filter(e=>e.type==='STAMINA_CHANGED'&&!ids.has(e.tokenId)).map(e=>({seq:e.seq,tokenId:e.tokenId,name:e.name,delta:e.delta,temporaryDelta:e.temporaryDelta}));
  const targetDeltas=scoped.filter(e=>e.type==='STAMINA_CHANGED'&&ids.has(e.tokenId)).map(e=>({seq:e.seq,tokenId:e.tokenId,name:e.name,delta:e.delta,temporaryDelta:e.temporaryDelta}));
  const completed=confirmed.size+skipped.size===steps.length&&steps.length>0;
  const aggregateCost=resourceCheck(confirmedCost,aggregate,completed,quality);
  const movementOver=cap!==null&&overallMove.observed>cap&&isGeometrySupported(p);
  const unassignedRows=scoped.filter(e=>e.type==='POSITION_CHANGED'&&e.tokenId===p.actorId&&!claims.has(e.seq));
  const unassigned=movementEvidence(unassignedRows,p.actorId),speeds=unassignedRows.flatMap(e=>[e.observedSpeed?.before,e.observedSpeed?.after]);
  const unassignedCap=quality&&isGeometrySupported(p)&&!unassigned.unknown&&unassignedRows.length&&speeds.every(finite)&&new Set(speeds).size===1?speeds[0]:null;
  const unassignedExcess=unassignedCap!==null&&unassigned.observed>unassignedCap;
  const observedOver=unassignedExcess||results.some(s=>s.checks?.some(c=>c.kind==='movement'&&c.possibleExcessObserved));
  const movementWarning=observedOver?'Deslocamento amostrado excede a Speed registrada estável se for um único movimento; confirmar tipo de movimento e efeitos.':movementOver?'Deslocamento total observado excede o orçamento simulado; confirme movimentos adicionais.':null;
  const overall=flags([aggregateCost,...results.filter(x=>x.confirmed).map(x=>({status:x.status})),...(movementOver||observedOver?[{status:'divergence'}]:[]),...(!quality?[{status:'unknown'}]:[])]);
  return {schema:1,serial:selection.activation?.serial,lockId:selection.lockId,actorId:p.actorId,title:p.title,status:completed?(skipped.size?'resolved':'completed'):status,cursor,completedCount:confirmed.size,skippedCount:skipped.size,total:steps.length,quality:quality?'sampled':'partial-or-corrected',verdict:completed?overall:'pending',steps:results,malice:{...aggregate,plannedTotal,confirmedCost,status:aggregateCost.status},movement:{...overallMove,geometrySupported:isGeometrySupported(p),plannedCost:movementSteps.length?movementSteps.reduce((n,x)=>n+x.cost,0):null,simulatedCap:cap,possibleExcess:movementOver,possibleExcessObserved:observedOver,unassigned:{...unassigned,stableSpeed:unassignedCap,possibleExcess:unassignedExcess},warning:movementWarning},target:{id:p.targetId??null,declaredTargets,otherStamina,expectedDamage:num(p.directDamage),staminaChanges:targetDeltas,causality:'unassigned'},notes:['Janelas entre confirmações são temporais, não causais. Valores podem incluir eventos alheios, atrasos e amostras perdidas.','Compatível significa apenas evidência observada compatível; não garante execução integral ou legalidade.']};
}
// Replay retained journal. Freeze at final confirmation, reopen on undo; never
// mix an abandoned plan or another activation with the currently pinned plan.
export function deriveExecution(memory,state){
  const sessions=[];
  for(const s of memory?.sessions??[]){
    const plans=[];let active=null;
    const finish=(status,frame)=>{if(active){active.status=status;if(!active.frozen)active.frame=frame??active.frame;active=null;}};
    for(const e of s.events??[]){
      if(e.type==='PLAN_SELECTED'){
        finish('superseded',null);
        active={selection:e,events:[],cursor:0,status:'active',frame:e.verificationFrame,partial:false,undone:false,frozen:false};
        plans.push(active);continue;
      }
      if(!active)continue;
      if(e.activation?.serial!==active.selection.activation?.serial)continue;
      const lock=active.selection.lockId;
      if(e.type==='RECORD_UNDONE'&&e.event?.lockId===lock&&e.event.slot!=='target'){active.undone=true;active.frozen=false;active.cursor=e.cursor??Math.max(0,active.cursor-1);active.frame=e.verificationFrame??active.frame;}
      if(!active.frozen)active.events.push(e);
      if(['STEP_CONFIRMED','STEP_SKIPPED'].includes(e.type)&&e.lockId===lock){active.cursor=e.cursor;active.frame=e.verificationFrame??active.frame;if(e.cursor===e.total)active.frozen=true;}
      if((e.type==='PLAN_ABANDONED'||e.type==='PLAN_RELEASED')&&e.lockId===lock)finish(e.type==='PLAN_RELEASED'?'released':'abandoned',e.verificationFrame);
      else if(e.type==='ACTIVATION_ENDED')finish('ended',e.verificationFrame);
    }
    if(active){
      const current=s.id===memory.activeSessionId&&state?.serial===active.selection.activation?.serial&&state?.locked?.id===active.selection.lockId;
      if(current&&!active.frozen)active.frame=s.latest;
      if(!current)active.status='partial';
    }
    const results=plans.map(a=>verifyPlan(a.selection,a.events,{cursor:a.cursor,frame:a.frame,status:a.status,partial:s.droppedEvents>0||memory.errors>0||a.status==='partial',undone:a.undone}));
    sessions.push({sessionId:s.id,plans:results});
  }
  const current=state?.locked?sessions.find(s=>s.sessionId===memory.activeSessionId)?.plans.find(p=>p.serial===state.serial&&p.lockId===state.locked.id)??null:null;
  return {schema:1,current,sessions,missingCurrent:!!state?.locked&&!current,notes:['Verificação observacional local; não há atribuição automática de causa.','Histórico descartado, captura parcial ou correções reduzem a confiança.']};
}

export function activationSummaries(memory,state){
  const sessions=[];
  for(const s of memory?.sessions??[]){
    const by=new Map();
    for(const e of s.events??[])if(e.activation){
      const k=e.activation.serial;
      if(!by.has(k))by.set(k,[]);
      by.get(k).push(e);
    }
    const activations=[...by.entries()].map(([serial,events])=>{
      const live=s.id===memory.activeSessionId&&state?.serial===serial?state:null;
      const ledger=live??events.findLast(e=>e.type==='ACTIVATION_ENDED')?.finalState;
      const actorId=events[0].activation.actorId;
      const m=movementEvidence(events,actorId);
      const lastComplete=events.findLast(e=>e.type==='PLAN_COMPLETED');
      const claimed=new Set((ledger?.events??[]).flatMap(e=>e.evidenceSeqs??[]));
      const unassignedRows=events.filter(e=>e.type==='POSITION_CHANGED'&&e.tokenId===actorId&&!claimed.has(e.seq));const unassigned=movementEvidence(unassignedRows,actorId);const speeds=unassignedRows.flatMap(e=>[e.observedSpeed?.before,e.observedSpeed?.after]);const stableSpeed=!s.droppedEvents&&!memory.errors&&!!ledger&&!unassigned.unknown&&unassignedRows.length&&unassignedRows.every(e=>e.squareGrid===true&&!e.partial)&&speeds.every(finite)&&new Set(speeds).size===1?speeds[0]:null;
      const organization=live?s.latest?.tokens?.find(t=>t.id===actorId)?.organization:events.findLast(e=>e.type==='ACTIVATION_ENDED')?.observedBoundary?.actor?.organization;
      const budget=ledger&&organization?checkTurnBudget({organization:organization==='minion'?'minion':'normal',actions:consumedActions(ledger),extraMain:extraMain(ledger),conditions:[]}):{status:'unknown',reason:'Organização ou registro indisponível'};
      const advances=advanceRecords(ledger).map(a=>{const rows=events.filter(e=>a.evidenceSeqs.includes(e.seq)&&e.type==='POSITION_CHANGED'&&e.tokenId===actorId),m=movementEvidence(rows,actorId),speeds=rows.flatMap(e=>[e.observedSpeed?.before,e.observedSpeed?.after]);const stableSpeed=!s.droppedEvents&&!memory.errors&&!m.unknown&&rows.length&&rows.every(e=>e.squareGrid===true&&!e.partial)&&speeds.every(finite)&&new Set(speeds).size===1?speeds[0]:null;return {...a,...m,stableSpeed,possibleExcess:stableSpeed!==null&&m.observed>stableSpeed,excess:stableSpeed===null?null:Math.max(0,m.observed-stableSpeed)};});
      const historicalConflicts=events.filter(e=>e.type==='CONSISTENCY_CHANGED'&&e.assessment?.status==='conflict').map(e=>({seq:e.seq,lockId:e.lockId,index:e.assessment.index,step:e.assessment.step,messages:e.assessment.messages}));
      const targets=(ledger?.events??[]).filter(e=>e.target).map(e=>({lockId:e.lockId,index:e.index,...e.target,geometry:e.targetGeometry??null}));
      const after=lastComplete?movementEvidence(events.filter(e=>e.seq>lastComplete.seq),actorId):null;
      return {serial,actorId,name:events[0].activation.name,round:events[0].activation.round,active:!!live,quality:s.droppedEvents||memory.errors||!ledger?'partial':'sampled',budget:{...budget,note:'Orçamento estrutural das ações registradas, sem aplicar retroativamente condições atuais. Timing, ações não registradas e concessões especiais exigem adjudicação.'},advances,historicalConflicts,targets,confirmedActions:ledger?.events?.filter(e=>!['skipped','observation','extension','target'].includes(e.slot))??null,movement:m,unassignedMovement:{...unassigned,stableSpeed,possibleExcess:stableSpeed!==null&&unassigned.observed>stableSpeed,excess:stableSpeed===null?null:Math.max(0,unassigned.observed-stableSpeed)},afterLastCompletion:after};
    });
    sessions.push({sessionId:s.id,activations});
  }
  return {schema:1,sessions,current:state?sessions.find(s=>s.sessionId===memory.activeSessionId)?.activations.find(a=>a.serial===state.serial)??null:null};
}
