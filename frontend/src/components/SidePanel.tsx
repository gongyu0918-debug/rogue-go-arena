import { useRef, useState, type ChangeEvent } from "react";
import {
  divisionRoman,
  formatCardLevelBonus,
  formatRankLabel,
  formatSkillButtonText,
  formatTierName,
  getCardText,
  listUsableSkills,
  TIER_IDS_BY_INDEX,
  uiLabel
} from "../i18n/locale";
import { resolveEventText, useGame } from "../state/gameStore";

function WinrateSparkline({ history }: { history: number[] }) {
  const w = 280;
  const h = 44;
  const pts =
    history.length >= 2
      ? history
          .map((wr, idx) => {
            const x = (idx / Math.max(1, history.length - 1)) * w;
            const y = h - Math.max(0.02, Math.min(0.98, wr)) * h;
            return `${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(" ")
      : null;

  return (
    <svg aria-hidden="true" className="sparkline" viewBox={`0 0 ${w} ${h}`}>
      <line stroke="rgba(255,255,255,0.12)" strokeDasharray="3 3" x1="0" x2={w} y1={h / 2} y2={h / 2} />
      {pts && <polyline fill="none" points={pts} stroke="#d4af37" strokeWidth="2" />}
    </svg>
  );
}

export function SidePanel() {
  const {
    status,
    game,
    profile,
    catalogCards,
    localePack,
    settings,
    analysis,
    reviewAnalysis,
    winrateHistory,
    displayedCaptures,
    events,
    quickthinkLeft,
    lastImpact,
    komiShiftFx,
    reviewIndex,
    aiThinking,
    waitingForOpponent,
    waitingPhase,
    setReviewStep,
    setNewGameOpen,
    setWikiOpen,
    undoMove,
    passTurn,
    requestHint,
    scoreGame,
    resignGame,
    triggerActiveSkill,
    importSgfText,
    exportCurrentSgf,
    updateSettings
  } = useGame();

  const fileRef = useRef<HTMLInputElement | null>(null);
  const [cardExpanded, setCardExpanded] = useState(false);
  const handleFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") importSgfText(reader.result);
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const activeCardId = game?.rogue_card ?? null;
  const activeCardText = activeCardId
    ? getCardText(localePack, activeCardId, catalogCards[activeCardId], undefined, settings.locale)
    : null;
  const currentKomi = game?.komi ?? 7.5;
  const usableSkills = listUsableSkills(game, localePack, catalogCards, settings.locale);
  const challengeNames = (game?.challenge_cards ?? [])
    .map((cid) => getCardText(localePack, cid, catalogCards[cid], undefined, settings.locale).name)
    .join(" · ");

  const evo = game?.rogue_evolution;
  const evoPct =
    evo && evo.next !== null
      ? Math.min(100, Math.round(((evo.charge - evo.floor) / Math.max(1, evo.next - evo.floor)) * 100))
      : 100;
  const activeCardLevel = activeCardId
    ? game?.rogue_card_levels?.[activeCardId] ?? evo?.level ?? profile?.cards?.[activeCardId]?.level ?? 1
    : 1;
  const activeBonusText = activeCardId
    ? formatCardLevelBonus(settings.locale, activeCardId, activeCardLevel)
    : "";
  const rankedTierId = game?.ranked_rogue
    ? TIER_IDS_BY_INDEX[Math.max(0, Math.min(TIER_IDS_BY_INDEX.length - 1, game.ranked_tier_index ?? 0))]
    : null;
  const rankedRoman = game?.ranked_rogue ? divisionRoman(game.ranked_division ?? 4) : "";
  const rankedLp = profile?.rank?.lp ?? 0;

  const shownAnalysis = reviewIndex === null ? analysis : reviewAnalysis;
  const blackWr = shownAnalysis?.analysis_ready ? Math.round(shownAnalysis.winrate * 100) : 50;
  const scoreLead = shownAnalysis?.analysis_ready ? shownAnalysis.score : 0;
  const isObserver = Boolean(game?.ai_observer);
  const coachBusy = !game?.two_player && (game?.rogue_coach_moves_left ?? 0) > 0;
  const quickthinkBlocked = Boolean(
    game && (game.rogue_card === "quickthink" || game.challenge_cards.includes("quickthink"))
  );
  const hintBlocked =
    !game || game.game_over || isObserver || coachBusy || quickthinkBlocked || Boolean(status?.no_katago);
  const thinkingColor =
    !game || game.game_over || reviewIndex !== null || !waitingForOpponent
      ? null
      : aiThinking.active && aiThinking.color
        ? aiThinking.color
        : coachBusy
          ? game.player_color
          : !game.two_player && !isObserver
            ? game.ai_color
            : game.current_player;

  return (
    <aside className="side-panel" data-testid="side-panel">
      {/* Players HUD */}
      <section className="panel-card players-hud">
        <div
          className={`player-box ${game?.current_player === "B" ? "is-turn" : ""}${thinkingColor === "B" ? " is-thinking" : ""}`.trim()}
        >
          <span className={`stone-badge stone-b${thinkingColor === "B" ? " is-pulsing" : ""}`} />
          <div className="player-meta">
            <div className="player-name">
              {game?.two_player
                ? uiLabel(settings.locale, "playerBlack")
                : game?.player_color === "B"
                  ? uiLabel(settings.locale, "youBlack")
                  : uiLabel(settings.locale, "aiBlack")}
            </div>
            <div className="player-sub tabular">{uiLabel(settings.locale, "capShort", { n: displayedCaptures.B })}</div>
          </div>
        </div>
        <div
          className={`player-box ${game?.current_player === "W" ? "is-turn" : ""}${thinkingColor === "W" ? " is-thinking" : ""}`.trim()}
        >
          <span className={`stone-badge stone-w${thinkingColor === "W" ? " is-pulsing" : ""}`} />
          <div className="player-meta">
            <div className="player-name">
              {game?.two_player
                ? uiLabel(settings.locale, "playerWhite")
                : game?.player_color === "W"
                  ? uiLabel(settings.locale, "youWhite")
                  : uiLabel(settings.locale, "aiWhite")}
            </div>
            <div className="player-sub tabular">
              {uiLabel(settings.locale, "capShort", { n: displayedCaptures.W })} ·{" "}
              <span
                className={
                  komiShiftFx
                    ? `komi-readout ${komiShiftFx.favorable ? "is-gain" : "is-loss"}`
                    : "komi-readout"
                }
                key={komiShiftFx ? `komi-${komiShiftFx.id}` : "komi-idle"}
              >
                {uiLabel(settings.locale, "komiShort", { komi: currentKomi })}
              </span>
              {komiShiftFx && (
                <span
                  className={`komi-delta-pill ${komiShiftFx.favorable ? "is-gain" : "is-loss"}`}
                  key={`pill-${komiShiftFx.id}`}
                >
                  {komiShiftFx.delta > 0 ? `+${komiShiftFx.delta}` : komiShiftFx.delta}
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* QuickThink countdown bar */}
      {quickthinkLeft !== null && (
        <section className="panel-card quickthink-banner" data-testid="quickthink-banner">
          <strong>{uiLabel(settings.locale, "quickthinkTitle")}</strong>
          <span className="tabular">{quickthinkLeft.toFixed(1)}s</span>
        </section>
      )}

      {/* Held Rogue Card & Challenge Stack */}
      <section className="panel-card rogue-card-panel">
        {game?.ranked_rogue && rankedTierId && (
          <div className={`side-ranked-strip tier-${rankedTierId}`} data-testid="side-ranked-badge">
            <span className={`tier-dot tier-${rankedTierId}`} />
            <span className="side-ranked-name">
              {formatTierName(settings.locale, rankedTierId, rankedRoman)}
            </span>
            <span className="side-ranked-lp tabular">
              {rankedLp} {uiLabel(settings.locale, "rankedLpLabel")}
            </span>
            <span className="side-ranked-ai tabular">
              {formatRankLabel(settings.locale, localePack, { id: game.level, label: game.level })}
              {(game.ranked_extra_komi ?? 0) > 0 ? ` +${game.ranked_extra_komi}` : ""}
            </span>
          </div>
        )}
        {activeCardId && activeCardText ? (
          <>
            <div className="rogue-header">
              <img
                alt={activeCardText.name}
                className="rogue-medal-sm"
                src={`/static/assets/icons/cards-medal/${activeCardId}.webp`}
              />
              <div className="rogue-title-col">
                <div className="rogue-title-row">
                  <span className="rogue-name">{activeCardText.name}</span>
                  {evo && (
                    <span className="evo-badge">
                      {uiLabel(settings.locale, "cardLevelBadge", { n: activeCardLevel })}
                    </span>
                  )}
                  {activeBonusText && <span className="evo-bonus-pill tabular">{activeBonusText}</span>}
                </div>
                <p
                  className={`rogue-desc ${
                    activeCardText.desc && activeCardText.desc !== activeCardText.summary
                      ? "is-toggleable"
                      : ""
                  }`}
                  onClick={() => {
                    if (activeCardText.desc && activeCardText.desc !== activeCardText.summary) {
                      setCardExpanded((v) => !v);
                    }
                  }}
                >
                  {cardExpanded || !activeCardText.summary ? activeCardText.desc : activeCardText.summary}
                </p>
              </div>
            </div>

            {evo && (
              <div className="evo-progress-wrap">
                <div className="evo-progress-bar">
                  <div className="evo-progress-fill" style={{ width: `${evoPct}%` }} />
                </div>
                <span className="evo-charge tabular">
                  {evo.next === null ? "MAX" : `${evo.charge}/${evo.next}`}
                </span>
              </div>
            )}

            {usableSkills.map((skill, idx) => (
              <button
                className="btn-skill"
                data-testid={idx === 0 ? "activate-skill-btn" : `activate-skill-btn-${skill.id}`}
                key={skill.id}
                onClick={() => triggerActiveSkill(skill.id)}
                type="button"
              >
                {formatSkillButtonText(settings.locale, skill, usableSkills.length, activeCardId)}
              </button>
            ))}

            {lastImpact && (
              <div className="impact-strip tabular">
                {uiLabel(settings.locale, "lastTrigger", {
                  g: lastImpact.stones_gained,
                  l: lastImpact.enemy_stones_lost
                })}
                {lastImpact.winrate_delta !== undefined &&
                  ` · ${uiLabel(settings.locale, "winrateDelta", {
                    d: `${lastImpact.winrate_delta >= 0 ? "+" : ""}${(lastImpact.winrate_delta * 100).toFixed(1)}`
                  })}`}
              </div>
            )}
          </>
        ) : (
          <div className="empty-card-note">{uiLabel(settings.locale, "noCard")}</div>
        )}

        {game?.challenge_beta && (
          <div className="challenge-strip">
            <span>
              {uiLabel(settings.locale, "challengeProgress", {
                s: game.challenge_stage,
                c: game.challenge_cards.length
              })}
            </span>
            {game.target && (
              <span className="tabular">
                {uiLabel(settings.locale, "challengeTarget", {
                  n: game.target.stones,
                  k: game.komi
                })}
              </span>
            )}
            {challengeNames && (
              <span>{uiLabel(settings.locale, "challengeLineup", { names: challengeNames })}</span>
            )}
          </div>
        )}

        {game?.ai_rogue_card && (
          <div className="ai-card-strip">
            <span>
              {uiLabel(settings.locale, "aiCardLine", {
                name: getCardText(localePack, game.ai_rogue_card, catalogCards[game.ai_rogue_card], undefined, settings.locale).name
              })}
            </span>
          </div>
        )}
      </section>

      {/* Evaluation Bar */}
      <section className="panel-card eval-panel">
        <div className="eval-row">
          <span className="tabular">{uiLabel(settings.locale, "blackWinrate", { n: blackWr })}</span>
          <span className="tabular">
            {scoreLead === 0
              ? uiLabel(settings.locale, "evalEven")
              : scoreLead > 0
                ? uiLabel(settings.locale, "evalBlackLead", { n: scoreLead.toFixed(1) })
                : uiLabel(settings.locale, "evalWhiteLead", { n: (-scoreLead).toFixed(1) })}
          </span>
        </div>
        <div className="eval-bar">
          <div className="eval-bar-black" style={{ width: `${blackWr}%` }} />
        </div>
        <WinrateSparkline history={winrateHistory} />
        <div className="overlay-toggles">
          <label className="chip-toggle">
            <input
              checked={settings.showOwnership}
              onChange={(e) => updateSettings({ showOwnership: e.target.checked })}
              type="checkbox"
            />
            <span>{uiLabel(settings.locale, "ownershipLabel")}</span>
          </label>
          <label className="chip-toggle">
            <input
              checked={settings.showHints}
              onChange={(e) => updateSettings({ showHints: e.target.checked })}
              type="checkbox"
            />
            <span>{uiLabel(settings.locale, "hintsLabel")}</span>
          </label>
          <label className="chip-toggle">
            <input
              checked={settings.showMoveNumbers}
              onChange={(e) => updateSettings({ showMoveNumbers: e.target.checked })}
              type="checkbox"
            />
            <span>{uiLabel(settings.locale, "moveNumsLabel")}</span>
          </label>
        </div>
      </section>

      {/* Primary Controls */}
      <section className="panel-card controls-grid">
        <button className="act-btn act-primary" data-testid="side-new-game-btn" onClick={() => setNewGameOpen(true)} type="button">
          {uiLabel(settings.locale, "newGame")}
        </button>
        <button
          className="act-btn"
          data-testid="side-undo-btn"
          disabled={!game || game.moves_list.length === 0 || isObserver || coachBusy || Boolean(game.rogue_undo_disabled)}
          onClick={undoMove}
          type="button"
        >
          {uiLabel(settings.locale, "undo")}
        </button>
        <button
          className="act-btn"
          data-testid="side-pass-btn"
          disabled={!game || game.game_over || isObserver || coachBusy}
          onClick={passTurn}
          type="button"
        >
          {uiLabel(settings.locale, "pass")}
        </button>
        <button className="act-btn" data-testid="side-hint-btn" disabled={hintBlocked} onClick={requestHint} type="button">
          {uiLabel(settings.locale, "hint")}
        </button>
        <button
          className="act-btn"
          data-testid="side-score-btn"
          disabled={!game || game.game_over || isObserver || coachBusy || waitingPhase === "scoring"}
          onClick={scoreGame}
          type="button"
        >
          {uiLabel(settings.locale, "score")}
        </button>
        <button
          className="act-btn act-danger"
          data-testid="side-resign-btn"
          disabled={!game || game.game_over || isObserver}
          onClick={resignGame}
          type="button"
        >
          {uiLabel(settings.locale, "resign")}
        </button>
      </section>

      {/* SGF & Review Tools */}
      <section className="panel-card sgf-row">
        <button
          className="mini-btn"
          disabled={!game || game.moves_list.length === 0}
          onClick={() => setReviewStep(reviewIndex === null ? game?.moves_list.length ?? 0 : null)}
          type="button"
        >
          {reviewIndex === null ? uiLabel(settings.locale, "reviewMode") : uiLabel(settings.locale, "exitReview")}
        </button>
        <button className="mini-btn" onClick={() => fileRef.current?.click()} type="button">
          {uiLabel(settings.locale, "importSgf")}
        </button>
        <button className="mini-btn" disabled={!game} onClick={exportCurrentSgf} type="button">
          {uiLabel(settings.locale, "exportSgf")}
        </button>
        <button className="mini-btn" onClick={() => setWikiOpen(true)} type="button">
          {uiLabel(settings.locale, "wiki")}
        </button>
        <input accept=".sgf" hidden onChange={handleFile} ref={fileRef} type="file" />
      </section>

      {/* Event Log */}
      {events.length > 0 && (
        <section className="panel-card event-log-panel">
          <div className="event-log-list">
            {events.map((ev) => (
              <div className={`event-item tone-${ev.tone}`} key={ev.id}>
                <span className="event-time tabular">{ev.time}</span>
                <span className="event-text">
                  {resolveEventText(ev, settings.locale, localePack, catalogCards)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </aside>
  );
}
