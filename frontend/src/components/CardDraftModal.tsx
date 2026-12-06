import { getCardText, uiLabel } from "../i18n/locale";
import { useGame } from "../state/gameStore";

export function CardDraftModal() {
  const { pendingOffer, catalogCards, localePack, settings, selectDraftCard, rerollDraftOffer } = useGame();

  if (!pendingOffer || pendingOffer.cards.length === 0) return null;

  return (
    <div className="modal-backdrop" data-testid="card-draft-backdrop">
      <div className="modal-card modal-draft" data-testid="card-draft-modal" role="dialog">
        <div className="modal-head">
          <div>
            <h2>
              {pendingOffer.challengeBeta
                ? `第 ${pendingOffer.challengeStage} 关 · 抽取强化卡牌`
                : uiLabel(settings.locale, "pickCardPrompt")}
            </h2>
            <p className="modal-sub">
              从下列三张风格迥异的肉鸽卡牌中择一加入本局。
            </p>
          </div>
          {pendingOffer.challengeBeta && (
            <button
              className="top-btn"
              data-testid="draft-reroll-btn"
              disabled={pendingOffer.refreshRemaining <= 0}
              onClick={rerollDraftOffer}
              type="button"
            >
              {uiLabel(settings.locale, "reroll")} ({pendingOffer.refreshRemaining})
            </button>
          )}
        </div>

        <div className="draft-grid">
          {pendingOffer.cards.map((card) => {
            const loc = getCardText(localePack, card.id, catalogCards[card.id], card);
            const category = card.meta?.type || card.meta?.challenge_category || "Rogue";
            return (
              <button
                className="draft-card"
                data-testid={`draft-card-${card.id}`}
                key={card.id}
                onClick={() => selectDraftCard(card.id)}
                type="button"
              >
                <div className="draft-card-top">
                  <img
                    alt={loc.name}
                    className="draft-medal"
                    src={`/static/assets/icons/cards-medal/${card.id}.webp`}
                  />
                  <div className="draft-meta">
                    <span className="draft-tag">{category}</span>
                    <h3>{loc.name}</h3>
                  </div>
                </div>
                <p className="draft-desc">{loc.desc}</p>
                <span className="draft-pick-cta">{uiLabel(settings.locale, "pickThisCard")} →</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
