/**
 * 三国杀 异地联机 · WebSocket 中转服务器
 * ======================================
 * 作用：让两位玩家的浏览器通过互联网互相转发游戏消息。
 *
 * 重要：服务器只负责“转发消息”，不做任何游戏结算；
 *       房间里的“房主浏览器”仍然是裁判，负责执行规则、判定胜负。
 *
 * 技术栈：Node.js 内置 http + 第三方库 ws（不依赖 express）
 * 端口：process.env.PORT || 8787，监听 0.0.0.0
 * 页面：HTTP 提供 public 目录下的静态网页 + /healthz 健康检查
 * 联机：WebSocket 路径固定为 /ws
 *
 * 启动方式：npm install 然后 npm start（或双击 start.bat）
 */
'use strict';

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { WebSocketServer, WebSocket } = require('ws');

// ============================== 基础配置 ==============================

// SGS_APP_ROOT 由 Game.exe 传入；手动运行 server.js 时默认取上一级目录
const APP_ROOT = path.resolve(process.env.SGS_APP_ROOT || path.join(__dirname, '..'));
const GAME_DIR = path.join(APP_ROOT, 'game');
const INDEX_FILE = path.join(GAME_DIR, 'index.html');
const AUDIO_DIR = path.join(APP_ROOT, 'audio');
const TEXTURES_DIR = path.join(APP_ROOT, 'textures');
const HEROES_DIR = path.join(APP_ROOT, 'heroes');
const MODS_DIR = path.join(APP_ROOT, 'mods');

const PORT = Number(process.env.PORT) || 8787;
const HOST = '0.0.0.0';
const WS_PATH = '/ws';

// 桌面版令牌：Game.exe 启动服务器时随机生成；朋友通过公网链接访问时没有令牌，
// 因此不能调用“开/关公网隧道”等桌面接口。
const DESKTOP_TOKEN = process.env.SGS_DESKTOP_TOKEN || crypto.randomBytes(16).toString('hex');
const APP_VERSION = '13.0.0';
// 固定联机站（Render 等云主机）：不启用桌面令牌/隧道，网页注入 window.SGS_RELAY_MODE。
const RELAY_MODE = /^(1|true|yes|on)$/i.test(String(process.env.SGS_RELAY_MODE || ''));
const PARENT_PID = Number(process.env.SGS_PARENT_PID) || 0;

// 随游戏附带的 cloudflared；如果缺失，可退回到 tools 目录或环境变量指定
const TOOLS_DIR = path.join(__dirname, 'tools');
const CLOUDFLARED_PATH = process.env.CLOUDFLARED_PATH
  || path.join(__dirname, 'bin', process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');
const CLOUDFLARED_URL = process.platform === 'win32'
  ? 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe'
  : process.platform === 'linux'
    ? 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64'
    : '';

// 可选：固定 Cloudflare 命名隧道（比 trycloudflare 临时隧道稳定，不受快速隧道限流影响）。
// 配置方式（二选一）：
//   1) 环境变量 SGS_TUNNEL_TOKEN / SGS_TUNNEL_URL
//   2) server/tunnel-config.json：{ "token": "...", "publicUrl": "https://game.example.com" }
// publicUrl 必须是在 Cloudflare 后台给该命名隧道配置好的公开主机名。
const NAMED_TUNNEL_CONFIG_FILE = path.join(__dirname, 'tunnel-config.json');
function namedTunnelConfig() {
  let cfg = {};
  try {
    if (fs.existsSync(NAMED_TUNNEL_CONFIG_FILE)) {
      cfg = JSON.parse(fs.readFileSync(NAMED_TUNNEL_CONFIG_FILE, 'utf8').replace(/^\uFEFF/, '')) || {};
    }
  } catch (err) {
    console.warn('[公网] 读取 tunnel-config.json 失败：' + err.message);
  }
  const token = String(process.env.SGS_TUNNEL_TOKEN || cfg.token || '').trim();
  const publicUrl = String(process.env.SGS_TUNNEL_URL || cfg.publicUrl || '').trim().replace(/\/+$/, '');
  return { token, publicUrl };
}

const MAX_PAYLOAD = 2 * 1024 * 1024;
const MAX_CONN_PER_IP = 20;
const HEARTBEAT_INTERVAL = 30 * 1000;
const ROOM_IDLE_TIMEOUT = 3 * 60 * 60 * 1000;
const ROOM_CLEAN_INTERVAL = 10 * 60 * 1000;
const MAX_NAME_LENGTH = 24;

const rooms = new Map();
const ipConnectionCount = new Map();

// ============================== 小工具函数 ==============================
// ============================== 小工具函数 ==============================

/**
 * 规范化房间码：转大写，只保留 A-Z 和 0-9，长度必须是 4~8 位。
 * 不合法时返回空字符串。
 */
function normalizeRoomCode(raw) {
  if (typeof raw !== 'string') return '';
  const code = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 4 || code.length > 8) return '';
  return code;
}

/** 清理玩家昵称：去掉控制字符和首尾空格，并限制长度。 */
function sanitizeName(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, MAX_NAME_LENGTH);
}

/** 安全地给某个连接发送一条 JSON 消息。 */
function send(ws, message) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(message));
  } catch (err) {
    console.error('[发送] 消息发送失败：', err.message);
  }
}

/** 发送 JSON 响应。 */
function sendJson(req, res, statusCode, obj) {
  let body = '';
  try { body = JSON.stringify(obj); } catch (err) { body = '{"ok":false,"error":"JSON 序列化失败"}'; }
  try {
    res.writeHead(statusCode, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(body),
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch (err) {
    try { res.destroy(); } catch (_) { /* 忽略 */ }
  }
}

/** 连接是否还处于打开状态。 */
function isOpen(ws) {
  return Boolean(ws) && ws.readyState === WebSocket.OPEN;
}

/**
 * 判断客户端真实 IP。
 * 部署到 Render 等云平台时，请求会经过代理，真实 IP 在 x-forwarded-for 里；
 * 本地运行时则直接取 socket 的地址。
 */
function getClientIp(req) {
  const forwarded = req.headers && req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim() !== '') {
    const first = forwarded.split(',')[0].trim();
    if (first) return first;
  }
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

/** 让某个连接离开它当前所在的房间。 */
function leaveRoom(ws, reason) {
  const code = ws.roomCode;
  if (!code) return;

  ws.roomCode = null;
  const room = rooms.get(code);
  if (!room) return;

  if (room.host === ws) {
    // 房主离开：房间直接销毁，并通知还在房间里的所有朋友
    rooms.delete(code);
    for (const guest of (room.guests || [])) {
      if (!isOpen(guest)) continue;
      guest.roomCode = null;
      send(guest, { type: 'peer-left', seat: null, hostLeft: true });
    }
    console.log(`[房间] 房主离开，房间 ${code} 已关闭${reason ? `（${reason}）` : ''}`);
    return;
  }

  const guestIdx = (room.guests || []).indexOf(ws);
  if (guestIdx >= 0) {
    // 朋友离开：房间保留，房主不动，新朋友可以继续用同一个房间码加入
    room.guests[guestIdx] = null;
    room.lastActive = Date.now();
    send(room.host, { type: 'peer-left', seat: guestIdx + 1 });
    console.log(`[房间] 朋友 ${guestIdx + 1} 离开，房间 ${code} 保留，可重新加入${reason ? `（${reason}）` : ''}`);
  }
}

/** HTTP 纯文本响应。 */
function sendText(req, res, statusCode, text, extraHeaders) {
  try {
    const body = Buffer.from(String(text), 'utf8');
    res.writeHead(statusCode, Object.assign(
      {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Length': body.length,
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      },
      extraHeaders || {},
    ));
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch (err) {
    console.error('[HTTP] 发送文本响应失败：', err.message);
    try { res.destroy(); } catch (_) { /* 忽略 */ }
  }
}

/** HTTP HTML 响应。 */
function sendHtml(req, res, statusCode, html) {
  try {
    const body = Buffer.from(String(html), 'utf8');
    res.writeHead(statusCode, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': body.length,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch (err) {
    console.error('[HTTP] 发送网页响应失败：', err.message);
    try { res.destroy(); } catch (_) { /* 忽略 */ }
  }
}

// ============================== 静态网页 ==============================

// 常见文件的 Content-Type（文本类型全部使用 UTF-8，避免中文乱码）
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
};

function getContentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_TYPES[ext] || 'application/octet-stream';
}

/** 还没放入 public/index.html 时显示的友好提示页。 */
function buildStatusPage() {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>三国杀联机服务器已启动</title>
  <style>
    body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
           background: #f3efe4; color: #2f2a22; font-family: "Microsoft YaHei", "PingFang SC", sans-serif; }
    main { max-width: 620px; margin: 24px; padding: 32px 36px; background: #fffdf7;
           border: 1px solid #d8cdb6; border-radius: 14px; box-shadow: 0 10px 30px rgba(80, 60, 20, .12); }
    h1 { margin: 0 0 16px; font-size: 26px; color: #8c2f1b; }
    p { line-height: 1.8; margin: 10px 0; }
    code { padding: 2px 6px; background: #f0e8d8; border-radius: 4px; color: #8c2f1b; }
    .tip { margin-top: 20px; padding-top: 16px; border-top: 1px dashed #d8cdb6; color: #6b6252; font-size: 14px; }
    a { color: #8c2f1b; }
  </style>
</head>
<body>
  <main>
    <h1>✅ 服务器已启动</h1>
    <p>当前房间数：<strong>${rooms.size}</strong></p>
    <p>还差最后一步：把游戏 HTML 放到 <code>public/index.html</code>（文件名必须是 index.html）。</p>
    <p>详细步骤见 <code>public/README.txt</code>，放好后刷新本页即可开始游戏。</p>
    <p class="tip">服务器只负责转发消息，游戏结算仍由房主浏览器完成。</p>
    <p><a href="/healthz">查看健康状态 /healthz</a></p>
  </main>
</body>
</html>`;
}

/** 404 页面。 */
function sendNotFound(req, res) {
  sendHtml(req, res, 404, `<!DOCTYPE html>
<html lang="zh-CN">
<head><meta charset="utf-8"><title>页面不存在</title></head>
<body style="font-family: system-ui, sans-serif; padding: 40px; background: #f6f3ec;">
  <h1>404 · 页面不存在</h1>
  <p>你访问的文件不在服务器里，请检查地址是否写错。</p>
  <p><a href="/">返回首页</a></p>
</body>
</html>`);
}

/**
 * 把 URL 映射到实际文件：
 * - / 或 /index.html        → game/index.html
 * - /game/**                → game/**
 * - /audio/** /textures/**  → 对应资源目录
 * - /heroes/** /mods/**     → 用户可编辑内容
 */
function resolveStaticFile(pathname) {
  if (pathname === '/' || pathname === '/index.html' || pathname === '/game' || pathname === '/game/' || pathname === '/game/index.html') {
    return INDEX_FILE;
  }
  const rules = [
    ['/game/', GAME_DIR],
    ['/audio/', AUDIO_DIR],
    ['/textures/', TEXTURES_DIR],
    ['/heroes/', HEROES_DIR],
    ['/mods/', MODS_DIR],
  ];
  for (const [prefix, root] of rules) {
    if (!pathname.startsWith(prefix)) continue;
    const rel = pathname.slice(prefix.length);
    return path.resolve(root, rel);
  }
  return null;
}
function isAllowedStaticFile(filePath) {
  const roots = [GAME_DIR, AUDIO_DIR, TEXTURES_DIR, HEROES_DIR, MODS_DIR].map(p => path.resolve(p));
  return roots.some(root => filePath === root || filePath.startsWith(root + path.sep));
}

function serveStatic(req, res, pathname) {
  if (!fs.existsSync(INDEX_FILE)) {
    sendHtml(req, res, 500, buildStatusPage());
    return;
  }
  let filePath;
  try {
    filePath = resolveStaticFile(pathname);
  } catch (err) {
    filePath = null;
  }
  if (!filePath || !isAllowedStaticFile(filePath)) {
    sendNotFound(req, res);
    return;
  }
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch (err) {
    sendNotFound(req, res);
    return;
  }
  if (stat.isDirectory()) {
    filePath = path.join(filePath, 'index.html');
    try { stat = fs.statSync(filePath); } catch (err) { sendNotFound(req, res); return; }
  }
  if (!stat.isFile()) { sendNotFound(req, res); return; }

  // 固定联机站：把运行模式注入首页，前端据此隐藏隧道/桌面面板，显示固定房间入口。
  if (RELAY_MODE && filePath === INDEX_FILE) {
    try {
      let html = fs.readFileSync(filePath, 'utf8');
      if (!html.includes('window.SGS_RELAY_MODE')) {
        html = html.replace('</head>', '<script>window.SGS_RELAY_MODE = true;</script>\n</head>');
      }
      const body = Buffer.from(html, 'utf8');
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Length': body.length,
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      });
      if (req.method === 'HEAD') { res.end(); return; }
      res.end(body);
      return;
    } catch (err) {
      console.error('[固定联机站] 注入首页失败，回退静态文件：', err.message);
    }
  }

  res.writeHead(200, {
    'Content-Type': getContentType(filePath),
    'Content-Length': stat.size,
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  });
  if (req.method === 'HEAD') { res.end(); return; }
  const stream = fs.createReadStream(filePath);
  stream.on('error', (err) => {
    console.error('[静态文件] 读取失败：', err.message);
    try { res.destroy(); } catch (_) { /* 忽略 */ }
  });
  stream.pipe(res);
}

/* ---------- 桌面接口鉴权 ---------- */
function desktopTokenValid(req, url) {
  const token = url.searchParams.get('token')
    || url.searchParams.get('desktop_token')
    || req.headers['x-desktop-token']
    || '';
  return typeof token === 'string' && token.length > 0 && token === DESKTOP_TOKEN;
}

/* ---------- 用户武将 / MOD 加载 ---------- */
function readJsonSafe(file) {
  try {
    const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
    return JSON.parse(text);
  } catch (err) {
    console.warn('[MOD] 读取失败：' + file + '：' + (err && err.message ? err.message : err));
    return null;
  }
}
function collectHeroesFrom(value, out, source) {
  const list = Array.isArray(value) ? value : [value];
  for (const h of list) {
    if (!h || typeof h !== 'object' || typeof h.name !== 'string' || !h.name.trim()) continue;
    if (!Array.isArray(h.skills)) continue;
    out.push(h);
    console.log('[MOD] 载入武将：' + h.name + '（' + source + '）');
  }
}
function scanModsAndHeroes() {
  const heroes = [];
  const mods = [];
  const scripts = [];
  try {
    if (fs.existsSync(HEROES_DIR)) {
      for (const name of fs.readdirSync(HEROES_DIR)) {
        if (!/\.json$/i.test(name)) continue;
        if (name.startsWith('_') || name.startsWith('.')) continue;
        const data = readJsonSafe(path.join(HEROES_DIR, name));
        if (data) collectHeroesFrom(data, heroes, 'heroes/' + name);
      }
    }
  } catch (err) { console.warn('[MOD] 扫描 heroes 失败：', err.message); }

  try {
    if (fs.existsSync(MODS_DIR)) {
      for (const ent of fs.readdirSync(MODS_DIR, { withFileTypes: true })) {
        if (!ent.isDirectory()) continue;
        if (ent.name.startsWith('.') || ent.name.startsWith('_')) continue;
        const dir = path.join(MODS_DIR, ent.name);
        const manifest = readJsonSafe(path.join(dir, 'mod.json')) || {};
        if (manifest.enabled === false) continue;
        const modName = String(manifest.name || ent.name);
        let touched = false;
        if (Array.isArray(manifest.heroes)) {
          const before = heroes.length;
          collectHeroesFrom(manifest.heroes, heroes, 'mods/' + ent.name + '/mod.json');
          touched = heroes.length > before;
        }
        if (manifest.heroesFile) {
          const data = readJsonSafe(path.join(dir, String(manifest.heroesFile)));
          if (data) { const before = heroes.length; collectHeroesFrom(data, heroes, 'mods/' + ent.name + '/' + manifest.heroesFile); touched = touched || heroes.length > before; }
        }
        const heroDir = path.join(dir, 'heroes');
        if (fs.existsSync(heroDir)) {
          for (const name of fs.readdirSync(heroDir)) {
            if (!/\.json$/i.test(name)) continue;
            const data = readJsonSafe(path.join(heroDir, name));
            if (!data) continue;
            const before = heroes.length;
            collectHeroesFrom(data, heroes, 'mods/' + ent.name + '/heroes/' + name);
            touched = touched || heroes.length > before;
          }
        }
        // 可选 MOD 脚本：仅在本机房主页面加载，不发给公网朋友
        let scriptName = manifest.script ? String(manifest.script) : (fs.existsSync(path.join(dir, 'script.js')) ? 'script.js' : '');
        if (scriptName) {
          const scriptFile = path.resolve(dir, scriptName);
          if (scriptFile === dir || !scriptFile.startsWith(dir + path.sep)) {
            console.warn('[MOD] 非法脚本路径：' + scriptName);
          } else if (fs.existsSync(scriptFile) && fs.statSync(scriptFile).isFile()) {
            scripts.push({
              name: modName,
              file: scriptFile,
              url: '/mods/' + encodeURIComponent(ent.name) + '/' + encodeURIComponent(path.basename(scriptFile)),
            });
            touched = true;
            console.log('[MOD] 发现 MOD 脚本：' + modName + ' → ' + scriptFile);
          }
        }
        if (touched) mods.push(modName);
      }
    }
  } catch (err) { console.warn('[MOD] 扫描 mods 失败：', err.message); }
  return { heroes, mods, scripts };
}

/** 判断这次页面请求是否来自“本机的房主页面”。
 *  MOD 脚本可能直接操作游戏引擎，不能发给通过公网链接进来的朋友。 */
function isDesktopHostRequest(req) {
  // 经过公网隧道/反向代理的请求一定带有转发头，不能给它下发 MOD 脚本
  if (req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.headers['serveo-agent-ip']) return false;
  const host = String(req.headers.host || '').split(':')[0].replace(/^\[|\]$/g, '').toLowerCase();
  if (host === '127.0.0.1' || host === 'localhost' || host === '::1') return true;
  try {
    const ref = new URL(String(req.headers.referer || ''));
    const token = ref.searchParams.get('desktop_token') || ref.searchParams.get('token') || '';
    if (token && token === DESKTOP_TOKEN) return true;
  } catch (err) { /* 忽略 */ }
  return false;
}

function handleModsScript(req, res) {
  const data = scanModsAndHeroes();
  let body = '/* 由 server.js 动态生成：heroes/ 和 mods/ 目录里的武将 */\n'
    + 'window.SGS_MODS = ' + JSON.stringify({ heroes: data.heroes, mods: data.mods }).replace(/</g, '\\u003c') + ';\n';
  // MOD 脚本需要同时下发给房主和通过邀请链接进来的朋友：
  // 朋友端也需要武将注册、主动技可用性判断、虚无牌样式和技能特效。
  // 服务器/房间由房主掌握，朋友连接前已信任房主的游戏页面。
  for (const script of data.scripts) {
    try {
      const code = fs.readFileSync(script.file, 'utf8');
      body += '\n/* ===== MOD PLUGIN: ' + script.name + ' ===== */\n'
        + '//# sourceURL=' + script.url + '\n'
        + code + '\n';
      console.log('[MOD] 下发脚本：' + script.name);
    } catch (err) {
      console.warn('[MOD] 读取脚本失败：' + script.file + '：' + err.message);
    }
  }
  res.writeHead(200, {
    'Content-Type': 'application/javascript; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(req.method === 'HEAD' ? undefined : body);
}

/* ---------- 桌面 API ---------- */
function desktopState() {
  return {
    ok: true,
    mode: 'desktop',
    version: APP_VERSION,
    port: PORT,
    localUrl: localBaseUrl(),
    lanUrls: lanBaseUrls(),
    publicUrl: tunnelState.url,
    tunnel: {
      running: !!tunnelState.proc,
      starting: tunnelState.starting,
      url: tunnelState.url,
      type: tunnelState.type,
      error: tunnelState.error,
    },
    rooms: rooms.size,
    uptime: Math.round(process.uptime()),
  };
}
async function handleDesktopApi(req, res, pathname) {
  if (pathname === '/api/desktop/state' && req.method === 'GET') {
    sendJson(req, res, 200, desktopState());
    return;
  }
  if (pathname === '/api/desktop/tunnel/start' && req.method === 'POST') {
    const result = await startTunnel();
    sendJson(req, res, 200, Object.assign({}, result, { state: desktopState() }));
    return;
  }
  if (pathname === '/api/desktop/tunnel/stop' && req.method === 'POST') {
    stopTunnel();
    sendJson(req, res, 200, { ok: true, state: desktopState() });
    return;
  }
  if (pathname === '/api/desktop/shutdown' && req.method === 'POST') {
    sendJson(req, res, 200, { ok: true });
    setTimeout(() => shutdown('desktop-api'), 150);
    return;
  }
  sendJson(req, res, 404, { ok: false, error: '未知桌面接口：' + pathname });
}

/* ---------- 游戏脚本 / 样式动态打包 ----------
   源文件保持模块化，HTTP 只返回一个 JS + 一个 CSS。
   这样既方便维护，也减少公网隧道下的请求数量。 */
const GAME_BUNDLE_JS = [
  'js/vendor/peerjs.min.js',
  'data/config.js',
  'js/game/10-state.js',
  'js/game/20-utils.js',
  'js/game/30-board.js',
  'js/game/40-flow.js',
  'js/game/50-cards.js',
  'js/game/60-render.js',
  'js/game/70-actions.js',
  'js/modules/builtin-blocks.js',
  'js/modules/v12-core.js',
  'js/modules/v12-net.js',
  'js/modules/v12-workshop.js',
  'js/modules/v13-modloader.js',
  'js/modules/v13-assets.js',
  'js/modules/v13-desktop.js',
  'js/modules/v13-debug.js',
  'js/modules/v13-stability.js',
];
const GAME_BUNDLE_CSS = ['css/base.css', 'css/v13.css'];
function serveGameBundle(req, res, kind) {
  const list = kind === 'css' ? GAME_BUNDLE_CSS : GAME_BUNDLE_JS;
  const root = GAME_DIR;
  const parts = [];
  for (const relative of list) {
    const file = path.join(root, relative);
    try {
      const text = fs.readFileSync(file, 'utf8');
      parts.push('/* ===== ' + relative + ' ===== */\n' + text + '\n//# sourceURL=/game/' + relative);
    } catch (err) {
      console.error('[打包] 读取失败：' + file + '：' + err.message);
      parts.push('/* 缺少文件：' + relative + ' */\n');
    }
  }
  const body = parts.join('\n\n');
  res.writeHead(200, {
    'Content-Type': kind === 'css' ? 'text/css; charset=utf-8' : 'application/javascript; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(req.method === 'HEAD' ? undefined : body);
}

/** 处理所有普通 HTTP 请求。 */
function handleHttp(req, res) {
  let pathname;
  let url;
  try {
    url = new URL(req.url || '/', 'http://localhost');
    pathname = decodeURIComponent(url.pathname);
  } catch (err) {
    sendText(req, res, 400, '请求地址不合法');
    return;
  }
  const method = req.method || 'GET';

  if (pathname === '/healthz') {
    const body = JSON.stringify({ ok: true, version: APP_VERSION, rooms: rooms.size, uptime: Math.round(process.uptime()) });
    sendJson(req, res, 200, JSON.parse(body));
    return;
  }
  if (pathname === '/api/mods.js' && (method === 'GET' || method === 'HEAD')) {
    handleModsScript(req, res);
    return;
  }
  if (pathname === '/api/game-bundle.js' && (method === 'GET' || method === 'HEAD')) {
    serveGameBundle(req, res, 'js');
    return;
  }
  if (pathname === '/api/game-bundle.css' && (method === 'GET' || method === 'HEAD')) {
    serveGameBundle(req, res, 'css');
    return;
  }
  if (pathname.startsWith('/api/')) {
    if (!desktopTokenValid(req, url)) {
      sendJson(req, res, 403, { ok: false, error: '桌面接口令牌无效（朋友端不能操作房主的公网隧道）' });
      return;
    }
    if (method !== 'GET' && method !== 'POST') { sendJson(req, res, 405, { ok: false, error: '只支持 GET / POST' }); return; }
    Promise.resolve(handleDesktopApi(req, res, pathname)).catch((err) => {
      console.error('[桌面API] 失败：', err && err.stack ? err.stack : err);
      if (!res.headersSent) sendJson(req, res, 500, { ok: false, error: '服务器处理失败：' + (err && err.message ? err.message : err) });
    });
    return;
  }
  if (method !== 'GET' && method !== 'HEAD') {
    sendText(req, res, 405, '只支持 GET / HEAD 请求', { Allow: 'GET, HEAD' });
    return;
  }
  if (pathname === '/favicon.ico') { sendNotFound(req, res); return; }
  try {
    serveStatic(req, res, pathname);
  } catch (err) {
    console.error('[HTTP] 静态文件异常：', err.message);
    if (!res.headersSent) sendText(req, res, 500, '服务器内部错误');
  }
}

// ============================== WebSocket 消息处理 ==============================
// ============================== WebSocket 消息处理 ==============================

/** 处理一条已经解析成功的消息。所有分支都尽量给客户端明确的中文提示。 */
function handleMessage(ws, msg) {
  switch (msg.type) {
    case 'create':
      handleCreate(ws, msg);
      break;
    case 'join':
      handleJoin(ws, msg);
      break;
    case 'relay':
      handleRelay(ws, msg);
      break;
    case 'leave':
      handleLeave(ws);
      break;
    case 'ping':
      // 应用层心跳（注意和 WebSocket 协议层的 ping/pong 不是一回事）
      send(ws, { type: 'pong', ts: msg.ts === undefined ? null : msg.ts });
      break;
    default:
      send(ws, { type: 'error', message: '未知消息类型，已忽略' });
      break;
  }
}

/** 创建房间。一个连接同时只能待在一个房间，重复创建会先离开旧房间。 */
function handleCreate(ws, msg) {
  if (ws.roomCode) leaveRoom(ws, '重新创建房间');

  const code = normalizeRoomCode(msg.room);
  if (!code) {
    send(ws, { type: 'error', message: '房间码不合法，请输入 4~8 位字母或数字' });
    return;
  }

  if (rooms.has(code)) {
    send(ws, { type: 'error', message: '房间码已被占用，请重试' });
    return;
  }

  const name = sanitizeName(msg.name);
  rooms.set(code, {
    code,
    host: ws,
    guests: [null, null],
    lastActive: Date.now(),
  });

  ws.roomCode = code;
  ws.name = name;
  send(ws, { type: 'created', room: code });
  console.log(`[房间] 创建 ${code}（房主：${name || '未命名'}）`);
}

/** 加入房间。房间不存在、房满、房主离线都会给出对应提示。 */
function handleJoin(ws, msg) {
  if (ws.roomCode) leaveRoom(ws, '加入新房间');

  const code = normalizeRoomCode(msg.room);
  if (!code) {
    send(ws, { type: 'error', message: '房间码不合法，请输入 4~8 位字母或数字' });
    return;
  }

  const room = rooms.get(code);
  if (!room || !isOpen(room.host)) {
    // 房间不存在，或者房主已经掉线（兜底清理脏数据）
    if (room) rooms.delete(code);
    send(ws, { type: 'error', message: '房间不存在或房主已离线' });
    return;
  }

  const seatIdx = room.guests.findIndex(g => !isOpen(g));
  if (seatIdx < 0) {
    send(ws, { type: 'error', message: '房间已满（最多房主 + 2 位朋友）' });
    return;
  }

  const name = sanitizeName(msg.name);
  room.guests[seatIdx] = ws;
  room.lastActive = Date.now();
  ws.roomCode = code;
  ws.name = name;
  ws.roomSeat = seatIdx + 1;

  send(ws, { type: 'joined', room: code, seat: seatIdx + 1, maxGuests: 2 });
  send(room.host, { type: 'peer-joined', seat: seatIdx + 1, name: name || `朋友${seatIdx + 1}` });
  console.log(`[房间] 玩家 ${seatIdx + 1} 加入 ${code}（${name || '未命名'}）`);
}

/** 把消息转发给房间内的其他玩家。
 *  朋友 -> 房主：附上 from 座位；
 *  房主 -> 朋友：按 msg.to 指定的座位发送，to 为 all/空时广播。 */
function handleRelay(ws, msg) {
  const room = rooms.get(ws.roomCode);
  if (!room) {
    send(ws, { type: 'error', message: '你还没有加入房间' });
    return;
  }

  room.lastActive = Date.now();
  if (room.host === ws) {
    const to = msg.to === undefined || msg.to === null ? 'all' : msg.to;
    if (to === 'all') {
      let sent = 0;
      room.guests.forEach((guest, idx) => {
        if (!isOpen(guest)) return;
        send(guest, { type: 'relay', from: 0, data: msg.data === undefined ? null : msg.data });
        sent++;
      });
      if (!sent) send(ws, { type: 'error', message: '房间内暂时没有其他玩家' });
      return;
    }
    const seat = Number(to);
    const guest = room.guests[seat - 1];
    if (!isOpen(guest)) {
      send(ws, { type: 'error', message: `座位 ${seat} 没有玩家` });
      return;
    }
    send(guest, { type: 'relay', from: 0, data: msg.data === undefined ? null : msg.data });
    return;
  }

  const seat = room.guests.indexOf(ws) + 1;
  if (!isOpen(room.host)) {
    send(ws, { type: 'error', message: '房主已离线' });
    return;
  }
  // data 原样转发，服务器不解析、不修改游戏内容
  send(room.host, { type: 'relay', from: seat, data: msg.data === undefined ? null : msg.data });
}

/** 主动离开房间。 */
function handleLeave(ws) {
  if (!ws.roomCode) return;
  leaveRoom(ws, '主动离开');
}

/** 释放某个 IP 的连接计数，避免 Map 越积越大。 */
function releaseIp(ip) {
  const left = (ipConnectionCount.get(ip) || 0) - 1;
  if (left <= 0) ipConnectionCount.delete(ip);
  else ipConnectionCount.set(ip, left);
}

/** 拿到本机的局域网 IPv4 地址，方便同一 WiFi 下用手机/另一台电脑测试。 */
function getLanAddresses() {
  const result = [];
  try {
    const interfaces = os.networkInterfaces();
    for (const name of Object.keys(interfaces)) {
      for (const info of interfaces[name] || []) {
        if (info && info.family === 'IPv4' && !info.internal) result.push(info.address);
      }
    }
  } catch (err) {
    // 拿不到局域网地址不影响服务器运行
  }
  return result;
}

// ============================== 懒人联机助手 ==============================

/** 本机访问地址。 */
function localBaseUrl() {
  return `http://127.0.0.1:${PORT}`;
}
/** 局域网访问地址列表。 */
function lanBaseUrls() {
  return getLanAddresses().map(ip => `http://${ip}:${PORT}`);
}
// ============================== 公网隧道 ==============================
/* ---------- 公网隧道（cloudflared quick tunnel，无需注册账号） ---------- */
const tunnelState = { proc: null, url: '', starting: false, error: '', startedAt: 0, lastLog: '', type: '', preferServeoUntil: 0 };
let tunnelExitHandler = null;

function ensureToolsDir() {
  try { fs.mkdirSync(TOOLS_DIR, { recursive: true }); } catch (err) { /* 忽略 */ }
}
function downloadFile(url, destPath, timeoutMs) {
  return new Promise((resolve, reject) => {
    if (typeof fetch !== 'function') {
      reject(new Error('当前 Node.js 版本过低（需要 18+ 才支持 fetch），请升级 Node.js'));
      return;
    }
    const tmp = destPath + '.download';
    const ctl = new AbortController();
    const timer = setTimeout(() => { try { ctl.abort(); } catch (e) { /* 忽略 */ } }, timeoutMs || 90000);
    fetch(url, { redirect: 'follow', signal: ctl.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`下载失败：HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((buf) => {
        clearTimeout(timer);
        fs.writeFileSync(tmp, Buffer.from(buf));
        try { fs.unlinkSync(destPath); } catch (e) { /* 忽略 */ }
        fs.renameSync(tmp, destPath);
        if (process.platform !== 'win32') {
          try { fs.chmodSync(destPath, 0o755); } catch (e) { /* 忽略 */ }
        }
        resolve(destPath);
      })
      .catch((err) => {
        clearTimeout(timer);
        try { fs.unlinkSync(tmp); } catch (e) { /* 忽略 */ }
        if (err && err.name === 'AbortError') reject(new Error('下载超时'));
        else reject(new Error(err && err.message ? err.message : String(err)));
      });
  });
}
/** npm 上打包好的 cloudflared 二进制（GitHub 被墙时的重要备选下载渠道） */
function cloudflaredNpmPackage() {
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
  if (process.platform === 'win32') return arch === 'arm64' ? '' : '@botharness/cloudflared-win32-x64';
  if (process.platform === 'linux') return '@botharness/cloudflared-linux-' + arch;
  if (process.platform === 'darwin') return '@botharness/cloudflared-darwin-' + arch;
  return '';
}
function findFileRecursive(dir, names, maxDepth) {
  if (!dir || !fs.existsSync(dir)) return '';
  const stack = [{ d: dir, depth: 0 }];
  while (stack.length) {
    const { d, depth } = stack.pop();
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { continue; }
    for (const item of entries) {
      const full = path.join(d, item.name);
      if (item.isFile() && names.includes(item.name)) return full;
      if (item.isDirectory() && depth < (maxDepth || 5)) stack.push({ d: full, depth: depth + 1 });
    }
  }
  return '';
}
function findNpmCommand() {
  const nodeDir = path.dirname(process.execPath);
  const candidates = process.platform === 'win32'
    ? [path.join(nodeDir, 'npm.cmd'), path.join(nodeDir, 'npm.exe')]
    : [path.join(nodeDir, 'npm'), '/usr/local/bin/npm', '/usr/bin/npm'];
  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }
  return process.platform === 'win32' ? 'npm.cmd' : 'npm';
}
function findNpmCli() {
  const nodeDir = path.dirname(process.execPath);
  const candidates = [
    path.join(nodeDir, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.join(nodeDir, 'npm', 'bin', 'npm-cli.js'),
    path.join(nodeDir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ];
  for (const c of candidates) {
    try { if (fs.existsSync(c)) return c; } catch (e) { /* 忽略 */ }
  }
  return '';
}
function installCloudflaredViaNpm() {
  return new Promise((resolve, reject) => {
    const pkg = cloudflaredNpmPackage();
    if (!pkg) { reject(new Error('当前系统没有可用的 cloudflared npm 包')); return; }
    ensureToolsDir();
    const work = path.join(TOOLS_DIR, 'npm-cloudflared');
    try { fs.rmSync(work, { recursive: true, force: true }); } catch (e) { /* 忽略 */ }
    fs.mkdirSync(work, { recursive: true });
    const npmArgs = ['install', '--prefix', work, '--no-save', '--omit=dev', '--no-audit', '--no-fund', pkg];
    const childEnv = Object.assign({}, process.env, { npm_config_fund: 'false', npm_config_audit: 'false' });
    console.log('[助手] 正在通过 npm 下载 cloudflared 二进制（GitHub 不可达时的备选方案）...');
    let child;
    try {
      const npmCli = findNpmCli();
      if (npmCli) {
        // 最稳：直接用 Node 执行 npm-cli.js，避免 Windows .cmd spawn 的引号问题
        child = spawn(process.execPath, [npmCli].concat(npmArgs), {
          windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: childEnv,
        });
      } else if (process.platform === 'win32') {
        const npm = findNpmCommand();
        const quoted = '"' + npm + '" ' + npmArgs.map(a => '"' + String(a) + '"').join(' ');
        child = spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', '"' + quoted + '"'], {
          windowsHide: true, windowsVerbatimArguments: true, stdio: ['ignore', 'pipe', 'pipe'], env: childEnv,
        });
      } else {
        child = spawn(findNpmCommand(), npmArgs, {
          windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: childEnv,
        });
      }
    } catch (err) {
      reject(new Error('无法启动 npm：' + (err && err.message ? err.message : err)));
      return;
    }
    let out = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { child.kill(); } catch (e) { /* 忽略 */ }
      reject(new Error('通过 npm 下载 cloudflared 超时（3 分钟）。请检查网络，或按 README 手动下载 cloudflared。'));
    }, 180000);
    const onData = (buf) => { out = (out + buf.toString('utf8')).slice(-4000); };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', (err) => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      reject(new Error('无法运行 npm：' + err.message));
    });
    child.on('exit', (code) => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      if (code !== 0) { reject(new Error('npm 安装 cloudflared 失败（退出码 ' + code + '）：' + out.slice(-400))); return; }
      const found = findFileRecursive(work, process.platform === 'win32' ? ['cloudflared.exe'] : ['cloudflared'], 6);
      if (!found) { reject(new Error('npm 安装完成但没有找到 cloudflared 可执行文件')); return; }
      try {
        fs.copyFileSync(found, CLOUDFLARED_PATH);
        if (process.platform !== 'win32') fs.chmodSync(CLOUDFLARED_PATH, 0o755);
        try { fs.rmSync(work, { recursive: true, force: true }); } catch (e) { /* 忽略 */ }
        console.log('[助手] cloudflared 已通过 npm 安装：' + CLOUDFLARED_PATH);
        resolve(CLOUDFLARED_PATH);
      } catch (err) {
        reject(new Error('复制 cloudflared 失败：' + err.message));
      }
    });
  });
}
async function ensureCloudflared() {
  if (process.env.CLOUDFLARED_PATH) {
    if (fs.existsSync(process.env.CLOUDFLARED_PATH)) return process.env.CLOUDFLARED_PATH;
    throw new Error('环境变量 CLOUDFLARED_PATH 指向的文件不存在：' + process.env.CLOUDFLARED_PATH);
  }
  if (fs.existsSync(CLOUDFLARED_PATH)) return CLOUDFLARED_PATH;
  if (!CLOUDFLARED_URL) throw new Error('当前操作系统暂不支持自动下载 cloudflared，请手动安装后设置 CLOUDFLARED_PATH');
  ensureToolsDir();
  let officialError = '';
  try {
    console.log('[助手] 正在从 Cloudflare/GitHub 官方渠道下载 cloudflared...');
    await downloadFile(CLOUDFLARED_URL, CLOUDFLARED_PATH, 60000);
    console.log('[助手] cloudflared 下载完成：' + CLOUDFLARED_PATH);
    return CLOUDFLARED_PATH;
  } catch (err) {
    officialError = err.message;
    console.log('[助手] 官方渠道下载失败（' + officialError + '），尝试 npm 备用渠道...');
  }
  try {
    return await installCloudflaredViaNpm();
  } catch (err) {
    throw new Error('自动下载 cloudflared 失败：官方渠道（' + officialError + '）；npm 备用渠道（' + err.message + '）。可以手动下载 cloudflared.exe 放到 ' + TOOLS_DIR + ' 目录，或设置 CLOUDFLARED_PATH。');
  }
}
function extractQuickTunnelUrl(text) {
  const re = /https:\/\/([a-z0-9-]+)\.trycloudflare\.com/ig;
  const reserved = ['api', 'www', 'developers', 'docs', 'blog', 'support'];
  let m;
  while ((m = re.exec(text))) {
    const host = String(m[1] || '').toLowerCase();
    if (reserved.includes(host)) continue;
    if (host.length < 10) continue;
    return m[0];
  }
  return '';
}
function stopTunnel() {
  const proc = tunnelState.proc;
  tunnelState.proc = null;
  tunnelState.url = '';
  tunnelState.startedAt = 0;
  tunnelState.type = '';
  if (tunnelExitHandler) {
    // 防止退出事件覆盖状态
    tunnelExitHandler = null;
  }
  if (proc && proc.pid) {
    try {
      if (process.platform === 'win32') {
        const killer = spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { windowsHide: true });
        killer.on('error', () => { try { proc.kill(); } catch (e) { /* 忽略 */ } });
      } else {
        try { proc.kill('SIGTERM'); } catch (e) { /* 忽略 */ }
      }
    } catch (err) {
      try { proc.kill(); } catch (e) { /* 忽略 */ }
    }
  }
  return { ok: true };
}
function startCloudflaredTunnel() {
  return new Promise(async (resolve) => {
    if (tunnelState.proc) {
      resolve({ ok: true, url: tunnelState.url, cached: true });
      return;
    }
    if (tunnelState.starting) {
      resolve({ ok: false, error: '公网隧道正在启动中，请稍等…' });
      return;
    }
    tunnelState.starting = true;
    tunnelState.error = '';
    tunnelState.lastLog = '';
    let bin;
    try {
      bin = await ensureCloudflared();
    } catch (err) {
      tunnelState.starting = false;
      tunnelState.error = err.message;
      resolve({ ok: false, error: err.message });
      return;
    }
    console.log('[助手] 正在启动公网隧道 http://127.0.0.1:' + PORT + ' ...');
    let child;
    try {
      child = spawn(bin, ['tunnel', '--url', `http://127.0.0.1:${PORT}`, '--no-autoupdate'], {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      tunnelState.starting = false;
      tunnelState.error = err.message;
      resolve({ ok: false, error: '无法启动 cloudflared：' + err.message });
      return;
    }
    tunnelState.proc = child;
    let out = '';
    let settled = false;
    let timer = null;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      tunnelState.starting = false;
      if (result.ok) {
        tunnelState.url = result.url;
        tunnelState.startedAt = Date.now();
        tunnelState.error = '';
        tunnelState.type = 'cloudflared';
        tunnelExitHandler = child;
        console.log('[助手] 公网隧道已就绪：' + result.url);
      } else {
        tunnelState.error = result.error || '启动失败';
        tunnelState.url = '';
        console.error('[助手] 公网隧道启动失败：' + tunnelState.error);
      }
      resolve(result);
    };
    const onData = (buf) => {
      const text = buf.toString('utf8').replace(/\x1b\[[0-9;]*m/g, '');
      out = (out + text).slice(-12000);
      tunnelState.lastLog = out.split('\n').filter(Boolean).slice(-6).join('\n');
      const found = extractQuickTunnelUrl(out);
      if (found && !settled) finish({ ok: true, url: found });
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', (err) => finish({ ok: false, error: 'cloudflared 错误：' + err.message }));
    child.on('exit', (code) => {
      if (tunnelState.proc === child) {
        tunnelState.proc = null;
        if (tunnelState.url) {
          tunnelState.url = '';
          tunnelState.starting = false;
          tunnelState.error = '公网隧道已退出（可能是网络不稳定），请重新点击“启动公网联机”';
          console.log('[助手] cloudflared 已退出，代码：' + code);
        }
      }
      if (!settled) finish({ ok: false, error: 'cloudflared 启动失败（退出码 ' + code + '），详情：' + tunnelState.lastLog.slice(-500) });
    });
    timer = setTimeout(() => {
      finish({ ok: false, error: '公网隧道启动超时（90 秒）。可能是网络无法访问 Cloudflare，请重试或改用局域网/服务器部署。' });
    }, 90000);
  });
}

/* Serveo 备用隧道：不需要下载任何程序，只要 Windows 自带 OpenSSH 即可。
   当 Cloudflare quick tunnel 被限流（429）或网络不可达时自动尝试。 */
function findSshCommand() {
  const candidates = [];
  if (process.platform === 'win32') {
    const winDir = process.env.WINDIR || process.env.SystemRoot || 'C:\\Windows';
    candidates.push(path.join(winDir, 'System32', 'OpenSSH', 'ssh.exe'));
    candidates.push('ssh.exe');
  } else {
    candidates.push('/usr/bin/ssh', '/usr/local/bin/ssh', 'ssh');
  }
  for (const c of candidates) {
    if (!c) continue;
    if (c.includes(path.sep) || c.includes('/')) {
      try { if (fs.existsSync(c)) return c; } catch (e) { /* 忽略 */ }
    } else {
      return c;
    }
  }
  return '';
}
function startServeoTunnel() {
  return new Promise((resolve) => {
    const ssh = findSshCommand();
    if (!ssh) {
      tunnelState.starting = false;
      resolve({ ok: false, error: '找不到系统自带的 ssh 程序（Windows 10/11 一般自带 OpenSSH）' });
      return;
    }
    tunnelState.starting = true;
    tunnelState.error = '';
    tunnelState.lastLog = '';
    console.log('[助手] 正在尝试 Serveo 备用公网隧道（无需下载程序）...');
    let child;
    try {
      child = spawn(ssh, [
        '-o', 'StrictHostKeyChecking=no',
        '-o', 'ServerAliveInterval=30',
        '-o', 'ExitOnForwardFailure=yes',
        '-R', `80:127.0.0.1:${PORT}`,
        'serveo.net',
      ], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (err) {
      tunnelState.starting = false;
      resolve({ ok: false, error: '无法启动 ssh：' + (err.message || err) });
      return;
    }
    tunnelState.proc = child;
    let out = '';
    let settled = false;
    let timer = null;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      tunnelState.starting = false;
      if (result.ok) {
        tunnelState.url = result.url;
        tunnelState.startedAt = Date.now();
        tunnelState.error = '';
        tunnelState.type = 'serveo';
        tunnelExitHandler = child;
        console.log('[助手] Serveo 备用隧道已就绪：' + result.url);
      } else {
        tunnelState.url = '';
        tunnelState.error = result.error || 'Serveo 启动失败';
        console.error('[助手] Serveo 备用隧道启动失败：' + tunnelState.error);
      }
      resolve(result);
    };
    const onData = (buf) => {
      const text = buf.toString('utf8').replace(/\x1b\[[0-9;]*m/g, '');
      out = (out + text).slice(-12000);
      tunnelState.lastLog = out.split('\n').filter(Boolean).slice(-6).join('\n');
      const m = out.match(/https:\/\/([a-z0-9-]+)\.serveousercontent\.com/i);
      if (m && !settled) finish({ ok: true, url: m[0] });
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', (err) => finish({ ok: false, error: 'ssh 错误：' + err.message }));
    child.on('exit', (code) => {
      if (tunnelState.proc === child) {
        tunnelState.proc = null;
        if (tunnelState.url) {
          tunnelState.url = '';
          tunnelState.type = '';
          tunnelState.error = '备用公网隧道已退出，请重新点击“启动公网联机”';
        }
      }
      if (!settled) finish({ ok: false, error: 'Serveo 连接失败（退出码 ' + code + '）：' + tunnelState.lastLog.slice(-400) });
    });
    timer = setTimeout(() => {
      finish({ ok: false, error: 'Serveo 备用隧道启动超时（35 秒）' });
    }, 35000);
  });
}
/* 固定命名隧道：使用用户自己的 Cloudflare Named Tunnel token。
   优点：不受 trycloudflare 快速隧道限流影响，地址固定。 */
function startNamedCloudflaredTunnel(config) {
  return new Promise(async (resolve) => {
    if (!config || !config.token || !config.publicUrl) {
      resolve({ ok: false, error: '固定隧道配置不完整（需要 token 和 publicUrl）' });
      return;
    }
    if (tunnelState.proc) {
      resolve({ ok: true, url: tunnelState.url, type: tunnelState.type, cached: true });
      return;
    }
    if (tunnelState.starting) {
      resolve({ ok: false, error: '公网隧道正在启动中，请稍等…' });
      return;
    }
    tunnelState.starting = true;
    tunnelState.error = '';
    tunnelState.lastLog = '';
    let bin;
    try {
      bin = await ensureCloudflared();
    } catch (err) {
      tunnelState.starting = false;
      tunnelState.error = err.message;
      resolve({ ok: false, error: err.message });
      return;
    }
    console.log('[公网] 正在启动固定 Cloudflare 隧道 → ' + config.publicUrl + ' …');
    let child;
    try {
      child = spawn(bin, ['tunnel', '--no-autoupdate', 'run', '--token', config.token], {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      tunnelState.starting = false;
      tunnelState.error = err.message;
      resolve({ ok: false, error: '无法启动固定隧道：' + err.message });
      return;
    }
    tunnelState.proc = child;
    let out = '';
    let settled = false;
    let timer = null;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      tunnelState.starting = false;
      if (result.ok) {
        tunnelState.url = config.publicUrl;
        tunnelState.startedAt = Date.now();
        tunnelState.error = '';
        tunnelState.type = 'cloudflared-named';
        tunnelExitHandler = child;
        console.log('[公网] 固定隧道已就绪：' + config.publicUrl);
      } else {
        tunnelState.error = result.error || '固定隧道启动失败';
        tunnelState.url = '';
        try { child.kill(); } catch (e) { /* 忽略 */ }
      }
      resolve(result);
    };
    const onData = (buf) => {
      const text = buf.toString('utf8').replace(/\x1b\[[0-9;]*m/g, '');
      out = (out + text).slice(-12000);
      tunnelState.lastLog = out.split('\n').filter(Boolean).slice(-6).join('\n');
      if (/Registered tunnel connection|Connection\s+[a-z0-9-]+\s+registered/i.test(out) && !settled) {
        finish({ ok: true, url: config.publicUrl, type: 'cloudflared-named' });
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', (err) => finish({ ok: false, error: '固定隧道错误：' + err.message }));
    child.on('exit', (code) => {
      if (tunnelState.proc === child) tunnelState.proc = null;
      if (!settled) finish({ ok: false, error: '固定隧道退出（退出码 ' + code + '）：' + tunnelState.lastLog.slice(-400) });
    });
    timer = setTimeout(() => {
      if (!settled) finish({ ok: false, error: '固定隧道连接超时（30 秒）。请检查 token 和 publicUrl 是否正确。' });
    }, 30000);
  });
}

async function startTunnel() {
  if (tunnelState.proc) {
    return { ok: true, url: tunnelState.url, type: tunnelState.type, cached: true };
  }
  if (tunnelState.starting) {
    return { ok: false, error: '公网隧道正在启动中，请稍等…' };
  }
  const named = namedTunnelConfig();
  if (named.token && named.publicUrl) {
    const namedResult = await startNamedCloudflaredTunnel(named);
    if (namedResult.ok) return namedResult;
    console.warn('[公网] 固定隧道启动失败，尝试临时隧道：' + (namedResult.error || ''));
  }
  const preferServeo = !!(tunnelState.preferServeoUntil && Date.now() < tunnelState.preferServeoUntil);
  let cloudflaredError = '';
  let serveoError = '';
  if (preferServeo) {
    // 本会话内 Cloudflare quick tunnel 已经失败过，先用 Serveo，避免每次卡 15 秒等超时。
    console.log('[公网] 本会话记忆：优先尝试 Serveo 备用通道');
    const cached = await startServeoTunnel();
    if (cached.ok) {
      cached.type = 'serveo';
      cached.fallback = true;
      return cached;
    }
    serveoError = cached.error || '';
    tunnelState.preferServeoUntil = 0;
  }
  const first = await startCloudflaredTunnel();
  if (first.ok) {
    first.type = 'cloudflared';
    tunnelState.preferServeoUntil = 0;
    return first;
  }
  cloudflaredError = first.error || '';
  if (!preferServeo) {
    // Cloudflare quick tunnel 的 API 在部分网络会超时/被限流；自动改用无需账号的 Serveo 备用通道。
    tunnelState.preferServeoUntil = Date.now() + 10 * 60 * 1000;
    console.warn('[公网] Cloudflare 临时隧道失败，尝试 Serveo 备用通道：' + cloudflaredError);
    tunnelState.error = '';
    const second = await startServeoTunnel();
    if (second.ok) {
      second.type = 'serveo';
      second.fallback = true;
      second.cloudflaredError = cloudflaredError;
      return second;
    }
    serveoError = second.error || '';
  }
  const message = '公网隧道启动失败：\nCloudflare quick tunnel：' + cloudflaredError
    + '\nServeo 备用通道：' + serveoError
    + '\n可能原因：当前网络无法访问 Cloudflare API、Cloudflare 免费临时隧道被限流（429）、或 SSH 出站被防火墙拦截。'
    + '\n局域网房间不受影响，可继续用局域网链接；要长期稳定公网可配置固定 Cloudflare 命名隧道（server/tunnel-config.json）、使用 Tailscale Funnel，或部署固定中转服务器。';
  tunnelState.error = message;
  return { ok: false, error: message, type: '' };
}

/** 拒绝一个不合法/超限的 WebSocket 升级请求。 */
function rejectUpgrade(socket, statusLine, message) {  const body = message || statusLine;
  try {
    socket.write(
      `HTTP/1.1 ${statusLine}\r\n` +
        'Connection: close\r\n' +
        'Content-Type: text/plain; charset=utf-8\r\n' +
        `Content-Length: ${Buffer.byteLength(body)}\r\n` +
        '\r\n' +
        body,
    );
  } catch (err) {
    // socket 可能已经断开，忽略即可
  }
  try { socket.destroy(); } catch (_) { /* 忽略 */ }
}

// ============================== WebSocket 服务 ==============================

// noServer 模式：我们自己在 http server 的 upgrade 事件里判断路径和 IP
const wss = new WebSocketServer({
  noServer: true,
  maxPayload: MAX_PAYLOAD,
});

wss.on('connection', (ws, req) => {
  ws.isAlive = true; // 心跳标记：true 表示上一轮还活着
  ws.roomCode = null; // 当前所在房间码
  ws.name = ''; // 玩家昵称（仅用于日志）
  if (!ws.clientIp) ws.clientIp = getClientIp(req);

  // 同一 IP 连接数计数
  const ip = ws.clientIp;
  const count = (ipConnectionCount.get(ip) || 0) + 1;
  ipConnectionCount.set(ip, count);

  if (count > MAX_CONN_PER_IP) {
    send(ws, { type: 'error', message: '同一 IP 连接数过多，请稍后再试' });
    try { ws.close(1008, 'too many connections'); } catch (_) { /* 忽略 */ }
  }

  // 收到 pong 说明连接还活着；同时任何正常消息也视为存活
  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', (raw, isBinary) => {
    try {
      if (isBinary) {
        send(ws, { type: 'error', message: '只支持文本 JSON 消息' });
        return;
      }

      const text = Buffer.isBuffer(raw) ? raw.toString('utf8') : String(raw);
      let msg;
      try {
        msg = JSON.parse(text);
      } catch (err) {
        send(ws, { type: 'error', message: '消息格式错误（不是合法的 JSON）' });
        return;
      }

      if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
        send(ws, { type: 'error', message: '消息格式错误（应为 JSON 对象）' });
        return;
      }

      ws.isAlive = true;
      handleMessage(ws, msg);
    } catch (err) {
      // 任何单条消息的异常都不能让整个进程崩溃
      console.error('[消息] 处理消息时发生异常：', err && err.message ? err.message : err);
      send(ws, { type: 'error', message: '服务器处理消息时出错，请重试' });
    }
  });

  ws.on('close', () => {
    // 断开时自动离开房间：房主断开销毁房间并通知朋友；朋友断开保留房间
    leaveRoom(ws, '连接断开');
    releaseIp(ws.clientIp || 'unknown');
  });

  ws.on('error', (err) => {
    console.error('[连接] WebSocket 发生错误：', err && err.message ? err.message : err);
  });
});

// 每 30 秒心跳：上一轮没回 pong 的连接直接 terminate，避免“假在线”占着房间
const heartbeatTimer = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      console.log('[心跳] 有连接长时间无响应，已断开');
      try { ws.terminate(); } catch (err) { /* 忽略 */ }
      continue;
    }
    ws.isAlive = false;
    try {
      ws.ping();
    } catch (err) {
      try { ws.terminate(); } catch (_) { /* 忽略 */ }
    }
  }
}, HEARTBEAT_INTERVAL);
heartbeatTimer.unref();

// 每 10 分钟清理一次空闲超过 3 小时的房间，避免内存被废弃房间占满
const roomCleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    if (now - room.lastActive <= ROOM_IDLE_TIMEOUT) continue;

    rooms.delete(code);
    const peers = [room.host, ...(room.guests || [])].filter((client) => isOpen(client));
    for (const client of peers) {
      client.roomCode = null;
      send(client, { type: 'error', message: '房间长时间无活动，已被服务器清理，请重新创建房间' });
      try { client.close(4000, 'room idle timeout'); } catch (_) { /* 忽略 */ }
    }
    console.log(`[清理] 房间 ${code} 空闲超过 3 小时，已清理`);
  }
}, ROOM_CLEAN_INTERVAL);
roomCleanupTimer.unref();

// ============================== HTTP 服务 ==============================

const server = http.createServer((req, res) => {
  try {
    handleHttp(req, res);
  } catch (err) {
    console.error('[HTTP] 未捕获异常：', err && err.message ? err.message : err);
    try {
      if (!res.headersSent) sendText(req, res, 500, '服务器内部错误');
      else res.destroy();
    } catch (_) { /* 忽略 */ }
  }
});

server.on('clientError', (err, socket) => {
  try {
    socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
  } catch (_) { /* 忽略 */ }
});

server.on('upgrade', (req, socket, head) => {
  try {
    const url = new URL(req.url || '/', 'http://localhost');

    // 只允许 /ws 路径升级为 WebSocket，其它路径直接拒绝
    if (url.pathname !== WS_PATH) {
      rejectUpgrade(socket, '404 Not Found', 'WebSocket 只支持 /ws 路径');
      return;
    }

    // 同一 IP 同时连接数限制
    const ip = getClientIp(req);
    if ((ipConnectionCount.get(ip) || 0) >= MAX_CONN_PER_IP) {
      rejectUpgrade(socket, '429 Too Many Requests', '同一 IP 连接数过多，请稍后再试');
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.clientIp = ip;
      wss.emit('connection', ws, req);
    });
  } catch (err) {
    console.error('[连接] 升级 WebSocket 失败：', err && err.message ? err.message : err);
    try { socket.destroy(); } catch (_) { /* 忽略 */ }
  }
});

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.error(`[错误] 端口 ${PORT} 已被占用，请关闭占用该端口的程序，或设置环境变量 PORT 换一个端口。`);
  } else {
    console.error('[错误] 服务器启动失败：', err);
  }
  process.exitCode = 1;
});

// ============================== 启动 & 退出 ==============================

// 父进程（Game.exe）退出后，服务器必须跟着退出，避免后台残留
if (PARENT_PID) {
  const parentTimer = setInterval(() => {
    let alive = true;
    try { process.kill(PARENT_PID, 0); } catch (err) { alive = false; }
    if (!alive) {
      console.log('[退出] Game.exe 已关闭，服务器自动退出。');
      shutdown('parent-exit');
    }
  }, 3000);
  parentTimer.unref();
}

server.listen(PORT, HOST, () => {
  console.log('================================================');
  console.log('  三国杀-全明星V13 · ' + (RELAY_MODE ? '固定联机站' : '桌面联机服务器'));
  console.log('================================================');
  console.log(`[启动] 监听端口：${PORT}`);
  console.log(`[启动] 本机访问：http://localhost:${PORT}`);
  for (const ip of getLanAddresses()) {
    console.log(`[启动] 局域网访问：http://${ip}:${PORT}`);
  }
  console.log(`[启动] 健康检查：http://localhost:${PORT}/healthz`);
  if (RELAY_MODE) {
    console.log(`[模式] 固定联机站（Render / 公网网站），入口：https://<你的服务域名>/`);
    console.log('[提示] 房主创建房间后复制邀请链接；朋友打开链接自动加入；不需要隧道。');
  } else {
    console.log(`[启动] 游戏入口：http://127.0.0.1:${PORT}/?desktop_token=${DESKTOP_TOKEN}`);
    console.log('[提示] 公网联机由游戏内的「一键好友联机」按钮控制。');
  }
  console.log('[提示] 房主浏览器负责游戏结算，服务器只转发消息。');
  console.log('================================================');
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[退出] 收到 ${signal}，正在关闭服务器...`);
  try { stopTunnel(); } catch (err) { /* 忽略 */ }
  clearInterval(heartbeatTimer);
  clearInterval(roomCleanupTimer);
  for (const ws of wss.clients) {
    try { ws.close(1001, 'server shutting down'); } catch (_) { /* 忽略 */ }
  }
  try { wss.close(); } catch (_) { /* 忽略 */ }
  server.close(() => process.exit(0));
  // 兜底：3 秒内没关完就强制退出
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

// 兜底保护：中转服务器不应该因为单条异常消息/意外错误而整体崩掉
process.on('uncaughtException', (err) => {
  console.error('[异常] 未捕获异常（服务器继续运行）：', err && err.stack ? err.stack : err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[异常] 未处理的 Promise 异常：', reason);
});
