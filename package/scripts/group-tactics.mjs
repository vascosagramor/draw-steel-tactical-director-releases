// Bounded coordination of independent individual options, not a joint battlefield simulation.
import {pendingSteps} from './turn-state.mjs';
import {evaluatePreparedAttack} from './integration.mjs';
import {creatureState} from './rules.mjs';
const finite=Number.isFinite;
const sum=(xs,fn)=>xs.reduce((n,x)=>n+fn(x),0);
const keywords=t=>t.actor?.rawSystem?.monster?.keywords??[];
const known=(t,id)=>t.actor?.abilities?.find(a=>a.dsid===id&&a.rawSystem?.source?.book==='Monsters');
const same=(a,b)=>a.elevation!=null&&a.elevation===b.elevation&&(a.levelId??null)===(b.levelId??null);
const distance=(a,b)=>same(a,b)&&a.cells?.length&&b.cells?.length?Math.min(...a.cells.flatMap(p=>b.cells.map(q=>Math.max(Math.abs(p.i-q.i),Math.abs(p.j-q.j))))):Infinity;
const limits={actors:20,targets:12,options:240,malice:40};
// One independently evaluated attack per eligible actor; exact bounded integer-budget
// knapsack over the supplied rows. Never assumes resources can be spent twice.
function allocate(rows,pool){
  const by=new Map();
  for(const r of rows){
    if(!by.has(r.actorId))by.set(r.actorId,[]);
    by.get(r.actorId).push(r);
  }
  let dp=new Map([[0,{damage:0,choices:[]}]]);
  const prefer=(a,b)=>!b||a.damage>b.damage+1e-9||Math.abs(a.damage-b.damage)<1e-9&&a.choices.length>b.choices.length;
  for(const options of by.values()){
    const next=new Map(dp);
    for(const [cost,v] of dp)for(const r of options){
      const n=cost+r.cost;if(n>pool)continue;
      const candidate={damage:v.damage+r.estimate.expectedNet,choices:[...v.choices,r]};
      if(prefer(candidate,next.get(n)))next.set(n,candidate);
    }
    dp=next;
  }
  const [cost,best]=[...dp].sort((a,b)=>b[1].damage-a[1].damage||a[0]-b[0]||b[1].choices.length-a[1].choices.length)[0];
  return {cost,damage:Math.round(best.damage*100)/100,choices:best.choices.map(r=>({actorId:r.actorId,actor:r.actor,abilityId:r.abilityId,ability:r.ability,targetId:r.targetId,cost:r.cost,damage:r.estimate.expectedNet,route:r.plan}))};
}
export function groupTactics(report,advisor){
  const out={schema:1,status:'unsupported',pool:finite(report.malice?.value)?report.malice.value:null,opponents:0,ready:[],excluded:[],order:[],focus:[],malice:[],effects:[],limited:false,notes:['Prévia independente de uma ação por criatura, não simulação conjunta: posições, alcance, efeitos, reações e alvos podem mudar.','A ordem é prioridade entre próximas ativações inimigas permitidas pelo Director, não substitui a alternância de lados nem a iniciativa.','As opções de Malice são alternativas ao orçamento de ataques, não reservas cumulativas. Nenhum efeito é aplicado ou presumido.']};
  if(report.systemVersion!=='1.2.3'||!report.combat?.started||report.defaultInitiativeMode!==true||!report.scene?.grid?.isSquare||advisor?.status!=='planning-only')return out;
  const c=report.combat, members=new Map((c.combatants??[]).filter(m=>!m.sceneId||m.sceneId===report.scene.id).map(m=>[m.tokenId,m]));
  const state=t=>creatureState({actorType:t.actorType,stamina:t.actor?.stamina,maxStamina:t.actor?.maxStamina,conditions:t.actor?.status??[],defeated:members.get(t.id)?.defeated===true});
  const participants=(report.tokens??[]).filter(t=>t.actor&&members.has(t.id)&&!t.hidden);
  const enemies=participants.filter(t=>t.side==='enemy'&&t.actorType==='npc'&&state(t).canAct===true);
  const opponents=participants.filter(t=>t.side==='hero'&&state(t).targetable===true);
  out.opponents=opponents.length;
  const active=t=>members.get(t.id)?.active===true||members.get(t.id)?.id===c.current?.combatantId;
  const available=t=>!active(t)&&finite(members.get(t.id)?.initiative)&&members.get(t.id).initiative>0;
  const allReady=enemies.filter(available);
  for(const t of allReady)if(members.get(t.id)?.groupId||t.actor.status?.includes('surprised'))out.excluded.push({id:t.id,name:t.name,reason:'Grupo/squad ou Surprised: prioridade individual não suportada.'});
  const eligible=allReady.filter(t=>!members.get(t.id)?.groupId&&!t.actor.status?.includes('surprised'));
  const ready=eligible.slice(0,limits.actors),ids=new Set(ready.map(t=>t.id));
  out.limited=eligible.length>ready.length||opponents.length>limits.targets||advisor.candidateTruncated===true;
  out.ready=ready.map(t=>({id:t.id,name:t.name,role:t.actor.role,ancestry:keywords(t).filter(k=>k!=='humanoid')}));
  if(!opponents.length){out.status='no-opponents';out.notes.push('Nenhum adversário elegível. Confira participantes e facções na aba Ficha; NPCs hostis entre si precisam de override. Não há foco ofensivo ou ordem recomendada.');return out;}
  out.status='conditional';
  const valid=(advisor.candidates??[]).filter(r=>ids.has(r.actorId)&&r.spatial?.status==='path-found'&&r.legality?.budget?.status==='legal'&&finite(r.estimate?.expectedNet)&&r.estimate.expectedNet>0&&Number.isInteger(r.cost)&&r.cost>=0);
  out.limited ||= valid.length>limits.options;
  const rows=valid.slice(0,limits.options);
  const locked=report.turnState?.locked;
  out.pendingLockedCost=locked?sum(pendingSteps(locked),s=>finite(s.cost)?s.cost:0):0;
  out.futurePool=out.pool===null?null:Math.max(0,out.pool-out.pendingLockedCost);
  const budget=out.futurePool===null?0:Math.max(0,Math.min(limits.malice,Math.floor(out.futurePool)));
  if(out.pendingLockedCost)out.notes.push('Reserva conservadora dos custos ainda não confirmados do roteiro fixado; gastos já realizados mas não confirmados podem reduzir temporariamente o orçamento duas vezes.');
  if(out.pool>limits.malice)out.limited=true;
  for(const h of opponents.slice(0,limits.targets)){
    if(!(h.actor.stamina>0)||h.actor.status?.includes('unconscious'))continue; // don't prioritize finishing dying heroes
    const options=rows.filter(r=>r.targetId===h.id);
    const a=allocate(options,budget);if(!a.choices.length)continue;
    const free=allocate(options,0);
    const capacity=finite(h.actor.temporary)?h.actor.stamina+Math.max(0,h.actor.temporary):null;
    out.focus.push({targetId:h.id,target:h.name,stamina:h.actor.stamina,temporary:h.actor.temporary??null,...a,freeDamage:free.damage,freeChoices:free.choices,incrementalDamage:Math.round((a.damage-free.damage)*100)/100,remainingMalice:out.futurePool===null?null:out.futurePool-a.cost,coverage:capacity!==null&&capacity>0?a.damage/capacity:null});
  }
  out.focus.sort((a,b)=>b.choices.length-a.choices.length||b.damage-a.damage||a.cost-b.cost||(b.coverage??-1)-(a.coverage??-1)||a.target.localeCompare(b.target));
  const focus=out.focus[0];out.focusTieBreak='Maior fração da Stamina + temporária atual sob dano equivalente; não mede ameaça.';out.equivalentFocus=focus?out.focus.filter(x=>x.choices.length===focus.choices.length&&x.damage===focus.damage&&x.cost===focus.cost).map(x=>({id:x.targetId,name:x.target})):[];
  const byFocus=new Map((focus?.choices??[]).map(r=>[r.actorId,r]));
  // Support must precede its beneficiaries, but effects remain conditional.
  const plans=(advisor.futurePlans??[]).filter(p=>ids.has(p.actorId)&&finite(p.cost)&&p.cost>=0&&(p.cost===0||out.futurePool!==null&&p.cost<=out.futurePool));
  const support=new Map();
  for(const p of plans){
    if(!p.steps?.some(s=>s.name==='Get Reckless!'))continue;
    const beneficiaries=(p.beneficiaries??[]).filter(b=>b.remainingActivation&&ids.has(b.id)&&b.id!==p.actorId&&rows.some(r=>r.actorId===b.id));
    if(!beneficiaries.length)continue;
    const prev=support.get(p.actorId),protectedBuff=p.steps.some(s=>s.name==='Get Reckless!'&&s.cost===2);
    const item={planId:p.id,title:p.title,cost:p.cost,protectedBuff,beneficiaries:beneficiaries.map(b=>({id:b.id,name:b.name})),duration:'Até o início do próximo turno do Underboss',note:'Edge potencial, não aplicado à previsão de dano.'};
    if(!prev||item.beneficiaries.length>prev.beneficiaries.length||item.beneficiaries.length===prev.beneficiaries.length&&(Number(item.protectedBuff)>Number(prev.protectedBuff)||item.protectedBuff===prev.protectedBuff&&item.cost<prev.cost))support.set(p.actorId,item);
  }
  // Deterministic priority, not a commitment to a sequence. Avoid circular support
  // dependencies by treating support as a qualitative priority rather than a hard graph.
  for(const t of [...ready].sort((a,b)=>(support.get(b.id)?.beneficiaries.length??0)-(support.get(a.id)?.beneficiaries.length??0)||Number(byFocus.has(b.id))-Number(byFocus.has(a.id))||(byFocus.get(b.id)?.damage??0)-(byFocus.get(a.id)?.damage??0)||a.name.localeCompare(b.name))){
    const buff=support.get(t.id),attack=byFocus.get(t.id);
    const reposition=plans.find(p=>p.actorId===t.id&&p.spatial?.status==='path-found'&&p.steps?.length===1&&p.steps[0].action==='Move Action')??plans.find(p=>p.actorId===t.id&&p.id==='reposition'&&p.spatial?.status==='path-found');
    const fallback=plans.find(p=>p.actorId===t.id&&p.id.startsWith('charge-')&&p.spatial?.status==='path-found');
    out.order.push({id:t.id,name:t.name,role:t.actor.role,support:buff??null,attack:attack??null,reposition:!attack&&reposition?{title:reposition.title,destination:reposition.spatial.destination,cost:reposition.spatial.totalCost}:null,fallback:!attack&&fallback?{title:fallback.title,target:fallback.target,damage:fallback.directDamage,cost:fallback.cost}:null,reason:buff?'Suporte antes dos aliados com ataque calculado; confirmar benefício e risco.':attack?'Opção independente contra o alvo de foco.':'Sem ataque calculado contra o foco; avaliar reposicionamento/objetivos.'});
  }
  // Explicit alternative: choose one support script, then allocate independent
  // attacks with the remaining budget. Do not count that support actor twice or
  // estimate its own damage / Edge effects without a joint simulation.
  const lead=out.order.find(t=>t.support&&Number.isInteger(t.support.cost)&&t.support.cost<=budget);
  if(lead&&focus){
    const b=lead.support,allocation=allocate(rows.filter(r=>r.targetId===focus.targetId&&r.actorId!==lead.id),Math.max(0,budget-b.cost));
    out.supportAlternative={supportActor:lead.name,planId:b.planId,title:b.title,supportCost:b.cost,target:focus.target,attackCost:allocation.cost,attackDamage:allocation.damage,choices:allocation.choices,totalCost:b.cost+allocation.cost,remainingMalice:out.futurePool===null?null:out.futurePool-b.cost-allocation.cost,note:'Alternativa ao foco direto: exclui o dano próprio do suporte e não soma Edge ou outros efeitos hipotéticos.'};
  }
  // Round-scoped observed evidence only, no presumed buff or resource reservation.
  const session=report.combatMemory?.sessions?.find(s=>s.id===report.combatMemory.activeSessionId);
  const seen=(name)=>(session?.events??[]).filter(e=>e.activation?.round===c.round&&((e.type==='ABILITY_OBSERVED'&&e.name===name)||(e.type==='STEP_CONFIRMED'&&e.step?.name===name))).length>0;
  const canStart=t=>available(t)||active(t)&&!report.turnState?.locked&&!report.actionReconciliation?.movement?.events&&!report.actionReconciliation?.abilities?.length&&report.turnState?.actorId===t.id&&report.turnState.timing!=='closed'&&!report.turnState.events?.some(e=>['main','move','maneuver','defend'].includes(e.slot));
  const feature=(id,ancestry,detail,beneficiaries,extra={})=>{
    const holders=enemies.filter(t=>keywords(t).includes(ancestry)&&known(t,id)&&canStart(t)&&!members.get(t.id)?.groupId&&!t.actor.status?.includes('surprised')&&!(known(t,id)?.action==='triggered'&&t.actor.status?.includes('dazed')));
    if(!holders.length)return;
    const a=known(holders[0],id),cost=a.resource;
    if(!finite(cost)||cost<0)return;
    const observed=seen(a.name);
    out.malice.push({id,name:a.name,ancestry,cost,affordable:out.pool===null?null:out.pool>=cost,holders:holders.map(t=>({id:t.id,name:t.name,active:active(t)})),beneficiaries,observedThisRound:observed,detail,remaining:out.pool===null||out.pool<cost?null:out.pool-cost,deficit:out.pool===null?null:Math.max(0,cost-out.pool),...extra});
  };
  const goblins=enemies.filter(t=>keywords(t).includes('goblin'));
  const goblinBeneficiaries=goblins.map(t=>({id:t.id,name:t.name,remaining:available(t)||active(t),speed:t.actor.speed,rawSpeed:t.actor.prepared?.rawSpeed??null}));
  feature('goblin-mode','goblin','+2 Speed até o fim do round; confira timing, bônus já aplicado e condições. Nenhuma rota recalculada com esse bônus aqui.',goblinBeneficiaries,{duration:'Fim do round'});
  const humans=enemies.filter(t=>keywords(t).includes('human'));
  const humanHolders=humans.filter(t=>known(t,'exploit-opening')&&canStart(t)&&!members.get(t.id)?.groupId&&!t.actor.status?.some(x=>['surprised','dazed'].includes(x)));
  feature('exploit-opening','human','Edge nas habilidades dos humanos que agem nesse turno, Double Edge contra alvo com condição. Cada ativação individual é uma opção separada.',humanHolders.map(t=>({id:t.id,name:t.name,remaining:true})),{duration:'Fim da ativação',scope:'alternativas individuais',conditionedTargets:opponents.filter(t=>t.actor.status?.length).map(t=>t.name)});
  const healing=humans.filter(t=>t.actor.organization!=='minion'&&finite(t.actor.maxStamina)&&finite(t.actor.stamina)&&finite(t.actor.level)&&t.actor.maxStamina>t.actor.stamina).map(t=>({id:t.id,name:t.name,healing:Math.max(0,Math.min(t.actor.maxStamina-t.actor.stamina,5*t.actor.level))}));
  feature('staying-power','human','Recuperação potencial de Stamina de humanos não-minions; não inclui incapacitados fora da amostra elegível.',healing,{duration:'Imediato',potentialHealing:sum(healing,t=>t.healing)});
  const adjacent=opponents.map(h=>({id:h.id,name:h.name,adjacent:goblins.filter(t=>distance(t,h)===1).length})).filter(h=>h.adjacent>0);
  feature('tiny-stabs','goblin','Dano bruto potencial pela adjacência geométrica de goblins. Confirmar regras, alvos e imunidades.',adjacent,{duration:'Imediato',potentialGross:sum(adjacent,h=>h.adjacent)});
  // Isolated marginal Edge estimate only for supported power rolls with the same existing modifier assumptions.
  for(const m of out.malice){
    if(m.affordable===false)m.utility='indisponível';
    else if(m.id==='tiny-stabs'&&m.potentialGross===0||m.id==='staying-power'&&m.potentialHealing===0)m.utility='sem benefício identificado';
    else if(m.id==='goblin-mode'&&m.observedThisRound)m.utility='conferir uso anterior';
    else m.utility='situacional';
    if(m.id==='exploit-opening'){
      const holders=new Set(m.holders.map(t=>t.id));const comparisons=[];
      for(const c of [...rows,...(advisor.activeCandidates??[])].filter(c=>holders.has(c.actorId)&&c.spatial?.status==='path-found'&&c.legality?.budget?.status==='legal').slice(0,60)){
        const t=enemies.find(t=>t.id===c.actorId),h=opponents.find(t=>t.id===c.targetId),a=t?.actor.abilities?.find(a=>a.id===c.abilityId);
        if(!a||!h||!finite(c.estimate?.expectedNet)||!c.rollExtras||c.estimate.unknown?.length||!c.estimate.modifiers?.complete)continue;
        const edge=h.actor.status?.length?2:1;
        const e=evaluatePreparedAttack(t.actor,h.actor,a,c.rollExtras.edge+edge,c.rollExtras.bane);
        if(!finite(e?.expectedNet)||e.unknown?.length)continue;
        comparisons.push({actor:c.actor,target:c.target,ability:c.ability,base:c.estimate.expectedNet,withEdge:e.expectedNet,edge,gain:Math.round((e.expectedNet-c.estimate.expectedNet)*100)/100,combinedCost:c.cost+m.cost,affordable:out.pool===null?null:c.cost+m.cost<=out.pool});
      }
      m.marginal=comparisons.sort((a,b)=>b.gain-a.gain).slice(0,6);m.marginalNote='Variação de dano líquido direto em um ataque independente, sem simular outras ações, condições ou Free Strike fixo; não presume efeito aplicado. Baixo ganho direto: até 1 de dano médio nas opções acessíveis da amostra (heurística, não regra). Não acumular opções.';
      if(m.affordable===true&&m.marginal.length&&m.marginal.filter(x=>x.affordable===true).length&&m.marginal.filter(x=>x.affordable===true).every(x=>x.gain<=1))m.utility='baixo ganho direto na amostra';
    }
  }
  out.effects=goblinBeneficiaries.filter(t=>finite(t.speed)&&finite(t.rawSpeed)&&t.speed!==t.rawSpeed).map(t=>({id:t.id,name:t.name,preparedSpeed:t.speed,rawSpeed:t.rawSpeed,note:'Speed preparada diferente da base; origem e duração não inferidas.'}));
  if(seen('Goblin Mode'))out.notes.push('Uso/confirmação de Goblin Mode observado neste round; não prova aplicação. Use Speed preparada e confira repetição antes de gastar novamente.');
  if(seen('Get Reckless!'))out.notes.push('Get Reckless! observado neste round; Edge/proteção não são presumidos nem adicionados ao dano coletivo.');
  if(out.pool===null)out.notes.push('Malice desconhecida: concentração calculada apenas com opções gratuitas.');
  if(out.limited)out.notes.push('Busca coletiva limitada por quantidade de atores, alvos, opções ou Malice. Não é ótimo global.');
  return out;
}
