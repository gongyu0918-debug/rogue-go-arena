import { useState } from "react";
import type { BoardTheme, LocaleCode, TouchConfirmMode } from "../contracts/protocol";
import { formatTierName, localizeEngineMessage, localizeGpuTier, SUPPORTED_LOCALES, uiLabel } from "../i18n/locale";
import { useGame } from "../state/gameStore";

const THEMES: { id: BoardTheme; labelKey: string; swatch: string }[] = [
  {
    id: "kingdom",
    labelKey: "themeKingdom",
    swatch: "linear-gradient(135deg, #1b4a69 0%, #3b7da3 42%, #e6d7b0 65%, #c59b49 100%)"
  },
  { id: "kaya", labelKey: "themeKaya", swatch: "linear-gradient(135deg, #dfb86c, #b58438)" },
  { id: "hinoki", labelKey: "themeHinoki", swatch: "linear-gradient(135deg, #ead6a7, #cfa86a)" },
  { id: "walnut", labelKey: "themeWalnut", swatch: "linear-gradient(135deg, #755237, #4e331f)" },
  { id: "slate", labelKey: "themeSlate", swatch: "linear-gradient(135deg, #d8dfe6, #b5c0cc)" }
];

export function SettingsModal() {
  const {
    settingsOpen,
    setSettingsOpen,
    settings,
    localePack,
    updateSettings,
    status,
    gpu,
    profile,
    resetPlayerProfile,
    restartKataGo,
    stopKataGo,
    updateIdleTimeout
  } = useGame();

  const [copiedUrl, setCopiedUrl] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  if (!settingsOpen) return null;

  const upgradedCount = profile
    ? Object.values(profile.cards).filter((c) => c.level > 1 || c.total_xp > 0).length
    : 0;

  const handleResetSave = async () => {
    if (!confirmReset) {
      setConfirmReset(true);
      setResetDone(false);
      return;
    }
    await resetPlayerProfile();
    setConfirmReset(false);
    setResetDone(true);
    window.setTimeout(() => setResetDone(false), 2400);
  };

  const lanUrls = status?.access_urls?.lan ?? [];
  const copyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      window.setTimeout(() => setCopiedUrl(""), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div
      className="modal-backdrop"
      data-testid="settings-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) setSettingsOpen(false);
      }}
    >
      <div className="modal-card modal-md" data-testid="settings-modal" role="dialog">
        <div className="modal-head">
          <h2>{uiLabel(settings.locale, "settings")}</h2>
          <button className="modal-close" onClick={() => setSettingsOpen(false)} type="button">
            ✕
          </button>
        </div>

        <div className="modal-body settings-body">
          <div className="setting-block">
            <label>{uiLabel(settings.locale, "ownershipStyleLabel")}</label>
            <div className="style-switch-row">
              <button
                className={`theme-btn ${settings.ownershipStyle === "kingdom" ? "is-active" : ""}`}
                data-testid="style-kingdom-btn"
                onClick={() => updateSettings({ ownershipStyle: "kingdom", theme: "kingdom", showOwnership: true })}
                type="button"
              >
                <span
                  className="swatch-dot"
                  style={{ background: "linear-gradient(135deg, #1b4d6e, #cdb889)" }}
                />
                <span>{uiLabel(settings.locale, "styleKingdom")}</span>
              </button>
              <button
                className={`theme-btn ${settings.ownershipStyle === "traditional" ? "is-active" : ""}`}
                data-testid="style-traditional-btn"
                onClick={() => updateSettings({ ownershipStyle: "traditional", showOwnership: true })}
                type="button"
              >
                <span
                  className="swatch-dot"
                  style={{ background: "linear-gradient(135deg, #dfb86c, #b58438)" }}
                />
                <span>{uiLabel(settings.locale, "styleTraditional")}</span>
              </button>
            </div>
          </div>

          <div className="setting-block">
            <label>{uiLabel(settings.locale, "boardThemeLabel")}</label>
            <div className="theme-swatches">
              {THEMES.map((item) => (
                <button
                  className={`theme-btn ${settings.theme === item.id ? "is-active" : ""}`}
                  data-testid={`theme-${item.id}-btn`}
                  key={item.id}
                  onClick={() => updateSettings({ theme: item.id })}
                  type="button"
                >
                  <span className="swatch-dot" style={{ background: item.swatch }} />
                  <span>{uiLabel(settings.locale, item.labelKey)}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="setting-block two-col">
            <div>
              <label>{uiLabel(settings.locale, "languageLabel")}</label>
              <select
                onChange={(e) => updateSettings({ locale: e.target.value as LocaleCode })}
                value={settings.locale}
              >
                {SUPPORTED_LOCALES.map((loc) => (
                  <option key={loc.code} value={loc.code}>
                    {loc.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label>{uiLabel(settings.locale, "touchConfirmLabel")}</label>
              <select
                onChange={(e) => updateSettings({ touchConfirm: e.target.value as TouchConfirmMode })}
                value={settings.touchConfirm}
              >
                <option value="auto">{uiLabel(settings.locale, "touchAuto")}</option>
                <option value="always">{uiLabel(settings.locale, "touchAlways")}</option>
                <option value="off">{uiLabel(settings.locale, "touchOff")}</option>
              </select>
            </div>
          </div>

          <div className="setting-block overlay-toggles">
            <label className="chip-toggle">
              <input
                checked={settings.showCoords}
                onChange={(e) => updateSettings({ showCoords: e.target.checked })}
                type="checkbox"
              />
              <span>{uiLabel(settings.locale, "coordsLabel")}</span>
            </label>
            <label className="chip-toggle">
              <input
                checked={settings.showMoveNumbers}
                onChange={(e) => updateSettings({ showMoveNumbers: e.target.checked })}
                type="checkbox"
              />
              <span>{uiLabel(settings.locale, "moveNumsLabel")}</span>
            </label>
            <label className="chip-toggle">
              <input
                checked={settings.soundEnabled}
                onChange={(e) => updateSettings({ soundEnabled: e.target.checked })}
                type="checkbox"
              />
              <span>{uiLabel(settings.locale, "soundLabel")}</span>
            </label>
            <label className="chip-toggle">
              <input
                checked={settings.showOwnership}
                onChange={(e) => updateSettings({ showOwnership: e.target.checked })}
                type="checkbox"
              />
              <span>{uiLabel(settings.locale, "ownershipLabel")}</span>
            </label>
          </div>

          <div className="setting-block engine-info-box">
            <div className="engine-info-top">
              <strong>{uiLabel(settings.locale, "engineHeading")}</strong>
              <span>{localizeEngineMessage(settings.locale, localePack, status, "engineStopped")}</span>
            </div>
            {gpu && (
              <div className="engine-gpu-line">
                {gpu.name} · {localizeGpuTier(settings.locale, gpu.tier_label)}
              </div>
            )}
            <div className="engine-actions">
              <select
                aria-label={uiLabel(settings.locale, "idleTimeoutLabel")}
                onChange={(e) => void updateIdleTimeout(Number(e.target.value))}
                value={String(status?.engine_idle_timeout_seconds ?? 300)}
              >
                <option value="60">{uiLabel(settings.locale, "idle60")}</option>
                <option value="300">{uiLabel(settings.locale, "idle300")}</option>
                <option value="900">{uiLabel(settings.locale, "idle900")}</option>
                <option value="0">{uiLabel(settings.locale, "idleNever")}</option>
              </select>
              {!status?.no_katago && (
                <>
                  <button className="mini-btn" onClick={() => void restartKataGo()} type="button">
                    {uiLabel(settings.locale, "restartEngine")}
                  </button>
                  <button className="mini-btn" onClick={() => void stopKataGo()} type="button">
                    {uiLabel(settings.locale, "stopEngine")}
                  </button>
                </>
              )}
            </div>
          </div>

          {lanUrls.length > 0 && (
            <div className="setting-block lan-box">
              <label>{uiLabel(settings.locale, "lanShare")}</label>
              {lanUrls.map((url) => (
                <div className="lan-row" key={url}>
                  <code>{url}</code>
                  <button className="mini-btn" onClick={() => void copyUrl(url)} type="button">
                    {copiedUrl === url ? uiLabel(settings.locale, "copied") : uiLabel(settings.locale, "copy")}
                  </button>
                </div>
              ))}
            </div>
          )}

          {profile?.rank && (
            <div className="setting-block profile-reset-box">
              <div className="engine-info-top">
                <strong>{uiLabel(settings.locale, "profileHeading")}</strong>
                <span className={`tier-pill tier-${profile.rank.tier_id}`}>
                  {formatTierName(settings.locale, profile.rank.tier_id, profile.rank.division_roman)} · {profile.rank.lp} {uiLabel(settings.locale, "rankedLpLabel")}
                </span>
              </div>
              <div className="profile-reset-row">
                <span className="engine-gpu-line tabular">
                  {uiLabel(settings.locale, "rankedRecord", { w: profile.rank.wins, l: profile.rank.losses })} ·{" "}
                  {uiLabel(settings.locale, "profileCardsUpgraded", { n: upgradedCount })}
                </span>
                <button
                  className={`mini-btn ${confirmReset ? "is-danger-confirm" : ""}`}
                  data-testid="reset-profile-btn"
                  onClick={() => void handleResetSave()}
                  type="button"
                >
                  {resetDone
                    ? uiLabel(settings.locale, "profileResetDone")
                    : confirmReset
                      ? uiLabel(settings.locale, "profileResetConfirm")
                      : uiLabel(settings.locale, "profileResetBtn")}
                </button>
              </div>
            </div>
          )}

          <div className="setting-footer-links">
            <a className="top-btn" href={`/card-editor?lang=${settings.locale}`} rel="noopener noreferrer" target="_blank">
              {uiLabel(settings.locale, "cardEditor")} ↗
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
