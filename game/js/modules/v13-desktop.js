/* ============================================================
   V13 桌面版 · 游戏内一键异地联机
   ------------------------------------------------------------
   Game.exe 会自动启动本地服务器并生成 desktop_token；
   本模块只在带 token 的房主页面显示控制台。
   朋友通过公网邀请链接（?autjoin=房间码）进入，不会显示本控制台。
   ============================================================ */
(function () {
  const TOKEN_KEY = 'sgs13_desktop_token';
  const params = new URLSearchParams(location.search || '');
  let token = params.get('desktop_token') || params.get('token') || '';
  if (!token) {
    try { token = sessionStorage.getItem(TOKEN_KEY) || ''; } catch (e) { /* 忽略 */ }
  }
  if (token) {
    try { sessionStorage.setItem(TOKEN_KEY, token); } catch (e) { /* 忽略 */ }
  }
  const isDesktop = !!token;
  const state = {
    desktop: isDesktop,
    token,
    publicBase: '',
    tunnelType: '',
    lanUrls: [],
    starting: false,
    lastError: '',
  };
  window.SGS_DESKTOP = state;

  function setPanelStatus(text, cls) {
    const el = document.getElementById('v13TunnelStatus');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'v13-status' + (cls ? ' ' + cls : '');
  }
  function setBusy(busy) {
    const hostBtn = document.getElementById('v13HostBtn');
    const lanBtn = document.getElementById('v13LanBtn');
    const stopBtn = document.getElementById('v13StopBtn');
    if (hostBtn) { hostBtn.disabled = busy || !!state.publicBase; hostBtn.textContent = busy ? '正在启动…' : '创建公网房间（异地）'; }
    if (lanBtn) { lanBtn.disabled = busy; lanBtn.textContent = busy ? '请稍候…' : '创建局域网房间（同 Wi-Fi）'; }
    if (stopBtn) stopBtn.disabled = busy;
  }

  async function api(action, opts) {
    opts = opts || {};
    const controller = new AbortController();
    const timer = setTimeout(function () { controller.abort(); }, opts.timeout || 150000);
    try {
      const res = await fetch('/api/desktop/' + action, {
        method: opts.method || 'GET',
        headers: { 'x-desktop-token': token },
        signal: controller.signal,
      });
      let data = null;
      try { data = await res.json(); } catch (e) { data = { ok: false, error: '服务器返回了非法内容' }; }
      if (!res.ok) {
        throw new Error(data && data.error ? data.error : ('HTTP ' + res.status));
      }
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  function inviteUrl(base) {
    if (!NET.roomCode) return '';
    return String(base || location.origin).replace(/\/+$/, '') + '/?autjoin=' + encodeURIComponent(NET.roomCode);
  }

  function lanBase() {
    return (state.lanUrls && state.lanUrls.length) ? state.lanUrls[0] : '';
  }

  function renderPanel() {
    const box = document.getElementById('v13LinkBox');
    const codeEl = document.getElementById('v13RoomCode');
    const copyBtn = document.getElementById('v13CopyBtn');
    const lanBtn = document.getElementById('v13CopyLanBtn');
    const stopBtn = document.getElementById('v13StopBtn');
    const createLanBtn = document.getElementById('v13LanBtn');
    const createPubBtn = document.getElementById('v13HostBtn');
    if (!box) return;
    const hasRoom = !!(NET && NET.roomCode && NET.role === 'host');
    const hasTunnel = !!state.publicBase;
    const lan = lanBase();
    if (codeEl) codeEl.textContent = hasRoom ? NET.roomCode : '尚未创建';
    if (copyBtn) { copyBtn.hidden = !(hasRoom && hasTunnel); copyBtn.disabled = !(hasRoom && hasTunnel); }
    if (lanBtn) { lanBtn.hidden = !(hasRoom && lan); lanBtn.disabled = !(hasRoom && lan); }
    if (stopBtn) stopBtn.hidden = !hasTunnel;
    if (createLanBtn) createLanBtn.hidden = hasRoom;
    if (createPubBtn) {
      createPubBtn.textContent = (hasRoom && hasTunnel) ? '公网已开启'
        : (hasTunnel ? '创建房间（使用已开启公网）' : (hasRoom ? '开启公网（异地）' : '创建公网房间（异地）'));
      createPubBtn.disabled = !!(hasRoom && hasTunnel);
    }
    if (!hasRoom) {
      box.textContent = '点「创建局域网房间（同 Wi-Fi）」或「创建公网房间（异地）」后，这里会出现对应邀请链接。';
    } else if (hasTunnel) {
      box.textContent = '公网邀请链接（异地）：' + inviteUrl(state.publicBase);
    } else if (lan) {
      box.textContent = '局域网邀请链接（仅同一 Wi-Fi）：' + inviteUrl(lan);
    } else {
      box.textContent = '还没有可用的邀请链接：请点「创建公网房间（异地）」；局域网地址未检测到，可检查网络后重新创建。';
    }
  }

  async function refreshState() {
    try {
      const data = await api('state', { timeout: 12000 });
      state.publicBase = data.publicUrl || '';
      state.lanUrls = data.lanUrls || [];
      state.tunnelType = (data.tunnel && data.tunnel.type) || '';
      if (data.tunnel && data.tunnel.running) {
        setPanelStatus('公网已开启' + (state.tunnelType === 'serveo' ? '（备用通道 Serveo）' : state.tunnelType === 'cloudflared-named' ? '（固定 Cloudflare 隧道）' : '（Cloudflare）'), 'ok');
      } else if (data.tunnel && data.tunnel.error) {
        const hasRoom = !!(NET && NET.roomCode && NET.role === 'host');
        setPanelStatus(hasRoom ? '公网未开启；局域网房间仍可使用。' : ('公网未开启：' + data.tunnel.error), 'error');
      } else if (NET && NET.roomCode && NET.role === 'host') {
        setPanelStatus('局域网房间已创建，等待同 Wi-Fi 朋友加入。', 'ok');
      } else {
        setPanelStatus('选择局域网或公网房间后开始。', '');
      }
      renderPanel();
    } catch (err) {
      setPanelStatus('无法连接本地服务器：' + err.message, 'error');
    }
  }

  function sleepMs(ms) { return new Promise(r => setTimeout(r, ms)); }

  async function ensureHostRoom() {
    if (isOnline() && NET.role === 'guest') throw new Error('你正在朋友房间里，不能同时开房');
    if (isOnline() && NET.role === 'host' && NET.roomCode) return NET.roomCode;
    if (typeof initNetTransportUI === 'function') initNetTransportUI();
    NET.transport = 'ws';
    if (typeof updateNetTransportUI === 'function') updateNetTransportUI();
    const room = (typeof randomRoomCode === 'function')
      ? randomRoomCode()
      : String(Math.floor(100000 + Math.random() * 900000));
    createRoomWs(room);
    await sleepMs(700);
    if (!NET.roomCode || NET.role !== 'host') throw new Error('房间创建失败，请稍后再试');
    return NET.roomCode;
  }

  async function startLanHost() {
    if (state.starting) return;
    if (typeof isOnline === 'function' && isOnline() && NET.role === 'guest') {
      toast('你正在朋友房间里，不能同时开房', true);
      return;
    }
    if (isOnline() && NET.role === 'host' && NET.roomCode) { renderPanel(); return; }
    state.starting = true;
    setBusy(true);
    setPanelStatus('正在创建局域网房间…', 'warn');
    try {
      if (!state.lanUrls.length) {
        try { await refreshState(); } catch (e) { /* 忽略 */ }
      }
      await ensureHostRoom();
      if (!state.publicBase) state.tunnelType = '';
      setPanelStatus('局域网房间已创建。让同 Wi-Fi 的朋友打开局域网链接加入。', 'ok');
      renderPanel();
      setTimeout(renderPanel, 600);
    } catch (err) {
      state.lastError = err && err.message ? err.message : String(err);
      setPanelStatus('局域网房间创建失败：' + state.lastError, 'error');
      toast('局域网房间创建失败：' + state.lastError, true);
    } finally {
      state.starting = false;
      setBusy(false);
      renderPanel();
    }
  }

  async function startPublicHost() {
    if (state.starting) return;
    if (typeof isOnline === 'function' && isOnline() && NET.role !== 'host') {
      toast('你正在朋友房间里，不能同时开房', true);
      return;
    }
    state.starting = true;
    setBusy(true);
    setPanelStatus('正在创建房间并启动公网隧道…第一次可能需要 10~60 秒（Cloudflare 不可用时会自动切 Serveo）', 'warn');
    try {
      // 先把房间建起来：即使公网隧道失败，同一 Wi-Fi 也还能继续用局域网链接。
      await ensureHostRoom();
      renderPanel();
      let url = state.publicBase;
      if (!url) {
        const result = await api('tunnel/start', { method: 'POST', timeout: 150000 });
        if (!result || !result.ok) throw new Error((result && result.error) || '公网隧道启动失败');
        url = result.url;
        state.tunnelType = result.type || '';
        state.publicBase = url || '';
      }
      if (!url) throw new Error('服务器没有返回公网地址');
      setPanelStatus('公网已开启，等待朋友加入…', 'ok');
      if (state.tunnelType === 'serveo') {
        setPanelStatus('Cloudflare 不可用，已自动改用备用通道 Serveo；首次打开公网链接若出现提示页，点“继续”即可，等待朋友加入…', 'ok');
      } else if (state.tunnelType === 'cloudflared-named') {
        setPanelStatus('固定 Cloudflare 隧道已开启，等待朋友加入…', 'ok');
      }
      renderPanel();
      setTimeout(renderPanel, 800);
    } catch (err) {
      state.lastError = err && err.message ? err.message : String(err);
      const hasRoom = !!(NET && NET.roomCode && NET.role === 'host');
      setPanelStatus(hasRoom
        ? '公网启动失败，但局域网房间已创建，可复制局域网链接继续。' + '\n' + state.lastError
        : '启动失败：' + state.lastError, 'error');
      toast(hasRoom ? '公网隧道失败，已保留局域网房间，可复制局域网链接' : ('公网联机启动失败：' + state.lastError), true);
      renderPanel();
    } finally {
      state.starting = false;
      setBusy(false);
      renderPanel();
    }
  }

  async function stopPublicTunnel() {
    if (state.starting) return;
    state.starting = true;
    setBusy(true);
    setPanelStatus('正在停止公网隧道…', 'warn');
    try {
      await api('tunnel/stop', { method: 'POST', timeout: 15000 });
      state.publicBase = '';
      state.tunnelType = '';
      setPanelStatus('公网已关闭。已在线的好友会掉线；同 Wi-Fi 仍可用局域网链接。', '');
    } catch (err) {
      setPanelStatus('停止失败：' + err.message, 'error');
    } finally {
      state.starting = false;
      setBusy(false);
      renderPanel();
    }
  }

  async function copyPublicInvite() {
    if (!NET.roomCode) { toast('还没有房间码，请先创建房间', true); return; }
    if (!state.publicBase) { toast('公网通道还没开启，请先点「创建公网房间（异地）」', true); return; }
    copyText(inviteUrl(state.publicBase));
  }
  async function copyLanInvite() {
    if (!NET.roomCode) { toast('还没有房间码，请先创建房间', true); return; }
    try { await refreshState(); } catch (e) { /* 忽略 */ }
    const base = lanBase();
    if (!base) { toast('未检测到局域网地址；请使用「创建公网房间（异地）」', true); return; }
    copyText(inviteUrl(base));
  }

  function ensurePanel() {
    const screen = document.getElementById('screen-online');
    if (!screen || document.getElementById('v13OneClick')) return;
    document.body.classList.add('desktop-mode');
    const sub = screen.querySelector('.screen-subheading');
    const panel = document.createElement('div');
    panel.id = 'v13OneClick';
    panel.className = 'v13-oneclick';
    panel.innerHTML = `
      <div class="v13-oneclick-head">
        <span class="v13-badge">V13 桌面版</span>
        <span class="v13-title">好友联机 · 一键开房</span>
      </div>
      <div class="v13-desc">同一 Wi-Fi 用局域网房间最稳；异地朋友用公网房间。公网隧道启动失败时，局域网房间仍可继续使用。</div>
      <div class="net-mode-tabs online-seat-tabs" id="v13SeatTabs">
        <button class="net-mode-tab on" id="v13Seat2" onclick="setOnlineSeats(2)">2 人单挑<small>房主 + 1 位朋友</small></button>
        <button class="net-mode-tab" id="v13Seat3" onclick="setOnlineSeats(3)">3 人混战<small>房主 + 2 位朋友</small></button>
      </div>
      <div class="v13-status" id="v13TunnelStatus">正在检查网络状态…</div>
      <div class="v13-actions">
        <button class="btn" id="v13LanBtn">创建局域网房间（同 Wi-Fi）</button>
        <button class="btn primary" id="v13HostBtn">创建公网房间（异地）</button>
        <button class="btn" id="v13StopBtn" hidden>停止公网</button>
        <button class="btn" id="v13CopyBtn" hidden>复制公网邀请链接</button>
        <button class="btn ghost" id="v13CopyLanBtn" hidden>复制局域网链接（同 Wi-Fi）</button>
      </div>
      <div class="v13-room-line">房间码：<b id="v13RoomCode">尚未创建</b></div>
      <div class="v13-linkbox" id="v13LinkBox">点「创建局域网房间（同 Wi-Fi）」或「创建公网房间（异地）」后，这里会出现对应邀请链接。</div>
      <div class="v13-note">
        公网链接统一为 <b>https://通道域名/?autjoin=房间码</b>，可异地打开；域名会因通道不同而变化（如 trycloudflare.com、serveousercontent.com 或你配置的固定域名），只要带 <b>?autjoin=房间码</b> 就是同一种公网链接。Cloudflare 不可用时会自动切到 Serveo 备用通道。<br>
        局域网链接为 <b>http://局域网IP:端口/?autjoin=房间码</b>，仅同一 Wi-Fi 可用，不能发给异地朋友。<br>
        不要再复制浏览器地址栏里带 <b>127.0.0.1</b> 的链接：那台“服务器”就是房主自己的电脑，只有房主本机能打开。
      </div>
    `;
    sub.insertAdjacentElement('afterend', panel);
    document.getElementById('v13LanBtn').addEventListener('click', startLanHost);
    document.getElementById('v13HostBtn').addEventListener('click', startPublicHost);
    document.getElementById('v13StopBtn').addEventListener('click', stopPublicTunnel);
    document.getElementById('v13CopyBtn').addEventListener('click', copyPublicInvite);
    document.getElementById('v13CopyLanBtn').addEventListener('click', copyLanInvite);
    // 桌面版不再需要手动填中转服务器地址，隐藏旧输入框减少困惑
    const wsRow = document.getElementById('wsServerRow');
    if (wsRow) wsRow.style.display = 'none';
    if (typeof updateOnlineSeatUI === 'function') updateOnlineSeatUI();
  }

  // 房主/大厅里的“复制邀请链接”统一走桌面版：优先公网，其次局域网；
  // 绝不回退到「127.0.0.1 + #room + transport/ws」这种只有本机能开的旧链接。
  if (isDesktop && typeof window.copyInviteLink === 'function') {
    const originalCopy = window.copyInviteLink;
    window.copyInviteLink = async function () {
      if (!isDesktop) return originalCopy.apply(this, arguments);
      if (!NET || !NET.roomCode || NET.role !== 'host') { toast('只有房主可以复制邀请链接', true); return; }
      try { await refreshState(); } catch (e) { /* 使用上次已知状态 */ }
      const base = state.publicBase || lanBase();
      if (!base) { toast('还没有可用的邀请链接，请先点「创建公网房间（异地）」或「创建局域网房间（同 Wi-Fi）」', true); return; }
      copyText(inviteUrl(base));
    };
  }

  // 兼容旧联机模块：它会重新显示“中转服务器地址”，桌面版保持隐藏
  if (isDesktop && typeof window.updateNetTransportUI === 'function') {
    const originalUpdate = window.updateNetTransportUI;
    window.updateNetTransportUI = function () {
      originalUpdate.apply(this, arguments);
      const row = document.getElementById('wsServerRow');
      if (row) row.style.display = 'none';
    };
  }

  window.desktopQuickHost = function () {
    if (!isDesktop) { openOnlineLobby(); return; }
    openOnlineLobby();
  };

  document.addEventListener('DOMContentLoaded', function () {
    if (!isDesktop) return;
    ensurePanel();
    refreshState();
    setInterval(function () {
      if (!state.starting) refreshState();
      renderPanel();
    }, 10000);
    // 从邀请链接进入的页面不显示桌面控制台，由网模块自动加入房间
  });

  // 固定联机站（Render 等）：服务器在首页注入 window.SGS_RELAY_MODE。
  // 不再展示本地隧道/桌面面板，只保留固定的“创建房间 / 加入房间”入口。
  function initRelayMode() {
    if (!window.SGS_RELAY_MODE) return;
    document.body.classList.add('relay-mode');
    try { if (window.NET) NET.transport = 'ws'; } catch (e) { /* 忽略 */ }
    try { if (typeof updateNetTransportUI === 'function') updateNetTransportUI(); } catch (e) { /* 忽略 */ }
    const sub = document.querySelector('#screen-online .screen-subheading');
    if (sub) sub.textContent = '固定联机站 · 房主创建房间 · 2/3 人';
    const note = document.getElementById('hostPanelNote');
    if (note) note.textContent = '房主点「创建房间」后，复制邀请链接发给朋友；你的页面保持打开，关闭即解散房间。';
    const gnote = document.getElementById('guestPanelNote');
    if (gnote) gnote.textContent = '从房主的邀请链接打开会自动加入；也可以输入 6 位房间码加入。';
    const gwarn = document.getElementById('guestNetWarn');
    if (gwarn) gwarn.textContent = '固定联机站：消息由本站转发；房主浏览器负责结算。';
    const screen = document.getElementById('screen-online');
    const wrap = screen && screen.querySelector('.online-wrap');
    if (wrap && !document.getElementById('relayBanner')) {
      const banner = document.createElement('div');
      banner.id = 'relayBanner';
      banner.className = 'online-warn';
      banner.style.cssText = 'width:min(860px,94vw);margin:14px auto 0;';
      banner.innerHTML = '<div class="online-label" style="margin:0 0 5px">固定联机站</div>'
        + '<div>本站地址固定，房主点下方「创建房间」后复制邀请链接发给朋友；朋友打开链接会自动加入。'
        + '无需开公网隧道，也不需要安装游戏。</div>';
      wrap.parentNode.insertBefore(banner, wrap);
    }
  }
  if (window.SGS_RELAY_MODE) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initRelayMode);
    else initRelayMode();
  }
})();
