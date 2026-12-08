<p align="center">
  <img src="../rogue-go-arena.png" width="88" alt="Rogue Go Arena">
</p>

<h1 align="center">Rogue Go Arena</h1>

<p align="center">
  <strong>Real Go against KataGo × 40 rule-bending roguelike cards × a living Kingdom Map.</strong><br>
  <a href="https://github.com/gongyu0918-debug/rogue-go-arena/releases/latest"><strong>Download</strong></a>
  ·
  <a href="../README.md">简体中文</a>
  ·
  <a href="README.ja.md">日本語</a>
  ·
  <a href="README.ko.md">한국어</a>
  ·
  <a href="../LICENSE">AGPL-3.0 (Commercial License for Closed-Source)</a>
</p>

<p align="center">
  <img src="assets/kingdom-map.png" alt="Kingdom Map mode in Rogue Go Arena">
</p>

Real Go with captures, ko, KataGo analysis, and live winrate curves—except both sides can draft cards that bend the rules just enough to make KataGo sweat.

## 🗺️ Territory Becomes a Living Kingdom Map

- **Castles, Ports & Rivers**: Deep ocean rims the board, rivers wind from center to coast, rear strongholds grow **Lv.1–Lv.3 castles**, and coastal enclaves spawn **ports** until territory changes hands.
- **Auto-Pathed Roads & Translucent Stones**: Friendly castles link up with roads and bridges across vivid borderlines, localized place names in **7 languages**, and 5 switchable board themes (**Kingdom Sea / Kaya / Hinoki / Walnut / Slate**).

## 🃏 40 Roguelike Cards That Flip Every Match

<p align="center">
  <img src="assets/card-draft.png" alt="Triple holographic card draft">
</p>

Draft 1 of 3 cards before move 1 (or enable **AI Mirror Rogue**). Cards level up **Lv.1 → Lv.3** and flash live winrate swings on impact.

<p align="center">
  <img src="assets/card-effect.png" alt="Live card activation effect on Kingdom Map">
</p>

- **Sprout / Three Stars / 3-3 Trap**: Turn captures, star points, or greedy AI invasions into free stones.
- **Puppet / Combo / Coach Login**: Force KataGo's next move, play twice in a row, or summon a stronger AI ally for 8 moves (+4 per evolution)—or customize any card inside **Card Lab**.

## 🎮 Modes, LAN Play & License

- **Modes & Couch Play**: Rogue vs AI, 5-Stage Trial, Classic Go (`9×9` / `13×13` / `19×19`), AI vs AI, 2P Rogue, SGF review, and instant phone/tablet play via **Settings → LAN URL** across **7 languages**.
- **Quick Start**: Grab the **Windows x64** installer/portable build (`Rogue-Go-Arena-0.2.1-Windows-x64-Setup.exe` / `.zip`) or **macOS (Apple Silicon)** bundle (`Rogue-Go-Arena-0.2.1-macOS-arm64.zip`) from [**Releases**](https://github.com/gongyu0918-debug/rogue-go-arena/releases/latest), or run `npm ci --prefix frontend && npm run build --prefix frontend && python launcher.py`.
- **License**: Dual-licensed under **[GNU AGPL-3.0](../LICENSE) + Commercial Licensing** — free and open source under AGPL-3.0 (modifications and hosted deployments must be open-sourced under AGPL-3.0); **closed-source commercial use requires a separate commercial license from the author**. Powered by [KataGo](https://github.com/lightvector/KataGo) ([THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md)).
