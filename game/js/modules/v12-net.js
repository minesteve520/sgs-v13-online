
/* ===== V12 NET ===== */
/* ============================================================
   V12 扩展模块 · 二、异地联机（WebSocket 中转）
   保留 V11 的 PeerJS P2P 直连；新增“中转服务器”通道：
   浏览器只负责游戏结算，中转服务器只转发消息，双方主动连服务器，
   因此不需要 TURN、不需要公网 IP、不需要端口映射。
   ============================================================ */

const V12_RELAY_KEY = 'sgs12_relay_server';
const V12_TRANSPORT_KEY = 'sgs12_net_transport';

NET.transport = NET.transport || 'ws';
NET.ws = null;
NET.relayUrl = '';
NET.wsPingTimer = null;
NET.wsManualClose = false;
NET.wsEverConnected = false;

function v12DefaultRelayUrl() {
  if (location.protocol === 'https:') return 'wss://' + location.host + '/ws';
  if (location.protocol === 'http:') return 'ws://' + location.host + '/ws';
  return 'ws://localhost:8787/ws';
}
function v12RelayUrl(raw) {
  let u = String(raw || '').trim();
  if (!u) u = v12DefaultRelayUrl();
  if (/^https:\/\//i.test(u)) u = 'wss://' + u.slice(8);
  else if (/^http:\/\//i.test(u)) u = 'ws://' + u.slice(7);
  else if (!/^wss?:\/\//i.test(u)) {
    const scheme = location.protocol === 'https:' ? 'wss://' : 'ws://';
    u = scheme + u.replace(/^\/+/, '');
  }
  if (!/\/ws(?:[?#]|$)/i.test(u)) u = u.replace(/\/+$/, '') + '/ws';
  return u;
}
function getRelayServerUrl() {
  const input = $('relayServerInput');
  const raw = input && input.value.trim() ? input.value.trim() : v12DefaultRelayUrl();
  return v12RelayUrl(raw);
}
function v12SaveRelayServer(url) {
  const u = v12RelayUrl(url);
  try { localStorage.setItem(V12_RELAY_KEY, u); } catch (e) { /* 忽略 */ }
  return u;
}
function useCurrentRelay() {
  if (isOnline()) { toast('请先离开当前房间', true); return; }
  const input = $('relayServerInput');
  if (input) input.value = v12DefaultRelayUrl();
  setNetTransport('ws');
  v12UpdateRelayStatus();
  toast('已填入当前网页地址对应的中转服务器');
}
function v12UpdateRelayStatus(text) {
  const el = $('relayStatusLine');
  if (!el) return;
  if (text) { el.textContent = text; return; }
  if (NET.transport !== 'ws') { el.textContent = '当前使用 P2P 直连，不需要中转服务器'; return; }
  const url = getRelayServerUrl();
  el.textContent = (NET.wsEverConnected ? '上次已连接 · ' : '将连接 · ') + url;
}
function netTransportSummary() {
  if (NET.transport === 'ws') {
    return NET.relayUrl ? `中转服务器：${NET.relayUrl}` : `中转服务器：${getRelayServerUrl()}`;
  }
  return 'P2P 直连（PeerJS / WebRTC 打洞）';
}
function initNetTransportUI() {
  if (!Location_hash_check()) return;
  const hash = String(location.hash || '');
  const hashTransport = (hash.match(/[#&]transport=(ws|peer)/i) || [])[1];
  const hashServer = (hash.match(/[#&]server=([^&]+)/) || [])[1];
  let savedTransport = 'ws';
  let savedServer = '';
  try {
    savedTransport = localStorage.getItem(V12_TRANSPORT_KEY) || 'ws';
    savedServer = localStorage.getItem(V12_RELAY_KEY) || '';
  } catch (e) { /* 忽略 */ }
  if (hashTransport) NET.transport = hashTransport.toLowerCase();
  else if (!NET._transportReady) NET.transport = (savedTransport === 'peer') ? 'peer' : 'ws';
  NET._transportReady = true;
  const input = $('relayServerInput');
  if (input) {
    if (hashServer) input.value = decodeURIComponent(hashServer);
    else if (!input.value) input.value = savedServer || v12DefaultRelayUrl();
  }
  updateNetTransportUI();
}
/* 包一层，防止 hash 解析异常影响联机入口 */
function Location_hash_check() { return true; }

function setNetTransport(t) {
  if (t !== 'ws' && t !== 'peer') return;
  if (isOnline()) { toast('请先离开当前房间再切换联机方式', true); return; }
  NET.transport = t;
  try { localStorage.setItem(V12_TRANSPORT_KEY, t); } catch (e) { /* 忽略 */ }
  updateNetTransportUI();
  v12UpdateRelayStatus();
}
function updateNetTransportUI() {
  if (typeof NET === 'undefined') return;
  if (NET.transport !== 'ws' && NET.transport !== 'peer') NET.transport = 'ws';
  const isWs = NET.transport === 'ws';
  const tabWs = $('tabTransportWs'), tabPeer = $('tabTransportPeer');
  if (tabWs) tabWs.classList.toggle('on', isWs);
  if (tabPeer) tabPeer.classList.toggle('on', !isWs);
  const wsRow = $('wsServerRow');
  if (wsRow) wsRow.style.display = isWs ? 'block' : 'none';
  const peerBar = $('peerTurnBar');
  if (peerBar) peerBar.style.display = isWs ? 'none' : 'block';
  const relay = !!window.SGS_RELAY_MODE;
  const hostNote = $('hostPanelNote');
  if (hostNote) hostNote.textContent = relay
    ? '房主点「创建房间」后，复制邀请链接发给朋友；你的页面保持打开，关闭即解散房间。'
    : (isWs
      ? '房主创建房间后，把房间码/邀请链接发给朋友；双方通过中转服务器连接，异地也能玩。你的浏览器仍然是本局服务器。'
      : 'P2P 直连模式：同一 Wi-Fi 下最省事；异地网络打洞失败时需要配置 TURN 中继。');
  const guestNote = $('guestPanelNote');
  if (guestNote) guestNote.textContent = relay
    ? '从房主的邀请链接打开会自动加入；也可以输入 6 位房间码加入。'
    : (isWs
      ? '输入房主给你的 6 位房间码即可加入。需要和房主连接同一个中转服务器。'
      : '输入房主给你的 6 位房间码。邀请链接要求双方都能打开同一个网页地址。');
  const guestWarn = $('guestNetWarn');
  if (guestWarn) guestWarn.textContent = relay
    ? '固定联机站：消息由本站转发；房主浏览器负责结算，异地朋友直接打开链接即可。'
    : (isWs
      ? '中转服务器模式：双方都连到同一台中转服务器，异地也能稳定联机；服务器只转发消息，结算仍在房主浏览器。'
      : 'PeerJS 云信令 + WebRTC；严格网络可能需要 TURN。房主请保持本页在前台。');
  const label = $('netModeBadge');
  if (label) label.textContent = relay ? '固定联机站' : (isWs ? '中转服务器' : 'P2P 直连');
  v12UpdateRelayStatus();
}

/* ---------------- WebSocket 中转客户端 ---------------- */
function v12SendRelay(obj) {
  const ws = NET.ws;
  if (!ws || ws.readyState !== 1) return false;
  try {
    ws.send(JSON.stringify(obj));
    return true;
  } catch (e) {
    console.error('[relay] send failed', e);
    return false;
  }
}
function v12MakeRelayConn() {
  NET.conn = {
    open: true,
    send: (obj) => {
      try { return v12SendRelay({ type: 'relay', data: obj }); } catch (e) { return false; }
    },
    close: () => { v12CloseRelay(); },
    on: () => { /* 兼容 PeerJS conn 接口 */ },
    relay: true,
  };
}
function v12MakeRelayConnForSeat(seat) {
  return {
    open: true,
    send: (obj) => {
      try { return v12SendRelay({ type: 'relay', data: obj, to: Number(seat) }); } catch (e) { return false; }
    },
    close: () => { /* 共享 WS 由 resetNetState 统一关闭 */ },
    on: () => { /* 忽略 */ },
    relay: true,
    seat: Number(seat),
  };
}
function v12StartRelayPing() {
  v12StopRelayPing();
  NET.wsPingTimer = setInterval(() => {
    if (NET.ws && NET.ws.readyState === 1) v12SendRelay({ type: 'ping', ts: Date.now() });
  }, 25000);
}
function v12StopRelayPing() {
  if (NET.wsPingTimer) { clearInterval(NET.wsPingTimer); NET.wsPingTimer = null; }
}
function v12CloseRelay() {
  NET.wsManualClose = true;
  v12StopRelayPing();
  if (NET.ws) {
    try { NET.ws.close(); } catch (e) { /* 忽略 */ }
    NET.ws = null;
  }
  if (NET.conn && NET.conn.relay) NET.conn = null;
}
/* 供 V11 的 resetNetState 调用 */
function closeRelaySocket() { v12CloseRelay(); }

function v12OpenRelay(onOpen) {
  if (typeof WebSocket === 'undefined') {
    v12RelayFail('当前浏览器不支持 WebSocket，无法使用中转联机。');
    return;
  }
  v12CloseRelay();
  const url = getRelayServerUrl();
  NET.relayUrl = url;
  NET.wsManualClose = false;
  v12UpdateRelayStatus('正在连接中转服务器：' + url);
  setNetChip('连接中…', 'warn');
  let ws;
  try { ws = new WebSocket(url); } catch (e) {
    v12RelayFail('无法连接中转服务器：' + (e.message || e));
    return;
  }
  NET.ws = ws;
  ws.onopen = () => {
    if (NET.ws !== ws) return;
    NET.wsEverConnected = true;
    v12SaveRelayServer(url);
    v12StartRelayPing();
    v12UpdateRelayStatus('已连接：' + url);
    setNetChip('中转已连接', 'online');
    try { onOpen && onOpen(ws); } catch (e) { console.error(e); v12RelayFail('联机初始化失败：' + (e.message || e)); }
  };
  ws.onmessage = (ev) => {
    if (NET.ws !== ws) return;
    let msg = null;
    try { msg = JSON.parse(ev.data); } catch (e) { return; }
    v12HandleRelayMessage(msg);
  };
  ws.onerror = () => {
    if (NET.ws !== ws) return;
    v12UpdateRelayStatus('连接出错，请检查服务器地址与网络');
  };
  ws.onclose = () => {
    if (NET.ws !== ws) return;
    NET.ws = null;
    v12StopRelayPing();
    if (NET.wsManualClose) return;
    if (!isOnline()) {
      v12UpdateRelayStatus('连接已断开');
      NET.role = 'offline';
      NET.online = false;
      setNetChip('连接失败', 'warn');
      v12RelayFail('与中转服务器的连接失败。请检查服务器地址（形如 wss://你的域名/ws）、服务器是否已启动，以及网络是否允许 WebSocket。');
      return;
    }
    NET.connected = false;
    rejectAllPending(null);
    setNetChip('中转已断开', 'warn');
    if (NET.role === 'host') {
      NET.guestConnected = false;
      updateLobbyUI('host');
      netShowOverlay('与中转服务器断开', '房主与服务器的连接已断开。请点击“重试”重新连接并创建房间；朋友需要重新加入。', true);
      if (G.players.length && !G.gameOver) {
        G.quit = true;
        G.isAnimating = false;
        G.turnEnding = false;
      }
    } else {
      guestConnectionClosed();
    }
  };
}
function v12RelayFail(message) {
  setOnlineError(message);
  v12UpdateRelayStatus('连接失败');
  NET.role = 'offline';
  NET.online = false;
  NET.connected = false;
  NET.guestConnected = false;
  NET.guestSeats.clear();
  NET.guestPicks = {};
  if ($('btnCreateRoom')) $('btnCreateRoom').disabled = false;
  if ($('btnJoinRoom')) $('btnJoinRoom').disabled = false;
  if ($('hostRoomBox')) $('hostRoomBox').style.display = 'none';
  setNetChip('中转失败', 'warn');
  toast(message, true);
}
function v12HandleRelayMessage(msg) {
  if (!msg || typeof msg.type !== 'string') return;
  switch (msg.type) {
    case 'created': {
      if (NET.role !== 'host') return;
      NET.connected = true;
      v12MakeRelayConn();
      if ($('hostNetStatus')) $('hostNetStatus').textContent = '等待朋友加入…';
      if ($('relayStatusLine')) $('relayStatusLine').textContent = '已连接 · 房间 ' + (NET.roomCode || msg.room || '');
      setNetChip('房间 ' + (NET.roomCode || msg.room), 'online');
      updateLobbyUI('host');
      navTo('screen-lobby');
      break;
    }
    case 'joined': {
      if (NET.role !== 'guest') return;
      NET.connected = true;
      NET.guestConnected = true;
      if (msg.seat) NET.mySeat = Number(msg.seat);
      v12MakeRelayConn();
      if ($('guestNetStatus')) $('guestNetStatus').textContent = '已连接，等待房主开始…';
      if ($('relayStatusLine')) $('relayStatusLine').textContent = '已连接 · 房间 ' + (NET.roomCode || msg.room || '');
      onGuestConnOpen();
      break;
    }
    case 'peer-joined': {
      if (NET.role !== 'host') return;
      NET.connected = true;
      const seat = Number(msg.seat) || 1;
      setGuestSeat(seat, v12MakeRelayConnForSeat(seat), msg.name || `朋友${seat}`);
      if (seat === 2 && NET.onlineSeats !== 3) {
        NET.onlineSeats = 3;
        updateOnlineSeatUI();
        broadcastLobby();
      }
      if ($('hostNetStatus')) $('hostNetStatus').textContent = `${onlineSeatName(seat)} 已连接`;
      setNetChip(`${onlineGuestCount()}/2 位朋友已连接`, 'online');
      updateLobbyUI('host');
      if (G.players.length === 0) navTo('screen-lobby');
      toast(`${onlineSeatName(seat)} 加入房间了`);
      break;
    }
    case 'peer-left': {
      if (NET.role === 'host') {
        if (msg.hostLeft) hostGuestClosed();
        else hostSeatLeft(Number(msg.seat) || 1);
      } else {
        guestConnectionClosed();
      }
      break;
    }
    case 'relay': {
      if (!isOnline()) return;
      onNetData(msg.data, msg.from);
      break;
    }
    case 'pong':
      break;
    case 'error': {
      const message = msg.message || '中转服务器返回错误';
      setOnlineError(message);
      toast(message, true);
      if (!NET.connected) v12RelayFail(message);
      break;
    }
    default:
      break;
  }
}

function createRoomWs(code) {
  if (isOnline()) { toast('你已经在房间中'); return; }
  if (typeof WebSocket === 'undefined') { setOnlineError('浏览器不支持 WebSocket。'); return; }
  NET.transport = 'ws';
  updateNetTransportUI();
  if (!getRelayServerUrl()) { setOnlineError('请先填写中转服务器地址。'); return; }
  setOnlineError('');
  const room = normalizeRoomCode(code) || randomRoomCode();
  NET.role = 'host';
  NET.online = true;
  NET.roomCode = room;
  NET.mySeat = 0;
  NET.hostName = '房主';
  NET.guestName = '朋友';
  NET.guestSeats.clear();
  NET.guestPicks = {};
  NET.connected = false;
  NET.guestConnected = false;
  NET.seq = 0;
  NET.lastStateSeq = 0;
  NET.pendingSeq = 0;
  NET.pending.clear();
  NET.currentRequest = null;
  NET.actionPending = false;
  NET.draftPool = [];
  NET.hostPick = null;
  NET.guestPick = null;
  NET.sessionId++;
  NET.wsEverConnected = false;
  G.quit = false;
  G.gameOver = false;
  if ($('btnCreateRoom')) $('btnCreateRoom').disabled = true;
  if ($('btnJoinRoom')) $('btnJoinRoom').disabled = true;
  if ($('hostRoomBox')) $('hostRoomBox').style.display = 'block';
  if ($('roomCodeText')) $('roomCodeText').textContent = room;
  if ($('hostNetStatus')) $('hostNetStatus').textContent = '正在连接中转服务器…';
  setNetChip('连接中…', 'warn');
  v12OpenRelay(() => {
    v12SendRelay({ type: 'create', room, name: NET.hostName });
  });
}

function joinRoomWs(code) {
  code = normalizeRoomCode(code);
  if (code.length < 4) { setOnlineError('请输入有效的房间码（至少 4 位）。'); return; }
  if (isOnline()) { toast('你已经在房间中'); return; }
  if (typeof WebSocket === 'undefined') { setOnlineError('浏览器不支持 WebSocket。'); return; }
  NET.transport = 'ws';
  updateNetTransportUI();
  if (!getRelayServerUrl()) { setOnlineError('请先填写中转服务器地址。'); return; }
  setOnlineError('');
  NET.role = 'guest';
  NET.online = true;
  NET.roomCode = code;
  NET.mySeat = 1;
  NET.hostName = '房主';
  NET.guestName = '朋友';
  NET.guestSeats.clear();
  NET.guestPicks = {};
  NET.connected = false;
  NET.guestConnected = false;
  NET.seq = 0;
  NET.lastStateSeq = 0;
  NET.pendingSeq = 0;
  NET.pending.clear();
  NET.currentRequest = null;
  NET.actionPending = false;
  NET.sessionId++;
  NET.wsEverConnected = false;
  G.quit = false;
  G.gameOver = false;
  if ($('btnCreateRoom')) $('btnCreateRoom').disabled = true;
  if ($('btnJoinRoom')) $('btnJoinRoom').disabled = true;
  if ($('guestNetStatus')) $('guestNetStatus').textContent = '正在通过中转服务器连接房主…';
  setNetChip('连接中…', 'warn');
  v12OpenRelay(() => {
    v12SendRelay({ type: 'join', room: code, name: NET.guestName });
  });
}

/* 从邀请链接/本地设置初始化联机界面 */
function v12LaunchParam(name) {
  try {
    const search = new URLSearchParams(location.search || '');
    if (search.get(name)) return search.get(name);
  } catch (e) { /* 忽略 */ }
  try {
    const hp = new URLSearchParams(String(location.hash || '').replace(/^#/, ''));
    return hp.get(name) || '';
  } catch (e) { return ''; }
}
function v12HandleLaunchParams() {
  const autoHost = normalizeRoomCode(v12LaunchParam('autohost'));
  const autoJoin = normalizeRoomCode(v12LaunchParam('autjoin'));
  if (!autoHost && !autoJoin) return;
  if (isOnline()) return;
  // 懒人助手使用 HTTP 同源模式，因此自动联机固定走中转服务器
  NET.transport = (v12LaunchParam('transport') === 'peer') ? 'peer' : 'ws';
  try { localStorage.setItem(V12_TRANSPORT_KEY, NET.transport); } catch (e) { /* 忽略 */ }
  const serverParam = v12LaunchParam('server');
  if (serverParam) {
    const input = $('relayServerInput');
    if (input) {
      let s = serverParam;
      try { s = decodeURIComponent(serverParam); } catch (e) { /* 忽略 */ }
      input.value = s;
    }
  }
  updateNetTransportUI();
  setTimeout(() => {
    try {
      openOnlineLobby();
      if (autoHost) {
        toast('正在自动创建房间…');
        createRoomWs(autoHost);
      } else if (autoJoin) {
        toast('正在自动加入房间 ' + autoJoin + '…');
        joinRoomWs(autoJoin);
      }
    } catch (e) {
      console.error(e);
      try { setOnlineError('自动联机失败：' + (e.message || e)); } catch (e2) { /* 忽略 */ }
    }
  }, 900);
}
document.addEventListener('DOMContentLoaded', () => {
  try {
    initNetTransportUI();
    const hash = String(location.hash || '');
    const room = (hash.match(/[#&]room=([A-Za-z0-9]{4,8})/i) || [])[1];
    if (room && $('joinRoomInput')) $('joinRoomInput').value = normalizeRoomCode(room);
  } catch (e) { console.error(e); }
  try { v12HandleLaunchParams(); } catch (e) { console.error(e); }
  const input = $('relayServerInput');
  if (input) {
    input.addEventListener('change', () => {
      v12SaveRelayServer(input.value);
      v12UpdateRelayStatus();
    });
    input.addEventListener('blur', () => {
      if (input.value.trim()) input.value = v12RelayUrl(input.value);
      v12SaveRelayServer(input.value);
      v12UpdateRelayStatus();
    });
  }
});

