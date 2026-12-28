import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Activity, CheckCircle2, CircleAlert, ShieldCheck, Users } from "lucide-react";
import { hasSupabaseConfig, supabase } from "./supabase";

type Season = { id: string; name: string; status: string; max_players: number };
type Player = { id: string; nickname: string; position: "ST" | "MF" | "DF" | "GK"; created_at: string };

const positions = [
  { code: "ST", name: "Striker", hint: "Attack" },
  { code: "MF", name: "Midfielder", hint: "Midfield" },
  { code: "DF", name: "Defender", hint: "Defence" },
  { code: "GK", name: "Goalkeeper", hint: "Goal" },
] as const;

export default function App() {
  const [season, setSeason] = useState<Season | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [nickname, setNickname] = useState("");
  const [position, setPosition] = useState<Player["position"]>("MF");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const refresh = useCallback(async () => {
    if (!supabase) return;
    const { data: seasons, error: seasonError } = await supabase
      .from("seasons").select("id,name,status,max_players")
      .order("created_at", { ascending: true }).limit(1);
    if (seasonError) throw seasonError;
    const current = seasons?.[0] ?? null;
    setSeason(current);
    if (!current) { setPlayers([]); return; }
    const { data, error } = await supabase.from("players")
      .select("id,nickname,position,created_at")
      .eq("season_id", current.id)
      .order("created_at", { ascending: true });
    if (error) throw error;
    setPlayers((data ?? []) as Player[]);
  }, []);

  useEffect(() => {
    let alive = true;
    if (!supabase) { setLoading(false); return; }
    refresh().catch((e: Error) => {
      if (alive) setNotice({ kind: "error", text: e.message || "Could not load the league." });
    }).finally(() => { if (alive) setLoading(false); });

    const channel = supabase.channel("monday-league-roster")
      .on("postgres_changes", { event: "*", schema: "public", table: "players" }, () => {
        refresh().catch(() => undefined);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "seasons" }, () => {
        refresh().catch(() => undefined);
      })
      .subscribe();

    return () => { alive = false; void supabase?.removeChannel(channel); };
  }, [refresh]);

  const spots = season ? Math.max(0, season.max_players - players.length) : 0;
  const open = season?.status === "registration_open" && spots > 0;

  async function register(e: FormEvent) {
    e.preventDefault();
    setNotice(null);
    const clean = nickname.trim();
    if (!clean) { setNotice({ kind: "error", text: "Enter your nickname first." }); return; }
    if (!season || !supabase || !open) return;
    setSubmitting(true);
    const { error } = await supabase.from("players").insert({
      season_id: season.id, nickname: clean, position
    });
    if (error) {
      const message = error.code === "23505"
        ? "This nickname is already registered. Choose another one."
        : error.message.includes("full") || error.message.includes("14 players")
          ? "All 14 places are taken. Registration is closed."
          : error.message.includes("closed")
            ? "Registration is closed for this season."
            : "Registration failed. Please try again.";
      setNotice({ kind: "error", text: message });
      await refresh().catch(() => undefined);
    } else {
      setNickname("");
      setNotice({ kind: "success", text: "You're in! Your registration is confirmed." });
      await refresh().catch(() => undefined);
    }
    setSubmitting(false);
  }

  if (!hasSupabaseConfig) {
    return <main className="shell"><section className="hero"><div className="brand"><Activity /> MONDAY LEAGUE</div><h1>One league.<br/><span>One champion.</span></h1><div className="panel"><h2>Connect your Supabase project</h2><p>Set the Supabase project URL and publishable key in the deployment environment. Never use a secret or service-role key in this frontend.</p></div></section></main>;
  }

  return (
    <main className="shell">
      <header className="topbar"><div className="brand"><span className="brand-mark"><Activity size={19}/></span> MONDAY LEAGUE</div><div className="live"><i/> LIVE ROSTER</div></header>
      <section className="hero">
        <div className="eyebrow">THE NEW SEASON STARTS HERE</div>
        <h1>Earn your place.<br/><span>Make your mark.</span></h1>
        <p className="intro">Fourteen spots. One squad. Register now and get ready for Monday.</p>
      </section>

      {loading ? <div className="panel loading">Loading league…</div> : !season ? <div className="panel"><h2>No season found</h2><p>Ask the league admin to open a season.</p></div> : (
        <>
          <section className="stats">
            <div className="stat-card"><div className="stat-label"><Users size={15}/> REGISTERED</div><div className="stat-value">{players.length}<small> / {season.max_players}</small></div><div className="progress"><span style={{ width: `${Math.min(100, players.length / season.max_players * 100)}%` }}/></div></div>
            <div className="stat-card"><div className="stat-label"><ShieldCheck size={15}/> SPOTS LEFT</div><div className="stat-value">{spots.toString().padStart(2, "0")}</div><div className="stat-foot">{open ? "Registration is open" : "Registration closed"}</div></div>
          </section>

          <section className="content-grid">
            <form className="panel register" onSubmit={register}>
              <div className="section-kicker">01 / JOIN THE ROSTER</div><h2>Claim your spot.</h2><p className="muted">Choose your nickname and your main position for the whole season.</p>
              <label htmlFor="nickname">YOUR NICKNAME</label>
              <input id="nickname" value={nickname} onChange={e => setNickname(e.target.value)} maxLength={24} placeholder="e.g. The Wall" disabled={!open || submitting} />
              <div className="field-head"><label>YOUR POSITION</label><span>FIXED FOR THE SEASON</span></div>
              <div className="positions">
                {positions.map(p => <button type="button" key={p.code} className={`position ${position === p.code ? "selected" : ""}`} onClick={() => setPosition(p.code)} disabled={!open || submitting}><b>{p.code}</b><span>{p.name}</span><small>{p.hint}</small></button>)}
              </div>
              <button className="submit" type="submit" disabled={!open || submitting}>{submitting ? "REGISTERING…" : open ? "CONFIRM MY SPOT" : "REGISTRATION CLOSED"}</button>
              {notice && <div className={`notice ${notice.kind}`}><span>{notice.kind === "success" ? <CheckCircle2 size={17}/> : <CircleAlert size={17}/>}</span>{notice.text}</div>}
              <div className="secure"><ShieldCheck size={14}/> Duplicate nicknames and over-capacity registrations are blocked.</div>
            </form>

            <section className="panel roster">
              <div className="roster-head"><div><div className="section-kicker">02 / THE SQUAD</div><h2>Who's in.</h2></div><span className="count">{players.length} / 14</span></div>
              <div className="roster-list">
                {players.length === 0 ? <div className="empty">Your name could be first on the list.</div> : players.map((p, i) => <div className="player-row" key={p.id}><span className="number">{String(i + 1).padStart(2, "0")}</span><span className="player-name">{p.nickname}</span><span className={`tag ${p.position.toLowerCase()}`}>{p.position}</span></div>)}
              </div>
              <div className="roster-foot"><span><i/> Updates live</span><span>{spots} {spots === 1 ? "place" : "places"} remaining</span></div>
            </section>
          </section>
        </>
      )}
      <section className="panel rules-panel">
        <div className="section-kicker">03 / LEAGUE RULES</div>
        <h2>How points work.</h2>
        <div className="rules-grid">
          <div className="rule-block">
            <h3>BASE POINTS</h3>
            <p><b>Win</b> 3 pts <span>·</span> <b>Draw</b> 1 pt <span>·</span> <b>Loss</b> 0 pts</p>
          </div>
          <div className="rule-block">
            <h3>POSITION BONUS — WIN ONLY</h3>
            <p><b>ST:</b> +1 per goal · <b>MF:</b> +1 per assist</p>
            <p><b>DF / GK:</b> clean sheet +3 · 1 conceded +2 · 2 conceded +1 · 3+ conceded +0</p>
            <small>Position bonuses are awarded only when the player's team wins.</small>
          </div>
          <div className="rule-block">
            <h3>ABSENCE BENEFIT</h3>
            <p>For every match-week missed, the player gets a <b>×1.5 points multiplier</b> for one match-week after returning.</p>
            <small>The multiplier applies to the full points earned that week, including position bonuses. It is used for the same number of weeks as the player missed.</small>
            <p className="example">Example: Miss 2 weeks → first 2 weeks after return, 10 points become 15; 5 points become 7.5.</p>
          </div>
        </div>
      </section>
      <footer>MONDAY LEAGUE <span>·</span> PLAY FAIR. PLAY TO WIN.</footer>
    </main>
  );
}