import { uiLabel } from "../i18n/locale";
import { useGame } from "../state/gameStore";

export function MobileDock() {
  const {
    game,
    settings,
    setNewGameOpen,
    setMobileSheetOpen,
    undoMove,
    passTurn,
    requestHint
  } = useGame();

  return (
    <nav aria-label="Mobile controls" className="mobile-dock" data-testid="mobile-dock">
      <button
        className="dock-btn"
        data-testid="dock-new-game-btn"
        onClick={() => setNewGameOpen(true)}
        type="button"
      >
        <span className="dock-icon">✦</span>
        <span>{uiLabel(settings.locale, "newGame")}</span>
      </button>

      <button
        className="dock-btn"
        data-testid="dock-undo-btn"
        disabled={!game || game.moves_list.length === 0 || Boolean(game.rogue_undo_disabled)}
        onClick={undoMove}
        type="button"
      >
        <span className="dock-icon">↩</span>
        <span>{uiLabel(settings.locale, "undo")}</span>
      </button>

      <button
        className="dock-btn"
        data-testid="dock-pass-btn"
        disabled={!game || game.game_over}
        onClick={passTurn}
        type="button"
      >
        <span className="dock-icon">⏭</span>
        <span>{uiLabel(settings.locale, "pass")}</span>
      </button>

      <button
        className="dock-btn"
        data-testid="dock-hint-btn"
        disabled={!game || game.game_over}
        onClick={requestHint}
        type="button"
      >
        <span className="dock-icon">◈</span>
        <span>{uiLabel(settings.locale, "hint")}</span>
      </button>

      <button
        className="dock-btn dock-btn-more"
        data-testid="dock-more-btn"
        onClick={() => setMobileSheetOpen(true)}
        type="button"
      >
        <span className="dock-icon">☰</span>
        <span>{uiLabel(settings.locale, "more")}</span>
      </button>
    </nav>
  );
}
