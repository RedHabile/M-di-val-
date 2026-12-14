import * as THREE from "three";
import type { MaterialLibrary } from "./materials";
import type { Team, UnitKind, WeaponId } from "./types";

export interface BowRig { group: THREE.Group; nock: THREE.Group; arrow: THREE.Group; top: THREE.Mesh; bottom: THREE.Mesh }

export interface KnightRig {
  root: THREE.Group;
  visual: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftElbow: THREE.Group;
  rightElbow: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  rightHand: THREE.Group;
  weapon: THREE.Group;
  shield?: THREE.Group;
  bow?: BowRig;
  cape?: THREE.Mesh;
  labelAnchor: THREE.Group;
}

interface KnightOptions {
  team: Team;
  kind: UnitKind;
  weapon?: WeaponId;
  materials: MaterialLibrary;
}

const rivetGeometry = new THREE.SphereGeometry(.014, 8, 6);

function mesh(parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, position?: [number, number, number], scale?: [number, number, number]) {
  const item = new THREE.Mesh(geometry, material);
  if (position) item.position.set(...position);
  if (scale) item.scale.set(...scale);
  item.castShadow = true;
  item.receiveShadow = true;
  parent.add(item);
  return item;
}

function rivet(parent: THREE.Object3D, material: THREE.Material, x: number, y: number, z: number, scale = 1) {
  const r = mesh(parent, rivetGeometry, material, [x, y, z], [scale, scale, scale]);
  r.castShadow = false;
  return r;
}

function cylinderBetween(parent: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, radius: number, material: THREE.Material, segments = 12) {
  const delta = new THREE.Vector3().subVectors(b, a);
  const item = mesh(parent, new THREE.CylinderGeometry(radius, radius, delta.length(), segments), material);
  item.position.copy(a).add(b).multiplyScalar(.5);
  item.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
  return item;
}

function plate(parent: THREE.Object3D, material: THREE.Material, radius: number, length: number, pos: [number, number, number], scale: [number, number, number] = [1, 1, 1]) {
  return mesh(parent, new THREE.CapsuleGeometry(radius, length, 6, 16), material, pos, scale);
}

function createVisor(material: THREE.Material) {
  const shape = new THREE.Shape();
  shape.moveTo(-.175, .115);
  shape.lineTo(-.16, -.17);
  shape.quadraticCurveTo(-.09, -.29, 0, -.32);
  shape.quadraticCurveTo(.09, -.29, .16, -.17);
  shape.lineTo(.175, .115);
  shape.quadraticCurveTo(0, .155, -.175, .115);
  const eye = new THREE.Path();
  eye.moveTo(-.145, .045); eye.lineTo(.145, .045); eye.lineTo(.14, .092); eye.lineTo(-.14, .092); eye.closePath();
  shape.holes.push(eye);
  for (const side of [-1, 1]) {
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 3; col++) {
        const hole = new THREE.Path();
        const x = side * (.045 + col * .038 + (row % 2) * .012);
        const y = -.025 - row * .046;
        hole.absarc(x, y, row === 3 ? .009 : .011, 0, Math.PI * 2, true);
        shape.holes.push(hole);
      }
    }
  }
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: .026, bevelEnabled: true, bevelSize: .006, bevelThickness: .005, bevelSegments: 2, curveSegments: 8 });
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, material);
}

function bladeGeometry(length: number, width: number, wavy = false) {
  const sections = wavy ? 22 : 8;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= sections; i++) {
    const t = i / sections;
    const taper = t > .82 ? Math.max(0, (1 - t) / .18) : 1 - t * .17;
    const wave = wavy ? Math.sin(t * Math.PI * 8) * width * .13 * (1 - t) : 0;
    const w = width * taper;
    const y = -.1 - t * length;
    const thick = .018 * taper;
    positions.push(wave - w / 2, y, 0, wave, y, thick, wave + w / 2, y, 0, wave, y, -thick);
  }
  for (let i = 0; i < sections; i++) {
    for (let j = 0; j < 4; j++) {
      const a = i * 4 + j, b = i * 4 + (j + 1) % 4, c = (i + 1) * 4 + (j + 1) % 4, d = (i + 1) * 4 + j;
      indices.push(a, d, b, b, d, c);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createSword(materials: MaterialLibrary, weapon: WeaponId = "arming", great = false) {
  const group = new THREE.Group();
  const length = great ? 1.34 : weapon === "arming" ? .91 : weapon === "longsword" ? 1.08 : 1.13;
  const blade = mesh(group, bladeGeometry(length, great ? .115 : .083, weapon === "flamberge"), materials.blade);
  blade.castShadow = true;
  // Dark recessed fuller and polished central ridge.
  const fuller = mesh(group, new THREE.BoxGeometry(.014, length * .73, .003), materials.darkSteel, [0, -.17 - length * .39, .019]);
  fuller.castShadow = false;
  const guardLength = great ? .67 : .48;
  const guard = mesh(group, new THREE.CylinderGeometry(.021, .032, guardLength, 12), materials.gold, [0, -.072, 0]);
  guard.rotation.z = Math.PI / 2;
  for (const side of [-1, 1]) {
    const tip = mesh(group, new THREE.ConeGeometry(.045, .1, 8), materials.gold, [side * guardLength * .52, -.072, 0]);
    tip.rotation.z = -side * Math.PI / 2;
    const quillon = mesh(group, new THREE.ConeGeometry(.027, .12, 8), materials.gold, [side * guardLength * .38, -.045, 0]);
    quillon.rotation.z = side * .35;
  }
  const gripLength = great ? .35 : .23;
  mesh(group, new THREE.CylinderGeometry(.029, .026, gripLength, 14), materials.leather, [0, .055 + gripLength / 2, 0]);
  for (let i = 0; i < (great ? 10 : 7); i++) {
    const wrap = mesh(group, new THREE.TorusGeometry(.03, .004, 5, 12), materials.gold, [0, .06 + i * gripLength / (great ? 10 : 7), 0]);
    wrap.rotation.x = Math.PI / 2;
    wrap.castShadow = false;
  }
  mesh(group, new THREE.SphereGeometry(.052, 16, 12), materials.gold, [0, .075 + gripLength, 0], [.8, 1.2, .8]);
  const gem = mesh(group, new THREE.OctahedronGeometry(.026), materials.brightSteel, [0, .078 + gripLength, .043]);
  gem.castShadow = false;
  return group;
}

function createAxe(materials: MaterialLibrary) {
  const group = new THREE.Group();
  mesh(group, new THREE.CylinderGeometry(.025, .032, 1.16, 12), materials.wood, [0, -.43, 0]);
  for (let i = 0; i < 8; i++) {
    const wrap = mesh(group, new THREE.TorusGeometry(.032, .004, 5, 10), materials.leather, [0, -.02 - i * .04, 0]);
    wrap.rotation.x = Math.PI / 2;
  }
  const shape = new THREE.Shape();
  shape.moveTo(0, 0); shape.bezierCurveTo(.18, .02, .3, .12, .32, .28); shape.lineTo(.17, .22); shape.lineTo(.04, .13); shape.lineTo(0, .18); shape.closePath();
  const blade = mesh(group, new THREE.ExtrudeGeometry(shape, { depth: .035, bevelEnabled: true, bevelSize: .008, bevelThickness: .008, bevelSegments: 2 }), materials.blade, [0, -.94, -.018]);
  blade.rotation.y = Math.PI;
  const mirror = blade.clone(); mirror.scale.x = -1; mirror.rotation.y = 0; group.add(mirror);
  mesh(group, new THREE.CylinderGeometry(.055, .055, .12, 12), materials.darkSteel, [0, -.89, 0]);
  return group;
}

function createSpear(materials: MaterialLibrary) {
  const group = new THREE.Group();
  mesh(group, new THREE.CylinderGeometry(.018, .023, 2.25, 10), materials.wood, [0, -.63, 0]);
  const tip = mesh(group, new THREE.ConeGeometry(.055, .31, 4), materials.blade, [0, -1.91, 0]);
  tip.rotation.y = Math.PI / 4;
  mesh(group, new THREE.CylinderGeometry(.035, .025, .16, 10), materials.darkSteel, [0, -1.68, 0]);
  for (let i = 0; i < 7; i++) {
    const band = mesh(group, new THREE.TorusGeometry(.024, .004, 5, 10), materials.leather, [0, -.1 - i * .035, 0]);
    band.rotation.x = Math.PI / 2;
  }
  return group;
}

const _up = new THREE.Vector3(0, 1, 0), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3();
const lerp = THREE.MathUtils.lerp;

function createBow(materials: MaterialLibrary, team: Team): BowRig {
  const group = new THREE.Group();
  const limb = new THREE.CatmullRomCurve3([new THREE.Vector3(0, .82, -.13), new THREE.Vector3(0, .42, .09), new THREE.Vector3(0, 0, .15), new THREE.Vector3(0, -.42, .09), new THREE.Vector3(0, -.82, -.13)]);
  mesh(group, new THREE.TubeGeometry(limb, 32, .021, 8), materials.wood);
  mesh(group, new THREE.CylinderGeometry(.03, .03, .17, 10), materials.leather, [0, 0, .15]);
  for (const y of [.82, -.82]) mesh(group, new THREE.SphereGeometry(.026, 8, 6), materials.gold, [0, y, -.13]);
  const stringMaterial = new THREE.MeshBasicMaterial({ color: 0xe9e0c6 });
  const unit = new THREE.CylinderGeometry(.0035, .0035, 1, 4);
  const top = new THREE.Mesh(unit, stringMaterial), bottom = new THREE.Mesh(unit, stringMaterial);
  group.add(top, bottom);
  const nock = new THREE.Group(); nock.position.set(0, 0, -.13); group.add(nock);
  const arrow = new THREE.Group(); nock.add(arrow);
  mesh(arrow, new THREE.CylinderGeometry(.007, .007, .78, 6), materials.wood, [0, 0, .39]).rotation.x = Math.PI / 2;
  mesh(arrow, new THREE.ConeGeometry(.02, .09, 4), materials.blade, [0, 0, .82]).rotation.x = Math.PI / 2;
  for (const side of [-1, 1]) mesh(arrow, new THREE.PlaneGeometry(.05, .12), team === "blue" ? materials.blueCloth : materials.redCloth, [0, side * .02, .08]).rotation.y = Math.PI / 2;
  return { group, nock, arrow, top, bottom };
}

// Stretches the string through the nock point: draw = 0 (rest) to 1 (fully drawn).
function setBowString(bow: BowRig, draw: number) {
  bow.nock.position.z = -.13 - draw * .38;
  for (const [part, y] of [[bow.top, .82], [bow.bottom, -.82]] as const) {
    _a.set(0, y, -.13); _b.copy(bow.nock.position); _d.subVectors(_b, _a);
    part.scale.set(1, _d.length(), 1); part.position.copy(_a).add(_b).multiplyScalar(.5);
    part.quaternion.setFromUnitVectors(_up, _d.normalize());
  }
}

function shieldShape(scale = 1) {
  const s = new THREE.Shape();
  s.moveTo(-.32 * scale, .38 * scale);
  s.quadraticCurveTo(0, .43 * scale, .32 * scale, .38 * scale);
  s.lineTo(.295 * scale, -.13 * scale);
  s.bezierCurveTo(.27 * scale, -.36 * scale, .13 * scale, -.49 * scale, 0, -.56 * scale);
  s.bezierCurveTo(-.13 * scale, -.49 * scale, -.27 * scale, -.36 * scale, -.295 * scale, -.13 * scale);
  s.closePath();
  return s;
}

function normalizeShapeUV(geometry: THREE.BufferGeometry) {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const size = new THREE.Vector3(); box.getSize(size);
  const pos = geometry.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getX(i) - box.min.x) / size.x;
    uv[i * 2 + 1] = (pos.getY(i) - box.min.y) / size.y;
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

function createShield(materials: MaterialLibrary, team: Team, heavy = false) {
  const group = new THREE.Group();
  const scale = heavy ? 1.15 : 1;
  const back = mesh(group, new THREE.ExtrudeGeometry(shieldShape(scale), { depth: .045, bevelEnabled: true, bevelSize: .018, bevelThickness: .014, bevelSegments: 3, curveSegments: 16 }), materials.darkSteel, [0, 0, -.03]);
  back.castShadow = true;
  const frontGeometry = new THREE.ShapeGeometry(shieldShape(scale * .91), 24);
  normalizeShapeUV(frontGeometry);
  mesh(group, frontGeometry, team === "blue" ? materials.blueShield : materials.redShield, [0, 0, .037]);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const x = Math.sin(a) * .27 * scale;
    const y = Math.cos(a) * .34 * scale - .055;
    if (y < -.38 && Math.abs(x) > .15) continue;
    rivet(group, materials.brightSteel, x, y, .055, 1.25);
  }
  // Rear enarmes and hand grip remain visible from the third-person camera.
  for (const y of [-.12, .16]) {
    const strap = mesh(group, new THREE.TorusGeometry(.09, .018, 8, 18, Math.PI), materials.leather, [0, y, -.065]);
    strap.rotation.z = Math.PI / 2;
  }
  return group;
}

function createCape(material: THREE.Material, large = false) {
  const geometry = new THREE.PlaneGeometry(large ? .76 : .62, large ? 1.2 : .92, 12, 16);
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    p.setZ(i, Math.sin(x * 36) * .025 + Math.pow((.5 - y), 2) * .035);
    p.setX(i, x * (1 + (.5 - y) * .14));
  }
  geometry.computeVertexNormals();
  const cape = new THREE.Mesh(geometry, material);
  cape.castShadow = true;
  return cape;
}

function addLily(parent: THREE.Object3D, material: THREE.Material, z: number) {
  const lily = new THREE.Shape();
  lily.moveTo(0, .075); lily.bezierCurveTo(-.025, .035, -.025, .005, -.012, -.015);
  lily.lineTo(-.04, -.055); lily.lineTo(-.015, -.042); lily.lineTo(0, -.09); lily.lineTo(.015, -.042); lily.lineTo(.04, -.055); lily.lineTo(.012, -.015);
  lily.bezierCurveTo(.025, .005, .025, .035, 0, .075);
  const emblem = mesh(parent, new THREE.ExtrudeGeometry(lily, { depth: .006, bevelEnabled: true, bevelSize: .003, bevelThickness: .003, bevelSegments: 1 }), material, [0, .34, z]);
  emblem.castShadow = false;
}

export function createKnight(options: KnightOptions): KnightRig {
  const { team, kind, materials } = options;
  const boss = kind === "boss";
  const guardian = kind === "guardian";
  const bowman = kind === "archer" || (kind === "player" && options.weapon === "bow");
  const steel = boss || kind === "raider" ? materials.darkSteel : materials.steel;
  const cloth = team === "blue" ? materials.blueCloth : materials.redCloth;
  const root = new THREE.Group();
  const visual = new THREE.Group(); root.add(visual);
  if (boss) visual.scale.setScalar(1.22);
  if (guardian) visual.scale.set(1.08, 1.04, 1.08);

  const hips = new THREE.Group(); hips.position.y = .88; visual.add(hips);
  mesh(hips, new THREE.SphereGeometry(.23, 24, 16), materials.black, [0, 0, 0], [1.12, .72, .78]);
  const mailSkirt = mesh(hips, new THREE.CylinderGeometry(.245, .31, .38, 28, 5, true), materials.mail, [0, -.17, 0]);
  mailSkirt.material.side = THREE.DoubleSide;

  const torso = new THREE.Group(); torso.position.y = 1.05; visual.add(torso);
  mesh(torso, new THREE.SphereGeometry(.32, 32, 24), steel, [0, .29, 0], [1.07, 1.04, .69]);
  // Angular breastplate keel and lower overlapping fauld.
  const keel = mesh(torso, new THREE.ConeGeometry(.075, .54, 4), materials.brightSteel, [0, .28, .205], [.52, 1, .32]);
  keel.rotation.y = Math.PI / 4;
  for (let i = 0; i < 3; i++) {
    const band = mesh(torso, new THREE.CylinderGeometry(.29 + i * .018, .3 + i * .018, .09, 28, 1, true), steel, [0, .015 - i * .075, 0], [1, 1, .72]);
    band.material.side = THREE.DoubleSide;
  }
  addLily(torso, materials.brightSteel, .231);
  // Collar / gorget.
  const gorget = mesh(torso, new THREE.TorusGeometry(.17, .035, 10, 32), materials.brightSteel, [0, .575, 0], [1.15, 1, .85]);
  gorget.rotation.x = Math.PI / 2;
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2;
    rivet(torso, materials.brightSteel, Math.sin(a) * .185, .565, Math.cos(a) * .145, .9);
  }
  const coif = mesh(torso, new THREE.CylinderGeometry(.145, .185, .25, 28, 5, true), materials.mail, [0, .64, 0]);
  coif.material.side = THREE.DoubleSide;

  // Belt, buckle, hanging straps and articulated tassets.
  const belt = mesh(torso, new THREE.CylinderGeometry(.302, .302, .095, 32, 1, true), materials.leather, [0, -.11, 0], [1, 1, .76]);
  belt.material.side = THREE.DoubleSide;
  mesh(torso, new THREE.TorusGeometry(.048, .011, 8, 16), materials.gold, [0, -.11, .229], [1, .8, 1]);
  for (const side of [-1, 1]) {
    const strap = mesh(torso, new THREE.BoxGeometry(.055, .38, .018), materials.leather, [side * .12, -.28, .215]);
    strap.rotation.z = side * .28;
    for (let i = 0; i < 3; i++) {
      const tasset = mesh(torso, new THREE.BoxGeometry(.19, .105, .035), steel, [side * .19, -.2 - i * .085, .105]);
      tasset.rotation.z = side * (.12 + i * .035);
      tasset.rotation.x = -.12;
      rivet(tasset, materials.brightSteel, side * .055, .025, .022, .8);
    }
  }
  // Split cloth tabard under the plate skirt.
  for (const side of [-1, 1]) {
    const tabard = mesh(torso, new THREE.PlaneGeometry(.19, .48, 4, 8), cloth, [side * .105, -.36, -.15]);
    tabard.rotation.x = .08;
  }

  const head = new THREE.Group(); head.position.set(0, .81, 0); torso.add(head);
  mesh(head, new THREE.SphereGeometry(.182, 32, 24), materials.black, [0, -.04, 0], [1, 1.15, 1]);
  const skull = mesh(head, new THREE.SphereGeometry(.195, 36, 24, 0, Math.PI * 2, 0, Math.PI * .68), steel, [0, .06, 0], [1, 1.13, 1.04]);
  skull.castShadow = true;
  const visor = createVisor(steel); visor.position.set(0, .015, .205); visor.castShadow = true; head.add(visor);
  mesh(head, new THREE.BoxGeometry(.026, .145, .04), materials.brightSteel, [0, .067, .233]);
  mesh(head, new THREE.BoxGeometry(.265, .073, .014), materials.black, [0, .079, .203]);
  const ridge = mesh(head, new THREE.BoxGeometry(.026, .245, .255), materials.brightSteel, [0, .205, -.015], [1, 1, 1]);
  ridge.rotation.x = -.14;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) rivet(head, materials.brightSteel, side * .17, .08 - i * .065, .07, 1.05);
  }
  // Helmet upgrade: bevor, brow band, cheek flares, gilded rivets and a team-coloured plume.
  mesh(head, new THREE.SphereGeometry(.205, 32, 16, 0, Math.PI * 2, Math.PI * .56, Math.PI * .26), materials.brightSteel, [0, -.045, .02], [1.02, 1.1, 1.08]);
  const brow = mesh(head, new THREE.TorusGeometry(.198, .017, 8, 40), materials.brightSteel, [0, .115, .005], [1, 1.04, 1.02]); brow.rotation.x = Math.PI / 2;
  for (const side of [-1, 1]) {
    const cheek = mesh(head, new THREE.BoxGeometry(.028, .19, .17), steel, [side * .192, -.025, .035]); cheek.rotation.y = side * .22;
    rivet(head, materials.gold, side * .207, .03, .06, 1.2);
  }
  if (!boss) {
    mesh(head, new THREE.CylinderGeometry(.03, .04, .06, 10), materials.gold, [0, .285, .1]);
    for (let i = 0; i < 7; i++) { const u = i / 6; mesh(head, new THREE.SphereGeometry(.05 - u * .012, 10, 8), cloth, [0, .31 + Math.sin(u * Math.PI) * .07 - u * .05, .1 - u * .3], [.55, 1.25, 1.15]); }
  }
  if (boss) {
    for (let i = 0; i < 7; i++) {
      const a = (i / 6 - .5) * Math.PI * .9;
      const spike = mesh(head, new THREE.ConeGeometry(.025, .16 + (i === 3 ? .08 : 0), 6), materials.gold, [Math.sin(a) * .18, .27 + Math.cos(a) * .035, Math.cos(a) * .1]);
      spike.rotation.z = -Math.sin(a) * .45;
    }
  }

  function buildArm(side: number) {
    const shoulder = new THREE.Group(); shoulder.position.set(side * .36, .49, 0); torso.add(shoulder);
    // Dome plus three overlapping pauldron lames.
    mesh(shoulder, new THREE.SphereGeometry(.215, 28, 18, 0, Math.PI * 2, 0, Math.PI * .58), steel, [0, .025, 0], [1.12, .9, 1.06]);
    for (let i = 0; i < 3; i++) {
      const lame = mesh(shoulder, new THREE.CylinderGeometry(.18 - i * .014, .17 - i * .014, .085, 24, 1, true), steel, [side * i * .012, -.12 - i * .064, 0], [1, 1, .9]);
      lame.material.side = THREE.DoubleSide;
      rivet(shoulder, materials.brightSteel, side * .13, -.11 - i * .064, .095, .85);
    }
    const medallion = mesh(shoulder, new THREE.CylinderGeometry(.077, .077, .018, 24), materials.brightSteel, [side * .15, -.03, .155]);
    medallion.rotation.x = Math.PI / 2;
    rivet(medallion, materials.gold, 0, .012, 0, 1.3);
    plate(shoulder, materials.mail, .09, .2, [0, -.25, 0], [1, 1, 1]);
    const elbow = new THREE.Group(); elbow.position.y = -.39; shoulder.add(elbow);
    mesh(elbow, new THREE.SphereGeometry(.105, 20, 14), steel, [0, 0, 0], [1, .85, 1]);
    plate(elbow, steel, .092, .22, [0, -.17, 0], [1, 1, .88]);
    for (let i = 0; i < 2; i++) {
      const band = mesh(elbow, new THREE.TorusGeometry(.094, .012, 7, 20), materials.brightSteel, [0, -.09 - i * .15, 0]);
      band.rotation.x = Math.PI / 2;
    }
    const hand = new THREE.Group(); hand.position.y = -.36; elbow.add(hand);
    mesh(hand, new THREE.BoxGeometry(.14, .12, .12), steel, [0, -.015, 0]);
    for (let f = 0; f < 4; f++) {
      const finger = plate(hand, materials.brightSteel, .018, .07, [-.052 + f * .035, -.08, .035], [1, 1, 1]);
      finger.rotation.x = -.35;
    }
    for (let r = 0; r < 3; r++) rivet(hand, materials.brightSteel, -.04 + r * .04, .015, .065, .8);
    return { shoulder, elbow, hand };
  }
  const left = buildArm(-1), right = buildArm(1);

  function buildLeg(side: number) {
    const leg = new THREE.Group(); leg.position.set(side * .145, -.035, 0); hips.add(leg);
    plate(leg, materials.black, .105, .25, [0, -.21, 0], [1, 1, 1]);
    plate(leg, steel, .117, .23, [0, -.2, .015], [1, 1, .9]);
    const knee = new THREE.Group(); knee.position.y = -.43; leg.add(knee);
    mesh(knee, new THREE.SphereGeometry(.13, 24, 16), steel, [0, 0, .035], [1, .82, 1]);
    const kneeWing = mesh(knee, new THREE.SphereGeometry(.085, 18, 12), materials.brightSteel, [side * .105, .01, 0], [.55, 1, .85]);
    kneeWing.rotation.z = side * .3;
    plate(knee, steel, .096, .27, [0, -.22, 0], [1, 1, .87]);
    for (let i = 0; i < 3; i++) {
      const lame = mesh(knee, new THREE.CylinderGeometry(.103, .097, .055, 20, 1, true), materials.brightSteel, [0, -.32 - i * .043, 0], [1, 1, .9]);
      lame.material.side = THREE.DoubleSide;
    }
    const foot = mesh(knee, new THREE.BoxGeometry(.18, .12, .32), materials.darkSteel, [0, -.46, .075]);
    foot.geometry.computeVertexNormals();
    for (let i = 0; i < 3; i++) {
      const toe = mesh(knee, new THREE.BoxGeometry(.175 - i * .014, .04, .09), steel, [0, -.425, .13 + i * .065]);
      toe.rotation.x = -.08 * i;
    }
    for (const y of [-.14, -.31]) {
      const strap = mesh(knee, new THREE.TorusGeometry(.103, .014, 6, 20), materials.leather, [0, y, 0]);
      strap.rotation.x = Math.PI / 2;
    }
    return { leg, knee };
  }
  const leftLeg = buildLeg(-1), rightLeg = buildLeg(1);

  const weapon = new THREE.Group();
  let bow: BowRig | undefined;
  if (bowman) {
    bow = createBow(materials, team); bow.group.position.z = -.15; weapon.add(bow.group); left.hand.add(weapon); setBowString(bow, 0);
  } else {
    const item = kind === "pikeman" ? createSpear(materials) : kind === "raider" ? createAxe(materials) : createSword(materials, options.weapon, boss);
    // The grip (not the guard) sits inside the fist and the holder pivots on the hand: no more blade through the floor.
    item.position.set(0, kind === "pikeman" ? .2 : kind === "raider" ? .13 : boss ? -.23 : -.17, 0);
    weapon.add(item); right.hand.add(weapon);
  }

  let shield: THREE.Group | undefined;
  if (!bowman && (kind === "player" || kind === "swordsman" || kind === "guardian")) {
    // The shield is strapped to the left hand through an upright holder that follows the arm.
    const body = createShield(materials, team, guardian);
    body.position.set(-.12, .02, .08); body.rotation.set(0, -.25, 0);
    shield = new THREE.Group(); shield.add(body); left.hand.add(shield);
  }

  let cape: THREE.Mesh | undefined;
  if (boss || kind === "player" || kind === "guardian") {
    cape = createCape(cloth, boss);
    cape.position.set(0, boss ? .03 : .08, -.225);
    cape.rotation.x = .08;
    torso.add(cape);
    for (const side of [-1, 1]) rivet(torso, materials.gold, side * .23, .51, -.16, 1.5);
  }

  // Archer quiver and individually visible arrows.
  if (kind === "archer") {
    const quiver = mesh(torso, new THREE.CylinderGeometry(.085, .07, .48, 14), materials.leather, [.22, .23, -.22]);
    quiver.rotation.z = -.2;
    for (let i = 0; i < 6; i++) {
      const arrow = mesh(torso, new THREE.CylinderGeometry(.006, .006, .54, 5), materials.wood, [.17 + (i % 3) * .035, .48 + (i % 2) * .03, -.24 + ((i / 3) | 0) * .035]);
      arrow.rotation.z = -.2;
      mesh(arrow, new THREE.ConeGeometry(.025, .08, 4), cloth, [0, .27, 0]);
    }
  }

  const labelAnchor = new THREE.Group(); labelAnchor.position.y = boss ? 2.75 : 2.25; root.add(labelAnchor);
  return {
    root, visual, torso, head,
    leftArm: left.shoulder, rightArm: right.shoulder,
    leftElbow: left.elbow, rightElbow: right.elbow,
    leftLeg: leftLeg.leg, rightLeg: rightLeg.leg,
    leftKnee: leftLeg.knee, rightKnee: rightLeg.knee,
    rightHand: right.hand, weapon, shield, bow, cape, labelAnchor,
  };
}

export interface KnightAnimation {
  time: number;
  moveSpeed: number;
  attack: string | null;
  attackTime: number;
  attackDuration: number;
  attackSide: -1 | 1;
  blocking: boolean;
  stagger: number;
  dead: boolean;
  deathTime: number;
  kind: UnitKind;
}

export function animateKnight(rig: KnightRig, a: KnightAnimation) {
  const walk = a.time * (6.4 + Math.min(a.moveSpeed, 6) * .5);
  const move = Math.min(1, a.moveSpeed / 3.2), idle = 1 - move;
  const s = Math.sin(walk), c = Math.cos(walk), breathe = Math.sin(a.time * 1.7), sway = Math.sin(a.time * .9);
  const bowman = !!rig.bow;
  // Gait: long strides, knee lift on the swing phase, body bob at mid-stance, hip sway, counter-swinging arms.
  rig.leftLeg.rotation.set(s * .68 * move + sway * .012, 0, 0);
  rig.rightLeg.rotation.set(-s * .68 * move - sway * .012, 0, 0);
  rig.leftKnee.rotation.x = Math.max(0, -s) * 1.05 * move + .05;
  rig.rightKnee.rotation.x = Math.max(0, s) * 1.05 * move + .05;
  rig.visual.position.y = Math.abs(c) * .04 * move + breathe * .005 * idle;
  rig.visual.rotation.set(0, 0, c * .03 * move + sway * .012 * idle);
  rig.torso.rotation.set(.07 * move + breathe * .012, -s * .11 * move, -c * .03 * move);
  rig.head.rotation.set(-.05 * move + Math.sin(a.time * .8) * .018, s * .05 * move + Math.sin(a.time * .53) * .04, 0);
  rig.leftArm.rotation.set(-s * .55 * move, 0, -.09);
  rig.rightArm.rotation.set(s * .5 * move, 0, .09);
  rig.leftElbow.rotation.set(-.16 - Math.max(0, s) * .45 * move, 0, 0);
  rig.rightElbow.rotation.set(-.18 - Math.max(0, -s) * .45 * move, 0, 0);
  // Weapon pitch in world space: 0 = blade down, -PI/2 = forward, -PI = up.
  let phi = a.kind === "pikeman" ? -Math.PI : -2 + s * .06 * move;
  if (rig.shield) { rig.leftArm.rotation.set(-.28 - s * .2 * move, 0, -.14); rig.leftElbow.rotation.set(-.55, 0, 0); }
  if (rig.bow) { rig.leftArm.rotation.set(-1.15, 0, -.12); rig.leftElbow.rotation.x = -.12; rig.rightArm.rotation.set(-.25 + s * .2 * move, 0, .12); rig.bow.arrow.visible = true; setBowString(rig.bow, 0); }
  if (a.blocking) {
    rig.leftArm.rotation.set(-1.38, 0, -.12);
    rig.leftElbow.rotation.set(-.82, 0, .08);
    rig.torso.rotation.set(.16, 0, 0);
    rig.head.rotation.x = -.08;
  }
  if (a.attack) {
    const t = Math.min(1, a.attackTime / Math.max(.01, a.attackDuration));
    const heavy = a.attack === "heavy" || a.attack === "slam";
    if (a.attack === "shoot") {
      const draw = t < .55 ? 1 - Math.pow(1 - t / .55, 2) : Math.max(0, 1 - (t - .55) / .1);
      rig.leftArm.rotation.set(-1.45, 0, -.1); rig.leftElbow.rotation.x = -.08;
      rig.rightArm.rotation.set(-1.2, 0, lerp(.35, .95, draw)); rig.rightElbow.rotation.x = lerp(-.25, -1.9, draw);
      rig.torso.rotation.set(0, -.3, 0);
      if (rig.bow) { setBowString(rig.bow, draw); rig.bow.arrow.visible = t < .56; }
    } else if (a.attack === "thrust") {
      const extend = t < .42 ? t / .42 : 1 - Math.max(0, t - .7) / .3;
      rig.rightArm.rotation.set(-.25 - extend * 1.25, 0, .25); rig.rightElbow.rotation.x = -.4 + extend * .35;
      rig.torso.rotation.y = -.22 + extend * .35;
      if (a.kind === "pikeman") rig.leftArm.rotation.x = -1.1;
      phi = lerp(phi, -1.55, Math.min(1, t / .18) * (1 - Math.max(0, (t - .85) / .15)));
    } else if (heavy) {
      rig.rightArm.rotation.x = t < .46 ? .75 * (t / .46) : .75 - (t - .46) / .54 * 2.25;
      rig.rightArm.rotation.z = .28; rig.rightElbow.rotation.x = -.25;
      rig.torso.rotation.x = t > .46 ? .24 : -.12;
      phi = t < .46 ? lerp(-2, -3.05, t / .46) : lerp(-3.05, -.55, Math.min(1, (t - .46) / .4));
      if (a.kind === "raider" || a.kind === "boss") rig.leftArm.rotation.x = rig.rightArm.rotation.x;
    } else if (t < .38) {
      const windup = t / .38;
      const side = a.attackSide;
      rig.rightArm.rotation.set(-.28 - windup * .42, 0, side * (.12 + windup * 1.02));
      rig.rightElbow.rotation.x = -.18 - windup * .22;
      rig.leftArm.rotation.z = -.16 - side * .08;
      rig.torso.rotation.y = -side * .32 * windup;
      rig.torso.rotation.x = -.06;
      phi = lerp(-2.05, -2.82, windup);
    } else {
      const sweep = Math.min(1, (t - .38) / .4);
      const eased = 1 - Math.pow(1 - sweep, 3);
      const side = a.attackSide;
      rig.rightArm.rotation.set(-.7 - Math.sin(sweep * Math.PI) * .34, 0, side * (1.14 - eased * 2.18));
      rig.rightElbow.rotation.x = -.28 - Math.sin(sweep * Math.PI) * .18;
      rig.leftArm.rotation.z = -.12 + side * .18 * eased;
      rig.torso.rotation.y = -side * .32 + side * .68 * eased;
      rig.torso.rotation.x = .08 + Math.sin(sweep * Math.PI) * .1;
      phi = lerp(-2.82, -.62, eased);
    }
  }
  if (a.stagger > 0) {
    rig.torso.rotation.x = -.18; rig.head.rotation.x = -.22;
    rig.leftArm.rotation.z = -.55; rig.rightArm.rotation.z = .55;
  }
  if (a.dead) {
    const d = Math.min(1, a.deathTime / .75);
    rig.visual.rotation.x = -d * Math.PI * .47; rig.visual.position.y = d * .26;
    rig.leftArm.rotation.z = -1.1 * d; rig.rightArm.rotation.z = 1.1 * d; phi = lerp(phi, -1.35, d);
  }
  const leftPitch = rig.leftArm.rotation.x + rig.leftElbow.rotation.x;
  if (bowman) rig.weapon.rotation.set(-leftPitch, 0, -rig.leftArm.rotation.z * .8);
  else rig.weapon.rotation.set(phi - (rig.rightArm.rotation.x + rig.rightElbow.rotation.x), 0, 0);
  if (rig.shield) {
    rig.shield.rotation.set(
      a.blocking ? .12 : -leftPitch,
      0,
      a.blocking ? -.04 : -rig.leftArm.rotation.z * .8,
    );
    const face = rig.shield.children[0];
    face.position.set(a.blocking ? .12 : -.12, a.blocking ? .1 : .02, a.blocking ? .24 : .08);
    face.rotation.y = a.blocking ? 0 : -.25;
  }
  if (rig.cape) {
    rig.cape.rotation.x = .08 + move * .22 + Math.sin(a.time * 2.3) * .025;
    rig.cape.rotation.z = Math.sin(a.time * 1.4) * .018 + s * .03 * move;
  }
}
