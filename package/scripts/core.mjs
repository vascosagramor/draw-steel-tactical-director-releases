export const ID = 'draw-steel-tactical-director';
export const VERSION = '0.1.1';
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
