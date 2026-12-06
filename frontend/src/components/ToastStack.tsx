import { useGame } from "../state/gameStore";

export function ToastStack() {
  const { toasts, evolvedBanner, dismissToast } = useGame();

  if (toasts.length === 0 && !evolvedBanner) return null;

  return (
    <div aria-live="polite" className="toast-stack">
      {evolvedBanner && (
        <div className="toast-item tone-good">
          <span>✨ 卡牌进化完成！已升至 Lv.{evolvedBanner.level}</span>
        </div>
      )}
      {toasts.map((item) => (
        <button
          className={`toast-item tone-${item.tone}`}
          key={item.id}
          onClick={() => dismissToast(item.id)}
          type="button"
        >
          <span>{item.text}</span>
        </button>
      ))}
    </div>
  );
}
