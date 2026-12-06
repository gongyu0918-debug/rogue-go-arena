import { useState } from "react";
import type { BoardSize, GameMode, NewGameOptions, StoneColor } from "../contracts/protocol";
import { useGame } from "../state/gameStore";

const MODE_OPTIONS: { id: GameMode; title: string; sub: string; needsEngine: boolean }[] = [
  { id: "rogue", title: "肉鸽对战 AI", sub: "3选1 卡牌强化 + AI 博弈", needsEngine: true },
  { id: "challenge", title: "5 关闯关构筑", sub: "递进卡牌构筑 + 套装羁绊", needsEngine: true },
  { id: "normal", title: "标准围棋", sub: "纯粹对弈 + 多档难度", needsEngine: true },
  { id: "study", title: "AI 学习观战", sub: "黑白双 AI 实时读盘推演", needsEngine: true },
  { id: "two_player", title: "本地双人对弈", sub: "面对面手谈（离线可用）", needsEngine: false }
];

const DIFFICULTIES = [
  { id: "easy", label: "轻松" },
  { id: "normal", label: "标准" },
  { id: "hard", label: "挑战" },
  { id: "master", label: "大师" }
];

const AI_STYLES = [
  { id: "balanced", label: "均衡" },
  { id: "territory", label: "实地" },
  { id: "influence", label: "厚势" },
  { id: "attack", label: "好战" },
  { id: "defense", label: "稳健" }
];

export function NewGameModal() {
  const { newGameOpen, setNewGameOpen, status, ranks, lastNewGameOpts, game, startNewGame } = useGame();
  const [mode, setMode] = useState<GameMode>(lastNewGameOpts.mode);
  const [size, setSize] = useState<BoardSize>(lastNewGameOpts.size);
  const [color, setColor] = useState<StoneColor>(lastNewGameOpts.player_color);
  const [difficulty, setDifficulty] = useState<string>(lastNewGameOpts.difficulty);
  const [twoPlayerRogue, setTwoPlayerRogue] = useState<boolean>(lastNewGameOpts.twoPlayerRogue ?? true);
  const [aiRogue, setAiRogue] = useState<boolean>(lastNewGameOpts.ai_rogue);
  const [level, setLevel] = useState<string>(lastNewGameOpts.level);
  const [aiStyle, setAiStyle] = useState<string>(lastNewGameOpts.ai_style);
  const [rules, setRules] = useState<"chinese" | "japanese">(lastNewGameOpts.rules);
  const [komi, setKomi] = useState<number>(lastNewGameOpts.komi);
  const [handicap, setHandicap] = useState<number>(lastNewGameOpts.handicap);
  const [showAdvanced, setShowAdvanced] = useState(false);

  if (!newGameOpen) return null;

  const noKataGo = Boolean(status?.no_katago);

  const handleLaunch = () => {
    const opts: NewGameOptions = {
      ...lastNewGameOpts,
      mode,
      size,
      player_color: color,
      difficulty,
      level,
      komi,
      handicap,
      rules,
      ai_rogue: mode === "rogue" ? aiRogue : false,
      twoPlayerRogue: mode === "two_player" ? twoPlayerRogue : false,
      ai_style: aiStyle,
      ai_level_black: level,
      ai_level_white: level,
      ai_style_black: aiStyle,
      ai_style_white: aiStyle,
      challenge_stage: 1,
      challenge_cards: [],
      challenge_refreshes: 2,
      challenge_limits: { undo: 3, hint: 3, coach: 2 }
    };
    startNewGame(opts);
  };

  return (
    <div
      className="modal-backdrop"
      data-testid="new-game-modal-backdrop"
      onClick={(e) => {
        if (game && e.target === e.currentTarget) setNewGameOpen(false);
      }}
    >
      <div className="modal-card modal-lg" data-testid="new-game-modal" role="dialog">
        <div className="modal-head">
          <div>
            <h2>开始新对局</h2>
            <p className="modal-sub">
              {noKataGo
                ? "当前处于无引擎离线模式，可使用「本地双人对弈」体验完整抽卡与对弈。"
                : status?.katago_ready
                  ? `引擎已就绪 · ${status.engine_backend || "KataGo"} (${status.engine_model || "Analysis"})`
                  : "KataGo 分析引擎初始化中，AI 对局会在就绪后自动开始。"}
            </p>
          </div>
          {game && (
            <button className="modal-close" onClick={() => setNewGameOpen(false)} type="button">
              ✕
            </button>
          )}
        </div>

        <div className="modal-body">
          <div className="mode-grid">
            {MODE_OPTIONS.map((item) => {
              const disabledByNoEngine = noKataGo && item.needsEngine;
              return (
                <button
                  className={`mode-card ${mode === item.id ? "is-selected" : ""} ${disabledByNoEngine ? "is-muted" : ""}`}
                  data-testid={`mode-${item.id}`}
                  key={item.id}
                  onClick={() => setMode(item.id)}
                  type="button"
                >
                  <div className="mode-title">{item.title}</div>
                  <div className="mode-sub">{item.sub}</div>
                </button>
              );
            })}
          </div>

          <div className="setup-rows">
            <div className="setup-field">
              <label>棋盘路数</label>
              <div className="pill-group">
                {([9, 13, 19] as BoardSize[]).map((sz) => (
                  <button
                    className={`pill-btn ${size === sz ? "is-active" : ""}`}
                    data-testid={`size-${sz}`}
                    key={sz}
                    onClick={() => setSize(sz)}
                    type="button"
                  >
                    {sz}×{sz}
                  </button>
                ))}
              </div>
            </div>

            {mode !== "two_player" && mode !== "study" && (
              <div className="setup-field">
                <label>执棋</label>
                <div className="pill-group">
                  <button
                    className={`pill-btn ${color === "B" ? "is-active" : ""}`}
                    onClick={() => setColor("B")}
                    type="button"
                  >
                    执黑先
                  </button>
                  <button
                    className={`pill-btn ${color === "W" ? "is-active" : ""}`}
                    onClick={() => setColor("W")}
                    type="button"
                  >
                    执白
                  </button>
                </div>
              </div>
            )}

            {(mode === "rogue" || mode === "challenge" || mode === "normal") && (
              <div className="setup-field">
                <label>对局难度</label>
                <div className="pill-group">
                  {DIFFICULTIES.map((d) => (
                    <button
                      className={`pill-btn ${difficulty === d.id ? "is-active" : ""}`}
                      key={d.id}
                      onClick={() => setDifficulty(d.id)}
                      type="button"
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {mode === "rogue" && (
              <div className="setup-field">
                <label>AI 镜像肉鸽</label>
                <label className="switch-inline">
                  <input checked={aiRogue} onChange={(e) => setAiRogue(e.target.checked)} type="checkbox" />
                  <span>允许 AI 也抽取一张肉鸽卡</span>
                </label>
              </div>
            )}

            {mode === "two_player" && (
              <div className="setup-field">
                <label>双人肉鸽</label>
                <label className="switch-inline">
                  <input
                    checked={twoPlayerRogue}
                    data-testid="toggle-two-player-rogue"
                    onChange={(e) => setTwoPlayerRogue(e.target.checked)}
                    type="checkbox"
                  />
                  <span>双人手谈开始前抽取一张趣味肉鸽卡</span>
                </label>
              </div>
            )}
          </div>

          <button
            className="advanced-toggle"
            onClick={() => setShowAdvanced((v) => !v)}
            type="button"
          >
            {showAdvanced ? "▾ 收起高级规则与段位设置" : "▸ 展开高级规则与 AI 设置"}
          </button>

          {showAdvanced && (
            <div className="advanced-box">
              <div className="setup-field">
                <label>规则</label>
                <select onChange={(e) => setRules(e.target.value as "chinese" | "japanese")} value={rules}>
                  <option value="chinese">中国规则 (数子)</option>
                  <option value="japanese">日本规则 (数目)</option>
                </select>
              </div>
              <div className="setup-field">
                <label>贴目</label>
                <input
                  max={100}
                  min={-100}
                  onChange={(e) => setKomi(Number(e.target.value) || 0)}
                  step={0.5}
                  type="number"
                  value={komi}
                />
              </div>
              <div className="setup-field">
                <label>让子</label>
                <select onChange={(e) => setHandicap(Number(e.target.value))} value={handicap}>
                  <option value={0}>分先 (无让子)</option>
                  {[2, 3, 4, 5, 6, 7, 8, 9].map((h) => (
                    <option key={h} value={h}>
                      让 {h} 子
                    </option>
                  ))}
                </select>
              </div>
              <div className="setup-field">
                <label>AI 棋风</label>
                <select onChange={(e) => setAiStyle(e.target.value)} value={aiStyle}>
                  {AI_STYLES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="setup-field">
                <label>AI 算力段位</label>
                <select onChange={(e) => setLevel(e.target.value)} value={level}>
                  {ranks.length > 0 ? (
                    ranks.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label} ({r.visits}v)
                      </option>
                    ))
                  ) : (
                    <option value="standard">标准 AI</option>
                  )}
                </select>
              </div>
            </div>
          )}
        </div>

        <div className="modal-foot">
          {noKataGo && mode !== "two_player" && (
            <span className="warn-note">无引擎模式仅可启动本地双人对弈</span>
          )}
          <button
            className="btn-launch"
            data-testid="start-game-submit-btn"
            disabled={noKataGo && mode !== "two_player"}
            onClick={handleLaunch}
            type="button"
          >
            开始对局
          </button>
        </div>
      </div>
    </div>
  );
}
