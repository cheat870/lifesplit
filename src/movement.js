const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const distance2D = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const WATER_BIOMES = new Set(["ocean","lake","river"]);
const SHELTER_BIOMES = new Set(["forest","tropical-forest","wetland","cave"]);
const canUseHabitat = (tile, profile) => WATER_BIOMES.has(tile.biome) ? profile.canSwim : tile.suitable && (profile.canWalk || (profile.aquatic && tile.moisture >= .24));

export function createMovementProfile(dna = {}) {
  const aquatic = (dna.diet ?? .5) < .18;
  const amphibious = !aquatic && ((dna.diet ?? .5) < .42 || (dna.tolerance ?? .5) > .82);
  const terrestrial = !aquatic || amphibious;
  return {
    aquatic, amphibious, terrestrial,
    canSwim: aquatic || amphibious,
    canWalk: terrestrial,
    canClimb: (dna.climbing ?? .4) > .24,
    climbFactor: clamp((dna.climbing ?? .4) * .72 + (dna.defense ?? .35) * .18 + (dna.speed ?? .5) * .1, .08, 1),
    crawl: (dna.mobility ?? .5) < .28 || (dna.bodySize ?? .5) < .18,
    maxSpeed: .36 + (dna.speed ?? .5) * .86 + (dna.mobility ?? .5) * .24,
    acceleration: .45 + (dna.acceleration ?? .5) * 1.25,
    turnSpeed: .65 + (dna.turning ?? .5) * 2.7,
    staminaMax: .3 + (dna.stamina ?? .5) * .7,
    preferredHabitat: aquatic ? "water" : (dna.diet ?? .5) > .76 ? "forest" : "grassland"
  };
}

function habitatScore(tile, profile, role) {
  if (WATER_BIOMES.has(tile.biome)) return profile.canSwim ? .75 + tile.nutrient * .25 : -1;
  if (!tile.suitable) return -1;
  const roleScore = role === "Producer" ? (["wetland","forest","tropical-forest"].includes(tile.biome) ? .92 : .58)
    : role === "Herbivore" ? (["grassland","forest","beach"].includes(tile.biome) ? .94 : .5)
    : role === "Decomposer" ? (["wetland","forest","tropical-forest"].includes(tile.biome) ? .96 : .55)
    : (["forest","grassland","tropical-forest"].includes(tile.biome) ? .82 : .62);
  return roleScore + tile.nutrient * .18 - Math.max(0, tile.slope - profile.climbFactor) * .4;
}

function findHabitatDestination(cell, { sample, profile, role, size, preferred, radius = 8 }) {
  let best = null, bestScore = -Infinity;
  for (let ring = 2; ring <= radius; ring += 2) for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8, x = clamp(cell.x + Math.cos(a) * ring, -size*.46, size*.46), z = clamp(cell.z + Math.sin(a) * ring, -size*.46, size*.46);
    const tile = sample(x,z);
    const score = preferred === "water" ? (profile.canSwim && WATER_BIOMES.has(tile.biome) ? 1 + tile.water : -1)
      : preferred === "shelter" ? (SHELTER_BIOMES.has(tile.biome) ? .9 + tile.nutrient*.2 : -1)
      : habitatScore(tile,profile,role);
    const key=`${Math.round(x/2)},${Math.round(z/2)}`,visited=cell.visitedCells?.[key]||0;
    const explorationBonus=preferred!=="water"&&preferred!=="shelter"?Math.max(0,.4-visited*.12):0;
    if (score+explorationBonus > bestScore) { bestScore=score+explorationBonus; best={x,z}; }
  }
  return best;
}

export function chooseAutonomousGoal(cell, context) {
  const { predator, food, mate, companion, sample, profile, size } = context;
  if (predator && predator.distance < Math.max(3.2, cell.visionRange * .85)) {
    const away = Math.atan2(cell.z-predator.z, cell.x-predator.x);
    let target={x:clamp(cell.x+Math.cos(away)*6,-size*.46,size*.46),z:clamp(cell.z+Math.sin(away)*6,-size*.46,size*.46)};
    const tile=sample(target.x,target.z);
    if ((WATER_BIOMES.has(tile.biome)&&!profile.canSwim)||(!WATER_BIOMES.has(tile.biome)&&!profile.canWalk)) target=findHabitatDestination(cell,{...context,preferred:profile.canSwim?"water":"shelter",radius:5})||target;
    return { type:"escape", behavior:"Escape", target, priority:100, recalcSeconds:.45 };
  }
  if (cell.energy < .14 || cell.stamina < .13) return { type:"rest", behavior:"Rest", target:findHabitatDestination(cell,{...context,preferred:"shelter",radius:5}), priority:90, recalcSeconds:2.5 };
  if (food && (cell.energy < .78 || food.distance < 1.6)) return { type:"food", behavior:"Eat", target:{x:food.x,z:food.z}, priority:80, recalcSeconds:1.1 };
  if (cell.hydration != null && cell.hydration < .25 && profile.canSwim) return { type:"water", behavior:"Explore", target:findHabitatDestination(cell,{...context,preferred:"water",radius:10}), priority:70, recalcSeconds:2.5 };
  if (mate && cell.age >= cell.splitAt && cell.energy > .62) return { type:"mate", behavior:"Communicate", target:{x:mate.x,z:mate.z}, partnerId:mate.id, priority:60, recalcSeconds:1.8 };
  if (companion) return { type:"follow", behavior:"Communicate", target:{x:companion.x,z:companion.z}, partnerId:companion.id, priority:45, recalcSeconds:2 };
  if (cell.health < .42 || cell.energy < .34) return { type:"shelter", behavior:"Rest", target:findHabitatDestination(cell,{...context,preferred:"shelter",radius:8}), priority:40, recalcSeconds:3 };
  const target=findHabitatDestination(cell,{...context,preferred:profile.preferredHabitat,radius:9})||{x:clamp(cell.x+Math.random()*8-4,-size*.46,size*.46),z:clamp(cell.z+Math.random()*8-4,-size*.46,size*.46)};
  return { type:"explore", behavior:"Explore", target, priority:20, recalcSeconds:4 };
}

function gridKey(ix, iz, width) { return iz * width + ix; }

export function createObstacleIndex(obstacles = [], cellSize = 2) {
  const buckets=new Map();
  for(const obstacle of obstacles){const gx=Math.floor(obstacle.x/cellSize),gz=Math.floor(obstacle.z/cellSize),key=`${gx},${gz}`;if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(obstacle);}
  return { nearby(x,z,radius=2.5){const gx=Math.floor(x/cellSize),gz=Math.floor(z/cellSize),range=Math.ceil(radius/cellSize),found=[];for(let dz=-range;dz<=range;dz++)for(let dx=-range;dx<=range;dx++)found.push(...(buckets.get(`${gx+dx},${gz+dz}`)||[]));return found;} };
}

export function organismSpacing(a, b) {
  return Math.max(.9, ((a.size || .5) + (b.size || .5)) * .88);
}

export function findSpawnPosition(origin, profile, { sample, size, obstacles = [], organisms = [], seed = 0 } = {}) {
  const angleOffset = (seed * 2.3999632297) % (Math.PI * 2);
  let best = null, bestClearance = -Infinity;
  for (const radius of [1.15, 1.6, 2.2, 2.9, 3.7]) {
    for (let index = 0; index < 16; index++) {
      const angle = angleOffset + index * Math.PI / 8;
      const point = { x: clamp(origin.x + Math.cos(angle) * radius, -size * .46, size * .46), z: clamp(origin.z + Math.sin(angle) * radius, -size * .46, size * .46) };
      const tile = sample(point.x, point.z);
      if (!canUseHabitat(tile, profile)) continue;
      const treeClearance = obstacles.reduce((min, item) => Math.min(min, Math.hypot(point.x - item.x, point.z - item.z) - item.radius - .45), Infinity);
      const organismClearance = organisms.reduce((min, item) => item.id === origin.id ? min : Math.min(min, Math.hypot(point.x - item.x, point.z - item.z) - organismSpacing({ size: .5 }, item)), Infinity);
      const clearance = Math.min(treeClearance, organismClearance);
      if (clearance > bestClearance) { bestClearance = clearance; best = { ...point, tile, angle, clearance }; }
      if (clearance >= .05) return { ...point, tile, angle, clearance };
    }
  }
  if (best) return best;
  const angle = angleOffset, point = { x: clamp(origin.x + Math.cos(angle) * 1.2, -size * .46, size * .46), z: clamp(origin.z + Math.sin(angle) * 1.2, -size * .46, size * .46) };
  return { ...point, tile: sample(point.x, point.z), angle, clearance: bestClearance };
}

class MinHeap {
  constructor(){this.values=[];}
  push(item){const a=this.values;a.push(item);let i=a.length-1;while(i>0){const p=(i-1)>>1;if(a[p].score<=item.score)break;a[i]=a[p];i=p;}a[i]=item;}
  pop(){const a=this.values;if(!a.length)return null;const first=a[0],last=a.pop();if(a.length){let i=0;while(true){let c=i*2+1;if(c>=a.length)break;if(c+1<a.length&&a[c+1].score<a[c].score)c++;if(a[c].score>=last.score)break;a[i]=a[c];i=c;}a[i]=last;}return first;}
  get length(){return this.values.length;}
}

export function findPathAStar(start, target, { size, sample, profile, obstacles = [], resolution = .8, maxExpanded = 900 }) {
  if (!target) return [];
  const width=Math.ceil(size/resolution)+1,half=size/2;
  const coord=(x,z)=>({ix:clamp(Math.round((x+half)/resolution),0,width-1),iz:clamp(Math.round((z+half)/resolution),0,width-1)});
  const world=(ix,iz)=>({x:clamp(ix*resolution-half,-half,half),z:clamp(iz*resolution-half,-half,half)});
  const s=coord(start.x,start.z),g=coord(target.x,target.z),si=gridKey(s.ix,s.iz,width),gi=gridKey(g.ix,g.iz,width),total=width*width;
  const blocked=new Uint8Array(total),clearance=.43;
  for(const obstacle of obstacles){const min=coord(obstacle.x-obstacle.radius-clearance,obstacle.z-obstacle.radius-clearance),max=coord(obstacle.x+obstacle.radius+clearance,obstacle.z+obstacle.radius+clearance);for(let z=min.iz;z<=max.iz;z++)for(let x=min.ix;x<=max.ix;x++){const p=world(x,z);if(Math.hypot(p.x-obstacle.x,p.z-obstacle.z)<obstacle.radius+clearance)blocked[gridKey(x,z,width)]=1;}}
  blocked[si]=0;
  if(blocked[gi]){
    let nearest=null,dist=Infinity;
    for(let r=1;r<=6&&!nearest;r++)for(let dz=-r;dz<=r;dz++)for(let dx=-r;dx<=r;dx++){const x=g.ix+dx,z=g.iz+dz;if(x<0||z<0||x>=width||z>=width)continue;const id=gridKey(x,z,width);if(!blocked[id]){const p=world(x,z),d=Math.hypot(p.x-target.x,p.z-target.z);if(d<dist){dist=d;nearest={ix:x,iz:z,id};}}}
    if(nearest){g.ix=nearest.ix;g.iz=nearest.iz;}
  }
  const goalId=gridKey(g.ix,g.iz,width),gPos=world(g.ix,g.iz),gTile=sample(gPos.x,gPos.z);
  const canStand=tile=>canUseHabitat(tile,profile);
  if(!canStand(gTile)){
    let candidate=null,best=Infinity;
    for(let r=1;r<=10;r++)for(let dz=-r;dz<=r;dz++)for(let dx=-r;dx<=r;dx++){const x=g.ix+dx,z=g.iz+dz;if(x<0||z<0||x>=width||z>=width)continue;const p=world(x,z),t=sample(p.x,p.z);if(canStand(t)){const d=(p.x-target.x)**2+(p.z-target.z)**2;if(d<best){best=d;candidate={ix:x,iz:z,id:gridKey(x,z,width)};}}}
    if(candidate){g.ix=candidate.ix;g.iz=candidate.iz;}
  }
  const finalGoal=gridKey(g.ix,g.iz,width),cost=new Float32Array(total);cost.fill(Infinity);cost[si]=0;
  const cameFrom=new Int32Array(total);cameFrom.fill(-1);const open=new MinHeap(),closed=new Uint8Array(total),startPos=world(s.ix,s.iz);
  const heuristic=(x,z)=>Math.hypot(x-g.ix,z-g.iz);open.push({id:si,score:heuristic(s.ix,s.iz)});
  const steps=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];let expanded=0;
  while(open.length&&expanded++<maxExpanded){const item=open.pop(),id=item.id;if(closed[id])continue;if(id===finalGoal)break;closed[id]=1;const ix=id%width,iz=Math.floor(id/width),here=world(ix,iz),hereTile=sample(here.x,here.z);
    for(const [dx,dz] of steps){const nx=ix+dx,nz=iz+dz;if(nx<0||nz<0||nx>=width||nz>=width)continue;const ni=gridKey(nx,nz,width);if(closed[ni]||blocked[ni])continue;const next=world(nx,nz),tile=sample(next.x,next.z);if(!canStand(tile))continue;const rise=Math.abs(tile.height-hereTile.height),allowedRise=resolution*(.24+profile.climbFactor*.7);if(rise>allowedRise)continue;
      if(dx&&dz&&(blocked[gridKey(ix+dx,iz,width)]||blocked[gridKey(ix,iz+dz,width)]))continue;
      const slopeCost=rise*(profile.canClimb?1.1:2.4),terrainCost=tile.nutrient<.12?.15:0,stepCost=(dx&&dz?1.414:1)+slopeCost+terrainCost,newCost=cost[id]+stepCost;
      if(newCost<cost[ni]){cost[ni]=newCost;cameFrom[ni]=id;open.push({id:ni,score:newCost+heuristic(nx,nz)});}
    }
  }
  if(finalGoal!==si&&cameFrom[finalGoal]===-1)return [];
  const route=[];let at=finalGoal;while(at!==si&&at>=0){route.push(world(at%width,Math.floor(at/width)));at=cameFrom[at];}route.reverse();
  if(route.length&&Math.hypot(gPos.x-target.x,gPos.z-target.z)<resolution*.3)route.push({x:target.x,z:target.z});
  return route;
}

export function resolveMovementMode(cell, tile, speedRatio = 0) {
  const profile=cell.movementProfile||createMovementProfile(cell.dna);
  if((cell.action==="Rest"||cell.goalType==="rest"||cell.goalType==="shelter")&&speedRatio<.12)return "resting";
  if(cell.action==="Eat"&&speedRatio<.16)return "eating";
  if(WATER_BIOMES.has(tile.biome)&&profile.canSwim)return "swimming";
  if(profile.aquatic&&!profile.canWalk)return "crawling";
  if(tile.slope>.72&&profile.canClimb)return "climbing";
  if(profile.crawl)return "crawling";
  if(speedRatio>.68&&cell.stamina>.2)return "running";
  return "walking";
}

export function advanceMovement(cell, dt, { destination, sample, obstacles = [], organisms = [], size, behavior = "Explore" }) {
  const profile=cell.movementProfile||createMovementProfile(cell.dna),tile=sample(cell.x,cell.z),nav=cell.navigation;
  let target=destination||null;
  if(nav){if(nav.path?.length){while(nav.pathIndex<nav.path.length&&distance2D(cell,nav.path[nav.pathIndex])<.42)nav.pathIndex++;target=nav.path[nav.pathIndex]||null;}else target=null;}
  let ax=0,az=0;
  if(target){let dx=target.x-cell.x,dz=target.z-cell.z,d=Math.hypot(dx,dz)||1;ax+=dx/d;az+=dz/d;}
  for(const obstacle of obstacles){const dx=cell.x-obstacle.x,dz=cell.z-obstacle.z,d=Math.hypot(dx,dz),range=obstacle.radius+1.05;if(d>0&&d<range){const force=(range-d)/range;ax+=dx/d*force*2.6;az+=dz/d*force*2.6;}}
  for(const other of organisms){if(other.id===cell.id)continue;let dx=cell.x-other.x,dz=cell.z-other.z,d=Math.hypot(dx,dz);if(d<.001){const angle=((Number(cell.id)||0)*2.3999632297+(Number(other.id)||1)*.754877666)% (Math.PI*2);dx=Math.cos(angle);dz=Math.sin(angle);d=1;}const gap=organismSpacing(cell,other),range=gap+1.1;if(d<range){const force=(range-d)/range;ax+=dx/d*force*3.4;az+=dz/d*force*3.4;}}
  const norm=Math.hypot(ax,az);if(norm>0){ax/=norm;az/=norm;}
  const arrived=target&&distance2D(cell,target)<.55;
  const resting=(behavior==="Rest"&&(!target||arrived))||(behavior==="Eat"&&arrived)||(behavior==="Communicate"&&target&&distance2D(cell,target)<1.1);
  const goalSpeed=resting?0:profile.maxSpeed*(behavior==="Escape"?1.12:behavior==="Eat"?.62:.78)*(profile.crawl?.58:1);
  const desiredX=ax*goalSpeed,desiredZ=az*goalSpeed;
  const accel=profile.acceleration*(cell.stamina<.15?.48:1);
  cell.vx+=(desiredX-cell.vx)*Math.min(1,accel*dt*3.3);cell.vz+=(desiredZ-cell.vz)*Math.min(1,accel*dt*3.3);
  const max=profile.maxSpeed*(behavior==="Escape"?1.12:1);const current=Math.hypot(cell.vx,cell.vz);if(current>max){cell.vx=cell.vx/current*max;cell.vz=cell.vz/current*max;}
  const nx=clamp(cell.x+cell.vx*dt,-size*.47,size*.47),nz=clamp(cell.z+cell.vz*dt,-size*.47,size*.47),nextTile=sample(nx,nz);
  const canEnter=canUseHabitat(nextTile,profile);
  const rise=Math.abs(nextTile.height-tile.height),maxRise=dt*(.7+profile.climbFactor*1.4)+.16;
  const blockedBy=obstacles.some(obstacle=>Math.hypot(nx-obstacle.x,nz-obstacle.z)<obstacle.radius+cell.size*.7);
  const blockedByOrganism=organisms.some(other=>{if(other.id===cell.id)return false;const before=Math.hypot(cell.x-other.x,cell.z-other.z),after=Math.hypot(nx-other.x,nz-other.z),physicalGap=organismSpacing(cell,other)*.78;return after<physicalGap&&after<before;});
  if(!canEnter||rise>maxRise||blockedBy||blockedByOrganism){cell.vx*=-.28;cell.vz*=-.28;cell.blockedTime=(cell.blockedTime||0)+dt;}else{cell.x=nx;cell.z=nz;cell.blockedTime=Math.max(0,(cell.blockedTime||0)-dt*2);}
  const surface=sample(cell.x,cell.z),inWater=WATER_BIOMES.has(surface.biome);
  cell.y=inWater?-.09+.16+Math.sin(cell.phase)*.075:surface.height+cell.size*.52;
  const moving=Math.hypot(cell.vx,cell.vz),ratio=clamp(moving/profile.maxSpeed,0,1);
  if(cell.stamina==null)cell.stamina=profile.staminaMax;
  if(moving>.08){cell.stamina=clamp(cell.stamina-dt*(ratio>.68?.055:.025)/Math.max(.3,cell.dna.efficiency),0,profile.staminaMax);cell.energy=clamp(cell.energy-dt*(.0018+ratio*.0022)/Math.max(.4,cell.dna.efficiency),.08,1);}else cell.stamina=clamp(cell.stamina+dt*.035,0,profile.staminaMax);
  cell.hydration=clamp((cell.hydration??.72)+(inWater?dt*.035:dt*.001),.25,1);
  cell.visitTimer=(cell.visitTimer||0)+dt;if(cell.visitTimer>.8){cell.visitTimer=0;cell.visitedCells||={};const key=`${Math.round(cell.x/2)},${Math.round(cell.z/2)}`;cell.visitedCells[key]=(cell.visitedCells[key]||0)+1;const keys=Object.keys(cell.visitedCells);if(keys.length>64)delete cell.visitedCells[keys[0]];}
  const desiredFacing=moving>.025?Math.atan2(cell.vx,cell.vz):cell.facing||0;
  let turn=desiredFacing-(cell.facing||0);while(turn>Math.PI)turn-=Math.PI*2;while(turn<-Math.PI)turn+=Math.PI*2;
  cell.facing=(cell.facing||0)+clamp(turn,-profile.turnSpeed*dt,profile.turnSpeed*dt);
  cell.movementMode=resolveMovementMode(cell,surface,ratio);cell.surfaceHeight=surface.height;cell.biome=surface.biome;cell.velocity=Math.hypot(cell.vx,cell.vz);
  return {tile:surface,speed:cell.velocity,mode:cell.movementMode};
}

export { WATER_BIOMES, distance2D };
