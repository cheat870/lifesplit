import * as THREE from "three";
import { BIOME_COLORS, createSeededRandom, sampleWorld } from "./world.js";

const color = value => new THREE.Color(value);

export function createNaturalWorld(scene, seed, size, layers = {}) {
  const root = new THREE.Group();
  scene.add(root);
  const random = createSeededRandom(seed);
  const obstacles = [];
  const resolution = Math.round(Math.min(112, Math.max(72, size * 3.4)));
  const half = size / 2;
  const terrainGeometry = new THREE.BufferGeometry();
  const positions = new Float32Array((resolution + 1) ** 2 * 3);
  const colors = new Float32Array((resolution + 1) ** 2 * 3);
  const indices = [];
  const heights = new Float32Array((resolution + 1) ** 2);
  const point = (ix, iz) => ({ x: -half + ix / resolution * size, z: -half + iz / resolution * size });
  for (let iz = 0; iz <= resolution; iz++) for (let ix = 0; ix <= resolution; ix++) {
    const { x, z } = point(ix, iz), tile = sampleWorld(seed, x, z, size);
    const i = iz * (resolution + 1) + ix;
    positions[i * 3] = x; positions[i * 3 + 1] = tile.height; positions[i * 3 + 2] = z;
    heights[i] = tile.height;
    const terrainColor = color(BIOME_COLORS[tile.biome]);
    const tint = .88 + random() * .2;
    colors[i * 3] = terrainColor.r * tint;
    colors[i * 3 + 1] = terrainColor.g * tint;
    colors[i * 3 + 2] = terrainColor.b * tint;
    if (ix < resolution && iz < resolution) {
      const a = i, b = i + 1, c = i + resolution + 1, d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  terrainGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  terrainGeometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  terrainGeometry.setIndex(indices); terrainGeometry.computeVertexNormals();
  const terrain = new THREE.Mesh(terrainGeometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .94, metalness: .015, side: THREE.DoubleSide }));
  terrain.receiveShadow = true; terrain.name = "procedural-terrain"; root.add(terrain);

  const waterPositions = new Float32Array((resolution + 1) ** 2 * 3);
  for (let iz = 0; iz <= resolution; iz++) for (let ix = 0; ix <= resolution; ix++) {
    const i = iz * (resolution + 1) + ix, { x, z } = point(ix, iz);
    waterPositions[i * 3] = x; waterPositions[i * 3 + 1] = -.09; waterPositions[i * 3 + 2] = z;
  }
  const waterIndices = [];
  for (let iz = 0; iz < resolution; iz++) for (let ix = 0; ix < resolution; ix++) {
    const i = iz * (resolution + 1) + ix;
    if ((heights[i] + heights[i + 1] + heights[i + resolution + 1] + heights[i + resolution + 2]) / 4 < -.09) {
      const a=i,b=i+1,c=i+resolution+1,d=c+1; waterIndices.push(a,b,c,b,d,c);
    }
  }
  const waterGeometry = new THREE.BufferGeometry();
  waterGeometry.setAttribute("position", new THREE.BufferAttribute(waterPositions, 3)); waterGeometry.setIndex(waterIndices); waterGeometry.computeVertexNormals();
  const waterMaterial = new THREE.MeshPhysicalMaterial({ color: 0x43b7c9, roughness: .18, metalness: .12, transparent: true, opacity: .72, clearcoat: 1, clearcoatRoughness: .08, side: THREE.DoubleSide, depthWrite: false });
  waterMaterial.onBeforeCompile = shader => {
    shader.uniforms.worldTime = { value: 0 };
    waterMaterial.userData.shader = shader;
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform float worldTime;");
    shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed.y += sin(position.x * 1.2 + position.z * 0.7 + worldTime * 1.4) * 0.035 + cos(position.z * 1.8 - worldTime) * 0.025;");
  };
  waterMaterial.userData.time = 0;
  const water = new THREE.Mesh(waterGeometry, waterMaterial); water.renderOrder = 2; water.name = "animated-water"; root.add(water);

  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(.055, .095, .8, 7), new THREE.MeshStandardMaterial({ color: 0x6d4931, roughness: .92 }), 520);
  const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.42, 1), new THREE.MeshStandardMaterial({ color: 0x438353, roughness: .86 }), 520);
  const treeDummy = new THREE.Object3D(); let treeCount = 0;
  for (let i = 0; i < 4300 && treeCount < 520; i++) {
    const x = (random() - .5) * size, z = (random() - .5) * size, tile = sampleWorld(seed, x, z, size);
    const chance = tile.biome === "tropical-forest" ? .42 : tile.biome === "forest" ? .3 : tile.biome === "wetland" ? .08 : tile.biome === "grassland" ? .025 : 0;
    if (random() > chance || tile.height < .2 || tile.slope > .48) continue;
    const h = .62 + random() * .75, scale = .72 + random() * .72;
    treeDummy.position.set(x, tile.height + h * .5, z); treeDummy.scale.setScalar(scale); treeDummy.scale.y *= h; treeDummy.rotation.y = random() * Math.PI * 2; treeDummy.updateMatrix(); trunks.setMatrixAt(treeCount, treeDummy.matrix);
    obstacles.push({ x, z, radius: .38 * scale, kind: "tree" });
    treeDummy.position.y = tile.height + h * 1.18; treeDummy.scale.setScalar(scale * (.8 + random() * .4)); treeDummy.updateMatrix(); crowns.setMatrixAt(treeCount, treeDummy.matrix);
    const leaf = new THREE.Color(tile.biome === "tropical-forest" ? 0x17855b : 0x397649).multiplyScalar(.82 + random() * .35); crowns.setColorAt(treeCount, leaf);
    treeCount++;
  }
  trunks.count = treeCount; crowns.count = treeCount; trunks.instanceMatrix.needsUpdate = true; crowns.instanceMatrix.needsUpdate = true; trunks.castShadow = true; crowns.castShadow = true; trunks.name = "tree-trunks-instanced"; crowns.name = "tree-canopies-instanced"; root.add(trunks, crowns);

  const grass = new THREE.InstancedMesh(new THREE.ConeGeometry(.055, .28, 4), new THREE.MeshStandardMaterial({ color: 0x9ebd68, roughness: .9 }), 2200);
  const grassDummy = new THREE.Object3D(); let grassCount = 0;
  for (let i = 0; i < 7800 && grassCount < 2200; i++) {
    const x = (random() - .5) * size, z = (random() - .5) * size, tile = sampleWorld(seed, x, z, size);
    if (!tile.suitable || tile.slope > .55 || random() > (tile.biome === "grassland" ? .55 : tile.biome === "wetland" ? .32 : .14)) continue;
    grassDummy.position.set(x, tile.height + .11, z); grassDummy.rotation.set((random() - .5) * .3, random() * Math.PI, (random() - .5) * .3); grassDummy.scale.setScalar(.45 + random() * .8); grassDummy.updateMatrix(); grass.setMatrixAt(grassCount++, grassDummy.matrix);
  }
  grass.count = grassCount; grass.instanceMatrix.needsUpdate = true; grass.name = "grass-instanced"; root.add(grass);

  const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(.32, 0), new THREE.MeshStandardMaterial({ color: 0x858b86, roughness: .94, flatShading: true }), 180);
  const rockDummy = new THREE.Object3D(); let rockCount = 0;
  for (let i=0;i<1300&&rockCount<180;i++) { const x=(random()-.5)*size,z=(random()-.5)*size,tile=sampleWorld(seed,x,z,size); if (!tile.suitable||tile.height<1.6||random()>.35)continue; const rockScale=.7+random()*1.7;rockDummy.position.set(x,tile.height+.18,z);rockDummy.scale.set(rockScale,.6+random()*1.4,.65+random()*1.5);rockDummy.rotation.set(random(),random()*6,random());rockDummy.updateMatrix();rocks.setMatrixAt(rockCount++,rockDummy.matrix);obstacles.push({x,z,radius:.42*rockScale,kind:"rock"}); }
  rocks.count=rockCount;rocks.instanceMatrix.needsUpdate=true;rocks.name="mountain-rocks";root.add(rocks);

  const flowers = new THREE.InstancedMesh(new THREE.SphereGeometry(.075, 6, 5), new THREE.MeshStandardMaterial({ color: 0xe5a1c5, emissive: 0x3d0f28 }), 130);
  const flowerDummy = new THREE.Object3D(); let flowerCount=0;
  for(let i=0;i<1500&&flowerCount<130;i++){const x=(random()-.5)*size,z=(random()-.5)*size,tile=sampleWorld(seed,x,z,size);if(tile.biome!=="grassland"||random()>.075)continue;flowerDummy.position.set(x,tile.height+.22,z);flowerDummy.scale.setScalar(.65+random()*.7);flowerDummy.updateMatrix();flowers.setMatrixAt(flowerCount++,flowerDummy.matrix);}
  flowers.count=flowerCount;flowers.instanceMatrix.needsUpdate=true;root.add(flowers);

  const rainCount=520,rainPositions=new Float32Array(rainCount*3);
  for(let i=0;i<rainCount;i++){rainPositions[i*3]=(random()-.5)*size;rainPositions[i*3+1]=random()*8-1;rainPositions[i*3+2]=(random()-.5)*size;}
  const rainGeometry=new THREE.BufferGeometry();rainGeometry.setAttribute("position",new THREE.BufferAttribute(rainPositions,3));
  const rain=new THREE.Points(rainGeometry,new THREE.PointsMaterial({color:0xb4dcff,size:.045,transparent:true,opacity:.58,depthWrite:false}));rain.name="rainfall-particles";root.add(rain);

  const seedHash=(x,z)=>{let h=(Math.imul(x|0,374761393)+Math.imul(z|0,668265263)+Math.imul(seed|0,1442695041))|0;h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967295;};
  const riverT=.63,riverX0=size*(.2+seedHash(19,2)*.12)-size/2,riverX1=size*(.64+seedHash(21,4)*.16)-size/2;
  const riverZ=riverT*size-half,riverX=riverX0+(riverX1-riverX0)*riverT+Math.sin(riverT*Math.PI*3+seed*.07)*size*.045;
  const cliff=sampleWorld(seed,riverX+.55,riverZ,size),waterfallTile=sampleWorld(seed,riverX,riverZ,size);
  let waterfall=null;
  if(cliff.height>1.2&&waterfallTile.biome==="river"){
    const fallHeight=Math.min(2.4,cliff.height+.1);
    waterfall=new THREE.Mesh(new THREE.PlaneGeometry(.58,fallHeight,1,12),new THREE.MeshPhysicalMaterial({color:0x72dded,transparent:true,opacity:.65,roughness:.16,metalness:.08,side:THREE.DoubleSide,emissive:0x0d4f62,emissiveIntensity:.28}));
    waterfall.position.set(riverX,cliff.height-fallHeight*.5,riverZ);waterfall.rotation.y=Math.PI/2;waterfall.name="procedural-waterfall";root.add(waterfall);
  }

  const caveMaterial = new THREE.MeshBasicMaterial({ color: 0x08100e, side: THREE.DoubleSide });
  const cave = new THREE.Mesh(new THREE.SphereGeometry(.72, 16, 10, 0, Math.PI * 2, 0, Math.PI * .55), caveMaterial);
  let cavePlaced=false;
  for(let z=-half;z<half&&!cavePlaced;z+=.5)for(let x=-half;x<half&&!cavePlaced;x+=.5){const t=sampleWorld(seed,x,z,size);if(t.biome==="mountain"&&sampleWorld(seed,x+.45,z,size).height<t.height-.35){cave.position.set(x,t.height-.05,z);cave.scale.set(1.3,.75,.8);root.add(cave);cavePlaced=true;}}

  const setLayers = next => { terrain.visible = next.terrain !== false; water.visible = next.water !== false; if(waterfall)waterfall.visible=next.water!==false; trunks.visible = crowns.visible = grass.visible = rocks.visible = flowers.visible = next.vegetation !== false; };
  setLayers(layers);
  const update = (time, sun, weather) => {
    waterMaterial.userData.time = time;
    if (waterMaterial.userData.shader) waterMaterial.userData.shader.uniforms.worldTime.value = time;
    waterMaterial.color.set(weather === "rain" ? 0x3a8fa5 : weather === "fog" ? 0x6d9fa8 : 0x43b7c9);
    rain.visible=weather==="rain";
    const rainAttribute=rainGeometry.getAttribute("position");
    for(let i=0;i<rainCount;i++){let y=(rainPositions[i*3+1]-time*3.8+9)%9;if(y<0)y+=9;rainAttribute.setY(i,y-1);}
    rainAttribute.needsUpdate=true;
    return sun;
  };
  const dispose = () => { root.traverse(obj => { if (obj.geometry) obj.geometry.dispose(); if (obj.material) { if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose()); else obj.material.dispose(); } }); scene.remove(root); };
  return { root, terrain, water, trees: { trunks, crowns }, grass, rocks, flowers, cave, obstacles, sample: (x,z,weather="clear") => sampleWorld(seed,x,z,size,weather), setLayers, update, dispose, size, seed };
}
