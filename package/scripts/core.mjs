export const ID = 'draw-steel-tactical-director';
export const VERSION = '0.2.0';
export const CHARS = ['might','agility','reason','intuition','presence'];
export const path = (o,p) => p.split('.').reduce((v,k)=>v?.[k],o);
export const num = v => (typeof v==='number' || (typeof v==='string' && v.trim()!=='')) && Number.isFinite(Number(v)) ? Number(v) : null;
export function pick(o,paths,convert=v=>v) {
  for(const p of paths) { const v=path(o,p); if(v===null || v===undefined || v==='') continue; const value=convert(v); if(value!==null && value!==undefined) return {value,path:p}; }
  return {value:null,path:null};
}
export function plain(v) {
  if(v===undefined || v===null) return null;
  try { return JSON.parse(JSON.stringify(typeof v.toObject==='function'?v.toObject():v,(_k,x)=>x instanceof Set?[...x]:x instanceof Map?Object.fromEntries(x):x)); } catch { return null; }
}
export function values(v) { if(!v) return []; if(Array.isArray(v)) return v; if(v instanceof Set || v instanceof Map || typeof v.values==='function') return [...v.values()]; return typeof v==='object'?Object.values(v):[]; }
export function textOnly(html) {
  if(typeof html!=='string') return '';
  if(typeof DOMParser!=='undefined') {const d=new DOMParser().parseFromString(html,'text/html'); d.querySelectorAll('script,style').forEach(e=>e.remove()); return (d.body.textContent||'').replace(/\s+/g,' ').trim();}
  return html.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
}
export function classify(actorType, disposition, override) {
  if(['hero','enemy','neutral','unknown'].includes(override)) return {side:override,source:'GM override'};
  if(['object','party'].includes(actorType)) return {side:'neutral',source:'actor type'};
  if(disposition===-1) return {side:'enemy',source:'hostile disposition'};
  if(disposition===1) return {side:'hero',source:'friendly disposition'};
  if(disposition===0 || disposition===-2) return {side:'neutral',source:'neutral/secret disposition; confirm manually'};
  if(actorType==='hero') return {side:'hero',source:'hero type fallback'};
  return {side:'unknown',source:'unresolved'};
}
export function normalizeAbility(item) {
  const s=item.system??{}; const d=s.distance??{}; const target=s.target??{};
  const power=plain(s.power); const effects=values(s.effects).map(e=>({type:e.type??null,name:e.name??null,description:textOnly(e.description),raw:plain(e)}));
  return {id:item.id??item._id??null,uuid:item.uuid??null,name:item.name??'?',type:item.type??null,action:s.type??null,category:s.category??null,dsid:s._dsid??null,keywords:values(s.keywords),resource:plain(s.resource),trigger:textOnly(s.trigger),distance:{type:d.type??null,primary:plain(d.primary),secondary:plain(d.secondary),tertiary:plain(d.tertiary),count:plain(d.count)},target:plain(target),power,effects,compendiumSource:item._stats?.compendiumSource??item._source?._stats?.compendiumSource??null,description:textOnly(s.description?.value??s.description??''),rawSystem:plain(s)};
}
export function normalizeActor(actor) {
  const s=actor.system??{};
  const fields={stamina:pick(s,['stamina.value','attributes.stamina.value'],num),maxStamina:pick(s,['stamina.max','stamina.maximum','stamina.maxValue','attributes.stamina.max'],num),temporary:pick(s,['stamina.temporary','stamina.temp'],num),speed:pick(s,['movement.value','movement.speed','speed.value','speed'],num),stability:pick(s,['combat.stability','stability.value','stability'],num),role:pick(s,['monster.role','npc.role','role.value','role','combat.role','details.role']),organization:pick(s,['monster.organization','npc.organization','organization.value','organization','combat.organization','details.organization']),level:pick(s,['monster.level','npc.level','level.value','level','details.level','hero.level'],num),ev:pick(s,['monster.ev','npc.ev','ev.value','ev','encounterValue','details.ev'],num),freeStrike:pick(s,['combat.freeStrike','monster.freeStrike','npc.freeStrike','freeStrike.value','freeStrike'],num)};
  const characteristics=Object.fromEntries(CHARS.map(c=>[c,pick(s,[`characteristics.${c}.value`,`characteristics.${c}`],num).value]));
  const items=values(actor.items); const abilities=items.filter(i=>i.type==='ability').map(normalizeAbility);
  const features=items.filter(i=>i.type!=='ability').map(i=>({id:i.id??i._id??null,name:i.name,type:i.type,description:textOnly(i.system?.description?.value??i.system?.description??''),rawSystem:plain(i.system)}));
  const warnings=[]; for(const k of ['stamina','maxStamina','speed']) if(fields[k].value===null) warnings.push(`Missing ${k}`);
  if(actor.type==='npc' && !fields.role.value) warnings.push('NPC role unresolved');
  if(actor.type==='npc' && !abilities.length) warnings.push('NPC has no embedded ability items');
  if(CHARS.some(c=>characteristics[c]===null)) warnings.push('Some characteristics unresolved');
  const status=values(actor.statuses).filter(v=>typeof v==='string');
  const activeEffects=values(actor.effects).map(e=>({id:e.id??e._id??null,name:e.name,disabled:!!e.disabled,isSuppressed:!!e.isSuppressed,statuses:values(e.statuses),duration:plain(e.duration)}));
  const data=Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,plain(v.value)]));
  return {...data,characteristics,fieldPaths:Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.path])),movement:plain(s.movement),damage:plain(s.damage),status,activeEffects,abilities,features,warnings,rawSystem:plain(s)};
}
// Minimum Chebyshev separation of occupied square-grid cells. Adjacent = 1; overlap = 0.
export function squareDistance(a,b) {
  if(!a?.length || !b?.length) return null;
  let best=Infinity;
  for(const x of a) for(const y of b) {if(![x.i,x.j,y.i,y.j].every(Number.isFinite)) continue; best=Math.min(best,Math.max(Math.abs(x.i-y.i),Math.abs(x.j-y.j)));}
  return Number.isFinite(best)?best:null;
}
export function pairDistance(a,b,grid) {
  let value=null,method='unavailable';
  if(grid?.isSquare) {value=squareDistance(a.cells,b.cells);if(value!==null) method='occupied squares / Chebyshev';}
  if(value===null && a.center && b.center && grid?.measurePath) {try {const m=grid.measurePath([a.center,b.center]); const unit=num(grid.distance); if(unit>0 && num(m.distance)!==null) {value=m.distance/unit;method='center-to-center grid measurement (approximate)';}} catch{}}
  return {tokenId:b.id,name:b.name,side:b.side,value,method,elevationDelta:a.elevation!==null&&b.elevation!==null?b.elevation-a.elevation:null,levelMismatch:a.levelId!=null&&b.levelId!=null&&a.levelId!==b.levelId};
}

// Foundry encounters can be scene-linked or global. Never select a combat linked to another scene.
export function documentId(v) { return typeof v==='string'?v:(v?.id??v?._id??null); }
export function describeCombat(c,sceneId,tokenIds=[]) {
  const linkedSceneId=documentId(c.scene)??documentId(c._source?.scene)??documentId(c.sceneId);
  const tokens=new Set(tokenIds);
  const members=values(c.combatants);
  const matches=members.filter(m=>{
    const sid=documentId(m.sceneId)??documentId(m.scene)??documentId(m.token?.parent)??documentId(m._source?.sceneId);
    const tid=documentId(m.tokenId)??documentId(m.token)??documentId(m._source?.tokenId);
    return tokens.has(tid)&&(!sid||sid===sceneId);
  }).length;
  return {id:c.id,name:c.name??null,linkedSceneId,global:linkedSceneId===null,active:!!c.active,started:!!c.started,round:c.round??null,turn:c.turn??null,memberCount:members.length,matchingTokens:matches,applicable:linkedSceneId===sceneId||(linkedSceneId===null&&matches>0)};
}
export function chooseCombat(candidates,sceneId,tokenIds=[],preferred={}) {
  const unique=[...new Map(candidates.filter(c=>c?.id).map(c=>[c.id,c])).values()];
  const descriptions=unique.map(c=>({...describeCombat(c,sceneId,tokenIds),viewed:c.id===preferred.viewed,collectionActive:c.id===preferred.active}));
  // Active started encounter takes precedence over merely viewed preparation encounters.
  const score=d=>[Number(d.started),Number(d.active||d.collectionActive),Number(d.viewed),d.matchingTokens,Number(!d.global)];
  const ranked=descriptions.filter(d=>d.applicable).sort((a,b)=>{const aa=score(a),bb=score(b);for(let i=0;i<aa.length;i++)if(aa[i]!==bb[i])return bb[i]-aa[i];return 0;});
  const selected=ranked[0]??null;
  // Refuse indistinguishable candidates rather than silently picking the wrong encounter.
  const ambiguous=ranked.length>1&&score(ranked[0]).every((v,i)=>v===score(ranked[1])[i]);
  return {combat:!ambiguous&&selected?unique.find(c=>c.id===selected.id):null,diagnostics:{sceneId,preferred,selectedId:ambiguous?null:selected?.id??null,reason:ambiguous?'ambiguous':selected?'selected':unique.length?'no applicable encounter':'no encounters',candidates:descriptions}};
}
export function resolveMalice(actorPool,setting) {
  const a=num(actorPool?.value);if(a!==null)return {value:a,path:'game.actors.malice.value'};
  const b=num(setting?.value??setting);if(b!==null)return {value:b,path:'game.settings.get(draw-steel, malice)'};
  return {value:null,path:null};
}

// Basic Tactical Advisor: conservative estimates, not a legality or execution engine.
export function tierProbabilities(mod,edges=0,banes=0) {
  if(![mod,edges,banes].every(Number.isFinite))return null;
  const net=Math.min(2,Math.max(0,edges))-Math.min(2,Math.max(0,banes)), out=[0,0,0];
  for(let a=1;a<=10;a++)for(let b=1;b<=10;b++){
    const natural=a+b,total=natural+mod+(Math.abs(net)===1?2*net:0);
    let tier=total<=11?0:total<=16?1:2;
    if(Math.abs(net)===2)tier=Math.max(0,Math.min(2,tier+Math.sign(net)));
    if(natural>=19)tier=2;
    out[tier]++;
  }
  return out.map(x=>x/100);
}
export function simpleDamage(value,chr) {
  const direct=num(value);if(direct!==null)return Math.max(0,direct);
  if(typeof value!=='string'||!Number.isFinite(chr))return null;
  if(value.trim()==='@chr')return Math.max(0,chr);
  const m=value.trim().match(/^([+-]?\d+(?:\.\d+)?)\s*([+-])\s*@chr$/);
  return m?Math.max(0,Number(m[1])+(m[2]==='+'?chr:-chr)):null;
}
export function estimateDamage(a,extraEdge=0){
  const p=a.power??{},r=p.roll??{},chr=num(p.characteristic?.value);
  if(r.enabled!==true||r.reactive||r.formula!=='@chr'||chr===null||r.dice?.number!==2||r.dice?.faces!==10)return null;
  const effects=values(p.effects).filter(e=>e.type==='damage'),tiers=[0,0,0];
  if(!effects.length)return null;
  for(const e of effects)for(let i=0;i<3;i++){
    const t=e.damage?.['tier'+(i+1)];
    if(!t||!['',null,undefined,'none'].includes(t.potency?.characteristic))return null;
    const v=simpleDamage(t.value,chr);if(v===null)return null;tiers[i]+=v;
  }
  const probabilities=tierProbabilities(chr,(num(r.edges)??0)+extraEdge,num(r.banes)??0);
  return {tiers,probabilities,expected:Math.round(tiers.reduce((s,v,i)=>s+v*probabilities[i],0)*100)/100};
}
export function tacticalAdvisor(report){
  const result={status:'planning-only',candidates:[],maliceOptions:[],notes:[
    'Planejamento de próxima ativação. Confirme lado da iniciativa, ações restantes, linha de efeito, terreno e regras textuais.',
    'Dano bruto esperado: sem imunidades, fraquezas, condições, efeitos adicionais ou ações extras de críticos. Score heurístico, não probabilidade.'
  ],excluded:[]};
  const c=report.combat;
  if(!c?.started||report.defaultInitiativeMode!==true){result.status='no-supported-combat';result.notes.push('Requer combate iniciado no modo de iniciativa padrão.');return result;}
  if(!report.scene?.grid?.isSquare){result.status='unsupported-grid';return result;}
  if(c.current?.combatantId||c.turn!=null)result.notes.push('Turno em andamento: não rastreamos orçamento de ações; sugestões apenas para ativações futuras.');
  const members=new Map(values(c.combatants).filter(m=>!m.sceneId||m.sceneId===report.scene.id).map(m=>[m.tokenId,m]));
  const eligible=t=>t.actor&&members.has(t.id)&&!members.get(t.id).defeated&&!t.actor.status?.includes('dead')&&num(t.actor.stamina)>0;
  const enemies=report.tokens.filter(t=>t.side==='enemy'&&eligible(t)),heroes=report.tokens.filter(t=>t.side==='hero'&&eligible(t)&&!t.hidden);
  const pool=num(report.malice?.value??c.malice),catalog=new Map();
  for(const t of enemies)for(const a of t.actor.abilities??[]){
    if(a.category!=='maliceAncestry')continue;
    const cost=num(a.resource),key=(a.dsid||a.compendiumSource||a.name)+'|'+cost;
    if(!catalog.has(key))catalog.set(key,{name:a.name,cost,affordable:cost===null||pool===null?null:pool>=cost,actors:[],note:'Confirmar timing e uso anterior.'});
    catalog.get(key).actors.push(t.name);
  }
  result.maliceOptions=[...catalog.values()].sort((a,b)=>(a.cost??Infinity)-(b.cost??Infinity));
  for(const t of enemies){
    const m=members.get(t.id);
    if(m.active||m.id===c.current?.combatantId||!(num(m.initiative)>0)||m.groupId||t.hidden||t.actor.status?.length){
      result.excluded.push({name:t.name,reason:'Ativo, sem ativação, grupo/squad, token oculto ou condição a avaliar manualmente.'});continue;
    }
    const speed=num(t.actor.speed);
    for(const a of t.actor.abilities??[]){
      if(a.action!=='main'||!['melee','ranged'].includes(a.distance?.type)||!['creature','creatureObject','enemy'].includes(a.target?.type)||num(a.target?.value)!==1||a.category==='freeStrike'||a.trigger||a.rawSystem?.prerequisites?.value)continue;
      if(a.target.custom&&!(t.actor.organization==='minion'&&/per minion/i.test(a.target.custom)))continue;
      const cost=a.resource==null?0:num(a.resource),range=num(a.distance.primary);
      if(cost===null||cost<0||(cost>0&&(pool===null||pool<cost))||range===null||range<1)continue;
      for(const h of heroes){
        if(t.elevation==null||h.elevation==null||t.elevation!==h.elevation||(t.levelId&&h.levelId&&t.levelId!==h.levelId))continue;
        const distance=squareDistance(t.cells,h.cells);if(distance===null||distance<1)continue;
        const gap=Math.max(0,distance-range),charge=a.keywords?.includes('charge')&&a.distance.type==='melee';
        let plan='in-range';
        if(gap>0){if(!(speed>0))continue;if(gap<=speed)plan='advance';else if(charge&&gap<=2*speed)plan='advance-charge';else continue;}
        const notes=[];let edge=0;
        if(a.dsid==='bow'&&plan==='in-range'&&a.effects?.some(e=>/sniper.*doesn.t use a move action.*gains an edge/i.test(e.description??''))){edge=1;notes.push('Edge condicional: não usar Move Action nesta ativação.');}
        const estimate=estimateDamage(a,edge);if(!estimate)continue;
        if(gap)notes.push('Movimento mínimo teórico; sem validação de caminho ou ocupação.');
        if(plan==='advance-charge')notes.push('Confirmar caminho de Charge e orçamento de ambas as ações.');
        if(a.effects?.length||values(a.power?.effects).some(e=>e.type!=='damage'))notes.push('Efeitos adicionais requerem avaliação manual.');
        if(t.actor.organization==='minion')notes.push('Minion: estimativa individual, sem squad/captain.');
        if(h.actor.status?.length)notes.push('Condições do alvo não avaliadas.');
        if(cost)notes.push('Custo individual; não reserva nem consome Malice.');
        const score=Math.round((estimate.expected-0.2*gap-0.4*cost)*100)/100;
        result.candidates.push({actorId:t.id,actor:t.name,role:t.actor.role,abilityId:a.id,ability:a.name,targetId:h.id,target:h.name,distance,range,minimumMove:gap,plan,cost,estimate,score,notes});
      }
    }
  }
  result.candidates.sort((a,b)=>b.score-a.score||a.minimumMove-b.minimumMove||a.cost-b.cost||a.actor.localeCompare(b.actor)||a.target.localeCompare(b.target));
  result.candidates=result.candidates.slice(0,30);
  return result;
}
