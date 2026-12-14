import { localizeEngineMessage, SUPPORTED_LOCALES, uiLabel } from "../i18n/locale";
import type { LocaleCode } from "../contracts/protocol";
import { useGame } from "../state/gameStore";

export function TopBar() {
  const {
    status,
    game,
    localePack,
    settings,
    updateSettings,
    displayedCaptures,
    displayedMovesList,
    reviewIndex,
    waitingForOpponent,
    waitingPhase,
    setNewGameOpen,
    setSettingsOpen,
    setWikiOpen,
    exitDesktopApp
  } = useGame();

  const displayedMoveNum = reviewIndex !== null ? displayedMovesList.length : game?.move_number ?? 0;
  const displayedTurn =
    reviewIndex !== null && displayedMovesList.length > 0
      ? displayedMovesList[displayedMovesList.length - 1][0] === "B"
        ? "W"
        : "B"
      : game?.current_player ?? "B";

  const engineLabel = status?.no_katago
    ? uiLabel(settings.locale, "engineOffline")
    : status?.katago_ready
      ? uiLabel(settings.locale, "engineReady")
      : uiLabel(settings.locale, "engineBusy");

  const engineTitle = localizeEngineMessage(settings.locale, localePack, status, "engineBusy");

  const engineDotClass = status?.no_katago
    ? "dot-offline"
    : status?.katago_ready
      ? "dot-ready"
      : "dot-busy";

  const showThinkingTurn = Boolean(game && !game.game_over && reviewIndex === null && waitingForOpponent);
  const thinkingTurnLabel =
    waitingPhase === "scoring"
      ? uiLabel(settings.locale, "scoringInProgress")
      : waitingPhase === "coach_move"
        ? uiLabel(settings.locale, "coachThinking")
        : uiLabel(settings.locale, "aiThinking");

  return (
    <header className="topbar">
      <div className="topbar-left">
        <div className="brand">
          <img
            alt="Rogue Go"
            className="brand-icon"
            height={28}
            src="/static/assets/rogue-go-arena-favicon.png"
            width={28}
          />
          <span className="brand-title">Rogue Go Arena</span>
        </div>

        {game && (
          <div className={`match-pill${showThinkingTurn ? " is-thinking" : ""}`} data-testid="topbar-match-pill">
            <span
              className={`stone-badge ${displayedTurn === "B" ? "stone-b" : "stone-w"}${showThinkingTurn ? " is-pulsing" : ""}`}
            />
            <span className="match-turn">
              {game.game_over && reviewIndex === null ? (
                game.winner === "B" ? (
                  uiLabel(settings.locale, "blackWinShort")
                ) : game.winner === "W" ? (
                  uiLabel(settings.locale, "whiteWinShort")
                ) : (
                  uiLabel(settings.locale, "drawShort")
                )
              ) : showThinkingTurn ? (
                <span className="match-turn-thinking">
                  <span>{thinkingTurnLabel}</span>
                  <span aria-hidden="true" className="thinking-dots">
                    <i />
                    <i />
                    <i />
                  </span>
                </span>
              ) : displayedTurn === "B" ? (
                uiLabel(settings.locale, "blackTurn")
              ) : (
                uiLabel(settings.locale, "whiteTurn")
              )}
            </span>
            <span className="sep">·</span>
            <span className="tabular">{uiLabel(settings.locale, "moveCount", { n: displayedMoveNum })}</span>
            <span className="sep desktop-only">·</span>
            <span className="tabular desktop-only">
              {uiLabel(settings.locale, "capturesPair", { b: displayedCaptures.B, w: displayedCaptures.W })}
            </span>
          </div>
        )}
      </div>

      <div className="topbar-right">
        <button
          className="engine-pill"
          data-testid="engine-status-pill"
          onClick={() => setSettingsOpen(true)}
          title={engineTitle}
          type="button"
        >
          <span className={`status-dot ${engineDotClass}`} />
          <span className="engine-pill-text">{engineLabel}</span>
        </button>

        <select
          aria-label={uiLabel(settings.locale, "languageLabel")}
          className="lang-select desktop-only"
          onChange={(e) => updateSettings({ locale: e.target.value as LocaleCode })}
          value={settings.locale}
        >
          {SUPPORTED_LOCALES.map((loc) => (
            <option key={loc.code} value={loc.code}>
              {loc.label}
            </option>
          ))}
        </select>

        <button
          className="top-btn desktop-only"
          data-testid="topbar-wiki-btn"
          onClick={() => setWikiOpen(true)}
          type="button"
        >
          {uiLabel(settings.locale, "wiki")}
        </button>

        <a
          className="top-btn desktop-only"
          data-testid="topbar-editor-link"
          href={`/card-editor?lang=${settings.locale}`}
          rel="noopener noreferrer"
          target="_blank"
        >
          {uiLabel(settings.locale, "cardEditor")}
        </a>

        <button
          className="top-btn"
          data-testid="topbar-settings-btn"
          onClick={() => setSettingsOpen(true)}
          type="button"
        >
          {uiLabel(settings.locale, "settings")}
        </button>

        <button
          className="top-btn top-btn-primary desktop-only"
          data-testid="topbar-new-game-btn"
          onClick={() => setNewGameOpen(true)}
          type="button"
        >
          {uiLabel(settings.locale, "newGame")}
        </button>

        {status?.desktop_exit_available && (
          <button
            className="top-btn top-btn-danger"
            data-testid="desktop-exit-btn"
            onClick={() => void exitDesktopApp()}
            type="button"
          >
            {uiLabel(settings.locale, "desktopExit")}
          </button>
        )}
      </div>
    </header>
  );
}
