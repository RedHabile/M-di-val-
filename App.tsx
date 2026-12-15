import { useEffect, useRef, useState } from "react";
import { BookOpen, Coins, Crown, Home, Pause, RotateCcw, Shield, Swords, Volume2, VolumeX, X } from "lucide-react";
import { BattleGame } from "./BattleGame";
import GameHud from "./GameHud";
import MainMenu, { ResultScreen } from "./MainMenu";
import { DEFAULT_PROFILE, levelFromXp, type Difficulty, type FeedEvent, type GameMode, type HudSnapshot, type MatchResult, type Profile } from "./types";

const STORAGE_KEY = "war-the-knights-profile-v1";
function loadProfile(): Profile {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null") as Partial<Profile> | null;
    if (!saved) return structuredClone(DEFAULT_PROFILE);
    return {
      ...structuredClone(DEFAULT_PROFILE), ...saved,
      upgrades: { ...DEFAULT_PROFILE.upgrades, ...(saved.upgrades || {}) },
      weapon: saved.weapon && ["arming", "longsword", "flamberge", "bow"].includes(saved.weapon) ? saved.weapon : "arming",
    };
  } catch { return structuredClone(DEFAULT_PROFILE); }
}

type Screen = "menu" | "playing" | "result";

export default function App() {
  const mount = useRef<HTMLDivElement>(null);
  const gameRef = useRef<BattleGame | null>(null);
  const [session, setSession] = useState(0);
  const [screen, setScreen] = useState<Screen>("menu");
  const [profile, setProfile] = useState<Profile>(loadProfile);
  const profileRef = useRef(profile);
  const [mode, setMode] = useState<GameMode>("conquest");
  const [difficulty, setDifficulty] = useState<Difficulty>("veteran");
  const [scoreTarget, setScoreTarget] = useState(1200);
  const [teamLives, setTeamLives] = useState(16);
  const [teamSize, setTeamSize] = useState(16);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [feed, setFeed] = useState<FeedEvent[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [levelChange, setLevelChange] = useState({ from: 1, to: 1 });
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showPauseHelp, setShowPauseHelp] = useState(false);

  useEffect(() => {
    profileRef.current = profile;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(profile)); } catch { /* Storage can be disabled in private browsing. */ }
  }, [profile]);

  useEffect(() => {
    if (!mount.current) return;
    setLoading(true); setError("");
    let game: BattleGame | null = null;
    try {
      game = new BattleGame(mount.current, {
        onHud: setHud,
        onPauseChange: setPaused,
        onFeed: event => {
          setFeed(current => [...current.slice(-4), event]);
          window.setTimeout(() => setFeed(current => current.filter(item => item.id !== event.id)), 5200);
        },
        onEnd: match => {
          const current = profileRef.current;
          const from = levelFromXp(current.xp);
          const nextProfile: Profile = {
            ...current, xp: current.xp + match.xpEarned, gold: current.gold + match.goldEarned,
            battles: current.battles + 1, victories: current.victories + (match.victory ? 1 : 0), bestScore: Math.max(current.bestScore, match.blueScore),
          };
          profileRef.current = nextProfile; setProfile(nextProfile);
          setLevelChange({ from, to: levelFromXp(nextProfile.xp) }); setResult(match); setScreen("result"); setPaused(false);
        },
      });
      gameRef.current = game; game.setMuted(muted); setLoading(false);
    } catch (reason) {
      console.error("Battlefield startup failed:", reason);
      const detail = reason instanceof Error ? reason.message : String(reason ?? "Erreur inconnue");
      const webglAvailable = (() => {
        try {
          const canvas = document.createElement("canvas");
          return !!(canvas.getContext("webgl2") || canvas.getContext("webgl"));
        } catch { return false; }
      })();
      setError(webglAvailable
        ? `Le moteur 3D n’a pas pu démarrer : ${detail}`
        : "WebGL 2 n’est pas disponible dans cette fenêtre Safari. Fermez les autres onglets lourds, puis rechargez Safari. Si le problème persiste, vérifiez les réglages de contenu et de confidentialité.");
      setLoading(false);
    }
    return () => { game?.dispose(); if (gameRef.current === game) gameRef.current = null; };
    // A session intentionally creates a clean battlefield and a clean preview.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  const updateProfile = (update: (current: Profile) => Profile) => setProfile(current => {
    const next = update(current); profileRef.current = next; return next;
  });
  const startMatch = () => {
    if (!gameRef.current) return;
    setResult(null); setHud(null); setFeed([]); setPaused(false); setShowPauseHelp(false); setScreen("playing");
    gameRef.current.start({ mode, difficulty, scoreTarget, teamLives, teamSize, profile: profileRef.current });
  };
  const returnToMenu = () => {
    setScreen("menu"); setResult(null); setHud(null); setFeed([]); setPaused(false); setShowPauseHelp(false); setSession(value => value + 1);
  };
  const toggleMute = () => {
    setMuted(value => { gameRef.current?.setMuted(!value); return !value; });
  };

  return (
    <div className="game-shell">
      <div className="three-mount" ref={mount} />
      {loading && <div className="loading-screen"><div className="loading-crest"><Shield size={44} /></div><h1>WAR THE KNIGHTS</h1><p>Forge des armures et rassemblement des compagnies…</p><div><i /></div></div>}
      {error && <div className="engine-error"><Shield size={40} /><h2>LE CHAMP DE BATAILLE EST INACCESSIBLE</h2><p>{error}</p><button onClick={() => window.location.reload()}>RECHARGER</button></div>}
      {!loading && !error && screen === "menu" && <MainMenu profile={profile} setProfile={updateProfile} mode={mode} setMode={setMode} difficulty={difficulty} setDifficulty={setDifficulty} scoreTarget={scoreTarget} setScoreTarget={setScoreTarget} teamLives={teamLives} setTeamLives={setTeamLives} teamSize={teamSize} setTeamSize={setTeamSize} onStart={startMatch} muted={muted} onMute={toggleMute} />}
      {!error && screen === "playing" && hud && gameRef.current && <GameHud hud={hud} game={gameRef.current} feed={feed} muted={muted} onMute={toggleMute} />}
      {screen === "playing" && !hud && !loading && <div className="battle-deployment"><Swords size={32} /><span>DÉPLOIEMENT DES BANNIÈRES</span></div>}
      {screen === "result" && result && <ResultScreen result={result} oldLevel={levelChange.from} newLevel={levelChange.to} onRestart={startMatch} onMenu={returnToMenu} />}
      {screen === "playing" && paused && <div className="pause-screen"><div className="pause-card">
        <div className="pause-heading"><Pause size={28} /><div><span>BATAILLE SUSPENDUE</span><h2>PAUSE</h2></div><button onClick={() => gameRef.current?.togglePause(false)}><X size={22} /></button></div>
        <div className="pause-score"><span>LYS <b>{hud?.blueScore ?? 0}</b></span><i>·</i><span><b>{hud?.redScore ?? 0}</b> CORBEAU</span></div>
        <button className="pause-primary" onClick={() => gameRef.current?.togglePause(false)}><Swords size={19} /> REPRENDRE LE COMBAT</button>
        <button onClick={toggleMute}>{muted ? <VolumeX size={18} /> : <Volume2 size={18} />}{muted ? "ACTIVER LE SON" : "COUPER LE SON"}</button>
        <button onClick={() => setShowPauseHelp(value => !value)}><BookOpen size={18} /> COMMANDES</button>
        {showPauseHelp && <div className="pause-help"><p><b>ZQSD</b> Déplacement · <b>Souris</b> Caméra</p><p><b>J</b> Attaque · <b>K</b> Frappe lourde · <b>L</b> Garde</p><p><b>Espace</b> Esquive · <b>Q</b> Verrouiller · <b>R</b> Cri · <b>H</b> Potion</p></div>}
        <button onClick={startMatch}><RotateCcw size={18} /> RECOMMENCER LA BATAILLE</button>
        <button onClick={returnToMenu}><Home size={18} /> QUITTER VERS LE QUARTIER</button>
        <div className="pause-meta"><span><Crown size={13} /> Niveau {levelFromXp(profile.xp)}</span><span><Coins size={13} /> {profile.gold} or</span></div>
      </div></div>}
    </div>
  );
}
