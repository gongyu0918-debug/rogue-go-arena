<p align="center">
  <img src="../rogue-go-arena.png" width="88" alt="Rogue Go Arena">
</p>

<h1 align="center">Rogue Go Arena（日本語）</h1>

<p align="center">
  <strong>本格囲碁 AI「KataGo」× 40 種類のローグライクカード × 生きている王国マップ。</strong><br>
  <a href="https://github.com/gongyu0918-debug/rogue-go-arena/releases/latest"><strong>最新リリース</strong></a> · <a href="../README.md">简体中文</a> · <a href="README.en.md">English</a> · <a href="README.ko.md">한국어</a> · <a href="../LICENSE">非商用ライセンス</a>
</p>

<p align="center">
  <img src="assets/kingdom-map.png" alt="王国マップモードの実戦画面">
</p>

## ここが面白い！

普通に KataGo と打つだけじゃ物足りない？対局前にカードを 1 枚引くだけで、碁盤の常識がひっくり返ります。

- **🗺️ 王国マップモード**：陣地が海に浮かぶ王国に！後方では城が Lv.1〜Lv.3 へ発展し、海辺には港が誕生。川を越える橋や都市間の道が自動で結ばれ、前線は鮮やかな国境線で彩られます（7 言語の地名にも対応）。
- **🃏 40 種類のカードで奇策連発**：アゲハマの隣に石が芽吹く「芽吹き」、AI に好きな場所を打たせる「傀儡」、1 ターンに 2 回打てる「連撃」、強豪 AI に 30 手代打ちさせる「代打ログイン」など盛りだくさん。カードの発動回数で Lv.3 まで進化！
- **🎮 豊富なモードと LAN スマホ対戦**：ローグ対局・5 連戦チャレンジ・通常囲碁（9/13/19路）・AI 観戦・ローカル 2 人打ちに対応。設定画面の LAN URL をスマホで開けば、ベッドの上からタップ確認で快適に対局できます。

<p align="center">
  <img src="assets/card-draft.png" alt="カード選択画面">
</p>

<p align="center">
  <img src="assets/card-effect.png" alt="カード発動エフェクト">
</p>

## 始め方 & ライセンス

- [**GitHub Releases**](https://github.com/gongyu0918-debug/rogue-go-arena/releases/latest) からビルドを入手するか、ソースから `npm ci --prefix frontend && npm run build --prefix frontend && python launcher.py` で起動できます（開発者向けメモは [development.md](development.md)）。
- 本プロジェクトは **[PolyForm Noncommercial License 1.0.0](../LICENSE)**（**商用利用禁止・非商用オープンソース**）で公開されています。[KataGo](https://github.com/lightvector/KataGo) エンジンを利用していますが公式プロジェクトではありません。サードパーティ表記は [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) をご覧ください。
