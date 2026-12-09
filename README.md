<p align="center">
  <img src="rogue-go-arena.png" width="88" alt="Rogue Go Arena">
</p>

<h1 align="center">Rogue Go Arena · 肉鸽围棋竞技场</h1>

<p align="center">
  <strong>真·围棋 × 40 张肉鸽神卡 × 会自己建城造港的王国领地海图。</strong><br>
  认真下围棋，顺便整点活，把 KataGo 逼疯。
</p>

<p align="center">
  <a href="https://github.com/gongyu0918-debug/rogue-go-arena/releases/latest"><strong>立即下载</strong></a>
  ·
  <a href="docs/README.en.md">English</a>
  ·
  <a href="docs/README.ja.md">日本語</a>
  ·
  <a href="docs/README.ko.md">한국어</a>
  ·
  <a href="LICENSE">AGPL-3.0（闭源商用需授权）</a>
</p>

<p align="center">
  <img src="docs/assets/kingdom-map.png" alt="王国领地海图模式实机画面">
</p>

基于 **KataGo** 引擎打造的肉鸽围棋桌面 / 网页游戏。气、打劫、提子、数目全是真围棋——只不过每局开打前，你们都能抽几张卡把棋盘规则稍微“掰弯”一点。

## 🗺️ 领地变成王国海图

- **活过来的疆域**：棋盘四周化作深海，河流自高地奔向海岸；后方稳固区自动生长 **Lv.1–Lv.3 城堡**与沿海**港口**，易主时才会退出版图。
- **自动修路架桥**：同阵营城池自动寻路相连、遇河架桥；前线染上金红蔚蓝国界线，并配 **7 国语言地名**。
- **半透棋子 + 5 套棋盘皮肤**：王国模式下棋子温柔半透，可随时切换**王国海图 / 榧木 / 桧木 / 胡桃 / 曜石**或传统点阵热力图。

## 🃏 40 张肉鸽神卡，局局反转

<p align="center">
  <img src="docs/assets/card-draft.png" alt="开局三选一抽卡界面">
</p>

开局三选一（可开启 **AI 同步抽卡** 互相伤害），发动时实时跳出胜率波动，还能一路从 **Lv.1 进化到 Lv.3**：

<p align="center">
  <img src="docs/assets/card-effect.png" alt="对局中发动卡牌特效">
</p>

| 人气代表卡 | 怎么搞事 |
| --- | --- |
| **🌱 萌芽** | 每次提子，旁边当场白长 1 颗你的棋子 |
| **🎭 傀儡术** | 限两次，亲手指定 AI 下一手必须落在哪儿 |
| **⚡ 连击** | 限一次，一回合连下两手直接捅穿角部 |
| **🎧 代练上号** | 召唤更强 AI 替你接管接下来 8 手，进化后可再加 4 手 |
| **🕳️ 三三陷阱** | AI 一点三三，你就在旁边白嫖 1 颗子 |
| **🫀 起死回生** | 胜率跌破 26% 时拔掉对方 1 子再补你 1 子 |

> 想自己魔改数值？右上角 **「卡库实验室」** 可直接可视化调参、开关全卡库。

## 🎮 玩法与上手

- **全模式 + 手机局域网直连**：支持**肉鸽对战 AI / 5 关闯关 / 标准围棋（`9×9` `13×13` `19×19`）/ AI 观战 / 双人肉鸽**；在设置里复制局域网地址，手机浏览器免安装即可直接触控下棋，完整支持 **7 种语言**、清脆陶瓷落子音与 SGF 复盘。
- **立刻开玩**：前往 [**GitHub Releases**](https://github.com/gongyu0918-debug/rogue-go-arena/releases/latest) 下载 **Windows** 安装包（`Rogue-Go-Arena-0.2.2-Windows-x64-Setup.exe` / 绿色版 `.zip`）或 **macOS (Apple Silicon)** 压缩包（`Rogue-Go-Arena-0.2.2-macOS-arm64.zip`）开箱即玩；也可源码运行 `npm ci --prefix frontend && npm run build --prefix frontend && python launcher.py`。

## 📜 开源协议与致谢

- 本项目采用 **[GNU AGPL-3.0](LICENSE) + 商业双授权**：按 AGPL-3.0 协议开源免费使用、修改与部署（衍生作品及在线服务须按 AGPL-3.0 同步开源）；**如需闭源商用，请联系作者获取商业授权**。
- 引擎基于 [KataGo](https://github.com/lightvector/KataGo) 与 [katagotraining.org](https://katagotraining.org/) 神经网络权重（非 KataGo 官方项目），详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
