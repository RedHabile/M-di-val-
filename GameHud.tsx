import { useEffect, useRef, useState, type CSSProperties } from "react";
import { MAP_SCALE } from "../game/environment";
import { Flag, FlaskConical, Heart, Pause, Shield, Skull, Sparkles, Swords, Volume2, VolumeX, Zap } from "lucide-react";
import type { HudSnapshot } from "../game/types";
import type { BattleGame } from "../game/BattleGame";
import TouchControls from "./TouchControls";

function Minimap({ hud }: { hud: HudSnapshot }) {
  return (
    <div className="minimap-frame">
      <div className="minimap-title">CARTE DE BATAILLE <span>N</span></div>
      <svg className="minimap" viewBox="-50 -43 100 86" role="img" aria-label="Mini-carte des unités et des points de capture">
        <defs><radialGradient id="mapfade"><stop offset="70%" stopColor="#46583d" /><stop offset="100%" stopColor="#2c3a2a" /></radialGradient></defs>
        <rect x="-48" y="-40" width="96" height="80" rx="4" fill="url(#mapfade)" />
        <path d="M-35-33H35M-35-33V-12M35-33V-12M-10-33V-28M10-33V-28" stroke="#8e8b74" strokeWidth="1.4" opacity=".95" />
        <path d="M0 35V-25M-28 7H28" stroke="#7b6b4c" strokeWidth="3.4" opacity=".55" />
        {hud.points.map(point => <g key={point.id} transform={`translate(${point.x / MAP_SCALE} ${point.z / MAP_SCALE})`} opacity={point.active ? 1 : .38}>
          <circle r="4.2" fill={point.owner === "blue" ? "#286da8" : point.owner === "red" ? "#9f3935" : "#595d57"} stroke={point.contested ? "#f4c45e" : "#d6c79d"} strokeWidth={point.contested ? 1.1 : .45} />
          <text y="1.7" textAnchor="middle" fontSize="5.2" fontWeight="bold" fill="#f4ecd8">{point.id}</text>
        </g>)}
        {hud.units.filter(unit => !unit.dead && unit.kind !== "player").map(unit => <g key={unit.id} transform={`translate(${unit.x / MAP_SCALE} ${unit.z / MAP_SCALE})`}>
          {unit.kind === "boss" ? <path d="M0-2.5L2.5 0 0 2.5-2.5 0Z" fill="#f1b84f" stroke="#6f241d" strokeWidth=".6" /> : <circle r={unit.kind === "guardian" ? 1.35 : 1.05} fill={unit.team === "blue" ? "#74b9f2" : "#e26b61"} stroke="#091012" strokeWidth=".35" />}
        </g>)}
        {!hud.units.find(unit => unit.kind === "player")?.dead && <g transform={`translate(${hud.playerX / MAP_SCALE} ${hud.playerZ / MAP_SCALE})`}>
          <circle r="2" fill="#f4e9c9" stroke="#2b8bd2" strokeWidth=".8" />
          <line x1="0" y1="0" x2={Math.sin(hud.playerYaw) * 4} y2={Math.cos(hud.playerYaw) * 4} stroke="#fff4cf" strokeWidth=".8" />
        </g>}
      </svg>
      <div className="minimap-legend"><span className="blue-dot" /> LYS <span className="red-dot" /> CORBEAU</div>
    </div>
  );
}

interface Splat { style: CSSProperties; drips: CSSProperties[] }
let splatBatch = 0;
function makeSplat(): Splat {
  const side = Math.floor(Math.random() * 4), along = 4 + Math.random() * 92, size = 90 + Math.random() * 190, edge = -size * (.3 + Math.random() * .25);
  const style = { width: size, height: size * (.75 + Math.random() * .5), ["--r" as string]: `${Math.random() * 360}deg` } as CSSProperties;
  if (side === 0) Object.assign(style, { left: `${along}%`, top: edge });
  else if (side === 1) Object.assign(style, { left: `${along}%`, bottom: edge });
  else if (side === 2) Object.assign(style, { top: `${along}%`, left: edge });
  else Object.assign(style, { top: `${along}%`, right: edge });
  const drips = side === 0 ? Array.from({ length: Math.random() < .6 ? 2 : 1 }, () => ({ left: `calc(${along}% + ${size * (.25 + Math.random() * .5)}px)`, top: size * .25, height: 50 + Math.random() * 110 })) : [];
  return { style, drips };
}

// Red edge flash + blood splatters that appear on every hit, plus permanent stains at low health.
function BloodOverlay({ hit, health }: { hit: number; health: number }) {
  const [batches, setBatches] = useState<{ id: number; items: Splat[] }[]>([]);
  const previous = useRef(0);
  useEffect(() => {
    if (hit > previous.current + .18) {
      const id = ++splatBatch, count = hit > .7 ? 6 : 2;
      setBatches(list => [...list.slice(-4), { id, items: Array.from({ length: count }, makeSplat) }]);
      window.setTimeout(() => setBatches(list => list.filter(item => item.id !== id)), 4600);
    }
    previous.current = hit;
  }, [hit]);
  const low = Math.max(0, Math.min(1, (55 - health) / 55));
  return <div className="blood-layer">
    {low > 0 && <div className="blood-low" style={{ opacity: low }} />}
    {batches.flatMap(batch => batch.items.flatMap((splat, i) => [
      <div key={`${batch.id}-${i}`} className="blood-splat" style={splat.style} />,
      ...splat.drips.map((drip, j) => <i key={`${batch.id}-${i}-${j}`} className="blood-drip" style={drip} />),
    ]))}
  </div>;
}

export default function GameHud({ hud, game, feed, muted, onMute }: { hud: HudSnapshot; game: BattleGame; feed: { id: number; text: string; tone: string }[]; muted: boolean; onMute: () => void }) {
  const healthPercent = hud.health / hud.maxHealth * 100;
  const staminaPercent = hud.stamina / hud.maxStamina * 100;
  return (
    <div className="hud-root">
      <div className="damage-vignette" style={{ opacity: Math.min(1, Math.max(hud.hitFlash * .9, healthPercent < 30 ? .35 + Math.sin(hud.elapsed * 4) * .1 : 0)) }} />
      <BloodOverlay hit={hud.hitFlash} health={healthPercent} />
      <header className="battle-header">
        <div className="team-score blue-score">
          <div className="team-orb">L</div><div className="score-copy"><span>ORDRE DU LYS</span><strong>{hud.blueScore}</strong></div>
          <div className="score-track"><i style={{ width: `${hud.blueScore / hud.scoreTarget * 100}%` }} /></div>
        </div>
        <div className="capture-strip">
          {hud.points.map(point => <div key={point.id} className={`capture-chip ${point.owner} ${point.contested ? "contested" : ""} ${!point.active ? "locked-point" : ""}`}>
            <span>{point.id}</span><i style={{ width: `${Math.abs(point.progress)}%`, background: point.progress >= 0 ? "#68aef0" : "#d96459" }} />
          </div>)}
          <div className="score-target">OBJECTIF {hud.mode === "conquest" ? hud.scoreTarget : `${Math.min(hud.stage, 4)}/4`}</div>
        </div>
        <div className="team-score red-score">
          <div className="score-track"><i style={{ width: `${hud.redScore / hud.scoreTarget * 100}%` }} /></div>
          <div className="score-copy"><span>COMPAGNIE ROUGE</span><strong>{hud.redScore}</strong></div><div className="team-orb">C</div>
        </div>
      </header>
      <div className="objective-banner"><Flag size={13} /><span>{hud.objective}</span></div>
      <div className="hud-top-actions">
        <button onClick={onMute} aria-label="Son">{muted ? <VolumeX size={18} /> : <Volume2 size={18} />}</button>
        <button onClick={() => game.togglePause(true)} aria-label="Pause"><Pause size={18} /></button>
      </div>
      <Minimap hud={hud} />
      {hud.boss && <div className="boss-hud">
        <div className="boss-title"><span>GÉNÉRAL ENNEMI</span><strong>{hud.boss.name}</strong><em>PHASE {hud.boss.phase}/3</em></div>
        <div className="boss-track"><i style={{ width: `${hud.boss.health / hud.boss.maxHealth * 100}%` }} /><b style={{ left: "33%" }} /><b style={{ left: "66%" }} /></div>
      </div>}
      <div className="kill-feed">{feed.map(event => <div key={event.id} className={`feed-${event.tone}`}>{event.text}</div>)}</div>
      {hud.target && hud.target.screenX > -10 && hud.target.screenX < 110 && <div className="target-reticle" style={{ left: `${hud.target.screenX}%`, top: `${hud.target.screenY}%` }}>
        <div className="reticle-diamond" /><span>{hud.target.name} · {Math.round(hud.target.distance)} m</span>
        <div><i style={{ width: `${hud.target.health / hud.target.maxHealth * 100}%` }} /></div>
      </div>}
      <div className="player-panel">
        <div className="player-title"><span className="level-crest">L</span><div><strong>CHEVALIER DU LYS</strong><small>{hud.kills} victoires · {hud.captures} captures {hud.combo > 1 && <b>SÉRIE ×{hud.combo}</b>}</small></div></div>
        <div className="resource-row health-row"><Heart size={16} /><div className="resource-track"><i style={{ width: `${healthPercent}%` }} /><span>{Math.ceil(hud.health)} / {hud.maxHealth}</span></div></div>
        <div className="resource-row stamina-row"><Zap size={15} /><div className="resource-track"><i style={{ width: `${staminaPercent}%` }} /><span>{Math.ceil(hud.stamina)}</span></div></div>
        <div className="player-inventory">
          <span><FlaskConical size={14} /> {hud.potions}</span>
          <span className={hud.blocking ? "active-buff" : ""}><Shield size={14} /> {hud.blocking ? "GARDE" : "L"}</span>
          {hud.mode === "siege" && <span><Skull size={14} /> {hud.lives} VIES</span>}
          {hud.buffTime > 0 && <span className="active-buff"><Sparkles size={14} /> {hud.buffTime.toFixed(1)} s</span>}
        </div>
      </div>
      <div className="special-meter"><div className={hud.special >= 100 ? "special-ready" : ""}><Sparkles size={18} /><span>CRI DU LYS</span><b>{Math.floor(hud.special)}%</b></div><section><i style={{ width: `${hud.special}%` }} /></section></div>
      <div className="desktop-hints"><span><kbd>ZQSD</kbd> Se déplacer</span><span><kbd>J</kbd> Attaque</span><span><kbd>K</kbd> Lourd</span><span><kbd>L / clic droit</kbd> Garde</span><span><kbd>Espace</kbd> Esquive</span><span><kbd>Q</kbd> Cible</span><span><kbd>R</kbd> Cri</span></div>
      <TouchControls game={game} special={hud.special} potions={hud.potions} />
      {hud.respawn > 0 && <div className="death-overlay"><Skull size={42} /><h2>VOUS ÊTES TERRASSÉ</h2><p>{hud.mode === "siege" && hud.lives <= 0 ? "La bannière vacille…" : `Retour au combat dans ${hud.respawn.toFixed(1)} s`}</p></div>}
      <div className="battle-time">{Math.floor(hud.elapsed / 60).toString().padStart(2, "0")}:{Math.floor(hud.elapsed % 60).toString().padStart(2, "0")} <span><Swords size={12} /> {hud.kills}</span></div>
    </div>
  );
}
