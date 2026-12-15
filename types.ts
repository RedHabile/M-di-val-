export type Team = "blue" | "red";
export type GameMode = "conquest" | "siege";
export type Difficulty = "knight" | "veteran" | "legend";
export type WeaponId = "arming" | "longsword" | "flamberge" | "bow";
export type UnitKind = "player" | "swordsman" | "guardian" | "raider" | "pikeman" | "archer" | "boss";

export interface Upgrades {
  vitality: number;
  stamina: number;
  damage: number;
  armor: number;
}

export interface Profile {
  xp: number;
  gold: number;
  victories: number;
  battles: number;
  bestScore: number;
  weapon: WeaponId;
  upgrades: Upgrades;
}

export interface GameOptions {
  mode: GameMode;
  difficulty: Difficulty;
  scoreTarget: number;
  teamLives: number;
  teamSize: number;
  profile: Profile;
}

export interface PointSnapshot {
  id: string;
  name: string;
  owner: Team | "neutral";
  progress: number;
  active: boolean;
  contested: boolean;
  x: number;
  z: number;
}

export interface MinimapUnit {
  id: number;
  team: Team;
  x: number;
  z: number;
  yaw: number;
  kind: UnitKind;
  dead: boolean;
}

export interface HudSnapshot {
  blueScore: number;
  redScore: number;
  scoreTarget: number;
  health: number;
  maxHealth: number;
  stamina: number;
  maxStamina: number;
  potions: number;
  lives: number;
  kills: number;
  deaths: number;
  captures: number;
  combo: number;
  special: number;
  buffTime: number;
  points: PointSnapshot[];
  units: MinimapUnit[];
  playerX: number;
  playerZ: number;
  playerYaw: number;
  objective: string;
  stage: number;
  mode: GameMode;
  respawn: number;
  hitFlash: number;
  blocking: boolean;
  locked: boolean;
  boss: null | { name: string; health: number; maxHealth: number; phase: number };
  target: null | { name: string; health: number; maxHealth: number; screenX: number; screenY: number; distance: number; kind: UnitKind };
  elapsed: number;
}

export interface MatchResult {
  victory: boolean;
  reason: string;
  mode: GameMode;
  blueScore: number;
  redScore: number;
  kills: number;
  deaths: number;
  captures: number;
  elapsed: number;
  xpEarned: number;
  goldEarned: number;
}

export interface FeedEvent {
  id: number;
  text: string;
  tone: "blue" | "red" | "gold" | "neutral";
}

export const LEVEL_XP = 500;
export const levelFromXp = (xp: number) => Math.min(30, 1 + Math.floor(Math.max(0, xp) / LEVEL_XP));

export const DEFAULT_PROFILE: Profile = {
  xp: 0,
  gold: 300,
  victories: 0,
  battles: 0,
  bestScore: 0,
  weapon: "arming",
  upgrades: { vitality: 0, stamina: 0, damage: 0, armor: 0 },
};

export const WEAPONS: Record<WeaponId, { name: string; level: number; damage: number; speed: number; reach: number; description: string }> = {
  arming: { name: "Épée du Lys", level: 1, damage: 1, speed: 1, reach: 0, description: "Épée d’armes équilibrée, garde dorée et lame à gouttière." },
  longsword: { name: "Longue épée d’Aster", level: 2, damage: 1.14, speed: 0.94, reach: 0.22, description: "Allonge supérieure et coup puissant, récupération plus lente." },
  bow: { name: "Arc long des Marches", level: 3, damage: 1.05, speed: .92, reach: 0, description: "Arc long de maître-archer : visez la cible verrouillée (Q), flèches à longue portée." },
  flamberge: { name: "Flamberge de l’Aube", level: 4, damage: 1.28, speed: 0.9, reach: 0.3, description: "Lame ondulée de maître, dégâts élevés et rupture de garde." },
};

export const UPGRADE_INFO = {
  vitality: { name: "Vitalité", detail: "+12 PV maximum par rang" },
  stamina: { name: "Endurance", detail: "+10 endurance par rang" },
  damage: { name: "Fil de la lame", detail: "+6 % de dégâts par rang" },
  armor: { name: "Plaques renforcées", detail: "+3 % de réduction par rang" },
} as const;

export const upgradeCost = (rank: number) => [150, 300, 550, 900, 1400][rank] ?? 0;
