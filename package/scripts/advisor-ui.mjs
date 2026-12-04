import {actionTradeoff} from './tactical-consistency.mjs';
import {optionKey,consumedActions,extraMain,remainingBudget,stepStates,effectiveTarget} from './turn-state.mjs';
// Pure, escaped presentation of estimates. No rule or execution decisions in this layer.
const esc=v=>String(v??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=v=>Number.isFinite(v)?new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2}).format(v):'—';
const pct=v=>Number.isFinite(v)?fmt(v*100)+'%':'—';
const planNames={'in-range':'Atacar da posição atual','advance':'Advance + ataque','charge':'Charge','advance-charge':'Advance + Charge'};
const spatialNames={'path-found':'Rota encontrada','no-supported-path':'Sem rota no subconjunto','unsupported':'Geometria não suportada','unresolved':'Geometria indeterminada','search-limited':'Limite de busca'};
const pendingNames={'line-of-effect':'Line of Effect','spatial-path':'Caminho','cover-concealment':'Cover / Concealment','terrain-effects':'Efeitos de terreno','opportunity-attacks':'Opportunity Attacks','turn-timing':'Timing','specific-ability-rules':'Efeitos específicos','action-history':'Ações já consumidas'};
const tabs=[['advisor','Advisor'],['group','Grupo'],['malice','Malice'],['sheet','Ficha'],['log','Log'],['diagnostics','Diagnóstico']];
const cell=p=>p&&Number.isInteger(p.i)&&Number.isInteger(p.j)?'('+p.i+', '+p.j+')':'—';
const path=p=>Array.isArray(p)&&p.length?p.map(cell).join(' → '):'—';
const choose=(p,type)=>'<button class="tda-follow" type="button" data-cmd="turn-lock" data-choice="'+esc(optionKey(p,type))+'">Seguir este plano</button>';
const metric=(name,value)=>'<div class="tda-metric"><span>'+esc(name)+'</span><strong>'+esc(value)+'</strong></div>';
const list=items=>items.length?'<ul class="tda-note-list">'+items.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':'';
export function tabBar(view,s){
  const counts={advisor:(s.advisor?.candidates?.length??0)+(s.advisor?.activeCandidates?.length??0)+(s.advisor?.activePlans?.length??0)+(s.advisor?.futurePlans?.length??0),group:s.groupTactics?.ready?.length??0,malice:s.advisor?.maliceOptions?.length??0,log:s.combatMemory?.sessions?.reduce((n,x)=>n+x.events.filter(e=>e.type==='ACTIVATION_STARTED').length,0)??0,diagnostics:s.errors?.length??0};
  return '<nav class="tda-tabs" aria-label="Painéis do Tactical Director">'+tabs.map(([id,label])=>'<button type="button" data-cmd="tab" data-view="'+id+'" aria-pressed="'+(id===view)+'" class="'+(id===view?'is-active':'')+'">'+label+(id==='sheet'?'':' <span>'+counts[id]+'</span>')+'</button>').join('')+'</nav>';
}
export function candidateHTML(c,{primary=false,active=false,selectable=false}={}){
  const est=c.estimate??{},s=c.spatial,actual=s?.status==='path-found';
  const id=JSON.stringify([active?'current':'future',c.actorId,c.abilityId,c.targetId]);
  const displayDamage=Number.isFinite(est.expectedNet)?est.expectedNet:est.expected;
  const damageLabel=Number.isFinite(est.expectedNet)?'Dano líquido esperado':'Dano bruto esperado';
  const budget=c.legality?.budget?.status==='legal'?'Compatível com orçamento calculado':'Indeterminado';
  const route=actual&&s.destination?' • destino '+cell(s.destination):'';
  const cost=Number.isFinite(c.movementCost)?fmt(c.movementCost)+(actual?'':' (mínimo teórico)'):'—';
  const probabilities=Array.isArray(est.probabilities)?est.probabilities:[];
  const tiers=Array.isArray(est.tiers)?est.tiers:[];
  const rows=[0,1,2].map(i=>'<tr><th>Tier '+(i+1)+'</th><td>'+pct(probabilities[i])+'</td><td>'+fmt(tiers[i])+'</td><td>'+fmt(est.branches?.[i]?.net)+'</td><td>'+fmt(est.branches?.[i]?.transition?.staminaLoss)+'</td></tr>').join('');
  const gates=(est.gates??[]).map(g=>'<p>Potency '+esc(g.effectIndex+1)+': '+pct(g.potencyProbability)+' de superar o limiar (não garante a condição).</p>').join('');
  return '<article class="tda-card'+(primary?' tda-primary':'')+'">'+
    '<header class="tda-card-head"><span class="tda-kicker">'+(primary?'Melhor opção calculada':'Alternativa')+'</span><span class="tda-badge">Condicional</span></header>'+
    '<h3>'+esc(c.ability)+'</h3><p class="tda-actor-target">'+esc(c.actor)+' <span aria-hidden="true">→</span> '+esc(c.target)+'</p>'+
    '<p class="tda-plan"><strong>'+esc(planNames[c.plan]??c.plan)+'</strong>'+esc(route)+'</p>'+
    '<div class="tda-metrics">'+metric(damageLabel,fmt(displayDamage))+metric('Perda de Stamina',fmt(est.expectedStaminaLoss))+metric('Malice',fmt(c.cost))+metric('Movimento',cost)+'</div>'+
    '<p class="tda-route-state">'+esc(spatialNames[s?.status]??'Geometria não verificada')+' · '+esc(budget)+'</p>'+
    (c.tradeoff?.precludesAnotherMain||c.tradeoff?.converts?'<p class="tda-inline-warning">'+esc(c.tradeoff.note)+'</p>':'')+
    (active?'<p class="tda-inline-warning">Prévia: somente se as ações necessárias ainda estiverem disponíveis.</p>'+(selectable?choose(c,'attack'):''):'')+
    '<details data-state="'+esc(id)+'"><summary>Resultado por Tier, rota e justificativa</summary>'+
    '<p>Distância atual: '+fmt(c.distance)+' · Alcance: '+fmt(c.range)+' · Dano bruto: '+fmt(est.expected)+' · Crítico: '+pct(est.criticalProbability)+' · Score: '+fmt(c.score)+'</p>'+
    '<table class="tda-tier-table"><thead><tr><th>Tier</th><th>Chance</th><th>Bruto</th><th>Líquido</th><th>Stamina</th></tr></thead><tbody>'+rows+'</tbody></table>'+gates+
    (actual?'<p>Advance ('+fmt(s.advanceCost)+'): '+esc(path(s.advancePath))+'</p><p>Charge ('+fmt(s.chargeCost)+'): '+esc(path(s.chargePath))+'</p>':'')+
    '<p>Validações pendentes: '+esc((c.legality?.unresolved??[]).map(x=>pendingNames[x]??x).join(', ')||'—')+'</p>'+list(c.notes??[])+'</details></article>';
}
function cards(rows,active,selectable=false){
  return rows.slice(0,3).map((c,i)=>candidateHTML(c,{primary:i===0,active,selectable})).join('')+
    (rows.length>3?'<details data-state="'+(active?'current-more':'future-more')+'"><summary>Mais alternativas ('+(Math.min(rows.length,10)-3)+')</summary>'+rows.slice(3,10).map(c=>candidateHTML(c,{active,selectable})).join('')+'</details>':'');
}
export function turnPlanHTML(p,active=false){
  const b=p.beneficiaries??[],now=b.filter(x=>x.remainingActivation).length;
  const steps='<ol class="tda-note-list">'+p.steps.map(s=>'<li><b>'+esc(s.name)+'</b> · '+esc(s.action)+(s.cost?' · '+fmt(s.cost)+' Malice':'')+'<br>'+esc(s.detail)+'</li>').join('')+'</ol>';
  return '<article class="tda-card tda-primary"><header class="tda-card-head"><span class="tda-kicker">Plano de turno · '+esc(p.role??'geral')+'</span><span class="tda-badge">Condicional</span></header><h3>'+esc(p.title)+'</h3><p class="tda-actor-target">'+esc(p.actor)+(p.target?' → '+esc(p.target)+' (original)':'')+'</p>'+steps+
    '<div class="tda-metrics">'+metric('Dano direto líquido',fmt(p.directDamage))+metric('Malice total',fmt(p.cost))+metric('Malice restante (sim.)',fmt(p.remaining))+metric('Aliados beneficiados',b.length)+'</div>'+
    (b.length?'<p><b>Aliados:</b> '+esc(b.map(x=>x.name+(x.remainingActivation?' (ativação restante)':' (sem ativação restante confirmada)')).join(' · '))+'</p><p>Ativações restantes: '+now+' · Benefício coletivo não convertido em dano.</p>':'')+
    (p.tradeoff?.precludesAnotherMain||p.tradeoff?.converts?'<p class="tda-inline-warning">'+esc(p.tradeoff.note)+'</p>':'')+
    (active?choose(p,'plan'):'')+'<details data-state="'+esc(JSON.stringify([p.scope,p.actorId,p.id]))+'"><summary>Rota e condições do plano</summary>'+(p.spatial?'<p>Advance: '+esc(path(p.spatial.advancePath))+'</p><p>Charge: '+esc(path(p.spatial.chargePath))+'</p>':'')+list(p.notes??[])+'</details></article>';
}
function plans(rows,active=false){return rows.length?'<p class="tda-section-note">Planos de turno — alternativas independentes, não acumular os custos. Sem ranking comum de dano e suporte.</p>'+rows.slice(0,6).map(p=>turnPlanHTML(p,active)).join(''):'';}
const slotLabels={main:'Main Action',move:'Move Action',maneuver:'Maneuver',defend:'Defend',triggered:'Triggered Action',malice:'Malice',free:'Free Action','extra-main':'Main Action adicional'};
const cmd=(id,label,attributes='')=>'<button type="button" data-cmd="'+id+'" '+attributes+'>'+esc(label)+'</button>';
export function turnStateHTML(s){
  const t=s.turnState;if(!t)return '';
  const used=consumedActions(t),actor=s.tokens?.find(x=>x.id===t.actorId);
  const labels=['main','move','maneuver'].map(slot=>{
    const n=slot==='main'?used.filter(x=>x==='main'||x==='defend').length:used.filter(x=>x===slot).length;
    const can=actor?remainingBudget(actor,t,[slot]).status:'unknown';
    return metric(slotLabels[slot],n+' registrada(s) · '+(can==='illegal'?'sem orçamento':can==='legal'?'pode caber*':'indeterminado'));
  }).join('');
  return '<section class="tda-turn-state"><h3>Controle da ativação</h3>'+
    '<p class="tda-section-note">'+(t.baseline==='confirmed'?'Início confirmado pelo Director.':'Histórico inicial desconhecido. Confirme o início somente se nenhuma ação foi usada.')+' Janela inicial de Malice: '+esc({open:'confirmada aberta',closed:'encerrada',unknown:'não confirmada'}[t.timing])+'.</p>'+
    integrityHTML(s.activationSummaries?.current)+ '<div class="tda-metrics tda-ledger">'+labels+metric('Main extra / Triggered',extraMain(t)+' / '+t.events.filter(e=>e.slot==='triggered').length+' registradas')+'</div>'+
    '<p class="tda-section-note">*Orçamento teórico após registros manuais; conversões de ação são consideradas. Movimento parcial e reações não são validados.</p>'+
    '<div class="tda-turn-buttons">'+(t.baseline!=='confirmed'&&!t.events.length&&t.timing!=='closed'?cmd('turn-baseline','Confirmar início sem ações usadas'):'')+(t.timing!=='closed'?cmd('turn-close-timing','Encerrar janela inicial de Malice'):'')+'</div>'+
    '<details data-state="turn-ledger"><summary>Registrar outra ação / corrigir histórico ('+t.events.length+')</summary><div class="tda-turn-buttons">'+
    ['main','move','maneuver','defend','triggered','malice','extra-main','free'].map(slot=>cmd('turn-record',slotLabels[slot],'data-slot="'+slot+'"')).join('')+
    (t.events.length?cmd('turn-undo','Desfazer último registro'):'')+'</div><p class="tda-section-note">Registrar somente ações realmente executadas; não repetir uma etapa confirmada. Main extra: registrar apenas se concedida pela regra. Desfazer não reabre a janela de Malice.</p>'+
    list(t.events.map(e=>e.name+(e.slot==='skipped'?' · ignorada, sem consumo':e.slot==='observation'?' · observação classificada':e.slot==='extension'?' · sem novo slot':e.slot==='target'?' · declaração, sem novo slot':e.manual?' · manual':' · etapa confirmada')))+
    '<h4>Habilidades observadas no chat (não confirmadas)</h4>'+list(t.observations.map(o=>o.name+' · '+(slotLabels[o.slot]??'tipo a confirmar')))+
    '</details></section>';
}
export function lockedPlanHTML(s){
  const t=s.turnState,l=t?.locked;if(!l)return '';
  const p=l.plan,next=p.steps[l.cursor],checks=s.lockedChecks??{},done=!next,v=s.executionVerification?.current,states=stepStates(l),resolved=states.filter(x=>x!=='pending').length,skipped=states.filter(x=>x==='skipped').length;
  const warnings=(checks.messages??[]).filter(m=>!s.tacticalConsistency?.geometryCompatible||!m.startsWith('Posição atual diverge do destino original do Advance.'));
  const observed=next&&v?.steps?.[l.cursor]?.checks?.some(c=>c.kind==='ability'&&c.status==='consistent');
  const steps=p.steps.map((x,i)=>'<li class="tda-script-step '+(states[i]==='completed'?'is-done':states[i]==='skipped'?'is-skipped':i===l.cursor?'is-next':'is-pending')+'"><span class="tda-step-status">'+(states[i]==='completed'?'Concluída':states[i]==='skipped'?'Ignorada · sem consumo':i===l.cursor?'Próxima etapa':'Pendente')+'</span><b>'+esc(x.name)+'</b><small>'+esc(x.action)+(x.cost?' · '+fmt(x.cost)+' Malice planejada':'')+'</small><p>'+esc(x.detail)+'</p>'+verificationStep(v,i)+(states[i]==='pending'?'<div class="tda-turn-buttons">'+(i===l.cursor?'':cmd('turn-reconcile','Confirmar fora de ordem','data-index="'+i+'"'))+(s.actionReconciliation?.movement?.events&&s.actionReconciliation.moveSteps.includes(i)?cmd('turn-movement-step','Atribuir deslocamento a esta etapa','data-index="'+i+'"'):'')+cmd('turn-skip','Ignorar etapa','data-index="'+i+'"')+'</div>':'')+'</li>').join('');
  return '<article class="tda-card tda-primary tda-locked"><header class="tda-card-head"><span class="tda-kicker">Plano fixado · '+resolved+'/'+p.steps.length+'</span><span class="tda-badge">'+(done?(skipped?'Resolvido com etapas ignoradas':'Concluído'):'Em execução')+'</span></header><h3>'+esc(p.title)+'</h3>'+
    '<p class="tda-actor-target">'+esc(p.actor)+(p.target?' → '+esc(p.target):'')+'</p>'+
    '<p class="tda-callout">'+(done?'Roteiro resolvido. Você pode encerrar o turno no Foundry ou replanejar com o orçamento restante.':'O roteiro original permanece fixo durante as atualizações. Execute no Foundry e confirme cada etapa aqui.')+'</p>'+
    reconciliationHTML(s.actionReconciliation)+consistencyHTML(s.tacticalConsistency)+targetChoiceHTML(s)+
    (warnings.length?'<div class="tda-inline-warning"><b>Revisar antes de executar a próxima etapa</b>'+list(warnings)+'</div>':'')+
    (observed?'<p class="tda-inline-warning">Uso de habilidade correspondente observado nesta ativação. Confirme se esta etapa foi realmente executada.</p>':'')+
    (next?'<div class="tda-script-step is-next"><span class="tda-step-status">Próxima: '+(l.cursor+1)+'/'+p.steps.length+'</span><b>'+esc(next.name)+'</b><p>'+esc(next.detail)+'</p>'+verificationStep(v,l.cursor)+cmd('turn-complete','Confirmar etapa executada','data-index="'+l.cursor+'"')+'</div>':'')+
    '<ol class="tda-script">'+steps+'</ol><div class="tda-metrics">'+metric('Dano estimado na escolha',fmt(p.directDamage))+metric('Malice pendente (planejada)',fmt(checks.pendingCost))+metric('Malice atual',fmt(s.malice?.value))+metric('Aliados no plano original',p.beneficiaries?.length??0)+'</div>'+
    verificationHTML(v)+(done?remainingHTML(s):'')+(s.executionVerification?.missingCurrent?'<p class="tda-inline-warning">Histórico de seleção não retido; conferência indisponível.</p>':'')+
    '<details data-state="locked-route"><summary>Rota original e pressupostos</summary>'+(p.spatial?'<p>Advance: '+esc(path(p.spatial.advancePath))+'</p><p>Charge: '+esc(path(p.spatial.chargePath))+'</p>':'')+list(p.notes??[])+'<p>Estimativas e rota são do momento da escolha. Não são garantia de legalidade atual.</p></details>'+
    '<div class="tda-turn-buttons">'+cmd('turn-abandon',done?'Analisar ações restantes (liberar roteiro)':'Abandonar plano / replanejar')+'</div><small>As ações confirmadas permanecem no registro ao replanejar. O módulo não executa nem desfaz ações no Foundry.</small></article>';
}
export function advisorHTML(s){
  const a=s.advisor;
  if(!a)return (s.turnState?.locked?lockedPlanHTML(s)+turnStateHTML(s):'')+'<p class="tda-empty">Advisor indisponível. Consulte Diagnóstico. Roteiro original não foi recalculado.</p>';
  const unresolved=!!(s.actionReconciliation?.movement?.events||s.actionReconciliation?.abilities?.length);
  const active=a.activeEnemies??[],current=a.activeCandidates??[],future=a.candidates??[];
  const exclusions=a.excluded??[],activePlans=a.activePlans??[],futurePlans=a.futurePlans??[];
  const activeReasons=active.map(t=>({name:t.name,reasons:[...new Set(exclusions.filter(x=>x.actorId===t.id).map(x=>x.reason))]}));
  const currentSection=active.length?
    '<section class="tda-section"><h2>Turno atual</h2><p class="tda-current">'+esc(active.map(t=>t.name).join(' · '))+'</p><p class="tda-callout">Prévia condicional. O registro local considera ações confirmadas pelo Director; ações não registradas, movimento parcial e timing precisam ser conferidos.</p>'+
    (s.turnState?.locked?lockedPlanHTML(s):turnStateHTML(s)+reconciliationHTML(s.actionReconciliation)+(unresolved?'<p class="tda-inline-warning">Classifique as observações antes de fixar novo roteiro. As opções abaixo usam apenas ações registradas.</p>':'')+plans(activePlans,!!s.turnState&&!unresolved)+(current.length?cards(current,true,!!s.turnState&&!unresolved):activePlans.length?' <p class="tda-section-note">Sem ataque direto calculado no estado original; veja planos acima.</p>':'<p class="tda-empty">Nenhuma estimativa suportada para o monstro ativo.</p>'+list(activeReasons.flatMap(t=>t.reasons.map(r=>t.name+': '+r)))))+ (s.turnState?.locked?turnStateHTML(s):'')+(!s.turnState?'<p class="tda-section-note">Sem registro local: não rastreamos ações já usadas.</p>':'')+'</section>':
    '<section class="tda-section"><h2>Turno atual</h2><p class="tda-empty">Nenhum monstro ativo identificado. Selecione uma próxima ativação no Combat Tracker.</p></section>';
  return (a.opponentCount===0?'<p class="tda-inline-warning">Nenhum adversário elegível. Confira participantes e facções na aba Ficha; não há alvo ofensivo identificado.</p>':'')+currentSection+(s.turnState?.locked?'<details data-state="future-while-locked"><summary>Próximas ativações (consulta opcional)</summary>':'')+'<section class="tda-section"><h2>Próximas ativações <span class="tda-count">'+(future.length+futurePlans.length)+'</span></h2>'+
    '<p class="tda-section-note">Opções para monstros com ativações restantes, não para o turno já iniciado.</p>'+
    plans(futurePlans)+(future.length?cards(future,false):futurePlans.length?'':'<p class="tda-empty">Nenhuma opção calculada. Consulte Diagnóstico para os motivos.</p>')+
    '</section>'+(s.turnState?.locked?'</details>':'')+'<details data-state="advisor-notes"><summary>Escopo e limitações</summary>'+list(a.notes??[])+'</details>';
}
export function maliceHTML(s){
  const rows=s.advisor?.maliceOptions??[];
  return '<section class="tda-section"><h2>Malice disponível: '+fmt(s.malice?.value)+'</h2><p class="tda-callout">Catálogo de opções, não recomendação de gasto. Confirme timing, custo variável e usos anteriores.</p>'+
    (rows.length?rows.map(m=>'<article class="tda-card"><h3>'+esc(m.name)+'</h3><p><strong>'+fmt(m.cost)+' Malice</strong> · '+(m.affordable===true?'Saldo suficiente':m.affordable===false?'Saldo insuficiente':'Custo/saldo indeterminado')+'</p><p class="tda-section-note">'+esc(m.note??'Confirmar timing.')+'</p><p>'+esc([...new Set(m.actors??[])].join(', '))+'</p></article>').join(''):'<p class="tda-empty">Nenhuma habilidade compartilhada identificada.</p>')+'</section>';
}
export function diagnosticsHTML(s){
  const a=s.advisor;
  return '<section class="tda-section"><h2>Diagnóstico</h2><p>'+esc(s.scene?.name??'Sem cena')+' · Foundry '+esc(s.foundryVersion)+' · DS '+esc(s.systemVersion)+' · '+fmt(s.elapsedMs)+' ms</p>'+
    '<p>Combate: '+esc(s.combatDiagnostics?.reason)+' · Paredes: '+fmt(s.scene?.walls?.length)+' · Regiões: '+fmt(s.scene?.regions?.length)+'</p>'+
    (s.spatialDiagnostics?.queryUtilization!=null?'<p>Orçamento de consultas espaciais: '+fmt(s.spatialDiagnostics.queries)+' / '+fmt(s.spatialDiagnostics.limits.queries)+' ('+pct(s.spatialDiagnostics.queryUtilization)+')</p>':'')+
    '<h3>Erros ('+(s.errors?.length??0)+')</h3>'+list((s.errors??[]).map(x=>x.scope+': '+x.message))+
    '<h3>Exclusões ('+(a?.excluded?.length??0)+')</h3>'+list((a?.excluded??[]).map(x=>x.name+': '+x.reason))+
    '<h3>Avisos</h3>'+list([...(s.warnings??[]),...(a?.notes??[])])+'</section>';
}

const eventLabels={ACTION_EXTENDED:'Advance complementado',TARGET_DECLARED:'Alvo declarado',STEP_SKIPPED:'Etapa ignorada',ACTION_RECONCILED:'Observação classificada',ACTION_UNRECONCILED:'Observação não reconciliada',RECONCILIATION_CLEARED:'Observações classificadas',CONSISTENCY_CHANGED:'Consistência atualizada',SESSION_OPENED:'Sessão observada',SESSION_CLOSED:'Escopo encerrado',ACTIVATION_STARTED:'Ativação observada',ACTIVATION_ENDED:'Ativação deixou de ser atual',BASELINE_CONFIRMED:'Início confirmado',MALICE_WINDOW_CLOSED:'Janela de Malice encerrada',PLAN_SELECTED:'Plano escolhido',STEP_CONFIRMED:'Etapa confirmada',PLAN_COMPLETED:'Plano concluído',PLAN_ABANDONED:'Plano abandonado',PLAN_RELEASED:'Roteiro liberado',ACTION_RECORDED:'Ação registrada',RECORD_UNDONE:'Registro desfeito',ABILITY_OBSERVED:'Habilidade observada (não confirmada)',PLAN_WARNING:'Advertência',PLAN_WARNING_CLEARED:'Advertências removidas',MALICE_CHANGED:'Malice observada',POSITION_CHANGED:'Posição observada',STAMINA_CHANGED:'Stamina observada',ACTOR_STATE_CHANGED:'Condições/Speed observadas',TOKEN_OBSERVED:'Token observado',TOKEN_NO_LONGER_OBSERVED:'Token deixou de ser observado'};
const signed=n=>Number.isFinite(n)?(n>0?'+':'')+fmt(n):'—';
function logDetail(e){
  switch(e.type){
    case 'PLAN_SELECTED':return (e.plan?.title??'Plano')+' · '+fmt(e.plan?.cost)+' Malice planejada · dano estimado '+fmt(e.plan?.directDamage);
    case 'STEP_CONFIRMED':return e.step?.name+(e.outOfOrder?' · fora de ordem':'')+(e.evidenceSeqs?.length?' · evidências #'+e.evidenceSeqs.join(', #'):'')+(e.target?' · alvo declarado '+e.target.name:'');
    case 'STEP_SKIPPED':return e.step?.name+' · sem consumo';
    case 'ACTION_EXTENDED':return (e.event?.name??'')+' · sem novo slot · evidências #'+(e.event?.evidenceSeqs??[]).join(', #');
    case 'TARGET_DECLARED':return e.targetName??'';
    case 'ACTION_RECONCILED':return e.event?.name??'';
    case 'ACTION_UNRECONCILED':return (e.movement?.events?fmt(e.movement.observed)+' squares não atribuídos · ':'')+(e.abilities??[]).map(x=>x.name).join(', ');
    case 'CONSISTENCY_CHANGED':return e.assessment?.step+' · '+e.assessment?.status+' · '+(e.assessment?.messages??[]).map(x=>x.message).join(' · ');
    case 'PLAN_COMPLETED':case 'PLAN_ABANDONED':case 'PLAN_RELEASED':return e.title??'';
    case 'ABILITY_OBSERVED':return e.name??'';
    case 'ACTION_RECORDED':case 'RECORD_UNDONE':return e.event?.name??'';
    case 'MALICE_CHANGED':return fmt(e.before)+' → '+fmt(e.after)+' ('+signed(e.delta)+')';
    case 'POSITION_CHANGED':return e.name+' · '+(e.before?.cells?.length?path(e.before.cells):'—')+' → '+(e.after?.cells?.length?path(e.after.cells):'—');
    case 'STAMINA_CHANGED':return e.name+' · '+fmt(e.before?.stamina)+' → '+fmt(e.after?.stamina)+' ('+signed(e.delta)+') · Temp '+fmt(e.before?.temporary)+' → '+fmt(e.after?.temporary);
    case 'ACTOR_STATE_CHANGED':return e.name+' · Speed '+fmt(e.before?.speed)+' → '+fmt(e.after?.speed)+' · '+(e.after?.conditions?.join(', ')||'—');
    case 'PLAN_WARNING':return (e.messages??[]).join(' · ');
    case 'SESSION_CLOSED':case 'ACTIVATION_ENDED':return e.reason??'';
    default:return e.name??'';
  }
}
function eventRow(e){
  return '<li><b>'+esc(eventLabels[e.type]??e.type)+'</b> · '+esc(logDetail(e))+(e.causality==='unassigned'?' <small>(sem atribuição causal)</small>':'')+'<small> #'+esc(e.seq)+'</small></li>';
}
function activationCard(serial,events,current,session,verification=[],summaries=[]){
  const a=events[0]?.activation,final=events.findLast(e=>e.type==='ACTIVATION_ENDED')?.finalState,live=current?.serial===serial?current:null;
  const state=live??final,plans=events.filter(e=>e.type==='PLAN_SELECTED');
  const first=events.find(e=>e.type==='ACTIVATION_STARTED')?.observedBoundary,last=live?session.latest:events.findLast(e=>e.type==='ACTIVATION_ENDED')?.observedBoundary;
  const confirmed=state?.events?.length??null,locked=state?.locked;
  const status=live?'Atual':final?'Encerrada no registro':'Registro parcial';
  return '<details class="tda-log-activation" data-state="log-'+session.id+'-'+serial+'"><summary><b>Round '+esc(a?.round)+' · '+esc(a?.name)+' — '+status+'</b></summary>'+
    '<p>Planos escolhidos: '+plans.length+' · Ações confirmadas no registro: '+fmt(confirmed)+'</p><p>Malice observada na ativação: '+fmt(first?.malice)+' → '+fmt(last?.malice)+'</p>'+
    (locked?'<p>Último roteiro: '+esc(locked.plan?.title)+' · '+esc(stepStates(locked).filter(x=>x!=='pending').length)+'/'+esc(locked.plan?.steps?.length)+' etapas</p>':'')+
    (plans.length?'<p>Roteiros: '+esc(plans.map(e=>e.plan?.title).join(' → '))+'</p>':'')+
    activationSummaryHTML(summaries.find(x=>x.serial===serial))+
    verification.filter(v=>v.serial===serial).map(v=>verificationHTML(v,{history:true})).join('')+
    '<ol class="tda-note-list">'+events.slice(-60).map(eventRow).join('')+'</ol>'+(events.length>60?'<p>Eventos anteriores disponíveis no JSON.</p>':'')+'</details>';
}
export function combatLogHTML(s){
  const m=s.combatMemory;
  if(!m?.sessions?.length)return '<section class="tda-section"><h2>Combat Log</h2><p class="tda-empty">Nenhum combate observado nesta sessão.</p></section>';
  const sections=[...m.sessions].reverse().map(session=>{
    const groups=new Map(),ungrouped=[];
    for(const e of session.events){if(e.activation){const k=e.activation.serial;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(e);}else ungrouped.push(e);}
    const current=session.id===m.activeSessionId?s.turnState:null;
    const activations=[...groups.entries()].reverse();
    return '<section class="tda-section"><h3>'+esc(session.sceneName??session.sceneId)+' · '+(session.id===m.activeSessionId?'Sessão atual':'Segmento anterior')+'</h3>'+
      '<div class="tda-metrics">'+metric('Malice inicial observada',fmt(session.initial?.malice))+metric('Última Malice observada',fmt(session.latest?.malice))+'</div>'+
      '<p>'+session.events.length+' eventos retidos · '+session.droppedEvents+' descartados pelo limite'+(session.latest?.partial?' · Amostragem parcial':'')+'</p>'+
      activations.slice(0,20).map(([serial,events])=>activationCard(serial,events,current,session,s.executionVerification?.sessions?.find(x=>x.sessionId===session.id)?.plans??[],s.activationSummaries?.sessions?.find(x=>x.sessionId===session.id)?.activations??[])).join('')+(activations.length>20?'<p>Mais ativações no JSON.</p>':'')+
      '<details data-state="log-combat-'+session.id+'"><summary>Alterações gerais / entre ativações ('+ungrouped.length+')</summary><ol class="tda-note-list">'+ungrouped.slice(-60).map(eventRow).join('')+'</ol>'+(ungrouped.length>60?'<p>Eventos anteriores disponíveis no JSON.</p>':'')+'</details></section>';
  }).join('');
  return '<section class="tda-section"><h2>Combat Log</h2><p class="tda-callout">Memória local da sessão. Alterações de Stamina, posição e Malice são observações, não prova de autoria ou de ação consumida. Histórico anterior à primeira amostragem é desconhecido. Recarregar o navegador apaga a memória.</p><p>Segmentos descartados: '+fmt(m.droppedSessions)+' · Erros de captura: '+fmt(m.errors)+'</p></section>'+sections;
}

const verificationLabels={consistent:'Compatível',divergence:'Divergência',unknown:'Não verificado',pending:'Pendente'};
function verificationCheck(c){
  let detail=c.detail;
  if(c.kind==='malice')detail+=' Reduções: '+fmt(c.decreases)+' · ganhos: '+fmt(c.increases)+' · saldo '+fmt(c.baseline)+' → '+fmt(c.end)+'.';
  if(c.kind==='speed')detail+=' '+(c.targets??[]).map(t=>t.name+': '+fmt(t.baseline)+' → '+fmt(t.actual)+' (esperado '+fmt(t.expected)+')').join(' · ');
  if(c.kind==='target')detail+=' Original: '+(c.target?.plannedName??'—')+' · declarado: '+(c.target?.name??'—')+' · distância '+fmt(c.geometry?.distance)+' / alcance '+fmt(c.geometry?.range)+'.';
  if(c.kind==='historical-conflict')detail+=' '+(c.messages??[]).map(m=>m.message).join(' · ');
  if(c.kind==='movement')detail+=' Planejado: '+fmt(c.plannedCost)+' de custo · observado: '+fmt(c.observed)+' squares · limite simulado: '+fmt(c.simulatedCap)+' · Speed registrada: '+fmt(c.recordedSpeed)+(c.remainingUpperBound!==null?' · restante teórico (máx.): '+fmt(c.remainingUpperBound):'')+(c.possibleExcessObserved?' · possível excesso de '+fmt(c.observedExcess)+' sq em relação à Speed observada estável':'')+(c.remainingObservedUpperBound!=null?' · restante geométrico máx. pela Speed observada: '+fmt(c.remainingObservedUpperBound):'')+(c.possibleExcess?' · possível excesso sobre simulação':'')+(c.destinationDiffers?' · destino divergente':'')+'.';
  return '<li class="tda-verification-'+esc(c.status)+'"><b>'+esc(verificationLabels[c.status]??c.status)+'</b> · '+esc(detail)+'</li>';
}
function verificationStep(v,i){
  const step=v?.steps?.[i];
  return step?.checks?.length?'<ul class="tda-note-list tda-verification">'+step.checks.map(verificationCheck).join('')+'</ul>':'';
}
export function verificationHTML(v,{history=false}={}){
  if(!v)return '';
  const m=v.malice,g=v.movement,done=v.status==='completed';
  const title=v.status==='resolved'?'Roteiro resolvido com etapas ignoradas':done?(v.verdict==='divergence'?'Concluído com divergências observadas':v.verdict==='unknown'?'Concluído com verificações pendentes':'Concluído · evidências compatíveis'):'Conferência observacional do plano';
  return '<section class="tda-verification-summary"><h4>'+esc(title)+'</h4>'+
    '<div class="tda-metrics">'+metric('Malice planejada / reduzida',fmt(m.plannedTotal)+' / '+fmt(m.decreases))+metric('Ganhos observados',fmt(m.increases))+metric('Movimento observado',g.geometrySupported?fmt(g.observed)+' sq':'—')+metric('Orçamento simulado',fmt(g.simulatedCap)+' sq')+'</div>'+
    (g.warning?'<p class="tda-inline-warning">'+esc(g.warning)+'</p>':'')+
    (v.quality!=='sampled'?'<p class="tda-inline-warning">Histórico parcial ou corrigido; comparação limitada.</p>':'')+
    (v.target?.staminaChanges?.length?'<p>Variações de Stamina do alvo no roteiro: '+esc(v.target.staminaChanges.map(x=>(x.name??'Alvo')+' '+signed(x.delta)).join(', '))+' (sem atribuição causal).</p>':'')+
    (v.target?.otherStamina?.length?'<p>Outras variações de Stamina no intervalo: '+esc(v.target.otherStamina.map(x=>x.name+' '+signed(x.delta)).join(', '))+' · sem atribuição causal.</p>':'')+
    '<p class="tda-section-note">Deslocamento amostrado não é custo real; reduções de Malice e efeitos não provam autoria. Confirmação continua manual.</p>'+
    (history?'<details data-state="verification-'+esc(v.serial)+'-'+esc(v.lockId)+'"><summary>Conferência por etapa · '+esc(v.title)+'</summary>'+v.steps.map((s,i)=>'<p><b>'+esc(s.name)+'</b> · '+(s.state==='skipped'?'Ignorada':s.confirmed?'Confirmada':'Não confirmada')+'</p>'+verificationStep(v,i)).join('')+'</details>':'')+'</section>';
}

function activationSummaryHTML(a){
  if(!a)return '';
  return integrityHTML(a)+'<div class="tda-section-note"><b>Ativação completa (não apenas o roteiro)</b><p>Deslocamento geométrico observado: '+fmt(a.movement?.observed)+' squares'+(a.afterLastCompletion?' · Após última conclusão: '+fmt(a.afterLastCompletion.observed)+' squares':'')+'. Não representa custo nem comprova Advance.</p>'+(a.unassignedMovement?.events?'<p>Deslocamento ainda não atribuído: '+fmt(a.unassignedMovement.observed)+' squares'+(a.unassignedMovement.possibleExcess?' · possível excesso de '+fmt(a.unassignedMovement.excess)+' se for um único movimento':'')+'.</p>':'')+list((a.confirmedActions??[]).map(e=>e.name+(e.manual?' · registro manual':' · roteiro')))+(a.quality==='partial'?'<p>Histórico parcial.</p>':'')+'</div>';
}
function remainingHTML(s){
  const t=s.turnState,actor=s.tokens?.find(x=>x.id===t?.actorId);
  if(!actor)return '';
  const used=consumedActions(t),labels=['main','move','maneuver'].map(slot=>{const x=actionTradeoff(actor,t,[slot]);return metric(slotLabels[slot],x.status==='legal'?(x.minionSecondMove?'Segunda Move · exclui Main':x.converts?'Conversão de Main':x.precludesAnotherMain?'Pode caber · exclui outra Main':'Pode caber*'):x.status==='illegal'?'Sem orçamento':'Indeterminado');}).join('');
  const count=(s.advisor?.activePlans?.length??0)+(s.advisor?.activeCandidates?.length??0);
  return '<section class="tda-turn-state"><h3>Ações restantes registradas</h3><div class="tda-metrics">'+labels+metric('Speed preparada',fmt(actor.actor.speed))+'</div><p>*Após '+used.length+' ações registradas; verifique ações não confirmadas, condições e conversões. '+count+' opções calculadas ao liberar o roteiro. O histórico permanece.</p>'+activationSummaryHTML(s.activationSummaries?.current)+'</section>';
}
export function groupHTML(s){
  const g=s.groupTactics;
  if(!g||g.status==='unsupported')return '<section class="tda-section"><h2>Estratégia coletiva</h2><p class="tda-empty">Requer combate iniciado, iniciativa padrão e geometria suportada.</p></section>';
  if(g.status==='no-opponents')return '<section class="tda-section"><h2>Estratégia coletiva</h2><p class="tda-inline-warning">Nenhum adversário elegível. Confira participantes e facções na aba Ficha.</p></section>';
  const focus=g.focus[0];
  const focusCard=f=>'<article class="tda-card"><h3>'+esc(f.target)+'</h3><div class="tda-metrics">'+metric('Dano somado (cond.)',fmt(f.damage))+metric('Dano sem Malice',fmt(f.freeDamage))+metric('Malice conjunta',fmt(f.cost))+metric('Saldo simulado',fmt(f.remainingMalice))+'</div><p>Stamina: '+fmt(f.stamina)+' · Temp: '+fmt(f.temporary)+' · '+f.choices.length+' atacantes independentes.</p>'+list(f.choices.map(x=>x.actor+' · '+x.ability+' · '+fmt(x.damage)+' dano · '+fmt(x.cost)+' Malice'))+'<details data-state="group-free-'+esc(f.targetId)+'"><summary>Alternativa sem Malice</summary>'+list(f.freeChoices.map(x=>x.actor+' · '+x.ability+' · '+fmt(x.damage)))+'</details></article>';
  const maliceCards=(g.malice??[]).map(m=>'<article class="tda-card"><h3>'+esc(m.name)+' · '+fmt(m.cost)+' Malice</h3><p>'+esc(m.ancestry)+' · '+(m.affordable===true?'Saldo suficiente':m.affordable===false?'Saldo insuficiente':'Saldo desconhecido')+' · '+esc(m.duration)+'</p><p>'+esc(m.detail)+'</p><p><b>Possíveis executores:</b> '+esc(m.holders.map(t=>t.name).join(', '))+'</p><p><b>Beneficiários / alvos potenciais:</b> '+esc(m.beneficiaries.map(t=>t.name+(t.remaining===false?' (sem ativação restante)':'')+(Number.isFinite(t.healing)?' +'+t.healing+' Stamina':'')+(Number.isFinite(t.adjacent)?' ('+t.adjacent+' adjacentes)':'')).join(', ')||'Nenhum identificado')+'</p>'+(m.conditionedTargets?.length?'<p>Alvos com condições: '+esc(m.conditionedTargets.join(', '))+'</p>':'')+(Number.isFinite(m.potentialHealing)?'<p>Recuperação potencial: '+fmt(m.potentialHealing)+'</p>':'')+(Number.isFinite(m.potentialGross)?'<p>Dano bruto potencial: '+fmt(m.potentialGross)+'</p>':'')+(m.utility?'<p><b>Utilidade:</b> '+esc(m.utility)+'</p>':'')+(m.marginal?.length?'<details><summary>Ganho marginal de Edge</summary>'+list(m.marginal.map(x=>x.actor+' · '+x.ability+' → '+x.target+': '+fmt(x.base)+' → '+fmt(x.withEdge)+' ('+signed(x.gain)+') · '+fmt(x.combinedCost)+' Malice no total'+(x.affordable===false?' · saldo insuficiente':'')))+'<p>'+esc(m.marginalNote)+'</p></details>':'')+(m.observedThisRound?'<p class="tda-inline-warning">Uso/confirmação observado neste round. Confira repetição e efeitos atuais.</p>':'')+'<p>'+(m.deficit>0?'Faltam '+fmt(m.deficit)+' Malice':'Saldo se usada isoladamente: '+fmt(m.remaining))+'</p></article>').join('');
  return '<section class="tda-section"><h2>Estratégia coletiva</h2><p class="tda-callout">Prioridades condicionais, não ordem obrigatória. Não modifica iniciativa ou roteiro fixado. Recalcule entre ativações.</p><div class="tda-metrics">'+metric('Ativações individuais restantes',g.ready.length)+metric('Adversários elegíveis',g.opponents)+metric('Malice compartilhada',fmt(g.pool))+metric('Malice após roteiro fixado',fmt(g.futurePool))+'</div>'+
    (g.limited?'<p class="tda-inline-warning">Busca limitada; veja premissas.</p>':'')+(g.pendingLockedCost?'<p>Reserva teórica do roteiro fixado: '+fmt(g.pendingLockedCost)+' Malice; confirmar gastos já feitos.</p>':'')+'<h3>Prioridade de ativação</h3><ol class="tda-note-list">'+g.order.map(t=>'<li><b>'+esc(t.name)+'</b> · '+esc(t.reason)+(t.reposition?'<p>Reposicionamento: '+esc(cell(t.reposition.destination))+' · '+fmt(t.reposition.cost)+' de custo</p>':'')+(t.fallback?'<p>'+esc(t.fallback.title)+' → '+esc(t.fallback.target)+' · '+fmt(t.fallback.damage)+' dano condicional</p>':'')+(t.support?'<p>'+esc(t.support.title)+' · '+fmt(t.support.cost)+' Malice · '+esc(t.support.beneficiaries.map(b=>b.name).join(', '))+' · '+esc(t.support.duration)+'</p>':'')+'</li>').join('')+'</ol>'+
    '<h3>Concentração de ataques</h3><p>Uma opção por criatura, reserva conjunta de Malice. Alternativas independentes no estado atual; não incluem sinergias presumidas, nem garantem dano ou legalidade conjunta.</p>'+(g.equivalentFocus?.length>1?'<p class="tda-callout">Eficiência ofensiva equivalente pelos critérios atuais: '+esc(g.equivalentFocus.map(t=>t.name).join(' · '))+'. '+esc(g.focusTieBreak??'Desempate de apresentação, não preferência tática demonstrada.')+'</p>':'')+(focus?focusCard(focus):'<p>Nenhum ataque com rota e dano líquido suportados contra alvo elegível.</p>')+(g.focus.length>1?'<details data-state="group-other-focus"><summary>Outros alvos de foco</summary>'+g.focus.slice(1).map(focusCard).join('')+'</details>':'')+
    (g.supportAlternative?'<article class="tda-card"><h3>Alternativa: suporte antes dos ataques</h3><p>'+esc(g.supportAlternative.supportActor+' · '+g.supportAlternative.title+' → '+g.supportAlternative.target)+'</p><div class="tda-metrics">'+metric('Malice suporte + ataques',fmt(g.supportAlternative.totalCost))+metric('Dano dos demais (cond.)',fmt(g.supportAlternative.attackDamage))+metric('Saldo simulado',fmt(g.supportAlternative.remainingMalice))+'</div>'+list(g.supportAlternative.choices.map(x=>x.actor+' · '+x.ability+' · '+fmt(x.cost)+' Malice'))+'<p>'+esc(g.supportAlternative.note)+'</p></article>':'')+
    '<h3>Malice — oportunidades coletivas</h3><p>Custos independentes, concorrentes com a concentração de ataques. Não somar sem conferir o saldo.</p>'+(maliceCards||'<p>Nenhum efeito coletivo conhecido com possível executor.</p>')+
    '<details data-state="group-limits"><summary>Premissas e exclusões</summary>'+list(g.notes??[])+list(g.excluded.map(t=>t.name+': '+t.reason))+'</details></section>';
}

export function consistencyHTML(c){
  if(!c)return '';
  const labels={compatible:'Geometria compatível',review:'Conferir premissa',conflict:'Conflito identificado',unknown:'Não resolvido'};
  return '<section class="tda-verification-summary"><h4>Próxima etapa — '+esc(labels[c.status]??c.status)+'</h4>'+list(c.messages.map(x=>x.message))+
    (c.alternatives.length?'<details data-state="consistency-alternatives"><summary>Alternativas atuais (não substituem o roteiro)</summary>'+c.alternatives.map(a=>'<p>'+esc(a.name)+' → '+esc(a.target)+' · '+fmt(a.route?.totalCost)+' de custo · destino '+esc(cell(a.route?.destination))+'</p>').join('')+'<p>Libere o roteiro para selecionar outra opção. Confira a legalidade.</p></details>':'')+'</section>';
}

export function reconciliationHTML(r){
  if(!r)return '';
  const m=r.movement,a=r.abilities??[];
  if(!m?.events&&!a.length)return '';
  return '<section class="tda-verification-summary"><h4>Observações não reconciliadas</h4><p>Confirme apenas ações realizadas. A classificação não executa nem desfaz ações no Foundry.</p>'+
    (m?.events?'<div class="tda-inline-warning"><b>Deslocamento observado: '+fmt(m.observed)+' squares</b><p>Speed estável amostrada: '+fmt(m.stableSpeed)+(m.possibleExcess?' · possível excesso de '+fmt(m.excess)+' se for um único Advance/Charge':'')+'. '+esc(m.note)+'</p><div class="tda-turn-buttons">'+(r.extendable??[]).map(x=>cmd('turn-movement-extend','Complementar '+x.name+' (#'+(x.actionIndex+1)+', '+fmt(x.observed)+' sq)','data-action-index="'+x.actionIndex+'"')).join('')+cmd('turn-movement-record','Registrar Advance / nova Move Action')+cmd('turn-evidence-dismiss','Classificar sem consumo de ação','data-kind="movement"')+'</div></div>':'')+
    a.map(x=>'<div class="tda-script-step"><b>'+esc(x.name)+'</b><p>'+(x.matchingSteps.length===1?'Corresponde à etapa '+(x.matchingSteps[0]+1):x.matchingSteps.length>1?'Correspondência ambígua; escolha a etapa.':'Sem etapa correspondente')+' · invocação não comprova resolução.</p><div class="tda-turn-buttons">'+(x.matchingSteps.length===1||!x.matchingSteps.length&&x.recordableSlot?cmd('turn-ability-record','Confirmar ação observada','data-seq="'+x.seq+'"'):'')+cmd('turn-evidence-dismiss','Não atribuir ação','data-seq="'+x.seq+'"')+'</div></div>').join('')+
    (r.partial?'<p>Histórico parcial; evidência incompleta.</p>':'')+'</section>';
}

function targetChoiceHTML(s){
  const c=s.tacticalConsistency,l=s.turnState?.locked;
  if(!l||!c?.targetChoices?.length)return '';
  const declared=effectiveTarget(s.turnState,c.index);
  return '<details data-state="target-choice"><summary>Alvo declarado: '+esc(declared?.name??'—')+' · trocar sem alterar plano</summary><p>Original: '+esc(l.plan.target)+' · declarar alvo não executa a habilidade. Distância geométrica atual, não prova de alcance/Line of Effect.</p>'+c.targetChoices.map(x=>'<p>'+esc(x.name)+' · distância '+fmt(x.distance)+' / alcance '+fmt(x.range)+' '+(x.id===declared?.id?'(declarado)':cmd('turn-target','Declarar '+x.name,'data-index="'+c.index+'" data-target="'+esc(x.id)+'"'))+'</p>').join('')+'</details>';
}
export function integrityHTML(a){
  if(!a)return '';
  const b=a.budget;
  return '<section class="tda-verification-summary"><h4>Integridade da ativação</h4>'+(b?'<p class="'+(b.status==='illegal'?'tda-inline-warning':'tda-section-note')+'">Orçamento estrutural: '+esc(b.status==='illegal'?'Conflito registrado':b.status==='legal'?'Compatível com o registro':'Indeterminado')+' · '+esc(b.reason)+'. '+esc(b.note)+'</p>':'')+
    (a.advances??[]).map(x=>'<p><b>'+esc(x.name)+'</b> · '+fmt(x.observed)+' squares associados · Speed amostrada '+fmt(x.stableSpeed)+(x.possibleExcess?' · possível excesso de '+fmt(x.excess)+' squares':'')+' · um slot registrado.</p>').join('')+
    (a.targets??[]).map(t=>'<p>Alvo original: '+esc(t.plannedName)+' · declarado: '+esc(t.name)+' · geometria na confirmação: '+esc(t.geometry?.status??'unknown')+' ('+fmt(t.geometry?.distance)+' / '+fmt(t.geometry?.range)+'). Não prova alvo efetivo.</p>').join('')+
    (a.historicalConflicts?.length?'<details data-state="activation-conflicts-'+esc(a.serial)+'"><summary>Conflitos históricos ('+a.historicalConflicts.length+') — confirmação não comprova resolução</summary>'+list(a.historicalConflicts.map(x=>x.step+': '+(x.messages??[]).map(m=>m.message).join(' · ')))+'</details>':'')+'</section>';
}
