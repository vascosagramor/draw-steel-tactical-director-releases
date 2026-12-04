// Bounded GM-local observational combat journal. Not an authoritative action ledger.
// No world documents, raw actor/item records, chat text or external network access.
const clone=x=>JSON.parse(JSON.stringify(x));
const number=x=>Number.isFinite(x)?x:null;
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export const MEMORY_LIMITS=Object.freeze({sessions:3,events:1200,tokens:150});
const context=c=>({round:c?.round??null,turn:c?.turn??null,combatantId:c?.current?.combatantId??null,tokenId:c?.current?.tokenId??null});
const identity=r=>r.scene?.id&&r.combat?.id&&r.combat.started===true?JSON.stringify([r.scene.id,r.combat.id]):null;
function frame(r,limit){
  const ids=new Set((r.combat?.combatants??[]).map(c=>c.tokenId));
  const source=(r.tokens??[]).filter(t=>ids.has(t.id));
  const tokens=source.slice(0,limit).map(t=>({
    id:t.id,name:t.name,side:t.side,hidden:!!t.hidden,organization:t.actor?.organization??null,defeated:(r.combat?.combatants??[]).some(c=>c.tokenId===t.id&&c.defeated===true),
    position:{x:number(t.x),y:number(t.y),elevation:number(t.elevation),levelId:t.levelId??null,cells:(t.cells??[]).slice(0,400).map(p=>({i:p.i,j:p.j})).sort((a,b)=>a.i-b.i||a.j-b.j)},
    stamina:number(t.actor?.stamina),temporary:number(t.actor?.temporary),speed:number(t.actor?.speed),
    conditions:Array.isArray(t.actor?.status)?[...new Set(t.actor.status)].sort():null
  })).sort((a,b)=>a.id.localeCompare(b.id));
  return {context:context(r.combat),squareGrid:r.scene?.grid?.isSquare??null,malice:number(r.malice?.value),partial:source.length>limit||r.memoryPartial===true||(r.errors??[]).some(e=>e.scope==='token'||e.scope==='combat'),tokens};
}
function activation(s){return s?{key:s.key,serial:s.serial,actorId:s.actorId,name:s.name,round:s.round}:null;}
const delta=(a,b)=>a===null||b===null?null:b-a;
export class CombatMemory{
  constructor({limits={},now=()=>new Date().toISOString()}={}){
    this.limits={...MEMORY_LIMITS,...limits};this.now=now;this.sessions=[];this.active=null;this.sequence=0;this.droppedSessions=0;this.errors=0;this.warningKey=null;this.consistencyKey=null;this.reconciliationKey=null;this.source='initial';this.pendingFrame=null;
  }
  push(type,data={},state=null){
    const s=this.active;if(!s)return;
    s.events.push({seq:++this.sequence,at:this.now(),type,source:this.source,activation:activation(state),...clone(data)});
    while(s.events.length>this.limits.events){s.events.shift();s.droppedEvents++;}
  }
  // The tracker emits transitions before discarding its state. A session remains
  // available after combat ends. Returning to a scope opens a new observed segment.
  sync(report,tracker,source='snapshot'){
    this.source=source;
    const key=identity(report);
    if(this.active?.key!==key){
      if(this.active){
        tracker.sync({});
        this.push('SESSION_CLOSED',{reason:report.memoryReason??(key?'scope-changed':'scope-unavailable'),lastObserved:this.active.latest?.context??null});
        this.active.closedAt=this.now();this.active=null;this.warningKey=null;
      }
      if(key){
        const s={id:++this.sequence,key,combatId:report.combat.id,sceneId:report.scene.id,sceneName:report.scene.name??null,openedAt:this.now(),closedAt:null,droppedEvents:0,events:[],initial:null,latest:null};
        this.sessions.push(s);this.active=s;
        while(this.sessions.length>this.limits.sessions){this.sessions.shift();this.droppedSessions++;}
        this.push('SESSION_OPENED',{context:context(report.combat),baseline:'first-observed-not-necessarily-start'});
      }
    }
    if(!key)return tracker.sync({});
    const next=frame(report,this.limits.tokens),prev=this.active.latest;
    const previousTurn=tracker.snapshot();
    this.pendingFrame=next;
    let currentTurn;try{currentTurn=tracker.sync(report);}finally{this.pendingFrame=null;}
    // Attach state deltas to an activation only if the observed boundaries agree.
    // Changes during a turn transition remain combat-level observations.
    const sameTurn=previousTurn&&currentTurn&&previousTurn.serial===currentTurn.serial&&eq(prev?.context,next.context)?currentTurn:null;
    if(!prev)this.active.initial=clone(next);
    else this.diff(prev,next,sameTurn);
    this.active.latest=next;
    return currentTurn;
  }
  diff(a,b,s){
    const boundary={from:a.context,to:b.context};
    const emit=(type,data)=>this.push(type,{boundary,...data,causality:'unassigned'},s);
    if(a.malice!==b.malice)emit('MALICE_CHANGED',{before:a.malice,after:b.malice,delta:delta(a.malice,b.malice)});
    const prev=new Map(a.tokens.map(t=>[t.id,t])),next=new Map(b.tokens.map(t=>[t.id,t]));
    for(const [id,t] of next){
      const old=prev.get(id);
      if(!old){if(!a.partial)emit('TOKEN_OBSERVED',{tokenId:id,name:t.name,after:t});continue;}
      const base={tokenId:id,name:t.name};
      if(!eq(old.position,t.position))emit('POSITION_CHANGED',{...base,before:old.position,after:t.position,observedSpeed:{before:old.speed,after:t.speed},squareGrid:a.squareGrid===true&&b.squareGrid===true,partial:a.partial||b.partial});
      if(old.stamina!==t.stamina||old.temporary!==t.temporary)emit('STAMINA_CHANGED',{...base,before:{stamina:old.stamina,temporary:old.temporary},after:{stamina:t.stamina,temporary:t.temporary},delta:delta(old.stamina,t.stamina),temporaryDelta:delta(old.temporary,t.temporary)});
      if(old.speed!==t.speed||!eq(old.conditions,t.conditions))emit('ACTOR_STATE_CHANGED',{...base,before:{speed:old.speed,conditions:old.conditions},after:{speed:t.speed,conditions:t.conditions}});
    }
    if(!b.partial)for(const [id,t] of prev)if(!next.has(id))emit('TOKEN_NO_LONGER_OBSERVED',{tokenId:id,name:t.name});
  }
  // All actions are either Director-confirmed records or explicitly unconfirmed observations.
  turnEvent(type,state,data={}){
    const edge=type==='ACTIVATION_STARTED'?this.pendingFrame:type==='ACTIVATION_ENDED'?this.active?.latest:null;
    if(edge)data={...data,observedBoundary:{context:edge.context,malice:edge.malice,actor:edge.tokens.find(t=>t.id===state.actorId)??null,partial:edge.partial,kind:type==='ACTIVATION_STARTED'?'first-observed':'last-observed'}};
    if(['PLAN_SELECTED','STEP_CONFIRMED','STEP_SKIPPED','ACTION_RECORDED','ACTION_RECONCILED','ACTION_EXTENDED','TARGET_DECLARED','RECORD_UNDONE','PLAN_ABANDONED','PLAN_RELEASED','ACTIVATION_ENDED'].includes(type)&&this.active?.latest){
      const p=state.locked?.plan??data.plan,ids=new Set([state.actorId,p?.targetId,data.target?.id,data.targetId,...(p?.verificationSpec?.speedTargets??[]).map(t=>t.id),...(p?.beneficiaries??[]).map(t=>t.id)]);
      const frame=this.active.latest;
      data={...data,verificationFrame:{malice:frame.malice,partial:frame.partial,tokens:frame.tokens.filter(t=>ids.has(t.id))}};
    }
    this.push(type,data,state);
    if(type==='ACTIVATION_STARTED'||type==='ACTIVATION_ENDED'||type==='PLAN_SELECTED'||type==='PLAN_ABANDONED'||type==='PLAN_RELEASED'){this.warningKey=null;this.consistencyKey=null;}
  }
  assessments(state,consistency,reconciliation){
    if(!state)return;
    if(state.locked&&consistency){const summary={index:consistency.index,step:consistency.step,status:consistency.status,messages:consistency.messages,routeDeviation:consistency.routeDeviation,geometryCompatible:consistency.geometryCompatible??null,alternatives:consistency.alternatives.map(x=>({name:x.name,target:x.target,destination:x.route?.destination??null,totalCost:x.route?.totalCost??null}))};const key=JSON.stringify([state.serial,state.locked.id,summary]);if(key!==this.consistencyKey){this.consistencyKey=key;this.push('CONSISTENCY_CHANGED',{lockId:state.locked.id,assessment:summary},state);}}
    const m=reconciliation?.movement,a=reconciliation?.abilities??[];const key=JSON.stringify([state.serial,m?.events>0,m?.possibleExcess??false,a.map(x=>x.seq)]);if(key!==this.reconciliationKey){const prior=this.reconciliationKey;this.reconciliationKey=key;if(m?.events||a.length)this.push('ACTION_UNRECONCILED',{movement:m?{events:m.events,observed:m.observed,stableSpeed:m.stableSpeed,possibleExcess:m.possibleExcess}:null,abilities:a.map(x=>({seq:x.seq,name:x.name}))},state);else if(prior&&JSON.parse(prior)[0]===state.serial)this.push('RECONCILIATION_CLEARED',{},state);}
  }
  warnings(state,checks){
    if(!state?.locked)return;
    const messages=checks?.messages??[],key=JSON.stringify([state.serial,state.locked.id,messages]);
    if(key===this.warningKey)return;
    const previous=this.warningKey;this.warningKey=key;
    if(messages.length)this.push('PLAN_WARNING',{lockId:state.locked.id,messages},state);
    else if(previous)this.push('PLAN_WARNING_CLEARED',{lockId:state.locked.id},state);
  }
  snapshot(){
    return clone({schema:1,scope:'gm-browser-session',limits:this.limits,activeSessionId:this.active?.id??null,droppedSessions:this.droppedSessions,errors:this.errors,sessions:this.sessions});
  }
}
