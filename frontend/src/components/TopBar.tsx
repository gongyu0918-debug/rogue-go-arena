import { SUPPORTED_LOCALES, uiLabel } from "../i18n/locale";
import type { LocaleCode } from "../contracts/protocol";
import { useGame } from "../state/gameStore";

export function TopBar() {
  const {
    status,
    game,
    settings,
    updateSettings,
    displayedCaptures,
    setNewGameOpen,
    setSettingsOpen,
    setWikiOpen,
    exitDesktopApp
  } = useGame();

  const engineLabel = status?.no_katago
    ? uiLabel(settings.locale, "engineOffline")
    : status?.katago_ready
      ? uiLabel(settings.locale, "engineReady")
      : uiLabel(settings.locale, "engineBusy");

  const engineDotClass = status?.no_katago
    ? "dot-offline"
    : status?.katago_ready
      ? "dot-ready"
      : "dot-busy";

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
          <div className="match-pill" data-testid="topbar-match-pill">
            <span className={`stone-badge ${game.current_player === "B" ? "stone-b" : "stone-w"}`} />
            <span className="match-turn">
              {game.game_over
                ? game.winner === "B"
                  ? "黑胜"
                  : game.winner === "W"
                    ? "白胜"
                    : "平局"
                : game.current_player === "B"
                  ? "黑行棋"
                  : "白行棋"}
            </span>
            <span className="sep">·</span>
            <span className="tabular">第 {game.move_number} 手</span>
            <span className="sep desktop-only">·</span>
            <span className="tabular desktop-only">
              提子 {displayedCaptures.B}/{displayedCaptures.W}
            </span>
          </div>
        )}
      </div>

      <div className="topbar-right">
        <button
          className="engine-pill"
          data-testid="engine-status-pill"
          onClick={() => setSettingsOpen(true)}
          title={status?.engine_message || engineLabel}
          type="button"
        >
          <span className={`status-dot ${engineDotClass}`} />
          <span className="engine-pill-text">{engineLabel}</span>
        </button>

        <select
          aria-label="Language"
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
          href="/card-editor"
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
