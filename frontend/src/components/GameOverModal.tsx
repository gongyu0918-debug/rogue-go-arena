import { useGame } from "../state/gameStore";

export function GameOverModal() {
  const {
    gameOverInfo,
    game,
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
  const title =
    gameOverInfo.winner === "B"
      ? "黑棋获胜"
      : gameOverInfo.winner === "W"
        ? "白棋获胜"
        : "平局";

  return (
    <div className="modal-backdrop" data-testid="game-over-backdrop">
      <div className="modal-card modal-sm" data-testid="game-over-modal" role="dialog">
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="modal-close" onClick={closeGameOverModal} type="button">
            ✕
          </button>
        </div>
        <div className="modal-body gameover-body">
          {gameOverInfo.score && <div className="gameover-score tabular">{gameOverInfo.score}</div>}
          <p className="modal-sub">
            {gameOverInfo.reason === "resign"
              ? "一方认输结束本局。"
              : gameOverInfo.reason === "double_pass"
                ? "双方连续虚手，完成终局结算。"
                : gameOverInfo.reason === "timeout"
                  ? "超时判负。"
                  : "终局数目完成。"}
          </p>
        </div>
        <div className="modal-foot gameover-actions">
          {canAdvanceChallenge && (
            <button className="btn-launch" onClick={proceedNextChallengeStage} type="button">
              进入第 {(game?.challenge_stage || 1) + 1} 关 →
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
            复盘查看
          </button>
          <button className="act-btn act-primary" onClick={() => startNewGame(lastNewGameOpts)} type="button">
            再来一局
          </button>
        </div>
      </div>
    </div>
  );
}
