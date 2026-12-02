// Native Foundry v14 / DS 1.2.3 spatial queries. No mutation or token cloning.
// Hypothetical LOE uses the same move polygon backend and inset vertices as DS token.hasLineOfEffect.
export function createFoundrySpatialOracle(report,canvasRef,config){
  const live=new Map((canvasRef.tokens?.placeables??[]).map(t=>[t.id,t]));
  const grid=canvasRef.grid,rect=canvasRef.dimensions?.sceneRect;
  const size=grid?.size,unit=grid?.distance;
  const regionCount=report.scene?.regions?.filter(r=>r.behaviors?.some(b=>!b.disabled)).length??0;
  const point=(t,p)=>({x:t.center.x+(p.j-t.cells[0].j)*size,y:t.center.y+(p.i-t.cells[0].i)*size,elevation:t.elevation});
  const bounds=(t,p)=>{
    const c=point(t,p),half=size/2;
    return !!rect&&[rect.x,rect.y,rect.width,rect.height,size,c.x,c.y].every(Number.isFinite)&&c.x-half>=rect.x&&c.y-half>=rect.y&&c.x+half<=rect.x+rect.width&&c.y+half<=rect.y+rect.height;
  };
  const native=(t)=>live.get(t.id);
  const sourceOverrides=(report.tokens??[]).some(t=>t.source==='GM override');
  return {
    now:()=>performance.now(),
    supported:(t,h)=>!!native(t)&&!!native(h)&&!!rect&&size>0&&unit>0&&typeof native(t).checkCollision==='function'&&typeof native(t).hasLineOfEffect==='function'&&!!t.center,
    inBounds:bounds,
    step(t,a,b){
      const obj=native(t),from=point(t,a),to=point(t,b);
      const hit=obj.checkCollision(to,{origin:from,type:'move',mode:'any'});
      if(typeof hit!=='boolean')return null;
      if(hit)return {blocked:true};
      if(!regionCount)return {blocked:false,cost:1,difficult:false,source:'native wall collision + square cost'};
      // For regions use the read-only preview APIs. A non-1-square measurement or missing
      // terrain support is unknown, not a normal square. Custom damaging effects still need GM review.
      if(typeof obj.createTerrainMovementPath!=='function'||typeof obj.measureMovementPath!=='function')return null;
      const wp=p=>({x:p.x-size/2,y:p.y-size/2,elevation:p.elevation,width:1,height:1,depth:obj.document.depth,shape:obj.document.shape,level:obj.document.level?.id??obj.document.levelId??(typeof obj.document.level==='string'?obj.document.level:undefined),snapped:true,action:'walk'});
      const path=obj.createTerrainMovementPath([wp(from),wp(to)],{preview:true});
      if(!Array.isArray(path)||path.length<2)return null;
      const m=obj.measureMovementPath(path,{preview:true});
      if(!m||m.spaces!==1||!Number.isFinite(m.cost)||m.cost<unit)return null;
      const cost=m.cost/unit;
      if(!Number.isFinite(cost)||cost<1)return null;
      return {blocked:false,cost,difficult:cost>1,nativeTerrain:true,source:'native terrain preview (experimental)'};
    },
    loe(t,p,h){
      const a=native(t),b=native(h),c=point(t,p);
      if(p.i===t.cells[0].i&&p.j===t.cells[0].j){const v=a.hasLineOfEffect(b);return typeof v==='boolean'?v:null;}
      const av=a.insetVertices,bv=b.insetVertices,backend=config.Canvas?.polygonBackends?.move;
      if(!av?.length||!bv?.length||!backend?.testCollision)return null;
      const dx=c.x-t.center.x,dy=c.y-t.center.y;
      for(const v of av)for(const w of bv){
        const collisions=backend.testCollision({...v,x:v.x+dx,y:v.y+dy},w,{type:'move',mode:'all'});
        if(!Array.isArray(collisions)||collisions.some(x=>!Array.isArray(x.edges)))return null;
        if(!collisions.some(x=>x.edges.some(e=>e.object?.document?.blocksLineOfEffect??true)))return true;
      }
      return false;
    },
    currentModifiers(t,h,a){
      if(sourceOverrides)return null;
      const obj=native(t),target=native(h);
      if(!a.keywords?.includes('strike'))return {edges:0,banes:0,flanking:false,rangedDistraction:false};
      if(a.distance.type==='melee'){
        if(typeof obj.isFlanking!=='function')return null;
        const f=obj.isFlanking(target);if(typeof f!=='boolean')return null;
        return {edges:f?1:0,banes:0,flanking:f,rangedDistraction:false};
      }
      if(a.distance.type==='ranged'){
        if(typeof obj.hasEnemyAdjacent!=='function')return null;
        const b=obj.hasEnemyAdjacent();if(typeof b!=='boolean')return null;
        return {edges:0,banes:b?1:0,flanking:false,rangedDistraction:b};
      }
      return null;
    }
  };
}
