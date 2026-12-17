# 三国杀-全明星V13 · 固定联机站（Render 部署包）

这个包把 V13 做成一个**固定网址的联机站**：

- 房主和朋友的浏览器都打开同一个固定网址（例如 `https://sgs-v13-online.onrender.com`）。
- 房主点「创建房间」→ 复制邀请链接 → 朋友打开链接自动加入。
- 服务器只转发 WebSocket 消息；游戏结算仍在房主浏览器里。
- **不再需要公网隧道、cloudflared、Serveo，不会出现浏览器警告页，也不依赖房主电脑对公网暴露端口。**
- 朋友不需要安装游戏，只需要浏览器；房主也不需要双击 `Game.exe` 来开房（但单机仍可继续用 `Game.exe`）。

---

## 一、部署前需要准备

1. 一个 **GitHub** 账号（用于存放部署包）。
2. 一个 **Render** 账号（可以用 GitHub 登录，免费方案即可）。
3. 不需要域名，也不需要 Cloudflare 账号。

---

## 二、上传到 GitHub

1. 登录 GitHub，点右上角 **+ → New repository**，新建一个仓库，例如 `sgs-v13-online`。
2. 在仓库页面点 **Add file → Upload files**。
3. 把本文件夹里的**全部内容**拖进去（不是拖外层文件夹）：
   - `server/`
   - `game/`
   - `mods/`
   - `audio/`
   - `textures/`
   - `heroes/`
   - `package.json`
   - `render.yaml`
   - `.gitignore`
   - `README_部署说明.md`
4. 底部点 **Commit changes**。
5. **不要上传** `server/node_modules/`；`render.yaml` 里的构建命令会自动安装依赖。
   - 如果使用 Git 命令行，提交前确认没有把 `node_modules` 加进去（`.gitignore` 已忽略）。

> GitHub 网页一次最多拖 100 个文件；本包约 80 个文件，可以一次上传。如果一次拖不进去，分两三次提交也可以。
> 如果本机装了 Git，也可以把整个文件夹 `git init`、提交并推送到仓库。

---

## 三、在 Render 部署（推荐 Blueprint）

1. 登录 <https://render.com/>。
2. 点 **New → Blueprint**（如果找不到，也可以选 **New → Web Service**，按下面“手动部署”填写）。
3. 选择 **Connect GitHub**，授权并选中刚才的仓库。
4. Render 会识别根目录的 `render.yaml`，创建一个免费 Web Service：
   - **Build Command**：`npm install --prefix server`
   - **Start Command**：`node server/server.js`
   - **Health Check Path**：`/healthz`
   - **环境变量**：`SGS_RELAY_MODE=1`（`render.yaml` 里已经写好）
   - **Plan**：Free
5. 点 **Apply / Deploy**，等构建和启动完成。
6. 部署成功后，Render 会给你一个固定地址，类似：
   `https://sgs-v13-online.onrender.com`
   （如果名字被占用，Render 会要求换一个名字；换完仍然是固定地址。）

### 手动部署（如果不用 Blueprint）

在 Render 选择 **New → Web Service**，连接仓库后填：

| 项目 | 值 |
| --- | --- |
| Runtime | Node |
| Build Command | `npm install --prefix server` |
| Start Command | `node server/server.js` |
| Health Check Path | `/healthz` |
| Environment Variable | `SGS_RELAY_MODE` = `1` |
| Plan | Free |

### 验证部署

浏览器打开 `https://你的地址/healthz`，看到类似：

```json
{"ok":true,"version":"13.0.0","rooms":0,"uptime":12}
```

就说明服务正常。再打开首页，应看到“固定联机站”的横幅，以及“创建房间 / 加入房间”。

---

## 四、怎么玩

1. **房主**打开固定网址，点「联机对战」→ 选 2 人或 3 人 → 点「创建房间」。
2. 房主在页面里复制邀请链接（或去大厅点「复制邀请链接」），发给朋友。
   - 链接形如：`https://你的地址/?autjoin=房间码`
3. **朋友**用浏览器打开链接，会自动加入房间；也可以手动输入 6 位房间码。
4. 人齐后，房主点「开始选将」→ 选将 → 开打。
5. **房主页面保持打开**：房主浏览器负责本局结算；关闭/刷新房主页面，本局结束。
6. 朋友掉线后，房主房间会保留，朋友重新打开链接/输入房间码可重新加入。

### 和以前有什么不同

- 固定网址长期不变，不再每次生成 `trycloudflare.com` 或 `serveousercontent.com` 临时链接。
- 不会再卡在 Cloudflare API 超时，也没有 Serveo 的警告页。
- 房主不用再点“创建公网房间”开启隧道；**所有人在这个网站里开房/加入**。
- `Game.exe` 仍可用于单机，以及局域网/P2P/应急模式；**固定联机站才是推荐长期方式**。
- 服务器不保存账号、牌局、密码；只做实时消息转发。

---

## 五、免费方案的注意事项

- **Render 免费实例会休眠**：一段时间没有访问会暂停；下一次打开需要 30~60 秒冷启动。房间在内存里，实例休眠/重启后房间会清空，需要重新创建房间。
- 正常有人在对局时，页面和 WebSocket 会保持活跃；房主页面关闭后房间结束。
- 免费实例带宽和内存有限，适合 2~3 人的小局；不要用它跑大规模公开服。
- 3 位玩家共用同一个链接/房间码；房间满员后其他玩家会被拒绝。
- **MOD 版本**：Render 上运行的是部署包里 `mods/`、`game/` 的内容。以后你在本机改了 MOD 或游戏代码，需要重新上传/推送并让 Render 重新部署，所有玩家刷新页面后才会看到新版本。
- 如果以后想换域名，可以在 Render 服务设置里添加 Custom Domain；这不是必须的。

---

## 六、本地自测（可选，不需要 Render）

需要 Node.js 18 或更高版本。

```powershell
# 进入本部署包目录
cd 三国杀-全明星V13_Render固定联机站

# 安装 ws 依赖
npm install --prefix server

# 以固定联机站模式启动（Windows PowerShell）
$env:SGS_RELAY_MODE = "1"
$env:PORT = "8787"
node server/server.js
```

然后打开 `http://127.0.0.1:8787/`：应看到“固定联机站”横幅，能创建房间并复制邀请链接。邀请链接在本地会是 `http://127.0.0.1:8787/?autjoin=房间码`；部署到 Render 后会自动变成固定 `https://` 地址。

---

## 七、常见问题

**Q：Render 构建失败？**
先看 Render 的 Logs。确认仓库根目录直接能看到 `server/server.js`、`package.json`、`render.yaml`；不要在仓库里再套一层外层文件夹。Build Command 必须是 `npm install --prefix server`。

**Q：打开首页 502 / 一直转圈？**
免费实例可能正在冷启动，等 30~90 秒刷新；再看 `/healthz` 是否正常。Render 的 Logs 里应有“固定联机站”启动日志。

**Q：朋友打开链接没有自动加入？**
确认链接里有 `?autjoin=房间码`，且房主页面还开着；让朋友手动输入 6 位房间码也可以。

**Q：可以同时开多个房间吗？**
可以，服务器按房间码区分；每个房间由自己的房主浏览器结算。免费实例性能有限，建议一局一房。

**Q：为什么不再用公网隧道？**
这台网络访问 Cloudflare quick tunnel API 被限流/超时，Serveo 免费通道有警告页且不稳定。固定站点没有这些问题，只需要一次性部署。
