import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { animateKnight, createKnight, type KnightRig } from "./knight";
import { createMaterials, type MaterialLibrary } from "./materials";
import { Battlefield, MAP_SCALE, type Collider } from "./environment";
import { CombatEffects, UnitLabel } from "./effects";
import { BattleAudio } from "./audio";
import { WEAPONS, type FeedEvent, type GameOptions, type HudSnapshot, type MatchResult, type Team, type UnitKind } from "./types";

type AttackKind = "light" | "heavy" | "thrust" | "shoot" | "slam" | "charge";

interface AttackState {
  kind: AttackKind;
  time: number;
  duration: number;
  activeStart: number;
  activeEnd: number;
  hit: Set<number>;
  fired: boolean;
  effectPlayed: boolean;
  targetId?: number;
  swingSide: -1 | 1;
  telegraph?: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
}

interface Unit {
  id: number;
  name: string;
  team: Team;
  kind: UnitKind;
  rig: KnightRig;
  label: UnitLabel;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  damage: number;
  armor: number;
  speed: number;
  reach: number;
  radius: number;
  yaw: number;
  velocity: THREE.Vector3;
  desired: THREE.Vector3;
  attack: AttackState | null;
  blocking: boolean;
  blockStarted: number;
  blockTimer: number;
  invulnerable: number;
  dodgeTime: number;
  stagger: number;
  dead: boolean;
  deathTime: number;
  respawn: number;
  canRespawn: boolean;
  targetId: number | null;
  goalPoint: number;
  aiThink: number;
  stuckTime: number;
  lastPosition: THREE.Vector3;
  repathTimer: number;
  attackCooldown: number;
  specialCooldown: number;
  strafe: number;
  walkTime: number;
  buffTime: number;
  phase: number;
  summoned: boolean;
  lastDamaged: number;
}

interface CaptureState {
  owner: Team | "neutral";
  progress: number;
  contested: boolean;
  active: boolean;
}

interface Projectile {
  group: THREE.Group;
  velocity: THREE.Vector3;
  team: Team;
  ownerId: number;
  damage: number;
  life: number;
}

interface Callbacks {
  onHud: (hud: HudSnapshot) => void;
  onEnd: (result: MatchResult) => void;
  onFeed: (event: FeedEvent) => void;
  onPauseChange: (paused: boolean) => void;
}

const tempV = new THREE.Vector3();
const tempV2 = new THREE.Vector3();
const clamp = THREE.MathUtils.clamp;
const forwardOf = (yaw: number) => new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
const distance2D = (a: THREE.Vector3, b: THREE.Vector3) => Math.hypot(a.x - b.x, a.z - b.z);
const angleLerp = (a: number, b: number, t: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

const NAMES = {
  blue: ["Sire Roland", "Dame Aélis", "Gauvain", "Osric", "Luc flèche-d’argent", "Baudouin", "Yvaine", "Tancrède"],
  red: ["Rehfeld", "Morcant", "Gros-Jean", "Varka", "Corvus", "Sire Malbosc", "Hagan", "Rognvald"],
};

export class BattleGame {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(58, 1, .06, 600);
  private composer: EffectComposer;
  private sun!: THREE.DirectionalLight;
  private materials: MaterialLibrary;
  private world: Battlefield;
  private effects: CombatEffects;
  private audio = new BattleAudio();
  private units: Unit[] = [];
  private projectiles: Projectile[] = [];
  private captures: CaptureState[] = [];
  private player!: Unit;
  private options?: GameOptions;
  private nextId = 1;
  private feedId = 1;
  private keys = new Set<string>();
  private mobileMove = { x: 0, y: 0 };
  private queued = new Set<"attack" | "heavy" | "dodge" | "special" | "potion" | "lock">();
  private mobileBlock = false;
  private mouseBlock = false;
  private lockedId: number | null = null;
  private camYaw = Math.PI;
  private camPitch = .28;
  private camDistance = 5.4;
  private cameraShake = 0;
  private running = true;
  private paused = false;
  private preview = true;
  private ended = false;
  private elapsed = 0;
  private previewTime = 0;
  private blueScore = 0;
  private redScore = 0;
  private scoreTarget = 800;
  private scoreClock = 0;
  private stage = 0;
  private boss: Unit | null = null;
  private bossSpawned = false;
  private kills = 0;
  private deaths = 0;
  private captureCount = 0;
  private combo = 0;
  private comboTimer = 0;
  private special = 0;
  private potions = 3;
  private teamLives: Record<Team, number> = { blue: 5, red: 5 };
  private hitFlash = 0;
  private hudClock = 0;
  private lastTime = performance.now();
  private animationFrame = 0;
  private resizeObserver: ResizeObserver;
  private lookPointer: number | null = null;
  private lookLast = { x: 0, y: 0 };
  private disposers: (() => void)[] = [];

  constructor(private container: HTMLElement, private callbacks: Callbacks) {
    // Prefer the hardware GPU on every device. "low-power" can make Safari
    // select a weaker rendering path on some iPads and is not a safe default
    // for a real-time 3D scene.
    const touchDevice = navigator.maxTouchPoints > 0;
    const rendererOptions: THREE.WebGLRendererParameters = {
      antialias: !touchDevice,
      powerPreference: "high-performance",
      failIfMajorPerformanceCaveat: false,
      stencil: false,
      depth: true,
    };
    try {
      this.renderer = new THREE.WebGLRenderer(rendererOptions);
    } catch (firstError) {
      // Retry with browser defaults if Safari rejects an optional context hint.
      console.warn("WebGL hardware-preferred initialization failed; retrying with browser defaults.", firstError);
      this.renderer = new THREE.WebGLRenderer({ antialias: false, failIfMajorPerformanceCaveat: false });
    }
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, touchDevice ? 1.25 : 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.cssText = "width:100%;height:100%;display:block;touch-action:none;outline:none";
    this.renderer.domElement.tabIndex = 0;
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(0x81959b);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(room, .04).texture;
    this.scene.environmentIntensity = .85;
    room.dispose(); pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xd3e4ee, 0x6a6448, 1.45); this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffe4bd, 2.65); sun.position.set(-34, 52, 26); sun.castShadow = true; this.sun = sun; this.scene.add(sun.target);
    sun.shadow.mapSize.set(navigator.maxTouchPoints > 0 ? 1024 : 2048, navigator.maxTouchPoints > 0 ? 1024 : 2048); sun.shadow.camera.left = -40; sun.shadow.camera.right = 40; sun.shadow.camera.top = 40; sun.shadow.camera.bottom = -40;
    sun.shadow.camera.near = 1; sun.shadow.camera.far = 140; sun.shadow.bias = -.00012; sun.shadow.normalBias = .035; this.scene.add(sun);
    const rim = new THREE.DirectionalLight(0x88a9c7, .55); rim.position.set(30, 18, -35); this.scene.add(rim);

    this.materials = createMaterials();
    this.world = new Battlefield(this.scene, this.materials);
    this.effects = new CombatEffects(this.scene);

    const target = new THREE.WebGLRenderTarget(1, 1, { samples: navigator.maxTouchPoints > 0 ? 0 : 4 });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // Restrained bloom: only flames and genuine highlights cross this threshold.
    const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), .24, .28, 1.12);
    this.composer.addPass(bloom); this.composer.addPass(new OutputPass());

    this.resizeObserver = new ResizeObserver(() => this.resize()); this.resizeObserver.observe(container); this.resize();
    this.bindInputs();
    this.setupPreview();
    this.animationFrame = requestAnimationFrame(this.loop);
  }

  private bindInputs() {
    const canvas = this.renderer.domElement;
    const keyDown = (event: KeyboardEvent) => {
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) event.preventDefault();
      if (event.code === "Escape") { this.togglePause(); return; }
      if (this.paused || this.preview || this.ended) return;
      this.keys.add(event.code);
      if (event.repeat) return;
      if (event.code === "KeyJ") this.queued.add("attack");
      if (event.code === "KeyK") this.queued.add("heavy");
      if (event.code === "Space") this.queued.add("dodge");
      if (event.code === "KeyR") this.queued.add("special");
      if (event.code === "KeyH" || event.code === "KeyF") this.queued.add("potion");
      if (event.code === "KeyQ") this.queued.add("lock");
    };
    const keyUp = (event: KeyboardEvent) => this.keys.delete(event.code);
    const mouseDown = (event: MouseEvent) => {
      if (this.preview || this.paused || this.ended || this.lookPointer !== null) return;
      if (document.pointerLockElement !== canvas) { canvas.requestPointerLock?.(); return; }
      if (event.button === 0) this.queued.add("attack");
      if (event.button === 1) this.queued.add("heavy");
      if (event.button === 2) this.mouseBlock = true;
    };
    const mouseUp = (event: MouseEvent) => { if (event.button === 2) this.mouseBlock = false; };
    const mouseMove = (event: MouseEvent) => {
      if (document.pointerLockElement === canvas && !this.paused) {
        this.camYaw -= event.movementX * .0024;
        this.camPitch = clamp(this.camPitch + event.movementY * .0018, -.08, .78);
      }
    };
    const pointerDown = (event: PointerEvent) => {
      if (event.pointerType === "touch" && !this.paused && !this.preview) {
        this.lookPointer = event.pointerId; this.lookLast = { x: event.clientX, y: event.clientY }; canvas.setPointerCapture(event.pointerId);
      }
    };
    const pointerMove = (event: PointerEvent) => {
      if (event.pointerId === this.lookPointer) {
        const dx = event.clientX - this.lookLast.x, dy = event.clientY - this.lookLast.y;
        this.camYaw -= dx * .006; this.camPitch = clamp(this.camPitch + dy * .004, -.08, .78);
        this.lookLast = { x: event.clientX, y: event.clientY };
      }
    };
    const pointerUp = (event: PointerEvent) => { if (event.pointerId === this.lookPointer) this.lookPointer = null; };
    const wheel = (event: WheelEvent) => { this.camDistance = clamp(this.camDistance + event.deltaY * .004, 3.5, 7.4); };
    const context = (event: Event) => event.preventDefault();
    const blur = () => { this.keys.clear(); this.mouseBlock = false; this.mobileBlock = false; };
    window.addEventListener("keydown", keyDown); window.addEventListener("keyup", keyUp); window.addEventListener("mouseup", mouseUp);
    window.addEventListener("mousemove", mouseMove); window.addEventListener("blur", blur);
    canvas.addEventListener("mousedown", mouseDown); canvas.addEventListener("pointerdown", pointerDown); canvas.addEventListener("pointermove", pointerMove);
    canvas.addEventListener("pointerup", pointerUp); canvas.addEventListener("pointercancel", pointerUp); canvas.addEventListener("wheel", wheel, { passive: true }); canvas.addEventListener("contextmenu", context);
    this.disposers.push(() => {
      window.removeEventListener("keydown", keyDown); window.removeEventListener("keyup", keyUp); window.removeEventListener("mouseup", mouseUp);
      window.removeEventListener("mousemove", mouseMove); window.removeEventListener("blur", blur);
      canvas.removeEventListener("mousedown", mouseDown); canvas.removeEventListener("pointerdown", pointerDown); canvas.removeEventListener("pointermove", pointerMove);
      canvas.removeEventListener("pointerup", pointerUp); canvas.removeEventListener("pointercancel", pointerUp); canvas.removeEventListener("wheel", wheel); canvas.removeEventListener("contextmenu", context);
    });
  }

  private resize() {
    const width = Math.max(1, this.container.clientWidth), height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height; this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false); this.composer.setSize(width, height);
  }

  private setupPreview() {
    this.preview = true;
    this.player = this.spawnUnit("player", "blue", new THREE.Vector3(0, 0, 5), 0, "Chevalier du Lys");
    const ally = this.spawnUnit("guardian", "blue", new THREE.Vector3(-2.3, 0, 4.2), .18, "Dame Aélis");
    const enemy = this.spawnUnit("swordsman", "red", new THREE.Vector3(2.4, 0, 3.6), -.2, "Sire Malbosc");
    for (const unit of [this.player, ally, enemy]) unit.label.sprite.visible = false;
    this.camera.position.set(4.4, 2.5, 10.2); this.camera.lookAt(0, 1.1, 4.7);
  }

  start(options: GameOptions) {
    this.options = options; this.scoreTarget = options.scoreTarget || 1200; this.preview = false; this.ended = false; this.paused = false;
    this.audio.ensure(); this.resetMatch(); this.audio.play("horn");
    this.feed(options.mode === "conquest" ? `Capturez les bannières et atteignez ${this.scoreTarget} points.` : "Assaut : reprenez A, B, C, D puis terrassez le général.", "gold");
  }

  private resetMatch() {
    for (const unit of this.units) { this.scene.remove(unit.rig.root); unit.label.dispose(); }
    this.units.length = 0;
    for (const p of this.projectiles) this.scene.remove(p.group); this.projectiles.length = 0;
    this.effects.clear(); this.boss = null; this.bossSpawned = false; this.lockedId = null;
    this.elapsed = 0; this.blueScore = 0; this.redScore = 0; this.scoreClock = 0; this.stage = 0;
    this.kills = 0; this.deaths = 0; this.captureCount = 0; this.combo = 0; this.special = 0; this.potions = 3; const reserve = this.options?.teamLives ?? 16; this.teamLives = { blue: reserve, red: reserve }; this.hitFlash = 0;
    this.captures = [0, 1, 2, 3].map(i => ({ owner: i === 3 ? "red" : "neutral", progress: i === 3 ? -100 : 0, contested: false, active: true }));
    const profile = this.options!.profile;
    this.player = this.spawnUnit("player", "blue", this.world.blueSpawn.clone(), Math.PI, "Vous");
    const weapon = WEAPONS[profile.weapon];
    this.player.maxHp += profile.upgrades.vitality * 12; this.player.hp = this.player.maxHp;
    this.player.maxStamina += profile.upgrades.stamina * 10; this.player.stamina = this.player.maxStamina;
    this.player.damage *= weapon.damage * (1 + profile.upgrades.damage * .06);
    this.player.reach += weapon.reach; this.player.armor = Math.min(.42, this.player.armor + profile.upgrades.armor * .03);
    this.camYaw = Math.PI; this.camPitch = .28;
    const teamSize = Math.max(2, Math.min(32, Math.floor(this.options?.teamSize ?? 16)));
    const allyKinds: UnitKind[] = ["swordsman", "swordsman", "guardian", "pikeman", "archer", "raider", "swordsman", "archer"];
    const enemyKinds: UnitKind[] = ["swordsman", "guardian", "raider", "pikeman", "archer", "swordsman", "raider", "archer"];
    // The selected team size includes the player on the blue side.
    for (let i = 0; i < teamSize - 1; i++) {
      const col = i % 5, row = Math.floor(i / 5);
      const x = (col - 2) * 1.65, z = 2.2 + row * 1.8;
      this.spawnUnit(allyKinds[i % allyKinds.length], "blue", this.world.blueSpawn.clone().add(new THREE.Vector3(x, 0, z)), Math.PI, NAMES.blue[i % NAMES.blue.length]);
    }
    for (let i = 0; i < teamSize; i++) {
      const col = i % 5, row = Math.floor(i / 5);
      const x = (col - 2) * 1.65, z = -2.0 - row * 1.8;
      this.spawnUnit(enemyKinds[i % enemyKinds.length], "red", this.world.redSpawn.clone().add(new THREE.Vector3(x, 0, z)), 0, NAMES.red[i % NAMES.red.length]);
    }
    this.updateCaptureVisuals();
  }

  private spawnUnit(kind: UnitKind, team: Team, position: THREE.Vector3, yaw: number, name: string): Unit {
    const profile = this.options?.profile;
    const weapon = kind === "player" && profile ? profile.weapon : "arming";
    const rig = createKnight({ kind, team, weapon, materials: this.materials });
    rig.root.position.copy(position); rig.root.rotation.y = yaw; this.scene.add(rig.root);
    const stats = ({
      player: [180, 100, 25, .12, 4.5, 1.72], swordsman: [118, 90, 20, .13, 3.55, 1.62], guardian: [195, 120, 18, .27, 2.8, 1.55],
      raider: [108, 105, 27, .05, 4.2, 1.78], pikeman: [105, 90, 23, .11, 3.25, 2.65], archer: [82, 90, 19, .03, 3.45, 1.2], boss: [820, 180, 36, .31, 3.05, 2.3],
    } satisfies Record<UnitKind, number[]>)[kind];
    let hp = stats[0], damage = stats[2];
    if (team === "red" && this.options) {
      const mult = this.options.difficulty === "knight" ? .88 : this.options.difficulty === "legend" ? 1.25 : 1;
      hp *= mult; damage *= this.options.difficulty === "knight" ? .85 : this.options.difficulty === "legend" ? 1.22 : 1;
    }
    const label = new UnitLabel(name, team, kind); rig.labelAnchor.add(label.sprite);
    if (kind === "player") label.sprite.visible = false;
    const unit: Unit = {
      id: this.nextId++, name, team, kind, rig, label, hp, maxHp: hp, stamina: stats[1], maxStamina: stats[1], damage, armor: stats[3], speed: stats[4], reach: stats[5], radius: kind === "boss" ? .72 : .43,
      yaw, velocity: new THREE.Vector3(), desired: new THREE.Vector3(), attack: null, blocking: false, blockStarted: -10, blockTimer: 0, invulnerable: 0, dodgeTime: 0, stagger: 0,
      dead: false, deathTime: 0, respawn: 0, canRespawn: kind !== "boss", targetId: null, goalPoint: (Math.random() * 4) | 0, aiThink: Math.random() * .4, stuckTime: 0, lastPosition: position.clone(), repathTimer: 0,
      attackCooldown: Math.random(), specialCooldown: 4, strafe: Math.random() > .5 ? 1 : -1, walkTime: Math.random() * 10, buffTime: 0, phase: 1, summoned: false, lastDamaged: -20,
    };
    this.units.push(unit); return unit;
  }

  setMove(x: number, y: number) { this.mobileMove.x = clamp(x, -1, 1); this.mobileMove.y = clamp(y, -1, 1); }
  setBlock(value: boolean) { this.mobileBlock = value; }
  action(name: "attack" | "heavy" | "dodge" | "special" | "potion" | "lock") { if (!this.paused && !this.preview && !this.ended) this.queued.add(name); }
  setMuted(value: boolean) { this.audio.setMuted(value); }

  togglePause(force?: boolean) {
    if (this.preview || this.ended) return;
    this.paused = force ?? !this.paused; this.keys.clear(); this.mouseBlock = false; this.mobileBlock = false;
    if (this.paused && document.pointerLockElement) document.exitPointerLock();
    this.callbacks.onPauseChange(this.paused);
  }

  private feed(text: string, tone: FeedEvent["tone"] = "neutral") { this.callbacks.onFeed({ id: this.feedId++, text, tone }); }
  private getUnit(id: number | null) { return id == null ? undefined : this.units.find(u => u.id === id); }

  private loop = (now: number) => {
    this.animationFrame = requestAnimationFrame(this.loop);
    const dt = Math.min(.05, Math.max(.001, (now - this.lastTime) / 1000)); this.lastTime = now;
    if (!this.running) return;
    if (this.preview) this.updatePreview(dt);
    else if (!this.paused && !this.ended) this.update(dt);
    else this.world.update(this.elapsed, 0);
    this.composer.render();
  };

  private updatePreview(dt: number) {
    this.previewTime += dt; this.world.update(this.previewTime, dt);
    for (const unit of this.units) {
      unit.walkTime += dt;
      animateKnight(unit.rig, { time: unit.walkTime, moveSpeed: 0, attack: null, attackTime: 0, attackDuration: 0, attackSide: 1, blocking: unit.kind === "guardian", stagger: 0, dead: false, deathTime: 0, kind: unit.kind });
    }
    const angle = .42 + Math.sin(this.previewTime * .09) * .16;
    this.camera.position.set(Math.sin(angle) * 6.3, 2.45 + Math.sin(this.previewTime * .2) * .1, 5 + Math.cos(angle) * 6.3);
    this.camera.lookAt(0, 1.12, 4.75);
  }

  private update(dt: number) {
    this.elapsed += dt; this.world.update(this.elapsed, dt); this.effects.update(dt);
    this.hitFlash = Math.max(0, this.hitFlash - dt * 2.7); this.cameraShake = Math.max(0, this.cameraShake - dt * 2.6);
    if (this.comboTimer > 0) { this.comboTimer -= dt; if (this.comboTimer <= 0) this.combo = 0; }
    if (this.queued.has("lock")) { this.toggleLock(); this.queued.delete("lock"); }
    for (const unit of this.units) {
      this.updateTimers(unit, dt);
      if (unit.dead) { this.updateDead(unit, dt); continue; }
      if (unit.kind === "player") this.updatePlayer(unit, dt); else this.updateAI(unit, dt);
      this.moveUnit(unit, dt);
      this.updateAttack(unit, dt);
      this.animateUnit(unit, dt);
    }
    this.resolveSeparation(); this.updateProjectiles(dt); this.updateCaptures(dt); this.updateCamera(dt);
    this.audio.tick(dt, this.combatIntensity());
    if (this.options?.mode === "conquest" && !this.bossSpawned && (this.blueScore >= 340 || this.elapsed > 165)) this.spawnBoss();
    this.hudClock -= dt; if (this.hudClock <= 0) { this.hudClock = .08; this.emitHud(); }
  }

  private updateTimers(unit: Unit, dt: number) {
    unit.attackCooldown = Math.max(0, unit.attackCooldown - dt); unit.specialCooldown = Math.max(0, unit.specialCooldown - dt);
    unit.invulnerable = Math.max(0, unit.invulnerable - dt); unit.stagger = Math.max(0, unit.stagger - dt); unit.dodgeTime = Math.max(0, unit.dodgeTime - dt);
    unit.buffTime = Math.max(0, unit.buffTime - dt); unit.aiThink -= dt;
    if (unit.blockTimer > 0) { unit.blockTimer -= dt; if (unit.blockTimer <= 0 && unit.kind !== "player") unit.blocking = false; }
    if (!unit.dead && !unit.blocking && !unit.attack && unit.dodgeTime <= 0) unit.stamina = Math.min(unit.maxStamina, unit.stamina + dt * (unit.kind === "boss" ? 28 : 21));
    if (unit.kind === "player" && this.elapsed - unit.lastDamaged > 7 && unit.hp > 0) unit.hp = Math.min(unit.maxHp, unit.hp + dt * 2.4);
  }

  private updatePlayer(unit: Unit, dt: number) {
    let x = this.mobileMove.x, y = this.mobileMove.y;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) x -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) x += 1;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) y += 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) y -= 1;
    const length = Math.hypot(x, y); if (length > 1) { x /= length; y /= length; }
    const forward = forwardOf(this.camYaw), right = new THREE.Vector3(-forward.z, 0, forward.x);
    unit.desired.copy(forward).multiplyScalar(y).addScaledVector(right, x);
    const wantsBlock = this.mobileBlock || this.mouseBlock || this.keys.has("KeyL");
    if (wantsBlock && !unit.attack && unit.stagger <= 0 && unit.dodgeTime <= 0 && unit.stamina > 2) {
      if (!unit.blocking) unit.blockStarted = this.elapsed;
      unit.blocking = true;
    } else if (!wantsBlock || unit.stagger > 0) unit.blocking = false;
    if (this.queued.has("potion")) {
      this.queued.delete("potion");
      if (this.potions > 0 && unit.hp < unit.maxHp && !unit.dead) {
        this.potions--; unit.hp = Math.min(unit.maxHp, unit.hp + 68); this.audio.play("heal");
        this.effects.text(unit.rig.root.position.clone().add(new THREE.Vector3(0, 2.1, 0)), "+68", "#8ed9a1", true); this.feed("Vous utilisez une fiole de guérison.", "blue");
      }
    }
    if (this.queued.has("special")) {
      this.queued.delete("special");
      if (this.special >= 100) {
        this.special = 0; unit.hp = Math.min(unit.maxHp, unit.hp + 30);
        for (const ally of this.units) if (ally.team === "blue" && !ally.dead) ally.buffTime = 9;
        this.audio.play("horn"); this.effects.burst(unit.rig.root.position.clone().add(new THREE.Vector3(0, 1, 0)), "#e9c66d", 30, 5, "spark");
        this.feed("Cri du Lys : les alliés sont inspirés pendant 9 s !", "gold");
      } else this.feed(`Cri de guerre chargé à ${Math.floor(this.special)} %.`, "neutral");
    }
    if (this.queued.has("dodge")) {
      this.queued.delete("dodge");
      if (unit.stamina >= 25 && unit.stagger <= 0 && unit.dodgeTime <= 0) {
        unit.attack = null; unit.blocking = false; unit.stamina -= 25; unit.dodgeTime = .42; unit.invulnerable = .34;
        if (unit.desired.lengthSq() < .05) unit.desired.copy(forwardOf(unit.yaw)).multiplyScalar(-1);
        unit.velocity.copy(unit.desired).normalize().multiplyScalar(9.6);
        this.effects.burst(unit.rig.root.position.clone().add(new THREE.Vector3(0, .15, 0)), "#a79a79", 8, 1.8, "dust");
      }
    }
    if (this.queued.has("heavy")) { this.queued.delete("heavy"); this.startAttack(unit, "heavy"); }
    else if (this.queued.has("attack")) { this.queued.delete("attack"); this.startAttack(unit, "light"); }
    const locked = this.getUnit(this.lockedId);
    if (locked?.dead) this.lockedId = null;
    if ((locked && !locked.dead) || unit.blocking || unit.attack) {
      const target = locked && !locked.dead ? locked : this.closestEnemy(unit, this.options?.profile.weapon === "bow" ? 34 : 8);
      if (target) unit.yaw = angleLerp(unit.yaw, Math.atan2(target.rig.root.position.x - unit.rig.root.position.x, target.rig.root.position.z - unit.rig.root.position.z), 1 - Math.exp(-dt * 13));
    } else if (unit.desired.lengthSq() > .02) unit.yaw = angleLerp(unit.yaw, Math.atan2(unit.desired.x, unit.desired.z), 1 - Math.exp(-dt * 12));
    let speed = unit.speed;
    if (unit.blocking) speed *= .42;
    if (unit.attack) speed *= .18;
    if (unit.stagger > 0) speed = 0;
    const sprint = (this.keys.has("ShiftLeft") || this.keys.has("ShiftRight")) && y > .2 && !unit.blocking && !unit.attack && unit.stamina > 4;
    if (sprint) { speed *= 1.43; unit.stamina = Math.max(0, unit.stamina - dt * 11); }
    if (unit.buffTime > 0) speed *= 1.14;
    if (unit.dodgeTime <= 0) unit.velocity.lerp(unit.desired.clone().multiplyScalar(speed), 1 - Math.exp(-dt * 12));
  }

  private updateAI(unit: Unit, dt: number) {
    if (unit.kind === "boss") { this.updateBoss(unit, dt); return; }

    // Re-evaluate often so a nearby fight is joined immediately rather than
    // waiting for a long decision interval at the capture point.
    unit.repathTimer = Math.max(0, unit.repathTimer - dt);
    const moved = distance2D(unit.rig.root.position, unit.lastPosition);
    if (unit.desired.lengthSq() > .12 && moved < dt * .3 && !unit.attack && unit.stagger <= 0) {
      unit.stuckTime += dt;
    } else {
      unit.stuckTime = Math.max(0, unit.stuckTime - dt * 2.8);
    }
    unit.lastPosition.copy(unit.rig.root.position);
    if (unit.stuckTime > .65 && unit.repathTimer <= 0) {
      unit.stuckTime = 0;
      unit.repathTimer = .55 + Math.random() * .35;
      unit.strafe *= -1;
      const escape = new THREE.Vector3(-unit.desired.z * unit.strafe, 0, unit.desired.x * unit.strafe);
      if (escape.lengthSq() < .01) escape.set(Math.random() - .5, 0, Math.random() - .5);
      unit.velocity.add(escape.normalize().multiplyScalar(2.8));
      unit.targetId = null;
    }

    if (unit.aiThink <= 0) {
      unit.aiThink = .12 + Math.random() * .08;
      const current = this.getUnit(unit.targetId);
      const targetRange = unit.kind === "archer" ? 32 : 38;
      if (!current || current.dead || distance2D(unit.rig.root.position, current.rig.root.position) > targetRange) {
        unit.targetId = this.closestEnemy(unit, targetRange)?.id ?? null;
      }
      if (!unit.targetId) unit.goalPoint = this.choosePoint(unit);
      if (Math.random() < .09) unit.strafe *= -1;
    }

    const target = this.getUnit(unit.targetId);
    unit.desired.set(0, 0, 0);
    if (unit.stagger > 0) {
      unit.velocity.lerp(new THREE.Vector3(), 1 - Math.exp(-dt * 8));
      unit.blocking = false;
      return;
    }

    if (target && !target.dead) {
      const toTarget = tempV.subVectors(target.rig.root.position, unit.rig.root.position);
      toTarget.y = 0;
      const dist = toTarget.length();
      const dir = dist > .001 ? toTarget.multiplyScalar(1 / dist) : new THREE.Vector3(0, 0, 1);
      unit.yaw = angleLerp(unit.yaw, Math.atan2(dir.x, dir.z), 1 - Math.exp(-dt * 10));

      // Defensive reactions are brief. Bots should not form a static shield wall.
      if (target.attack && target.attack.time < target.attack.activeStart && dist < 3.1 && !unit.attack) {
        const canBlock = unit.kind === "swordsman" || unit.kind === "guardian";
        const reaction = this.options?.difficulty === "legend" ? .42 : .22;
        if (canBlock && !unit.blocking && Math.random() < reaction * dt * 5) {
          unit.blocking = true;
          unit.blockStarted = this.elapsed;
          unit.blockTimer = .22 + Math.random() * .2;
        }
      }

      if (unit.kind === "archer") {
        if (dist < 6.5) unit.desired.copy(dir).multiplyScalar(-1);
        else if (dist > 12.5) unit.desired.copy(dir);
        else unit.desired.set(dir.z * unit.strafe, 0, -dir.x * unit.strafe).multiplyScalar(.42);
        if (dist < 25 && unit.attackCooldown <= 0 && !unit.attack) {
          this.startAttack(unit, "shoot", target.id);
        }
      } else {
        const preferred = unit.kind === "pikeman" ? 2.35 : Math.max(1.35, unit.reach * .78);
        // Keep advancing while outside striking distance. Inside it, circle
        // slightly instead of freezing while the attack cooldown is recharging.
        if (dist > preferred + .12) {
          unit.desired.copy(dir);
        } else if (dist < preferred - .65 && unit.kind === "pikeman") {
          unit.desired.copy(dir).multiplyScalar(-.55);
        } else {
          unit.desired.set(dir.z * unit.strafe, 0, -dir.x * unit.strafe).multiplyScalar(.2);
        }

        if (dist <= preferred + .65 && unit.attackCooldown <= 0 && !unit.attack && !unit.blocking) {
          const heavyChance = unit.kind === "raider" ? .34 : unit.kind === "guardian" ? .08 : .16;
          this.startAttack(unit, unit.kind === "pikeman" ? "thrust" : Math.random() < heavyChance ? "heavy" : "light", target.id);
        }
      }
    } else {
      unit.targetId = null;
      unit.blocking = false;
      const pointIndex = this.options?.mode === "siege" ? Math.min(this.stage, 3) : unit.goalPoint;
      const point = this.world.points[pointIndex];
      const to = tempV.subVectors(point.position, unit.rig.root.position);
      to.y = 0;
      const distance = to.length();
      if (distance > Math.max(1.15, point.radius * .25)) {
        unit.desired.copy(to.normalize());
      } else {
        // Keep patrolling the objective instead of standing motionless on it.
        const tangent = new THREE.Vector3(to.z, 0, -to.x);
        if (tangent.lengthSq() < .01) tangent.set(Math.sin(unit.yaw + Math.PI / 2), 0, Math.cos(unit.yaw + Math.PI / 2));
        unit.desired.copy(tangent.normalize()).multiplyScalar(.32);
      }
      if (distance > .1) unit.yaw = angleLerp(unit.yaw, Math.atan2(to.x, to.z), 1 - Math.exp(-dt * 8));
    }

    this.applySteering(unit);
    let speed = unit.speed * (unit.buffTime > 0 ? 1.14 : 1);
    if (unit.blocking) speed *= .58;
    if (unit.attack) speed *= .62;
    if (unit.dodgeTime <= 0) {
      const desiredVelocity = unit.desired.clone().multiplyScalar(speed);
      unit.velocity.lerp(desiredVelocity, 1 - Math.exp(-dt * 10.5));
    }
  }

  private updateBoss(unit: Unit, dt: number) {
    const healthRatio = unit.hp / unit.maxHp;
    const newPhase = healthRatio > .66 ? 1 : healthRatio > .33 ? 2 : 3;
    if (newPhase !== unit.phase) {
      unit.phase = newPhase; unit.stagger = .85; this.cancelAttack(unit); unit.invulnerable = .65;
      this.feed(newPhase === 2 ? "Le général brise sa garde et appelle ses ombres !" : "Dernière phase : le général entre en fureur !", "red");
      this.audio.play("horn"); this.effects.burst(unit.rig.root.position.clone().add(new THREE.Vector3(0, 1.4, 0)), "#d75b42", 35, 6);
      if (newPhase === 2 && !unit.summoned) {
        unit.summoned = true;
        for (const side of [-1, 1]) {
          const add = this.spawnUnit("raider", "red", unit.rig.root.position.clone().add(new THREE.Vector3(side * 2, 0, 1)), unit.yaw, side < 0 ? "Ombre de Morcant" : "Ombre de Varka");
          add.canRespawn = false;
        }
      }
    }
    const target = this.getUnit(unit.targetId);
    if (!target || target.dead || unit.aiThink <= 0) {
      unit.aiThink = .45; unit.targetId = this.closestEnemy(unit, 28)?.id ?? null;
    }
    const victim = this.getUnit(unit.targetId); unit.desired.set(0, 0, 0);
    if (!victim || unit.stagger > 0) { unit.velocity.multiplyScalar(.85); return; }
    const dir = tempV.subVectors(victim.rig.root.position, unit.rig.root.position); dir.y = 0; const dist = dir.length(); dir.normalize();
    unit.yaw = angleLerp(unit.yaw, Math.atan2(dir.x, dir.z), 1 - Math.exp(-dt * (unit.phase === 3 ? 7 : 4.5)));
    if (!unit.attack && unit.specialCooldown <= 0 && dist < 12) {
      const kind: AttackKind = (unit.phase >= 2 && Math.random() < .48) || dist > 5 ? "charge" : "slam";
      if (this.startAttack(unit, kind, victim.id)) unit.specialCooldown = unit.phase === 3 ? 3.6 : 5.8;
    } else if (!unit.attack && dist < unit.reach && unit.attackCooldown <= 0) this.startAttack(unit, Math.random() < .7 ? "heavy" : "light", victim.id);
    else if (!unit.attack && dist > unit.reach * .75) unit.desired.copy(dir);
    else if (!unit.attack) unit.desired.set(dir.z, 0, -dir.x).multiplyScalar(.25);
    const speed = (unit.speed + (unit.phase === 3 ? .75 : 0)) * (unit.buffTime > 0 ? 1.1 : 1);
    if (unit.dodgeTime <= 0 && (!unit.attack || unit.attack.kind !== "charge")) unit.velocity.lerp(unit.desired.clone().multiplyScalar(speed), 1 - Math.exp(-dt * 5));
  }

  private applySteering(unit: Unit) {
    const pos = unit.rig.root.position;
    for (const other of this.units) {
      if (other === unit || other.dead) continue;
      const d = distance2D(pos, other.rig.root.position);
      if (d > .01 && d < 1.25) unit.desired.add(tempV2.subVectors(pos, other.rig.root.position).setY(0).normalize().multiplyScalar((1.25 - d) * .9));
    }
    for (const collider of this.world.colliders) {
      if (collider.type === "circle") {
        const dx = pos.x - collider.x, dz = pos.z - collider.z, d = Math.hypot(dx, dz);
        if (d < collider.r + 2 && d > .01) unit.desired.add(new THREE.Vector3(dx / d, 0, dz / d).multiplyScalar((collider.r + 2 - d) * .6));
      } else {
        const nx = clamp(pos.x, collider.minX, collider.maxX), nz = clamp(pos.z, collider.minZ, collider.maxZ);
        const dx = pos.x - nx, dz = pos.z - nz, d = Math.hypot(dx, dz);
        if (d > .01 && d < 1.6) {
          const strength = (1.6 - d) * .8, px = dx / d, pz = dz / d;
          unit.desired.add(new THREE.Vector3(px, 0, pz).multiplyScalar(strength));
          // Tangential steering prevents a bot from pushing forever into a wall.
          unit.desired.add(new THREE.Vector3(-pz * unit.strafe, 0, px * unit.strafe).multiplyScalar(strength * 1.35));
        }
      }
    }
    if (unit.desired.lengthSq() > 1) unit.desired.normalize();
  }

  private choosePoint(unit: Unit, forceAlternate = false) {
    if (this.options?.mode === "siege") {
      // Blue attackers advance through the sequence; red defenders regroup on
      // the currently active banner instead of wandering back to the first one.
      return Math.min(this.stage, 3);
    }
    let best = 0, bestScore = Infinity;
    for (let i = 0; i < 4; i++) {
      const cap = this.captures[i], point = this.world.points[i];
      const distance = distance2D(unit.rig.root.position, point.position);
      let score = distance;
      if (cap.owner === unit.team) score += unit.kind === "guardian" ? -15 : 13;
      else score -= cap.owner === "neutral" ? 9 : 18;
      if (cap.contested) score -= 24;
      // Avoid instantly selecting the same objective when a route is blocked.
      if (forceAlternate && i === unit.goalPoint) score += 32;
      // Archers favor a nearby point with room to support the frontline.
      if (unit.kind === "archer" && cap.owner === unit.team && !cap.contested) score += 8;
      score += Math.random() * 4;
      if (score < bestScore) { bestScore = score; best = i; }
    }
    return best;
  }

  private closestEnemy(unit: Unit, range: number) {
    let best: Unit | undefined, bestDist = range;
    for (const other of this.units) {
      if (other.team === unit.team || other.dead) continue;
      const d = distance2D(unit.rig.root.position, other.rig.root.position);
      const priority = other.kind === "player" ? d * .9 : d;
      if (priority < bestDist) { bestDist = priority; best = other; }
    }
    return best;
  }

  private moveUnit(unit: Unit, dt: number) {
    if (unit.dead) return;
    unit.rig.root.position.addScaledVector(unit.velocity, dt);
    const pos = unit.rig.root.position;
    pos.x = clamp(pos.x, -45 * MAP_SCALE, 45 * MAP_SCALE); pos.z = clamp(pos.z, -36.5 * MAP_SCALE, 39 * MAP_SCALE); pos.y = 0;
    for (const c of this.world.colliders) this.resolveCollider(pos, unit.radius, c);
    unit.rig.root.rotation.y = unit.yaw;
  }

  private resolveCollider(pos: THREE.Vector3, radius: number, c: Collider) {
    if (c.type === "circle") {
      const dx = pos.x - c.x, dz = pos.z - c.z, d = Math.hypot(dx, dz), min = c.r + radius;
      if (d < min) { const safe = Math.max(d, .001); pos.x = c.x + dx / safe * min; pos.z = c.z + dz / safe * min; }
    } else {
      const nx = clamp(pos.x, c.minX, c.maxX), nz = clamp(pos.z, c.minZ, c.maxZ);
      const dx = pos.x - nx, dz = pos.z - nz, d = Math.hypot(dx, dz);
      if (d < radius) {
        if (d > .001) { pos.x = nx + dx / d * radius; pos.z = nz + dz / d * radius; }
        else {
          const choices = [{ d: Math.abs(pos.x - c.minX), axis: "x" as const, v: c.minX - radius }, { d: Math.abs(c.maxX - pos.x), axis: "x" as const, v: c.maxX + radius }, { d: Math.abs(pos.z - c.minZ), axis: "z" as const, v: c.minZ - radius }, { d: Math.abs(c.maxZ - pos.z), axis: "z" as const, v: c.maxZ + radius }];
          choices.sort((a, b) => a.d - b.d); pos[choices[0].axis] = choices[0].v;
        }
      }
    }
  }

  private resolveSeparation() {
    for (let i = 0; i < this.units.length; i++) for (let j = i + 1; j < this.units.length; j++) {
      const a = this.units[i], b = this.units[j]; if (a.dead || b.dead) continue;
      const dx = b.rig.root.position.x - a.rig.root.position.x, dz = b.rig.root.position.z - a.rig.root.position.z;
      const d = Math.hypot(dx, dz), min = (a.radius + b.radius) * .85;
      if (d < min && d > .001) {
        const push = (min - d) * .25, nx = dx / d, nz = dz / d;
        a.rig.root.position.x -= nx * push; a.rig.root.position.z -= nz * push; b.rig.root.position.x += nx * push; b.rig.root.position.z += nz * push;
      }
    }
  }

  private startAttack(unit: Unit, kind: AttackKind, targetId?: number) {
    if (unit.dead || unit.stagger > 0 || unit.attack || unit.dodgeTime > 0) return false;
    const bowPlayer = unit.kind === "player" && this.options?.profile.weapon === "bow";
    if (bowPlayer && (kind === "light" || kind === "heavy")) kind = "shoot";
    const costs: Record<AttackKind, number> = { light: 16, heavy: 31, thrust: 21, shoot: 8, slam: 25, charge: 30 };
    if (unit.stamina < costs[kind]) { if (unit.kind === "player") this.feed("Endurance insuffisante.", "red"); return false; }
    if ((kind === "shoot" && unit.kind !== "archer" && !bowPlayer) || ((kind === "slam" || kind === "charge") && unit.kind !== "boss")) return false;
    const speed = unit.kind === "player" && this.options ? WEAPONS[this.options.profile.weapon].speed : 1;
    const definitions: Record<AttackKind, number[]> = {
      light: [.76, .28, .48], heavy: [1.16, .5, .73], thrust: [1.02, .42, .62], shoot: [1.32, .73, .82], slam: [1.85, 1.08, 1.2], charge: [1.62, .62, 1.12],
    };
    const d = definitions[kind], duration = d[0] / speed;
    unit.stamina -= costs[kind]; unit.blocking = false;
    unit.attack = { kind, time: 0, duration, activeStart: d[1] / speed, activeEnd: d[2] / speed, hit: new Set(), fired: false, effectPlayed: false, targetId, swingSide: Math.random() < .5 ? -1 : 1 };
    if (kind === "slam" || kind === "charge") this.createTelegraph(unit, kind);
    if (kind === "heavy" || kind === "slam" || kind === "charge") this.audio.play("heavy"); else if (kind !== "shoot") this.audio.play("swing");
    return true;
  }

  private cancelAttack(unit: Unit) {
    if (unit.attack?.telegraph) {
      this.scene.remove(unit.attack.telegraph);
      unit.attack.telegraph.geometry.dispose();
      unit.attack.telegraph.material.dispose();
    }
    unit.attack = null;
  }

  private createTelegraph(unit: Unit, kind: AttackKind) {
    const material = new THREE.MeshBasicMaterial({ color: 0xe34d37, transparent: true, opacity: .28, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    const geometry = kind === "slam" ? new THREE.RingGeometry(.2, 5.1, 72) : new THREE.PlaneGeometry(2.1, 11);
    const telegraph = new THREE.Mesh(geometry, material);
    telegraph.rotation.x = -Math.PI / 2; telegraph.position.copy(unit.rig.root.position); telegraph.position.y = .055;
    if (kind === "charge") { telegraph.position.add(forwardOf(unit.yaw).multiplyScalar(5.2)); telegraph.rotation.z = -unit.yaw; }
    this.scene.add(telegraph); unit.attack!.telegraph = telegraph;
  }

  private updateAttack(unit: Unit, dt: number) {
    const attack = unit.attack; if (!attack || unit.dead) return;
    const previous = attack.time; attack.time += dt;
    if (attack.telegraph) {
      const ratio = clamp(attack.time / attack.activeStart, 0, 1);
      attack.telegraph.material.opacity = .08 + ratio * .26;
      if (attack.kind === "slam") attack.telegraph.scale.setScalar(.25 + ratio * .75);
    }
    if (!attack.effectPlayed && previous < attack.activeStart && attack.time >= attack.activeStart) {
      attack.effectPlayed = true;
      if (attack.kind !== "shoot" && attack.kind !== "slam" && attack.kind !== "charge") this.effects.slash(unit.rig.root.position, unit.yaw, attack.kind === "heavy", unit.team, attack.swingSide);
      if (attack.kind === "shoot") this.fireArrow(unit, attack.targetId);
      if (attack.kind === "slam") this.bossSlam(unit, attack);
      if (attack.kind === "slam") { this.cameraShake = Math.max(this.cameraShake, .75); this.audio.play("slam"); }
    }
    if (attack.time >= attack.activeStart && attack.time <= attack.activeEnd) {
      if (attack.kind === "light" || attack.kind === "heavy" || attack.kind === "thrust") this.performMelee(unit, attack);
      if (attack.kind === "charge") {
        unit.velocity.copy(forwardOf(unit.yaw)).multiplyScalar(unit.phase === 3 ? 16 : 13);
        this.performCharge(unit, attack);
      } else if (attack.kind === "heavy" && unit.kind === "player") unit.rig.root.position.addScaledVector(forwardOf(unit.yaw), dt * .7);
    }
    if (attack.time >= attack.duration) {
      if (attack.telegraph) { this.scene.remove(attack.telegraph); attack.telegraph.geometry.dispose(); attack.telegraph.material.dispose(); }
      unit.attack = null; unit.attackCooldown = unit.kind === "player" ? .04 : .25 + Math.random() * .45;
    }
  }

  private performMelee(attacker: Unit, attack: AttackState) {
    const forward = forwardOf(attacker.yaw);
    const heavy = attack.kind === "heavy";
    const range = attacker.reach + (heavy ? .25 : 0);
    const arc = attack.kind === "thrust" ? .28 : heavy ? 1.35 : 1.05;
    for (const target of this.units) {
      if (target.team === attacker.team || target.dead || attack.hit.has(target.id)) continue;
      const to = tempV.subVectors(target.rig.root.position, attacker.rig.root.position); to.y = 0;
      const dist = to.length(); if (dist > range + target.radius || dist < .01) continue;
      const dot = forward.dot(to.normalize()); if (Math.acos(clamp(dot, -1, 1)) > arc) continue;
      attack.hit.add(target.id);
      let damage = attacker.damage * (heavy ? 1.72 : attack.kind === "thrust" ? 1.25 : 1);
      if (attacker.buffTime > 0) damage *= 1.22;
      if (attacker.kind === "player") damage *= 1 + Math.min(this.combo, 5) * .025;
      this.applyDamage(attacker, target, damage, heavy, forward);
    }
  }

  private performCharge(attacker: Unit, attack: AttackState) {
    for (const target of this.units) {
      if (target.team === attacker.team || target.dead || attack.hit.has(target.id)) continue;
      if (distance2D(attacker.rig.root.position, target.rig.root.position) < 1.25 + target.radius) {
        attack.hit.add(target.id); this.applyDamage(attacker, target, attacker.damage * 1.6, true, forwardOf(attacker.yaw));
        target.velocity.addScaledVector(forwardOf(attacker.yaw), 7); target.stagger = Math.max(target.stagger, .65);
      }
    }
  }

  private bossSlam(unit: Unit, attack: AttackState) {
    if (attack.fired) return; attack.fired = true;
    const pos = unit.rig.root.position;
    this.effects.burst(pos.clone().add(new THREE.Vector3(0, .2, 0)), "#9b8766", 42, 7, "dust");
    for (const target of this.units) {
      if (target.team === unit.team || target.dead) continue;
      const dist = distance2D(pos, target.rig.root.position);
      if (dist < 5.1) {
        const dir = tempV.subVectors(target.rig.root.position, pos).setY(0).normalize();
        this.applyDamage(unit, target, unit.damage * (1.45 - dist * .08), true, dir);
        target.velocity.addScaledVector(dir, 5); target.stagger = Math.max(target.stagger, .55);
      }
    }
  }

  private applyDamage(attacker: Unit, target: Unit, rawDamage: number, heavy: boolean, direction: THREE.Vector3) {
    if (target.dead) return;
    if (target.invulnerable > 0) {
      if (target.kind === "player") this.effects.text(target.rig.root.position.clone().add(new THREE.Vector3(0, 1.9, 0)), "ESQUIVE", "#b9d9ef");
      return;
    }
    const impact = target.rig.root.position.clone().add(new THREE.Vector3(0, 1.15, 0));
    const toAttacker = tempV2.subVectors(attacker.rig.root.position, target.rig.root.position).setY(0).normalize();
    const frontal = forwardOf(target.yaw).dot(toAttacker) > .2;
    if (target.blocking && frontal && target.stamina > 0) {
      const perfect = this.elapsed - target.blockStarted < .23;
      if (perfect) {
        this.cancelAttack(attacker); attacker.stagger = Math.max(attacker.stagger, 1.05); attacker.velocity.addScaledVector(direction, -2.5);
        target.stamina = Math.min(target.maxStamina, target.stamina + 16); this.audio.play("parry");
        this.effects.burst(impact, "#ffe088", 22, 5); this.effects.text(impact.clone().add(new THREE.Vector3(0, .55, 0)), "PARADE !", "#f6d98a", true);
        if (target.kind === "player") { this.special = Math.min(100, this.special + 24); this.cameraShake = .35; this.feed("Parade parfaite : l’assaillant est déséquilibré !", "gold"); }
        return;
      }
      const guardDamage = rawDamage * (heavy ? 1.15 : .72); target.stamina -= guardDamage;
      this.audio.play("clash"); this.effects.burst(impact, "#f4c875", 13, 4);
      if (target.stamina <= 0) {
        target.stamina = 0; target.blocking = false; target.stagger = 1.25; target.attack = null;
        this.effects.text(impact.clone().add(new THREE.Vector3(0, .5, 0)), "GARDE BRISÉE", "#efad72", true);
      } else {
        const chip = rawDamage * .12 * (1 - target.armor); target.hp -= chip; target.lastDamaged = this.elapsed;
        if (target.kind === "player") this.hitFlash = Math.max(this.hitFlash, .25);
        return;
      }
    }
    let damage = rawDamage * (.92 + Math.random() * .16) * (1 - target.armor);
    const execution = heavy && target.kind !== "boss" && target.stagger > .35 && target.hp / target.maxHp < .48;
    if (execution) {
      damage *= 1.55; target.stagger = Math.max(target.stagger, .8);
      this.effects.text(impact.clone().add(new THREE.Vector3(0, .72, 0)), "FINISSEUR", "#f2c568", true);
      if (attacker.kind === "player") { this.special = Math.min(100, this.special + 18); this.feed(`Finisseur sur ${target.name} !`, "gold"); }
    }
    const behind = forwardOf(target.yaw).dot(toAttacker) < -.35;
    if (behind) { damage *= 1.32; this.effects.text(impact.clone().add(new THREE.Vector3(0, .5, 0)), "DOS", "#eac482"); }
    target.hp -= damage; target.lastDamaged = this.elapsed; target.stagger = Math.max(target.stagger, heavy ? .38 : .14);
    if (heavy) this.cancelAttack(target);
    target.velocity.addScaledVector(direction, heavy ? 2.3 : .65);
    this.audio.play("hit");
    this.effects.burst(impact, "#d96b5e", heavy ? 15 : 8, heavy ? 3.8 : 2.6, "spark");
    this.effects.burst(impact, "#e8d2a0", heavy ? 10 : 5, heavy ? 3.2 : 2.1, "spark");
    if (heavy) this.effects.burst(impact.clone().add(new THREE.Vector3(0, -.45, 0)), "#a99a7c", 7, 1.8, "dust");
    const rounded = Math.max(1, Math.round(damage));
    if (attacker.kind === "player" || target.kind === "player" || target.id === this.lockedId) this.effects.text(impact.clone().add(new THREE.Vector3(0, .38, 0)), String(rounded), attacker.kind === "player" ? "#f3d59a" : "#ee8c7f", heavy);
    if (attacker.kind === "player") { this.special = Math.min(100, this.special + damage * .16); this.cameraShake = Math.max(this.cameraShake, heavy ? .34 : .14); }
    if (target.kind === "player") { this.hitFlash = 1; this.cameraShake = Math.max(this.cameraShake, heavy ? .65 : .3); }
    if (target.hp <= 0) this.killUnit(attacker, target);
  }

  private killUnit(attacker: Unit, target: Unit) {
    target.hp = 0; target.dead = true; target.deathTime = 0; target.respawn = target.kind === "player" ? 4 : 5 + Math.random() * 2;
    this.cancelAttack(target); target.blocking = false; target.velocity.set(0, 0, 0); this.audio.play("death"); this.effects.decal(target.rig.root.position.clone(), 1.1);
    this.effects.text(target.rig.root.position.clone().add(new THREE.Vector3(0, 1.8, 0)), "TERRASSÉ", target.team === "red" ? "#e8c88b" : "#df8c82", true);
    if (this.options?.mode === "conquest") {
      const points = target.kind === "boss" ? 150 : 30;
      if (attacker.team === "blue") this.blueScore = Math.min(this.scoreTarget, this.blueScore + points); else this.redScore = Math.min(this.scoreTarget, this.redScore + points);
    }
    if (attacker.kind === "player") {
      this.kills++; this.combo++; this.comboTimer = 5; this.special = Math.min(100, this.special + 25);
      this.feed(`${target.name} terrassé${this.combo > 1 ? ` — série ×${this.combo}` : ""}.`, "blue");
    } else if (target.kind === "player") this.feed(`${attacker.name} vous a terrassé.`, "red");
    else if (Math.random() < .55) this.feed(`${attacker.name} a vaincu ${target.name}.`, attacker.team);
    if (target.kind === "player") {
      this.deaths++; this.combo = 0; this.lockedId = null;
    }
    // Shared team reserve: every fallen respawning fighter consumes one ticket.
    if (target.canRespawn && target.kind !== "boss") {
      this.teamLives[target.team] = Math.max(0, this.teamLives[target.team] - 1);
      const remaining = this.teamLives[target.team];
      this.feed(`${target.team === "blue" ? "Lys" : "Compagnie rouge"} : ${remaining} réapparition${remaining > 1 ? "s" : ""} restante${remaining > 1 ? "s" : ""}.`, target.team);
      if (remaining <= 0) {
        this.finish(target.team !== "blue", target.team === "blue"
          ? "Votre équipe n'a plus aucune réapparition : la compagnie rouge remporte la bataille."
          : "La compagnie rouge n'a plus aucune réapparition : votre équipe remporte la bataille.");
      }
    }
    if (target.kind === "boss") {
      this.feed("Le général Morcant est tombé !", "gold");
      if (this.options?.mode === "siege") this.finish(true, "Le château est libéré et le général ennemi est vaincu.");
    }
  }

  private updateDead(unit: Unit, dt: number) {
    unit.deathTime += dt; this.animateUnit(unit, dt);
    if (unit.deathTime > 1.8) unit.label.sprite.visible = false;
    if (!unit.canRespawn || this.ended) return;
    if (this.teamLives[unit.team] <= 0) return;
    if (this.options?.mode === "siege" && this.stage >= 4 && unit.team === "red") return;
    unit.respawn -= dt;
    if (unit.respawn <= 0) this.respawnUnit(unit);
  }

  private respawnUnit(unit: Unit) {
    const base = unit.team === "blue" ? this.world.blueSpawn : this.world.redSpawn;
    unit.rig.root.position.copy(base).add(new THREE.Vector3((Math.random() - .5) * 5, 0, (Math.random() - .5) * 3));
    unit.rig.visual.rotation.set(0, 0, 0); unit.rig.visual.position.y = 0;
    unit.yaw = unit.team === "blue" ? Math.PI : 0; unit.hp = unit.maxHp; unit.stamina = unit.maxStamina;
    unit.dead = false; unit.deathTime = 0; unit.stagger = 0; unit.invulnerable = 1.2; unit.targetId = null; unit.attack = null;
    unit.label.sprite.visible = unit.kind !== "player";
    if (unit.kind === "player") { this.potions = Math.max(this.potions, 1); this.feed("Vous revenez au combat sous la protection du Lys.", "blue"); }
  }

  private animateUnit(unit: Unit, dt: number) {
    const speed = unit.velocity.length(); unit.walkTime += dt * (speed > .2 ? 1 : .35);
    animateKnight(unit.rig, { time: unit.walkTime, moveSpeed: speed, attack: unit.attack?.kind ?? null, attackTime: unit.attack?.time ?? 0, attackDuration: unit.attack?.duration ?? 0, attackSide: unit.attack?.swingSide ?? 1, blocking: unit.blocking, stagger: unit.stagger, dead: unit.dead, deathTime: unit.deathTime, kind: unit.kind });
    unit.label.update(unit.name, unit.team, unit.hp, unit.maxHp, unit.kind);
  }

  private fireArrow(unit: Unit, targetId?: number) {
    let target = this.getUnit(targetId ?? null);
    if (!target && unit.kind === "player") target = this.getUnit(this.lockedId) ?? this.closestEnemy(unit, 40);
    if (target?.dead) target = undefined;
    if (!target && unit.kind !== "player") return;
    const group = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(.009, .009, .72, 6), this.materials.wood); shaft.rotation.x = Math.PI / 2; group.add(shaft);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(.025, .11, 5), this.materials.blade); tip.rotation.x = Math.PI / 2; tip.position.z = .4; group.add(tip);
    for (const side of [-1, 1]) { const feather = new THREE.Mesh(new THREE.PlaneGeometry(.07, .13), unit.team === "blue" ? this.materials.blueCloth : this.materials.redCloth); feather.position.set(side * .025, 0, -.3); feather.rotation.y = side * .5; group.add(feather); }
    const start = unit.rig.root.position.clone().add(new THREE.Vector3(0, 1.35, 0)).addScaledVector(forwardOf(unit.yaw), .55);
    group.position.copy(start); this.scene.add(group);
    const travel = target ? distance2D(start, target.rig.root.position) / 24 : .4;
    const aim = target ? target.rig.root.position.clone().add(new THREE.Vector3(0, 1.05, 0)).addScaledVector(target.velocity, travel * .6) : start.clone().addScaledVector(forwardOf(unit.yaw), 30);
    const velocity = aim.sub(start).normalize().multiplyScalar(24); velocity.y += travel * 2.25;
    group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), velocity.clone().normalize());
    this.projectiles.push({ group, velocity, team: unit.team, ownerId: unit.id, damage: unit.damage * (unit.buffTime > 0 ? 1.2 : 1), life: 3.2 });
    this.audio.play("arrow");
  }

  private updateProjectiles(dt: number) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i]; p.life -= dt; p.velocity.y -= 4.5 * dt; p.group.position.addScaledVector(p.velocity, dt);
      p.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), p.velocity.clone().normalize());
      let remove = p.life <= 0 || p.group.position.y < 0 || Math.abs(p.group.position.x) > 52 * MAP_SCALE || Math.abs(p.group.position.z) > 47 * MAP_SCALE;
      if (!remove) for (const target of this.units) {
        if (target.dead || target.team === p.team) continue;
        const horizontal = distance2D(p.group.position, target.rig.root.position);
        if (horizontal < target.radius + .18 && p.group.position.y > .15 && p.group.position.y < (target.kind === "boss" ? 2.7 : 2.05)) {
          const owner = this.getUnit(p.ownerId); if (owner) this.applyDamage(owner, target, p.damage, false, p.velocity.clone().setY(0).normalize());
          remove = true; break;
        }
      }
      if (remove) {
        if (p.group.position.y <= .05) this.effects.burst(p.group.position.clone().setY(.05), "#9b8766", 4, 1, "dust");
        this.scene.remove(p.group); this.projectiles.splice(i, 1);
      }
    }
  }

  private updateCaptures(dt: number) {
    const mode = this.options!.mode;
    for (let i = 0; i < 4; i++) {
      const cap = this.captures[i], point = this.world.points[i];
      cap.active = mode === "conquest" || (this.stage < 4 && i === this.stage);
      let blue = 0, red = 0, playerInside = false;
      for (const unit of this.units) {
        if (unit.dead || distance2D(unit.rig.root.position, point.position) > point.radius) continue;
        const weight = unit.kind === "boss" ? 2 : unit.kind === "player" ? 1.35 : 1;
        if (unit.team === "blue") blue += weight; else red += weight;
        if (unit.kind === "player") playerInside = true;
      }
      cap.contested = cap.active && blue > 0 && red > 0;
      if (cap.active && !cap.contested && blue !== red) {
        const oldOwner = cap.owner;
        cap.progress = clamp(cap.progress + (blue - red) * 23 * dt, -100, 100);
        if (cap.owner === "red" && cap.progress >= 0) cap.owner = "neutral";
        if (cap.owner === "blue" && cap.progress <= 0) cap.owner = "neutral";
        if (cap.progress >= 100 && cap.owner !== "blue") {
          cap.owner = "blue"; this.onCapture("blue", i, playerInside, oldOwner);
        } else if (cap.progress <= -100 && cap.owner !== "red") {
          cap.owner = "red"; this.onCapture("red", i, false, oldOwner);
        }
      }
      if (playerInside && cap.active && blue > red) this.special = Math.min(100, this.special + dt * 3.2);
    }
    if (mode === "conquest") {
      this.scoreClock += dt;
      if (this.scoreClock >= 1) {
        this.scoreClock -= 1;
        this.blueScore = Math.min(this.scoreTarget, this.blueScore + this.captures.filter(c => c.owner === "blue").length * 2);
        this.redScore = Math.min(this.scoreTarget, this.redScore + this.captures.filter(c => c.owner === "red").length * 2);
      }
      if (this.blueScore >= this.scoreTarget) this.finish(true, `Votre bannière domine le champ de bataille : ${this.scoreTarget} points atteints.`);
      else if (this.redScore >= this.scoreTarget) this.finish(false, `La compagnie rouge a atteint ${this.scoreTarget} points avant vous.`);
    }
    this.updateCaptureVisuals();
  }

  private onCapture(team: Team, index: number, playerInside: boolean, oldOwner: Team | "neutral") {
    const point = this.world.points[index]; this.audio.play("capture");
    this.feed(`${point.id} — ${point.name} : ${team === "blue" ? "bannière du Lys hissée" : "reprise par la compagnie rouge"}.`, team);
    this.effects.burst(point.position.clone().add(new THREE.Vector3(0, 2.5, 0)), team === "blue" ? "#77b9ef" : "#d86a5d", 28, 4);
    if (team === "blue" && playerInside) { this.captureCount++; this.special = Math.min(100, this.special + 38); }
    if (this.options?.mode === "conquest") {
      if (team === "blue") this.blueScore = Math.min(this.scoreTarget, this.blueScore + (oldOwner === "red" ? 60 : 45));
      else this.redScore = Math.min(this.scoreTarget, this.redScore + 35);
    } else if (team === "blue" && index === this.stage) {
      this.stage++; this.player.hp = Math.min(this.player.maxHp, this.player.hp + 35);
      if (this.stage < 4) {
        this.feed(`Étape ${this.stage}/4 franchie. Prochaine cible : ${this.world.points[this.stage].id}.`, "gold");
        const reinforcement = this.spawnUnit(this.stage % 2 ? "raider" : "pikeman", "red", this.world.points[this.stage].position.clone().add(new THREE.Vector3(2, 0, -2)), 0, NAMES.red[(this.stage + 3) % NAMES.red.length]);
        reinforcement.canRespawn = true;
      } else {
        this.feed("Les quatre bannières sont reprises. Le général sort du donjon !", "gold"); this.spawnBoss();
      }
    }
  }

  private updateCaptureVisuals() {
    for (let i = 0; i < 4; i++) {
      const cap = this.captures[i]; if (!cap) continue;
      this.world.setPointState(i, cap.owner, cap.contested, cap.active, cap.progress);
    }
  }

  private spawnBoss() {
    if (this.bossSpawned) return; this.bossSpawned = true;
    const position = this.options?.mode === "siege" ? new THREE.Vector3(0, 0, -29 * MAP_SCALE) : this.world.redSpawn.clone();
    this.boss = this.spawnUnit("boss", "red", position, 0, "Général Morcant");
    this.boss.canRespawn = false; this.boss.specialCooldown = 2.5; this.feed("GÉNÉRAL MORCANT — trois phases, esquivez les zones rouges !", "red"); this.audio.play("horn");
  }

  private toggleLock() {
    if (this.lockedId != null) { this.lockedId = null; return; }
    const target = this.closestEnemy(this.player, 24); this.lockedId = target?.id ?? null;
    if (target) this.feed(`Verrouillage : ${target.name}.`, "neutral");
  }

  private updateCamera(dt: number) {
    if (this.player.dead) {
      const killer = this.closestEnemy(this.player, 30);
      if (killer) this.camYaw = angleLerp(this.camYaw, Math.atan2(killer.rig.root.position.x - this.player.rig.root.position.x, killer.rig.root.position.z - this.player.rig.root.position.z), dt * .5);
    }
    const locked = this.getUnit(this.lockedId);
    if (locked && !locked.dead) {
      const targetYaw = Math.atan2(locked.rig.root.position.x - this.player.rig.root.position.x, locked.rig.root.position.z - this.player.rig.root.position.z);
      this.camYaw = angleLerp(this.camYaw, targetYaw, 1 - Math.exp(-dt * 2.4));
    }
    const forward = forwardOf(this.camYaw);
    const target = this.player.rig.root.position.clone().add(new THREE.Vector3(0, 1.28, 0));
    const horizontal = Math.cos(this.camPitch) * this.camDistance;
    const desired = target.clone().addScaledVector(forward, -horizontal); desired.y += Math.sin(this.camPitch) * this.camDistance + .45;
    desired.y = Math.max(.35, desired.y);
    const safeDesired = this.cameraObstruction(target, desired);
    const smoothing = 1 - Math.exp(-dt * 12); this.camera.position.lerp(safeDesired, smoothing);
    if (this.cameraShake > 0) {
      const amount = this.cameraShake * .075; this.camera.position.add(new THREE.Vector3((Math.random() - .5) * amount, (Math.random() - .5) * amount, (Math.random() - .5) * amount));
    }
    const look = target.clone(); if (locked && !locked.dead) look.lerp(locked.rig.root.position.clone().add(new THREE.Vector3(0, 1.1, 0)), .16);
    this.camera.lookAt(look);
    const p = this.player.rig.root.position; this.sun.position.set(p.x - 34, 52, p.z + 26); this.sun.target.position.set(p.x, 0, p.z); this.sun.target.updateMatrixWorld();
  }

  private cameraObstruction(target: THREE.Vector3, desired: THREE.Vector3) {
    const direction = desired.clone().sub(target);
    let safe = desired;
    for (let step = 3; step <= 12; step++) {
      const t = step / 12;
      const sample = target.clone().addScaledVector(direction, t);
      let blocked = false;
      for (const c of this.world.colliders) {
        if (c.type === "circle") blocked = Math.hypot(sample.x - c.x, sample.z - c.z) < c.r + .22;
        else blocked = sample.x > c.minX - .22 && sample.x < c.maxX + .22 && sample.z > c.minZ - .22 && sample.z < c.maxZ + .22;
        if (blocked) break;
      }
      if (blocked) { safe = target.clone().addScaledVector(direction, Math.max(.22, (step - 1) / 12)); break; }
    }
    safe.y = Math.max(.4, safe.y);
    return safe;
  }

  private combatIntensity() {
    if (this.player.dead) return 0;
    const nearest = this.closestEnemy(this.player, 14); if (!nearest) return .08;
    const d = distance2D(this.player.rig.root.position, nearest.rig.root.position); return clamp(1 - d / 18, .12, 1);
  }

  private emitHud() {
    if (!this.player || this.preview) return;
    const locked = this.getUnit(this.lockedId);
    let target: HudSnapshot["target"] = null;
    if (locked && !locked.dead) {
      const p = locked.rig.root.position.clone().add(new THREE.Vector3(0, locked.kind === "boss" ? 2.7 : 2.15, 0)).project(this.camera);
      target = { name: locked.name, health: locked.hp, maxHealth: locked.maxHp, screenX: (p.x * .5 + .5) * 100, screenY: (-p.y * .5 + .5) * 100, distance: distance2D(this.player.rig.root.position, locked.rig.root.position), kind: locked.kind };
    }
    const objective = this.options!.mode === "conquest"
      ? this.boss && !this.boss.dead ? "Points de capture + éliminez le général adverse" : "Contrôlez les bannières pour marquer • 30 pts par ennemi"
      : this.stage < 4 ? `Assaut ${this.stage + 1}/4 — capturez le point ${this.world.points[this.stage].id}` : "Terrassez le général Morcant";
    this.callbacks.onHud({
      blueScore: Math.floor(this.blueScore), redScore: Math.floor(this.redScore), scoreTarget: this.scoreTarget,
      health: Math.max(0, this.player.hp), maxHealth: this.player.maxHp, stamina: this.player.stamina, maxStamina: this.player.maxStamina,
      potions: this.potions, lives: this.teamLives.blue, kills: this.kills, deaths: this.deaths, captures: this.captureCount, combo: this.combo, special: this.special,
      buffTime: this.player.buffTime, points: this.world.points.map((p, i) => ({ id: p.id, name: p.name, owner: this.captures[i].owner, progress: this.captures[i].progress, active: this.captures[i].active, contested: this.captures[i].contested, x: p.position.x, z: p.position.z })),
      units: this.units.map(u => ({ id: u.id, team: u.team, x: u.rig.root.position.x, z: u.rig.root.position.z, yaw: u.yaw, kind: u.kind, dead: u.dead })),
      playerX: this.player.rig.root.position.x, playerZ: this.player.rig.root.position.z, playerYaw: this.player.yaw,
      objective, stage: this.stage, mode: this.options!.mode, respawn: this.player.dead ? Math.max(0, this.player.respawn) : 0, hitFlash: this.hitFlash,
      blocking: this.player.blocking, locked: this.lockedId != null,
      boss: this.boss && !this.boss.dead ? { name: this.boss.name, health: this.boss.hp, maxHealth: this.boss.maxHp, phase: this.boss.phase } : null,
      target, elapsed: this.elapsed,
    });
  }

  private finish(victory: boolean, reason: string) {
    if (this.ended) return; this.ended = true; if (document.pointerLockElement) document.exitPointerLock();
    this.audio.play("horn");
    const xpEarned = Math.round(this.kills * 65 + this.captureCount * 110 + this.blueScore * .12 + (victory ? 300 : 70));
    const goldEarned = Math.round(this.kills * 14 + this.captureCount * 45 + (victory ? 220 : 55));
    this.callbacks.onEnd({ victory, reason, mode: this.options!.mode, blueScore: Math.floor(this.blueScore), redScore: Math.floor(this.redScore), kills: this.kills, deaths: this.deaths, captures: this.captureCount, elapsed: this.elapsed, xpEarned, goldEarned });
  }

  dispose() {
    this.running = false; cancelAnimationFrame(this.animationFrame); this.resizeObserver.disconnect();
    for (const dispose of this.disposers) dispose(); this.audio.dispose(); this.effects.clear();
    if (document.pointerLockElement === this.renderer.domElement) document.exitPointerLock();
    this.composer.dispose(); this.renderer.dispose(); this.renderer.domElement.remove();
  }
}
