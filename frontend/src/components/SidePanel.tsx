import { useRef, useState, type ChangeEvent } from "react";
import { getCardText, listUsableSkills, uiLabel } from "../i18n/locale";
import { useGame } from "../state/gameStore";

function WinrateSparkline({ history }: { history: number[] }) {
  if (history.length < 2) return null;
  const w = 280;
  const h = 44;
  const pts = history
    .map((wr, idx) => {
      const x = (idx / Math.max(1, history.length - 1)) * w;
      const y = h - Math.max(0.02, Math.min(0.98, wr)) * h;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg aria-hidden="true" className="sparkline" viewBox={`0 0 ${w} ${h}`}>
      <line stroke="rgba(255,255,255,0.12)" strokeDasharray="3 3" x1="0" x2={w} y1={h / 2} y2={h / 2} />
      <polyline fill="none" points={pts} stroke="#d4af37" strokeWidth="2" />
    </svg>
  );
}

export function SidePanel() {
  const {
    game,
    catalogCards,
    localePack,
    settings,
    analysis,
    winrateHistory,
    displayedCaptures,
    events,
    quickthinkLeft,
    lastImpact,
    reviewIndex,
    setReviewStep,
    setNewGameOpen,
    setWikiOpen,
    undoMove,
    passTurn,
    requestHint,
    scoreGame,
    resignGame,
    triggerActiveSkill,
    importSgfText,
    exportCurrentSgf,
    updateSettings
  } = useGame();

  const fileRef = useRef<HTMLInputElement | null>(null);
  const [cardExpanded, setCardExpanded] = useState(false);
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

  const activeCardId = game?.rogue_card ?? null;
  const activeCardText = activeCardId ? getCardText(localePack, activeCardId, catalogCards[activeCardId]) : null;
  const usableSkills = listUsableSkills(game, localePack, catalogCards);
  const challengeNames = (game?.challenge_cards ?? [])
    .map((cid) => getCardText(localePack, cid, catalogCards[cid]).name)
    .join(" · ");

  const evo = game?.rogue_evolution;
  const evoPct =
    evo && evo.next !== null
      ? Math.min(100, Math.round(((evo.charge - evo.floor) / Math.max(1, evo.next - evo.floor)) * 100))
      : 100;

  const blackWr = analysis?.analysis_ready ? Math.round(analysis.winrate * 100) : 50;
  const scoreLead = analysis?.analysis_ready ? analysis.score : 0;

  return (
    <aside className="side-panel" data-testid="side-panel">
      {/* Players HUD */}
      <section className="panel-card players-hud">
        <div className={`player-box ${game?.current_player === "B" ? "is-turn" : ""}`}>
          <span className="stone-badge stone-b" />
          <div className="player-meta">
            <div className="player-name">
              {game?.two_player ? "黑方" : game?.player_color === "B" ? "你 (黑)" : "KataGo (黑)"}
            </div>
            <div className="player-sub tabular">提 {displayedCaptures.B}</div>
          </div>
        </div>
        <div className={`player-box ${game?.current_player === "W" ? "is-turn" : ""}`}>
          <span className="stone-badge stone-w" />
          <div className="player-meta">
            <div className="player-name">
              {game?.two_player ? "白方" : game?.player_color === "W" ? "你 (白)" : "KataGo (白)"}
            </div>
            <div className="player-sub tabular">
              提 {displayedCaptures.W} · 贴 {game?.komi ?? 7.5}
            </div>
          </div>
        </div>
      </section>

      {/* QuickThink countdown bar */}
      {quickthinkLeft !== null && (
        <section className="panel-card quickthink-banner" data-testid="quickthink-banner">
          <strong>⚡ 快速思考倒计时</strong>
          <span className="tabular">{quickthinkLeft.toFixed(1)}s</span>
        </section>
      )}

      {/* Held Rogue Card & Challenge Stack */}
      <section className="panel-card rogue-card-panel">
        {activeCardId && activeCardText ? (
          <>
            <div className="rogue-header">
              <img
                alt={activeCardText.name}
                className="rogue-medal-sm"
                src={`/static/assets/icons/cards-medal/${activeCardId}.webp`}
              />
              <div className="rogue-title-col">
                <div className="rogue-title-row">
                  <span className="rogue-name">{activeCardText.name}</span>
                  {evo && <span className="evo-badge">Lv.{evo.level}</span>}
                </div>
                <p
                  className={`rogue-desc ${
                    activeCardText.desc && activeCardText.desc !== activeCardText.summary
                      ? "is-toggleable"
                      : ""
                  }`}
                  onClick={() => {
                    if (activeCardText.desc && activeCardText.desc !== activeCardText.summary) {
                      setCardExpanded((v) => !v);
                    }
                  }}
                >
                  {cardExpanded || !activeCardText.summary ? activeCardText.desc : activeCardText.summary}
                </p>
              </div>
            </div>

            {evo && (
              <div className="evo-progress-wrap">
                <div className="evo-progress-bar">
                  <div className="evo-progress-fill" style={{ width: `${evoPct}%` }} />
                </div>
                <span className="evo-charge tabular">
                  {evo.next === null ? "MAX" : `${evo.charge}/${evo.next}`}
                </span>
              </div>
            )}

            {usableSkills.map((skill, idx) => (
              <button
                className="btn-skill"
                data-testid={idx === 0 ? "activate-skill-btn" : `activate-skill-btn-${skill.id}`}
                key={skill.id}
                onClick={() => triggerActiveSkill(skill.id)}
                type="button"
              >
                {usableSkills.length > 1 || skill.id !== activeCardId
                  ? `发动「${skill.name}」（剩余 ${skill.uses} 次）`
                  : `发动技能（剩余 ${skill.uses} 次）`}
              </button>
            ))}

            {lastImpact && (
              <div className="impact-strip tabular">
                上次触发：+{lastImpact.stones_gained}子 / 消{lastImpact.enemy_stones_lost}子
                {lastImpact.winrate_delta !== undefined &&
                  ` · 胜率 ${lastImpact.winrate_delta >= 0 ? "+" : ""}${(lastImpact.winrate_delta * 100).toFixed(1)}%`}
              </div>
            )}
          </>
        ) : (
          <div className="empty-card-note">{uiLabel(settings.locale, "noCard")}</div>
        )}

        {game?.challenge_beta && (
          <div className="challenge-strip">
            <span>
              第 {game.challenge_stage}/5 关 · 已携 {game.challenge_cards.length} 张卡
            </span>
            {game.target && (
              <span className="tabular">
                残局让子 {game.target.stones} · 贴目 {game.komi}
              </span>
            )}
            {challengeNames && <span>阵容：{challengeNames}</span>}
          </div>
        )}

        {game?.ai_rogue_card && (
          <div className="ai-card-strip">
            <span>
              AI 卡牌：{getCardText(localePack, game.ai_rogue_card, catalogCards[game.ai_rogue_card]).name}
            </span>
          </div>
        )}
      </section>

      {/* Evaluation Bar */}
      <section className="panel-card eval-panel">
        <div className="eval-row">
          <span className="tabular">黑胜率 {blackWr}%</span>
          <span className="tabular">
            {scoreLead === 0 ? "均势" : scoreLead > 0 ? `黑 +${scoreLead.toFixed(1)}` : `白 +${(-scoreLead).toFixed(1)}`}
          </span>
        </div>
        <div className="eval-bar">
          <div className="eval-bar-black" style={{ width: `${blackWr}%` }} />
        </div>
        <WinrateSparkline history={winrateHistory} />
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
              checked={settings.showOwnership}
              onChange={(e) => updateSettings({ showOwnership: e.target.checked })}
              type="checkbox"
            />
            <span>{uiLabel(settings.locale, "ownershipLabel")}</span>
          </label>
          <label className="chip-toggle">
            <input
              checked={settings.showHints}
              onChange={(e) => updateSettings({ showHints: e.target.checked })}
              type="checkbox"
            />
            <span>{uiLabel(settings.locale, "hintsLabel")}</span>
          </label>
          <label className="chip-toggle">
            <input
              checked={settings.showMoveNumbers}
              onChange={(e) => updateSettings({ showMoveNumbers: e.target.checked })}
              type="checkbox"
            />
            <span>{uiLabel(settings.locale, "moveNumsLabel")}</span>
          </label>
        </div>
      </section>

      {/* Primary Controls */}
      <section className="panel-card controls-grid">
        <button className="act-btn act-primary" data-testid="side-new-game-btn" onClick={() => setNewGameOpen(true)} type="button">
          {uiLabel(settings.locale, "newGame")}
        </button>
        <button className="act-btn" data-testid="side-undo-btn" disabled={!game || game.moves_list.length === 0 || Boolean(game.rogue_undo_disabled)} onClick={undoMove} type="button">
          {uiLabel(settings.locale, "undo")}
        </button>
        <button className="act-btn" data-testid="side-pass-btn" disabled={!game || game.game_over} onClick={passTurn} type="button">
          {uiLabel(settings.locale, "pass")}
        </button>
        <button className="act-btn" data-testid="side-hint-btn" disabled={!game || game.game_over} onClick={requestHint} type="button">
          {uiLabel(settings.locale, "hint")}
        </button>
        <button className="act-btn" data-testid="side-score-btn" disabled={!game || game.game_over} onClick={scoreGame} type="button">
          {uiLabel(settings.locale, "score")}
        </button>
        <button className="act-btn act-danger" data-testid="side-resign-btn" disabled={!game || game.game_over} onClick={resignGame} type="button">
          {uiLabel(settings.locale, "resign")}
        </button>
      </section>

      {/* SGF & Review Tools */}
      <section className="panel-card sgf-row">
        <button
          className="mini-btn"
          disabled={!game || game.moves_list.length === 0}
          onClick={() => setReviewStep(reviewIndex === null ? game?.moves_list.length ?? 0 : null)}
          type="button"
        >
          {reviewIndex === null ? uiLabel(settings.locale, "reviewMode") : uiLabel(settings.locale, "exitReview")}
        </button>
        <button className="mini-btn" onClick={() => fileRef.current?.click()} type="button">
          {uiLabel(settings.locale, "importSgf")}
        </button>
        <button className="mini-btn" disabled={!game} onClick={exportCurrentSgf} type="button">
          {uiLabel(settings.locale, "exportSgf")}
        </button>
        <button className="mini-btn" onClick={() => setWikiOpen(true)} type="button">
          {uiLabel(settings.locale, "wiki")}
        </button>
        <input accept=".sgf" hidden onChange={handleFile} ref={fileRef} type="file" />
      </section>

      {/* Event Log */}
      {events.length > 0 && (
        <section className="panel-card event-log-panel">
          <div className="event-log-list">
            {events.map((ev) => (
              <div className={`event-item tone-${ev.tone}`} key={ev.id}>
                <span className="event-time tabular">{ev.time}</span>
                <span className="event-text">{ev.text}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </aside>
  );
}
