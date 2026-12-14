import { getCardText } from "../i18n/locale";
import { useGame } from "../state/gameStore";

const THEMED_BANNER_CARDS = new Set([
  "blackhole",
  "golden_corner",
  "fog",
  "seal",
  "erosion",
  "lethal_trap",
  "territory_focus",
  "influence_focus",
  "corner_enclosure"
]);

export function CardFxOverlay() {
  const { cardBanner, impactPopup, evolvedBanner, catalogCards, localePack, settings } = useGame();

  if (!cardBanner && !impactPopup && !evolvedBanner) return null;

  const bannerThemeClass =
    cardBanner?.cardId && THEMED_BANNER_CARDS.has(cardBanner.cardId)
      ? `fx-card-theme--${cardBanner.cardId}`
      : "";

  const impactCardName = impactPopup?.card_id
    ? getCardText(localePack, impactPopup.card_id, catalogCards[impactPopup.card_id], undefined, settings.locale).name
    : "";
  const evolvedCardName = evolvedBanner?.card_id
    ? getCardText(localePack, evolvedBanner.card_id, catalogCards[evolvedBanner.card_id], undefined, settings.locale).name
    : "";

  const delta = impactPopup?.winrate_delta;
  const hasWrDelta = typeof delta === "number";
  const isGain = hasWrDelta
    ? delta >= 0
    : (impactPopup?.stones_gained ?? 0) + (impactPopup?.enemy_stones_lost ?? 0) > 0;
  const swingText = hasWrDelta
    ? `${delta >= 0 ? "+" : ""}${(delta * 100).toFixed(1)}%`
    : impactPopup
      ? `+${impactPopup.stones_gained} / -${impactPopup.enemy_stones_lost}`
      : "";

  return (
    <div aria-live="polite" className="board-fx-overlay">
      {cardBanner && (
        <div
          className={`fx-card-float fx-card-float--${cardBanner.kind} ${bannerThemeClass}`.trim()}
          key={cardBanner.id}
        >
          <span aria-hidden="true" className="fx-card-ring" />
          {cardBanner.cardId && (
            <img
              alt=""
              className="fx-card-medal"
              src={`/static/assets/icons/cards-medal/${cardBanner.cardId}.webp`}
            />
          )}
          <span className="fx-card-title">{cardBanner.title}</span>
        </div>
      )}

      {impactPopup && (
        <div
          className={`fx-impact-float ${isGain ? "fx-impact--gain" : "fx-impact--loss"}`}
          key={`imp-${impactPopup.card_id}-${swingText}`}
        >
          {impactCardName && <div className="fx-impact-name">{impactCardName}</div>}
          <div className="fx-impact-swing tabular">{swingText}</div>
          {typeof impactPopup.winrate_before === "number" &&
            typeof impactPopup.winrate_after === "number" && (
              <div className="fx-impact-meter">
                <div
                  className="fx-impact-meter-fill"
                  style={{ width: `${Math.round(impactPopup.winrate_after * 100)}%` }}
                />
              </div>
            )}
        </div>
      )}

      {evolvedBanner && (
        <div
          className="fx-evolved-float"
          key={`evo-${evolvedBanner.card_id}-${evolvedBanner.level}`}
        >
          <span aria-hidden="true" className="fx-evolved-aura" />
          <span className="fx-evolved-badge">Lv.{evolvedBanner.level}</span>
          {evolvedBanner.card_id && (
            <img
              alt={evolvedCardName}
              className="fx-evolved-medal"
              src={`/static/assets/icons/cards-medal/${evolvedBanner.card_id}.webp`}
            />
          )}
          {evolvedCardName && <div className="fx-evolved-title">{evolvedCardName}</div>}
        </div>
      )}
    </div>
  );
}
