import { uiLabel } from "../i18n/locale";
import { useGame } from "../state/gameStore";

export function ConfirmMoveBar() {
  const {
    pendingPoint,
    targetingMode,
    sealRemaining,
    settings,
    confirmPendingMove,
    cancelPendingMove,
    cancelTargeting
  } = useGame();

  if (targetingMode !== "none") {
    const label =
      targetingMode === "seal"
        ? uiLabel(settings.locale, "sealHint", { n: sealRemaining })
        : targetingMode === "trap"
          ? uiLabel(settings.locale, "trapHint")
          : targetingMode === "puppet"
            ? uiLabel(settings.locale, "puppetHint")
            : targetingMode === "exchange_from"
              ? uiLabel(settings.locale, "exchangeFromHint")
              : uiLabel(settings.locale, "exchangeToHint");

    return (
      <div className="confirm-bar targeting-bar" data-testid="targeting-bar">
        <span className="confirm-label">{label}</span>
        {targetingMode !== "seal" && targetingMode !== "trap" && (
          <button className="confirm-cancel-btn" onClick={cancelTargeting} type="button">
            {uiLabel(settings.locale, "cancel")}
          </button>
        )}
      </div>
    );
  }

  if (!pendingPoint) return null;

  return (
    <div className="confirm-bar" data-testid="confirm-move-bar">
      <button
        className="confirm-play-btn"
        data-testid="confirm-play-btn"
        onClick={confirmPendingMove}
        type="button"
      >
        {uiLabel(settings.locale, "confirmMove")} · {pendingPoint.coord}
      </button>
      <button
        className="confirm-cancel-btn"
        data-testid="confirm-cancel-btn"
        onClick={cancelPendingMove}
        type="button"
      >
        {uiLabel(settings.locale, "cancel")}
      </button>
    </div>
  );
}
