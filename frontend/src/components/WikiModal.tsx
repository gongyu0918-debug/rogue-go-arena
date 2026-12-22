import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { formatCardLevelBonus, getCardText, tCardCategory, uiLabel } from "../i18n/locale";
import { useGame } from "../state/gameStore";

function resolveWikiColumns(): number {
  if (typeof window === "undefined") return 3;
  if (window.innerWidth >= 820) return 3;
  if (window.innerWidth >= 560) return 2;
  return 1;
}

export function WikiModal() {
  const { wikiOpen, setWikiOpen, catalogCards, disabledCardIds, profile, localePack, settings } = useGame();
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [colCount, setColCount] = useState<number>(resolveWikiColumns);

  const disabledSet = useMemo(() => new Set(disabledCardIds), [disabledCardIds]);
  const activeCards = useMemo(
    () => Object.entries(catalogCards).filter(([id]) => !disabledSet.has(id)),
    [catalogCards, disabledSet]
  );

  useEffect(() => {
    const onResize = () => setColCount(resolveWikiColumns());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    if (!wikiOpen) {
      setExpandedIds(new Set());
    }
  }, [wikiOpen]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const entries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return activeCards
      .map(([id, raw]) => {
        const text = getCardText(localePack, id, raw, undefined, settings.locale);
        const category = raw.meta?.type || raw.challenge_category || "";
        const saved = profile?.cards?.[id];
        const level = saved?.level ?? 1;
        const xp = saved?.xp ?? 0;
        const nextXp = saved ? saved.next_xp : 3;
        const bonus = formatCardLevelBonus(settings.locale, id, level);
        return { id, raw, category, level, xp, nextXp, bonus, ...text };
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
  }, [activeCards, categoryFilter, localePack, profile, query, settings.locale]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    activeCards.forEach(([, raw]) => {
      const cat = raw.meta?.type || raw.challenge_category;
      if (cat) set.add(cat);
    });
    return ["all", ...Array.from(set)];
  }, [activeCards]);

  const columns = useMemo(() => {
    const cols: typeof entries[] = Array.from({ length: colCount }, () => []);
    entries.forEach((card, idx) => {
      cols[idx % colCount].push(card);
    });
    return cols;
  }, [colCount, entries]);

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
          <h2>
            {uiLabel(settings.locale, "wiki")} · {activeCards.length}
          </h2>
          <button className="modal-close" onClick={() => setWikiOpen(false)} type="button">
            ✕
          </button>
        </div>

        <div className="wiki-toolbar">
          <input
            className="wiki-search"
            onChange={(e) => setQuery(e.target.value)}
            placeholder={uiLabel(settings.locale, "searchCardsPlaceholder")}
            type="search"
            value={query}
          />
          {categories.length > 1 && (
            <div className="wiki-cats">
              {categories.map((cat) => (
                <button
                  className={`pill-btn ${categoryFilter === cat ? "is-active" : ""}`}
                  key={cat}
                  onClick={() => setCategoryFilter(cat)}
                  type="button"
                >
                  {tCardCategory(localePack, settings.locale, cat)}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="wiki-scroll">
          <div className="wiki-columns" style={{ "--wiki-cols": colCount } as CSSProperties}>
            {columns.map((col, colIdx) => (
              <div className="wiki-col" key={colIdx}>
                {col.map((card) => {
                  const hasFull = Boolean(card.desc && card.desc !== card.summary);
                  const isExpanded = !hasFull || expandedIds.has(card.id);
                  return (
                    <div
                      aria-expanded={hasFull ? isExpanded : undefined}
                      className={`wiki-card ${isExpanded ? "is-expanded" : ""} ${hasFull ? "is-clickable" : ""}`}
                      data-testid={`wiki-card-${card.id}`}
                      key={card.id}
                      onClick={() => {
                        if (hasFull) toggleExpand(card.id);
                      }}
                      onKeyDown={(e) => {
                        if (hasFull && (e.key === "Enter" || e.key === " ")) {
                          e.preventDefault();
                          toggleExpand(card.id);
                        }
                      }}
                      role={hasFull ? "button" : undefined}
                      tabIndex={hasFull ? 0 : undefined}
                    >
                      <img
                        alt={card.name}
                        className="rogue-medal-sm"
                        src={`/static/assets/icons/cards-medal/${card.id}.webp`}
                      />
                      <div className="wiki-card-body">
                        <div className="wiki-card-top">
                          <strong>{card.name}</strong>
                          <span className="wiki-level-pill tabular">
                            {uiLabel(settings.locale, "cardLevelBadge", { n: card.level })}
                          </span>
                          {hasFull && <span className="wiki-expand-cue">{isExpanded ? "▴" : "▾"}</span>}
                        </div>
                        <div className="wiki-level-row">
                          <span className="wiki-xp-bar">
                            <span
                              className="wiki-xp-fill"
                              style={{
                                width: `${card.nextXp === null ? 100 : Math.min(100, Math.round((card.xp / Math.max(1, card.nextXp)) * 100))}%`
                              }}
                            />
                          </span>
                          <span className="wiki-bonus-text tabular">{card.bonus}</span>
                        </div>
                        <p>{isExpanded ? card.desc : card.summary || card.desc}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
