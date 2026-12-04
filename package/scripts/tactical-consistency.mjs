// Read-only consistency check of the next pinned step. Never replaces the script.
// Native prepared speed is evidence, not proof of a legal movement allowance.
import {remainingBudget,stepSlot,candidateActions,pendingSteps,completedSteps,effectiveTarget} from './turn-state.mjs';
import {creatureState} from './rules.mjs';
const finite=Number.isFinite;
const same=(a,b)=>a?.elevation!=null&&a.elevation===b?.elevation&&(a.levelId??null)===(b.levelId??null);
const dist=(a,b)=>same(a,b)&&a.cells?.length&&b.cells?.length?Math.min(...a.cells.flatMap(p=>b.cells.map(q=>Math.max(Math.abs(p.i-q.i),Math.abs(p.j-q.j))))):null;
const at=(t,p)=>t?.cells?.length===1&&p&&t.cells[0].i===p.i&&t.cells[0].j===p.j;
export function actionTradeoff(t,s,actions){
  const before=remainingBudget(t,s,['main']).status;
  const after=remainingBudget(t,s,[...actions,'main']).status;
  const legal=remainingBudget(t,s,actions).status;
  const used=(s?.events??[]).map(e=>e.slot),moves=used.filter(x=>x==='move').length+actions.filter(x=>x==='move').length,maneuvers=used.filter(x=>x==='maneuver').length+actions.filter(x=>x==='maneuver').length;
  const converts=legal==='legal'&&t.actor.organization!=='minion'&&(moves>1||maneuvers>1);
  const minionSecondMove=legal==='legal'&&t.actor.organization==='minion'&&moves>1;
  return {status:legal,converts,minionSecondMove,usesMain:actions.includes('main')||actions.includes('defend'),precludesAnotherMain:legal==='legal'&&before==='legal'&&after==='illegal',note:legal!=='legal'?'Orçamento não confirmado.':minionSecondMove?'Segunda Move Action do minion; não cabe outra Main Action no orçamento normal.':converts?'Requer conversão da Main Action normal; alternativas não são cumulativas.':before==='legal'&&after==='illegal'?'Esta opção elimina outra Main Action no orçamento registrado.':'Alternativa independente; conferir ações ainda não registradas.'};
}
const resolveAbility=(t,next)=>next.abilityId?t.actor.abilities?.find(a=>a.id===next.abilityId):t.actor.abilities?.find(a=>a.name===(next.abilityName??next.name));
function targetable(report,h){
  return h&&h.side==='hero'&&!h.hidden&&report.combat?.combatants?.some(m=>m.tokenId===h.id&&!m.defeated)&&creatureState({actorType:h.actorType,stamina:h.actor?.stamina,maxStamina:h.actor?.maxStamina,conditions:h.actor?.status??[]}).targetable===true;
}
function chargeAbility(t){
  const reach=Math.max(1,...(t.actor.abilities??[]).filter(a=>a.category==='signature'&&a.distance?.type==='melee'&&finite(Number(a.distance.primary))).map(a=>Number(a.distance.primary)));
  return {distance:{type:'melee',primary:reach},keywords:['charge','strike'],chargeOnly:true,dsid:'charge'};
}
export function checkConsistency(r,spatial){
  const s=r.turnState,l=s?.locked,p=l?.plan,next=p?.steps?.[l.cursor];
  if(!next)return null;
  const t=r.tokens?.find(t=>t.id===s.actorId),declared=effectiveTarget(s),h=r.tokens?.find(t=>t.id===(declared?.id??p.targetId)),slot=next.slot??stepSlot(next);
  const out={schema:1,index:l.cursor,step:next.name,status:'unknown',messages:[],alternatives:[],routeDeviation:false,target:declared,targetChoices:[],preparedSpeed:t?.actor?.speed??null};
  const add=(status,message)=>{out.messages.push({status,message});};
  const finish=()=>{out.status=out.messages.some(x=>x.status==='conflict')?'conflict':out.messages.some(x=>x.status==='review')?'review':out.messages.some(x=>x.status==='unknown')?'unknown':out.messages.some(x=>x.status==='compatible')?'compatible':'unknown';return out;};
  if(!t?.actor){add('conflict','Criatura ausente.');return finish();}
  if(finite(t.actor.stamina)&&t.actor.stamina<=0||t.actor.status?.some(x=>['dead','unconscious'].includes(x))){add('conflict','Criatura possivelmente incapacitada.');return finish();}
  const pending=pendingSteps(l);
  if(remainingBudget(t,s,pending.map(x=>x.slot??stepSlot(x)).filter(x=>['main','defend','move','maneuver'].includes(x))).status==='illegal')add('conflict','Orçamento registrado incompatível com etapas pendentes.');
  if(r.actionReconciliation?.movement?.events)add('review','Há deslocamentos não reconciliados na ativação. Classifique-os antes de assumir um novo orçamento de movimento.');
  const currentCheck=r.executionVerification?.current?.steps?.[l.cursor]?.checks??[];
  const invoked=currentCheck.some(c=>c.kind==='ability'&&c.status==='consistent');
  const m=currentCheck.find(c=>c.kind==='movement');
  if(invoked)add('review','Invocação já observada; confirme a execução antes de repetir.');
  if(pending.some(x=>x.name==='Goblin Mode')&&s.timing==='closed')add('conflict','Janela inicial de Malice encerrada no registro.');
  if(finite(next.cost)&&next.cost>0&&(!finite(r.malice?.value)||r.malice.value<next.cost))add('review','Saldo atual não cobre o custo da próxima etapa; pode já ter sido gasto.');
  const restrictions=t.actor.prepared?.restrictions,ability=resolveAbility(t,next);
  if(restrictions?.types?.includes(slot==='defend'?'main':slot)||restrictions?.dsids?.includes(ability?.dsid))add('conflict','Restrição preparada para a próxima ação.');
  const previousChecks=(r.executionVerification?.current?.steps??[]).filter((x,i)=>x.confirmed||!l.stepStates&&i<l.cursor).flatMap(x=>x.checks??[]);
  if(previousChecks.some(c=>c.kind==='movement'&&c.possibleExcessObserved))add('review','Etapa anterior excedeu a Speed observada estável; confira o deslocamento e os efeitos antes de prosseguir.');
  const priorBoost=completedSteps(l).some(x=>x.name==='Goblin Mode');
  if(priorBoost&&finite(p.initialSpeed)&&finite(t.actor.speed)&&t.actor.speed<p.initialSpeed+2)add('review','Speed preparada '+t.actor.speed+' abaixo da premissa simulada '+(p.initialSpeed+2)+'. Confira Goblin Mode e modificadores atuais.');
  const goal=p.spatial?.advancePath?.at(-1),advanceDone=completedSteps(l).some(x=>(x.slot??stepSlot(x))==='move');
  if(advanceDone&&goal&&!at(t,goal))out.routeDeviation=true;
  if(slot==='move'){
    const cost=p.spatial?.advanceCost??(p.spatial?.chargeCost>0?null:p.spatial?.totalCost);
    if(finite(cost)&&finite(t.actor.speed)&&cost>t.actor.speed)add('review','Custo original do Advance '+cost+' excede Speed preparada '+t.actor.speed+'. Não assuma o bônus simulado.');
    if(m?.possibleExcessObserved)add('review','Deslocamento amostrado excede a Speed observada estável em '+m.observedExcess+' squares; confirme outras formas de movimento.');
    const moved=r.actionReconciliation?.movement?.events>0||m?.events>0||p.initialPosition!=null&&t.cells?.map(q=>q.i+','+q.j).sort().join(';')!==p.initialPosition;
    if(moved){add('unknown','Movimento já observado. Não recalcular um Advance inteiro como se estivesse intacto; confirme custo restante no Foundry.');return finish();}
    if(!finite(cost))add('unknown','Advance sem custo de rota calculado.');
    const attack=pending.slice(1).find(x=>(x.slot??stepSlot(x))==='main'&&x.name!=='Defend');
    if(attack&&targetable(r,h)&&spatial){
      const a=attack.name==='Charge (Melee Free Strike)'?chargeAbility(t):resolveAbility(t,attack);
      if(a){const q=spatial.plan(t,h,a);out.routeCheck=q?.status??'unresolved';
        if(q?.status==='path-found'&&remainingBudget(t,s,candidateActions({plan:q.kind})).status==='legal') {
          out.alternatives.push({name:attack.name,target:h.name,route:q,note:'Alternativa calculada com Speed preparada atual; não substitui roteiro nem garante que a sequência original seja válida.'});
          if(q.kind==='advance'&&q.advanceCost<=t.actor.speed)add('compatible','Existe uma rota alternativa de Advance + ataque com Speed atual.');
          else add('review','Há outra sequência calculada; confira a necessidade de alterar etapas.');
        }else add('unknown','Sem rota alternativa confirmada no subconjunto espacial atual.');
      }
    }
  }else if(slot==='main'&&p.targetId){
    const charging=next.name.startsWith('Charge + ')||next.name==='Charge (Melee Free Strike)'||p.spatial?.chargeCost>0;
    const a=next.name==='Charge (Melee Free Strike)'?chargeAbility(t):ability;
    if(a){out.targetChoices=(r.tokens??[]).filter(o=>targetable(r,o)).map(o=>({id:o.id,name:o.name,distance:dist(t,o),range:finite(Number(a.distance?.primary))?Number(a.distance.primary):null})).slice(0,20);}
    if(!targetable(r,h)){add('conflict','Alvo declarado/original indisponível.');return finish();}
    if(!a||!same(t,h)||!spatial){add('unknown','Alcance ou Line of Effect não resolvidos.');return finish();}
    if(charging){
      if(m?.events>0||invoked||!m&&p.initialPosition!=null&&!advanceDone&&t.cells?.map(q=>q.i+','+q.j).sort().join(';')!==p.initialPosition){add('unknown','Charge já pode estar em execução; não atribuir novo orçamento de movimento.');return finish();}
      const q=spatial.plan(t,h,{...a,chargeOnly:true,keywords:[...new Set([...(a.keywords??[]),'charge'])]});
      if(q?.status==='path-found'&&q.kind==='charge'&&q.chargeCost<=t.actor.speed&&remainingBudget(t,s,['main']).status==='legal'){out.alternatives.push({name:next.name,target:h.name,route:q});add('compatible','Charge direto encontrado com Speed preparada atual; conferir caminho e timing.');}
      else add('unknown','Charge direto não confirmado no subconjunto atual.');
    }else{
      const d=dist(t,h),range=Number(a.distance?.primary),loe=spatial.hasCurrentLineOfEffect?.(t,h);
      out.distance=d;out.range=finite(range)?range:null;out.lineOfEffect=loe??null;
      if(d!==null&&finite(range)&&d>=1&&d<=range&&loe===true){add('compatible',out.routeDeviation?'Destino diferente, mas alcance e Line of Effect atuais permitem considerar o ataque declarado.':'Alcance e Line of Effect atuais compatíveis com o ataque original.');out.geometryCompatible=true;}
      else if(d!==null&&finite(range)&&(d>range||d<1)||loe===false)add('conflict','Ataque ao alvo declarado não satisfaz alcance ou Line of Effect.');
      else add('unknown','Alcance ou Line of Effect não confirmados.');
      if(!out.geometryCompatible&&!invoked){
        const candidates=(r.advisor?.activeCandidates??[]).filter(c=>c.actorId===t.id&&c.targetId===h.id&&c.spatial?.status==='path-found'&&c.legality?.budget?.status==='legal');
        out.alternatives.push(...candidates.slice(0,3).map(c=>({name:c.ability,target:c.target,route:c.spatial,note:'Opção atual independente; liberar roteiro para selecionar.'})));
      }
    }
  }else add('unknown','Efeito/timing específico da ação ainda requer conferência.');
  return finish();
}

// Sample geometry at manual confirmation, not at the historical attack instant.
// No inference of selected native chat targets or actual hit.
export function confirmationGeometry(frame,actorId,target,step,actor){
  const a=frame?.tokens?.find(x=>x.id===actorId),h=frame?.tokens?.find(x=>x.id===target?.id);
  const ability=step?.name==='Charge (Melee Free Strike)'?chargeAbility(actor):resolveAbility(actor,step);
  const range=Number(ability?.distance?.primary),distanceType=ability?.distance?.type;
  const d=frame?.squareGrid===true&&a&&h?dist(a.position,h.position):null;
  const supported=!!a&&!!h&&!frame?.partial&&finite(range)&&['melee','ranged'].includes(distanceType)&&d!==null;
  return {targetId:target?.id??null,distance:d,range:finite(range)?range:null,status:h&&(h.hidden||h.defeated||h.side!=='hero')?'conflict':!supported?'unknown':d<1||d>range?'conflict':'compatible',source:'position-at-manual-confirmation',note:'Amostra no instante da confirmação, não no instante do ataque; Line of Effect e autoria não comprovadas.'};
}
