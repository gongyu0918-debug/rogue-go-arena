import { uiLabel } from "../i18n/locale";
import { useGame } from "../state/gameStore";

export function GameOverModal() {
  const {
    gameOverInfo,
    game,
    settings,
    lastNewGameOpts,
    closeGameOverModal,
    startNewGame,
    proceedNextChallengeStage,
    setReviewStep
  } = useGame();

  if (!gameOverInfo) return null;

  const isPlayerWin = Boolean(game && !game.two_player && gameOverInfo.winner === game.player_color);
  const canAdvanceChallenge = Boolean(
    game?.challenge_beta && isPlayerWin && (game.challenge_stage || 1) < 5
  );
  const winnerTitle =
    gameOverInfo.winner === "B"
      ? uiLabel(settings.locale, "blackWins")
      : gameOverInfo.winner === "W"
        ? uiLabel(settings.locale, "whiteWins")
        : uiLabel(settings.locale, "drawResult");
  const reasonTag =
    gameOverInfo.reason === "resign"
      ? uiLabel(settings.locale, "reasonResign")
      : gameOverInfo.reason === "timeout"
        ? uiLabel(settings.locale, "reasonTimeout")
        : "";
  const title = reasonTag ? `${winnerTitle} · ${reasonTag}` : winnerTitle;

  return (
    <div className="modal-backdrop" data-testid="game-over-backdrop">
      <div className="modal-card modal-sm" data-testid="game-over-modal" role="dialog">
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="modal-close" onClick={closeGameOverModal} type="button">
            ✕
          </button>
        </div>
        {gameOverInfo.score && (
          <div className="modal-body gameover-body">
            <div className="gameover-score tabular">{gameOverInfo.score}</div>
          </div>
        )}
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
