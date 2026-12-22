import { useState } from "react";
import type { BoardSize, GameMode, NewGameOptions, StoneColor } from "../contracts/protocol";
import { formatRankedPhaseHint, formatRankLabel, formatTierName, uiLabel } from "../i18n/locale";
import { useGame } from "../state/gameStore";

const MODE_OPTIONS: { id: GameMode; labelKey: string; needsEngine: boolean }[] = [
  { id: "rogue", labelKey: "modeRogue", needsEngine: true },
  { id: "challenge", labelKey: "modeChallenge", needsEngine: true },
  { id: "normal", labelKey: "modeNormal", needsEngine: true },
  { id: "study", labelKey: "modeStudy", needsEngine: true },
  { id: "two_player", labelKey: "modeTwoPlayer", needsEngine: false }
];

const DIFFICULTIES = [
  { id: "easy", labelKey: "diffEasy" },
  { id: "normal", labelKey: "diffNormal" },
  { id: "hard", labelKey: "diffHard" },
  { id: "master", labelKey: "diffMaster" }
];

const AI_STYLES = [
  { id: "balanced", labelKey: "styleBalanced" },
  { id: "territory", labelKey: "styleTerritory" },
  { id: "influence", labelKey: "styleInfluence" },
  { id: "attack", labelKey: "styleAttack" },
  { id: "defense", labelKey: "styleDefense" }
];

export function NewGameModal() {
  const {
    newGameOpen,
    setNewGameOpen,
    status,
    ranks,
    profile,
    localePack,
    settings,
    lastNewGameOpts,
    game,
    startNewGame
  } = useGame();
  const [mode, setMode] = useState<GameMode>(lastNewGameOpts.mode);
  const [ranked, setRanked] = useState<boolean>(lastNewGameOpts.ranked ?? true);
  const [size, setSize] = useState<BoardSize>(lastNewGameOpts.size);
  const [color, setColor] = useState<StoneColor>(lastNewGameOpts.player_color);
  const [difficulty, setDifficulty] = useState<string>(lastNewGameOpts.difficulty);
  const [twoPlayerRogue, setTwoPlayerRogue] = useState<boolean>(lastNewGameOpts.twoPlayerRogue ?? true);
  const [aiRogue, setAiRogue] = useState<boolean>(lastNewGameOpts.ai_rogue);
  const [level, setLevel] = useState<string>(lastNewGameOpts.level);
  const [aiStyle, setAiStyle] = useState<string>(lastNewGameOpts.ai_style);
  const [rules, setRules] = useState<"chinese" | "japanese">(lastNewGameOpts.rules);
  const [komi, setKomi] = useState<number>(lastNewGameOpts.komi);
  const [handicap, setHandicap] = useState<number>(lastNewGameOpts.handicap);
  const [showAdvanced, setShowAdvanced] = useState(false);

  if (!newGameOpen) return null;

  const noKataGo = Boolean(status?.no_katago);

  const handleLaunch = () => {
    const opts: NewGameOptions = {
      ...lastNewGameOpts,
      mode,
      size,
      player_color: color,
      difficulty,
      level,
      komi,
      handicap,
      rules,
      ranked: mode === "rogue" ? ranked : false,
      ai_rogue: mode === "rogue" && !ranked ? aiRogue : false,
      twoPlayerRogue: mode === "two_player" ? twoPlayerRogue : false,
      ai_style: aiStyle,
      ai_level_black: level,
      ai_level_white: level,
      ai_style_black: aiStyle,
      ai_style_white: aiStyle,
      challenge_stage: 1,
      challenge_cards: [],
      challenge_refreshes: 2,
      challenge_limits: { undo: 3, hint: 3, coach: 2 }
    };
    startNewGame(opts);
  };

  return (
    <div
      className="modal-backdrop"
      data-testid="new-game-modal-backdrop"
      onClick={(e) => {
        if (game && e.target === e.currentTarget) setNewGameOpen(false);
      }}
    >
      <div className="modal-card modal-lg" data-testid="new-game-modal" role="dialog">
        <div className="modal-head">
          <div className="modal-head-inline">
            <h2>{uiLabel(settings.locale, "newGameTitle")}</h2>
            <span className={`head-status-chip ${noKataGo ? "is-off" : status?.katago_ready ? "is-ok" : "is-busy"}`}>
              {noKataGo
                ? uiLabel(settings.locale, "engineOffline")
                : status?.katago_ready
                  ? uiLabel(settings.locale, "backendReady", { backend: status.engine_backend || "KataGo" })
                  : uiLabel(settings.locale, "engineBusy")}
            </span>
          </div>
          {game && (
            <button className="modal-close" onClick={() => setNewGameOpen(false)} type="button">
              ✕
            </button>
          )}
        </div>

        <div className="modal-body">
          <div className="mode-grid">
            {MODE_OPTIONS.map((item) => {
              const disabledByNoEngine = noKataGo && item.needsEngine;
              return (
                <button
                  className={`mode-card ${mode === item.id ? "is-selected" : ""} ${disabledByNoEngine ? "is-muted" : ""}`}
                  data-testid={`mode-${item.id}`}
                  key={item.id}
                  onClick={() => setMode(item.id)}
                  type="button"
                >
                  <div className="mode-title">{uiLabel(settings.locale, item.labelKey)}</div>
                </button>
              );
            })}
          </div>

          <div className="setup-rows">
            {mode === "rogue" && (
              <div className="setup-field">
                <label>{uiLabel(settings.locale, "rankedModeLabel")}</label>
                <div className="pill-group">
                  <button
                    className={`pill-btn ${ranked ? "is-active" : ""}`}
                    data-testid="toggle-ranked-on"
                    onClick={() => setRanked(true)}
                    type="button"
                  >
                    {uiLabel(settings.locale, "rankedToggleOn")}
                  </button>
                  <button
                    className={`pill-btn ${!ranked ? "is-active" : ""}`}
                    data-testid="toggle-ranked-off"
                    onClick={() => setRanked(false)}
                    type="button"
                  >
                    {uiLabel(settings.locale, "rankedToggleOff")}
                  </button>
                </div>
              </div>
            )}

            {mode === "rogue" && ranked && profile?.rank && (
              <div className={`ranked-ladder-card tier-${profile.rank.tier_id}`} data-testid="ranked-ladder-card">
                <div className="ranked-ladder-top">
                  <span className={`tier-pill tier-${profile.rank.tier_id}`}>
                    {formatTierName(settings.locale, profile.rank.tier_id, profile.rank.division_roman)}
                  </span>
                  <span className="ranked-lp tabular">
                    {profile.rank.next_lp === null
                      ? `${profile.rank.lp} ${uiLabel(settings.locale, "rankedLpLabel")}`
                      : `${profile.rank.lp} / ${profile.rank.next_lp} ${uiLabel(settings.locale, "rankedLpLabel")}`}
                  </span>
                  <span className="ranked-record tabular">
                    {uiLabel(settings.locale, "rankedRecord", { w: profile.rank.wins, l: profile.rank.losses })}
                  </span>
                  {profile.rank.win_streak >= 2 && (
                    <span className="ranked-streak-pill tabular">
                      {uiLabel(settings.locale, "rankedStreak", { n: profile.rank.win_streak })}
                    </span>
                  )}
                </div>
                <div className="ranked-lp-track">
                  <div
                    className="ranked-lp-fill"
                    style={{
                      width: `${profile.rank.next_lp === null ? 100 : Math.min(100, Math.round((profile.rank.lp / profile.rank.next_lp) * 100))}%`
                    }}
                  />
                </div>
                <div className="ranked-ladder-meta">
                  <span>{formatRankedPhaseHint(settings.locale, profile.rank)}</span>
                  <span className="ranked-opponent tabular">
                    {uiLabel(settings.locale, "rankedCurrentOpponent", {
                      rank: formatRankLabel(settings.locale, localePack, {
                        id: profile.rank.ai_level,
                        label: profile.rank.ai_level
                      })
                    })}
                    {profile.rank.extra_komi > 0
                      ? ` · ${uiLabel(settings.locale, "rankedExtraKomi", { k: profile.rank.extra_komi })}`
                      : ""}
                    {profile.rank.ai_rogue ? ` · ${uiLabel(settings.locale, "rankedAiCardOn")}` : ""}
                  </span>
                </div>
              </div>
            )}

            <div className="setup-field">
              <label>{uiLabel(settings.locale, "boardSizeLabel")}</label>
              <div className="pill-group">
                {([9, 13, 19] as BoardSize[]).map((sz) => (
                  <button
                    className={`pill-btn ${size === sz ? "is-active" : ""}`}
                    data-testid={`size-${sz}`}
                    key={sz}
                    onClick={() => setSize(sz)}
                    type="button"
                  >
                    {sz}×{sz}
                  </button>
                ))}
              </div>
            </div>

            {mode !== "two_player" && mode !== "study" && mode !== "challenge" && (
              <div className="setup-field">
                <label>{uiLabel(settings.locale, "playAsLabel")}</label>
                <div className="pill-group">
                  <button
                    className={`pill-btn ${color === "B" ? "is-active" : ""}`}
                    onClick={() => setColor("B")}
                    type="button"
                  >
                    {uiLabel(settings.locale, "playBlack")}
                  </button>
                  <button
                    className={`pill-btn ${color === "W" ? "is-active" : ""}`}
                    onClick={() => setColor("W")}
                    type="button"
                  >
                    {uiLabel(settings.locale, "playWhite")}
                  </button>
                </div>
              </div>
            )}

            {((mode === "rogue" && !ranked) || mode === "challenge" || mode === "normal") && (
              <div className="setup-field">
                <label>{uiLabel(settings.locale, "difficultyLabel")}</label>
                <div className="pill-group">
                  {DIFFICULTIES.map((d) => (
                    <button
                      className={`pill-btn ${difficulty === d.id ? "is-active" : ""}`}
                      key={d.id}
                      onClick={() => setDifficulty(d.id)}
                      type="button"
                    >
                      {uiLabel(settings.locale, d.labelKey)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {mode === "rogue" && !ranked && (
              <div className="setup-field">
                <label>{uiLabel(settings.locale, "aiMirrorLabel")}</label>
                <label className="switch-inline">
                  <input checked={aiRogue} onChange={(e) => setAiRogue(e.target.checked)} type="checkbox" />
                  <span>{uiLabel(settings.locale, "aiMirrorToggle")}</span>
                </label>
              </div>
            )}

            {mode === "two_player" && (
              <div className="setup-field">
                <label>{uiLabel(settings.locale, "twoPlayerRogueLabel")}</label>
                <label className="switch-inline">
                  <input
                    checked={twoPlayerRogue}
                    data-testid="toggle-two-player-rogue"
                    onChange={(e) => setTwoPlayerRogue(e.target.checked)}
                    type="checkbox"
                  />
                  <span>{uiLabel(settings.locale, "twoPlayerRogueToggle")}</span>
                </label>
              </div>
            )}
          </div>

          <button
            className="advanced-toggle"
            onClick={() => setShowAdvanced((v) => !v)}
            type="button"
          >
            {showAdvanced ? "▾ " : "▸ "}
            {uiLabel(settings.locale, "advancedSettings")}
          </button>

          {showAdvanced && (
            <div className="advanced-box">
              {mode !== "challenge" && !(mode === "rogue" && ranked) && (
                <>
                  <div className="setup-field">
                    <label>{uiLabel(settings.locale, "rulesLabel")}</label>
                    <select onChange={(e) => setRules(e.target.value as "chinese" | "japanese")} value={rules}>
                      <option value="chinese">{uiLabel(settings.locale, "rulesChinese")}</option>
                      <option value="japanese">{uiLabel(settings.locale, "rulesJapanese")}</option>
                    </select>
                  </div>
                  <div className="setup-field">
                    <label>{uiLabel(settings.locale, "komiLabel")}</label>
                    <input
                      max={100}
                      min={-100}
                      onChange={(e) => setKomi(Number(e.target.value) || 0)}
                      step={0.5}
                      type="number"
                      value={komi}
                    />
                  </div>
                  <div className="setup-field">
                    <label>{uiLabel(settings.locale, "handicapLabel")}</label>
                    <select
                      onChange={(e) => {
                        const nextH = Number(e.target.value);
                        setHandicap(nextH);
                        if (nextH >= 2 && Math.abs(komi - 7.5) < 1e-6) {
                          setKomi(0.5);
                        } else if (nextH === 0 && Math.abs(komi - 0.5) < 1e-6) {
                          setKomi(7.5);
                        }
                      }}
                      value={handicap}
                    >
                      <option value={0}>{uiLabel(settings.locale, "evenGame")}</option>
                      {[2, 3, 4, 5, 6, 7, 8, 9].map((h) => (
                        <option key={h} value={h}>
                          {uiLabel(settings.locale, "handicapStones", { h })}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}
              {mode === "rogue" && ranked && (
                <div className="setup-field">
                  <label>{uiLabel(settings.locale, "rulesLabel")}</label>
                  <select onChange={(e) => setRules(e.target.value as "chinese" | "japanese")} value={rules}>
                    <option value="chinese">{uiLabel(settings.locale, "rulesChinese")}</option>
                    <option value="japanese">{uiLabel(settings.locale, "rulesJapanese")}</option>
                  </select>
                </div>
              )}
              <div className="setup-field">
                <label>{uiLabel(settings.locale, "aiStyleLabel")}</label>
                <select onChange={(e) => setAiStyle(e.target.value)} value={aiStyle}>
                  {AI_STYLES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {uiLabel(settings.locale, s.labelKey)}
                    </option>
                  ))}
                </select>
              </div>
              {!(mode === "rogue" && ranked) && (
                <div className="setup-field">
                  <label>{uiLabel(settings.locale, "aiRankLabel")}</label>
                  <select onChange={(e) => setLevel(e.target.value)} value={level}>
                    {ranks.length > 0 ? (
                      ranks.map((r) => (
                        <option key={r.id} value={r.id}>
                          {formatRankLabel(settings.locale, localePack, r)} ({r.visits}v)
                        </option>
                      ))
                    ) : (
                      <option value="standard">{uiLabel(settings.locale, "standardAi")}</option>
                    )}
                  </select>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="modal-foot">
          <button
            className="btn-launch"
            data-testid="start-game-submit-btn"
            disabled={noKataGo && mode !== "two_player"}
            onClick={handleLaunch}
            type="button"
          >
            {noKataGo && mode !== "two_player"
              ? uiLabel(settings.locale, "offlineTwoPlayerOnly")
              : uiLabel(settings.locale, "startMatch")}
          </button>
        </div>
      </div>
    </div>
  );
}
