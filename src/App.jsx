import React, { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { Dna, Pause, Play, RotateCcw, Sparkles, Droplets, Volume2, Brain, BookOpen, Mountain, Waves, Trees, Sun, CloudRain, MapPinned, Save, FolderOpen, RefreshCw, LocateFixed, Thermometer, Sprout } from "lucide-react";
import { makeCell, inheritDNA, remember, clamp, rand, createWord, createSignal, mutateVocabulary, maintainImmortalVitals } from "./life.js";
import { syncWorld, learnFromInternet } from "./services/api.js";
import { BIOME_COLORS, sampleWorld } from "./world.js";
import { createNaturalWorld } from "./world3d.js";
import { chooseAutonomousGoal, findPathAStar, advanceMovement, createObstacleIndex, createMovementProfile, findSpawnPosition, WATER_BIOMES } from "./movement.js";

function readWorldSettings(){try{return JSON.parse(localStorage.getItem("lifeform-world-v2"))?.settings||{};}catch{return {};}}
function stripLegacyMortality(simulation){const{deaths,predation,meanLifespan,lifeSamples,predators,...immortalState}=simulation;return immortalState;}

function WorldMinimap({ seed, size, point, onInspect }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas=canvasRef.current,ctx=canvas?.getContext("2d");if(!ctx)return;
    const w=canvas.width,h=canvas.height,image=ctx.createImageData(w,h);
    for(let py=0;py<h;py++)for(let px=0;px<w;px++){
      const x=(px/w-.5)*size,z=(.5-py/h)*size,tile=sampleWorld(seed,x,z,size),c=BIOME_COLORS[tile.biome],i=(py*w+px)*4;
      image.data[i]=(c>>16)&255;image.data[i+1]=(c>>8)&255;image.data[i+2]=c&255;image.data[i+3]=255;
    }
    ctx.putImageData(image,0,0);
    if(point){ctx.beginPath();ctx.arc((point.x/size+.5)*w,(.5-point.z/size)*h,4,0,Math.PI*2);ctx.fillStyle="#fff6ad";ctx.fill();ctx.strokeStyle="#17332a";ctx.lineWidth=2;ctx.stroke();}
  },[seed,size,point]);
  return <canvas ref={canvasRef} className="world-minimap" width="180" height="110" aria-label="World biome minimap" onClick={event=>{const r=event.currentTarget.getBoundingClientRect(),x=((event.clientX-r.left)/r.width-.5)*size,z=(.5-(event.clientY-r.top)/r.height)*size;onInspect(sampleWorld(seed,x,z,size));}}/>;
}

function Ecosystem({ running, speed, resetKey, feedSignal, saveSignal, knowledgeEvent, populationLimit, selectedId, cameraFollow, cameraReset, importedWorld, onSelect, onWorldInspect, onStats, worldSeed, worldSize, worldRevision, weather, daySpeed, layers }) {
  const mountRef = useRef(null);
  const simRef = useRef(null);
  if (!simRef.current) {
    try {
      const saved = JSON.parse(localStorage.getItem("lifeform-world-v2"));
    simRef.current = [2, 3].includes(saved?.version) && Array.isArray(saved.cells) && saved.cells.length > 0
        ? { ...stripLegacyMortality(saved), cells: saved.cells.map(cell => { const seed=makeCell(cell.id,cell.x||0,cell.y||0,cell.z||0,cell.generation||0,cell.parent||null,cell.dna); return maintainImmortalVitals({ ...seed, ...cell, role:seed.role, speciesId:"LIFESPLIT-ONE-SPECIES", health: cell.health ?? 1, energy: cell.energy ?? .65, age: cell.age ?? 0, dna: { ...seed.dna, ...cell.dna }, memory: Array.isArray(cell.memory)?cell.memory:seed.memory, vocabulary: { ...seed.vocabulary, ...cell.vocabulary }, children: Array.isArray(cell.children)?cell.children:[], phase: cell.phase ?? seed.phase, thinkTimer: cell.thinkTimer ?? seed.thinkTimer, socialTimer: cell.socialTimer ?? seed.socialTimer }); }), nutrients: [], predators: [], signals: [], lineage: saved.lineage || [], births: saved.births || 0, mutations: saved.mutations || 0, languageChanges: saved.languageChanges || 0 }
      : null;
    } catch { simRef.current = null; }
    if (!simRef.current) simRef.current = { cells: [makeCell(1, 0, 0, 0, 0, null, { diet: .08, hue: .42 })], nextId: 2, nutrients: [], predators: [], signals: [], lineage: [], elapsed: 0, births: 0, mutations: 0, languageChanges: 0, environment: { temperature: 22, oxygen: .88, pH: 7.1, toxicity: .02 } };
  }
  const callbackRef = useRef(onStats);
  const backendRef = useRef({status:"local-only",message:"Browser storage only"});
  const controlsRef = useRef({ running, speed, populationLimit, selectedId, cameraFollow, cameraReset, onSelect, onWorldInspect, worldSeed, worldSize, worldRevision, weather, daySpeed, layers });
  callbackRef.current = onStats;
  controlsRef.current = { running, speed, populationLimit, selectedId, cameraFollow, cameraReset, onSelect, onWorldInspect, worldSeed, worldSize, worldRevision, weather, daySpeed, layers };

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#071b25");
    scene.fog = new THREE.FogExp2("#071b25", 0.045);
    const camera = new THREE.PerspectiveCamera(48, mount.clientWidth / mount.clientHeight, .1, 100);
    camera.position.set(0, 15, 31);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    mount.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0x9eeeff, 0x12313a, 1.6));
    const key = new THREE.PointLight(0x65dfff, 70, 35); key.position.set(-4, 5, 7); scene.add(key);
    const rim = new THREE.PointLight(0x5affc8, 55, 28); rim.position.set(5, -3, -4); scene.add(rim);
    const ambient = new THREE.AmbientLight(0x416b79, .55); scene.add(ambient);

    const sunLight = new THREE.DirectionalLight(0xffe9c4, 2.2); sunLight.position.set(-8, 15, 7); scene.add(sunLight);
    sunLight.castShadow = true; sunLight.shadow.mapSize.set(1024, 1024); sunLight.shadow.camera.left=-18; sunLight.shadow.camera.right=18; sunLight.shadow.camera.top=18; sunLight.shadow.camera.bottom=-18;
    let worldMap = createNaturalWorld(scene, controlsRef.current.worldSeed, controlsRef.current.worldSize, controlsRef.current.layers);
    let obstacleIndex = createObstacleIndex(worldMap.obstacles);
    let activeWorldRevision = controlsRef.current.worldRevision;
    let activeLayers = JSON.stringify(controlsRef.current.layers);
    let dayTime = 0;

    // Soft volumetric-looking environment: distant specks, drifting plankton and a seabed.
    const particleGeo = new THREE.BufferGeometry();
    const particleCount = 650;
    const positions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      positions[i * 3] = (Math.random() - .5) * 28;
      positions[i * 3 + 1] = (Math.random() - .5) * 17;
      positions[i * 3 + 2] = -8 - Math.random() * 18;
    }
    particleGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const particles = new THREE.Points(particleGeo, new THREE.PointsMaterial({
      color: 0x8cecff, size: .035, transparent: true, opacity: .65, sizeAttenuation: true
    }));
    scene.add(particles);

    const cellGroup = new THREE.Group(); scene.add(cellGroup);
    const nutrientGroup = new THREE.Group(); scene.add(nutrientGroup);
    const communicationGroup = new THREE.Group(); scene.add(communicationGroup);
    const cellMeshes = new Map();
    const nutrientMeshes = new Map();
    const communicationMeshes = new Map();
    const signalBlue = new THREE.Color(0x56bfff);
    const signalPink = new THREE.Color(0xff5acb);
    const sphereGeo = new THREE.SphereGeometry(1, 40, 32);
    const coreGeo = new THREE.SphereGeometry(1, 24, 20);

    function buildCell(cell) {
      const group = new THREE.Group();
      const dnaTint = new THREE.Color().setHSL(.46 + (cell.dna.hue-.5)*.45, .7, .58);
      const geneColor = new THREE.Color(0xff990d).lerp(dnaTint, .16);
      const shell = new THREE.Mesh(sphereGeo, new THREE.MeshPhysicalMaterial({
        color: geneColor, roughness: .28, metalness: .02,
        transparent: true, opacity: .86, clearcoat: .82, clearcoatRoughness: .1,
        emissive: geneColor.clone().multiplyScalar(.06)
      }));
      shell.scale.set(.85 + cell.dna.speed * .3, .82 + cell.dna.tolerance * .22, .84 + cell.dna.defense * .12); group.add(shell);
      const inner = new THREE.Mesh(coreGeo, new THREE.MeshPhysicalMaterial({
        color: 0x36a9bd, roughness: .3, metalness: .02, transparent: true, opacity: .58,
        clearcoat: .5
      }));
      inner.scale.set(.58, .57, .52); group.add(inner);
      const nucleus = new THREE.Mesh(new THREE.SphereGeometry(.22, 24, 20),
        new THREE.MeshPhysicalMaterial({ color: 0x9b83ff, emissive: 0x332077, emissiveIntensity: .5, roughness: .2 }));
      nucleus.position.set(.12, -.03, -.32); group.add(nucleus);
      for(let strand=0;strand<2;strand++){
        const points=[];for(let step=0;step<=48;step++){const t=step/48,angle=t*Math.PI*5+strand*Math.PI;points.push(new THREE.Vector3(Math.cos(angle)*.105,Math.sin(angle)*.105,(t-.5)*.42));}
        const dnaGeo=new THREE.BufferGeometry().setFromPoints(points);const dnaLine=new THREE.Line(dnaGeo,new THREE.LineBasicMaterial({color:strand?0xff91e4:0x93f4ff,transparent:true,opacity:.58}));dnaLine.position.set(-.12,.12,-.35);group.add(dnaLine);
      }
      const feature = (radius, color, x, y, z, scale, material = null) => {
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 18, 14), material || new THREE.MeshStandardMaterial({color,roughness:.28,metalness:.01}));
        mesh.position.set(x,y,z);mesh.scale.set(...scale);group.add(mesh);return mesh;
      };
      const eyeWhite = new THREE.MeshBasicMaterial({color:0xfff9ef});
      const pupil = new THREE.MeshBasicMaterial({color:0x101820});
      const glint = new THREE.MeshBasicMaterial({color:0xffffff});
      for(const side of [-1,1]){
        feature(.17,0,side*.25,.2,.735,[.78,1.2,.48],eyeWhite);
        feature(.105,0,side*.275,.19,.807,[.8,1.08,.52],pupil);
        feature(.042,0,side*.3,.245,.852,[.8,1, .5],glint);
        feature(.115,0,side*.43,-.16,.69,[1.25,.72,.32],new THREE.MeshBasicMaterial({color:0xff6d8e,transparent:true,opacity:.88}));
      }
      const smileCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(-.105,-.19,.84),new THREE.Vector3(-.035,-.255,.87),new THREE.Vector3(.04,-.255,.87),new THREE.Vector3(.105,-.19,.84)]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(smileCurve,16,.018,6,false),new THREE.MeshBasicMaterial({color:0x55240e})));
      const antennaStem = new THREE.CatmullRomCurve3([new THREE.Vector3(0,.68,.02),new THREE.Vector3(-.04,.9,.02),new THREE.Vector3(.01,1.05,.02)]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(antennaStem,10,.035,7,false),new THREE.MeshStandardMaterial({color:0xc96308,roughness:.4})));
      feature(.13,0,-.09,1.08,.02,[.7,1.45,.62],new THREE.MeshStandardMaterial({color:0xffb51b,roughness:.28})).rotation.z=-.55;
      feature(.11,0,.08,1.12,.02,[.72,1.35,.62],new THREE.MeshStandardMaterial({color:0xffa10f,roughness:.28})).rotation.z=.6;
      for(const side of [-1,1])feature(.13,0,side*.77,-.12,.02,[.72,1.65,.72],new THREE.MeshStandardMaterial({color:geneColor,roughness:.3})).rotation.z=side*.35;
      group.scale.setScalar(cell.size);
      group.userData.cellId = cell.id;
      cellGroup.add(group);
      cellMeshes.set(cell.id, { group, shell, inner, geneColor });
    }

    function buildNutrient(n) {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(.11, 16, 12),
        new THREE.MeshStandardMaterial({ color: 0x9dff9d, emissive: 0x3caa64, emissiveIntensity: 1.4, transparent: true }));
      mesh.position.set(n.x, n.y, n.z); nutrientGroup.add(mesh); nutrientMeshes.set(n.id, mesh);
    }

    function buildCommunication(signal) {
      const group = new THREE.Group();
      const lineColors = [new THREE.Color(0x75caff), new THREE.Color(0xff82de)];
      const lines = lineColors.map(color => {
        const positions = new Float32Array(9 * 3);
        const colors = new Float32Array(9 * 3);
        for (let i = 0; i < 9; i++) { colors.set([color.r, color.g, color.b], i * 3); }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
        const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: .68 }));
        group.add(line);
        return line;
      });
      const packets = [];
      for (let i = 0; i < 10; i++) {
        const blueToPink = i < 5;
        const packet = new THREE.Mesh(new THREE.SphereGeometry(blueToPink ? .078 : .066, 10, 8), new THREE.MeshBasicMaterial({ color: blueToPink ? 0x8bd9ff : 0xff9ae9, transparent: true, opacity: 1 }));
        group.add(packet); packets.push(packet);
      }
      communicationGroup.add(group);
      communicationMeshes.set(signal.id, { group, lines, packets });
    }

    let cameraTheta = 0, cameraPhi = .92, cameraRadius = 8, dragPoint = null, lastCameraReset = cameraReset;
    const cameraTarget = new THREE.Vector3();
    const setCameraHome = () => {
      const focus = simRef.current.cells[0] || { x: 0, y: 0, z: 0 };
      const narrow = mount.clientWidth < 700;
      cameraRadius = (narrow ? 38 : 31) + Math.max(0, simRef.current.cells.length - 1) * .035;
      cameraTarget.set(focus.x + (narrow ? -1.15 : -.35), 0, focus.z);
    };
    const placeCamera = () => {
      camera.position.set(cameraTarget.x + cameraRadius * Math.sin(cameraPhi) * Math.sin(cameraTheta), cameraTarget.y + cameraRadius * Math.cos(cameraPhi), cameraTarget.z + cameraRadius * Math.sin(cameraPhi) * Math.cos(cameraTheta));
      camera.lookAt(cameraTarget);
    };
    setCameraHome(); placeCamera();
    const canvas = renderer.domElement;
    const pointerDown = event => { if(event.button!==0&&event.button!==2)return; dragPoint = {x:event.clientX,y:event.clientY,moved:false,pan:event.button===2||event.shiftKey}; canvas.setPointerCapture?.(event.pointerId); };
    const pointerMove = event => {
      if (!dragPoint) return;
      const dx = event.clientX - dragPoint.x, dy = event.clientY - dragPoint.y; if(Math.abs(dx)+Math.abs(dy)>2)dragPoint.moved=true; dragPoint.x=event.clientX;dragPoint.y=event.clientY;
      if(dragPoint.pan){cameraTarget.x-=dx*Math.cos(cameraTheta)*.012;cameraTarget.z+=dx*Math.sin(cameraTheta)*.012;cameraTarget.y+=dy*.012;}else{cameraTheta -= dx * .006; cameraPhi = clamp(cameraPhi + dy * .004, .55, 2.45);} placeCamera();
    };
    const pointerUp = event => {
      if (!dragPoint) return;
      const click = !dragPoint.moved && !dragPoint.pan; dragPoint = null;
      if (click) {
        const bounds = canvas.getBoundingClientRect(), raycaster = new THREE.Raycaster();
        raycaster.setFromCamera(new THREE.Vector2(((event.clientX-bounds.left)/bounds.width)*2-1, -((event.clientY-bounds.top)/bounds.height)*2+1), camera);
        const hit = raycaster.intersectObjects(cellGroup.children, true).find(item => { let node=item.object; while(node && node.userData.cellId == null) node=node.parent; item.cellId=node?.userData.cellId; return item.cellId != null; });
        if (hit) controlsRef.current.onSelect(hit.cellId);
        else { const groundHit=raycaster.intersectObject(worldMap.terrain,false)[0]; if(groundHit){const p=groundHit.point;controlsRef.current.onWorldInspect(worldMap.sample(p.x,p.z,controlsRef.current.weather));} }
      }
    };
    let manualZoomUntil = 0;
    const wheel = event => { event.preventDefault(); cameraRadius = clamp(cameraRadius + Math.sign(event.deltaY) * .9, 7, 58); manualZoomUntil = performance.now() + 8000; placeCamera(); };
    const contextMenu = event => event.preventDefault();
    canvas.addEventListener("pointerdown", pointerDown); canvas.addEventListener("pointermove", pointerMove); canvas.addEventListener("pointerup", pointerUp); canvas.addEventListener("pointercancel", pointerUp); canvas.addEventListener("wheel", wheel, { passive: false }); canvas.addEventListener("contextmenu", contextMenu);

    let frame = 0;
    let last = performance.now();
    let statsTimer = 0;
    let saveTimer = 0;
    const animate = (now) => {
      frame = requestAnimationFrame(animate);
      const dt = Math.min((now - last) / 1000, .04); last = now;
      const sim = simRef.current;
      const controls = controlsRef.current;
      if (controls.worldRevision !== activeWorldRevision) {
        worldMap.dispose();
        worldMap = createNaturalWorld(scene, controls.worldSeed, controls.worldSize, controls.layers);
        obstacleIndex = createObstacleIndex(worldMap.obstacles);
        activeWorldRevision = controls.worldRevision; activeLayers = JSON.stringify(controls.layers);
        cameraRadius = controls.worldSize * 1.1; manualZoomUntil = now + 1400;
      }
      const layerKey = JSON.stringify(controls.layers);
      if (layerKey !== activeLayers) { worldMap.setLayers(controls.layers); activeLayers = layerKey; }
      if(controls.cameraReset!==lastCameraReset){lastCameraReset=controls.cameraReset;cameraTheta=0;cameraPhi=.92;setCameraHome();}
      if(!controls.cameraFollow&&now>manualZoomUntil){const homeRadius=(mount.clientWidth<700?38:31)+Math.max(0,sim.cells.length-1)*.035;cameraRadius+=(homeRadius-cameraRadius)*Math.min(1,dt*.65);}
      if(controls.cameraFollow){const focus=sim.cells.find(cell=>cell.id===controls.selectedId);if(focus){cameraTarget.set(focus.x,focus.y,focus.z);cameraRadius+=(8.5-cameraRadius)*Math.min(1,dt*.8);}}
      placeCamera();
      const effective = controls.running ? dt * controls.speed : 0;
      sim.elapsed += effective;
      dayTime += dt * Math.max(.05, controls.daySpeed);
      const daylight = .28 + (Math.sin(dayTime * .12) + 1) * .48;
      sunLight.intensity = daylight * (controls.weather === "fog" ? .58 : controls.weather === "rain" ? .72 : 1);
      sunLight.color.setHSL(.11, .42, .55 + daylight * .2);
      ambient.intensity = .2 + daylight * .42;
      scene.fog.density = controls.weather === "fog" ? .075 : .012;
      scene.background.set(controls.weather === "fog" ? "#738781" : daylight < .38 ? "#0b2030" : "#87b7cb");
      worldMap.update(dayTime, daylight, controls.weather);

      particles.rotation.y += dt * .003;
      particles.position.y = Math.sin(now * .00012) * .12;

      if (effective > 0) {
        const organismIndex = createObstacleIndex(sim.cells, 5);
        for (const cell of sim.cells) {
          maintainImmortalVitals(cell, effective);
          cell.age += effective;
          cell.hunger = clamp(1 - cell.energy, 0, 1);
          cell.movementProfile = createMovementProfile(cell.dna);
          cell.stamina ??= cell.movementProfile.staminaMax;
          cell.hydration ??= .72;
          const habitat = worldMap.sample(cell.x, cell.z, controls.weather);
          const wet = ["ocean", "lake", "river", "wetland"].includes(habitat.biome);
          const habitatFit = cell.role === "Producer" ? (wet ? .9 : habitat.biome.includes("forest") ? .78 : .62) : cell.role === "Herbivore" ? (["grassland", "forest", "beach"].includes(habitat.biome) ? .9 : .55) : (wet ? .62 : .82);
          const restFactor = cell.action === "Rest" ? .55 : 1;
          const energyDelta = cell.role === "Producer" ? .025 : -.008 / (.65 + cell.dna.efficiency * .7);
          cell.energy = clamp(cell.energy + effective * (energyDelta * restFactor + (habitatFit - .62) * .012 + habitat.nutrient * (cell.role === "Producer" ? .006 : .001)), .08, 1);
          cell.biome = habitat.biome;
          cell.toxinBurden = clamp((sim.environment?.toxicity ?? .02) + Math.max(0, Math.abs(habitat.temperature - 22) - cell.dna.tolerance * 2) * .025, 0, 1);
          maintainImmortalVitals(cell, effective);
          cell.phase += effective * 1.7;
          cell.thinkTimer -= effective;
          if (cell.thinkTimer <= 0) {
            const food = cell.role === "Producer" ? null : sim.nutrients.reduce((best,n)=>{
              const edible=Math.hypot(cell.x-n.x,cell.z-n.z)<cell.visionRange;
              return edible&&(!best||Math.hypot(cell.x-n.x,cell.z-n.z)<best.distance)?{...n,distance:Math.hypot(cell.x-n.x,cell.z-n.z)}:best;
            },null);
            const nearby=organismIndex.nearby(cell.x,cell.z,Math.min(cell.visionRange,5)).filter(other=>other.id!==cell.id&&Math.hypot(cell.x-other.x,cell.z-other.z)<Math.min(cell.visionRange,5));
            const companion=nearby.sort((a,b)=>Math.hypot(cell.x-a.x,cell.z-a.z)-Math.hypot(cell.x-b.x,cell.z-b.z))[0]||null;
            const mate=nearby.find(other=>other.age>=other.splitAt&&other.energy>.5&&other.speciesId===cell.speciesId)||null;
            const threat=null;
            const goal=chooseAutonomousGoal(cell,{food,predator:threat,mate,companion,sample:(x,z)=>worldMap.sample(x,z,controls.weather),profile:cell.movementProfile,role:cell.role,size:controls.worldSize});
            cell.action=goal.behavior;cell.goalType=goal.type;cell.destination=goal.target;cell.goal=goal.type==="escape"?"Escape predator":goal.type==="food"?"Search for food":goal.type==="water"?"Find water":goal.type==="mate"?"Find a mate":goal.type==="follow"?"Follow a companion":goal.type==="shelter"?"Find shelter":goal.type==="rest"?"Rest and recover":"Explore unknown habitat";
            const planned=goal.target?findPathAStar({x:cell.x,z:cell.z},goal.target,{size:controls.worldSize,sample:(x,z)=>worldMap.sample(x,z,controls.weather),profile:cell.movementProfile,obstacles:worldMap.obstacles}):[];
            cell.navigation={goalType:goal.type,target:goal.target,path:planned,pathIndex:0,plannedAt:sim.elapsed,blockedTime:0};
            cell.targetId=goal.partnerId||null;
            const signalMeaning = ({Escape:"danger",Eat:"food",Communicate:"friend",Rest:"rest",Reproduce:"divide",Explore:"explore"})[cell.action];
            cell.signal = createSignal(cell, signalMeaning);
            cell.decisionHistory.push({ action: cell.action, at: Math.round(sim.elapsed), reason: cell.thought }); if(cell.decisionHistory.length>12)cell.decisionHistory.shift();
            cell.thought = goal.type === "escape" ? "Predator detected. Escape takes priority." : goal.type === "food" ? "Following a safe route toward food." : goal.type === "water" ? "Searching for water habitat." : goal.type === "mate" ? "Moving toward a compatible organism." : goal.type === "follow" ? "Following a nearby companion." : goal.type === "rest" ? "Finding cover and recovering stamina." : goal.type === "shelter" ? "Seeking a sheltered habitat." : "Exploring a new part of the world.";
            cell.mood = cell.energy < .2 ? "tired" : cell.action === "Communicate" ? "social" : "curious";
            if (cell.action === "Communicate" && companion) {
              const meaning = ["friend", "food", "danger", "divide", "water"][Math.floor(Math.random() * 5)];
              if (Math.random() < .18) { cell.vocabulary[meaning] = createWord(); sim.languageChanges = (sim.languageChanges || 0) + 1; }
              companion.vocabulary = { ...companion.vocabulary, [meaning]: cell.vocabulary[meaning] };
              companion.signal = `${companion.vocabulary[meaning]} · ${cell.vocabulary.friend}`;
              cell.signal = `${cell.vocabulary[meaning]} · ${companion.vocabulary.friend}`;
              sim.signals ||= [];
              const duration = 2.1;
              cell.communicatingUntil = sim.elapsed + duration;
              companion.communicatingUntil = sim.elapsed + duration;
              cell.communicationTint = "blue";
              companion.communicationTint = "pink";
              sim.signals.push({ id: `signal-${cell.id}-${companion.id}-${Math.floor(sim.elapsed * 1000)}-${Math.random().toString(16).slice(2,5)}`, from: cell.id, to: companion.id, word: cell.vocabulary[meaning], age: 0, duration });
              if (sim.signals.length > 6) sim.signals.shift();
              cell.socialTimer -= 1;
              if (cell.socialTimer <= 0) { remember(cell, "social", `Exchanged ${cell.vocabulary.friend} with ${companion.name}.`); remember(companion, "social", `Met ${cell.name}; shared a signal.`); cell.socialTimer = rand(5, 10); }
            }
            cell.thinkTimer = goal.recalcSeconds || rand(2.5, 5.5) / (.8 + cell.dna.intelligence * .4);
          }
          const nearbyObstacles=obstacleIndex.nearby(cell.x,cell.z,2.8);
          const nearbyOrganisms=organismIndex.nearby(cell.x,cell.z,2.5);
          advanceMovement(cell,effective,{destination:cell.destination,sample:(x,z)=>worldMap.sample(x,z,controls.weather),obstacles:nearbyObstacles,organisms:nearbyOrganisms,size:controls.worldSize,behavior:cell.action});
          if(cell.blockedTime>.42){cell.thinkTimer=Math.min(cell.thinkTimer,.18);cell.navigation=null;}
          if(cell.role === "Producer"){cell.producerTimer=(cell.producerTimer||0)+effective;if(cell.producerTimer>8&&sim.nutrients.length<28){cell.producerTimer=0;const x=cell.x+rand(-.7,.7),z=cell.z+rand(-.7,.7),tile=worldMap.sample(x,z,controls.weather);sim.nutrients.push({id:`plant-${cell.id}-${Math.floor(sim.elapsed)}`,x,y:tile.height+.3,z,age:0,kind:"flora",biome:tile.biome});}}
        }
        // Nutrients drift and can be absorbed by nearby cells.
        for (let i = sim.nutrients.length - 1; i >= 0; i--) {
          const n = sim.nutrients[i]; n.age += effective; n.y += Math.sin(now * .001 + n.id) * effective * .08;
          const eater = sim.cells.find(c => Math.hypot(c.x - n.x, c.y - n.y, c.z - n.z) < .8);
          if (eater) { eater.energy = clamp(eater.energy + .25, .08, 1); eater.hunger = 1-eater.energy; eater.health = clamp(eater.health + .06, .2, 1); eater.learned=clamp(eater.learned+.03,0,1); eater.foodBias=clamp((eater.foodBias||0)+.015,0,.3); remember(eater, "experience", `Food search succeeded at age ${Math.round(eater.age)}.`); sim.nutrients.splice(i, 1); }
          else if (n.age > 30) sim.nutrients.splice(i, 1);
        }
        if (sim.nutrients.length < 28 && Math.random() < effective * .65) {
          { const x=(Math.random()-.5)*controls.worldSize*.88,z=(Math.random()-.5)*controls.worldSize*.88,tile=worldMap.sample(x,z,controls.weather);sim.nutrients.push({ id: `n${Math.random()}`, x, y: tile.height+.32, z, age: 0, biome:tile.biome }); }
        }
        sim.environment ||= { temperature: 22, oxygen: .88, pH: 7.1, toxicity: .02 };
        const occupiedTiles=sim.cells.map(cell=>worldMap.sample(cell.x,cell.z,controls.weather));
        const worldTemperature=occupiedTiles.length?occupiedTiles.reduce((sum,tile)=>sum+tile.temperature,0)/occupiedTiles.length:worldMap.sample(0,0,controls.weather).temperature;
        sim.environment.temperature=worldTemperature;
        sim.environment.waterLevel=occupiedTiles.length?occupiedTiles.reduce((sum,tile)=>sum+tile.water,0)/occupiedTiles.length:worldMap.sample(0,0,controls.weather).water;
        sim.environment.nutrientLevel=occupiedTiles.length?occupiedTiles.reduce((sum,tile)=>sum+tile.nutrient,0)/occupiedTiles.length:worldMap.sample(0,0,controls.weather).nutrient;
        sim.environment.dominantBiome=occupiedTiles.reduce((best,tile)=>{best[tile.biome]=(best[tile.biome]||0)+1;return best;},{});
        sim.environment.worldSeed=worldMap.seed; sim.environment.worldSize=worldMap.size; sim.environment.weather=controls.weather;
        sim.environment.oxygen=clamp(.92-sim.cells.length*.0018+sim.cells.filter(c=>c.role==="Producer").length*.015,0,1);
        sim.environment.pH=clamp(7.1+Math.sin(sim.elapsed*.006)*.18-sim.environment.toxicity*.4,5.5,8.5);
        sim.environment.toxicity=clamp(.02,0,1);
        // Binary fission: one mature, energetic cell becomes two smaller daughter cells.
        const newborns = [];
        const survivors = [];
        for (const cell of sim.cells) {
          survivors.push(cell);
          const habitatNow=worldMap.sample(cell.x,cell.z,controls.weather);
          if (cell.age >= cell.splitAt && cell.energy >= .7 && habitatNow.nutrient > .16 && survivors.length + newborns.length < controls.populationLimit) {
            cell.energy = .4;
            cell.splitFlash = .65;
            cell.splitAt = rand(8, 12) / (.8 + cell.dna.speed * .3);
            cell.generation += 1;
            const mate = cell.age > cell.splitAt && Math.random() < cell.dna.reproduction * .35 ? sim.cells.find(other=>other.id!==cell.id&&other.age>other.splitAt&&Math.hypot(cell.x-other.x,cell.y-other.y,cell.z-other.z)<2.2) : null;
            const inherited = inheritDNA(cell, mate);
            const changedTraits = inherited.mutationTraits || [];
            const child = makeCell(sim.nextId++, cell.x, cell.y, cell.z, cell.generation, cell.id, inherited);
            const spawn=findSpawnPosition(cell,child.movementProfile,{sample:(x,z)=>worldMap.sample(x,z,controls.weather),size:controls.worldSize,obstacles:obstacleIndex.nearby(cell.x,cell.z,5),organisms:[...organismIndex.nearby(cell.x,cell.z,5),...newborns],seed:child.id});
            child.x=spawn.x;child.z=spawn.z;child.y=WATER_BIOMES.has(spawn.tile.biome) ? .07 : spawn.tile.height+child.size*.52;child.facing=spawn.angle;child.vx=Math.cos(spawn.angle)*.22;child.vz=Math.sin(spawn.angle)*.22;
            child.birthProgress = 0;
            const inheritedLanguage = mutateVocabulary(cell.vocabulary, .12);
            child.vocabulary = inheritedLanguage.vocabulary;
            child.signal = createSignal(child, "divide");
            sim.languageChanges = (sim.languageChanges || 0) + inheritedLanguage.changed.length;
            if(mate){child.parents=[cell.id,mate.id];child.parent=cell.id;child.reproductiveState="sexual";cell.energy=clamp(cell.energy-.08,0,1);mate.energy=clamp(mate.energy-.08,0,1);remember(mate,"reproduction",`Contributed inherited traits to ${child.name}.`);}
            child.energy = .5; child.size = .42 + child.dna.bodySize * .38; cell.size = .42 + cell.dna.bodySize * .38; cell.children.push(child.id); sim.births++; sim.mutations+=changedTraits.length;
            sim.lineage.push({ parent: cell.name, mate: mate?.name || null, child: child.name, generation: child.generation, traits: changedTraits }); if(sim.lineage.length>48)sim.lineage.shift();
            remember(cell, "learning", `Division succeeded; offspring ${child.name} carries inherited traits.`);
            newborns.push(child);
          }
        }
        sim.cells = [...survivors, ...newborns];
      }

      for (const cell of sim.cells) {
        cell.hunger = clamp(1-cell.energy,0,1); cell.speed=.65+cell.dna.speed*.8; cell.visionRange=2+cell.dna.vision*4;
        cell.reproductiveState=cell.age<cell.splitAt?"growing":cell.energy>.7?"ready":"waiting";
        let entry = cellMeshes.get(cell.id);
        if (!entry) { buildCell(cell); entry = cellMeshes.get(cell.id); }
        const { group, shell, inner } = entry;
        const movementSpeed=cell.velocity||0,mode=cell.movementMode||"walking",strideRate=6+movementSpeed*11;
        const gait=Math.sin(now*.001*strideRate+cell.phase),swimWave=Math.sin(now*.0025+cell.phase);
        const bob=mode==="running"?Math.abs(gait)*.11:mode==="walking"?Math.abs(gait)*.035:mode==="swimming"?swimWave*.08:mode==="climbing"?Math.abs(gait)*.04:0;
        group.position.set(cell.x, cell.y+bob, cell.z);
        const pulse = 1 + Math.sin(now * .002 + cell.phase) * .035;
        if (cell.birthProgress < 1) cell.birthProgress = clamp(cell.birthProgress + dt * 1.7, 0, 1);
        const birthScale = .18 + .82 * (cell.birthProgress ?? 1);
        const splitPulse = 1 + Math.sin(clamp((cell.splitFlash ?? 0) / .65, 0, 1) * Math.PI) * .24;
        cell.splitFlash = Math.max(0, (cell.splitFlash ?? 0) - dt);
        group.scale.set(cell.size*pulse*birthScale*splitPulse*(mode==="crawling"?1.2:1),cell.size*pulse*birthScale*splitPulse*(mode==="climbing"?.92:1),cell.size*pulse*birthScale*splitPulse*(mode==="crawling"?.82:1));
        group.rotation.set(mode==="swimming"?swimWave*.18:mode==="climbing"?-.28:mode==="crawling"?gait*.1:0,cell.facing||0,mode==="running"?gait*.06:0);
        const membranePulse=1+Math.sin(now*.002+cell.phase)*.025;
        shell.scale.set((.85 + cell.dna.speed * .3) * membranePulse, (.82 + cell.dna.tolerance * .22) / membranePulse, (.84 + cell.dna.defense * .12) * membranePulse);
        shell.material.opacity = .58 + cell.energy * .32;
        const signalStrength = clamp(((cell.communicatingUntil || 0) - sim.elapsed) / 2.1, 0, 1);
        const signalTint = cell.communicationTint === "pink" ? signalPink : signalBlue;
        shell.material.color.copy(entry.geneColor).lerp(signalTint, signalStrength * .18);
        shell.material.emissive.copy(entry.geneColor).multiplyScalar(signalStrength * .1 + .06);
        inner.scale.setScalar(.52 + Math.sin(cell.phase * 1.3) * .035);
      }
      for (const [id, entry] of cellMeshes) {
        if (!sim.cells.some(c => c.id === id)) { cellGroup.remove(entry.group); cellMeshes.delete(id); }
      }
      for (const n of sim.nutrients) {
        let mesh = nutrientMeshes.get(n.id);
        if (!mesh) { buildNutrient(n); mesh = nutrientMeshes.get(n.id); }
        mesh.position.set(n.x, n.y, n.z);
        mesh.material.opacity = .9 - n.age / 40;
      }
      for (const [id, mesh] of nutrientMeshes) {
        if (!sim.nutrients.some(n => n.id === id)) { nutrientGroup.remove(mesh); nutrientMeshes.delete(id); }
      }

      sim.signals ||= [];
      for (const signal of sim.signals) {
        signal.age += effective;
        const from = sim.cells.find(cell => String(cell.id) === String(signal.from));
        const to = sim.cells.find(cell => String(cell.id) === String(signal.to));
        if (!from || !to || Math.hypot(from.x-to.x, from.y-to.y, from.z-to.z) > 4.5) { signal.age = signal.duration; continue; }
        let entry = communicationMeshes.get(signal.id);
        if (!entry) { buildCommunication(signal); entry = communicationMeshes.get(signal.id); }
        const start = new THREE.Vector3(from.x, from.y, from.z);
        const finish = new THREE.Vector3(to.x, to.y, to.z);
        const direction = finish.clone().sub(start).normalize();
        start.addScaledVector(direction, from.size * .62);
        finish.addScaledVector(direction, -to.size * .62);
        const span = finish.clone().sub(start);
        for (let lane = 0; lane < entry.lines.length; lane++) {
          const geometry = entry.lines[lane].geometry;
          const positions = geometry.getAttribute("position");
          for (let i = 0; i < positions.count; i++) {
            const t = i / (positions.count - 1);
            const point = start.clone().addScaledVector(span, t);
            point.z += Math.sin(t * Math.PI) * (lane === 0 ? .13 : -.13);
            point.y += Math.sin(t * Math.PI) * (lane === 0 ? .035 : -.035);
            positions.setXYZ(i, point.x, point.y, point.z);
          }
          positions.needsUpdate = true;
          entry.lines[lane].material.opacity = .88 * (1 - clamp(signal.age / signal.duration, 0, 1));
        }
        for (let i = 0; i < entry.packets.length; i++) {
          const packet = entry.packets[i];
          const reverse = i >= 5;
          const phase = (signal.age / signal.duration + (i % 5) / 5) % 1;
          const t = reverse ? 1 - phase : phase;
          const point = start.clone().addScaledVector(span, t);
          point.z += Math.sin(t * Math.PI) * .13;
          point.y += Math.sin(t * Math.PI) * .035;
          packet.position.copy(point);
          const pulse = .7 + Math.sin(now * .012 + i) * .3;
          packet.scale.setScalar(pulse * (1 - clamp(signal.age / signal.duration, 0, 1) * .45));
        }
      }
      sim.signals = sim.signals.filter(signal => signal.age < signal.duration);
      for (const [id, entry] of communicationMeshes) {
        if (!sim.signals.some(signal => signal.id === id)) {
          communicationGroup.remove(entry.group);
          entry.group.traverse(node => { node.geometry?.dispose(); node.material?.dispose(); });
          communicationMeshes.delete(id);
        }
      }

      statsTimer += dt;
      saveTimer += effective;
      if (saveTimer > 5) {
        saveTimer = 0;
        const snapshot={ version: 3, cells: sim.cells, lineage: sim.lineage, nextId: sim.nextId, elapsed: sim.elapsed, births: sim.births, mutations: sim.mutations, languageChanges:sim.languageChanges||0, environment:sim.environment, settings:{speed:controls.speed,populationLimit:controls.populationLimit,worldSeed:controls.worldSeed,worldSize:controls.worldSize,weather:controls.weather} };
        try { localStorage.setItem("lifeform-world-v2", JSON.stringify(snapshot)); } catch { /* Storage may be unavailable or full. */ }
        syncWorld(snapshot).then(result=>{backendRef.current=result;});
      }
      if (statsTimer > .35) {
        statsTimer = 0;
        const count = sim.cells.length;
        const avgEnergy = count ? sim.cells.reduce((sum, c) => sum + c.energy, 0) / count : 0;
        const selectedCell = sim.cells.find(cell => String(cell.id) === String(controls.selectedId)) || sim.cells[0];
        const selectedHabitat = selectedCell ? worldMap.sample(selectedCell.x, selectedCell.z, controls.weather) : worldMap.sample(0,0,controls.weather);
        const species = count ? [{ id:"LIFESPLIT-ONE-SPECIES", dna:sim.cells[0].dna, count, members:sim.cells }] : [];
        callbackRef.current({ count, species: species.length, speciesGroups: species, lineage: sim.lineage, environment: sim.environment, world: { ...selectedHabitat, population: count, species: species.length }, nutrientCount: sim.nutrients.length, backend:backendRef.current, birthRate: sim.elapsed>0?sim.births/(sim.elapsed/60):0, generation: Math.max(0, ...sim.cells.map(c => c.generation)), energy: Math.round(avgEnergy * 100), elapsed: sim.elapsed, births: sim.births, mutations: sim.mutations, languageChanges:sim.languageChanges||0, activeSignals:sim.signals?.length||0, cells: sim.cells, snapshot: {version:3,cells:sim.cells,lineage:sim.lineage,nextId:sim.nextId,elapsed:sim.elapsed,births:sim.births,mutations:sim.mutations,languageChanges:sim.languageChanges||0,environment:sim.environment,settings:{worldSeed:worldMap.seed,worldSize:worldMap.size,weather:controls.weather}} });
      }
      renderer.render(scene, camera);
    };
    frame = requestAnimationFrame(animate);

    const resize = () => {
      const w = mount.clientWidth, h = mount.clientHeight;
      camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h);
      setCameraHome();
    };
    const observer = new ResizeObserver(resize); observer.observe(mount);
    return () => {
      cancelAnimationFrame(frame); observer.disconnect();
      renderer.dispose(); sphereGeo.dispose(); coreGeo.dispose();
      mount.removeChild(renderer.domElement);
      for (const {group} of cellMeshes.values()) group.traverse(node => { if(node.material) node.material.dispose(); if(node.geometry && node.geometry !== sphereGeo && node.geometry !== coreGeo) node.geometry.dispose(); });
      for (const mesh of nutrientMeshes.values()) { mesh.geometry.dispose(); mesh.material.dispose(); }
      for(const {group} of communicationMeshes.values())group.traverse(node=>{node.geometry?.dispose();node.material?.dispose();});
      canvas.removeEventListener("pointerdown",pointerDown);canvas.removeEventListener("pointermove",pointerMove);canvas.removeEventListener("pointerup",pointerUp);canvas.removeEventListener("pointercancel",pointerUp);canvas.removeEventListener("wheel",wheel);canvas.removeEventListener("contextmenu",contextMenu);
      cellMeshes.clear(); nutrientMeshes.clear(); particleGeo.dispose(); worldMap.dispose();
    };
  }, []);

  useEffect(() => {
    if (resetKey === 0) return;
    simRef.current = { cells: [makeCell(1, 0, 0, 0, 0, null, { diet: .08, hue: .42 })], nextId: 2, nutrients: [], predators: [], lineage: [], elapsed: 0, births: 0, mutations: 0, languageChanges: 0, environment: { temperature: 22, oxygen: .88, pH: 7.1, toxicity: .02 } };
    try { localStorage.removeItem("lifeform-world-v2"); } catch { /* Storage may be unavailable. */ }
  }, [resetKey]);

  useEffect(() => {
    if(!importedWorld?.cells||!Array.isArray(importedWorld.cells))return;
    const cells=importedWorld.cells.slice(0,500).map(cell=>{const seed=makeCell(cell.id,cell.x||0,cell.y||0,cell.z||0,cell.generation||0,cell.parent||null,cell.dna);return maintainImmortalVitals({...seed,...cell,role:seed.role,speciesId:"LIFESPLIT-ONE-SPECIES",dna:{...seed.dna,...cell.dna},memory:Array.isArray(cell.memory)?cell.memory:seed.memory,vocabulary:{...seed.vocabulary,...cell.vocabulary},children:Array.isArray(cell.children)?cell.children:[],parents:Array.isArray(cell.parents)?cell.parents:cell.parent?[cell.parent]:[]});});
    simRef.current={...simRef.current,...importedWorld,cells,predators:[],lineage:Array.isArray(importedWorld.lineage)?importedWorld.lineage.slice(-100):[],nutrients:[],environment:importedWorld.environment||{temperature:22,oxygen:.88,pH:7.1,toxicity:.02}};
  }, [importedWorld]);

  useEffect(() => {
    if (!knowledgeEvent?.entry) return;
    const learner = simRef.current.cells.find(cell => String(cell.id) === String(knowledgeEvent.creatureId));
    if (!learner) return;
    remember(learner, "internet learning", `${knowledgeEvent.entry.title} (Wikipedia: ${knowledgeEvent.entry.sourceUrl}): ${knowledgeEvent.entry.excerpt}`);
    learner.learned = clamp((learner.learned || 0) + .05, 0, 1);
    learner.thought = `I read about ${knowledgeEvent.entry.title} and kept the attributed summary in memory.`;
  }, [knowledgeEvent]);

  useEffect(() => {
    if(!saveSignal)return;
    const sim=simRef.current;
    const snapshot={version:3,cells:sim.cells,lineage:sim.lineage,nextId:sim.nextId,elapsed:sim.elapsed,births:sim.births,mutations:sim.mutations,languageChanges:sim.languageChanges||0,environment:sim.environment,settings:{speed:controlsRef.current.speed,populationLimit:controlsRef.current.populationLimit,worldSeed:controlsRef.current.worldSeed,worldSize:controlsRef.current.worldSize,weather:controlsRef.current.weather}};
    try{localStorage.setItem("lifeform-world-v2",JSON.stringify(snapshot));}catch{/* Storage may be unavailable or full. */}
    syncWorld(snapshot).then(result=>{backendRef.current=result;});
  },[saveSignal]);

  useEffect(() => {
    if (!feedSignal) return;
    const sim = simRef.current;
    for (let i = 0; i < 7; i++) sim.nutrients.push({
      id: `feed-${feedSignal}-${i}`, x: (Math.random() - .5) * 7,
      y: (Math.random() - .5) * 4, z: (Math.random() - .5) * 2, age: 0
    });
    const feeder = sim.cells.reduce((best, cell) => !best || cell.energy < best.energy ? cell : best, null);
    if (feeder) {
      feeder.energy = clamp(feeder.energy + .2, 0, 1);
      feeder.health = clamp(feeder.health + .04, 0, 1);
      remember(feeder, "feeding", "A fresh nutrient bloom restored energy.");
    }
  }, [feedSignal]);

  return <div className="scene" ref={mountRef} aria-label="Animated 3D microorganism ecosystem" />;
}

export default function App() {
  const [running, setRunning] = useState(true);
  const [speed, setSpeed] = useState(()=>{const value=readWorldSettings().speed;return [0.5,1,2,4].includes(value)?value:1;});
  const [resetKey, setResetKey] = useState(0);
  const [feedSignal, setFeedSignal] = useState(0);
  const [populationLimit, setPopulationLimit] = useState(()=>{const value=readWorldSettings().populationLimit;return [12,24].includes(value)?value:24;});
  const [stats, setStats] = useState({ count: 1, births: 0, energy: 82, generation: 0, elapsed: 0 });
  const [topic, setTopic] = useState("");
  const [learning, setLearning] = useState(false);
  const [learnStatus, setLearnStatus] = useState(null);
  const [knowledgeEvent, setKnowledgeEvent] = useState(null);
  const savedSettings=readWorldSettings();
  const [worldSeed,setWorldSeed]=useState(()=>Number(savedSettings.worldSeed)||2026);
  const [seedDraft,setSeedDraft]=useState(()=>String(Number(savedSettings.worldSeed)||2026));
  const [worldSize,setWorldSize]=useState(()=>[20,28,36,44].includes(Number(savedSettings.worldSize))?Number(savedSettings.worldSize):28);
  const [worldRevision,setWorldRevision]=useState(0);
  const [weather,setWeather]=useState(()=>["clear","rain","fog","heatwave","cold"].includes(savedSettings.weather)?savedSettings.weather:"clear");
  const [daySpeed,setDaySpeed]=useState(1);
  const [layers,setLayers]=useState({terrain:true,water:true,vegetation:true});
  const [worldPoint,setWorldPoint]=useState(null);
  const [selectedId,setSelectedId]=useState(1);
  const [cameraFollow,setCameraFollow]=useState(false);
  const [cameraResetKey,setCameraResetKey]=useState(0);
  const [saveSignal,setSaveSignal]=useState(0);
  const [importedWorld,setImportedWorld]=useState(null);
  const [worldMessage,setWorldMessage]=useState("");
  const primaryCell = stats.cells?.[0];
  const inspectedCell=stats.cells?.find(cell=>String(cell.id)===String(selectedId))||primaryCell;
  const inspectCoordinates=worldPoint||inspectedCell||{x:0,z:0};
  const inspect = sampleWorld(worldSeed,inspectCoordinates.x,inspectCoordinates.z,worldSize,weather);
  useEffect(()=>{
    window.render_game_to_text=()=>JSON.stringify({world:{seed:worldSeed,size:worldSize,weather,biome:inspect.biome,coordinates:{x:inspect.x,z:inspect.z},height:inspect.height,temperature:inspect.temperature,water:inspect.water,nutrient:inspect.nutrient},simulation:{population:stats.count||0,species:stats.species||0,nutrients:stats.nutrientCount||0},organisms:(stats.cells||[]).slice(0,24).map(cell=>({id:cell.id,x:Number(cell.x.toFixed(2)),y:Number(cell.y.toFixed(2)),z:Number(cell.z.toFixed(2)),biome:cell.biome,energy:Number(cell.energy.toFixed(2)),health:Number(cell.health.toFixed(2)),speciesId:cell.speciesId}))});
    window.advanceTime=ms=>new Promise(resolve=>requestAnimationFrame(()=>resolve(ms)));
    return()=>{delete window.render_game_to_text;delete window.advanceTime;};
  },[stats,worldSeed,worldSize,weather,inspect]);
  const generateWorld = () => {
    const seed=Math.max(1,Math.abs(Math.floor(Number(seedDraft)||Date.now())));
    setSeedDraft(String(seed));setWorldSeed(seed);setWorldPoint(null);setWorldRevision(value=>value+1);setCameraFollow(false);setCameraResetKey(value=>value+1);setWorldMessage(`Generated world ${seed}. Organisms and genetics were preserved.`);
  };
  const saveWorld = () => {
    const snapshot={seed:worldSeed,size:worldSize,weather,daySpeed,layers,simulation:stats.snapshot||null};
    try{localStorage.setItem("life-split-natural-world",JSON.stringify(snapshot));setSaveSignal(value=>value+1);setWorldMessage("World and current simulation saved on this device.");}catch{setWorldMessage("This browser could not save the world locally.");}
  };
  const loadWorld = () => {
    try{const saved=JSON.parse(localStorage.getItem("life-split-natural-world"));if(!saved)throw new Error("No saved map");setWorldSeed(saved.seed);setSeedDraft(String(saved.seed));setWorldSize(saved.size);setWeather(saved.weather||"clear");setDaySpeed(saved.daySpeed||1);setLayers(saved.layers||{terrain:true,water:true,vegetation:true});setWorldRevision(value=>value+1);setImportedWorld(saved.simulation);setWorldPoint(null);setWorldMessage("Saved world loaded.");}catch{setWorldMessage("No saved world was found on this device.");}
  };
  const reset = useCallback(() => {
    try { localStorage.removeItem("lifeform-world-v2"); } catch { /* Storage may be unavailable. */ }
    setRunning(true); setResetKey(v => v + 1);
  }, []);
  const handleLearn = async event => {
    event.preventDefault();
    const question = topic.trim();
    if (!question || !primaryCell) return;
    setLearning(true); setLearnStatus({ text: "Searching Wikipedia for a short, attributed summary…" });
    try {
      const result = await learnFromInternet(primaryCell.id, question);
      setKnowledgeEvent({ creatureId: primaryCell.id, entry: result.entry });
      setLearnStatus({ text: "Saved to the organism’s bounded memory.", entry: result.entry });
      setTopic("");
    } catch (error) {
      setLearnStatus({ text: error.message || "Internet learning is unavailable right now." });
    } finally { setLearning(false); }
  };
  const speakCell = () => {
    if (!primaryCell) return;
    if (!("speechSynthesis" in window)) { setLearnStatus({ text: "Speech output is not supported in this browser." }); return; }
    const utterance = new SpeechSynthesisUtterance(`Cell signal: ${primaryCell.signal || "SHAA"}. ${primaryCell.thought || "I am exploring this habitat."}`);
    utterance.lang = "en-US"; utterance.rate = .88;
    window.speechSynthesis.cancel(); window.speechSynthesis.speak(utterance);
  };

  return (
    <main className="life-page">
      <section className="life-hero" aria-label="LifeSplit living micro world">
      <Ecosystem running={running} speed={speed} resetKey={resetKey} feedSignal={feedSignal} saveSignal={saveSignal} knowledgeEvent={knowledgeEvent} populationLimit={populationLimit} selectedId={selectedId} cameraFollow={cameraFollow} cameraReset={cameraResetKey} importedWorld={importedWorld} onSelect={id=>{setSelectedId(id);setCameraFollow(true);}} onWorldInspect={setWorldPoint} onStats={setStats} worldSeed={worldSeed} worldSize={worldSize} worldRevision={worldRevision} weather={weather} daySpeed={daySpeed} layers={layers}/>
      <div className="life-vignette" aria-hidden="true" />
      <header className="life-header"><a className="life-brand" href="#"><span className="brand-mark"><Dna size={20}/></span><span>LIFESPLIT <small>MICRO WORLD</small></span></a><div className="live-indicator"><i/> {running ? "LIFE IN MOTION" : "SIMULATION PAUSED"}</div></header>
      <details className="world-dock" open>
        <summary><MapPinned size={15}/> NATURAL WORLD <span>SEED {worldSeed}</span></summary>
        <div className="world-dock-body">
          <div className="world-current"><div className="world-biome-swatch" style={{background:`#${(BIOME_COLORS[inspect.biome]||0x668877).toString(16).padStart(6,"0")}`}}/><div><b>{inspect.biome.replaceAll("-"," ").toUpperCase()}</b><small>SELECTED HABITAT · {inspect.x.toFixed(1)}, {inspect.z.toFixed(1)}</small></div></div>
          <div className="world-metrics"><span><Mountain size={12}/>Height<strong>{inspect.height.toFixed(1)} u</strong></span><span><Thermometer size={12}/>Temp<strong>{inspect.temperature.toFixed(1)}°C</strong></span><span><Waves size={12}/>Water<strong>{Math.round(inspect.water*100)}%</strong></span><span><Sprout size={12}/>Nutrients<strong>{Math.round(inspect.nutrient*100)}%</strong></span><span><Dna size={12}/>Life<strong>{stats.count||0} cells</strong></span><span><Trees size={12}/>Species<strong>{stats.species||0}</strong></span></div>
          <div className="world-form-row"><label>WORLD SEED<input type="number" value={seedDraft} onChange={e=>setSeedDraft(e.target.value)}/></label><label>MAP SIZE<select value={worldSize} onChange={e=>{setWorldSize(Number(e.target.value));setWorldRevision(value=>value+1);setCameraResetKey(value=>value+1);}}><option value="20">Small · 20</option><option value="28">Medium · 28</option><option value="36">Large · 36</option><option value="44">Huge · 44</option></select></label></div>
          <div className="world-form-row"><label>WEATHER<select value={weather} onChange={e=>setWeather(e.target.value)}><option value="clear">Clear</option><option value="rain">Rain</option><option value="fog">Fog</option><option value="heatwave">Heatwave</option><option value="cold">Cold front</option></select></label><label className="day-speed">DAY SPEED <input type="range" min="0.15" max="4" step="0.05" value={daySpeed} onChange={e=>setDaySpeed(Number(e.target.value))}/><small>{daySpeed.toFixed(1)}×</small></label></div>
          <div className="world-layers"><span>MAP LAYERS</span>{[["terrain","Terrain"],["water","Water"],["vegetation","Forest & plants"]].map(([key,label])=><label key={key}><input type="checkbox" checked={layers[key]} onChange={e=>setLayers(current=>({...current,[key]:e.target.checked}))}/>{label}</label>)}</div>
          <WorldMinimap seed={worldSeed} size={worldSize} point={inspect} onInspect={point=>{setWorldPoint(point);setCameraFollow(false);}}/>
          <div className="world-dock-actions"><button onClick={generateWorld}><RefreshCw size={12}/> Generate</button><button onClick={saveWorld}><Save size={12}/> Save</button><button onClick={loadWorld}><FolderOpen size={12}/> Load</button></div>
          <div className="world-dock-actions"><button onClick={()=>setCameraResetKey(value=>value+1)}><LocateFixed size={12}/> Reset camera</button><button onClick={()=>setCameraFollow(value=>!value)}>{cameraFollow?"Unfollow":"Follow organism"}</button></div>
          <div className="world-message" role="status">{worldMessage || `${weather.toUpperCase()} · ${stats.nutrientCount||0} nutrients in simulation`}</div>
        </div>
      </details>
      <section className="life-intro"><div className="eyebrow"><Sparkles size={13}/> A LIVING MICROCOSM</div><h1>Life finds<br/><em>a way.</em></h1><p>One immortal species, endlessly learning and dividing across a living world.</p><div className="life-counts"><div><strong>{stats.count}</strong><span>living cells</span></div><i/><div><strong>{stats.births}</strong><span>divisions</span></div></div><div className="life-vitals"><span>AGE <b>{Math.floor(primaryCell?.age ?? stats.elapsed)}s</b></span><span>ENERGY <b>{Math.round((primaryCell?.energy ?? .82)*100)}%</b></span><span>STATE <b>{(primaryCell?.reproductiveState ?? "growing").toUpperCase()}</b></span></div><div className="life-movement"><span>MODE <b>{(primaryCell?.movementMode||"walking").toUpperCase()}</b></span><span>STAMINA <b>{Math.round((primaryCell?.stamina??.7)*100)}%</b></span><span>GOAL <b>{(primaryCell?.goalType||"explore").toUpperCase()}</b></span></div><div className="life-evolution"><span><Dna size={12}/> {stats.mutations||0} DNA mutations</span><span>∞ immortal population</span></div><div className="cell-insight"><div className="brain-thought"><Brain size={13}/><span>{primaryCell?.thought || "I am exploring this habitat."}</span><button type="button" onClick={speakCell} aria-label="Speak cell signal"><Volume2 size={14}/></button></div><div className="cell-language"><span>{stats.activeSignals ? `${stats.activeSignals} LIVE SIGNAL EXCHANGE` : "EVOLVING CELL LANGUAGE"} · {stats.languageChanges||0} WORD MUTATIONS</span><b>{primaryCell?.signal || "SHAA · MIRA"}</b></div></div><form className="learn-form" onSubmit={handleLearn}><BookOpen size={14}/><input value={topic} onChange={event=>setTopic(event.target.value)} placeholder="Teach it a topic from Wikipedia…" maxLength={120} aria-label="Topic to learn from Wikipedia"/><button type="submit" disabled={learning || !topic.trim()}>{learning?"Reading…":"Learn"}</button></form>{learnStatus&&<div className="learn-status" role="status">{learnStatus.text}{learnStatus.entry&&<> <a href={learnStatus.entry.sourceUrl} target="_blank" rel="noreferrer">{learnStatus.entry.title} · Wikipedia ↗</a></>}</div>}</section>
      <div className="organism-label"><span className="label-line"/><span><b>{stats.cells?.[0]?.name ?? "FOUNDING CELL"}</b><small>MICROORGANISM · GENERATION {stats.generation}</small></span></div>
      <div className="life-hint"><span className="hint-orbit">◎</span><span>DRAG TO EXPLORE <i>·</i> SCROLL TO ZOOM</span></div>
      <footer className="life-controls"><button className="life-button primary" onClick={()=>setRunning(value=>!value)}>{running?<Pause size={15}/>:<Play size={15}/>} {running?"Pause life":"Resume life"}</button><button className="life-button" onClick={()=>setFeedSignal(value=>value+1)}><Droplets size={15}/> Add nutrients</button><label className="speed-picker"><span>TIME</span><select value={speed} onChange={event=>setSpeed(Number(event.target.value))}><option value="0.5">0.5×</option><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option></select></label><button className="life-button restart" onClick={reset} title="Restart with one new cell" aria-label="Restart world"><RotateCcw size={15}/></button><span className="auto-note"><i/> AUTONOMOUS DIVISION</span></footer>
      </section>
      <section className="systems-section" aria-labelledby="systems-title">
        <div className="systems-inner">
          <div className="systems-kicker"><Sparkles size={13}/> LIFE SYSTEMS</div>
          <h2 id="systems-title">A small world with<br/><em>many ways to live.</em></h2>
          <p className="systems-intro">Each system shapes how the microorganisms learn, adapt, and share their world.</p>
          <div className="systems-table-wrap">
            <table className="systems-table">
              <thead><tr><th scope="col">ប្រព័ន្ធ <span>System</span></th><th scope="col">សមត្ថភាព <span>What it does</span></th></tr></thead>
              <tbody>
                <tr><th scope="row">Brain</th><td>គិត និងសម្រេចចិត្តតាមស្ថានភាពជុំវិញ</td></tr>
                <tr><th scope="row">Memory</th><td>ចងចាំបទពិសោធន៍ និងរៀនពីបរិស្ថាន</td></tr>
                <tr><th scope="row">Language</th><td>បង្កើតពាក្យ និងផ្លាស់ប្ដូរសញ្ញាជាមួយគ្នា</td></tr>
                <tr><th scope="row">Internet AI</th><td>រៀនប្រធានបទដែលអ្នកបញ្ចូល តាមរយៈ Wikipedia</td></tr>
                <tr><th scope="row">DNA</th><td>បញ្ជូនលក្ខណៈ និងបង្កើតការប្រែប្រួលពេលបន្តពូជ</td></tr>
                <tr><th scope="row">Evolution</th><td>សម្របខ្លួន និងផ្លាស់ប្ដូរតាមជំនាន់</td></tr>
                <tr><th scope="row">Immortality</th><td>សុខភាព និងថាមពលស្ដារឡើងវិញដោយស្វ័យប្រវត្តិ</td></tr>
                <tr><th scope="row">One Species</th><td>សមាជិកច្រើន ប៉ុន្តែស្ថិតក្នុងប្រភេទជីវិតតែមួយ</td></tr>
                <tr><th scope="row">Society</th><td>ទាក់ទង សហការណ៍ និងរស់នៅជាក្រុម</td></tr>
              </tbody>
            </table>
          </div>
          <div className="systems-footnote"><Dna size={14}/> ពិភពជីវិតនេះគឺជាការពិសោធន៍និម្មិត ដែលវិវត្តដោយស្វ័យប្រវត្តិ។</div>
        </div>
      </section>
    </main>
  );
}





