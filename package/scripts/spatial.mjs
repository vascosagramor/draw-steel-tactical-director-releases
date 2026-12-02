// Bounded conservative spatial planner for square-grid terrestrial 1x1 attackers.
// H76,267–270,274–276. Coordinates are grid offsets i=row, j=column.
// Native collision/terrain supplied by a read-only adapter. No token movement or targeting.
const finite=Number.isFinite;
const dirs=[[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
const key=p=>p.i+','+p.j;
const same=(a,b)=>a.i===b.i&&a.j===b.j;
const valid=p=>Number.isInteger(p?.i)&&Number.isInteger(p?.j);
const dist=(p,cells)=>Math.min(...cells.map(q=>Math.max(Math.abs(p.i-q.i),Math.abs(p.j-q.j))));
const add=(p,d)=>({i:p.i+d[0],j:p.j+d[1]});
const verdict=(status,reason,extra={})=>({status,reason,...extra});
const compatible=(a,b)=>a.elevation===b.elevation&&(a.levelId??null)===(b.levelId??null);
export const SPATIAL_LIMITS=Object.freeze({nodes:350,queries:4500,milliseconds:180,speed:16});
export function createSpatialPlanner(report,oracle,limits={}){
  const cap={...SPATIAL_LIMITS,...limits},cache=new Map(),searches=new Map();
  let queries=0,limited=false,failures=0,unknownQueries=0;
  const clock=oracle.now??(()=>0),deadline=clock()+cap.milliseconds;
  const call=(name,k,...args)=>{
    const id=name+'|'+k;
    if(cache.has(id)){const cached=cache.get(id);if(cached===null&&name!=='currentModifiers')unknownQueries++;return cached;}
    if(queries>=cap.queries||clock()>deadline){limited=true;return null;}
    queries++;let r=null;
    try{r=oracle[name]?.(...args)??null;}catch{failures++;}
    if(r===null&&name!=='currentModifiers')unknownQueries++;
    cache.set(id,r);return r;
  };
  function occupants(t,p){return (report.tokens??[]).filter(o=>o.id!==t.id&&compatible(t,o)&&o.cells?.some(c=>same(c,p)));}
  function stop(t,p){return !occupants(t,p).length;}
  function step(t,a,b,{charge=false}={}){
    if(!oracle.inBounds?.(t,b))return null;
    const occ=occupants(t,b);
    // Passing allies is allowed; enemies are difficult terrain; unknown occupants blocked conservatively.
    if(occ.some(o=>!['hero','enemy'].includes(o.side)))return null;
    const enemy=occ.some(o=>o.side!==t.side);
    const data=call('step',t.id+'|'+key(a)+'>'+key(b),t,a,b);
    if(!data||data.blocked!==false||!finite(data.cost)||data.cost<1)return null;
    const crawl=t.actor.status?.includes('prone');
    // Prepared region cost may include other multipliers. For this subset, take max of
    // enemy-square and configured cost, then add crawl only when oracle says cost excludes crawl.
    // Native region/crawl overlap is unresolved; never count it as a confirmed route.
    if(crawl&&data.nativeTerrain)return null;
    const cost=Math.max(data.cost,enemy?2:1)+(crawl?1:0);
    if(charge&&(crawl||enemy||data.cost!==1||data.difficult!==false))return null;
    return {cost,terrain:cost>1,source:data.source??'unknown'};
  }
  function loe(t,p,h){return call('loe',t.id+'|'+key(p)+'>'+h.id,t,p,h);}
  function supported(t,h){
    if(!report.scene?.grid?.isSquare||!oracle.inBounds||!valid(t.cells?.[0])||t.cells.length!==1||t.width!==1||t.height!==1||
      !h.cells?.length||!h.cells.every(valid)||!finite(t.elevation)||!compatible(t,h))return false;
    // Mixed-elevation/level occupancy and exotic movement are deferred, not flattened.
    if((report.tokens??[]).some(o=>!compatible(t,o)))return false;
    if((report.scene.levels?.length??0)>1)return false;
    if(!t.actor.movement?.types?.includes?.('walk'))return false;
    return oracle.supported?.(t,h)===true;
  }
  function reachable(t,speed){
    const id=t.id+'|'+speed;
    if(searches.has(id))return searches.get(id);
    const origin=t.cells[0],best=new Map([[key(origin),{p:origin,cost:0,path:[origin]}]]),queue=[best.get(key(origin))];
    let expanded=0,truncated=false;
    while(queue.length){
      if(expanded>=cap.nodes||limited||clock()>deadline){truncated=true;limited=true;break;}
      queue.sort((a,b)=>b.cost-a.cost);
      const cur=queue.pop();if(best.get(key(cur.p))!==cur)continue;
      expanded++;
      if(cur.cost>=speed)continue;
      for(const d of dirs){
        const p=add(cur.p,d);
        const s=step(t,cur.p,p);if(!s)continue;
        const cost=cur.cost+s.cost;if(cost>speed||cost>=(best.get(key(p))?.cost??Infinity))continue;
        const next={p,cost,path:[...cur.path,p]};best.set(key(p),next);queue.push(next);
      }
    }
    const result={positions:[...best.values()].filter(x=>stop(t,x.p)),expanded,truncated};
    searches.set(id,result);return result;
  }
  function plan(t,h,ability){
    const unknownBefore=unknownQueries;
    if(!supported(t,h))return verdict('unsupported','Unsupported footprint, movement mode, level or elevation.');
    const start=t.cells[0],range=Number(ability.distance.primary),speed=t.actor.speed;
    if(!finite(range)||range<1||!finite(speed)||speed<0||speed>cap.speed)return verdict('unsupported','Range or speed outside bounded planner.');
    const charge=ability.keywords?.includes('charge')&&ability.distance.type==='melee',chargeOnly=ability.chargeOnly===true;
    const dazed=t.actor.status?.includes('dazed'),prone=t.actor.status?.includes('prone');
    const candidates=[];
    const inspect=(p,path,advanceCost,chargeCost,chargePath)=>{
      if(!stop(t,p)||dist(p,h.cells)>range||dist(p,h.cells)<1||loe(t,p,h)!==true)return;
      const kind=chargeCost>0?(advanceCost>0?'advance-charge':'charge'):advanceCost>0?'advance':'in-range';
      candidates.push({kind,destination:p,advancePath:path,chargePath,advanceCost,chargeCost,totalCost:advanceCost+chargeCost,remainingAdvance:speed-advanceCost,
        distanceAtAttack:dist(p,h.cells)});
    };
    inspect(start,[start],0,0,[]);
    if(candidates.length&&!chargeOnly)return verdict('path-found','Current position has native line of effect.',{...candidates[0],reachableCount:1,searchLimited:false,spatialModifiers:call('currentModifiers',t.id+'>'+h.id+'|'+ability.distance.type+'|'+ability.keywords?.includes('strike'),t,h,ability)});
    if(chargeOnly)candidates.length=0;
    if(speed<=0)return verdict(unknownQueries>unknownBefore?'unresolved':'no-supported-path','No stationary attack with native line of effect; no prepared speed.');
    // Prefer the cheapest verified route from the restricted set. Straight charge rays
    // cover 8 grid directions only, not every straight line permitted by the rules.
    const rays=(p,advancePath,advanceCost)=>{
      if(!charge||prone)return;
      for(const d of dirs){
        let pos=p,path=[p];
        for(let n=1;n<=speed;n++){
          if(limited||clock()>deadline){limited=true;return;}
          const q=add(pos,d),s=step(t,pos,q,{charge:true});if(!s)break;
          path=[...path,q];pos=q;
          inspect(q,advancePath,advanceCost,n,path);
        }
      }
    };
    // Cheap exact lower-bound route for a normal attack before expanding the entire grid.
    if(!chargeOnly&&!dazed&&!charge){
      let pos=start,path=[start],cost=0;
      while(dist(pos,h.cells)>range&&cost<speed){
        const next=dirs.map(d=>add(pos,d)).filter(q=>dist(q,h.cells)<dist(pos,h.cells)).map(q=>({q,s:step(t,pos,q)})).filter(x=>x.s&&cost+x.s.cost<=speed).sort((a,b)=>a.s.cost-b.s.cost)[0];
        if(!next)break;pos=next.q;cost+=next.s.cost;path.push(pos);
      }
      inspect(pos,path,cost,0,[]);
      if(candidates.some(c=>c.totalCost===Math.max(0,dist(start,h.cells)-range)))return verdict('path-found','Direct bounded route.',{...candidates[0],reachableCount:1,searchLimited:false,spatialModifiers:null});
    }
    rays(start,[start],0);
    const geometricMinimum=Math.max(0,dist(start,h.cells)-range);
    if(!dazed&&!candidates.some(c=>c.totalCost===geometricMinimum)){
      const reachableSet=reachable(t,speed);
      for(const x of [...reachableSet.positions].sort((a,b)=>dist(a.p,h.cells)-dist(b.p,h.cells)||a.cost-b.cost)){
        if(limited||clock()>deadline){limited=true;break;}
        if(x.cost===0)continue;
        if(!chargeOnly)inspect(x.p,x.path,x.cost,0,[]);
        // If no charge is needed, regular Advance can reach this firing position.
        if(charge&&!candidates.some(c=>c.totalCost<=x.cost))rays(x.p,x.path,x.cost);
      }
    }
    candidates.sort((a,b)=>a.totalCost-b.totalCost||a.chargeCost-b.chargeCost||a.advanceCost-b.advanceCost||a.destination.i-b.destination.i||a.destination.j-b.destination.j);
    if(!candidates.length)return verdict(limited?'search-limited':unknownQueries>unknownBefore?'unresolved':'no-supported-path','No route found in supported subset; this does not prove impossibility.');
    return verdict('path-found','Route found in bounded planar subset.',{...candidates[0],reachableCount:searches.get(t.id+'|'+speed)?.positions.length??1,searchLimited:limited,spatialModifiers:null});
  }
  function approach(t,h){
    if(!supported(t,h)||!finite(t.actor.speed)||t.actor.speed<=0||t.actor.speed>cap.speed)return null;
    const origin=t.cells[0];let pos=origin,cost=0,path=[origin],best=null;
    while(cost<t.actor.speed&&!limited){
      const next=dirs.map(d=>add(pos,d)).filter(q=>dist(q,h.cells)<dist(pos,h.cells)&&dist(q,h.cells)>0).map(q=>({q,s:step(t,pos,q)})).filter(x=>x.s&&cost+x.s.cost<=t.actor.speed).sort((a,b)=>a.s.cost-b.s.cost)[0];
      if(!next)break;pos=next.q;cost+=next.s.cost;path.push(pos);if(stop(t,pos))best={destination:pos,path:[...path],cost,distance:dist(pos,h.cells)};
    }
    return best;
  }
  return {plan,approach,hasCurrentLineOfEffect:(t,h)=>supported(t,h)?loe(t,t.cells[0],h):null,diagnostics:()=>({queries,limited,failures,unknownQueries,cachedQueries:cache.size,reachabilitySearches:searches.size,limits:cap})};
}
