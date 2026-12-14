import * as THREE from "three";
import type { Team } from "./types";

interface EffectItem {
  object: THREE.Object3D;
  velocity: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  spin: THREE.Vector3;
  fade: boolean;
  grow: number;
  blood?: boolean;
}

export class CombatEffects {
  private items: EffectItem[] = [];
  private sparkGeometry = new THREE.OctahedronGeometry(.035, 0);
  private bloodGeometry = new THREE.SphereGeometry(.028, 6, 5);
  private dustGeometry = new THREE.DodecahedronGeometry(.05, 0);
  private materials = new Map<string, THREE.MeshBasicMaterial>();

  constructor(private scene: THREE.Scene) {}

  private material(color: string) {
    if (!this.materials.has(color)) this.materials.set(color, new THREE.MeshBasicMaterial({ color, transparent: true }));
    return this.materials.get(color)!;
  }

  burst(position: THREE.Vector3, color: string, count = 10, speed = 3, type: "spark" | "blood" | "dust" = "spark") {
    const geometry = type === "blood" ? this.bloodGeometry : type === "dust" ? this.dustGeometry : this.sparkGeometry;
    for (let i = 0; i < count; i++) {
      const particle = new THREE.Mesh(geometry, this.material(color));
      particle.position.copy(position);
      particle.scale.setScalar(type === "spark" ? .5 + Math.random() : .7 + Math.random() * 1.5);
      this.scene.add(particle);
      const velocity = new THREE.Vector3((Math.random() - .5) * speed, Math.random() * speed * .8 + .4, (Math.random() - .5) * speed);
      const life = type === "dust" ? .65 + Math.random() * .35 : type === "blood" ? .55 + Math.random() * .5 : .28 + Math.random() * .45;
      this.items.push({ object: particle, velocity, life, maxLife: life, gravity: type === "dust" ? 1.5 : 8, spin: new THREE.Vector3(Math.random() * 8, Math.random() * 8, 0), fade: false, grow: type === "dust" ? 1.5 : 0, blood: type === "blood" });
    }
  }

  private decals: THREE.Mesh[] = [];
  private decalGeometry = new THREE.PlaneGeometry(1, 1);
  private decalMaterial?: THREE.MeshBasicMaterial;

  // Persistent blood stains on the ground (capped, oldest removed first).
  decal(position: THREE.Vector3, size = .45) {
    if (!this.decalMaterial) {
      const canvas = document.createElement("canvas"); canvas.width = canvas.height = 128;
      const ctx = canvas.getContext("2d")!;
      for (let i = 0; i < 9; i++) {
        const x = 64 + (Math.random() - .5) * 52, y = 64 + (Math.random() - .5) * 52, r = 8 + Math.random() * 26;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, "rgba(108,6,9,.92)"); g.addColorStop(.7, "rgba(84,4,8,.8)"); g.addColorStop(1, "rgba(60,2,6,0)");
        ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
      const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace;
      this.decalMaterial = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    }
    const stain = new THREE.Mesh(this.decalGeometry, this.decalMaterial);
    stain.rotation.set(-Math.PI / 2, 0, Math.random() * Math.PI * 2);
    stain.position.set(position.x, .028 + (this.decals.length % 40) * .0006, position.z); stain.scale.setScalar(size * 2.2);
    this.scene.add(stain); this.decals.push(stain);
    if (this.decals.length > 110) this.scene.remove(this.decals.shift()!);
  }

  slash(position: THREE.Vector3, yaw: number, heavy: boolean, team: Team, side: -1 | 1 = 1) {
    const tint = team === "blue" ? 0xc5e5ff : 0xffc2b5;
    const material = new THREE.MeshBasicMaterial({ color: tint, transparent: true, opacity: heavy ? .62 : .48, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    const start = side > 0 ? -.92 : Math.PI - .92;
    const arc = new THREE.Mesh(new THREE.RingGeometry(.72, heavy ? 2.18 : 1.78, 56, 1, start, heavy ? 3.55 : 2.72), material);
    arc.position.copy(position).add(new THREE.Vector3(0, 1.2, 0));
    arc.rotation.y = yaw;
    arc.rotation.z = side * (heavy ? -.52 : .28);
    this.scene.add(arc);
    this.items.push({ object: arc, velocity: new THREE.Vector3(0, .12, 0), life: heavy ? .23 : .19, maxLife: heavy ? .23 : .19, gravity: 0, spin: new THREE.Vector3(0, 0, -side * .9), fade: true, grow: heavy ? .55 : .38 });
    const glint = new THREE.Mesh(new THREE.SphereGeometry(.055, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe6ad, transparent: true, opacity: .9 }));
    glint.position.copy(position).add(new THREE.Vector3(side * .45, 1.25, .65));
    this.scene.add(glint);
    this.items.push({ object: glint, velocity: new THREE.Vector3(side * 1.8, .45, .8), life: .12, maxLife: .12, gravity: 0, spin: new THREE.Vector3(), fade: true, grow: .04 });
  }

  text(position: THREE.Vector3, text: string, color = "#f4e5bd", large = false) {
    const canvas = document.createElement("canvas"); canvas.width = 256; canvas.height = 96;
    const ctx = canvas.getContext("2d")!;
    ctx.font = `bold ${large ? 48 : 38}px Georgia`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.lineWidth = 7; ctx.strokeStyle = "rgba(10,10,8,.85)"; ctx.strokeText(text, 128, 48); ctx.fillStyle = color; ctx.fillText(text, 128, 48);
    const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
    sprite.position.copy(position); sprite.scale.set(large ? 1.65 : 1.2, large ? .62 : .45, 1); this.scene.add(sprite);
    this.items.push({ object: sprite, velocity: new THREE.Vector3((Math.random() - .5) * .15, .85, 0), life: .85, maxLife: .85, gravity: 0, spin: new THREE.Vector3(), fade: true, grow: 0 });
  }

  update(dt: number) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i]; item.life -= dt;
      if (item.life <= 0) {
        this.scene.remove(item.object);
        const material = (item.object as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (item.fade && material && !Array.isArray(material)) {
          if (material instanceof THREE.SpriteMaterial) material.map?.dispose();
          material.dispose();
        }
        if (item.fade && item.object instanceof THREE.Mesh) item.object.geometry.dispose();
        this.items.splice(i, 1); continue;
      }
      item.velocity.y -= item.gravity * dt;
      item.object.position.addScaledVector(item.velocity, dt);
      if (item.blood && item.object.position.y < .04) { if (Math.random() < .4) this.decal(item.object.position, .1 + Math.random() * .18); item.life = 0; }
      item.object.rotation.x += item.spin.x * dt; item.object.rotation.y += item.spin.y * dt;
      if (item.grow) item.object.scale.addScalar(item.grow * dt);
      if (item.fade) {
        const material = (item.object as THREE.Mesh).material as THREE.Material | undefined;
        if (material && "opacity" in material) (material as THREE.MeshBasicMaterial).opacity = Math.max(0, item.life / item.maxLife) * .55;
      }
    }
  }

  clear() {
    for (const item of this.items) this.scene.remove(item.object);
    this.items.length = 0;
    for (const d of this.decals) this.scene.remove(d);
    this.decals.length = 0;
  }
}

export class UnitLabel {
  sprite: THREE.Sprite;
  private canvas: HTMLCanvasElement;
  private texture: THREE.CanvasTexture;
  private lastHealth = -1;

  constructor(name: string, team: Team, kind: string) {
    this.canvas = document.createElement("canvas"); this.canvas.width = 384; this.canvas.height = 96;
    this.texture = new THREE.CanvasTexture(this.canvas); this.texture.colorSpace = THREE.SRGBColorSpace;
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.texture, transparent: true, depthWrite: false, depthTest: true }));
    this.sprite.scale.set(kind === "boss" ? 2.25 : 1.55, kind === "boss" ? .56 : .39, 1);
    this.draw(name, team, 1, 1, kind);
  }

  draw(name: string, team: Team, hp: number, maxHp: number, kind: string) {
    const ctx = this.canvas.getContext("2d")!; ctx.clearRect(0, 0, 384, 96);
    ctx.textAlign = "center"; ctx.font = `${kind === "boss" ? "bold 28" : "bold 23"}px Georgia`;
    ctx.lineWidth = 5; ctx.strokeStyle = "rgba(0,0,0,.85)"; ctx.strokeText(name, 192, 30);
    ctx.fillStyle = kind === "boss" ? "#e5bf6c" : team === "blue" ? "#b8d9fa" : "#f0b1a9"; ctx.fillText(name, 192, 30);
    ctx.fillStyle = "rgba(5,8,10,.82)"; ctx.fillRect(72, 48, 240, 19);
    ctx.fillStyle = team === "blue" ? "#398bd1" : "#b83a35"; ctx.fillRect(75, 51, 234 * Math.max(0, hp / maxHp), 13);
    ctx.strokeStyle = "rgba(220,205,165,.65)"; ctx.lineWidth = 2; ctx.strokeRect(72, 48, 240, 19);
    this.texture.needsUpdate = true;
  }

  update(name: string, team: Team, hp: number, maxHp: number, kind: string) {
    const rounded = Math.ceil(hp);
    if (rounded !== this.lastHealth) { this.lastHealth = rounded; this.draw(name, team, hp, maxHp, kind); }
  }

  dispose() { this.texture.dispose(); (this.sprite.material as THREE.Material).dispose(); }
}
