import { useRef, useState, type ChangeEvent } from "react";
import { getCardText, listUsableSkills, uiLabel } from "../i18n/locale";
import { useGame } from "../state/gameStore";

export function MobileSheet() {
  const {
    mobileSheetOpen,
    setMobileSheetOpen,
    game,
    catalogCards,
    localePack,
    settings,
    analysis,
    events,
    reviewIndex,
    setReviewStep,
    scoreGame,
    resignGame,
    triggerActiveSkill,
    importSgfText,
    exportCurrentSgf,
    setWikiOpen,
    setSettingsOpen,
    updateSettings
  } = useGame();

  const fileRef = useRef<HTMLInputElement | null>(null);
  const [cardExpanded, setCardExpanded] = useState(false);
  if (!mobileSheetOpen) return null;

  const activeCardId = game?.rogue_card ?? null;
  const activeCard = activeCardId ? getCardText(localePack, activeCardId, catalogCards[activeCardId]) : null;
  const usableSkills = listUsableSkills(game, localePack, catalogCards);
  const challengeNames = (game?.challenge_cards ?? [])
    .map((cid) => getCardText(localePack, cid, catalogCards[cid]).name)
    .join(" · ");
  const blackWr = analysis?.analysis_ready ? Math.round(analysis.winrate * 100) : 50;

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

  return (
    <div
      className="sheet-backdrop"
      data-testid="mobile-sheet-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) setMobileSheetOpen(false);
      }}
    >
      <section className="bottom-sheet" data-testid="mobile-sheet">
        <div className="sheet-handle" />
        <div className="sheet-header">
          <h3>对局菜单</h3>
          <button className="sheet-close" onClick={() => setMobileSheetOpen(false)} type="button">
            ✕
          </button>
        </div>

        <div className="sheet-body">
          {activeCardId && activeCard ? (
            <div className="sheet-card">
              <div className="rogue-header">
                <img
                  alt={activeCard.name}
                  className="rogue-medal-sm"
                  src={`/static/assets/icons/cards-medal/${activeCardId}.webp`}
                />
                <div>
                  <div className="rogue-name">
                    {activeCard.name} {game?.rogue_evolution ? `Lv.${game.rogue_evolution.level}` : ""}
                  </div>
                  <p
                    className={`rogue-desc ${
                      activeCard.desc && activeCard.desc !== activeCard.summary
                        ? "is-toggleable"
                        : ""
                    }`}
                    onClick={() => {
                      if (activeCard.desc && activeCard.desc !== activeCard.summary) {
                        setCardExpanded((v) => !v);
                      }
                    }}
                  >
                    {cardExpanded || !activeCard.summary ? activeCard.desc : activeCard.summary}
                  </p>
                </div>
              </div>
              {usableSkills.map((skill) => (
                <button
                  className="btn-skill"
                  key={skill.id}
                  onClick={() => {
                    triggerActiveSkill(skill.id);
                    setMobileSheetOpen(false);
                  }}
                  type="button"
                >
                  {usableSkills.length > 1 || skill.id !== activeCardId
                    ? `发动「${skill.name}」（剩余 ${skill.uses} 次）`
                    : `发动技能（剩余 ${skill.uses} 次）`}
                </button>
              ))}
              {game?.challenge_beta && challengeNames && (
                <div className="challenge-strip">
                  <span>第 {game.challenge_stage}/5 关阵容：{challengeNames}</span>
                </div>
              )}
            </div>
          ) : (
            <div className="empty-card-note">{uiLabel(settings.locale, "noCard")}</div>
          )}

          <div className="sheet-eval tabular">
            <span>黑胜率 {blackWr}%</span>
            <span>贴目 {game?.komi ?? 7.5}</span>
          </div>

          <div className="sheet-actions-grid">
            <button
              className="act-btn"
              disabled={!game || game.game_over}
              onClick={() => {
                scoreGame();
                setMobileSheetOpen(false);
              }}
              type="button"
            >
              {uiLabel(settings.locale, "score")}
            </button>
            <button
              className="act-btn act-danger"
              disabled={!game || game.game_over}
              onClick={() => {
                resignGame();
                setMobileSheetOpen(false);
              }}
              type="button"
            >
              {uiLabel(settings.locale, "resign")}
            </button>
            <button
              className="act-btn"
              disabled={!game || game.moves_list.length === 0}
              onClick={() => {
                setReviewStep(reviewIndex === null ? game?.moves_list.length ?? 0 : null);
                setMobileSheetOpen(false);
              }}
              type="button"
            >
              {reviewIndex === null ? uiLabel(settings.locale, "reviewMode") : uiLabel(settings.locale, "exitReview")}
            </button>
            <button className="act-btn" onClick={() => fileRef.current?.click()} type="button">
              {uiLabel(settings.locale, "importSgf")}
            </button>
            <button className="act-btn" disabled={!game} onClick={exportCurrentSgf} type="button">
              {uiLabel(settings.locale, "exportSgf")}
            </button>
            <button
              className="act-btn"
              onClick={() => {
                setMobileSheetOpen(false);
                setWikiOpen(true);
              }}
              type="button"
            >
              {uiLabel(settings.locale, "wiki")}
            </button>
            <button
              className="act-btn"
              onClick={() => {
                setMobileSheetOpen(false);
                setSettingsOpen(true);
              }}
              type="button"
            >
              {uiLabel(settings.locale, "settings")}
            </button>
            <a className="act-btn" href="/card-editor" rel="noopener noreferrer" target="_blank">
              {uiLabel(settings.locale, "cardEditor")}
            </a>
          </div>

          <input accept=".sgf" hidden onChange={handleFile} ref={fileRef} type="file" />

          <div className="overlay-toggles">
            <label className="chip-toggle">
              <input
                checked={settings.boardStyle === "kingdom"}
                onChange={(e) =>
                  updateSettings({ boardStyle: e.target.checked ? "kingdom" : "traditional" })
                }
                type="checkbox"
              />
              <span>{uiLabel(settings.locale, "styleKingdom")}</span>
            </label>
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
                checked={settings.showOwnership}
                onChange={(e) => updateSettings({ showOwnership: e.target.checked })}
                type="checkbox"
              />
              <span>{uiLabel(settings.locale, "ownershipLabel")}</span>
            </label>
          </div>

          <div className="sheet-events">
            {events.slice(0, 12).map((ev) => (
              <div className={`event-item tone-${ev.tone}`} key={ev.id}>
                <span className="event-time tabular">{ev.time}</span>
                <span className="event-text">{ev.text}</span>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
