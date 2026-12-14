import * as THREE from "three";

function canvasTexture(size: number, draw: (ctx: CanvasRenderingContext2D, size: number) => void, repeat = 1) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  draw(ctx, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat, repeat);
  texture.anisotropy = 8;
  return texture;
}

function noise(ctx: CanvasRenderingContext2D, size: number, amount: number, colors: string[]) {
  for (let i = 0; i < amount; i++) {
    ctx.fillStyle = colors[(Math.random() * colors.length) | 0];
    const r = Math.random() * 2.2 + 0.3;
    ctx.globalAlpha = Math.random() * 0.28 + 0.04;
    ctx.fillRect(Math.random() * size, Math.random() * size, r, r);
  }
  ctx.globalAlpha = 1;
}

function steelTexture(dark = false) {
  return canvasTexture(512, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, s, s);
    g.addColorStop(0, dark ? "#555b60" : "#c9cdd0");
    g.addColorStop(0.45, dark ? "#767b7e" : "#e2e3df");
    g.addColorStop(1, dark ? "#42484d" : "#aeb5ba");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    noise(ctx, s, 19000, dark ? ["#1d2225", "#a0a5a5", "#494943"] : ["#535a5c", "#ffffff", "#77766c", "#413d34"]);
    for (let i = 0; i < 340; i++) {
      const x = Math.random() * s, y = Math.random() * s;
      ctx.strokeStyle = Math.random() > 0.45 ? "rgba(250,252,250,.32)" : "rgba(38,35,30,.34)";
      ctx.lineWidth = Math.random() * 1.1 + 0.25;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (Math.random() - 0.5) * 42, y + (Math.random() - 0.5) * 13);
      ctx.stroke();
    }
    for (let i = 0; i < 90; i++) {
      const x = Math.random() * s, y = Math.random() * s;
      const r = 2 + Math.random() * 11;
      const rust = ctx.createRadialGradient(x, y, 0, x, y, r);
      rust.addColorStop(0, "rgba(54,39,25,.38)");
      rust.addColorStop(1, "rgba(45,36,25,0)");
      ctx.fillStyle = rust;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }, 2);
}

function mailTexture() {
  return canvasTexture(256, (ctx, s) => {
    ctx.fillStyle = "#171b1d";
    ctx.fillRect(0, 0, s, s);
    const step = 20;
    for (let row = -1; row < s / step + 2; row++) {
      for (let col = -1; col < s / step + 2; col++) {
        const x = col * step + (row % 2 ? step / 2 : 0), y = row * step;
        ctx.lineWidth = 3.2;
        ctx.strokeStyle = "#727a7c";
        ctx.beginPath();
        ctx.ellipse(x, y, 9, 11, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = "#d1d3cd";
        ctx.beginPath();
        ctx.ellipse(x - 1.5, y - 1.5, 7, 9, 0, Math.PI * 1.05, Math.PI * 1.75);
        ctx.stroke();
        ctx.strokeStyle = "#080a0b";
        ctx.beginPath();
        ctx.ellipse(x + 1, y + 1, 6, 8, 0, 0.1, Math.PI * 0.85);
        ctx.stroke();
      }
    }
    noise(ctx, s, 2500, ["#000000", "#9c8f72"]);
  }, 3);
}

function leatherTexture() {
  return canvasTexture(256, (ctx, s) => {
    ctx.fillStyle = "#4b2818";
    ctx.fillRect(0, 0, s, s);
    noise(ctx, s, 13000, ["#1e100b", "#8b5a35", "#b48552"]);
    for (let i = 0; i < 80; i++) {
      ctx.strokeStyle = "rgba(24,12,7,.25)";
      ctx.beginPath();
      const y = Math.random() * s;
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(s * .3, y + Math.random() * 10, s * .7, y - Math.random() * 10, s, y + 3);
      ctx.stroke();
    }
  }, 2);
}

function clothTexture(color: string) {
  return canvasTexture(256, (ctx, s) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < s; i += 3) {
      ctx.strokeStyle = i % 6 ? "rgba(255,255,255,.035)" : "rgba(0,0,0,.07)";
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, s); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(s, i); ctx.stroke();
    }
    noise(ctx, s, 6000, ["#000000", "#d6c6a1"]);
  }, 2);
}

// The heraldry is drawn as vector curves so it stays crisp at close range.
function heraldryTexture(team: "blue" | "red") {
  const canvas = document.createElement("canvas");
  canvas.width = 512; canvas.height = 768;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = team === "blue" ? "#142b43" : "#541b1b";
  ctx.fillRect(0, 0, 512, 768);
  noise(ctx, 512, 22000, ["#02080c", "#a68c5f", "#31485a"]);
  ctx.strokeStyle = "#9b7740"; ctx.lineWidth = 30; ctx.strokeRect(15, 15, 482, 738);
  ctx.strokeStyle = "#d1b371"; ctx.lineWidth = 3; ctx.strokeRect(33, 33, 446, 702);
  ctx.save(); ctx.translate(256, 363);
  const gold = ctx.createLinearGradient(-140, -220, 130, 220);
  gold.addColorStop(0, "#f1d58b"); gold.addColorStop(.5, "#b88a42"); gold.addColorStop(1, "#e0bd6a");
  ctx.fillStyle = gold; ctx.strokeStyle = "#6f4d25"; ctx.lineWidth = 3;
  // Central petal.
  ctx.beginPath(); ctx.moveTo(0, -235); ctx.bezierCurveTo(-35, -170, -48, -105, -25, -42);
  ctx.bezierCurveTo(-18, -12, -19, 64, -34, 120); ctx.lineTo(0, 94); ctx.lineTo(34, 120);
  ctx.bezierCurveTo(19, 64, 18, -12, 25, -42); ctx.bezierCurveTo(48, -105, 35, -170, 0, -235); ctx.fill(); ctx.stroke();
  // Side petals and curled lower foliage.
  for (const side of [-1, 1]) {
    ctx.save(); ctx.scale(side, 1);
    ctx.beginPath(); ctx.moveTo(16, 45); ctx.bezierCurveTo(70, -25, 85, -92, 62, -135);
    ctx.bezierCurveTo(110, -120, 137, -78, 118, -35); ctx.bezierCurveTo(163, -64, 188, -35, 174, 5);
    ctx.bezierCurveTo(137, -3, 107, 19, 78, 56); ctx.bezierCurveTo(54, 84, 38, 94, 18, 96); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(12, 83); ctx.bezierCurveTo(76, 91, 118, 122, 102, 166);
    ctx.bezierCurveTo(89, 203, 42, 183, 58, 153); ctx.bezierCurveTo(66, 137, 84, 144, 79, 157);
    ctx.bezierCurveTo(103, 116, 53, 119, 27, 130); ctx.lineTo(0, 197); ctx.lineTo(-1, 114); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  ctx.fillRect(-54, 51, 108, 22);
  ctx.restore();
  // Paint chips and battle scars reveal the wood below.
  for (let i = 0; i < 170; i++) {
    const x = 35 + Math.random() * 442, y = 35 + Math.random() * 698;
    ctx.strokeStyle = Math.random() > .5 ? "rgba(198,160,105,.58)" : "rgba(32,20,14,.6)";
    ctx.lineWidth = 1 + Math.random() * 3;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (Math.random() - .5) * 65, y + (Math.random() - .5) * 26); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return tex;
}

export interface MaterialLibrary {
  steel: THREE.MeshStandardMaterial;
  darkSteel: THREE.MeshStandardMaterial;
  brightSteel: THREE.MeshStandardMaterial;
  blade: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  mail: THREE.MeshStandardMaterial;
  leather: THREE.MeshStandardMaterial;
  black: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  blueCloth: THREE.MeshStandardMaterial;
  redCloth: THREE.MeshStandardMaterial;
  blueShield: THREE.MeshStandardMaterial;
  redShield: THREE.MeshStandardMaterial;
}

export function createMaterials(): MaterialLibrary {
  const steel = steelTexture(), dark = steelTexture(true), mail = mailTexture(), leather = leatherTexture();
  const makeSteel = (map: THREE.Texture, color: number, roughness: number) => new THREE.MeshStandardMaterial({
    map, color, metalness: .91, roughness, bumpMap: map, bumpScale: .012, envMapIntensity: 1.15,
  });
  return {
    steel: makeSteel(steel, 0xdde2e4, .31),
    darkSteel: makeSteel(dark, 0x747b80, .38),
    brightSteel: makeSteel(steel, 0xf1f1e8, .22),
    blade: makeSteel(steel, 0xe9edf0, .19),
    gold: new THREE.MeshStandardMaterial({ color: 0xc19a4d, metalness: .88, roughness: .3, bumpMap: steel, bumpScale: .008 }),
    mail: new THREE.MeshStandardMaterial({ map: mail, bumpMap: mail, bumpScale: .035, color: 0xb5bdbe, metalness: .78, roughness: .5 }),
    leather: new THREE.MeshStandardMaterial({ map: leather, bumpMap: leather, bumpScale: .025, color: 0x8c5b3b, roughness: .86 }),
    black: new THREE.MeshStandardMaterial({ color: 0x101316, roughness: .82 }),
    wood: new THREE.MeshStandardMaterial({ map: leather, color: 0x6f4a2a, roughness: .9, bumpMap: leather, bumpScale: .035 }),
    blueCloth: new THREE.MeshStandardMaterial({ map: clothTexture("#172c42"), color: 0x9db5cc, roughness: .95, side: THREE.DoubleSide }),
    redCloth: new THREE.MeshStandardMaterial({ map: clothTexture("#571d20"), color: 0xd0a09a, roughness: .95, side: THREE.DoubleSide }),
    blueShield: new THREE.MeshStandardMaterial({ map: heraldryTexture("blue"), metalness: .18, roughness: .63, bumpMap: leather, bumpScale: .008 }),
    redShield: new THREE.MeshStandardMaterial({ map: heraldryTexture("red"), metalness: .18, roughness: .63, bumpMap: leather, bumpScale: .008 }),
  };
}
