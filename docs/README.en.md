<p align="center">
  <img src="../rogue-go-arena.png" width="96" alt="Rogue Go Arena">
</p>

<h1 align="center">Rogue Go Arena</h1>

<p align="center">
  <strong>Real Go against KataGo meets 40 rule-bending roguelike cards — and a living Kingdom Map that turns every point of territory into castles, ports, rivers, and roads.</strong>
</p>

<p align="center">
  <a href="https://github.com/gongyu0918-debug/rogue-go-arena/releases/latest"><strong>Download Latest Release</strong></a>
  ·
  <a href="../README.md">简体中文</a>
  ·
  <a href="README.ja.md">日本語</a>
  ·
  <a href="README.ko.md">한국어</a>
  ·
  <a href="../LICENSE">Non-Commercial License</a>
</p>

<p align="center">
  <img src="assets/kingdom-map.png" alt="Kingdom Map territory mode in Rogue Go Arena">
</p>

---

## Why Play?

Losing quietly to a superhuman Go AI is old news. **Draft a card first, and suddenly the board gets wonderfully chaotic:**

- Drop a **Black Hole** in the middle of the board so the AI can never touch Tengen.
- Activate **Puppet** and force KataGo to play whichever terrible point you choose.
- Trigger **Combo** to play twice in a row and slice right through an enemy corner.
- Laugh out loud when the AI rushes a 3-3 point and triggers your **3-3 Trap** for a free stone.
- Falling behind? Hit **Coach Login** and let a boosted AI take over for your next 30 moves!

Beneath all the card chaos, **it is still 100% real Go** — captures, ko, scoring, SGF import/export, live winrate charts, and KataGo analysis every turn.

---

## 🗺️ Kingdom Map Mode: Watch Your Territory Come Alive

Say goodbye to boring dark squares smeared across the board:
- **Oceans & Rivers**: Surrounded by deep sea, slender rivers wind gracefully from high ground toward every coast.
- **Persistent Castles & Harbors**: Solid rear territories raise **Lv.1–Lv.3 castles**, coastal enclaves sprout **harbor cities**, and settlements stay anchored until territory truly changes hands.
- **Auto-Pathed Roads & Bridges**: Your castles automatically build connecting roads across rivers via wooden bridges, while frontlines glow with crisp gold, crimson, and azure borders and localized fantasy place names across all 7 languages!
- **5 Board Surfaces & Classic Dots**: Stones turn gently translucent so you can admire the map underneath — or switch back anytime between **Kingdom Sea / Kaya / Hinoki / Walnut / Slate** and classic ownership dots.

---

## 🃏 40 Roguelike Cards That Flip Every Match

<p align="center">
  <img src="assets/card-draft.png" alt="Drafting 1 out of 3 holographic Rogue cards">
</p>

Pick 1 of 3 holographic cards before opening move 1 (or turn on **AI Mirror Rogue** so KataGo drafts one too!). Cards level up from **Lv.1 to Lv.3** as they trigger and flash live winrate swings right on the board.

<p align="center">
  <img src="assets/card-effect.png" alt="Live card activation banner and Kingdom Map board state">
</p>

- **Sprout**: Every capture grows a bonus friendly stone beside the fight.
- **Puppet**: Once per game, pick the exact intersection the AI *must* play next.
- **Combo**: Take two turns in a row at the moment of your choice.
- **Coach Login**: Hand the controls to a stronger AI ally for 30 moves.
- **3-3 Trap / Corner Guard / Three Stars**: Turn classic Go shapes into instant board reinforcements.
- **Hand of God / Last Stand**: Uncover hidden board miracles or steal a stone back when your winrate falls below 26%.

Want to tweak weights, uses, or rules yourself? Open **Card Lab** right from the top bar!

---

## 🎮 Modes, Couch Play & 7 Languages

- **Rogue vs AI**, **5-Stage Trial**, **Classic Go** (`9×9` / `13×13` / `19×19`, `18 Kyu` to `9 Dan Pro`), **AI vs AI**, and **Offline 2-Player Rogue**.
- **Phone / Tablet LAN Play**: Copy the local network URL inside **Settings** to play from any phone browser on your couch with tap-to-confirm stones.
- **Full 7-Language Localization**: **English, 简体中文, 繁體中文, 日本語, 한국어, Français, Deutsch** — including card lore, real-time events, and Kingdom Map place names.

---

## 🚀 Quick Start

1. Download the build for your machine from [**GitHub Releases**](https://github.com/gongyu0918-debug/rogue-go-arena/releases/latest) (macOS Apple Silicon app bundle ready out of the box), **or** run from source:
   ```bash
   git clone https://github.com/gongyu0918-debug/rogue-go-arena.git
   cd rogue-go-arena
   npm ci --prefix frontend && npm run build --prefix frontend
   python launcher.py
   ```
   For developer/build details, see [Development Notes](development.md).

---

## 📜 Non-Commercial License & Credits

- Licensed under the **[PolyForm Noncommercial License 1.0.0](../LICENSE)** — free to play, learn, modify, and share for **non-commercial purposes only**; commercial use is prohibited.
- Built on [KataGo](https://github.com/lightvector/KataGo) and networks from [katagotraining.org](https://katagotraining.org/) (not an official KataGo project). Third-party attributions are in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).
