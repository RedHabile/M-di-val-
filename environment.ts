import * as THREE from "three";
import type { MaterialLibrary } from "./materials";
import type { Team } from "./types";

// Whole battlefield (castle, camp, points, colliders) is built at 1x then scaled up.
export const MAP_SCALE = 1.82;

export type Collider =
  | { type: "circle"; x: number; z: number; r: number }
  | { type: "box"; minX: number; maxX: number; minZ: number; maxZ: number };

export interface CapturePointVisual {
  id: string;
  name: string;
  position: THREE.Vector3;
  radius: number;
  group: THREE.Group;
  ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  beam: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  progressRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  lastArc: number;
  flagMaterial: THREE.MeshStandardMaterial;
  labelMaterial: THREE.SpriteMaterial;
}

interface AnimatedFlag { mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.Material>; base: Float32Array; phase: number }

function texture(size: number, base: string, flecks: string[], lines = false) {
  const canvas = document.createElement("canvas"); canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!; ctx.fillStyle = base; ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < size * 45; i++) {
    ctx.globalAlpha = .05 + Math.random() * .22; ctx.fillStyle = flecks[(Math.random() * flecks.length) | 0];
    const r = .5 + Math.random() * 3; ctx.fillRect(Math.random() * size, Math.random() * size, r, r);
  }
  if (lines) {
    ctx.globalAlpha = .28; ctx.lineWidth = 2;
    for (let y = 0; y < size; y += 42) {
      ctx.strokeStyle = "#272923"; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke();
      for (let x = (y / 42) % 2 ? 32 : 0; x < size; x += 64) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 42); ctx.stroke(); }
    }
  }
  ctx.globalAlpha = 1;
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = 8;
  return map;
}

function letterSprite(letter: string) {
  const canvas = document.createElement("canvas"); canvas.width = 256; canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "rgba(8,12,16,.82)"; ctx.beginPath(); ctx.arc(128, 128, 93, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 9; ctx.strokeStyle = "#c5a766"; ctx.stroke();
  ctx.fillStyle = "#f2e5c5"; ctx.font = "bold 132px Georgia"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(letter, 128, 137);
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false });
}

export class Battlefield {
  points: CapturePointVisual[] = [];
  colliders: Collider[] = [];
  blueSpawn = new THREE.Vector3(0, 0, 33);
  redSpawn = new THREE.Vector3(0, 0, -31);
  private flags: AnimatedFlag[] = [];
  private flames: THREE.Mesh[] = [];
  private waterMap: THREE.Texture;
  private cloudGroup = new THREE.Group();
  private root = new THREE.Group();

  constructor(private scene: THREE.Scene, materials: MaterialLibrary) {
    scene.fog = new THREE.FogExp2(0xa9b8b6, .0042); this.root.scale.setScalar(MAP_SCALE); scene.add(this.root);
    this.createSky();
    const groundMap = texture(512, "#596341", ["#26351e", "#a89b65", "#798054", "#353e29"]); groundMap.repeat.set(36, 36);
    const groundMat = new THREE.MeshStandardMaterial({ map: groundMap, bumpMap: groundMap, bumpScale: .13, roughness: .96, color: 0xb5b79b });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(180, 180, 144, 144), groundMat);
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; this.root.add(ground);
    const dirtMap = texture(256, "#756448", ["#392f24", "#b29a6b", "#61533d"]); dirtMap.repeat.set(7, 2);
    const dirtMat = new THREE.MeshStandardMaterial({ map: dirtMap, bumpMap: dirtMap, bumpScale: .08, roughness: 1, color: 0xb7aa8e });
    for (const [x, z, w, h, rot] of [[0, 7, 9, 78, 0], [0, 8, 66, 7, 0], [0, -21, 42, 7, 0], [-48, 12, 24, 5, 0], [48, -7, 24, 5, 0]] as number[][]) {
      const path = new THREE.Mesh(new THREE.PlaneGeometry(w, h), dirtMat); path.rotation.x = -Math.PI / 2; path.rotation.z = rot; path.position.set(x, .015, z); path.receiveShadow = true; this.root.add(path);
    }
    this.waterMap = texture(256, "#6b8b91", ["#c2d1c8", "#315963", "#91b1b4"], true); this.waterMap.repeat.set(25, 25);
    const ocean = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshStandardMaterial({ map: this.waterMap, color: 0x668d99, metalness: .2, roughness: .28, bumpMap: this.waterMap, bumpScale: .18 }));
    ocean.rotation.x = -Math.PI / 2; ocean.position.y = -2.1; scene.add(ocean);
    this.createCastle(materials);
    this.createCamp(materials);
    this.createNature(materials);
    this.createCapturePoints(materials);
    this.createClouds();
    this.createDetails(materials);
    this.createLandmarks(materials);
    this.applyScale();
  }

  // Dense forest, bushes, palisade and ruined columns (instanced: cheap to draw).
  private createDetails(materials: MaterialLibrary) {
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    const inPlay = (x: number, z: number) => Math.abs(x) < 34 && z > -30 && z < 36;
    const inCastle = (x: number, z: number) => Math.abs(x) < 40 && z > -46 && z < -20;
    const inLandmark = (x: number, z: number) => (x < -40 && x > -72 && z > -2 && z < 34) || (x > 45 && x < 73 && z > -35 && z < 15) || (Math.abs(x) < 13 && z > 55 && z < 75) || (Math.abs(x) < 30 && z > -70 && z < -55) || (x > 36 && x < 60 && z > 27 && z < 42);
    const spots: [number, number][] = [];
    while (spots.length < 150) { const x = rnd(-86, 86), z = rnd(-78, 78); if (!inPlay(x, z) && !inCastle(x, z) && !inLandmark(x, z)) spots.push([x, z]); }
    const trunkGeo = new THREE.CylinderGeometry(.26, .42, 4.6, 8); trunkGeo.translate(0, 2.3, 0);
    const trunks = new THREE.InstancedMesh(trunkGeo, materials.wood, spots.length);
    const crowns = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1.7, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .95, flatShading: true }), spots.length * 3);
    const dummy = new THREE.Object3D(), tint = new THREE.Color();
    spots.forEach(([x, z], i) => {
      const s = rnd(.8, 1.45);
      dummy.position.set(x, 0, z); dummy.rotation.set(0, rnd(0, 6), 0); dummy.scale.setScalar(s); dummy.updateMatrix(); trunks.setMatrixAt(i, dummy.matrix);
      for (let k = 0; k < 3; k++) {
        dummy.position.set(x + rnd(-1.1, 1.1) * s, (4.4 + k * 1.1 + rnd(0, .8)) * s, z + rnd(-1.1, 1.1) * s);
        dummy.scale.setScalar(s * rnd(.75, 1.1)); dummy.updateMatrix(); crowns.setMatrixAt(i * 3 + k, dummy.matrix);
        crowns.setColorAt(i * 3 + k, tint.setHSL(rnd(.22, .31), rnd(.3, .45), rnd(.2, .32)));
      }
      if (Math.abs(x) < 46 && z > -38 && z < 40) this.colliders.push({ type: "circle", x, z, r: .7 * s });
    });
    trunks.castShadow = crowns.castShadow = true; this.root.add(trunks, crowns);
    const bushes = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.7, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }), 320);
    for (let i = 0; i < 320; i++) {
      const x = rnd(-84, 84), z = rnd(-76, 76);
      if (inCastle(x, z) || inLandmark(x, z)) { i--; continue; }
      dummy.position.set(x, .3, z); dummy.rotation.set(0, rnd(0, 6), 0); dummy.scale.set(rnd(.7, 1.5), rnd(.6, 1.1), rnd(.7, 1.5)); dummy.updateMatrix();
      bushes.setMatrixAt(i, dummy.matrix); bushes.setColorAt(i, tint.setHSL(rnd(.2, .3), rnd(.3, .5), rnd(.18, .3)));
    }
    bushes.castShadow = true; this.root.add(bushes);
    // Palisade marking the edge of the battlefield.
    const stakes: [number, number][] = [];
    for (let z = -42; z <= 52; z += 1.25) { stakes.push([-59, z], [59, z]); }
    for (let x = -58; x <= 58; x += 1.25) stakes.push([x, 53]);
    const palisade = new THREE.InstancedMesh(new THREE.CylinderGeometry(.12, .15, 2.6, 6), materials.wood, stakes.length);
    stakes.forEach(([x, z], i) => { dummy.position.set(x, 1.2, z); dummy.rotation.set(rnd(-.06, .06), 0, rnd(-.06, .06)); dummy.scale.set(1, rnd(.8, 1.2), 1); dummy.updateMatrix(); palisade.setMatrixAt(i, dummy.matrix); });
    palisade.castShadow = true; this.root.add(palisade);
    // Ruined columns around the western and eastern points.
    const ruin = new THREE.MeshStandardMaterial({ color: 0x8e8c7c, roughness: .95, flatShading: true });
    for (const cx of [-23, 23]) for (let i = 0; i < 7; i++) {
      const a = i / 7 * Math.PI * 2 + (cx > 0 ? .4 : 0), h = rnd(1.2, 4.2), x = cx + Math.sin(a) * rnd(7, 9.5), z = 8 + Math.cos(a) * rnd(7, 9.5);
      const column = new THREE.Mesh(new THREE.CylinderGeometry(.55, .66, h, 10), ruin); column.position.set(x, h / 2, z); column.castShadow = column.receiveShadow = true; this.root.add(column);
      const block = new THREE.Mesh(new THREE.BoxGeometry(1.2, .6, 1), ruin); block.position.set(x + rnd(-1.5, 1.5), .3, z + rnd(-1.5, 1.5)); block.rotation.y = rnd(0, 3); block.castShadow = true; this.root.add(block);
      this.colliders.push({ type: "circle", x, z, r: .7 });
    }
  }

  private applyScale() {
    const k = MAP_SCALE;
    for (const c of this.colliders) { if (c.type === "circle") { c.x *= k; c.z *= k; c.r *= k; } else { c.minX *= k; c.maxX *= k; c.minZ *= k; c.maxZ *= k; } }
    this.blueSpawn.multiplyScalar(k); this.redSpawn.multiplyScalar(k);
    for (const p of this.points) { p.position.multiplyScalar(k); p.radius *= k; }
  }

  private createSky() {
    const sky = new THREE.Mesh(new THREE.SphereGeometry(450, 32, 20), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { top: { value: new THREE.Color(0x426785) }, horizon: { value: new THREE.Color(0xd6c7a4) }, bottom: { value: new THREE.Color(0x87918b) }, sunDir: { value: new THREE.Vector3(-.4, .55, -.5).normalize() } },
      vertexShader: "varying vec3 vWorld; void main(){ vec4 w=modelMatrix*vec4(position,1.); vWorld=normalize(w.xyz); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: "varying vec3 vWorld; uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; uniform vec3 sunDir; void main(){ float h=normalize(vWorld).y; vec3 c=mix(horizon,top,smoothstep(0.,.65,h)); c=mix(bottom,c,smoothstep(-.18,.02,h)); float s=pow(max(dot(normalize(vWorld),sunDir),0.),650.); c+=vec3(1.,.78,.45)*s*.8; gl_FragColor=vec4(c,1.); }",
    }));
    this.scene.add(sky);
  }

  private box(mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, collide = false) {
    const item = new THREE.Mesh(new THREE.BoxGeometry(w, h, d, 2, 2, 2), mat); item.position.set(x, y, z); item.castShadow = item.receiveShadow = true; this.root.add(item);
    if (collide) this.colliders.push({ type: "box", minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
    return item;
  }

  private createCastle(materials: MaterialLibrary) {
    const stoneMap = texture(512, "#77776c", ["#363a37", "#b1ac97", "#5a5b52"], true); stoneMap.repeat.set(3, 2);
    const stone = new THREE.MeshStandardMaterial({ map: stoneMap, bumpMap: stoneMap, bumpScale: .16, roughness: .92, color: 0xc2c0ae });
    const darkStone = stone.clone(); darkStone.color.set(0x777a72);
    this.box(stone, 0, 3, -39, 72, 6, 2.4, true);
    this.box(stone, -35, 3, -26, 2.4, 6, 28, true);
    this.box(stone, 35, 3, -26, 2.4, 6, 28, true);
    // Gate flanks leave a genuine traversable opening.
    this.box(stone, -22, 2.4, -32, 24, 4.8, 2, true);
    this.box(stone, 22, 2.4, -32, 24, 4.8, 2, true);
    this.box(darkStone, 0, 6.1, -32, 20, 2.2, 2.4, false);
    for (let x = -34; x <= 34; x += 4) this.box(stone, x, 6.65, -39, 2.2, 1.3, 2.6);
    for (const x of [-34, -12, 12, 34]) {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.8, 10, 20), stone); tower.position.set(x, 5, x === -12 || x === 12 ? -32 : -37); tower.castShadow = tower.receiveShadow = true; this.root.add(tower);
      this.colliders.push({ type: "circle", x, z: x === -12 || x === 12 ? -32 : -37, r: 3.5 });
      for (let i = 0; i < 10; i++) {
        const a = i / 10 * Math.PI * 2;
        this.box(stone, x + Math.sin(a) * 3.1, 10.5, (x === -12 || x === 12 ? -32 : -37) + Math.cos(a) * 3.1, 1.15, 1.2, 1.15);
      }
    }
    // Arrow slits and wooden portcullis above the gate.
    for (let x = -8; x <= 8; x += 2) this.box(materials.darkSteel, x, 5.8, -30.72, .11, 3.4, .11);
    for (const x of [-27, 27]) {
      this.box(materials.wood, x, 1.35, -26, 6.5, 2.7, 5, true);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(4.8, 2.8, 4), materials.redCloth); roof.position.set(x, 4.05, -26); roof.rotation.y = Math.PI / 4; roof.castShadow = true; this.root.add(roof);
    }
    for (const x of [-9, 9]) this.createTorch(x, 2.1, -30.5, materials);
    // Ruined inner obstacles provide cover without blocking capture zones.
    this.box(stone, -18, 1.1, -14, 7, 2.2, 1.3, true);
    this.box(stone, 19, .8, -12, 5, 1.6, 1.4, true);
    this.box(stone, -29, .65, 1, 1.2, 1.3, 8, true);
  }

  private createCamp(materials: MaterialLibrary) {
    for (const [x, z] of [[-13, 30], [13, 31], [-22, 24], [23, 26]]) {
      const tent = new THREE.Mesh(new THREE.ConeGeometry(3.3, 3.6, 4), materials.blueCloth); tent.position.set(x, 1.8, z); tent.rotation.y = Math.PI / 4; tent.castShadow = true; this.root.add(tent);
      this.colliders.push({ type: "circle", x, z, r: 2.2 });
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(.05, .07, 4.4, 8), materials.wood); pole.position.set(x, 2.2, z); this.root.add(pole);
    }
    for (const [x, z] of [[-7, 27], [8, 25], [29, 18]]) {
      this.box(materials.wood, x, .55, z, 1.2, 1.1, 1.2, true);
      this.box(materials.darkSteel, x, 1.13, z, 1.25, .08, 1.25);
    }
    this.createTorch(-4, 1.5, 27, materials); this.createTorch(4, 1.5, 27, materials);
  }

  private createTorch(x: number, y: number, z: number, materials: MaterialLibrary) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.045, .07, y * 1.6, 8), materials.wood); pole.position.set(x, y * .8, z); pole.castShadow = true; this.root.add(pole);
    const flameMat = new THREE.MeshStandardMaterial({ color: 0xf4a43c, emissive: 0xff6a16, emissiveIntensity: 1.5, roughness: .7 });
    const flame = new THREE.Mesh(new THREE.ConeGeometry(.13, .48, 10), flameMat); flame.position.set(x, y * 1.6 + .2, z); this.root.add(flame); this.flames.push(flame);
    const light = new THREE.PointLight(0xff9c4a, 6, 9, 2); light.position.set(x, y * 1.6 + .3, z); this.root.add(light);
  }

  private createNature(materials: MaterialLibrary) {
    // Keep grass clear of the outer landmark districts. This predicate must
    // live in this method because createDetails has its own local scope.
    const inLandmark = (x: number, z: number) =>
      (x < -40 && x > -72 && z > -2 && z < 34) ||
      (x > 45 && x < 73 && z > -35 && z < 15) ||
      (Math.abs(x) < 13 && z > 55 && z < 75) ||
      (Math.abs(x) < 30 && z > -70 && z < -55) ||
      (x > 36 && x < 60 && z > 27 && z < 42);
    const leafMats = [0x263f27, 0x344f2d, 0x496237, 0x647447, 0x78844b].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: .92, flatShading: true }));
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x777a70, roughness: .96, flatShading: true });
    const treePositions = [[-40, 19], [-38, 4], [40, 24], [41, 4], [-31, 36], [32, 37], [-43, -12], [43, -10], [-19, 19], [19, 20]];
    for (const [x, z] of treePositions) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.28, .43, 4.5, 10), materials.wood); trunk.position.set(x, 2.25, z); trunk.castShadow = true; this.root.add(trunk);
      for (let i = 0; i < 5; i++) {
        const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(1.5 + Math.random() * .6, 1), leafMats[i % 3]);
        crown.position.set(x + (Math.random() - .5) * 2.8, 4.3 + Math.random() * 2.8, z + (Math.random() - .5) * 2.8); crown.castShadow = true; this.root.add(crown);
      }
      this.colliders.push({ type: "circle", x, z, r: .75 });
    }
    for (let i = 0; i < 310; i++) {
      const x = (Math.random() - .5) * 170, z = (Math.random() - .5) * 160;
      if (Math.abs(x) < 29 && z > -27 && z < 28) continue;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(.25 + Math.random() * .75, 1), rockMat); rock.position.set(x, .15, z); rock.scale.y = .45 + Math.random() * .5; rock.rotation.set(Math.random(), Math.random(), Math.random()); rock.castShadow = rock.receiveShadow = true; this.root.add(rock);
    }
    // Fine grass is instanced geometry rather than a flat green texture alone.
    const grassGeo = new THREE.ConeGeometry(.045, .52, 4); grassGeo.translate(0, .21, 0);
    const grass = new THREE.InstancedMesh(grassGeo, new THREE.MeshStandardMaterial({ color: 0x627346, roughness: 1 }), 6800);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 6800; i++) {
      const gx = (Math.random() - .5) * 170, gz = (Math.random() - .5) * 160;
      if (inLandmark(gx, gz)) { i--; continue; }
      dummy.position.set(gx, 0, gz);
      dummy.rotation.y = Math.random() * Math.PI; const s = .5 + Math.random(); dummy.scale.set(s, s, s); dummy.updateMatrix(); grass.setMatrixAt(i, dummy.matrix);
    }
    grass.receiveShadow = false; this.root.add(grass);
  }

  // New outer districts make the enlarged battlefield feel like a lived-in kingdom.
  // Landmarks stay beyond the four capture circles so the existing match layout is untouched.
  private createLandmarks(materials: MaterialLibrary) {
    const stone = new THREE.MeshStandardMaterial({ color: 0x77796f, roughness: .96, flatShading: true });
    const paleStone = new THREE.MeshStandardMaterial({ color: 0xb5ad98, roughness: .92, flatShading: true });
    const plaster = new THREE.MeshStandardMaterial({ color: 0xc1b596, roughness: .94, flatShading: true });
    const darkWood = materials.wood;
    const roofMats = [materials.redCloth, materials.blueCloth];

    const house = (x: number, z: number, scale: number, roofIndex: number) => {
      const group = new THREE.Group(); group.position.set(x, 0, z); group.scale.setScalar(scale); this.root.add(group);
      const base = new THREE.Mesh(new THREE.BoxGeometry(7, 4.2, 6), plaster); base.position.y = 2.1; base.castShadow = base.receiveShadow = true; group.add(base);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(5.2, 3.2, 4), roofMats[roofIndex]); roof.position.y = 5.55; roof.rotation.y = Math.PI / 4; roof.castShadow = true; group.add(roof);
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.05, 2.25, .16), darkWood); door.position.set(0, 1.12, 3.08); group.add(door);
      for (const wx of [-2.15, 2.15]) {
        const window = new THREE.Mesh(new THREE.BoxGeometry(.85, .95, .12), materials.darkSteel); window.position.set(wx, 2.65, 3.08); group.add(window);
        const cross = new THREE.Mesh(new THREE.BoxGeometry(.08, 1.02, .16), paleStone); cross.position.set(wx, 2.65, 3.16); group.add(cross);
      }
      this.colliders.push({ type: "box", minX: x - 3.8 * scale, maxX: x + 3.8 * scale, minZ: z - 3.3 * scale, maxZ: z + 3.3 * scale });
      const chimney = new THREE.Mesh(new THREE.BoxGeometry(.8, 2.1, .8), stone); chimney.position.set(2.4, 5.1, -1.2); chimney.castShadow = true; group.add(chimney);
    };

    // West: a small timber-and-stone hamlet with a market square.
    for (const [x, z, scale, roof] of [[-53, 12, 1.0, 0], [-64, 19, .82, 1], [-43, 23, .76, 0], [-67, 4, .72, 1]] as number[][]) house(x, z, scale, roof);
    const market = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.5, .28, 8), paleStone); market.position.set(-54, .14, 29); market.castShadow = true; this.root.add(market);
    const well = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.2, 1.15, 12), stone); well.position.set(-54, .72, 29); well.castShadow = true; this.root.add(well);
    const wellRoof = new THREE.Mesh(new THREE.ConeGeometry(1.7, 1.2, 4), roofMats[0]); wellRoof.position.set(-54, 2.05, 29); wellRoof.rotation.y = Math.PI / 4; this.root.add(wellRoof);

    // East: a tall watchtower, gatehouse and broken curtain wall.
    const tower = (x: number, z: number, height: number) => {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 3.1, height, 12), paleStone); shaft.position.set(x, height / 2, z); shaft.castShadow = shaft.receiveShadow = true; this.root.add(shaft);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(3.5, 3.8, 8), roofMats[1]); roof.position.set(x, height + 1.7, z); roof.castShadow = true; this.root.add(roof);
      const balcony = new THREE.Mesh(new THREE.CylinderGeometry(3.15, 3.15, .35, 12), darkWood); balcony.position.set(x, height * .62, z); this.root.add(balcony);
      this.colliders.push({ type: "circle", x, z, r: 2.8 });
    };
    tower(54, -8, 12);
    tower(67, -29, 8);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(19, 4.2, 1.1), stone); wall.position.set(58, 2.1, 8); wall.castShadow = wall.receiveShadow = true; this.root.add(wall);
    this.colliders.push({ type: "box", minX: 48.5, maxX: 67.5, minZ: 7.3, maxZ: 8.7 });

    // South: a ruined abbey with a nave, pillars and a small bell gable.
    const abbey = new THREE.Group(); abbey.position.set(0, 0, 65); this.root.add(abbey);
    const nave = new THREE.Mesh(new THREE.BoxGeometry(19, 1.1, 11), paleStone); nave.position.set(0, .55, 0); nave.castShadow = true; abbey.add(nave);
    for (const x of [-8, -4, 4, 8]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(.55, .7, 7, 10), stone); pillar.position.set(x, 3.5, -4.5); pillar.castShadow = true; abbey.add(pillar);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.7, .55, 1.7), paleStone); cap.position.set(x, 7.1, -4.5); abbey.add(cap);
    }
    const gable = new THREE.Mesh(new THREE.ConeGeometry(5.5, 5, 4), roofMats[0]); gable.position.set(0, 4.2, -4.8); gable.rotation.y = Math.PI / 4; gable.castShadow = true; abbey.add(gable);
    this.colliders.push({ type: "box", minX: -10, maxX: 10, minZ: 59, maxZ: 71 });

    // North: a broken aqueduct crossing the old road, with several sculpted arches.
    for (let i = 0; i < 5; i++) {
      const x = -22 + i * 11;
      const pier = new THREE.Mesh(new THREE.BoxGeometry(1.8, 8, 2), stone); pier.position.set(x, 4, -62); pier.castShadow = true; this.root.add(pier);
      const span = new THREE.Mesh(new THREE.BoxGeometry(10.5, 1.5, 2.2), paleStone); span.position.set(x + 5.5, 7.1, -62); span.castShadow = true; this.root.add(span);
      this.colliders.push({ type: "box", minX: x - .9, maxX: x + .9, minZ: -63, maxZ: -61 });
    }
    // A broad stone bridge gives the eastern route a clear landmark.
    const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(18, .8, 7), paleStone); bridgeDeck.position.set(48, .6, 34); bridgeDeck.castShadow = bridgeDeck.receiveShadow = true; this.root.add(bridgeDeck);
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(18, 1.1, .35), stone); rail.position.set(48, 1.35, 34 + side * 3.2); rail.castShadow = true; this.root.add(rail);
    }
    this.colliders.push({ type: "box", minX: 39, maxX: 57, minZ: 30.5, maxZ: 37.5 });
  }

  private createCapturePoints(materials: MaterialLibrary) {
    const definitions = [
      ["A", "Ruines de l’ouest", -23, 8], ["B", "Croisée du Lys", 0, 4], ["C", "Guérite de l’est", 23, 8], ["D", "Porte du château", 0, -21],
    ] as const;
    for (const [id, name, x, z] of definitions) {
      const group = new THREE.Group(); group.position.set(x, 0, z); this.root.add(group);
      const ring = new THREE.Mesh(new THREE.RingGeometry(3.75, 4.02, 96), new THREE.MeshBasicMaterial({ color: 0xb5b5ad, transparent: true, opacity: .65, side: THREE.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = .045; group.add(ring);
      const inner = new THREE.Mesh(new THREE.RingGeometry(3.5, 3.55, 96), new THREE.MeshBasicMaterial({ color: 0xd2c49b, transparent: true, opacity: .22, side: THREE.DoubleSide, depthWrite: false })); inner.rotation.x = -Math.PI / 2; inner.position.y = .04; group.add(inner);
      const progressRing = new THREE.Mesh(new THREE.RingGeometry(3.57, 3.7, 96, 1, -Math.PI / 2, .001), new THREE.MeshBasicMaterial({ color: 0x69b1ed, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
      progressRing.rotation.x = -Math.PI / 2; progressRing.position.y = .052; group.add(progressRing);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(3.85, 3.85, 5, 64, 1, true), new THREE.MeshBasicMaterial({ color: 0xb5b5ad, transparent: true, opacity: .025, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })); beam.position.y = 2.5; group.add(beam);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(.055, .09, 4.8, 10), materials.darkSteel); pole.position.set(0, 2.4, 0); pole.castShadow = true; group.add(pole);
      const flagMaterial = (materials.blueCloth.clone()); flagMaterial.color.set(0xaaa99d);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 1.55, 12, 10), flagMaterial); flag.position.set(.82, 3.75, 0); flag.castShadow = true; group.add(flag);
      this.flags.push({ mesh: flag, base: new Float32Array(flag.geometry.attributes.position.array), phase: Math.random() * 5 });
      const labelMaterial = letterSprite(id); const label = new THREE.Sprite(labelMaterial); label.position.set(0, 5.25, 0); label.scale.set(.85, .85, 1); group.add(label);
      this.points.push({ id, name, position: new THREE.Vector3(x, 0, z), radius: 4, group, ring, beam, progressRing, lastArc: -999, flagMaterial, labelMaterial });
      // Stone perimeter and supply cart details.
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * Math.PI * 2;
        const stone = new THREE.Mesh(new THREE.BoxGeometry(.5, .18, .28), materials.darkSteel); stone.position.set(Math.sin(a) * 3.85, .09, Math.cos(a) * 3.85); stone.rotation.y = a; group.add(stone);
      }
    }
  }

  private createClouds() {
    const canvas = document.createElement("canvas"); canvas.width = canvas.height = 256; const ctx = canvas.getContext("2d")!;
    for (let i = 0; i < 20; i++) {
      const x = 50 + Math.random() * 156, y = 80 + Math.random() * 90, r = 25 + Math.random() * 40;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, "rgba(255,250,232,.5)"); g.addColorStop(1, "rgba(255,250,232,0)"); ctx.fillStyle = g; ctx.fillRect(x-r,y-r,r*2,r*2);
    }
    const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace;
    for (let i = 0; i < 18; i++) {
      const cloud = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, opacity: .45, depthWrite: false }));
      cloud.position.set((Math.random() - .5) * 300, 45 + Math.random() * 40, (Math.random() - .5) * 300); cloud.scale.set(45 + Math.random() * 45, 18 + Math.random() * 15, 1); this.cloudGroup.add(cloud);
    }
    this.scene.add(this.cloudGroup);
  }

  setPointState(index: number, owner: Team | "neutral", contested: boolean, active: boolean, progress: number) {
    const point = this.points[index];
    if (Math.abs(point.lastArc - progress) > 1.2) {
      point.lastArc = progress;
      point.progressRing.geometry.dispose();
      point.progressRing.geometry = new THREE.RingGeometry(3.57, 3.7, 96, 1, -Math.PI / 2, Math.max(.001, Math.abs(progress) / 100 * Math.PI * 2));
    }
    point.progressRing.material.color.set(progress >= 0 ? 0x69b1ed : 0xdf6659);
    point.progressRing.material.opacity = active && Math.abs(progress) > 1 ? .82 : 0;
    const color = owner === "blue" ? 0x4a9eff : owner === "red" ? 0xe04e45 : 0xb8b5a7;
    point.ring.material.color.set(contested ? 0xf0b74d : color);
    point.ring.material.opacity = active ? (contested ? .95 : .7) : .16;
    point.beam.material.color.set(color); point.beam.material.opacity = active && owner !== "neutral" ? .035 : .008;
    point.flagMaterial.color.set(owner === "blue" ? 0x7ba6d8 : owner === "red" ? 0xd57a72 : 0xaaa99d);
    point.group.visible = true;
  }

  update(time: number, dt: number) {
    this.waterMap.offset.x = time * .003; this.waterMap.offset.y = time * .006;
    this.cloudGroup.rotation.y += dt * .0015;
    for (const flag of this.flags) {
      const pos = flag.mesh.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = flag.base[i * 3], y = flag.base[i * 3 + 1];
        pos.setZ(i, Math.sin(time * 3.1 + x * 4.5 + y * 1.4 + flag.phase) * .09 * (x + .78));
      }
      pos.needsUpdate = true; flag.mesh.geometry.computeVertexNormals();
    }
    for (let i = 0; i < this.flames.length; i++) {
      const flame = this.flames[i]; flame.scale.set(1 + Math.sin(time * 13 + i) * .12, 1 + Math.sin(time * 17 + i * 2) * .18, 1); flame.rotation.y += dt * 2;
    }
    for (let i = 0; i < this.points.length; i++) this.points[i].ring.rotation.z = time * .08 * (i % 2 ? 1 : -1);
  }
}
