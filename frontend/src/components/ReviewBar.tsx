import { uiLabel } from "../i18n/locale";
import { useGame } from "../state/gameStore";

export function ReviewBar() {
  const {
    reviewIndex,
    reviewMoves,
    settings,
    status,
    setReviewStep,
    analyzeCurrentReview,
    exportCurrentSgf
  } = useGame();

  if (reviewIndex === null || !reviewMoves) return null;
  const total = reviewMoves.length;

  return (
    <div className="review-bar" data-testid="review-bar">
      <div className="review-controls">
        <button className="mini-btn" onClick={() => setReviewStep(0)} type="button">
          |&lt;
        </button>
        <button className="mini-btn" onClick={() => setReviewStep(reviewIndex - 1)} type="button">
          &lt;
        </button>
        <input
          className="review-slider"
          max={total}
          min={0}
          onChange={(e) => setReviewStep(Number(e.target.value))}
          type="range"
          value={reviewIndex}
        />
        <button className="mini-btn" onClick={() => setReviewStep(reviewIndex + 1)} type="button">
          &gt;
        </button>
        <button className="mini-btn" onClick={() => setReviewStep(total)} type="button">
          &gt;|
        </button>
        <span className="tabular review-counter">
          {reviewIndex}/{total}
        </span>
      </div>
      <div className="review-actions">
        {!status?.no_katago && (
          <button className="mini-btn" onClick={analyzeCurrentReview} type="button">
            {uiLabel(settings.locale, "aiAnalyzePos")}
          </button>
        )}
        <button className="mini-btn" onClick={exportCurrentSgf} type="button">
          {uiLabel(settings.locale, "exportSgf")}
        </button>
        <button className="mini-btn act-primary" onClick={() => setReviewStep(null)} type="button">
          {uiLabel(settings.locale, "exitReview")}
        </button>
      </div>
    </div>
  );
}
