# game · 游戏本体源码

入口：`index.html`。请不要直接双击这个 HTML（它依赖本地服务器提供 `/api/*` 接口）；
请双击上一级的 `Game.exe`。

- `css/base.css`：原 V12 的完整样式。
- `css/v13.css`：V13 桌面版补充样式（一键联机面板、贴图背景等）。
- `data/config.js`：花色、牌堆、牌名说明、武将、技能说明。
- `js/game/`：游戏主逻辑，按 V12 章节拆分为 7 个文件。
- `js/modules/`：
  - `v12-core.js`：战报 / 牌桌动画
  - `v12-net.js`：WebSocket 联机客户端
  - `v12-workshop.js`：武将工坊
  - `v13-modloader.js`：heroes/mods 外部武将
  - `v13-assets.js`：音效层
  - `v13-desktop.js`：Game.exe 一键联机
- `js/vendor/peerjs.min.js`：P2P 直连依赖。

服务器会把上述 JS 动态打包成一个 `/api/game-bundle.js` 返回给浏览器；
修改任何文件后关闭游戏窗口再重新打开即可，不需要“重新编译”。
