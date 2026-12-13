import test from "node:test";
import assert from "node:assert/strict";
import { makeCell } from "./life.js";
import { advanceMovement, chooseAutonomousGoal, createMovementProfile, findPathAStar, findSpawnPosition, organismSpacing, resolveMovementMode } from "./movement.js";

const flatLand=(x,z)=>({x,z,height:0,biome:"grassland",suitable:true,moisture:.65,water:.25,nutrient:.7,slope:0,temperature:22});

test("predator escape outranks nearby food, mates, and exploration",()=>{
  const cell=makeCell(1,0,0,0,0,null,{diet:.5});cell.energy=.08;cell.stamina=.08;cell.visionRange=8;
  const goal=chooseAutonomousGoal(cell,{predator:{x:1,z:0,distance:1},food:{x:2,z:1,distance:2},mate:{id:2,x:1,z:1},companion:{id:3,x:1,z:-1},sample:flatLand,profile:createMovementProfile(cell.dna),size:20});
  assert.equal(goal.type,"escape");assert.ok(goal.priority>90);assert.ok(goal.target.x<cell.x);
});

test("an organism steers away after detecting a predator",()=>{
  const cell=makeCell(12,0,0,0,0,null,{diet:.5,mobility:.8,speed:.8,acceleration:.8});cell.visionRange=8;
  const profile=createMovementProfile(cell.dna),goal=chooseAutonomousGoal(cell,{predator:{x:1,z:0,distance:1},food:null,mate:null,companion:null,sample:flatLand,profile,size:20});
  cell.movementProfile=profile;cell.stamina=profile.staminaMax;
  for(let i=0;i<70;i++)advanceMovement(cell,.02,{destination:goal.target,sample:flatLand,size:20,behavior:goal.behavior});
  assert.equal(goal.type,"escape");assert.ok(cell.x<-.1,"escape steering should move away from the predator");
});

test("hungry organisms select visible food before mate or exploration",()=>{
  const cell=makeCell(9,0,0,0,0,null,{diet:.5});cell.energy=.3;cell.stamina=.7;
  const goal=chooseAutonomousGoal(cell,{predator:null,food:{x:3,z:0,distance:3},mate:{id:2,x:1,z:1},companion:null,sample:flatLand,profile:createMovementProfile(cell.dna),size:20});
  assert.equal(goal.type,"food");assert.deepEqual(goal.target,{x:3,z:0});
});

test("A* routes around solid trees and rocks",()=>{
  const profile=createMovementProfile({diet:.5,mobility:.6,climbing:.6,speed:.5,defense:.5,acceleration:.5,turning:.5,stamina:.5});
  const obstacle={x:0,z:0,radius:1.1,kind:"tree"};
  const path=findPathAStar({x:-4,z:0},{x:4,z:0},{size:12,sample:flatLand,profile,obstacles:[obstacle],resolution:.5});
  assert.ok(path.length>4);
  assert.ok(path.every(point=>Math.hypot(point.x-obstacle.x,point.z-obstacle.z)>=obstacle.radius+.35));
});

test("movement collision keeps the organism outside the rock radius",()=>{
  const cell=makeCell(8,-4,.2,0,0,null,{diet:.5,mobility:.7,speed:.7,acceleration:.8,climbing:.7});
  cell.movementProfile=createMovementProfile(cell.dna);cell.stamina=cell.movementProfile.staminaMax;
  const rock={x:0,z:0,radius:1.05,kind:"rock"};
  const path=findPathAStar({x:cell.x,z:cell.z},{x:4,z:0},{size:12,sample:flatLand,profile:cell.movementProfile,obstacles:[rock],resolution:.5});
  cell.navigation={path,pathIndex:0};
  for(let i=0;i<500;i++)advanceMovement(cell,.02,{destination:{x:4,z:0},sample:flatLand,obstacles:[rock],size:12,behavior:"Explore"});
  assert.ok(Math.hypot(cell.x-rock.x,cell.z-rock.z)>=rock.radius+cell.size*.7-.05);
  assert.ok(cell.x>1);
});

test("slope capability changes traversable routes",()=>{
  const ramp=(x,z)=>({...flatLand(x,z),height:Math.max(0,x)*.5});
  const weak=createMovementProfile({diet:.5,mobility:.5,climbing:0,speed:.5,defense:.2});
  const climber=createMovementProfile({diet:.5,mobility:.5,climbing:1,speed:.5,defense:.6});
  const start={x:-3,z:0},goal={x:3,z:0};
  assert.equal(findPathAStar(start,goal,{size:10,sample:ramp,profile:weak,resolution:.8}).length,0);
  assert.ok(findPathAStar(start,goal,{size:10,sample:ramp,profile:climber,resolution:.8}).length>0);
});

test("aquatic organisms swim, follow elevation, and spend stamina and energy",()=>{
  const cell=makeCell(2,0,.1,0,0,null,{diet:.08,stamina:.8,speed:.8,acceleration:.8,mobility:.7});
  cell.movementProfile=createMovementProfile(cell.dna);cell.stamina=cell.movementProfile.staminaMax;cell.navigation=null;
  const sea=(x,z)=>({x,z,height:-.5+x*.02,biome:"ocean",suitable:false,moisture:.9,water:.95,nutrient:.4,slope:0,temperature:20});
  const energy=cell.energy,stamina=cell.stamina;
  for(let i=0;i<70;i++)advanceMovement(cell,.02,{destination:{x:3,z:0},sample:sea,size:12,behavior:"Explore"});
  assert.equal(cell.movementMode,"swimming");assert.ok(cell.x>.15);assert.ok(cell.stamina<stamina);assert.ok(cell.energy<energy);
  assert.ok(Math.abs(cell.y-.07)<.09);
});

test("land organisms stay out of water and track the sampled terrain height",()=>{
  const cell=makeCell(10,-1,0,0,0,null,{diet:.65,mobility:.7,speed:.7,acceleration:.8});
  cell.movementProfile=createMovementProfile(cell.dna);cell.stamina=cell.movementProfile.staminaMax;
  const shore=(x,z)=>x>0?{...flatLand(x,z),biome:"ocean",suitable:false,height:-.3}:{...flatLand(x,z),height:.2+x*.02};
  for(let i=0;i<500;i++)advanceMovement(cell,.02,{destination:{x:3,z:0},sample:shore,size:12,behavior:"Explore"});
  assert.ok(cell.x<=.1,"terrestrial movement must not cross the water boundary");
  assert.ok(Math.abs(cell.y-(shore(cell.x,cell.z).height+cell.size*.52))<1e-8);
});

test("moving toward food advances the organism and charges movement energy",()=>{
  const cell=makeCell(11,-3,0,0,0,null,{diet:.5,mobility:.8,speed:.8,acceleration:.8});
  cell.movementProfile=createMovementProfile(cell.dna);cell.stamina=cell.movementProfile.staminaMax;
  const energy=cell.energy;
  for(let i=0;i<400;i++)advanceMovement(cell,.02,{destination:{x:3,z:0},sample:flatLand,size:12,behavior:"Eat"});
  assert.ok(cell.x>0,"the food goal should make progress");assert.ok(cell.energy<energy);assert.ok(cell.stamina<cell.movementProfile.staminaMax);
});

test("walking animation mode reflects velocity and crawling genes",()=>{
  const runner=makeCell(3,0,0,0,0,null,{diet:.5,mobility:.8,speed:.9});runner.stamina=1;
  assert.equal(resolveMovementMode(runner,flatLand(0,0),.9),"running");
  const crawler=makeCell(4,0,0,0,0,null,{diet:.5,mobility:.1,bodySize:.1});crawler.stamina=1;
  assert.equal(resolveMovementMode(crawler,flatLand(0,0),.8),"crawling");
});

test("nearby organisms steer away from overlaps and cannot converge through one another",()=>{
  const dna={diet:.5,mobility:.8,speed:.7,acceleration:.8,climbing:.6},a=makeCell(21,-2,0,0,0,null,dna),b=makeCell(22,2,0,0,0,null,dna);
  a.movementProfile=createMovementProfile(a.dna);b.movementProfile=createMovementProfile(b.dna);a.stamina=b.stamina=1;
  for(let i=0;i<600;i++){
    advanceMovement(a,.02,{destination:{x:0,z:0},sample:flatLand,organisms:[a,b],size:12,behavior:"Explore"});
    advanceMovement(b,.02,{destination:{x:0,z:0},sample:flatLand,organisms:[a,b],size:12,behavior:"Explore"});
  }
  assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>organismSpacing(a,b)*.7,"cells should not collapse into one position");
});

test("offspring spawn in an open patch with space from the parent and neighbors",()=>{
  const profile=createMovementProfile({diet:.5,mobility:.8,speed:.5,climbing:.5}),parent={id:31,x:0,z:0,size:.65},nearby=[parent,{id:32,x:1.1,z:0,size:.65}];
  const spawn=findSpawnPosition(parent,profile,{sample:flatLand,size:20,organisms:nearby,seed:33});
  assert.ok(Math.hypot(spawn.x-parent.x,spawn.z-parent.z)>=1.1);
  assert.ok(nearby.slice(1).every(other=>Math.hypot(spawn.x-other.x,spawn.z-other.z)>=.9));
  assert.equal(spawn.tile.biome,"grassland");
});
