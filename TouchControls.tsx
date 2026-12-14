import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Crosshair, FlaskConical, Shield, Sparkles, Sword, Swords, Wind } from "lucide-react";
import type { BattleGame } from "../game/BattleGame";

function Joystick({ game }: { game: BattleGame }) {
  const base = useRef<HTMLDivElement>(null);
  const pointer = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  const update = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = base.current!.getBoundingClientRect();
    let x = event.clientX - (rect.left + rect.width / 2), y = event.clientY - (rect.top + rect.height / 2);
    const radius = rect.width * .34, length = Math.hypot(x, y);
    if (length > radius) { x = x / length * radius; y = y / length * radius; }
    setKnob({ x, y }); game.setMove(x / radius, -y / radius);
  };
  const down = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault(); event.stopPropagation(); pointer.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId); update(event);
  };
  const move = (event: ReactPointerEvent<HTMLDivElement>) => { if (event.pointerId === pointer.current) { event.preventDefault(); update(event); } };
  const up = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerId !== pointer.current) return;
    pointer.current = null; setKnob({ x: 0, y: 0 }); game.setMove(0, 0);
  };
  return (
    <div ref={base} className="joystick" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div className="joystick-runes" />
      <div className="joystick-knob" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}><span /></div>
      <span className="joystick-label">DÉPLACEMENT</span>
    </div>
  );
}

type Action = "attack" | "heavy" | "dodge" | "special" | "potion" | "lock";
function ActionButton({ game, action, label, className = "", children, disabled = false }: { game: BattleGame; action: Action; label: string; className?: string; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button className={`action-button ${className}`} disabled={disabled} aria-label={label}
      onPointerDown={event => { event.preventDefault(); event.stopPropagation(); if (!disabled) game.action(action); }}>
      {children}<small>{label}</small>
    </button>
  );
}

export default function TouchControls({ game, special, potions }: { game: BattleGame; special: number; potions: number }) {
  const releaseBlock = (event: ReactPointerEvent<HTMLButtonElement>) => { event.preventDefault(); event.stopPropagation(); game.setBlock(false); };
  return (
    <div className="touch-controls">
      <Joystick game={game} />
      <div className="touch-actions">
        <ActionButton game={game} action="lock" label="CIBLE" className="action-small action-lock"><Crosshair size={19} /></ActionButton>
        <ActionButton game={game} action="potion" label={`SOIN ${potions}`} className="action-small action-potion" disabled={potions <= 0}><FlaskConical size={19} /></ActionButton>
        <ActionButton game={game} action="special" label="CRI" className={`action-special ${special >= 100 ? "action-ready" : ""}`} disabled={special < 100}>
          <Sparkles size={21} /><span className="action-charge" style={{ height: `${special}%` }} />
        </ActionButton>
        <ActionButton game={game} action="dodge" label="ESQUIVE" className="action-dodge"><Wind size={24} /></ActionButton>
        <button className="action-button action-block" aria-label="Garde"
          onPointerDown={event => { event.preventDefault(); event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId); game.setBlock(true); }}
          onPointerUp={releaseBlock} onPointerCancel={releaseBlock} onLostPointerCapture={() => game.setBlock(false)}>
          <Shield size={25} /><small>GARDE</small>
        </button>
        <ActionButton game={game} action="heavy" label="LOURD" className="action-heavy"><Swords size={26} /></ActionButton>
        <ActionButton game={game} action="attack" label="ATTAQUE" className="action-attack"><Sword size={31} /></ActionButton>
      </div>
    </div>
  );
}
