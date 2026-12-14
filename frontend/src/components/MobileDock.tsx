import { uiLabel } from "../i18n/locale";
import { useGame } from "../state/gameStore";

export function MobileDock() {
  const {
    status,
    game,
    settings,
    setNewGameOpen,
    setMobileSheetOpen,
    undoMove,
    passTurn,
    requestHint
  } = useGame();

  const isObserver = Boolean(game?.ai_observer);
  const coachBusy = !game?.two_player && (game?.rogue_coach_moves_left ?? 0) > 0;
  const quickthinkBlocked = Boolean(
    game && (game.rogue_card === "quickthink" || game.challenge_cards.includes("quickthink"))
  );
  const hintBlocked =
    !game || game.game_over || isObserver || coachBusy || quickthinkBlocked || Boolean(status?.no_katago);

  return (
    <nav aria-label={uiLabel(settings.locale, "mobileControlsLabel")} className="mobile-dock" data-testid="mobile-dock">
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
        disabled={!game || game.moves_list.length === 0 || isObserver || coachBusy || Boolean(game.rogue_undo_disabled)}
        onClick={undoMove}
        type="button"
      >
        <span className="dock-icon">↩</span>
        <span>{uiLabel(settings.locale, "undo")}</span>
      </button>

      <button
        className="dock-btn"
        data-testid="dock-pass-btn"
        disabled={!game || game.game_over || isObserver || coachBusy}
        onClick={passTurn}
        type="button"
      >
        <span className="dock-icon">⏭</span>
        <span>{uiLabel(settings.locale, "pass")}</span>
      </button>

      <button
        className="dock-btn"
        data-testid="dock-hint-btn"
        disabled={hintBlocked}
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
