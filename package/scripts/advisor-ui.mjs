// Pure, escaped presentation of estimates. No rule or execution decisions in this layer.
const esc=v=>String(v??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=v=>Number.isFinite(v)?new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2}).format(v):'—';
const pct=v=>Number.isFinite(v)?fmt(v*100)+'%':'—';
const planNames={'in-range':'Atacar da posição atual','advance':'Advance + ataque','charge':'Charge','advance-charge':'Advance + Charge'};
const spatialNames={'path-found':'Rota encontrada','no-supported-path':'Sem rota no subconjunto','unsupported':'Geometria não suportada','unresolved':'Geometria indeterminada','search-limited':'Limite de busca'};
const pendingNames={'line-of-effect':'Line of Effect','spatial-path':'Caminho','cover-concealment':'Cover / Concealment','terrain-effects':'Efeitos de terreno','opportunity-attacks':'Opportunity Attacks','turn-timing':'Timing','specific-ability-rules':'Efeitos específicos','action-history':'Ações já consumidas'};
const tabs=[['advisor','Advisor'],['malice','Malice'],['sheet','Ficha'],['diagnostics','Diagnóstico']];
const cell=p=>p&&Number.isInteger(p.i)&&Number.isInteger(p.j)?'('+p.i+', '+p.j+')':'—';
const path=p=>Array.isArray(p)&&p.length?p.map(cell).join(' → '):'—';
const metric=(name,value)=>'<div class="tda-metric"><span>'+esc(name)+'</span><strong>'+esc(value)+'</strong></div>';
const list=items=>items.length?'<ul class="tda-note-list">'+items.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':'';
export function tabBar(view,s){
  const counts={advisor:(s.advisor?.candidates?.length??0)+(s.advisor?.activeCandidates?.length??0)+(s.advisor?.activePlans?.length??0)+(s.advisor?.futurePlans?.length??0),malice:s.advisor?.maliceOptions?.length??0,diagnostics:s.errors?.length??0};
  return '<nav class="tda-tabs" aria-label="Painéis do Tactical Director">'+tabs.map(([id,label])=>'<button type="button" data-cmd="tab" data-view="'+id+'" aria-pressed="'+(id===view)+'" class="'+(id===view?'is-active':'')+'">'+label+(id==='sheet'?'':' <span>'+counts[id]+'</span>')+'</button>').join('')+'</nav>';
}
export function candidateHTML(c,{primary=false,active=false}={}){
  const est=c.estimate??{},s=c.spatial,actual=s?.status==='path-found';
  const id=JSON.stringify([active?'current':'future',c.actorId,c.abilityId,c.targetId]);
  const displayDamage=Number.isFinite(est.expectedNet)?est.expectedNet:est.expected;
  const damageLabel=Number.isFinite(est.expectedNet)?'Dano líquido esperado':'Dano bruto esperado';
  const budget=c.legality?.budget?.status==='legal'?'Compatível com turno completo':'Indeterminado';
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
    (active?'<p class="tda-inline-warning">Prévia: somente se as ações necessárias ainda estiverem disponíveis.</p>':'')+
    '<details data-state="'+esc(id)+'"><summary>Resultado por Tier, rota e justificativa</summary>'+
    '<p>Distância atual: '+fmt(c.distance)+' · Alcance: '+fmt(c.range)+' · Dano bruto: '+fmt(est.expected)+' · Crítico: '+pct(est.criticalProbability)+' · Score: '+fmt(c.score)+'</p>'+
    '<table class="tda-tier-table"><thead><tr><th>Tier</th><th>Chance</th><th>Bruto</th><th>Líquido</th><th>Stamina</th></tr></thead><tbody>'+rows+'</tbody></table>'+gates+
    (actual?'<p>Advance ('+fmt(s.advanceCost)+'): '+esc(path(s.advancePath))+'</p><p>Charge ('+fmt(s.chargeCost)+'): '+esc(path(s.chargePath))+'</p>':'')+
    '<p>Validações pendentes: '+esc((c.legality?.unresolved??[]).map(x=>pendingNames[x]??x).join(', ')||'—')+'</p>'+list(c.notes??[])+'</details></article>';
}
function cards(rows,active){
  return rows.slice(0,3).map((c,i)=>candidateHTML(c,{primary:i===0,active})).join('')+
    (rows.length>3?'<details data-state="'+(active?'current-more':'future-more')+'"><summary>Mais alternativas ('+(Math.min(rows.length,10)-3)+')</summary>'+rows.slice(3,10).map(c=>candidateHTML(c,{active})).join('')+'</details>':'');
}
export function turnPlanHTML(p){
  const b=p.beneficiaries??[],now=b.filter(x=>x.remainingActivation).length;
  const steps='<ol class="tda-note-list">'+p.steps.map(s=>'<li><b>'+esc(s.name)+'</b> · '+esc(s.action)+(s.cost?' · '+fmt(s.cost)+' Malice':'')+'<br>'+esc(s.detail)+'</li>').join('')+'</ol>';
  return '<article class="tda-card tda-primary"><header class="tda-card-head"><span class="tda-kicker">Plano de turno · '+esc(p.role??'geral')+'</span><span class="tda-badge">Condicional</span></header><h3>'+esc(p.title)+'</h3><p class="tda-actor-target">'+esc(p.actor)+(p.target?' → '+esc(p.target):'')+'</p>'+steps+
    '<div class="tda-metrics">'+metric('Dano direto líquido',fmt(p.directDamage))+metric('Malice total',fmt(p.cost))+metric('Malice restante (sim.)',fmt(p.remaining))+metric('Aliados beneficiados',b.length)+'</div>'+
    (b.length?'<p><b>Aliados:</b> '+esc(b.map(x=>x.name+(x.remainingActivation?' (ativação restante)':' (sem ativação restante confirmada)')).join(' · '))+'</p><p>Ativações restantes: '+now+' · Benefício coletivo não convertido em dano.</p>':'')+
    '<details data-state="'+esc(JSON.stringify([p.scope,p.actorId,p.id]))+'"><summary>Rota e condições do plano</summary>'+(p.spatial?'<p>Advance: '+esc(path(p.spatial.advancePath))+'</p><p>Charge: '+esc(path(p.spatial.chargePath))+'</p>':'')+list(p.notes??[])+'</details></article>';
}
function plans(rows){return rows.length?'<p class="tda-section-note">Planos de turno — alternativas independentes, não acumular os custos. Sem ranking comum de dano e suporte.</p>'+rows.slice(0,6).map(turnPlanHTML).join(''):'';}
export function advisorHTML(s){
  const a=s.advisor;
  if(!a)return '<p class="tda-empty">Advisor indisponível. Consulte Diagnóstico.</p>';
  const active=a.activeEnemies??[],current=a.activeCandidates??[],future=a.candidates??[];
  const exclusions=a.excluded??[],activePlans=a.activePlans??[],futurePlans=a.futurePlans??[];
  const activeReasons=active.map(t=>({name:t.name,reasons:[...new Set(exclusions.filter(x=>x.actorId===t.id).map(x=>x.reason))]}));
  const currentSection=active.length?
    '<section class="tda-section"><h2>Turno atual</h2><p class="tda-current">'+esc(active.map(t=>t.name).join(' · '))+'</p><p class="tda-callout">Prévia condicional com orçamento de turno completo a partir da posição atual. Confirme Main Action, movimento restante e timing; não rastreamos ações já usadas.</p>'+
    plans(activePlans)+(current.length?cards(current,true):activePlans.length?' <p class="tda-section-note">Sem ataque direto calculado no estado original; veja planos acima.</p>':'<p class="tda-empty">Nenhuma estimativa suportada para o monstro ativo.</p>'+list(activeReasons.flatMap(t=>t.reasons.map(r=>t.name+': '+r))))+'</section>':
    '<section class="tda-section"><h2>Turno atual</h2><p class="tda-empty">Nenhum monstro ativo identificado. Selecione uma próxima ativação no Combat Tracker.</p></section>';
  return currentSection+'<section class="tda-section"><h2>Próximas ativações <span class="tda-count">'+(future.length+futurePlans.length)+'</span></h2>'+
    '<p class="tda-section-note">Opções para monstros com ativações restantes, não para o turno já iniciado.</p>'+
    plans(futurePlans)+(future.length?cards(future,false):futurePlans.length?'':'<p class="tda-empty">Nenhuma opção calculada. Consulte Diagnóstico para os motivos.</p>')+
    '</section><details data-state="advisor-notes"><summary>Escopo e limitações</summary>'+list(a.notes??[])+'</details>';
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
    '<h3>Erros ('+(s.errors?.length??0)+')</h3>'+list((s.errors??[]).map(x=>x.scope+': '+x.message))+
    '<h3>Exclusões ('+(a?.excluded?.length??0)+')</h3>'+list((a?.excluded??[]).map(x=>x.name+': '+x.reason))+
    '<h3>Avisos</h3>'+list([...(s.warnings??[]),...(a?.notes??[])])+'</section>';
}
