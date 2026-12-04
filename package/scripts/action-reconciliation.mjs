// Director-mediated association of retained observations, never automatic action consumption.
import {movementEvidence} from './execution-verification.mjs';
import {stepStates,advanceRecords} from './turn-state.mjs';
const finite=Number.isFinite;
export function matchesAbility(step,event){
  return !!step&&(step.abilityId?step.abilityId===event.abilityId:(step.abilityName??step.name)===event.name);
}
export function observedSlot(event){
  if(event.name==='Defend'&&event.slot==='main')return 'defend';
  if(typeof event.category==='string'&&event.category.startsWith('malice'))return 'malice';
  return ['main','move','maneuver','triggered','free'].includes(event.slot)?event.slot:null;
}
export function deriveReconciliation(memory,state){
  if(!state)return null;
  const session=memory?.sessions?.find(s=>s.id===memory.activeSessionId);
  const events=(session?.events??[]).filter(e=>e.activation?.serial===state.serial);
  const claimed=new Set((state.events??[]).flatMap(e=>e.evidenceSeqs??[]));
  const rows=events.filter(e=>!claimed.has(e.seq));
  const movementRows=rows.filter(e=>e.type==='POSITION_CHANGED'&&e.tokenId===state.actorId);
  const m=movementEvidence(movementRows,state.actorId),speeds=movementRows.flatMap(e=>[e.observedSpeed?.before,e.observedSpeed?.after]);
  const partial=!session||!!session.droppedEvents||!!memory.errors||session.latest?.partial===true||movementRows.some(e=>e.partial);
  const stable=!partial&&!m.unknown&&movementRows.length>0&&movementRows.every(e=>e.squareGrid===true)&&speeds.every(finite)&&new Set(speeds).size===1?speeds[0]:null;
  const movement={...m,seqs:movementRows.map(e=>e.seq),stableSpeed:stable,possibleExcess:stable!==null&&m.observed>stable,excess:stable===null?null:Math.max(0,m.observed-stable),note:'Amostras não atribuídas; podem incluir vários deslocamentos, Charge, Shift, teleporte ou Forced Movement. Não são custo de um único Advance.'};
  const l=state.locked,steps=l?.plan?.steps??[],states=stepStates(l);
  const pending=steps.map((s,index)=>({s,index})).filter(x=>states[x.index]==='pending');
  const abilities=rows.filter(e=>e.type==='ABILITY_OBSERVED').map(e=>({seq:e.seq,name:e.name,abilityId:e.abilityId,slot:e.slot,category:e.category,recordableSlot:observedSlot(e),matchingSteps:pending.filter(x=>matchesAbility(x.s,e)).map(x=>x.index)}));
  const moveSteps=pending.filter(x=>x.s.slot==='move'||x.s.slot==='main'&&(x.s.name.startsWith('Charge + ')||x.s.name==='Charge (Melee Free Strike)')).map(x=>x.index);
  return {schema:1,serial:state.serial,lockId:l?.id??null,partial,movement,abilities,moveSteps,extendable:advanceRecords(state).map(x=>({actionIndex:x.index,name:x.name,lockId:x.lockId,stepIndex:x.stepIndex,observed:movementEvidence(events.filter(e=>x.evidenceSeqs.includes(e.seq)),state.actorId).observed}))};
}
// Exact event IDs from the rendered proposal must still match live evidence.
export function evidenceForStep(reconciliation,state,index,{includeMovement=false}={}){
  const step=state.locked?.plan?.steps[index];
  if(!step)return [];
  const result=[];
  if(reconciliation?.moveSteps.includes(index)&&(includeMovement||reconciliation.moveSteps.length===1))result.push(...reconciliation.movement.seqs);
  const a=reconciliation?.abilities.filter(e=>e.matchingSteps.length===1&&e.matchingSteps[0]===index)??[];
  if(a.length===1)result.push(a[0].seq);
  return result.sort((a,b)=>a-b);
}
export function validateEvidence(rendered,live){
  const a=[...(rendered??[])].sort((a,b)=>a-b),b=[...(live??[])].sort((a,b)=>a-b);
  if(JSON.stringify(a)!==JSON.stringify(b))throw Error('As observações mudaram. Confira os eventos atualizados antes de registrar.');
  return b;
}
