import type { CSSProperties } from "react";
import { formatGameOverReason, formatGameOverScore, formatTierName, getCardText, uiLabel } from "../i18n/locale";
import { useGame } from "../state/gameStore";

type GameOverOutcome = "victory" | "defeat" | "draw" | "neutral";

const CONFETTI_PALETTE = [
  "#f6d365",
  "#fda085",
  "#7de3b5",
  "#7dd3fc",
  "#fde68a",
  "#fef3c7"
];

const CONFETTI_PARTICLES = Array.from({ length: 26 }, (_, idx) => {
  const angle = (idx / 26) * Math.PI * 2 + (idx % 3) * 0.14;
  const dist = 105 + (idx % 5) * 26;
  return {
    id: idx,
    tx: `${Math.round(Math.cos(angle) * dist)}px`,
    ty: `${Math.round(Math.sin(angle) * dist - 18)}px`,
    rot: `${((idx % 2 === 0 ? 1 : -1) * (130 + idx * 17))}deg`,
    delay: `${(idx % 6) * 42}ms`,
    color: CONFETTI_PALETTE[idx % CONFETTI_PALETTE.length],
    size: idx % 3 === 0 ? 8 : 6
  };
});

const EMBER_PARTICLES = Array.from({ length: 12 }, (_, idx) => ({
  id: idx,
  left: `${8 + ((idx * 79) % 84)}%`,
  delay: `${(idx % 5) * 280}ms`,
  dur: `${2400 + (idx % 4) * 450}ms`
}));

function CrestEmblem({ outcome, winner }: { outcome: GameOverOutcome; winner: "B" | "W" | "draw" }) {
  if (outcome === "draw") {
    return (
      <svg aria-hidden="true" className="gameover-crest-svg" viewBox="0 0 64 64">
        <circle cx="24" cy="32" fill="#171614" r="14" stroke="#d4af37" strokeWidth="2.2" />
        <circle cx="40" cy="32" fill="#f2ede2" r="14" stroke="#93c5fd" strokeWidth="2.2" />
        <path d="M32 16v32" opacity="0.35" stroke="#e2c778" strokeDasharray="3 3" strokeWidth="1.5" />
      </svg>
    );
  }
  if (outcome === "defeat") {
    return (
      <svg aria-hidden="true" className="gameover-crest-svg" viewBox="0 0 64 64">
        <circle cx="32" cy="32" fill="rgba(148,163,184,0.1)" r="22" stroke="rgba(148,163,184,0.45)" strokeWidth="1.8" />
        <path
          d="M39 20a14 14 0 1 0 5 25.2A12 12 0 0 1 39 20Z"
          fill="#94a3b8"
          opacity="0.88"
        />
        <circle cx="24" cy="24" fill="#cbd5e1" opacity="0.65" r="2" />
      </svg>
    );
  }
  if (outcome === "neutral") {
    return (
      <svg aria-hidden="true" className="gameover-crest-svg" viewBox="0 0 64 64">
        <circle cx="32" cy="32" fill="rgba(212,175,55,0.14)" r="24" stroke="#d4af37" strokeWidth="2" />
        <circle
          cx="32"
          cy="32"
          fill={winner === "B" ? "#141311" : "#f5f1e8"}
          r="13.5"
          stroke={winner === "B" ? "#f5d076" : "#475569"}
          strokeWidth="2.4"
        />
        <path d="M18 14l4-5 10 4 10-4 4 5" fill="none" stroke="#f6d365" strokeLinecap="round" strokeWidth="2.2" />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" className="gameover-crest-svg" viewBox="0 0 64 64">
      <circle cx="32" cy="32" fill="rgba(246,211,101,0.16)" r="25" stroke="#f6d365" strokeWidth="2" />
      <path
        d="M17 41L14 23l11 8 7-13 7 13 11-8-3 18H17Z"
        fill="#f6d365"
        stroke="#fef3c7"
        strokeLinejoin="round"
        strokeWidth="1.6"
      />
      <rect fill="#d4af37" height="5" rx="2.5" width="32" x="16" y="44" />
    </svg>
  );
}

export function GameOverModal() {
  const {
    gameOverInfo,
    game,
    catalogCards,
    localePack,
    settings,
    lastNewGameOpts,
    closeGameOverModal,
    startNewGame,
    proceedNextChallengeStage,
    setReviewStep
  } = useGame();

  if (!gameOverInfo) return null;

  const outcome: GameOverOutcome =
    gameOverInfo.winner === "draw"
      ? "draw"
      : game && !game.two_player && !game.ai_observer
        ? gameOverInfo.winner === game.player_color
          ? "victory"
          : "defeat"
        : "neutral";

  const canAdvanceChallenge = Boolean(
    game?.challenge_beta && outcome === "victory" && (game.challenge_stage || 1) < 5
  );

  const headline =
    outcome === "victory"
      ? uiLabel(settings.locale, "gameoverVictory")
      : outcome === "defeat"
        ? uiLabel(settings.locale, "gameoverDefeat")
        : outcome === "draw"
          ? uiLabel(settings.locale, "drawResult")
          : gameOverInfo.winner === "B"
            ? uiLabel(settings.locale, "blackWins")
            : uiLabel(settings.locale, "whiteWins");

  const subtitle =
    outcome === "victory"
      ? game?.challenge_beta
        ? (game.challenge_stage || 1) >= 5
          ? uiLabel(settings.locale, "gameoverChallengeClearSub")
          : uiLabel(settings.locale, "gameoverChallengeStageSub", { s: game.challenge_stage || 1 })
        : uiLabel(settings.locale, "gameoverVictorySub")
      : outcome === "defeat"
        ? uiLabel(settings.locale, "gameoverDefeatSub")
        : outcome === "draw"
          ? uiLabel(settings.locale, "gameoverDrawSub")
          : uiLabel(settings.locale, "gameoverMatchEndSub");

  const scoreHeadline = formatGameOverScore(
    settings.locale,
    gameOverInfo.score,
    gameOverInfo.winner,
    gameOverInfo.reason
  );
  const reasonLabel = formatGameOverReason(settings.locale, gameOverInfo.reason);
  const activeCardId = game?.rogue_card ?? null;
  const activeCardName = activeCardId
    ? getCardText(localePack, activeCardId, catalogCards[activeCardId], undefined, settings.locale).name
    : null;

  return (
    <div className="modal-backdrop" data-testid="game-over-backdrop">
      <div
        className={`modal-card gameover-card gameover-card--${outcome}`}
        data-testid="game-over-modal"
        role="dialog"
      >
        <div aria-hidden="true" className="gameover-fx-layer">
          {(outcome === "victory" || outcome === "neutral") &&
            CONFETTI_PARTICLES.map((p) => (
              <span
                className="gameover-confetti-piece"
                key={p.id}
                style={
                  {
                    "--tx": p.tx,
                    "--ty": p.ty,
                    "--rot": p.rot,
                    "--delay": p.delay,
                    background: p.color,
                    width: `${p.size}px`,
                    height: `${Math.round(p.size * 1.4)}px`
                  } as CSSProperties
                }
              />
            ))}
          {outcome === "defeat" &&
            EMBER_PARTICLES.map((p) => (
              <span
                className="gameover-ember-piece"
                key={p.id}
                style={
                  {
                    left: p.left,
                    "--delay": p.delay,
                    "--dur": p.dur
                  } as CSSProperties
                }
              />
            ))}
          {outcome === "draw" && <span className="gameover-draw-halo" />}
        </div>

        <button
          aria-label={uiLabel(settings.locale, "close")}
          className="modal-close gameover-close-btn"
          onClick={closeGameOverModal}
          type="button"
        >
          ✕
        </button>

        <div className="gameover-hero">
          <div className={`gameover-crest gameover-crest--${outcome}`}>
            <span aria-hidden="true" className="gameover-crest-ring" />
            <CrestEmblem outcome={outcome} winner={gameOverInfo.winner} />
          </div>
          <h2 className="gameover-title">{headline}</h2>
          <p className="gameover-subtitle">{subtitle}</p>
        </div>

        <div className="modal-body gameover-body">
          <div className="gameover-result-banner">
            <div className="gameover-result-stones">
              {gameOverInfo.winner === "draw" ? (
                <>
                  <span className="stone-badge stone-b" />
                  <span className="stone-badge stone-w" />
                </>
              ) : (
                <span className={`stone-badge ${gameOverInfo.winner === "B" ? "stone-b" : "stone-w"}`} />
              )}
            </div>
            <div className="gameover-score tabular" data-testid="gameover-score-text">
              {scoreHeadline}
            </div>
            {reasonLabel && (
              <span className="gameover-reason-badge" data-testid="gameover-reason-badge">
                {reasonLabel}
              </span>
            )}
          </div>

          {gameOverInfo.rank_update && (() => {
            const ru = gameOverInfo.rank_update;
            const after = ru.after;
            const pct =
              after.next_lp === null
                ? 100
                : Math.min(100, Math.round((after.lp / Math.max(1, after.next_lp)) * 100));
            const signedDelta = `${ru.lp_delta >= 0 ? "+" : ""}${ru.lp_delta} ${uiLabel(settings.locale, "rankedLpLabel")}`;
            return (
              <div className={`gameover-rank-panel tier-${after.tier_id}`} data-testid="gameover-rank-panel">
                <div className="gameover-rank-top">
                  <span className={`tier-pill tier-${after.tier_id}`}>
                    {formatTierName(settings.locale, after.tier_id, after.division_roman)}
                  </span>
                  <span className={`gameover-lp-delta tabular ${ru.lp_delta >= 0 ? "is-gain" : "is-loss"}`}>
                    {signedDelta}
                  </span>
                  {ru.promoted && (
                    <span className="gameover-rank-event is-up">
                      {uiLabel(settings.locale, "rankedPromoted")}
                    </span>
                  )}
                  {ru.demoted && (
                    <span className="gameover-rank-event is-down">
                      {uiLabel(settings.locale, "rankedDemoted")}
                    </span>
                  )}
                  {ru.win_streak >= 2 && (
                    <span className="ranked-streak-pill tabular">
                      {uiLabel(settings.locale, "rankedStreak", { n: ru.win_streak })}
                    </span>
                  )}
                </div>
                <div className="ranked-lp-track">
                  <div className="ranked-lp-fill" style={{ width: `${pct}%` }} />
                </div>
                <div className="gameover-rank-sub tabular">
                  <span>
                    {formatTierName(settings.locale, ru.before.tier_id, ru.before.division_roman)} →{" "}
                    {formatTierName(settings.locale, after.tier_id, after.division_roman)}
                  </span>
                  <span>
                    {after.next_lp === null
                      ? `${after.lp} ${uiLabel(settings.locale, "rankedLpLabel")}`
                      : `${after.lp} / ${after.next_lp} ${uiLabel(settings.locale, "rankedLpLabel")}`}
                  </span>
                </div>
              </div>
            );
          })()}

          {game && (
            <div className="gameover-stats">
              <div className="gameover-stat-card">
                <span className="gameover-stat-label">{uiLabel(settings.locale, "gameoverStatMoves")}</span>
                <strong className="gameover-stat-val tabular">{game.moves_list.length}</strong>
              </div>
              <div className="gameover-stat-card">
                <span className="gameover-stat-label">{uiLabel(settings.locale, "gameoverStatCaptures")}</span>
                <strong className="gameover-stat-val tabular">
                  {game.captures.B} / {game.captures.W}
                </strong>
              </div>
              <div className="gameover-stat-card">
                <span className="gameover-stat-label">{uiLabel(settings.locale, "gameoverStatKomi")}</span>
                <strong className="gameover-stat-val tabular">{game.komi}</strong>
              </div>
              {activeCardId && activeCardName && (
                <div className="gameover-stat-card gameover-stat-card--wide">
                  <span className="gameover-stat-label">{uiLabel(settings.locale, "gameoverStatCard")}</span>
                  <strong className="gameover-stat-val gameover-stat-card-row">
                    <img
                      alt={activeCardName}
                      className="gameover-card-medal"
                      src={`/static/assets/icons/cards-medal/${activeCardId}.webp`}
                    />
                    <span>{activeCardName}</span>
                    {gameOverInfo.card_progress && (
                      <>
                        <span className="evo-badge tabular">
                          {uiLabel(settings.locale, "cardLevelBadge", { n: gameOverInfo.card_progress.level })}
                        </span>
                        {(gameOverInfo.card_progress.match_xp_gained ?? 0) > 0 && (
                          <span className="gameover-xp-pill tabular">
                            {uiLabel(settings.locale, "cardMatchXp", {
                              n: gameOverInfo.card_progress.match_xp_gained ?? 0
                            })}
                          </span>
                        )}
                        {gameOverInfo.card_progress.level > (gameOverInfo.card_progress.match_start_level ?? gameOverInfo.card_progress.level) && (
                          <span className="gameover-rank-event is-up">
                            {uiLabel(settings.locale, "cardLeveledUp")}
                          </span>
                        )}
                      </>
                    )}
                  </strong>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="modal-foot gameover-actions">
          {canAdvanceChallenge && (
            <button className="btn-launch" onClick={proceedNextChallengeStage} type="button">
              {uiLabel(settings.locale, "nextStageBtn", { s: (game?.challenge_stage || 1) + 1 })}
            </button>
          )}
          <button
            className="act-btn"
            onClick={() => {
              closeGameOverModal();
              setReviewStep(game?.moves_list.length ?? 0);
            }}
            type="button"
          >
            {uiLabel(settings.locale, "reviewGameBtn")}
          </button>
          <button
            className="act-btn act-primary"
            onClick={() =>
              startNewGame(
                game?.challenge_beta
                  ? {
                      ...lastNewGameOpts,
                      mode: "challenge",
                      challenge_stage: 1,
                      challenge_cards: [],
                      challenge_refreshes: 2
                    }
                  : lastNewGameOpts
              )
            }
            type="button"
          >
            {uiLabel(settings.locale, "playAgainBtn")}
          </button>
        </div>
      </div>
    </div>
  );
}
