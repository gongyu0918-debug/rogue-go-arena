import { useMemo, useState } from "react";
import { getCardText, uiLabel } from "../i18n/locale";
import { useGame } from "../state/gameStore";

export function WikiModal() {
  const { wikiOpen, setWikiOpen, catalogCards, localePack, settings } = useGame();
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  const entries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return Object.entries(catalogCards)
      .map(([id, raw]) => {
        const text = getCardText(localePack, id, raw);
        const category = raw.meta?.type || raw.challenge_category || "其他";
        return { id, raw, category, ...text };
      })
      .filter((item) => {
        if (categoryFilter !== "all" && item.category !== categoryFilter) return false;
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) ||
          item.desc.toLowerCase().includes(q) ||
          item.id.toLowerCase().includes(q)
        );
      });
  }, [catalogCards, categoryFilter, localePack, query]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    Object.values(catalogCards).forEach((raw) => {
      const cat = raw.meta?.type || raw.challenge_category;
      if (cat) set.add(cat);
    });
    return ["all", ...Array.from(set)];
  }, [catalogCards]);

  if (!wikiOpen) return null;

  return (
    <div
      className="modal-backdrop"
      data-testid="wiki-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) setWikiOpen(false);
      }}
    >
      <div className="modal-card modal-xl" data-testid="wiki-modal" role="dialog">
        <div className="modal-head">
          <div>
            <h2>
              {uiLabel(settings.locale, "wiki")} · {Object.keys(catalogCards).length} 张肉鸽卡牌
            </h2>
            <p className="modal-sub">支持按名称、效果或流派快速检索全部 Rogue 卡牌。</p>
          </div>
          <button className="modal-close" onClick={() => setWikiOpen(false)} type="button">
            ✕
          </button>
        </div>

        <div className="wiki-toolbar">
          <input
            className="wiki-search"
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索卡牌名称或描述..."
            type="search"
            value={query}
          />
          <div className="wiki-cats">
            {categories.map((cat) => (
              <button
                className={`pill-btn ${categoryFilter === cat ? "is-active" : ""}`}
                key={cat}
                onClick={() => setCategoryFilter(cat)}
                type="button"
              >
                {cat === "all" ? "全部" : cat}
              </button>
            ))}
          </div>
        </div>

        <div className="wiki-grid">
          {entries.map((card) => (
            <div className="wiki-card" key={card.id}>
              <img
                alt={card.name}
                className="rogue-medal-sm"
                loading="lazy"
                src={`/static/assets/icons/cards-medal/${card.id}.webp`}
              />
              <div className="wiki-card-body">
                <div className="wiki-card-top">
                  <strong>{card.name}</strong>
                  <span className="draft-tag">{card.category}</span>
                </div>
                <p>{card.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
