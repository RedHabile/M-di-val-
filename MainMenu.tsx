import { useState } from "react";
import { BookOpen, Check, ChevronRight, Coins, Crown, Flag, LockKeyhole, Shield, Sparkles, Sword, Swords, Trophy, Volume2, VolumeX, X, Zap } from "lucide-react";
import { LEVEL_XP, UPGRADE_INFO, WEAPONS, levelFromXp, upgradeCost, type Difficulty, type GameMode, type Profile, type Upgrades, type WeaponId } from "./types";

function LilyMark({ size = 42 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true"><path d="M32 4C25 16 24 25 29 34C24 29 17 20 10 22C15 28 16 35 12 41C20 39 25 42 28 47L25 55H39L36 47C39 42 44 39 52 41C48 35 49 28 54 22C47 20 40 29 35 34C40 25 39 16 32 4Z" fill="currentColor"/><path d="M22 36H42M27 58H37" stroke="currentColor" strokeWidth="3"/></svg>;
}

interface Props {
  profile: Profile;
  setProfile: (update: (profile: Profile) => Profile) => void;
  mode: GameMode;
  setMode: (mode: GameMode) => void;
  difficulty: Difficulty;
  setDifficulty: (difficulty: Difficulty) => void;
  scoreTarget: number;
  setScoreTarget: (value: number) => void;
  teamLives: number;
  setTeamLives: (value: number) => void;
  teamSize: number;
  setTeamSize: (value: number) => void;
  onStart: () => void;
  muted: boolean;
  onMute: () => void;
}

export default function MainMenu({ profile, setProfile, mode, setMode, difficulty, setDifficulty, scoreTarget, setScoreTarget, teamLives, setTeamLives, teamSize, setTeamSize, onStart, muted, onMute }: Props) {
  const [panel, setPanel] = useState<"none" | "armory" | "help" | "setup">("none");
  const level = levelFromXp(profile.xp), levelProgress = profile.xp % LEVEL_XP;
  const buy = (key: keyof Upgrades) => {
    setProfile(current => {
      const rank = current.upgrades[key], cost = upgradeCost(rank);
      if (rank >= 5 || current.gold < cost) return current;
      return { ...current, gold: current.gold - cost, upgrades: { ...current.upgrades, [key]: rank + 1 } };
    });
  };
  const equip = (weapon: WeaponId) => {
    if (level < WEAPONS[weapon].level) return;
    setProfile(current => ({ ...current, weapon }));
  };
  return (
    <div className="main-menu">
      <div className="menu-shade" />
      <div className="menu-topbar">
        <div className="studio-tag"><LilyMark size={28} /><span>ASTER FORGE <b>PRÉSENTE</b></span></div>
        <div className="menu-profile">
          <div className="profile-level"><small>NIVEAU</small><strong>{level}</strong></div>
          <div className="profile-progress"><span>RANG DE {level < 3 ? "ÉCUYER" : level < 6 ? "CHEVALIER" : "CHAMPION"}</span><section><i style={{ width: `${levelProgress / LEVEL_XP * 100}%` }} /></section><small>{levelProgress} / {LEVEL_XP} XP</small></div>
          <div className="gold-count"><Coins size={17} /><strong>{profile.gold.toLocaleString("fr-FR")}</strong></div>
          <button className="round-menu-button" onClick={onMute} aria-label="Couper le son">{muted ? <VolumeX size={19} /> : <Volume2 size={19} />}</button>
        </div>
      </div>
      <main className="menu-content">
        <div className="menu-eyebrow"><span /> BATAILLE MÉDIÉVALE 3D <span /></div>
        <div className="game-logo"><LilyMark size={64} /><h1>WAR <em>THE</em><br /><strong>KNIGHTS</strong></h1></div>
        <p className="game-subtitle">LES BANNIÈRES D’ACIER</p>
        <p className="menu-description">Reprenez les quatre bastions du royaume aux côtés de votre compagnie. Maîtrisez la lame, la parade et l’art de la guerre.</p>
        <div className="menu-stats" aria-label="Statistiques du profil">
          <div><strong>{profile.battles}</strong><span>BATAILLES</span></div>
          <div><strong>{profile.victories}</strong><span>VICTOIRES</span></div>
          <div><strong>{profile.bestScore.toLocaleString("fr-FR")}</strong><span>MEILLEUR SCORE</span></div>
          <div><strong>{teamSize * 2 - 1}</strong><span>COMBATTANTS IA</span></div>
        </div>
        <button className="start-battle" onClick={() => setPanel("setup")}><Swords size={25} /><span>JOUER</span><ChevronRight size={22} /></button>
        <div className="secondary-actions"><button onClick={() => setPanel("armory")}><Shield size={18} /> ARMURERIE</button><button onClick={() => setPanel("help")}><BookOpen size={18} /> GUIDE DE COMBAT</button></div>
      </main>
      <div className="menu-footer"><span><i /> BATAILLE SOLO · {teamSize * 2 - 1} COMBATTANTS IA</span><span>CLAVIER · SOURIS · TACTILE</span><span>PROGRESSION LOCALE</span></div>
      <div className="menu-tip"><Sparkles size={16} /><span>Conseil de maître d’armes</span><p>Une garde levée au dernier instant déclenche une parade parfaite et brise l’élan adverse.</p></div>

      {panel !== "none" && <div className="modal-backdrop" onPointerDown={event => { if (event.target === event.currentTarget) setPanel("none"); }}>
        <section className={`menu-modal ${panel === "armory" ? "armory-modal" : panel === "setup" ? "setup-modal" : "help-modal"}`}>
          <button className="modal-close" onClick={() => setPanel("none")}><X size={22} /></button>
          {panel === "setup" ? <>
            <div className="modal-heading"><Swords size={29} /><div><span>PRÉPARATION DE LA COMPAGNIE</span><h2>CONFIGURER LA BATAILLE</h2><p>Choisissez votre terrain, votre équipement et les règles de la partie.</p></div></div>
            <div className="battle-setup-grid">
              <label className="setup-field"><span>CARTE</span><select value="aster" disabled><option value="aster">Citadelle d’Aster</option></select><small>Une seule carte est actuellement disponible.</small></label>
              <label className="setup-field"><span>MODE DE JEU</span><select value={mode} onChange={event => setMode(event.target.value as GameMode)}><option value="conquest">Conquête</option><option value="siege">Assaut du château</option></select></label>
              <label className="setup-field"><span>ARME DU JOUEUR</span><select value={profile.weapon} onChange={event => equip(event.target.value as WeaponId)}>{(Object.keys(WEAPONS) as WeaponId[]).map(id => <option key={id} value={id} disabled={level < WEAPONS[id].level}>{WEAPONS[id].name}{level < WEAPONS[id].level ? ` · niveau ${WEAPONS[id].level}` : ""}</option>)}</select></label>
              <label className="setup-field"><span>DIFFICULTÉ</span><select value={difficulty} onChange={event => setDifficulty(event.target.value as Difficulty)}><option value="knight">Chevalier</option><option value="veteran">Vétéran</option><option value="legend">Légende</option></select></label>
              <label className="setup-field setup-wide"><span>SCORE À ATTEINDRE <b>{scoreTarget.toLocaleString("fr-FR")} points</b></span><input type="range" min="800" max="2400" step="200" value={scoreTarget} onChange={event => setScoreTarget(Number(event.target.value))}/></label>
              <label className="setup-field setup-wide"><span>COMBATTANTS PAR ÉQUIPE <b>{teamSize} joueurs</b></span><input type="range" min="2" max="32" step="1" value={teamSize} onChange={event => setTeamSize(Number(event.target.value))}/><small>Effectif total de chaque camp, vous compris dans l’équipe du Lys.</small></label>
              <label className="setup-field setup-wide"><span>RÉAPPARITIONS PAR ÉQUIPE <b>{teamLives}</b></span><input type="range" min="1" max="128" step="1" value={teamLives} onChange={event => setTeamLives(Number(event.target.value))}/><small>Réserve commune à toute l’équipe. Valeur conseillée : au moins {teamSize}, soit une réserve de renforts équivalente à un effectif complet.</small></label>
            </div>
            <div className="setup-actions"><button onClick={() => setPanel("none")}>ANNULER</button><button className="setup-launch" onClick={() => { setPanel("none"); onStart(); }}><Swords size={18}/> LANCER LA PARTIE</button></div>
          </> : panel === "armory" ? <>
            <div className="modal-heading"><Shield size={29} /><div><span>FORGE DE LA GARNISON</span><h2>ARMURERIE</h2><p>Améliorations permanentes, appliquées à votre prochaine bataille.</p></div><div className="modal-gold"><Coins size={18} /> {profile.gold.toLocaleString("fr-FR")}</div></div>
            <div className="armory-grid">
              <div className="weapon-vault"><h3><Sword size={18} /> LAMES DE L’ORDRE</h3>{(Object.keys(WEAPONS) as WeaponId[]).map(id => {
                const weapon = WEAPONS[id], locked = level < weapon.level, equipped = profile.weapon === id;
                return <button key={id} disabled={locked} onClick={() => equip(id)} className={`weapon-card ${equipped ? "equipped" : ""}`}>
                  <div className="weapon-icon">{locked ? <LockKeyhole size={23} /> : <Sword size={25} />}</div>
                  <div><strong>{weapon.name}</strong><p>{weapon.description}</p><span>DÉGÂTS ×{weapon.damage.toFixed(2)} · VITESSE ×{weapon.speed.toFixed(2)} · ALLONGE +{weapon.reach.toFixed(2)}</span></div>
                  <em>{locked ? `NIVEAU ${weapon.level}` : equipped ? "ÉQUIPÉE" : "ÉQUIPER"}</em>
                </button>;
              })}</div>
              <div className="upgrade-vault"><h3><Zap size={18} /> RENFORCEMENTS</h3>{(Object.keys(UPGRADE_INFO) as (keyof Upgrades)[]).map(key => {
                const rank = profile.upgrades[key], cost = upgradeCost(rank), maxed = rank >= 5;
                return <div className="upgrade-row" key={key}><div><strong>{UPGRADE_INFO[key].name}</strong><p>{UPGRADE_INFO[key].detail}</p><span className="rank-pips">{[0, 1, 2, 3, 4].map(i => <i key={i} className={i < rank ? "filled" : ""} />)}</span></div><button disabled={maxed || profile.gold < cost} onClick={() => buy(key)}>{maxed ? "MAX" : <><Coins size={13} />{cost}</>}</button></div>;
              })}</div>
            </div>
            <div className="armory-summary"><span>PV <b>{180 + profile.upgrades.vitality * 12}</b></span><span>ENDURANCE <b>{100 + profile.upgrades.stamina * 10}</b></span><span>DÉGÂTS <b>+{profile.upgrades.damage * 6}%</b></span><span>ARMURE <b>{12 + profile.upgrades.armor * 3}%</b></span></div>
          </> : <>
            <div className="modal-heading"><BookOpen size={29} /><div><span>MANUEL DU CHEVALIER</span><h2>GUIDE DE COMBAT</h2><p>Chaque action consomme ou restaure de vraies ressources en jeu.</p></div></div>
            <div className="help-grid">
              <div><h3>COMMANDES</h3><p><kbd>ZQSD / WASD</kbd><span>Déplacement relatif à la caméra</span></p><p><kbd>Souris / glissement</kbd><span>Orienter la caméra</span></p><p><kbd>J / clic gauche</kbd><span>Taille rapide, enchaînable</span></p><p><kbd>K / clic molette</kbd><span>Frappe lourde, brise la garde</span></p><p><kbd>L / clic droit</kbd><span>Maintenir le bouclier</span></p><p><kbd>Espace</kbd><span>Roulade avec invulnérabilité</span></p><p><kbd>Q · R · H</kbd><span>Cible · Cri du Lys · Potion</span></p></div>
              <div><h3>ART DE LA GUERRE</h3><article><Shield size={19} /><p><strong>Parade parfaite</strong>Levez la garde moins de 0,23 s avant l’impact. L’ennemi est étourdi et votre cri se charge.</p></article><article><Zap size={19} /><p><strong>Endurance</strong>Attaques, esquives et courses la consomment. Une garde sans endurance est brisée.</p></article><article><Flag size={19} /><p><strong>Captures</strong>La supériorité numérique dans le cercle fait progresser la bannière. Une zone disputée est gelée.</p></article><article><Crown size={19} /><p><strong>Général Morcant</strong>Trois phases. Les zones rouges annoncent un impact réel : esquivez ou quittez le cercle.</p></article></div>
              <div><h3>COMPAGNIES</h3><ul><li><b>Épéistes</b> — tailles, esquives et parades équilibrées.</li><li><b>Gardiens</b> — armure lourde, défense des bannières.</li><li><b>Pillards</b> — haches rapides et frappes puissantes.</li><li><b>Piquiers</b> — estoc long, maintiennent leurs distances.</li><li><b>Arbalétriers</b> — projectiles balistiques et repli.</li></ul><p className="mobile-help">Sur mobile : joystick à gauche, regard par glissement sur le champ de bataille, boutons d’action à droite.</p></div>
            </div>
          </>}
        </section>
      </div>}
    </div>
  );
}

export function ResultScreen({ result, oldLevel, newLevel, onRestart, onMenu }: { result: import("./types").MatchResult; oldLevel: number; newLevel: number; onRestart: () => void; onMenu: () => void }) {
  return <div className="result-screen"><div className={`result-card ${result.victory ? "victory" : "defeat"}`}>
    <div className="result-emblem">{result.victory ? <Trophy size={46} /> : <Shield size={46} />}</div><span className="result-kicker">LA BATAILLE EST TERMINÉE</span><h2>{result.victory ? "VICTOIRE" : "DÉFAITE"}</h2><p>{result.reason}</p>
    <div className="result-score"><span>ORDRE DU LYS <b>{result.blueScore}</b></span><i>—</i><span><b>{result.redScore}</b> COMPAGNIE ROUGE</span></div>
    <div className="result-stats"><div><strong>{result.kills}</strong><span>ENNEMIS TERRASSÉS</span></div><div><strong>{result.captures}</strong><span>POINTS PRIS</span></div><div><strong>{result.deaths}</strong><span>MORTS</span></div><div><strong>{Math.floor(result.elapsed / 60)}:{Math.floor(result.elapsed % 60).toString().padStart(2, "0")}</strong><span>DURÉE</span></div></div>
    <div className="result-rewards"><span><Sparkles size={18} /> +{result.xpEarned} XP</span><span><Coins size={18} /> +{result.goldEarned} OR</span>{newLevel > oldLevel && <strong><Crown size={18} /> NIVEAU {newLevel} ATTEINT</strong>}</div>
    <div className="result-actions"><button onClick={onRestart}><Swords size={19} /> REJOUER</button><button onClick={onMenu}>RETOUR AU QUARTIER</button></div>
  </div></div>;
}
