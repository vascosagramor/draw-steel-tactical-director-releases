import {deriveReconciliation,evidenceForStep,validateEvidence} from './action-reconciliation.mjs';
import {checkConsistency,confirmationGeometry} from './tactical-consistency.mjs';
import {groupTactics} from './group-tactics.mjs';
import {deriveExecution,activationSummaries} from './execution-verification.mjs';
import {CombatMemory} from './combat-memory.mjs';
import {TurnTracker,planForChoice,planAllowed,lockedChecks,effectiveTarget} from './turn-state.mjs';
import {tabBar,advisorHTML,maliceHTML,diagnosticsHTML,combatLogHTML,groupHTML} from './advisor-ui.mjs';
import {createSpatialPlanner} from './spatial.mjs';
import {createFoundrySpatialOracle} from './spatial-foundry.mjs';
import {ID, VERSION, num, plain, values, classify, normalizeActor, pairDistance, pick, documentId, chooseCombat, resolveMalice, tacticalAdvisor} from './core.mjs';
let app=null, timer=null, selectedId=null, auto=true, view='advisor', last=null, overrides=new Map();
const memory=new CombatMemory();
const tracker=new TurnTracker((type,state,data)=>{try{memory.turnEvent(type,state,data);}catch{memory.errors++;}});
const log=(...args)=>console.log(`[${ID}]`,...args);
const permitted=()=>game.user?.isGM && game.system?.id==='draw-steel';
const guard=()=>{if(!permitted()) throw new Error('TDA requires a GM in a Draw Steel world.');};
const key=(scene,id)=>`${scene}:${id}`;
function tokenCells(t,grid){
  if(!grid?.isSquare) return [];
  try {const c=values(t.document.getOccupiedGridSpaceOffsets?.()); if(c.length && c.every(o=>Number.isFinite(o.i)&&Number.isFinite(o.j))) return c.map(({i,j})=>({i,j}));}catch{}
  try {const d=t.document, size=grid.size??canvas.dimensions.size; if(!size||!grid.getOffset) return [];const w=Math.ceil(d.width),h=Math.ceil(d.height); if(w*h>400 || w<1||h<1) return []; const cells=[];for(let y=0;y<h;y++)for(let x=0;x<w;x++){const p=grid.getOffset({x:d.x+(x+0.5)*size,y:d.y+(y+0.5)*size});if(!Number.isFinite(p.i)||!Number.isFinite(p.j))return [];cells.push({i:p.i,j:p.j});}return cells;}catch{return [];}
}
function captureToken(t, scene, grid){
  const d=t.document,a=t.actor??d.actor;
  const classification=classify(a?.type,d.disposition,overrides.get(key(scene.id,d.id)));
  const center=t.center??d.getCenterPoint?.();
  return {id:d.id,uuid:d.uuid,name:d.name,actorId:a?.id??null,actorType:a?.type??null,...classification,disposition:d.disposition,hidden:!!d.hidden,linked:!!d.actorLink,x:d.x,y:d.y,width:d.width,height:d.height,depth:d.depth??null,elevation:num(d.elevation),levelId:d.level?.id??(typeof d.level==='string'?d.level:null)??d.levelId??null,center:center?{x:center.x,y:center.y}:null,cells:tokenCells(t,grid),actor:a?normalizeActor(a):null};
}
function captureMalice(){
  let pool=null,setting=null;
  try{pool=game.actors?.malice;}catch{}
  try{setting=game.settings.get('draw-steel','malice');}catch{}
  return resolveMalice(pool,setting);
}
function captureCombat(scene,malice){
  const collection=game.combats;
  const candidates=[...values(collection),...values(collection?.combats),game.combat,collection?.active,collection?.viewed,ui.combat?.viewed];
  const selection=chooseCombat(candidates,scene.id,values(scene.tokens).map(t=>t.id),{active:documentId(collection?.active??game.combat),viewed:documentId(ui.combat?.viewed??collection?.viewed)});
  const combat=selection.combat;
  if(!combat)return {combat:null,diagnostics:selection.diagnostics};
  const s=combat.system??{},f=combat.flags??{};
  const data={id:combat.id,name:combat.name??null,sceneId:documentId(combat.scene)??documentId(combat._source?.scene)??null,active:!!combat.active,started:!!combat.started,round:combat.round,turn:combat.turn,current:plain(combat.current),previous:plain(combat.previous),malice:malice.value,malicePath:malice.path,rawSystem:plain(s),systemFlags:plain(f['draw-steel']),combatants:values(combat.combatants).map(c=>({id:c.id,tokenId:documentId(c.tokenId)??documentId(c.token),sceneId:documentId(c.sceneId)??documentId(c.token?.parent),actorId:documentId(c.actorId)??documentId(c.actor),name:c.name,initiative:c.initiative,active:!!c.active,defeated:!!c.defeated,disposition:c.disposition??null,groupId:documentId(c.group)??documentId(c.groupId)??documentId(c._source?.group),isCaptain:c.system?.isCaptain??null,system:plain(c.system)})),groups:values(combat.groups).map(g=>({id:g.id,name:g.name,type:g.type,initiative:g.initiative??null,active:!!g.active,disposition:g.disposition??null,captainId:documentId(g.system?.captain),system:plain(g.system)}))};
  return {combat:data,diagnostics:selection.diagnostics};
}
function snapshot(){
  guard();const start=performance.now();const scene=canvas?.scene,grid=canvas?.grid;
  const base={reportVersion:14,moduleVersion:VERSION,generatedAt:new Date().toISOString(),foundryVersion:game.version,systemVersion:game.system.version,scene:null,combat:null,combatDiagnostics:null,malice:null,defaultInitiativeMode:null,tokens:[],errors:[],selectedId:null,distances:[],warnings:[]};
  if(!canvas?.ready||!scene){memory.sync(base,tracker,'snapshot');base.combatMemory=memory.snapshot();base.executionVerification=deriveExecution(base.combatMemory,null);base.activationSummaries=activationSummaries(base.combatMemory,null);base.warnings.push('Canvas not ready or no active scene.');return base;}
  base.scene={id:scene.id,name:scene.name,grid:{type:scene.grid?.type,size:grid?.size??null,distance:grid?.distance??null,units:scene.grid?.units??null,isSquare:!!grid?.isSquare},walls:values(scene.walls).map(w=>({id:w.id,c:plain(w.c),move:w.move,sight:w.sight,door:w.door,ds:w.ds})),regions:values(scene.regions).map(r=>({id:r.id,name:r.name,shapes:plain(r.shapes),behaviors:values(r.behaviors).map(b=>({type:b.type,system:plain(b.system),disabled:b.disabled}))})),levels:values(scene.levels).map(l=>({id:l.id,name:l.name}))};
  try{base.malice=captureMalice();base.defaultInitiativeMode=game.combats?.isDefaultInitiativeMode??null;const result=captureCombat(scene,base.malice);base.combat=result.combat;base.combatDiagnostics=result.diagnostics;if(!base.combat)base.warnings.push('Combat not selected: '+result.diagnostics.reason);}catch(e){base.errors.push({scope:'combat',message:String(e)});}
  for(const t of canvas.tokens?.placeables??[]){try{base.tokens.push(captureToken(t,scene,grid));}catch(e){base.errors.push({scope:'token',id:t.id,name:t.name,message:String(e)});}}
  const cs=canvas.tokens?.controlled??[]; if(!selectedId && cs.length===1)selectedId=cs[0].id;
  if(!base.tokens.some(t=>t.id===selectedId))selectedId=base.tokens.find(t=>t.side==='enemy')?.id??base.tokens[0]?.id??null;
  base.selectedId=selectedId;
  const selected=base.tokens.find(t=>t.id===selectedId);
  if(selected)base.distances=base.tokens.filter(t=>t.id!==selectedId).map(t=>pairDistance(selected,t,grid)).sort((a,b)=>(a.value??Infinity)-(b.value??Infinity));
  base.warnings.push('Distances are planar, not movement costs or legal attack ranges. Spatial paths are experimental and conditional; cover, concealment, damaging terrain, mixed elevation and unsupported footprints need GM review.','Sides are inferred from token disposition; use manual override for exceptions.','Unknown fields remain null. Raw system data is included for debugging.');
  if(base.malice?.value==null)base.warnings.push('Malice field not resolved; inspect report.');
  base.turnState=memory.sync(base,tracker,'snapshot');base.lockedChecks=lockedChecks(base,base.turnState);memory.warnings(base.turnState,base.lockedChecks);base.combatMemory=memory.snapshot();base.actionReconciliation=deriveReconciliation(base.combatMemory,base.turnState);
  try{base.executionVerification=deriveExecution(base.combatMemory,base.turnState);base.activationSummaries=activationSummaries(base.combatMemory,base.turnState);}catch(e){base.errors.push({scope:'execution-verification',message:String(e)});}
  try{const spatial=game.system.version==='1.2.3'?createSpatialPlanner(base,createFoundrySpatialOracle(base,canvas,CONFIG)):null;base.advisor=tacticalAdvisor(base,spatial);try{base.tacticalConsistency=checkConsistency(base,spatial);}catch(e){base.errors.push({scope:'tactical-consistency',message:String(e)});}base.spatialDiagnostics=spatial?.diagnostics()??null;if(base.spatialDiagnostics?.limits?.queries>0){const d=base.spatialDiagnostics;d.queryUtilization=d.queries/d.limits.queries;if(d.queryUtilization>=0.85)base.warnings.push('Uso elevado do orçamento espacial: '+Math.round(100*d.queryUtilization)+'%. Não extrapolar para simulação conjunta.');}}catch(e){base.errors.push({scope:'advisor',message:String(e)});}
  try{base.groupTactics=groupTactics(base,base.advisor);}catch(e){base.errors.push({scope:'group-tactics',message:String(e)});}
  memory.assessments(base.turnState,base.tacticalConsistency,base.actionReconciliation);base.combatMemory=memory.snapshot();
  base.elapsedMs=Math.round((performance.now()-start)*100)/100;last=base;return base;
}
const esc=v=>String(v??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const show=v=>v==null?'—':typeof v==='object'?JSON.stringify(v):String(v);
const e=v=>esc(show(v));
const sideLabel=s=>({hero:'Heróis / aliados',enemy:'Inimigos',neutral:'Neutros / secretos',unknown:'Indefinidos'}[s]??s);
function abilityHTML(a){const details=[a.action,a.category, a.distance.type?`${a.distance.type} ${show(a.distance.primary)}`:null,a.target?.type?`Alvo: ${a.target.type} ${show(a.target.value)}`:null].filter(Boolean).map(e).join(' · ');const power=values(a.power?.effects).map(p=>{const tiers=p.damage??p[p.type]??{};return `${e(p.type)} ${['tier1','tier2','tier3'].map(t=>tiers[t]!==undefined?`${t}: ${e(tiers[t]?.value??tiers[t])}`:'').filter(Boolean).join(' | ')}`;}).join('<br>');return `<details><summary><b>${e(a.name)}</b> <small>${details}</small></summary><div class="tda-details">${a.keywords.length?`<div>Keywords: ${e(a.keywords.join(', '))}</div>`:''}${a.resource!=null?`<div>Resource: ${e(a.resource)}</div>`:''}${a.trigger?`<div>Trigger: ${e(a.trigger)}</div>`:''}${power?`<div>${power}</div>`:''}${a.effects.map(x=>`<p>${e(x.description||x.type)}</p>`).join('')}${a.description?`<p>${e(a.description)}</p>`:''}<small>Origem: ${e(a.compendiumSource)}</small></div></details>`;}
function renderPanel(s){
  const t=s.tokens.find(x=>x.id===s.selectedId),a=t?.actor,c=s.combat;
  const counts=['hero','enemy','neutral','unknown'].map(side=>`<span><b>${s.tokens.filter(x=>x.side===side).length}</b> ${esc(sideLabel(side))}</span>`).join('');
  const opts=s.tokens.map(x=>`<option value="${e(x.id)}" ${x.id===s.selectedId?'selected':''}>${e(x.name)} [${e(sideLabel(x.side))}]${x.hidden?' (hidden)':''}</option>`).join('');
  const stats=a?`<div class="tda-stats">${[['Stamina',`${show(a.stamina)} / ${show(a.maxStamina)}`],['Temp',a.temporary],['Speed',a.speed],['Stability',a.stability],['Role',a.role],['Organization',a.organization],['Level',a.level],['EV',a.ev],['Free Strike',a.freeStrike]].map(([k,v])=>`<div><small>${k}</small><b>${e(v)}</b></div>`).join('')}</div><div class="tda-chars">${Object.entries(a.characteristics).map(([k,v])=>`<span>${esc(k.slice(0,3).toUpperCase())} <b>${e(v)}</b></span>`).join('')}</div><p>Condições: ${e(a.status.join(', ')||'Nenhum status registrado')} · Efeitos ativos: ${e(a.activeEffects.filter(x=>!x.disabled&&!x.isSuppressed).map(x=>x.name).join(', ')||'—')}</p>${a.warnings.length?`<p class="tda-warn">${a.warnings.map(e).join(' · ')}</p>`:''}`:'<p>Actor não disponível.</p>';
  const sheet=`<label>Token em análise<select data-cmd="select">${opts||'<option>Sem tokens</option>'}</select></label>${t?`<div class="tda-actions"><label>Facção <select data-cmd="side">${[['auto','Automática'],['hero','Heróis / aliados'],['enemy','Inimigos'],['neutral','Neutros'],['unknown','Indefinidos']].map(([k,v])=>`<option value="${k}" ${(overrides.get(key(s.scene.id,t.id))??'auto')===k?'selected':''}>${v}</option>`).join('')}</select></label><small>${e(t.source)} · ${e(t.actorType)} · ${t.hidden?'Oculto':'Visível'}</small></div>${stats}<details data-state="sheet-distances"><summary><b>Distâncias a partir de ${e(t.name)}</b></summary><table><thead><tr><th>Token</th><th>Facção</th><th>Squares</th><th>Δ elev.</th></tr></thead><tbody>${s.distances.map(d=>`<tr><td>${e(d.name)}</td><td>${e(sideLabel(d.side))}</td><td title="${e(d.method)}">${e(d.value==null?null:Math.round(d.value*100)/100)}${d.method.includes('approximate')?'*':''}</td><td>${e(d.elevationDelta)}${d.levelMismatch?' ⚠':''}</td></tr>`).join('')||'<tr><td colspan="4">Sem outros tokens</td></tr>'}</tbody></table><small>* Aproximação centro a centro. Não é custo de movimento.</small></details><details data-state="sheet-abilities"><summary><b>Abilities (${a?.abilities.length??0})</b></summary>${a?.abilities.map(abilityHTML).join('')||'<p>Nenhuma habilidade encontrada.</p>'}</details><details data-state="sheet-traits"><summary><b>Outros Items / Traits (${a?.features.length??0})</b></summary>${a?.features.map(f=>`<details><summary>${e(f.name)} · ${e(f.type)}</summary><p>${e(f.description)}</p></details>`).join('')||''}</details>`:''}`;
  const activeNames=(s.advisor?.activeEnemies??[]).map(x=>x.name).join(' · ');
  const content=view==='malice'?maliceHTML(s):view==='sheet'?sheet:view==='diagnostics'?diagnosticsHTML(s):view==='log'?combatLogHTML(s):view==='group'?groupHTML(s):advisorHTML(s);
  return `<div class="tda-shell"><header class="tda-toolbar"><div class="tda-actions"><button type="button" data-cmd="refresh" title="Atualizar análise"><i class="fa-solid fa-rotate"></i> Atualizar</button><button type="button" data-cmd="export"><i class="fa-solid fa-download"></i> Exportar JSON</button><label title="Atualização automática"><input type="checkbox" data-cmd="auto" ${auto?'checked':''}> Auto</label></div>
  <div class="tda-context"><span><b>Round ${e(c?.round)}</b></span><span>Malice <b>${e(s.malice?.value)}</b></span><span>${e(s.elapsedMs)} ms</span></div><p class="tda-active-label">${activeNames?'Ativo: '+e(activeNames):'Sem monstro ativo identificado'}</p>${tabBar(view,s)}</header><div class="tda-body" data-view="${view}">${content}</div><footer class="tda-footer">v${VERSION} · Somente leitura · Estimativas condicionais</footer></div>`;
}
function downloadReport(){const s=snapshot();const blob=new Blob([JSON.stringify(s,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`tda-battlefield-report-${new Date().toISOString().replace(/[:.]/g,'-')}.json`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);return s;}
function syncLiveTurn(source='live'){
  if(!permitted())return null;
  if(!canvas?.ready||!canvas.scene)return memory.sync({memoryReason:'canvas-unavailable'},tracker,source);
  const scene=canvas.scene,malice=captureMalice(),combat=captureCombat(scene,malice).combat;
  // Compact native sampling only. Never run the tactical search or normalize all Items here.
  const tokens=[],errors=[];
  for(const t of canvas.tokens?.placeables??[]){try{
    const d=t.document,a=t.actor??d.actor;
    tokens.push({id:t.id,name:t.name,actorType:a?.type,hidden:!!d.hidden,...classify(a?.type,d.disposition,overrides.get(key(scene.id,t.id))),x:d.x,y:d.y,elevation:num(d.elevation),levelId:d.level?.id??(typeof d.level==='string'?d.level:null)??d.levelId??null,cells:tokenCells(t,canvas.grid),actor:a?{organization:a.system?.monster?.organization??null,stamina:pick(a.system??{},['stamina.value','attributes.stamina.value'],num).value,temporary:pick(a.system??{},['stamina.temporary','stamina.temp'],num).value,speed:pick(a.system??{},['movement.value','movement.speed','speed.value','speed'],num).value,status:values(a.statuses).filter(v=>typeof v==='string')}:null});
  }catch{errors.push({scope:'token'});}}
  return memory.sync({scene:{id:scene.id,name:scene.name,grid:{isSquare:!!canvas.grid?.isSquare}},combat,malice,tokens,errors,defaultInitiativeMode:game.combats?.isDefaultInitiativeMode??null},tracker,source);
}
function sampleMemory(source){try{return syncLiveTurn(source);}catch(e){memory.errors++;console.warn('TDA combat memory:',e);return null;}}
function handleTurnCommand(cmd,button,rendered){
  const current=syncLiveTurn('director-command');const expected=rendered.turnState;
  if(!current||!expected)throw Error('Nenhuma ativação individual suportada.');
  tracker.assert(expected);
  const commitStep=(command,index,evidenceSeqs)=>{const target=effectiveTarget(current,index),step=current.locked?.plan.steps[index],actor=rendered.tokens.find(t=>t.id===current.actorId);const frame=memory.snapshot().sessions.find(s=>s.id===memory.snapshot().activeSessionId)?.latest;const targetGeometry=target&&step?.slot==='main'&&step.name!=='Defend'&&actor?confirmationGeometry(frame,current.actorId,target,step,actor):null;return tracker.change(expected,command,{index,evidenceSeqs,targetGeometry});};
  if(cmd==='turn-target'){
    const index=Number(button.dataset.index),id=button.dataset.target,choice=rendered.tacticalConsistency?.targetChoices?.find(t=>t.id===id);
    const m=memory.snapshot(),frame=m.sessions.find(s=>s.id===m.activeSessionId)?.latest,live=frame?.tokens.find(t=>t.id===id);
    if(index!==current.locked?.cursor||!choice||!live||live.hidden||live.defeated||live.side!=='hero')throw Error('Alvo ou etapa mudou. Atualize a análise.');
    tracker.change(expected,'target',{index,targetId:id,targetName:live.name});
  }else if(cmd==='turn-movement-extend'){
    const live=deriveReconciliation(memory.snapshot(),current),old=rendered.actionReconciliation,actionIndex=Number(button.dataset.actionIndex);
    if(!old?.extendable?.some(x=>x.actionIndex===actionIndex)||!live?.extendable?.some(x=>x.actionIndex===actionIndex))throw Error('Advance anterior indisponível.');
    const evidenceSeqs=validateEvidence(old.movement.seqs,live.movement.seqs);if(!evidenceSeqs.length)throw Error('Nenhum movimento observado.');
    tracker.change(expected,'extend-move',{actionIndex,evidenceSeqs});
  }else if(cmd==='turn-lock'){
    const q=deriveReconciliation(memory.snapshot(),current);if(q?.movement.events||q?.abilities.length)throw Error('Classifique as observações pendentes antes de fixar outro roteiro; o orçamento real pode ter mudado.');
    const plan=planForChoice(rendered,button.dataset.choice),actor=rendered.tokens.find(t=>t.id===current.actorId);
    if(!plan||!actor||!planAllowed(actor,current,plan))throw Error('Plano incompatível com o orçamento registrado. Atualize a análise.');
    tracker.change(expected,'lock',{plan});
  }else if(['turn-complete','turn-reconcile','turn-skip','turn-movement-record','turn-movement-step','turn-evidence-dismiss','turn-ability-record'].includes(cmd)){
    const live=deriveReconciliation(memory.snapshot(),current),old=rendered.actionReconciliation,index=Number(button.dataset.index);
    if(cmd==='turn-skip')tracker.change(expected,'skip',{index});
    else if(cmd==='turn-complete'||cmd==='turn-reconcile'){
      const evidenceSeqs=validateEvidence(evidenceForStep(old,expected,index),evidenceForStep(live,current,index));
      commitStep(cmd==='turn-complete'?'complete':'reconcile',index,evidenceSeqs);
    }else if(cmd==='turn-movement-step'){
      if(!live?.moveSteps.includes(index))throw Error('Etapa de movimento não pendente.');
      const moveIds=validateEvidence(old?.movement.seqs,live?.movement.seqs);if(!moveIds.length)throw Error('Nenhum movimento observado.');
      const evidenceSeqs=validateEvidence(evidenceForStep(old,expected,index,{includeMovement:true}),evidenceForStep(live,current,index,{includeMovement:true}));commitStep('reconcile',index,evidenceSeqs);
    }else if(cmd==='turn-movement-record'){
      const evidenceSeqs=validateEvidence(old?.movement.seqs,live?.movement.seqs);if(!evidenceSeqs.length)throw Error('Nenhum movimento observado.');
      const moves=live.moveSteps.filter(i=>current.locked.plan.steps[i].slot==='move');
      if(moves.length===1)commitStep('reconcile',moves[0],evidenceSeqs);
      else tracker.change(expected,'record',{slot:'move',name:'Advance (registro de deslocamento)',evidenceSeqs});
    }else{
      const seq=Number(button.dataset.seq),move=button.dataset.kind==='movement';
      const a=old?.abilities.find(x=>x.seq===seq),b=live?.abilities.find(x=>x.seq===seq);
      const evidenceSeqs=move?validateEvidence(old?.movement.seqs,live?.movement.seqs):validateEvidence(a?[a.seq]:[],b?[b.seq]:[]);
      if(!evidenceSeqs.length)throw Error('Observação indisponível.');
      if(cmd==='turn-evidence-dismiss')tracker.change(expected,'dismiss',{name:move?'Deslocamento classificado sem consumo de ação':'Invocação sem atribuição a ação',evidenceSeqs});
      else if(b.matchingSteps.length===1)commitStep('reconcile',b.matchingSteps[0],evidenceSeqs);
      else if(b.matchingSteps.length>1)throw Error('Mais de uma etapa corresponde à habilidade. Confirme a etapa específica.');
      else{const slot=b.recordableSlot;if(!['main','move','maneuver','defend','triggered','malice','free'].includes(slot))throw Error('Tipo de ação não resolvido; use registro manual.');tracker.change(expected,'record',{slot,name:b.name,evidenceSeqs});}
    }
  }
  else if(cmd==='turn-record')tracker.change(expected,'record',{slot:button.dataset.slot,name:button.textContent.trim()});
  else tracker.change(expected,cmd.slice(5));
}
function open(){guard();if(!app){const Base=foundry.applications.api.ApplicationV2;app=new (class extends Base{
  static DEFAULT_OPTIONS={id:'tda-battlefield-analyzer',classes:['tda-window'],window:{title:'Tactical Director — Advisor',resizable:true},position:{width:620,height:700}};
  async _renderHTML(){const root=document.createElement('div');const rendered=snapshot();root.innerHTML=renderPanel(rendered);root.addEventListener('click',ev=>{const button=ev.target.closest('button[data-cmd]'),cmd=button?.dataset.cmd;if(cmd?.startsWith('turn-')){try{handleTurnCommand(cmd,button,rendered);}catch(e){ui.notifications.warn('TDA: '+e.message);}this.render({force:true});return;}if(cmd==='tab'){const next=ev.target.closest('button[data-view]')?.dataset.view;if(['advisor','group','malice','sheet','log','diagnostics'].includes(next)){view=next;this.render({force:true});}}if(cmd==='refresh')this.render({force:true});if(cmd==='export'){try{downloadReport();}catch(e){ui.notifications.error(`TDA: ${e.message}`);}}});root.addEventListener('change',ev=>{const el=ev.target,cmd=el.dataset.cmd;if(cmd==='auto'){auto=el.checked;return;}if(cmd==='select'){selectedId=el.value;this.render({force:true});}if(cmd==='side'&&last?.scene&&selectedId){const k=key(last.scene.id,selectedId);if(el.value==='auto')overrides.delete(k);else overrides.set(k,el.value);this.render({force:true});}});return root;}
  _replaceHTML(result,content){
    const prev=content.querySelector('.tda-body'),scroll=prev?.scrollTop??0,oldView=prev?.dataset.view,wasLocked=!!prev?.querySelector('.tda-locked');
    const stateKey=(d,i)=>d.dataset.state??`fallback:${i}:${d.querySelector('summary')?.textContent}`;
    const states=new Map([...(prev?.querySelectorAll('details')??[])].map((d,i)=>[stateKey(d,i),d.open]));
    const focused=content.contains(document.activeElement)?document.activeElement:null;
    const focusCmd=focused?.dataset.cmd,focusView=focused?.dataset.view;
    content.replaceChildren(result);
    const next=content.querySelector('.tda-body');
    if(next&&oldView===next.dataset.view){
      [...next.querySelectorAll('details')].forEach((d,i)=>{const k=stateKey(d,i);if(states.has(k))d.open=states.get(k);});
      next.scrollTop=wasLocked===!!next.querySelector('.tda-locked')?scroll:0;
    }
    if(focusCmd){const control=[...content.querySelectorAll('[data-cmd]')].find(x=>x.dataset.cmd===focusCmd&&x.dataset.view===focusView);control?.focus({preventScroll:true});}
  }
})();}return app.render({force:true});}
function schedule(){if(!auto||!app?.rendered||!permitted())return;clearTimeout(timer);timer=setTimeout(()=>{if(app?.rendered&&auto&&permitted())app.render({force:true}).catch(e=>console.error(`[${ID}]`,e));},250);}
Hooks.once('init',()=>{game.keybindings.register(ID,'open',{name:'Tactical Director: Battlefield Analyzer',hint:'Open GM-only battlefield diagnostic panel.',restricted:true,editable:[{key:'KeyT',modifiers:['Alt']}],onDown:()=>{if(permitted())open().catch(e=>ui.notifications.error(`TDA: ${e.message}`));return true;}});});
Hooks.once('ready',()=>{if(!permitted())return;const mod=game.modules.get(ID);mod.api={open,snapshot,exportReport:downloadReport,setSide:(tokenId,side)=>{guard();if(!canvas?.scene||!canvas.tokens?.get(tokenId))throw new Error('Token not found in active scene');if(!['auto','hero','enemy','neutral','unknown'].includes(side))throw new Error('Invalid side');const k=key(canvas.scene.id,tokenId);if(side==='auto')overrides.delete(k);else overrides.set(k,side);schedule();}};Hooks.on('controlToken',(token,controlled)=>{if(controlled)selectedId=token.id;schedule();});Hooks.on('canvasReady',()=>{selectedId=null;sampleMemory('canvasReady');schedule();});
Hooks.on('canvasTearDown',()=>{if(permitted())memory.sync({memoryReason:'canvas-teardown'},tracker,'canvasTearDown');});
// Journal remains active even with the Advisor closed or Auto disabled.
for(const h of ['combatTurnChange','combatTurn','combatRound','updateCombat','deleteCombat','combatStart','createCombat','createCombatant','updateCombatant','deleteCombatant','createToken','updateToken','deleteToken','updateActor','createActiveEffect','updateActiveEffect','deleteActiveEffect'])Hooks.on(h,()=>sampleMemory(h));
if(game.system.version==='1.2.3')Hooks.on('ds.useAbility',(item,message)=>{try{
  const s=syncLiveTurn('ds.useAbility');if(!s||!message?.id||!item?.actor)return;
  const token=canvas.tokens.get(s.actorId);if(!token||item.actor.uuid!==token.actor?.uuid)return;
  if(message.speaker?.token&&message.speaker.token!==token.id)return;
  if(!message.speaker?.token&&token.document.actorLink&&(canvas.tokens.placeables??[]).filter(t=>t.actor?.uuid===item.actor.uuid).length!==1)return;
  tracker.observe({id:message.id,name:item.name,abilityId:item.id,slot:item.system?.type,category:item.system?.category});schedule();
}catch{}});Hooks.on('updateSetting',s=>{if(s?.key==='draw-steel.malice'||s?._source?.key==='draw-steel.malice'){sampleMemory('updateSetting:malice');schedule();}});for(const h of ['combatStart','combatTurn','combatTurnChange','combatRound','canvasTearDown','createToken','updateToken','deleteToken','updateActor','createItem','updateItem','deleteItem','createActiveEffect','updateActiveEffect','deleteActiveEffect','createCombat','updateCombat','deleteCombat','createCombatant','updateCombatant','deleteCombatant','createCombatantGroup','updateCombatantGroup','deleteCombatantGroup','updateScene','createWall','updateWall','deleteWall','createRegion','updateRegion','deleteRegion','createRegionBehavior','updateRegionBehavior','deleteRegionBehavior'])Hooks.on(h,schedule);sampleMemory('ready');log(`v${VERSION} ready. Alt+T or module API.`);});
