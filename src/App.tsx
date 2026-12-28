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
  const [adminPin, setAdminPin] = useState("");
  const [extraNames, setExtraNames] = useState("");
  const [draftSession, setDraftSession] = useState<any>(null);
  const [draftBusy, setDraftBusy] = useState(false);
  const [draftNotice, setDraftNotice] = useState("");
  const [showScoring, setShowScoring] = useState(false);
  const [scoreOne, setScoreOne] = useState(0);
  const [scoreTwo, setScoreTwo] = useState(0);
  const [playerStats, setPlayerStats] = useState<Record<string, { goals: number; assists: number; position: Player["position"] }>>({});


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

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let alive = true;
    const loadDraft = async () => {
      const { data, error } = await client.functions.invoke("trial-draft", { body: { action: "state" } });
      if (!error && alive) setDraftSession(data?.session ?? null);
    };
    void loadDraft();
    const channel = client.channel("monday-league-draft")
      .on("postgres_changes", { event: "*", schema: "public", table: "draft_sessions" }, () => { void loadDraft(); })
      .subscribe();
    return () => { alive = false; void client.removeChannel(channel); };
  }, []);

  async function startTrialDraft() {
    if (!supabase) return;
    setDraftBusy(true); setDraftNotice("");
    const { data, error } = await supabase.functions.invoke("trial-draft", {
      body: { action: "start", pin: adminPin, extraNames: extraNames.split("\\n").map(x => x.trim()).filter(Boolean) }
    });
    if (error || data?.error) setDraftNotice(data?.error || error?.message || "Could not start the draft.");
    else { setDraftSession(data.session); setDraftNotice("Draft started. Captains were selected at random."); }
    setDraftBusy(false);
  }

  async function makeDraftPick(playerId: string) {
    if (!supabase) return;
    setDraftBusy(true); setDraftNotice("");
    const { data, error } = await supabase.functions.invoke("trial-draft", { body: { action: "pick", pin: adminPin, playerId } });
    if (error || data?.error) setDraftNotice(data?.error || error?.message || "Could not save this pick.");
    else { setDraftSession(data.session); setDraftNotice("Pick saved."); }
    setDraftBusy(false);
  }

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
      <section className="panel draft-panel">
        <div className="section-kicker">04 / TRIAL MODE</div>
        <h2>Start the team draft.</h2>
        <p className="muted">Trial mode: tap IN is not scheduled yet, so registered players are used as the available pool. Start manually when enough players have joined.</p>
        <label htmlFor="admin-pin">TOMZ ADMIN PIN</label>
        <input id="admin-pin" className="admin-input" type="password" inputMode="numeric" value={adminPin} onChange={e => setAdminPin(e.target.value)} placeholder="Admin PIN" />
        <label htmlFor="extra-names" className="extra-label">EXTRA PLAYERS (ONE NAME PER LINE, OPTIONAL)</label>
        <textarea id="extra-names" className="admin-textarea" value={extraNames} onChange={e => setExtraNames(e.target.value)} placeholder={"Add names if you need to reach 13 players"} />
        <button className="submit" type="button" disabled={draftBusy || !adminPin} onClick={startTrialDraft}>{draftBusy ? "PLEASE WAIT…" : "START RANDOM CAPTAINS & DRAFT"}</button>
        {draftNotice && <div className="notice">{draftNotice}</div>}
        {draftSession && (() => {
          const pool = draftSession.participants || [];
          const picks = draftSession.picks || [];
          const one = pool.find((p: any) => p.id === draftSession.captain_one_id);
          const two = pool.find((p: any) => p.id === draftSession.captain_two_id);
          const remaining = pool.filter((p: any) => !picks.some((x: any) => x.player_id === p.id));
          const teamOne = picks.filter((x: any) => x.team === 1).map((x: any) => pool.find((p: any) => p.id === x.player_id)).filter(Boolean);
          const teamTwo = picks.filter((x: any) => x.team === 2).map((x: any) => pool.find((p: any) => p.id === x.player_id)).filter(Boolean);
          const nextTeam = picks.length === 2 ? 1 : picks.length === 3 || picks.length === 4 ? 2 : (picks.length % 2 === 1 ? 1 : 2);
          if (showScoring && draftSession.status === "complete") {
            const allPlayers = [...teamOne.map((p: any) => ({ ...p, team: 1 })), ...teamTwo.map((p: any) => ({ ...p, team: 2 }))];
            const outcome = scoreOne > scoreTwo ? 1 : scoreTwo > scoreOne ? 2 : 0;
            const setStat = (id: string, field: "goals" | "assists" | "position", value: number | Player["position"]) => {
              setPlayerStats(prev => ({ ...prev, [id]: { goals: 0, assists: 0, position: "MF", ...prev[id], [field]: value } }));
            };
            return <div className="scoring-screen">
              <div className="scoring-top"><div><div className="section-kicker">TRIAL MODE / LIVE MATCH</div><h3>Record the match.</h3></div><span className="trial-pill">NOT SAVED</span></div>
              <p className="muted">Preview only — enter the score and player stats to test the scoring layout. Nothing here changes the official league table.</p>
              <div className="scoreboard">
                <div className="score-team"><b>TEAM 1</b><strong>{scoreOne}</strong><input aria-label="Team 1 goals" type="number" min="0" value={scoreOne} onChange={e => setScoreOne(Math.max(0, Number(e.target.value)))} /></div>
                <div className="score-vs">VS</div>
                <div className="score-team"><b>TEAM 2</b><strong>{scoreTwo}</strong><input aria-label="Team 2 goals" type="number" min="0" value={scoreTwo} onChange={e => setScoreTwo(Math.max(0, Number(e.target.value)))} /></div>
              </div>
              <div className="match-result">{outcome === 0 ? "DRAW — 1 BASE POINT EACH" : "TEAM " + outcome + " WIN — 3 BASE POINTS"}</div>
              <div className="stat-entry-list">
                {allPlayers.map((p: any) => {
                  const st = playerStats[p.id] || { goals: 0, assists: 0, position: p.position || "MF" };
                  return <div className="stat-entry" key={p.id}>
                    <div className="stat-player"><span>{p.nickname}</span><small>TEAM {p.team}</small></div>
                    <select aria-label={p.nickname + " position"} value={st.position} onChange={e => setStat(p.id, "position", e.target.value as Player["position"])}>
                      {positions.map(pos => <option key={pos.code} value={pos.code}>{pos.code}</option>)}
                    </select>
                    <label>GOALS<input type="number" min="0" value={st.goals} onChange={e => setStat(p.id, "goals", Math.max(0, Number(e.target.value)))}/></label>
                    <label>ASSISTS<input type="number" min="0" value={st.assists} onChange={e => setStat(p.id, "assists", Math.max(0, Number(e.target.value)))}/></label>
                  </div>;
                })}
              </div>
              <div className="scoring-actions"><button type="button" className="secondary-action" onClick={() => setShowScoring(false)}>BACK TO TEAMS</button><span>Trial preview · no points are saved</span></div>
            </div>;
          }
          return <div className="draft-live">
            <div className="captains"><div><small>CAPTAIN 1 · FIRST PICK</small><b>{one?.nickname}</b></div><div><small>CAPTAIN 2 · SECOND PICK</small><b>{two?.nickname}</b></div></div>
            <div className="draft-teams"><div><h3>TEAM 1</h3>{teamOne.map((p: any) => <p key={p.id}>{p.nickname}</p>)}</div><div><h3>TEAM 2</h3>{teamTwo.map((p: any) => <p key={p.id}>{p.nickname}</p>)}</div></div>
            <div className="draft-turn">NEXT PICK: TEAM {nextTeam} {draftSession.status === "complete" ? "· DRAFT COMPLETE" : ""}</div>
            {draftSession.status !== "complete" && <div className="available-picks"><b>AVAILABLE PLAYERS</b>{remaining.map((p: any) => <button key={p.id} type="button" disabled={draftBusy || !adminPin} onClick={() => makeDraftPick(p.id)}>{p.nickname} <span>→ TEAM {nextTeam}</span></button>)}</div>}
            {draftSession.status === "complete" && <button className="submit start-match-trial" type="button" onClick={() => { setScoreOne(0); setScoreTwo(0); setPlayerStats({}); setShowScoring(true); }}>START MATCH · OPEN SCORING PAGE (TRIAL)</button>}
          </div>;
        })()}
      </section>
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