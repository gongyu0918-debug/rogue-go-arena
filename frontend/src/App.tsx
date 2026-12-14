import { BoardCanvas } from "./board/BoardCanvas";
import { resolveZoneKind } from "./board/zoneEffects";
import { CardDraftModal } from "./components/CardDraftModal";
import { CardFxOverlay } from "./components/CardFxOverlay";
import { ConfirmMoveBar } from "./components/ConfirmMoveBar";
import { GameOverModal } from "./components/GameOverModal";
import { MobileDock } from "./components/MobileDock";
import { MobileSheet } from "./components/MobileSheet";
import { NewGameModal } from "./components/NewGameModal";
import { ReviewBar } from "./components/ReviewBar";
import { SettingsModal } from "./components/SettingsModal";
import { SidePanel } from "./components/SidePanel";
import { ToastStack } from "./components/ToastStack";
import { TopBar } from "./components/TopBar";
import { WikiModal } from "./components/WikiModal";
import { getCardText, uiLabel } from "./i18n/locale";
import { useGame } from "./state/gameStore";

export function App() {
  const {
    game,
    catalogCards,
    localePack,
    settings,
    analysis,
    reviewAnalysis,
    mapSeed,
    territoryAge,
    targetingMode,
    exchangeFrom,
    pendingPoint,
    awaitingServerMove,
    aiThinking,
    waitingForOpponent,
    waitingPhase,
    recentStoneFx,
    quickthinkLeft,
    reviewIndex,
    reviewSize,
    displayedBoard,
    displayedLastMove,
    displayedMovesList,
    handleBoardSelect,
    setMobileSheetOpen
  } = useGame();

  const interactive = Boolean(
    game &&
      reviewIndex === null &&
      !game.game_over &&
      !game.ai_observer &&
      !awaitingServerMove &&
      (targetingMode !== "none" || game.two_player || game.current_player === game.player_color)
  );

  const activeCardId = game?.rogue_card ?? null;
  const activeCardText = activeCardId
    ? getCardText(localePack, activeCardId, catalogCards[activeCardId], undefined, settings.locale)
    : null;
  const rogueZoneKind = resolveZoneKind([...(game?.challenge_cards ?? []), game?.rogue_card]);
  const aiRogueZoneKind = resolveZoneKind([game?.ai_rogue_card]);

  return (
    <div className="app-shell">
      <TopBar />

      {/* Mobile compact status & held-card bar */}
      <button
        className="mobile-strip"
        data-testid="mobile-card-strip"
        onClick={() => setMobileSheetOpen(true)}
        type="button"
      >
        <div className="mobile-strip-left">
          {activeCardId && activeCardText ? (
            <>
              <img
                alt={activeCardText.name}
                className="mobile-strip-medal"
                src={`/static/assets/icons/cards-medal/${activeCardId}.webp`}
              />
              <span className="mobile-strip-card">{activeCardText.name}</span>
              {game?.rogue_evolution && (
                <span className="evo-badge">Lv.{game.rogue_evolution.level}</span>
              )}
            </>
          ) : (
            <span className="mobile-strip-empty">
              {game
                ? game.two_player
                  ? uiLabel(settings.locale, "modeTwoPlayer")
                  : uiLabel(settings.locale, "standardPlay")
                : uiLabel(settings.locale, "readyToStart")}
            </span>
          )}
        </div>
        <div className="mobile-strip-right tabular">
          {reviewIndex === null && waitingForOpponent ? (
            <span className="mobile-thinking-pill">
              <span
                className={`stone-badge ${(aiThinking.color ?? game?.current_player ?? "W") === "B" ? "stone-b" : "stone-w"} is-pulsing`}
              />
              <span>
                {waitingPhase === "scoring"
                  ? uiLabel(settings.locale, "scoringInProgress")
                  : waitingPhase === "coach_move"
                    ? uiLabel(settings.locale, "coachThinking")
                    : uiLabel(settings.locale, "aiThinking")}
              </span>
            </span>
          ) : quickthinkLeft !== null ? (
            <span className="qt-pill">⚡ {quickthinkLeft.toFixed(1)}s</span>
          ) : analysis?.analysis_ready ? (
            <span>{uiLabel(settings.locale, "blackWinrate", { n: Math.round(analysis.winrate * 100) })}</span>
          ) : (
            <span>{uiLabel(settings.locale, "menuToggle")}</span>
          )}
        </div>
      </button>

      <main className="workspace">
        <section className="board-column">
          <BoardCanvas
            aiRogueSealPoints={reviewIndex === null ? game?.ai_rogue_seal_points ?? [] : []}
            aiRogueZoneKind={aiRogueZoneKind}
            board={displayedBoard}
            boardSize={reviewIndex !== null ? reviewSize : game?.size ?? 19}
            exchangeSource={exchangeFrom}
            interactive={interactive}
            recentStoneFx={reviewIndex === null ? recentStoneFx : null}
            waitingColor={aiThinking.color ?? game?.current_player ?? "W"}
            waitingForOpponent={Boolean(reviewIndex === null && waitingForOpponent)}
            waitingPhase={waitingPhase}
            josekiDone={Boolean(game?.rogue_joseki_done)}
            josekiTargets={reviewIndex === null ? game?.rogue_joseki_targets ?? [] : []}
            koPoint={reviewIndex === null ? game?.ko_point ?? null : null}
            lastMove={displayedLastMove}
            movesList={displayedMovesList}
            nextColor={game?.current_player ?? "B"}
            onSelectPoint={handleBoardSelect}
            ownership={reviewIndex === null ? analysis?.ownership ?? [] : reviewAnalysis?.ownership ?? []}
            pendingPoint={pendingPoint}
            puppetTarget={reviewIndex === null ? game?.rogue_puppet_target ?? null : null}
            rogueTrapPoint={
              reviewIndex === null && !game?.rogue_trap_sprung ? game?.rogue_trap_point ?? null : null
            }
            rogueSealPoints={reviewIndex === null ? game?.rogue_seal_points ?? [] : []}
            rogueZoneKind={rogueZoneKind}
            targetingMode={targetingMode}
            showCoords={settings.showCoords}
            showHints={settings.showHints}
            showMoveNumbers={settings.showMoveNumbers}
            showOwnership={settings.showOwnership}
            theme={settings.theme}
            ownershipStyle={settings.ownershipStyle}
            locale={settings.locale}
            mapSeed={mapSeed}
            territoryAge={territoryAge}
            topMoves={reviewIndex === null ? analysis?.top_moves ?? [] : reviewAnalysis?.top_moves ?? []}
          />
          <CardFxOverlay />
          <ReviewBar />
        </section>

        <SidePanel />
      </main>

      <ConfirmMoveBar />
      <MobileDock />
      <MobileSheet />

      <NewGameModal />
      <CardDraftModal />
      <SettingsModal />
      <WikiModal />
      <GameOverModal />
      <ToastStack />
    </div>
  );
}
