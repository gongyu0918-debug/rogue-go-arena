import { resolveEventText, useGame } from "../state/gameStore";

export function ToastStack() {
  const { toasts, dismissToast, settings, localePack, catalogCards } = useGame();

  if (toasts.length === 0) return null;

  return (
    <div aria-live="polite" className="toast-stack">
      {toasts.map((item) => (
        <button
          className={`toast-item tone-${item.tone}`}
          key={item.id}
          onClick={() => dismissToast(item.id)}
          type="button"
        >
          <span>{resolveEventText(item, settings.locale, localePack, catalogCards)}</span>
        </button>
      ))}
    </div>
  );
}
