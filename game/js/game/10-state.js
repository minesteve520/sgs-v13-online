/* 全局状态 / V11 联机状态（源自 V12 主脚本第 135 行起） */
/* ============================================================
   二、全局状态
   ============================================================ */
function freshActionState() {
  return {
    type: null,                       // 'card' | 'skill'
    cardIdx: null,
    skillName: null,
    convertedSub: null,
    isFire: false,
    maxTargets: 0,
    selectedTargets: [],
    multiCardIdxs: [],
    zoneCard: null,
    zoneType: null,                   // 'hand' | 'equip' | 'judge'
    zoneIndex: -1,
  };
}

const G = {
  mode: 'standard',
  deck: [],
  discard: [],
  players: [],
  current: 0,
  phase: '准备',
  log: [],
  gameOver: false,
  isAnimating: false,
  turnEnding: false,
  isDiscarding: false,
  discardCount: 0,
  selectedDiscardIdxs: [],
  hideIdentities: true,
  playerKillCount: 0,
  actionState: freshActionState(),
  selectedHeroForGame: null,
  selectedIdentity: '主公',
  quit: false,
  pendingExtraTurn: null,
  humanDead: false,
  modalOpen: false,
  awaitingResponse: false,
  modalCloser: null,
  responseCloser: null,
  epoch: 0,
  lastRevealed: [],
  logId: 0,
};

/* ============================================================
   二·五、V11 联机状态（PeerJS 房主权威）
   ============================================================ */
const NET = {
  role: 'offline',              // offline | host | guest
  online: false,
  peer: null,
  conn: null,
  roomCode: '',
  hostName: '房主',
  guestName: '朋友',
  mySeat: 0,                    // 房主为 0；朋友为 1 或 2
  onlineSeats: 2,               // 本局联机人数：2 或 3
  guestSeats: new Map(),        // 房主侧：seat(1/2) -> { seat, name, conn, connected }
  connected: false,
  guestConnected: false,
  guestPicks: {},               // 房主侧：seat -> hero
  lobbyGuestNames: [],
  seq: 0,
  lastStateSeq: 0,
  pendingSeq: 0,
  pending: new Map(),           // requestId -> { resolve, kind, payload, session }
  currentRequest: null,         // 客人当前未完成的请求
  lastDiscardRequest: null,     // 最近一次弃牌请求（currentRequest 被覆盖/清理时的兜底）
  actionPending: false,
  lastRequest: null,
  sessionId: 0,
  syncTimer: null,
  draftPool: [],
  hostPick: null,
  guestPick: null,
  token: '',
  wakeLock: null,
  retryTimer: null,
};

const DEFAULT_ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:global.stun.twilio.com:3478' },
];

const NET_ICE = {
  iceServers: DEFAULT_ICE_SERVERS.slice(),
  iceTransportPolicy: 'all',
};

const TURN_STORAGE_KEY = 'sgs11_ice_servers';

function normalizeIceServers(value) {
  let list = value;
  if (list && !Array.isArray(list) && Array.isArray(list.iceServers)) list = list.iceServers;
  if (list && !Array.isArray(list) && list.urls) list = [list];
  if (!Array.isArray(list) || !list.length) return null;
  const out = [];
  for (const item of list) {
    if (!item) continue;
    if (typeof item === 'string' && /^(stun|turn|turns):/i.test(item)) {
      out.push({ urls: item });
      continue;
    }
    if (typeof item !== 'object') continue;
    const urls = item.urls || item.url;
    if (!urls) continue;
    const rec = { urls };
    if (item.username != null) rec.username = String(item.username);
    if (item.credential != null) rec.credential = String(item.credential);
    out.push(rec);
  }
  return out.length ? out : null;
}

function readTurnServers() {
  try {
    const raw = localStorage.getItem(TURN_STORAGE_KEY);
    if (!raw) return null;
    return normalizeIceServers(JSON.parse(raw));
  } catch (e) { return null; }
}

function saveTurnServers(servers) {
  const list = normalizeIceServers(servers);
  if (!list) return false;
  NET_ICE.iceServers = list;
  try { localStorage.setItem(TURN_STORAGE_KEY, JSON.stringify(list)); } catch (e) {}
  updateTurnStatus();
  return true;
}

function resetTurnServers() {
  NET_ICE.iceServers = DEFAULT_ICE_SERVERS.slice();
  try { localStorage.removeItem(TURN_STORAGE_KEY); } catch (e) {}
  updateTurnStatus();
}

function loadTurnSettings() {
  const saved = readTurnServers();
  if (saved) NET_ICE.iceServers = saved;
  updateTurnStatus();
}

function iceHasTurn(servers) {
  return (servers || []).some(s => {
    const u = s && s.urls;
    const arr = Array.isArray(u) ? u : [u];
    return arr.some(x => /^turns?:/i.test(String(x || '')));
  });
}

function updateTurnStatus() {
  const el = $('turnStatus');
  if (!el) return;
  const count = NET_ICE.iceServers.length;
  const hasTurn = iceHasTurn(NET_ICE.iceServers);
  el.textContent = hasTurn ? `TURN：已配置（${count} 项）` : 'TURN：未配置（异地直连失败时需要）';
  el.className = 'turn-status' + (hasTurn ? ' on' : '');
}

function encodeIceConfig(servers) {
  try { return btoa(unescape(encodeURIComponent(JSON.stringify(servers)))); } catch (e) { return ''; }
}
function decodeIceConfig(text) {
  try { return normalizeIceServers(JSON.parse(decodeURIComponent(escape(atob(text))))); } catch (e) { return null; }
}

function onlineLobbyIceConfig() {
  const m = String(location.hash || '').match(/[#&]ice=([^&]+)/);
  if (!m) return null;
  return decodeIceConfig(decodeURIComponent(m[1]));
}

async function openTurnSettings() {
  const current = JSON.stringify(NET_ICE.iceServers, null, 2);
  const result = await openModal({
    title: 'TURN 网络设置',
    subtitle: '异地无法直连时使用 · 双方需要同一份配置',
    wide: true,
    body: `<div class="turn-help">
      <p>浏览器 P2P 在双方都被 NAT/防火墙挡住时必须经过 TURN 中继。只填 STUN 时，自己双开通常能连，异地朋友可能连不上。</p>
      <p>推荐使用 <b>Metered 免费 TURN</b>（免费额度以官网为准，无需信用卡）：<a href="https://dashboard.metered.ca/signup?tool=turnserver" target="_blank" rel="noopener">注册</a>后进入 TURN → Credentials → Create Credential → Show ICE Servers Array，把整段 JSON 粘贴到下面。</p>
      <p>也可以粘贴你自己的 coturn 配置。保存后请重新创建/加入房间；邀请链接会自动带上这份配置。</p>
      <p class="dim">注意：邀请链接里会包含 TURN 用户名/密码，只发给朋友。公开传播时不要带凭据。</p>
    </div>
    <textarea id="turnIceInput" class="turn-textarea" spellcheck="false">${esc(current)}</textarea>`,
    buttons: [
      { text: '保存配置', value: 'save', cls: 'primary' },
      { text: '恢复默认 STUN', value: 'default', cls: 'ghost' },
      { text: '关闭', value: null, cls: 'ghost' },
    ],
  });
  if (result === 'default') {
    resetTurnServers();
    toast('已恢复默认 STUN；异地连接仍可能需要 TURN。', true);
    return;
  }
  if (result !== 'save') return;
  const input = $('turnIceInput');
  const text = input ? input.value.trim() : '';
  let parsed = null;
  try { parsed = JSON.parse(text); } catch (e) { parsed = null; }
  const list = normalizeIceServers(parsed);
  if (!list) {
    toast('TURN 配置格式不正确；请粘贴 ICE Servers 数组 JSON。', true);
    return;
  }
  saveTurnServers(list);
  toast('TURN 配置已保存。请重新创建/加入房间。');
  if (isOnline()) {
    netShowOverlay('需要重新连接', 'TURN 配置在建立 WebRTC 连接时生效；请离开房间后重新创建/加入。', false);
  }
}

function isOnlineHost() { return NET.role === 'host' && NET.online; }
function isOnlineGuest() { return NET.role === 'guest' && NET.online; }
function isOnline() { return NET.online && (NET.role === 'host' || NET.role === 'guest'); }

function onlineGuestSeats() {
  if (!isOnlineHost()) return [];
  return [1, 2].filter(seat => {
    const rec = NET.guestSeats.get(seat);
    return !!(rec && rec.connected);
  });
}
function onlineGuestCount() { return onlineGuestSeats().length; }
function onlineSeatRecord(seat) { return NET.guestSeats.get(Number(seat)) || null; }
function onlineSeatName(seat) {
  if (Number(seat) === 0) return NET.hostName || '房主';
  const rec = onlineSeatRecord(seat);
  return rec && rec.name ? rec.name : `朋友${Number(seat) || ''}`;
}
function onlineSeatConnected(seat) {
  if (Number(seat) === 0) return isOnlineHost();
  const rec = onlineSeatRecord(seat);
  return !!(rec && rec.connected && rec.conn && rec.conn.open);
}
function setGuestSeat(seat, conn, name) {
  seat = Number(seat);
  if (seat !== 1 && seat !== 2) return null;
  let rec = NET.guestSeats.get(seat);
  if (!rec) {
    rec = { seat, name: name || `朋友${seat}`, conn: conn || null, connected: true };
    NET.guestSeats.set(seat, rec);
  } else {
    if (conn) rec.conn = conn;
    if (name) rec.name = name;
    rec.connected = true;
  }
  refreshPrimaryGuest();
  return rec;
}
function removeGuestSeat(seat) {
  NET.guestSeats.delete(Number(seat));
  refreshPrimaryGuest();
}
function refreshPrimaryGuest() {
  const first = NET.guestSeats.get(1) || NET.guestSeats.get(2);
  NET.conn = first && first.conn ? first.conn : null;
  NET.guestName = first ? first.name : '朋友';
  NET.guestConnected = !!(first && first.connected);
  if (!NET.guestSeats.size && NET.role !== 'guest') NET.connected = false;
}
function onlineTargetSeat(seat) {
  const n = Number(seat);
  if (n === 1 || n === 2) return n;
  return onlineGuestSeats()[0] || 1;
}
function sendNetTo(seat, msg) {
  seat = Number(seat);
  if (!isOnlineHost()) {
    if (isOnlineGuest() && seat === NET.mySeat) return sendNet(msg);
    return false;
  }
  const rec = NET.guestSeats.get(seat);
  if (!rec || !rec.conn || !rec.conn.open) return false;
  try {
    const outgoing = Object.assign({ v: 1 }, msg);
    if (['welcome', 'start', 'draft_offer', 'lobby'].includes(outgoing.t)
        && typeof wsGetSyncedDefs === 'function') {
      try { outgoing.customHeroes = wsGetSyncedDefs(); } catch (e) { /* 忽略 */ }
    }
    rec.conn.send(outgoing);
    return true;
  } catch (e) { console.error(e); return false; }
}

function setOnlineError(msg) {
  const el = $('onlineError');
  if (el) el.textContent = msg || '';
  if (msg) toast(msg, true);
}

function setNetChip(text, cls) {
  const el = $('netChip');
  if (!el) return;
  el.textContent = text || '单机';
  el.className = 'net-chip' + (cls ? ' ' + cls : '');
}

function netShowOverlay(title, desc, canRetry = true) {
  const overlay = $('netOverlay');
  if (!overlay) return;
  $('netOverlayTitle').textContent = title || '连接中断';
  $('netOverlayDesc').textContent = desc || '';
  $('btnNetRetry').style.display = canRetry ? '' : 'none';
  overlay.classList.add('show');
}
function netHideOverlay() {
  const overlay = $('netOverlay');
  if (overlay) overlay.classList.remove('show');
}

function randomRoomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
  return code;
}
function normalizeRoomCode(v) {
  return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}
function hostPeerId(code) { return 'sgs11-' + String(code || '').toLowerCase(); }

function onlineLobbyHashCode() {
  const m = String(location.hash || '').match(/room=([A-Za-z0-9]{4,8})/i);
  return m ? normalizeRoomCode(m[1]) : '';
}

function openOnlineLobby() {
  G.quit = false;
  G.gameOver = false;
  if (typeof initNetTransportUI === 'function') initNetTransportUI();
  const inviteIce = onlineLobbyIceConfig();
  if (inviteIce) {
    saveTurnServers(inviteIce);
    toast('已载入邀请中的 TURN 配置');
  }
  const code = onlineLobbyHashCode();
  if (code && $('joinRoomInput')) $('joinRoomInput').value = code;
  if (isOnline()) {
    const active = document.querySelector('.screen.active');
    const activeId = active ? active.id : '';
    if (activeId === 'screen-lobby' || activeId === 'screen-game') {
      navTo('screen-lobby');
      updateLobbyUI(NET.role);
      return;
    }
    resetNetState();
    setNetChip('单机');
  }
  setOnlineError('');
  if ($('hostRoomBox')) $('hostRoomBox').style.display = 'none';
  if ($('btnCreateRoom')) $('btnCreateRoom').disabled = false;
  if ($('btnJoinRoom')) $('btnJoinRoom').disabled = false;
  updateOnlineSeatUI();
  navTo('screen-online');
}

function createRoom(retry = 0) {
  if (NET.transport === 'ws') { createRoomWs(); return; }
  if (typeof Peer === 'undefined') {
    setOnlineError('PeerJS 未加载：请联网后刷新。');
    return;
  }
  if (isOnline()) { toast('你已经在房间中'); return; }
  setOnlineError('');
  const code = randomRoomCode();
  NET.role = 'host';
  NET.online = true;
  NET.roomCode = code;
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
  G.quit = false;
  G.gameOver = false;
  if ($('btnCreateRoom')) $('btnCreateRoom').disabled = true;
  if ($('btnJoinRoom')) $('btnJoinRoom').disabled = true;
  if ($('hostRoomBox')) $('hostRoomBox').style.display = 'block';
  if ($('roomCodeText')) $('roomCodeText').textContent = code;
  if ($('hostNetStatus')) $('hostNetStatus').textContent = '正在连接 PeerJS 信令服务器…';
  setNetChip('连接中…', 'warn');

  let peer;
  try {
    peer = new Peer(hostPeerId(code), { config: NET_ICE, debug: 1 });
  } catch (e) {
    setOnlineError('无法创建 PeerJS：' + (e.message || e));
    NET.role = 'offline'; NET.online = false;
    return;
  }
  NET.peer = peer;
  peer.on('open', () => {
    NET.connected = true;
    if ($('hostNetStatus')) $('hostNetStatus').textContent = '等待朋友加入…';
    setNetChip('房间 ' + code, 'online');
    updateLobbyUI('host');
    navTo('screen-lobby');
  });
  peer.on('connection', (conn) => {
    const seat = [1, 2].find(s => !onlineSeatConnected(s));
    if (!seat) {
      try { conn.close(); } catch (e) {}
      return;
    }
    setupGuestConnection(conn, seat);
  });
  peer.on('error', (err) => handlePeerError(err, 'host', retry));
  peer.on('disconnected', () => {
    try { peer.reconnect(); } catch (e) {}
  });
}

function setupGuestConnection(conn, seat = 1) {
  seat = Number(seat) || 1;
  conn._seat = seat;
  setGuestSeat(seat, conn, `朋友${seat}`);
  if (seat === 2 && NET.onlineSeats !== 3) {
    NET.onlineSeats = 3;
    updateOnlineSeatUI();
    broadcastLobby();
  }
  const ready = () => {
    if ($('hostNetStatus')) $('hostNetStatus').textContent = `${onlineSeatName(seat)} 已连接`;
    setNetChip(`${onlineGuestCount()}/2 位朋友已连接`, 'online');
    updateLobbyUI('host');
  };
  if (conn.open) ready();
  conn.on('open', ready);
  conn.on('data', (msg) => onNetData(msg, seat));
  conn.on('close', () => hostSeatLeft(seat));
  conn.on('error', (err) => {
    setOnlineError('连接错误：' + (err && err.message ? err.message : err));
  });
}

function joinRoomFromInput() {
  joinRoom(normalizeRoomCode($('joinRoomInput') ? $('joinRoomInput').value : ''));
}

function joinRoom(code) {
  if (NET.transport === 'ws') { joinRoomWs(code); return; }
  if (typeof Peer === 'undefined') {
    setOnlineError('PeerJS 未加载：请联网后刷新。');
    return;
  }
  code = normalizeRoomCode(code);
  if (code.length < 4) { setOnlineError('请输入有效的房间码。'); return; }
  if (isOnline()) { toast('你已经在房间中'); return; }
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
  G.quit = false;
  G.gameOver = false;
  if ($('btnCreateRoom')) $('btnCreateRoom').disabled = true;
  if ($('btnJoinRoom')) $('btnJoinRoom').disabled = true;
  if ($('guestNetStatus')) $('guestNetStatus').textContent = '正在连接房主…';
  setNetChip('连接中…', 'warn');

  let peer;
  try {
    peer = new Peer(undefined, { config: NET_ICE, debug: 1 });
  } catch (e) {
    setOnlineError('无法创建 PeerJS：' + (e.message || e));
    NET.role = 'offline'; NET.online = false;
    return;
  }
  NET.peer = peer;
  peer.on('open', () => {
    const conn = peer.connect(hostPeerId(code), { reliable: true, serialization: 'json' });
    NET.conn = conn;
    if (conn.open) onGuestConnOpen();
    conn.on('open', onGuestConnOpen);
    conn.on('data', onNetData);
    conn.on('close', guestConnectionClosed);
    conn.on('error', (err) => {
      setOnlineError('连接错误：' + (err && err.message ? err.message : err));
    });
  });
  peer.on('error', (err) => handlePeerError(err, 'guest'));
}

function onGuestConnOpen() {
  if (!isOnlineGuest() || !NET.conn) return;
  NET.connected = true;
  NET.guestConnected = true;
  if ($('guestNetStatus')) $('guestNetStatus').textContent = '已连接，等待房主开始…';
  setNetChip('已连接', 'online');
  sendNet({ t: 'hello', name: NET.guestName });
  updateLobbyUI('guest');
  navTo('screen-lobby');
}

function sendNet(msg) {
  if (isOnlineGuest()) {
    if (!NET.conn || !NET.conn.open) return false;
    try { NET.conn.send(Object.assign({ v: 1 }, msg)); return true; } catch (e) { console.error(e); return false; }
  }
  if (isOnlineHost()) {
    let sent = false;
    NET.guestSeats.forEach(rec => {
      if (!rec || !rec.connected || !rec.conn || !rec.conn.open) return;
      try { rec.conn.send(Object.assign({ v: 1 }, msg)); sent = true; } catch (e) { console.error(e); }
    });
    return sent;
  }
  return false;
}

function onNetData(msg, fromSeat) {
  if (!msg || typeof msg !== 'object' || msg.v !== 1) return;
  if (!isOnline()) return;
  try {
    if (isOnlineHost()) handleHostMessage(msg, Number(fromSeat) || 0);
    else handleGuestMessage(msg);
  } catch (e) {
    console.error('Net message error', e, msg);
  }
}

function handleHostMessage(msg, fromSeat) {
  const seat = Number(fromSeat) || 1;
  switch (msg.t) {
    case 'hello': {
      let helloName = String(msg.name || '').trim().slice(0, 12);
      if (!helloName || helloName === '朋友') helloName = `朋友${seat}`;
      const rec = setGuestSeat(seat, null, helloName);
      NET.connected = true;
      NET.token = NET.token || (randomRoomCode() + randomRoomCode());
      sendNetTo(seat, {
        t: 'welcome', seat, room: NET.roomCode, hostName: NET.hostName,
        guestName: rec ? rec.name : `朋友${seat}`, token: NET.token,
        mode: NET.onlineSeats === 3 ? 'melee' : 'duel',
        onlineSeats: NET.onlineSeats,
        guests: onlineGuestSeats().map(s => ({ seat: s, name: onlineSeatName(s) })),
      });
      broadcastLobby();
      setNetChip(`${onlineGuestCount()}/2 位朋友已连接`, 'online');
      updateLobbyUI('host');
      navTo('screen-lobby');
      break;
    }
    case 'draft_pick':
      onDraftPick(msg.hero, seat);
      break;
    case 'reply':
      resolvePending(msg.id, msg);
      break;
    case 'ping':
      sendNetTo(seat, { t: 'pong', ts: msg.ts });
      break;
    case 'bye':
      hostSeatLeft(seat);
      break;
    default:
      break;
  }
}

function handleGuestMessage(msg) {
  switch (msg.t) {
    case 'welcome':
      NET.hostName = String(msg.hostName || '房主').slice(0, 12) || '房主';
      NET.guestName = String(msg.guestName || '朋友').slice(0, 12) || '朋友';
      NET.mySeat = Number(msg.seat) || 1;
      NET.onlineSeats = Number(msg.onlineSeats) || 2;
      NET.roomCode = normalizeRoomCode(msg.room) || NET.roomCode;
      NET.token = msg.token || '';
      NET.connected = true;
      NET.guestConnected = true;
      setNetChip('已连接', 'online');
      updateLobbyUI('guest');
      break;
    case 'lobby':
      NET.hostName = String(msg.hostName || NET.hostName).slice(0, 12);
      NET.guestName = String(msg.guestName || NET.guestName).slice(0, 12);
      if (Array.isArray(msg.guests)) NET.lobbyGuestNames = msg.guests;
      if (msg.onlineSeats) NET.onlineSeats = Number(msg.onlineSeats);
      updateLobbyUI('guest');
      break;
    case 'draft_offer':
      showOnlineDraft(Array.isArray(msg.pool) ? msg.pool : [], msg.hint || '房主已选 · 从剩余武将中选一');
      updateLobbyUI('guest');
      break;
    case 'start':
      NET.hostName = String(msg.hostName || NET.hostName).slice(0, 12);
      NET.guestName = String(msg.guestName || NET.guestName).slice(0, 12);
      if (msg.mySeat) NET.mySeat = Number(msg.mySeat);
      if (msg.mode === 'melee' || msg.onlineSeats === 3) NET.onlineSeats = 3;
      G.quit = false;
      G.gameOver = false;
      G.players = [];
      G.log = [];
      G.actionState = freshActionState();
      NET.actionPending = false;
      navTo('screen-game');
      setNetChip('等待房主同步…', 'warn');
      break;
    case 'state':
      applyView(msg.state || msg);
      break;
    case 'request':
      handleRemoteRequest(msg);
      break;
    case 'event':
      handleRemoteEvent(msg);
      break;
    case 'reject':
      setOnlineError(msg.msg || '房间拒绝了连接。');
      netShowOverlay('无法加入房间', msg.msg || '房间拒绝了连接。', true);
      break;
    case 'pong':
      break;
    default:
      break;
  }
}

function resolvePending(id, msg) {
  if (!id) return;
  const rec = NET.pending.get(id);
  if (!rec) return;
  NET.pending.delete(id);
  try { rec.resolve(msg); } catch (e) { console.error(e); }
}

function rejectAllPending(value = null) {
  for (const rec of NET.pending.values()) {
    try { rec.resolve(value); } catch (e) {}
  }
  NET.pending.clear();
}

function requestRemote(kind, payload = {}, seat = null) {
  return new Promise(resolve => {
    if (!isOnlineHost()) { resolve(null); return; }
    const targetSeat = onlineTargetSeat(seat != null ? seat : (payload && payload.seat));
    const rec = NET.guestSeats.get(targetSeat);
    if (!rec || !rec.conn || !rec.conn.open) { resolve(null); return; }
    const id = 'r' + (++NET.pendingSeq);
    const pending = { resolve, kind, payload, session: NET.sessionId, seat: targetSeat };
    NET.pending.set(id, pending);
    NET.lastRequest = { id, kind, payload, seat: targetSeat };
    publishState(true);
    const ok = sendNetTo(targetSeat, {
      t: 'request', id, kind, seq: ++NET.seq,
      state: buildViewFor(targetSeat), payload,
    });
    if (!ok) {
      NET.pending.delete(id);
      resolve(null);
    }
  });
}

function broadcastLobby() {
  const guests = onlineGuestSeats().map(seat => ({ seat, name: onlineSeatName(seat) }));
  sendNet({
    t: 'lobby', room: NET.roomCode, hostName: NET.hostName,
    guestName: onlineSeatName(1), guestConnected: onlineGuestCount() > 0,
    onlineSeats: NET.onlineSeats, guests,
  });
}

function publishState(force = false) {
  if (!isOnlineHost() || !onlineGuestCount()) return;
  if (force) {
    if (NET.syncTimer) { clearTimeout(NET.syncTimer); NET.syncTimer = null; }
    sendStateNow();
    return;
  }
  if (NET.syncTimer) return;
  NET.syncTimer = setTimeout(() => { NET.syncTimer = null; sendStateNow(); }, 80);
}

function sendStateNow() {
  if (!isOnlineHost() || !onlineGuestCount()) return;
  const seq = ++NET.seq;
  onlineGuestSeats().forEach(seat => {
    sendNetTo(seat, { t: 'state', seq, state: buildViewFor(seat) });
  });
}

function cardView(c, idx, ownerSeat, viewerSeat) {
  if (!c) return null;
  if (ownerSeat !== viewerSeat) {
    return { id: 'hidden-' + ownerSeat + '-' + idx, hidden: true, red: false, name: '', type: '', sub: '', suit: '', point: '' };
  }
  return {
    id: c.id, name: c.name, type: c.type, sub: c.sub, suit: c.suit, point: c.point,
    red: !!c.red, range: c.range, effect: c.effect, horse: c.horse,
    _usedAs: c._usedAs || null, _converted: !!c._converted, _isFire: !!c._isFire,
  };
}

function buildViewFor(viewerSeat) {
  const players = G.players.map((p, idx) => {
    const seat = (p.seat != null) ? p.seat : idx;
    const own = seat === viewerSeat;
    const hand = p.hand.map((c, i) => cardView(c, i, seat, viewerSeat));
    const equip = p.equip.map((c, i) => cardView(c, i, seat, seat));
    const judgeArea = p.judgeArea.map((c, i) => cardView(c, i, seat, seat));
    const stars = p.stars.map((c, i) => cardView(c, i, seat, viewerSeat));
    const pv = {
      seat, actualSeat: seat, name: p.name, hero: p.hero, identity: p.identity,
      hp: p.hp, maxHp: p.maxHp, alive: !!p.alive,
      hand, handCount: p.hand.length, equip, judgeArea, stars,
      rage: p.rage || 0, yinMark: p.yinMark || 0, fog: !!p.fog,
      wsMarks: Object.assign({}, p.wsMarks || {}),
      isFlipped: !!p.isFlipped, dying: !!p.dying, deathResolved: !!p.deathResolved,
      isHuman: own, control: own ? 'local' : (p.control || 'remote'),
    };
    if (own) {
      pv.usedSha = p.usedSha || 0;
      pv.renDeGiven = p.renDeGiven || 0;
      pv.flags = Object.assign({}, p.flags || {});
    }
    return pv;
  });
  return {
    mode: G.mode, phase: G.phase, currentSeat: G.players[G.current] ? (G.players[G.current].seat != null ? G.players[G.current].seat : G.current) : 0,
    turnNo: G.turnNo || 0,
    seq: NET.seq, deckCount: G.deck.length, discardCount: G.discard.length,
    log: G.log.map(l => ({ id: l.id, msg: l.msg, cls: l.cls })),
    players, gameOver: !!G.gameOver, isAnimating: !!G.isAnimating,
    turnEnding: !!G.turnEnding, isDiscarding: !!G.isDiscarding,
    discardCountForDiscard: G.discardCount || 0,
  };
}

function applyView(view) {
  if (!isOnlineGuest() || !view) return;
  if (view.seq && view.seq <= NET.lastStateSeq) return;
  NET.lastStateSeq = view.seq || (NET.lastStateSeq + 1);
  const list = Array.isArray(view.players) ? view.players : [];
  const own = list.find(p => p && p.seat === NET.mySeat) || list[0];
  if (!own) return;
  NET.mySeat = own.seat != null ? own.seat : NET.mySeat;
  const others = list.filter(p => p && p !== own);
  const ordered = [own, ...others];
  const mk = (pv) => ({
    ...pv,
    isHuman: !!(pv && pv.seat === NET.mySeat),
    control: (pv && pv.seat === NET.mySeat) ? 'local' : 'remote',
  });
  G.mode = view.mode || 'duel';
  G.phase = view.phase || '准备';
  G.turnNo = view.turnNo || 0;
  G.gameOver = !!view.gameOver;
  G.isAnimating = !!view.isAnimating;
  G.turnEnding = !!view.turnEnding;
  G.isDiscarding = !!view.isDiscarding;
  G.discardCount = view.discardCountForDiscard || 0;
  G.selectedDiscardIdxs = [];
  G.hideIdentities = false;
  G.selectedIdentity = '混战';
  G.quit = false;
  G.humanDead = !own.alive;
  G.pendingExtraTurn = null;
  G.deck = new Array(Math.max(0, view.deckCount || 0)).fill(null).map((_, i) => ({ id: 'deck-view-' + i, hidden: true, red: false }));
  G.discard = new Array(Math.max(0, view.discardCount || 0)).fill(null).map((_, i) => ({ id: 'discard-view-' + i, hidden: true, red: false }));
  G.log = Array.isArray(view.log) ? view.log.map(l => ({ id: l.id, msg: l.msg, cls: l.cls })) : [];
  G.logId = G.log.reduce((m, l) => Math.max(m, l.id || 0), 0);
  G.players = ordered.map(mk);
  const currentPv = list.find(p => p && p.seat === view.currentSeat);
  G.current = currentPv ? ordered.indexOf(currentPv) : 0;
  if (G.current < 0 || G.current >= G.players.length) G.current = 0;
  G.actionState = freshActionState();
  G.selectedHeroForGame = null;
  G.modalOpen = false;
  G.awaitingResponse = false;
  G.modalCloser = null;
  G.responseCloser = null;
  NET.actionPending = false;
  renderAll();
}

function viewSeatToActual(viewSeat) {
  if (!isOnlineGuest()) return viewSeat;
  const p = G.players[viewSeat];
  return p && p.seat != null ? p.seat : viewSeat;
}
function actualSeatToView(actualSeat) {
  if (!isOnlineGuest()) return actualSeat;
  const i = G.players.findIndex(p => p && p.seat === actualSeat);
  return i >= 0 ? i : actualSeat;
}

function renderOnlineHeroList(pool, hint) {
  const list = $('heroSelectList');
  if (!list) return;
  G.selectedHeroForGame = null;
  if ($('btnConfirmHero')) $('btnConfirmHero').disabled = true;
  if ($('identitySelectContainer')) $('identitySelectContainer').style.display = 'none';
  if ($('selectSubheading')) $('selectSubheading').textContent = hint || '请选择你的武将';
  list.innerHTML = '';
  (pool || []).forEach(h => {
    const data = HEROES[h];
    if (!data) return;
    const k = KINGDOMS[data.kingdom] || KINGDOMS['群'];
    const div = document.createElement('div');
    div.className = 'hero-select-card';
    div.style.cssText = heroStyleVars(h);
    div.innerHTML = `
      <div class="h-avatar">${esc(heroPortraitChar(h))}</div>
      <div class="h-name">${esc(h)}</div>
      <div class="h-title">${esc(data.title)}</div>
      <div class="h-meta"><span class="kingdom-dot" style="background:${k.color}"></span>${data.kingdom} · ${data.gender === 'female' ? '女' : '男'}</div>
      <div class="h-meta" style="color:#e09090">❤ ${data.hp}</div>`;
    div.onclick = () => {
      sound('click');
      document.querySelectorAll('.hero-select-card').forEach(el => el.classList.remove('active'));
      div.classList.add('active');
      G.selectedHeroForGame = h;
      if ($('btnConfirmHero')) $('btnConfirmHero').disabled = false;
    };
    list.appendChild(div);
  });
}

function showOnlineDraft(pool, hint) {
  G.quit = false;
  G.gameOver = false;
  G.mode = NET.onlineSeats === 3 ? 'melee' : 'duel';
  G.players = [];
  G.log = [];
  G.selectedHeroForGame = null;
  G.selectedIdentity = '混战';
  G.hideIdentities = false;
  NET.actionPending = false;
  renderOnlineHeroList(pool, hint);
  navTo('screen-select');
}

function startOnlineDraftHost() {
  if (!isOnlineHost()) return;
  const required = Math.max(1, NET.onlineSeats - 1);
  if (onlineGuestCount() < required) {
    toast(`等待朋友加入后再开始（需要 ${required} 位朋友）`, true);
    return;
  }
  let pool = shuffle(Object.keys(HEROES)).slice(0, 5);
  if (typeof window.SGS_HERO_POOL_HOOK === "function") {
    try { pool = window.SGS_HERO_POOL_HOOK(pool, NET.onlineSeats === 3 ? 'melee' : 'duel') || pool; } catch (e) { console.error("[MOD] 武将候选池 hook 失败", e); }
  }
  NET.draftPool = pool;
  NET.hostPick = null;
  NET.guestPick = null;
  NET.guestPicks = {};
  showOnlineDraft(pool, '请选择你的武将');
}

function onDraftPick(hero, fromSeat) {
  if (!isOnlineHost()) return;
  const seat = Number(fromSeat) || 1;
  if (!NET.hostPick) { sendNetTo(seat, { t: 'event', kind: 'toast', payload: { msg: '房主尚未选将' } }); return; }
  if (!NET.draftPool.includes(hero) || hero === NET.hostPick ||
      Object.values(NET.guestPicks || {}).includes(hero)) {
    sendNetTo(seat, { t: 'event', kind: 'toast', payload: { msg: '选将无效，请重新选择' } });
    return;
  }
  NET.guestPicks[seat] = hero;
  if (seat === 1) NET.guestPick = hero;
  const picked = [NET.hostPick, ...Object.values(NET.guestPicks)];
  if (NET.onlineSeats === 3 && seat === 1 && !NET.guestPicks[2]) {
    const remaining = (NET.draftPool || []).filter(h => !picked.includes(h));
    if (!remaining.length) { toast('没有可选的剩余武将', true); return; }
    if (!onlineSeatConnected(2)) { toast('等待 2 号朋友加入', true); return; }
    sendNetTo(2, { t: 'draft_offer', pool: remaining, hint: '1 号朋友已选 · 请选择你的武将（2 号位）' });
    return;
  }
  const seats = [
    { seat: 0, hero: NET.hostPick, name: NET.hostName },
    { seat: 1, hero: NET.guestPicks[1], name: onlineSeatName(1) },
  ];
  if (NET.onlineSeats === 3) seats.push({ seat: 2, hero: NET.guestPicks[2], name: onlineSeatName(2) });
  const mode = NET.onlineSeats === 3 ? 'melee' : 'duel';
  const startMsg = {
    t: 'start', mode,
    hostName: NET.hostName,
    guestName: onlineSeatName(1),
    onlineSeats: NET.onlineSeats,
    seats,
  };
  onlineGuestSeats().forEach(s => {
    sendNetTo(s, Object.assign({}, startMsg, { mySeat: s }));
  });
  navTo('screen-game');
  initGame(mode, NET.hostPick, '混战', {
    heroes: seats.map(x => x.hero),
    names: seats.map(x => x.name),
    controls: seats.map(x => x.seat === 0 ? 'local' : 'remote'),
  });
}

function setOnlineSeats(n) {
  if (isOnline() && (G.players.length > 0 || (NET.draftPool || []).length > 0)) {
    toast('对局已经开始，不能再切换联机人数', true);
    return;
  }
  if (isOnlineHost() && n !== 3 && onlineGuestCount() > 1) {
    toast('已经有 2 位朋友加入，不能切回 2 人模式', true);
    return;
  }
  NET.onlineSeats = n === 3 ? 3 : 2;
  updateOnlineSeatUI();
  if (isOnlineHost()) broadcastLobby();
  updateLobbyUI(NET.role);
}
function updateOnlineSeatUI() {
  const pairs = [['onlineSeat2', 'onlineSeat3'], ['v13Seat2', 'v13Seat3']];
  for (const [twoId, threeId] of pairs) {
    const two = $(twoId), three = $(threeId);
    if (two) two.classList.toggle('on', NET.onlineSeats !== 3);
    if (three) three.classList.toggle('on', NET.onlineSeats === 3);
  }
  const tabs = $('onlineSeatTabs');
  if (tabs) tabs.style.display = isOnlineGuest() ? 'none' : '';
  const v13Tabs = $('v13SeatTabs');
  if (v13Tabs) v13Tabs.style.display = isOnlineGuest() ? 'none' : '';
}

function ensureThirdLobbySeat() {
  const seatsBox = document.querySelector('#screen-lobby .lobby-seats');
  if (!seatsBox) return null;
  let seat = $('lobbySeat3');
  if (!seat) {
    seat = document.createElement('div');
    seat.className = 'lobby-seat';
    seat.id = 'lobbySeat3';
    seat.innerHTML = '<div class="lobby-seat-role">玩家 3</div>'
      + '<div class="lobby-seat-name" id="lobbySeat3Name">等待加入…</div>'
      + '<div class="lobby-seat-status" id="lobbySeat3Status">未连接</div>';
    seatsBox.appendChild(seat);
  }
  return seat;
}

function updateLobbyUI(role = NET.role) {
  const rc = $('lobbyRoomCode');
  if (rc) rc.textContent = NET.roomCode || '------';
  if ($('lobbyTransportChip')) $('lobbyTransportChip').textContent = window.SGS_RELAY_MODE ? '固定联机站' : (NET.transport === 'ws' ? 'WebSocket 中转' : 'P2P 直连');
  if ($('lobbyNetInfo')) $('lobbyNetInfo').textContent = typeof netTransportSummary === 'function' ? netTransportSummary() : '';
  updateOnlineSeatUI();
  const threeSeat = ensureThirdLobbySeat();
  if (threeSeat) threeSeat.style.display = NET.onlineSeats === 3 ? '' : 'none';

  const hn = $('lobbyHostName');
  if (hn) hn.textContent = NET.hostName || '房主';
  const hs = $('lobbyHostStatus');
  if (hs) hs.textContent = NET.role === 'host' ? '已就绪' : (NET.connected ? '已连接' : '未连接');

  if (NET.role === 'host') {
    const rec1 = onlineSeatRecord(1), rec2 = onlineSeatRecord(2);
    const gn = $('lobbyGuestName');
    if (gn) gn.textContent = rec1 ? (rec1.name || '朋友 1') : '等待加入…';
    const gs = $('lobbyGuestStatus');
    if (gs) gs.textContent = rec1 ? '已连接' : '未连接';
    const n3 = $('lobbySeat3Name'), s3 = $('lobbySeat3Status');
    if (n3) n3.textContent = rec2 ? (rec2.name || '朋友 2') : '等待加入…';
    if (s3) s3.textContent = rec2 ? '已连接' : '未连接';
    const need = Math.max(1, NET.onlineSeats - 1);
    const ready = onlineGuestCount() >= need;
    const ls = $('lobbyStatus');
    if (ls) ls.textContent = ready
      ? `${onlineGuestCount() + 1} 人已就绪，可以开始选将。`
      : `等待朋友加入房间…（${onlineGuestCount()}/${NET.onlineSeats - 1}）`;
    const start = $('btnLobbyStart');
    if (start) { start.style.display = ''; start.disabled = !ready; }
    const startDraft = $('btnStartDraft');
    if (startDraft) startDraft.disabled = !ready;
  } else {
    const names = Array.isArray(NET.lobbyGuestNames) ? NET.lobbyGuestNames : [];
    const bySeat = {};
    names.forEach(x => { if (x && x.seat) bySeat[x.seat] = x.name; });
    const gn = $('lobbyGuestName');
    if (gn) gn.textContent = NET.mySeat === 1 ? '你' : (bySeat[1] || '朋友 1');
    const gs = $('lobbyGuestStatus');
    if (gs) gs.textContent = NET.mySeat === 1 ? '已连接' : (bySeat[1] ? '已连接' : '未连接');
    const n3 = $('lobbySeat3Name'), s3 = $('lobbySeat3Status');
    if (n3) n3.textContent = NET.mySeat === 2 ? '你' : (bySeat[2] || '等待加入…');
    if (s3) s3.textContent = NET.mySeat === 2 ? '已连接' : (bySeat[2] ? '已连接' : '未连接');
    const ls = $('lobbyStatus');
    if (ls) ls.textContent = NET.connected ? '已连接房主，等待房主开始…' : '正在连接房主…';
    const start = $('btnLobbyStart');
    if (start) start.style.display = 'none';
    const ready = $('btnLobbyReady');
    if (ready) { ready.style.display = ''; ready.disabled = true; }
  }
  if ($('guestNetStatus')) {
    $('guestNetStatus').textContent = NET.role === 'guest'
      ? (NET.connected ? '已连接，等待房主开始…' : '尚未连接')
      : $('guestNetStatus').textContent;
  }
}

function copyText(text) {
  const value = String(text || '');
  if (!value) return;
  const done = () => toast('已复制');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(value).then(done).catch(() => fallbackCopy(value, done));
  } else {
    fallbackCopy(value, done);
  }
}
function fallbackCopy(value, done) {
  try {
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    done();
  } catch (e) { toast('复制失败，请手动选择房间码', true); }
}
function copyRoomCode() {
  if (!NET.roomCode) { toast('还没有房间码', true); return; }
  copyText(NET.roomCode);
}
function copyInviteLink() {
  if (!NET.roomCode) { toast('还没有房间码', true); return; }
  const shortLink = (base) => String(base || '').replace(/\/+$/, '') + '/?autjoin=' + encodeURIComponent(NET.roomCode);
  // 固定联机站：本页就是固定公网入口，邀请链接始终是当前站点的 ?autjoin= 短链接。
  if (window.SGS_RELAY_MODE) { copyText(shortLink(location.origin)); return; }
  // 桌面版房主：绝不生成 127.0.0.1 / desktop_token / #room 旧链接；优先公网，其次局域网。
  const ds = window.SGS_DESKTOP;
  if (ds && ds.token) {
    const base = ds.publicBase || ((Array.isArray(ds.lanUrls) && ds.lanUrls[0]) || '');
    if (base) { copyText(shortLink(base)); return; }
    toast('还没有可用的邀请链接，请先点「创建公网房间（异地）」或「创建局域网房间（同 Wi-Fi）」', true);
    return;
  }
  // 网页版/朋友端的中转模式：统一使用 ?autjoin= 短链接（链接里带房间码，直接可异地打开）。
  // P2P 直连仍需 #room 携带 transport/ice 参数，保留旧格式。
  const host = location.hostname;
  const loopback = host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]';
  if (NET.transport !== 'peer' && (location.protocol === 'http:' || location.protocol === 'https:') && !loopback) {
    copyText(shortLink(location.origin));
    return;
  }
  const base = location.href.split('#')[0];
  let link = base + '#room=' + NET.roomCode;
  if (NET.transport === 'ws') {
    link += '&transport=ws';
    const server = (typeof getRelayServerUrl === 'function') ? getRelayServerUrl() : '';
    if (server) link += '&server=' + encodeURIComponent(server);
    copyText(link);
    if (location.protocol === 'file:') {
      toast('本地文件也能玩：朋友打开同一 HTML 后输入房间码和服务器地址即可。', true);
    }
    return;
  }
  const custom = NET_ICE.iceServers;
  if (iceHasTurn(custom)) {
    const encoded = encodeIceConfig(custom);
    if (encoded) link += '&ice=' + encodeURIComponent(encoded);
  }
  copyText(link);
  if (location.protocol === 'file:') {
    toast('本地文件链接不能异地打开；请把 HTML 发给朋友并输入房间码。', true);
  }
}

function handlePeerError(err, side, retry = 0) {
  const type = err && err.type ? err.type : 'error';
  const detail = err && err.message ? err.message : String(err || type);
  if (side === 'host' && type === 'unavailable-id' && retry < 3) {
    setOnlineError('房间码冲突，正在重新生成…');
    try { if (NET.peer) NET.peer.destroy(); } catch (e) {}
    NET.peer = null;
    NET.role = 'offline'; NET.online = false;
    setTimeout(() => createRoom(retry + 1), 350);
    return;
  }
  if (side === 'guest' && type === 'peer-unavailable') {
    setOnlineError('房间不存在，或房主已经离线。');
    netShowOverlay('无法加入房间', '房间不存在，或房主已经离线。请确认房间码和房主页面。', true);
  } else if (type === 'network' || type === 'server-error') {
    setOnlineError('PeerJS 信令服务器连接失败：' + detail);
    netShowOverlay('信令连接失败', '请检查网络后重试。部分网络需要 TURN 中继。', true);
  } else if (type === 'webrtc') {
    setOnlineError('WebRTC 直连失败：' + detail + ' 请点击“TURN 网络设置”配置中继。');
    netShowOverlay('P2P 连接失败', '双方网络可能限制直连。请点击“TURN 网络设置”粘贴 Metered 免费 TURN 或自己的 coturn 配置，然后重新创建/加入房间。', true);
  } else {
    setOnlineError('联机错误：' + detail);
    netShowOverlay('联机错误', detail, true);
  }
  setNetChip(side === 'host' ? '联机错误' : '连接失败', 'warn');
}

function hostSeatLeft(seat) {
  seat = Number(seat) || 1;
  removeGuestSeat(seat);
  for (const [id, rec] of Array.from(NET.pending.entries())) {
    if (rec && rec.seat === seat) {
      NET.pending.delete(id);
      try { rec.resolve(null); } catch (e) { /* 忽略 */ }
    }
  }
  setNetChip(`${onlineGuestCount()}/2 位朋友已连接`, 'warn');
  updateLobbyUI('host');
  if (G.players.length && !G.gameOver) {
    toast(`座位 ${seat} 的玩家已断开，本局结束`, true);
    netShowOverlay('有玩家断开', `座位 ${seat} 的玩家已断开；房主可返回主页重新开房。`, false);
    G.quit = true;
    G.isAnimating = false;
    G.turnEnding = false;
  }
}

function hostGuestClosed() {
  NET.guestSeats.clear();
  NET.guestConnected = false;
  NET.connected = false;
  rejectAllPending(null);
  setNetChip('朋友掉线', 'warn');
  updateLobbyUI('host');
  netShowOverlay('联机已断开', '房主与朋友的连接已断开，请返回主页重新开房。', false);
  if (G.players.length && !G.gameOver) {
    G.quit = true;
    G.isAnimating = false;
    G.turnEnding = false;
  }
}

function guestConnectionClosed() {
  NET.connected = false;
  setNetChip('房主已断开', 'warn');
  netShowOverlay('房主已断开', '房主浏览器是唯一权威，房主离开后对局无法继续。', true);
  if (G.players.length && !G.gameOver) {
    G.quit = true;
    G.gameOver = true;
  }
}

function retryOnlineConnection() {
  netHideOverlay();
  if (isOnlineGuest() && NET.roomCode) {
    if (NET.transport === 'ws') {
      const code = NET.roomCode;
      if (typeof closeRelaySocket === 'function') closeRelaySocket();
      NET.role = 'offline'; NET.online = false;
      setTimeout(() => joinRoomWs(code), 120);
      return;
    }
    try { if (NET.peer) NET.peer.destroy(); } catch (e) {}
    NET.role = 'offline'; NET.online = false;
    setTimeout(() => joinRoom(NET.roomCode), 100);
  } else if (isOnlineHost() && NET.transport === 'ws') {
    const code = NET.roomCode;
    if (typeof closeRelaySocket === 'function') closeRelaySocket();
    NET.role = 'offline'; NET.online = false;
    setTimeout(() => createRoomWs(code), 120);
  } else {
    setNetChip('单机');
  }
}

function resetNetState() {
  try { if (typeof closeRelaySocket === 'function') closeRelaySocket(); } catch (e) {}
  try { if (NET.conn && NET.conn.close) NET.conn.close(); } catch (e) {}
  try { if (NET.peer) NET.peer.destroy(); } catch (e) {}
  NET.role = 'offline';
  NET.online = false;
  NET.peer = null;
  NET.conn = null;
  NET.connected = false;
  NET.guestConnected = false;
  NET.guestSeats.clear();
  NET.guestPicks = {};
  NET.lobbyGuestNames = [];
  NET.guestName = '朋友';
  NET.onlineSeats = 2;
  rejectAllPending(null);
  NET.currentRequest = null;
  NET.lastDiscardRequest = null;
  NET.actionPending = false;
  NET.lastRequest = null;
  NET.seq = 0;
  NET.lastStateSeq = 0;
  NET.draftPool = [];
  NET.hostPick = null;
  NET.guestPick = null;
  NET.roomCode = '';
  if (NET.syncTimer) { clearTimeout(NET.syncTimer); NET.syncTimer = null; }
  netHideOverlay();
  setNetChip('单机');
}

function leaveOnline(dest = 'home') {
  try { if (NET.conn && NET.conn.open) sendNet({ t: 'bye' }); } catch (e) {}
  G.quit = true;
  G.gameOver = true;
  G.isAnimating = false;
  G.turnEnding = false;
  G.isDiscarding = false;
  G.actionState = freshActionState();
  closeAllOverlays();
  resetNetState();
  if (dest === 'online') navTo('screen-online');
  else navTo('screen-home');
}

function handleRemoteEvent(msg) {
  const kind = msg.kind;
  const payload = msg.payload || {};
  if (kind === 'audio_cue') {
    // 带 target 的是“只给某个座位”的私有音效；即使服务器误发，其他座位也直接忽略
    const target = payload.target;
    if (target === undefined || target === null || Number(target) === Number(NET.mySeat)) {
      if (typeof playSfxFile === 'function') playSfxFile(payload.src, { volume: payload.volume, rate: payload.rate, stopAt: payload.stopAt });
    }
    return;
  }
  if (kind === 'gameover') {
    showRemoteGameOver(payload);
    return;
  }
  if (kind === 'invalid') {
    NET.actionPending = false;
    toast(payload.msg || '操作无效', true);
    if (NET.currentRequest && NET.currentRequest.kind === 'play') renderAll();
    return;
  }
  if (kind === 'toast') {
    toast(payload.msg || '', !!payload.warn);
    return;
  }
  if (kind === 'host_left' || kind === 'opponent_left') {
    netShowOverlay('联机结束', payload.msg || '对方已离开对局。', false);
    return;
  }
  if (kind === 'rematch_lobby') {
    const overlay = $('gameOverOverlay');
    if (overlay) overlay.classList.remove('show');
    G.gameOver = false;
    G.quit = false;
    G.players = [];
    G.log = [];
    G.actionState = freshActionState();
    closeAllOverlays();
    navTo('screen-lobby');
    updateLobbyUI('guest');
    toast('房主回到了大厅，等待重新开始。');
  }
}

function handleRemoteRequest(msg) {
  if (!isOnlineGuest()) return;
  NET.currentRequest = { id: msg.id, kind: msg.kind, payload: msg.payload || {}, state: msg.state || null };
  if (msg.kind === 'discard') NET.lastDiscardRequest = { id: msg.id, kind: 'discard' };
  NET.actionPending = false;
  if (msg.state) applyView(msg.state);
  if (msg.kind === 'play') {
    updateHintAndButtons();
    return;
  }
  if (msg.kind === 'discard') {
    G.isDiscarding = true;
    G.discardCount = Number(msg.payload && msg.payload.count) || 0;
    G.selectedDiscardIdxs = [];
    renderAll();
    updateHintAndButtons();
    return;
  }
  if (msg.kind === 'axe') { guestAxe(msg); return; }
  if (msg.kind === 'respond' || msg.kind === 'dying' || msg.kind === 'wuxie') {
    const payload = msg.payload || {};
    const id = msg.id;
    openRespondPanel(payload.info || '', payload.subtitle || '', payload.buttons || []).then(choice => {
      if (NET.currentRequest && NET.currentRequest.id === id) {
        sendReply(id, choice);
      }
    });
    return;
  }
  if (msg.kind === 'guanxing') { guestGuanxing(msg); return; }
  if (msg.kind === 'qixing') { guestQixing(msg); return; }
  if (msg.kind === 'dawu') { guestDawu(msg); return; }
  if (msg.kind === 'wugu') { guestWugu(msg); return; }
  if (msg.kind === 'zone') { guestZone(msg); return; }
  if (msg.kind === 'kafka') { guestKafka(msg); return; }
  if (msg.kind === 'rebound') { guestRebound(msg); return; }
  if (msg.kind === 'ganglie') { guestGanglie(msg); return; }
  toast('收到联机请求：' + msg.kind);
}

function guestReplyModal(msg, opts) {
  const id = msg.id;
  openModal(opts).then(value => {
    if (NET.currentRequest && NET.currentRequest.id === id) sendReply(id, value);
  });
}

function guestGuanxing(msg) {
  const payload = msg.payload || {};
  const cards = Array.isArray(payload.cards) ? payload.cards : [];
  const id = msg.id;
  const body = `<div class="dim" style="margin-bottom:8px">点击切换置于牌堆顶/底；置顶牌按从左到右顺序先摸到。</div>
    <div class="modal-scroll"><div class="choose-grid" id="v11gx"></div></div>`;
  openModal({
    title: '观星', subtitle: `观看牌堆顶 ${cards.length} 张`, wide: true, body,
    build: (content, close) => {
      const flags = cards.map(() => true);
      const grid = content.querySelector('#v11gx');
      const render = () => {
        grid.innerHTML = cards.map((c, i) => `<div class="choose-card ${flags[i] ? 'on' : ''}" data-i="${i}">
          <div class="cc-name">${esc(c.name)}</div>
          <div class="cc-meta">${esc(c.suit)}${esc(c.point)} · ${flags[i] ? '牌堆顶' : '牌堆底'}</div>
        </div>`).join('');
        grid.querySelectorAll('.choose-card').forEach(el => {
          el.onclick = () => { flags[Number(el.dataset.i)] = !flags[Number(el.dataset.i)]; sound('click'); render(); };
        });
      };
      render();
      const actions = content.querySelector('.modal-actions');
      const allTop = document.createElement('button');
      allTop.className = 'btn ghost'; allTop.textContent = '全部置顶';
      allTop.onclick = () => { flags.fill(true); render(); };
      const allBottom = document.createElement('button');
      allBottom.className = 'btn ghost'; allBottom.textContent = '全部置底';
      allBottom.onclick = () => { flags.fill(false); render(); };
      const confirm = document.createElement('button');
      confirm.className = 'btn primary'; confirm.textContent = '确认排列';
      confirm.onclick = () => {
        const topIds = cards.filter((c, i) => flags[i]).map(c => c.id);
        const bottomIds = cards.filter((c, i) => !flags[i]).map(c => c.id);
        close({ topIds, bottomIds });
      };
      actions.appendChild(allTop); actions.appendChild(allBottom); actions.appendChild(confirm);
      if (NET.currentRequest && NET.currentRequest.id === id) { /* id captured */ }
    },
  }).then(value => {
    if (NET.currentRequest && NET.currentRequest.id === id) sendReply(id, value);
  });
}

function guestQixing(msg) {
  const payload = msg.payload || {};
  const stars = Array.isArray(payload.stars) ? payload.stars : [];
  const hand = Array.isArray(payload.hand) ? payload.hand : [];
  const maxSwap = Math.min(Number(payload.maxSwap) || hand.length, hand.length, stars.length);
  const id = msg.id;
  const body = `<div class="dim" style="margin-bottom:8px">当前星区 ${stars.length} 枚。点击手牌选择交换，最多 ${maxSwap} 张。</div>
    <div class="dim" style="margin-bottom:5px">星区：</div>
    <div class="modal-scroll"><div class="choose-grid">${stars.map(s => `<div class="preview-card"><div class="mini-card"><span class="mc-name">${esc(s.name)}</span></div><div><div style="font-size:11px">${esc(s.suit)}${esc(s.point)} ${esc(s.name)}</div><div class="dim">星</div></div></div>`).join('')}</div></div>
    <div class="dim" style="margin:8px 0 5px">手牌：</div>
    <div class="modal-scroll"><div class="choose-grid" id="v11qx">${hand.map((c, i) => `<div class="choose-card" data-i="${i}"><div class="cc-name">${esc(c.name)}</div><div class="cc-meta">${esc(c.suit)}${esc(c.point)} · ${esc(c.type)}</div></div>`).join('')}</div></div>`;
  openModal({
    title: '七星', subtitle: '选择要放入星区的手牌', wide: true, body,
    build: (content, close) => {
      const sel = new Set();
      const grid = content.querySelector('#v11qx');
      const actions = content.querySelector('.modal-actions');
      const count = document.createElement('div');
      count.className = 'dim'; count.style.marginTop = '8px';
      content.querySelector('.modal-body').appendChild(count);
      const render = () => {
        grid.querySelectorAll('.choose-card').forEach(el => el.classList.toggle('on', sel.has(Number(el.dataset.i))));
        count.textContent = `已选 ${sel.size} 张`;
        confirm.disabled = sel.size === 0;
      };
      const confirm = document.createElement('button');
      confirm.className = 'btn primary'; confirm.textContent = '交换'; confirm.disabled = true;
      confirm.onclick = () => {
        if (!sel.size) return;
        close({ handCardIds: [...sel].map(i => hand[i] && hand[i].id).filter(Boolean) });
      };
      const skip = document.createElement('button');
      skip.className = 'btn ghost'; skip.textContent = '不交换';
      skip.onclick = () => close(null);
      grid.querySelectorAll('.choose-card').forEach(el => {
        el.onclick = () => {
          const i = Number(el.dataset.i);
          if (sel.has(i)) sel.delete(i);
          else if (sel.size < maxSwap) sel.add(i);
          else { toast(`最多交换 ${maxSwap} 张`, true); return; }
          sound('click'); render();
        };
      });
      actions.appendChild(skip); actions.appendChild(confirm);
      render();
    },
  }).then(value => {
    if (NET.currentRequest && NET.currentRequest.id === id) sendReply(id, value);
  });
}

function guestDawu(msg) {
  const payload = msg.payload || {};
  const alive = Array.isArray(payload.alive) ? payload.alive : [];
  const max = Number(payload.max) || 0;
  const id = msg.id;
  const body = `<div class="dim" style="margin-bottom:8px">当前星区 ${max} 枚。选择等量角色获得大雾。</div>
    <div class="choose-grid" id="v11dw">${alive.map((q, i) => `<div class="choose-card" data-i="${i}"><div class="cc-name">${esc(q.name)}</div><div class="cc-meta">${esc(q.hero)} · ${q.hp}/${q.maxHp}</div></div>`).join('')}</div>`;
  openModal({
    title: '大雾', subtitle: '选择获得大雾的角色', wide: true, body,
    build: (content, close) => {
      const sel = new Set();
      const grid = content.querySelector('#v11dw');
      const actions = content.querySelector('.modal-actions');
      const count = document.createElement('div');
      count.className = 'dim'; count.style.marginTop = '8px';
      content.querySelector('.modal-body').appendChild(count);
      const confirm = document.createElement('button');
      confirm.className = 'btn primary'; confirm.textContent = '发动大雾'; confirm.disabled = true;
      const skip = document.createElement('button');
      skip.className = 'btn ghost'; skip.textContent = '不发动';
      skip.onclick = () => close(null);
      const render = () => {
        grid.querySelectorAll('.choose-card').forEach(el => el.classList.toggle('on', sel.has(Number(el.dataset.i))));
        count.textContent = `已选 ${sel.size} 名角色（消耗 ${sel.size} 枚星）`;
        confirm.disabled = sel.size === 0;
      };
      grid.querySelectorAll('.choose-card').forEach(el => {
        el.onclick = () => {
          const i = Number(el.dataset.i);
          if (sel.has(i)) sel.delete(i);
          else if (sel.size >= max) { toast('「星」不足', true); return; }
          else sel.add(i);
          sound('click'); render();
        };
      });
      confirm.onclick = () => close({ seats: [...sel].map(i => alive[i] && alive[i].seat).filter(x => x != null) });
      actions.appendChild(skip); actions.appendChild(confirm);
      render();
    },
  }).then(value => {
    if (NET.currentRequest && NET.currentRequest.id === id) sendReply(id, value);
  });
}

function guestWugu(msg) {
  const payload = msg.payload || {};
  const pool = Array.isArray(payload.pool) ? payload.pool : [];
  const id = msg.id;
  const body = `<div class="modal-scroll"><div class="choose-grid" id="v11wg">${pool.map((c, i) => `<div class="choose-card" data-i="${i}"><div class="cc-name">${esc(c.name)}</div><div class="cc-meta">${esc(c.suit)}${esc(c.point)} · ${esc(c.type)}</div></div>`).join('')}</div></div>`;
  openModal({
    title: '五谷丰登', subtitle: '选择一张牌获得', wide: true, body,
    build: (content, close) => {
      content.querySelectorAll('#v11wg .choose-card').forEach(el => {
        el.onclick = () => { sound('click'); close({ value: pool[Number(el.dataset.i)] && pool[Number(el.dataset.i)].id }); };
      });
    },
  }).then(value => {
    if (NET.currentRequest && NET.currentRequest.id === id) sendReply(id, value);
  });
}

function guestZone(msg) {
  const payload = msg.payload || {};
  const entries = Array.isArray(payload.entries) ? payload.entries : [];
  const id = msg.id;
  const noCancel = !!payload.noCancel;
  const groups = [
    { key: 'self', title: '你的牌 · 手牌 / 装备区' },
    { key: 'open', title: '明牌 · 装备 / 判定区' },
    { key: 'hand', title: '手牌 · 暗牌' },
  ];
  let gridHtml = '';
  if (entries.some(x => x && x.group)) {
    for (const g of groups) {
      const items = entries.map((x, i) => ({ x, i })).filter(o => o.x && (o.x.group || 'open') === g.key);
      if (!items.length) continue;
      gridHtml += `<div class="pick-group-title">${g.title}</div>`
        + '<div class="choose-grid">' + items.map(o =>
          `<div class="choose-card" data-i="${o.i}"><div class="cc-name">${esc(o.x.label)}</div><div class="cc-meta">${esc(o.x.meta)}</div></div>`
        ).join('') + '</div>';
    }
  } else {
    gridHtml = '<div class="choose-grid">' + entries.map((x, i) =>
      `<div class="choose-card" data-i="${i}"><div class="cc-name">${esc(x.label)}</div><div class="cc-meta">${esc(x.meta)}</div></div>`
    ).join('') + '</div>';
  }
  const body = `<div class="dim" style="margin-bottom:8px">${esc(payload.hint || '手牌为暗牌；装备区和判定区为明牌。')}</div>
    <div class="modal-scroll">${gridHtml}</div>`;
  openModal({
    title: payload.title || '选择一张牌', subtitle: payload.subtitle || '', wide: true,
    closable: !noCancel, body,
    build: (content, close) => {
      content.querySelectorAll('.choose-card').forEach(el => {
        el.onclick = () => { sound('click'); close({ value: Number(el.dataset.i) }); };
      });
      if (!noCancel) {
        const actions = content.querySelector('.modal-actions');
        const cancel = document.createElement('button');
        cancel.className = 'btn ghost'; cancel.textContent = '取消';
        cancel.onclick = () => close(null);
        actions.appendChild(cancel);
      }
    },
  }).then(value => {
    if (NET.currentRequest && NET.currentRequest.id === id) sendReply(id, value);
  });
}

function guestKafka(msg) {
  const p = msg.payload || {};
  guestReplyModal(msg, {
    title: '悲剧尽头的颤音',
    subtitle: `卡芙卡 · ${p.targetName || '目标'} 拥有 ${p.marks || 0} 枚「颤音」`,
    body: `<p>回合开始前，你可以令其：</p><p class="dim">1. 弃置2枚「颤音」，跳过此回合；<br>2. 进行X次判定，结算后失去N点体力。</p>`,
    buttons: [
      { text: '① 弃2枚颤音，跳过回合', value: 'skip', cls: 'primary', disabled: (p.marks || 0) < 2 },
      { text: `② 令其进行 ${p.marks || 0} 次判定`, value: 'judge' },
      { text: '不发动', value: 'no', cls: 'ghost' },
    ],
  });
}

function guestRebound(msg) {
  const p = msg.payload || {};
  guestReplyModal(msg, {
    title: '反弹', subtitle: `成功响应了 ${p.endedName || '对方'} 的牌`,
    body: '<p>请选择反弹效果：</p>',
    buttons: [
      { text: '① 立即开始额外回合', value: '1', cls: 'primary' },
      { text: '② 令其使用【决斗】', value: '2' },
    ],
  });
}

function guestGanglie(msg) {
  const p = msg.payload || {};
  const buttons = [];
  if (p.canDiscard) buttons.push({ text: '弃置两张手牌', value: 'discard', cls: 'primary' });
  buttons.push({ text: '受到1点伤害', value: 'damage' });
  guestReplyModal(msg, {
    title: '刚烈', subtitle: '夏侯惇的伤害来源选择一项',
    body: '<p>请选择刚烈的效果：</p>', buttons,
  });
}

function sendReply(id, value) {
  if (!id) return;
  sendNet({ t: 'reply', id, ok: true, value });
  if (NET.currentRequest && NET.currentRequest.id === id) NET.currentRequest = null;
}

