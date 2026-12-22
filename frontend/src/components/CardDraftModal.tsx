import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { CardOfferItem, CatalogCardConfig } from "../contracts/protocol";
import { formatCardLevelBonus, getCardText, uiLabel } from "../i18n/locale";
import { useGame } from "../state/gameStore";

type CardAura = "gold" | "azure" | "crimson" | "jade";

function resolveCardAura(
  catalogCard: CatalogCardConfig | undefined,
  offerCard: CardOfferItem
): CardAura {
  const cat = (
    catalogCard?.challenge_category ||
    offerCard.meta?.challenge_category ||
    offerCard.meta?.effect ||
    catalogCard?.meta?.type ||
    offerCard.meta?.type ||
    ""
  ).toLowerCase();

  if (catalogCard?.featured || cat.includes("active") || cat.includes("主动")) return "gold";
  if (cat.includes("trap") || cat.includes("陷阱") || cat.includes("debuff") || cat.includes("削弱")) {
    return "crimson";
  }
  if (
    cat.includes("zone") ||
    cat.includes("restriction") ||
    cat.includes("禁区") ||
    cat.includes("限制") ||
    cat.includes("规则")
  ) {
    return "azure";
  }
  return "jade";
}

function handleCardTilt(e: PointerEvent<HTMLButtonElement>) {
  if (e.pointerType === "touch") return;
  const el = e.currentTarget;
  const rect = el.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const px = (e.clientX - rect.left) / rect.width;
  const py = (e.clientY - rect.top) / rect.height;
  const rx = (0.5 - py) * 14;
  const ry = (px - 0.5) * 16;
  el.style.setProperty("--rx", `${rx.toFixed(2)}deg`);
  el.style.setProperty("--ry", `${ry.toFixed(2)}deg`);
  el.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
  el.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);
}

function resetCardTilt(e: PointerEvent<HTMLButtonElement>) {
  const el = e.currentTarget;
  el.style.removeProperty("--rx");
  el.style.removeProperty("--ry");
  el.style.removeProperty("--mx");
  el.style.removeProperty("--my");
}

export function CardDraftModal() {
  const { pendingOffer, catalogCards, profile, localePack, settings, selectDraftCard, rerollDraftOffer } = useGame();
  const [pickedId, setPickedId] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    setPickedId(null);
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [pendingOffer]);

  if (!pendingOffer || pendingOffer.cards.length === 0) return null;

  const handlePick = (cardId: string) => {
    if (pickedId !== null) return;
    setPickedId(cardId);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      selectDraftCard(cardId);
    }, 220);
  };

  return (
    <div className="draft-stage-backdrop" data-testid="card-draft-backdrop">
      <div className="draft-stage" data-testid="card-draft-modal" role="dialog">
        <div className="draft-stage-head">
          <h2>
            {pendingOffer.challengeBeta
              ? uiLabel(settings.locale, "challengeDraftTitle", { s: pendingOffer.challengeStage })
              : uiLabel(settings.locale, "pickCardPrompt")}
          </h2>
          {pendingOffer.challengeBeta && (
            <button
              className="top-btn draft-reroll-btn"
              data-testid="draft-reroll-btn"
              disabled={pendingOffer.refreshRemaining <= 0 || pickedId !== null}
              onClick={rerollDraftOffer}
              type="button"
            >
              {uiLabel(settings.locale, "reroll")} ({pendingOffer.refreshRemaining})
            </button>
          )}
        </div>

        <div className="draft-grid">
          {pendingOffer.cards.map((card, index) => {
            const loc = getCardText(localePack, card.id, catalogCards[card.id], card, settings.locale);
            const aura = resolveCardAura(catalogCards[card.id], card);
            const saved = profile?.cards?.[card.id];
            const cardLevel = card.level ?? saved?.level ?? 1;
            const cardXp = card.xp ?? saved?.xp ?? 0;
            const cardNextXp = card.next_xp !== undefined ? card.next_xp : (saved?.next_xp ?? 3);
            const xpPct =
              cardNextXp === null ? 100 : Math.min(100, Math.round((cardXp / Math.max(1, cardNextXp)) * 100));
            const bonusText = formatCardLevelBonus(settings.locale, card.id, cardLevel);
            const stateClass =
              pickedId === card.id ? "is-picked" : pickedId !== null ? "is-dismissed" : "";

            return (
              <button
                className={`draft-card ${stateClass}`}
                data-aura={aura}
                data-testid={`draft-card-${card.id}`}
                key={card.id}
                onClick={() => handlePick(card.id)}
                onPointerLeave={resetCardTilt}
                onPointerMove={handleCardTilt}
                type="button"
              >
                <span
                  className="draft-card-surface"
                  style={{ animationDelay: `${index * 85}ms, ${index * 360 + 520}ms` }}
                >
                  <span aria-hidden="true" className="draft-card-foil" />
                  <span className="draft-level-row">
                    <span className="draft-level-pill" data-testid={`draft-level-${card.id}`}>
                      {uiLabel(settings.locale, "cardLevelBadge", { n: cardLevel })}
                    </span>
                    <span className="draft-bonus-chip tabular">{bonusText}</span>
                  </span>
                  <span className="draft-medal-wrap">
                    <span aria-hidden="true" className="draft-medal-ring" />
                    <img
                      alt={loc.name}
                      className="draft-medal"
                      src={`/static/assets/icons/cards-medal/${card.id}.webp`}
                    />
                  </span>
                  <h3 className="draft-name">{loc.name}</h3>
                  <p className="draft-desc">{loc.summary || loc.desc}</p>
                  <span className="draft-xp-wrap">
                    <span className="draft-xp-bar">
                      <span className="draft-xp-fill" style={{ width: `${xpPct}%` }} />
                    </span>
                    <span className="draft-xp-text tabular">
                      {cardNextXp === null
                        ? uiLabel(settings.locale, "cardXpMax")
                        : uiLabel(settings.locale, "cardXpProgress", { xp: cardXp, next: cardNextXp })}
                    </span>
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
