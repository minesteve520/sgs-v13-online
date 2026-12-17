/* ============================================================
   V13 调试模式（Debug）
   ------------------------------------------------------------
   单机测试工具。开启后：
     - 关闭多人联机入口（并拦截所有开房/加入/公网联机函数）
     - 右下角出现管理员悬浮球
     - 可造成属性伤害、流失体力、回复、透视身份/手牌、获得任意牌、
       查看牌堆/弃牌堆、添加标记等
   默认关闭；主页底部有“调试模式”小按钮，也可用 ?debug=1 直接开启。
   ============================================================ */
(function () {
  'use strict';
  if (window.SGS_DEBUG_MODE_LOADED) return;
  window.SGS_DEBUG_MODE_LOADED = true;

  const KEY = 'sgs13_debug_mode';
  let debugOn = false;
  // 尽早读取，保证 ?autohost/?autojoin 等入口在 DOMContentLoaded 前就被拦截
  try {
    const qp = new URLSearchParams(location.search);
    const ud = qp.get('debug');
    if (ud === '1') debugOn = true;
    else if (ud === '0') debugOn = false;
    else debugOn = localStorage.getItem(KEY) === '1';
  } catch (e) { debugOn = false; }
  let panelOpen = false;
  let ballEl = null;
  let panelEl = null;
  let toggleBtn = null;
  let hiddenOnline = [];
  let identityPrev = null;
  let onlineBlockInstalled = false;
  let refreshTimer = null;

  function $(id) { return document.getElementById(id); }
  function isGame() { return !!(G && G.players && G.players.length && !G.quit && !G.gameOver); }
  function currentTarget() {
    const sel = $('dbgTarget');
    if (!sel || !isGame()) return null;
    const idx = Number(sel.value);
    return G.players[idx] || null;
  }
  function log(msg, cls) { try { addLog(msg, cls || 'sys'); } catch (e) { /* 忽略 */ } }
  function render() { try { renderAll(); } catch (e) { /* 忽略 */ } }
  function toastMsg(msg) { try { toast(msg, true); } catch (e) { /* 忽略 */ } }

  // ------------------------------------------------------------------
  // 样式 / 悬浮球 / 面板
  // ------------------------------------------------------------------
  function injectCss() {
    if (document.getElementById('sgsDebugStyle')) return;
    const style = document.createElement('style');
    style.id = 'sgsDebugStyle';
    style.textContent = `
      .sgs-debug-toggle{display:inline-block;margin-top:8px;padding:3px 10px;border-radius:999px;border:1px solid rgba(160,120,255,.28);background:rgba(80,40,120,.12);color:rgba(200,170,255,.72);font-size:10px;letter-spacing:.08em;cursor:pointer;font-family:inherit}
      .sgs-debug-toggle:hover{color:#d8c0ff;border-color:rgba(190,150,255,.6)}
      .sgs-debug-ball{position:fixed;right:18px;bottom:18px;width:52px;height:52px;border-radius:50%;z-index:99997;display:flex;align-items:center;justify-content:center;cursor:grab;touch-action:none;user-select:none;
        background:radial-gradient(circle at 32% 25%,#7b4cc4,#251733 70%);border:1px solid rgba(200,160,255,.75);color:#f0e4ff;font-size:22px;
        box-shadow:0 8px 24px rgba(60,20,100,.55),0 0 18px rgba(160,100,255,.35);}
      .sgs-debug-ball:active{cursor:grabbing}
      .sgs-debug-ball .sgs-dot{position:absolute;top:7px;right:9px;width:7px;height:7px;border-radius:50%;background:#9dff9a;box-shadow:0 0 8px #6dff6a}
      .sgs-debug-panel{position:fixed;right:18px;bottom:82px;width:min(380px,92vw);max-height:76vh;overflow:auto;z-index:99998;padding:14px 14px 12px;border-radius:14px;
        background:linear-gradient(180deg,rgba(24,18,36,.98),rgba(12,10,18,.98));border:1px solid rgba(170,120,255,.45);box-shadow:0 18px 50px rgba(0,0,0,.55);color:var(--paper,#e8e4dc);font-size:12px}
      .sgs-debug-panel h3{margin:0 0 4px;font-family:var(--serif,serif);font-size:18px;letter-spacing:.14em;color:#d8b8ff}
      .sgs-debug-panel .sgs-dbg-sub{font-size:10px;color:#9d92ad;line-height:1.5;margin-bottom:10px}
      .sgs-debug-panel .sgs-dbg-sec{border-top:1px solid rgba(255,255,255,.07);padding-top:9px;margin-top:9px}
      .sgs-debug-panel .sgs-dbg-sec-title{font-size:10px;letter-spacing:.18em;color:#a89cbd;margin-bottom:6px}
      .sgs-debug-panel select,.sgs-debug-panel input{font-family:inherit;font-size:12px;color:#eee;background:rgba(0,0,0,.35);border:1px solid rgba(170,120,255,.28);border-radius:7px;padding:5px 7px;outline:none}
      .sgs-debug-panel select{width:100%;margin-bottom:6px}
      .sgs-debug-panel .sgs-dbg-row{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px}
      .sgs-debug-panel .sgs-dbg-btn{flex:1 1 auto;min-width:78px;padding:5px 8px;border-radius:7px;border:1px solid rgba(170,120,255,.32);background:rgba(255,255,255,.04);color:#e8e0f5;font-size:11px;cursor:pointer;font-family:inherit}
      .sgs-debug-panel .sgs-dbg-btn:hover{background:rgba(150,90,255,.2);border-color:rgba(200,150,255,.6)}
      .sgs-debug-panel .sgs-dbg-btn.dmg{border-color:rgba(255,120,90,.4);color:#ffc0a8}
      .sgs-debug-panel .sgs-dbg-btn.loss{border-color:rgba(255,90,140,.4);color:#ffb0d0}
      .sgs-debug-panel .sgs-dbg-btn.heal{border-color:rgba(90,220,150,.4);color:#b0ffd0}
      .sgs-debug-panel .sgs-dbg-hands{max-height:160px;overflow:auto;background:rgba(0,0,0,.25);border-radius:7px;padding:6px;line-height:1.5;font-size:10.5px;color:#cfc6dd}
      .sgs-debug-panel .sgs-dbg-hand{margin-bottom:5px}
      .sgs-debug-panel .sgs-dbg-hand b{color:#d8b8ff}
      .sgs-debug-panel .sgs-dbg-close{position:absolute;right:10px;top:8px;border:none;background:transparent;color:#9d92ad;font-size:16px;cursor:pointer}
      .sgs-debug-panel .sgs-dbg-badge{display:inline-block;padding:1px 6px;border-radius:99px;background:rgba(160,90,255,.18);color:#c9a8ff;font-size:9px;letter-spacing:.08em;margin-left:4px}
      .sgs-debug-panel .sgs-dbg-info{font-size:10.5px;color:#9d92ad;line-height:1.6;margin-bottom:6px}
      body.sgs-debug-on .home-menu .menu-btn.online-disabled{display:none!important}
      body.sgs-debug-on #screen-online{display:none!important}
      body.sgs-debug-on::before{box-shadow:inset 0 0 90px rgba(120,50,180,.10);}
    `;
    document.head.appendChild(style);
  }

  function ensureToggleButton() {
    if (toggleBtn) return;
    const home = document.querySelector('#screen-home .home-content');
    if (!home) return;
    let footer = home.querySelector('.home-footer');
    if (!footer) {
      footer = document.createElement('div');
      footer.className = 'home-footer';
      home.appendChild(footer);
    }
    toggleBtn = document.createElement('button');
    toggleBtn.id = 'sgsDebugToggle';
    toggleBtn.className = 'sgs-debug-toggle';
    toggleBtn.type = 'button';
    toggleBtn.title = '测试工具：开启后多人联机入口会关闭';
    toggleBtn.onclick = function () { toggleDebugMode(); };
    footer.appendChild(toggleBtn);
    updateToggleText();
  }
  function updateToggleText() {
    if (!toggleBtn) return;
    toggleBtn.textContent = debugOn ? '退出调试模式' : '调试模式';
    toggleBtn.style.color = debugOn ? '#9dff9a' : '';
  }

  function ensureBall() {
    if (ballEl) return;
    ballEl = document.createElement('div');
    ballEl.className = 'sgs-debug-ball';
    ballEl.id = 'sgsDebugBall';
    ballEl.innerHTML = '🛠<span class="sgs-dot"></span>';
    ballEl.title = '管理员调试';
    document.body.appendChild(ballEl);
    let dragging = false, moved = false, sx = 0, sy = 0, ox = 0, oy = 0;
    ballEl.addEventListener('pointerdown', function (e) {
      dragging = true; moved = false; sx = e.clientX; sy = e.clientY;
      const r = ballEl.getBoundingClientRect(); ox = r.left; oy = r.top;
      try { ballEl.setPointerCapture(e.pointerId); } catch (err) { }
    });
    ballEl.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) + Math.abs(dy) > 5) moved = true;
      const maxX = window.innerWidth - 60, maxY = window.innerHeight - 60;
      ballEl.style.left = Math.max(4, Math.min(maxX, ox + dx)) + 'px';
      ballEl.style.top = Math.max(4, Math.min(maxY, oy + dy)) + 'px';
      ballEl.style.right = 'auto'; ballEl.style.bottom = 'auto';
    });
    ballEl.addEventListener('pointerup', function (e) {
      if (!dragging) return;
      dragging = false;
      try { ballEl.releasePointerCapture(e.pointerId); } catch (err) { }
      if (!moved) togglePanel();
    });
    ballEl.addEventListener('pointercancel', function () { dragging = false; });
  }

  function removeBall() {
    if (ballEl) { try { ballEl.remove(); } catch (e) { } ballEl = null; }
  }

  function onlineButtons() {
    return Array.from(document.querySelectorAll('#screen-home .home-menu .menu-btn')).filter(function (b) {
      return /联机对战|好友联机/.test(b.textContent || '');
    });
  }
  function hideOnlineButtons() {
    hiddenOnline = [];
    onlineButtons().forEach(function (b) {
      hiddenOnline.push({ el: b, display: b.style.display });
      b.classList.add('online-disabled');
      b.style.display = 'none';
    });
  }
  function restoreOnlineButtons() {
    hiddenOnline.forEach(function (item) {
      try { item.el.classList.remove('online-disabled'); item.el.style.display = item.display || ''; } catch (e) { }
    });
    hiddenOnline = [];
  }

  function installOnlineBlock() {
    if (onlineBlockInstalled) return;
    onlineBlockInstalled = true;
    ['openOnlineLobby', 'createRoom', 'joinRoom', 'createRoomWs', 'joinRoomWs', 'desktopQuickHost'].forEach(function (name) {
      const orig = window[name];
      if (typeof orig !== 'function') return;
      window[name] = function () {
        if (debugOn) {
          toastMsg('调试模式已开启，多人联机入口已关闭；请先退出调试模式。');
          return undefined;
        }
        return orig.apply(this, arguments);
      };
    });
  }

  function enableDebug(on, silent) {
    if (on && NET && NET.online) {
      toastMsg('你正在联机房间中，不能开启调试模式。请先离开房间。');
      return false;
    }
    if (on && debugOn) return true;
    if (!on && !debugOn) return true;
    debugOn = !!on;
    try { localStorage.setItem(KEY, debugOn ? '1' : '0'); } catch (e) { }
    document.body.classList.toggle('sgs-debug-on', debugOn);
    updateToggleText();
    installOnlineBlock();
    if (debugOn) {
      ensureToggleButton();
      ensureBall();
      hideOnlineButtons();
      try { identityPrev = G ? G.hideIdentities : null; } catch (e) { identityPrev = null; }
      if (!silent) toastMsg('调试模式已开启：多人联机入口已关闭，右键/点击右下角管理员球打开调试面板。');
      startRefresh();
    } else {
      removeBall();
      closePanel();
      restoreOnlineButtons();
      if (isGame() && identityPrev !== null) { G.hideIdentities = identityPrev; render(); }
      identityPrev = null;
      stopRefresh();
      if (!silent) toastMsg('调试模式已关闭。');
    }
    return true;
  }

  window.toggleDebugMode = function () {
    if (!debugOn && NET && NET.online) { toastMsg('请先离开联机房间再开启调试模式。'); return; }
    enableDebug(!debugOn);
    if (debugOn) {
      // 切到主页保证管理员球/面板可见
      try { if (typeof navTo === 'function' && document.querySelector('#screen-home')) navTo('screen-home'); } catch (e) { }
    }
  };

  // ------------------------------------------------------------------
  // 调试面板
  // ------------------------------------------------------------------
  function panelHtml() {
    return `
      <button class="sgs-dbg-close" id="dbgClose">×</button>
      <h3>管理员调试 <span class="sgs-dbg-badge">DEBUG</span></h3>
      <div class="sgs-dbg-sub">多人联机入口已关闭 · 仅用于本机测试</div>
      <div class="sgs-dbg-info" id="dbgGameInfo">当前不在对局中</div>
      <div class="sgs-dbg-sec">
        <div class="sgs-dbg-sec-title">目标角色</div>
        <select id="dbgTarget"></select>
        <div class="sgs-dbg-sec-title">伤害来源（测试尽染/卖血等）</div>
        <select id="dbgSource"></select>
      </div>
      <div class="sgs-dbg-sec">
        <div class="sgs-dbg-sec-title">伤害 / 体力</div>
        <div class="sgs-dbg-row">
          <button class="sgs-dbg-btn dmg" data-dbg="dmg-normal">普通伤害 1</button>
          <button class="sgs-dbg-btn dmg" data-dbg="dmg-fire">火焰伤害 1</button>
          <button class="sgs-dbg-btn dmg" data-dbg="dmg-thunder">雷电伤害 1</button>
        </div>
        <div class="sgs-dbg-row">
          <button class="sgs-dbg-btn loss" data-dbg="lose-hp">流失 1 体力</button>
          <button class="sgs-dbg-btn heal" data-dbg="heal">回复 1 体力</button>
          <button class="sgs-dbg-btn" data-dbg="full-hp">回满体力</button>
        </div>
      </div>
      <div class="sgs-dbg-sec">
        <div class="sgs-dbg-sec-title">信息透视</div>
        <div class="sgs-dbg-row">
          <button class="sgs-dbg-btn" data-dbg="reveal-id">透视身份</button>
          <button class="sgs-dbg-btn" data-dbg="refresh">刷新信息</button>
        </div>
        <div class="sgs-dbg-hands" id="dbgHands">暂无对局</div>
      </div>
      <div class="sgs-dbg-sec">
        <div class="sgs-dbg-sec-title">牌 / 区域</div>
        <div class="sgs-dbg-row">
          <button class="sgs-dbg-btn" data-dbg="gain-card">获得指定牌</button>
          <button class="sgs-dbg-btn" data-dbg="draw">摸 1 张</button>
        </div>
        <div class="sgs-dbg-row">
          <button class="sgs-dbg-btn" data-dbg="view-deck">查看牌堆</button>
          <button class="sgs-dbg-btn" data-dbg="view-discard">查看弃牌堆</button>
          <button class="sgs-dbg-btn loss" data-dbg="clear-hand">清空手牌</button>
        </div>
      </div>
      <div class="sgs-dbg-sec">
        <div class="sgs-dbg-sec-title">标记（残梦/护甲等）</div>
        <div class="sgs-dbg-row">
          <input id="dbgMarkName" placeholder="标记名" value="残梦" style="flex:1;min-width:90px">
          <input id="dbgMarkVal" type="number" value="1" style="width:64px">
          <button class="sgs-dbg-btn" data-dbg="add-mark">添加</button>
        </div>
        <div class="sgs-dbg-row">
          <button class="sgs-dbg-btn" data-dbg="armor1">护甲 +1</button>
          <button class="sgs-dbg-btn" data-dbg="armor5">护甲 =5</button>
          <button class="sgs-dbg-btn" data-dbg="dream1">残梦 +1</button>
        </div>
      </div>
      <div class="sgs-dbg-sec sgs-dbg-sub">提示：调试模式关闭前请先完成测试；关闭后联机入口恢复。</div>
      <div class="sgs-dbg-row"><button class="sgs-dbg-btn loss" data-dbg="disable-debug">关闭调试模式</button></div>
    `;
  }

  function openPanel() {
    if (!debugOn) return;
    ensureBall();
    if (!panelEl) {
      panelEl = document.createElement('div');
      panelEl.className = 'sgs-debug-panel';
      panelEl.id = 'sgsDebugPanel';
      panelEl.innerHTML = panelHtml();
      document.body.appendChild(panelEl);
      panelEl.addEventListener('click', function (e) {
        const btn = e.target.closest('[data-dbg]');
        if (btn) handleAction(btn.dataset.dbg);
        if (e.target.id === 'dbgClose') closePanel();
      });
      refreshPanel();
    }
    panelEl.style.display = 'block';
    panelOpen = true;
    refreshPanel();
  }
  function closePanel() {
    if (panelEl) panelEl.style.display = 'none';
    panelOpen = false;
  }
  function togglePanel() { if (panelOpen) closePanel(); else openPanel(); }

  function setGameInfo() {
    const el = $('dbgGameInfo');
    if (!el) return;
    if (!isGame()) { el.textContent = '当前不在对局中：开启调试后仍可进入单机模式。'; return; }
    const cur = G.players[G.current];
    el.innerHTML = `模式：${esc(G.mode)} · ${esc(G.phase)} · 当前：${esc(cur ? cur.name + '（' + cur.hero + '）' : '—')}<br>`
      + `牌堆 ${G.deck.length} · 弃牌 ${G.discard.length} · 第 ${G.turnNo || 1} 回合`;
  }

  function refreshTargets() {
    const sel = $('dbgTarget');
    if (!sel) return;
    const prev = sel.value;
    sel.innerHTML = '';
    const src = $('dbgSource');
    let prevSrc = src ? src.value : '-1';
    if (!prevSrc) prevSrc = '-1';
    if (src) src.innerHTML = '';
    if (!isGame()) {
      const o = document.createElement('option'); o.textContent = '（暂无对局）'; o.value = '-1'; sel.appendChild(o);
      if (src) { const s = document.createElement('option'); s.textContent = '无来源'; s.value = '-1'; src.appendChild(s); }
      return;
    }
    G.players.forEach(function (p, i) {
      const o = document.createElement('option');
      o.value = String(i);
      o.textContent = `${p.name} · ${p.hero}  HP ${p.hp}/${p.maxHp}${p.alive ? '' : ' · 阵亡'} · ${p.identity}`;
      if (String(i) === prev) o.selected = true;
      sel.appendChild(o);
      if (src) {
        const s = document.createElement('option');
        s.value = String(i);
        s.textContent = `${p.name} · ${p.hero}`;
        if (String(i) === prevSrc) s.selected = true;
        src.appendChild(s);
      }
    });
    if (src) {
      const s = document.createElement('option');
      s.value = '-1'; s.textContent = '无来源（不触发来源类技能）';
      if (prevSrc === '-1') s.selected = true;
      src.insertBefore(s, src.firstChild);
      if (!src.value) src.value = '-1';
    }
    if (!sel.value) sel.value = '0';
  }

  function cardLabel(c) {
    if (!c) return '';
    const nm = c.name || '';
    if (c._isVoid) {
      const orig = c._yhOriginal ? `（原${c._yhOriginal.name || '?'}）` : '';
      return `${c.suit || ''}${c.point || ''} 虚无${orig}${c.virtual ? '（虚拟）' : ''}`;
    }
    return `${c.suit || ''}${c.point || ''} ${nm}${c.virtual ? '（虚拟）' : ''}`;
  }
  function refreshHands() {
    const box = $('dbgHands');
    if (!box) return;
    if (!isGame()) { box.textContent = '当前不在对局中。'; return; }
    box.innerHTML = G.players.map(function (p) {
      const marks = p.wsMarks ? Object.keys(p.wsMarks).filter(k => Number(p.wsMarks[k]) > 0).map(k => `${esc(k)} ${p.wsMarks[k]}`).join('、') : '';
      const hand = (p.hand || []).map(cardLabel).map(esc).join('、') || '（空）';
      return `<div class="sgs-dbg-hand"><b>${esc(p.name)}</b> · ${esc(p.hero)} · ${p.hp}/${p.maxHp}${p.alive ? '' : ' · 阵亡'} · 身份 ${esc(p.identity)}${marks ? ' · ' + marks : ''}<br>手牌：${hand}</div>`;
    }).join('');
  }
  function refreshPanel() {
    if (!debugOn || !panelOpen) return;
    refreshTargets();
    setGameInfo();
    refreshHands();
  }
  function startRefresh() {
    if (refreshTimer) return;
    refreshTimer = setInterval(refreshPanel, 700);
  }
  function stopRefresh() {
    if (refreshTimer) { clearInterval(refreshTimer); refreshTimer = null; }
  }

  function handleAction(action) {
    if (!debugOn) return;
    if (action === 'disable-debug') { enableDebug(false); return; }
    const p = currentTarget();
    if (action === 'refresh') { refreshPanel(); return; }
    if (action === 'reveal-id') { if (!isGame()) return toastMsg('当前不在对局中'); G.hideIdentities = false; render(); refreshPanel(); return; }
    if (!p && action !== 'view-deck' && action !== 'view-discard') { toastMsg('当前不在对局中'); return; }
    try {
      if (action === 'dmg-normal' || action === 'dmg-fire' || action === 'dmg-thunder') {
        if (!p || !p.alive) return toastMsg('目标已阵亡');
        const type = action === 'dmg-fire' ? 'fire' : action === 'dmg-thunder' ? 'thunder' : 'normal';
        const srcSel = $('dbgSource');
        const si = srcSel ? Number(srcSel.value) : -1;
        const source = si >= 0 && G.players[si] ? G.players[si] : null;
        dealDamage(source, p, 1, null, { damageType: type });
        refreshPanel();
      } else if (action === 'lose-hp') {
        if (!p || !p.alive) return toastMsg('目标已阵亡');
        loseHp(p, 1, 'DEBUG');
        refreshPanel();
      } else if (action === 'heal') {
        if (!p || !p.alive) return toastMsg('目标已阵亡');
        p.hp = Math.min(p.maxHp, p.hp + 1);
        log(`[DEBUG] ${p.name} 回复 1 点体力。`, 'heal');
        render(); refreshPanel();
      } else if (action === 'full-hp') {
        if (!p) return;
        p.hp = p.maxHp; render(); refreshPanel();
      } else if (action === 'draw') {
        if (!p) return;
        const cs = drawCards(1); p.hand.push(...cs);
        log(`[DEBUG] ${p.name} 摸了 ${cs.length} 张牌。`, 'sys');
        render(); refreshPanel();
      } else if (action === 'view-deck') {
        viewPile('牌堆（从顶到底）', G.deck.slice().reverse());
      } else if (action === 'view-discard') {
        viewPile('弃牌堆', G.discard.slice().reverse());
      } else if (action === 'gain-card') {
        openGainCardDialog();
      } else if (action === 'clear-hand') {
        if (!p) return;
        const cards = p.hand.splice(0);
        discardCards(cards);
        log(`[DEBUG] 清空 ${p.name} 的手牌（${cards.length} 张）。`, 'sys');
        render(); refreshPanel();
      } else if (action === 'add-mark') {
        if (!p) return;
        const name = ($('dbgMarkName') && $('dbgMarkName').value.trim()) || '残梦';
        let val = Number($('dbgMarkVal') && $('dbgMarkVal').value) || 1;
        if (!p.wsMarks) p.wsMarks = {};
        p.wsMarks[name] = Math.max(0, Number(p.wsMarks[name] || 0) + val);
        if (name === '护甲') p.wsMarks[name] = Math.min(5, p.wsMarks[name]);
        log(`[DEBUG] ${p.name} 的「${name}」${val >= 0 ? '+' : ''}${val}（当前 ${p.wsMarks[name] || 0}）。`, 'sys');
        render(); refreshPanel();
      } else if (action === 'armor1' || action === 'armor5' || action === 'dream1') {
        if (!p) return;
        if (!p.wsMarks) p.wsMarks = {};
        if (action === 'dream1') p.wsMarks['残梦'] = Number(p.wsMarks['残梦'] || 0) + 1;
        else p.wsMarks['护甲'] = action === 'armor5' ? 5 : Math.min(5, Number(p.wsMarks['护甲'] || 0) + 1);
        render(); refreshPanel();
      }
    } catch (e) {
      console.error('[DEBUG]', e);
      toastMsg('调试操作失败：' + (e && e.message ? e.message : e));
    }
  }

  function viewPile(title, cards) {
    openModal({
      title: 'DEBUG · ' + title,
      subtitle: `共 ${cards.length} 张`,
      wide: true,
      body: `<div class="modal-scroll"><div style="line-height:1.8;font-size:11px;user-select:text">${cards.map(cardLabel).map(esc).join('、') || '（空）'}</div></div>`,
      buttons: [{ text: '关闭', value: null, cls: 'ghost' }],
    });
  }

  function debugNextCardId() {
    let max = 0;
    const visited = new Set();
    const scan = (arr) => { (arr || []).forEach(c => { if (c && typeof c.id === 'number' && !visited.has(c.id)) { visited.add(c.id); max = Math.max(max, c.id); } }); };
    scan(G.deck); scan(G.discard);
    G.players.forEach(p => { scan(p.hand); scan(p.equip); scan(p.judgeArea); scan(p.stars); });
    return max + 1;
  }
  function makeDebugCard(name, suit, point) {
    const base = CARD_POOL.find(c => c.name === name) || CARD_POOL[0];
    return {
      id: debugNextCardId(), name: base.name, type: base.type, sub: base.sub,
      suit, point, red: RED_SUITS.includes(suit), range: base.range, effect: base.effect, horse: base.horse,
      _usedAs: null, _converted: false, _taken: false,
    };
  }

  function openGainCardDialog() {
    if (!isGame()) { toastMsg('当前不在对局中'); return; }
    const names = [...new Set(CARD_POOL.map(c => c.name))];
    const targets = G.players.map((p, i) => `<option value="${i}">${esc(p.name)} · ${esc(p.hero)}</option>`).join('');
    const nameOpts = names.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
    const suitOpts = SUITS.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
    const pointOpts = POINTS.map(p => `<option value="${esc(p)}">${esc(p)}</option>`).join('');
    const body = `<div class="sgs-dbg-gain">
      <div style="margin-bottom:8px"><span class="dim">目标：</span><select id="dbgGainTarget" style="width:100%">${targets}</select></div>
      <div style="margin-bottom:8px"><span class="dim">牌名：</span><select id="dbgGainName" style="width:100%">${nameOpts}</select></div>
      <div style="display:flex;gap:8px">
        <div style="flex:1"><span class="dim">花色：</span><select id="dbgGainSuit" style="width:100%">${suitOpts}</select></div>
        <div style="flex:1"><span class="dim">点数：</span><select id="dbgGainPoint" style="width:100%">${pointOpts}</select></div>
      </div>
      <div class="dim" style="margin-top:8px;font-size:10px">牌会直接加入目标手牌；一空等“获得牌后”技能会按正常规则响应。</div>
    </div>`;
    openModal({
      title: 'DEBUG · 获得指定牌',
      subtitle: '从系统牌堆配置中生成一张牌',
      wide: true,
      body,
      build: (content, close) => {
        const actions = content.querySelector('.modal-actions');
        const ok = document.createElement('button');
        ok.className = 'btn primary'; ok.textContent = '获得此牌';
        const cancel = document.createElement('button');
        cancel.className = 'btn ghost'; cancel.textContent = '取消';
        cancel.onclick = () => close(null);
        ok.onclick = () => {
          const ti = Number(content.querySelector('#dbgGainTarget').value) || 0;
          const name = content.querySelector('#dbgGainName').value;
          const suit = content.querySelector('#dbgGainSuit').value;
          const point = content.querySelector('#dbgGainPoint').value;
          const target = G.players[ti];
          if (!target) { toastMsg('目标无效'); return; }
          const card = makeDebugCard(name, suit, point);
          target.hand.push(card);
          log(`[DEBUG] ${target.name} 获得 ${suit}${point}【${name}】。`, 'sys');
          render(); refreshPanel();
          close(null);
        };
        actions.appendChild(cancel); actions.appendChild(ok);
      },
    });
  }

  // ------------------------------------------------------------------
  // 启动
  // ------------------------------------------------------------------
  function boot() {
    injectCss();
    ensureToggleButton();
    installOnlineBlock();
    // 调试模式也提供护甲结算；若黄泉 MOD 已提供则以后加载的 MOD 版本为准。
    if (typeof window.SGS_ARMOR_ABSORB !== 'function') {
      window.SGS_ARMOR_ABSORB = function (target, amount) {
        try {
          if (!target || !target.alive) return amount;
          const marks = target.wsMarks || {};
          const armor = Math.max(0, Number(marks['护甲'] || 0));
          if (armor <= 0) return amount;
          const raw = Math.max(0, Number(amount) || 0);
          const absorbed = Math.min(armor, raw);
          marks['护甲'] = Math.min(5, armor - absorbed);
          if (marks['护甲'] <= 0) delete marks['护甲'];
          addLog(`护甲：${target.name} 的 ${absorbed} 点护甲抵消了伤害（剩余护甲 ${marks['护甲'] || 0}）。`, 'sys');
          render();
          return Math.max(0, raw - absorbed);
        } catch (e) { /* 忽略 */ }
        return amount;
      };
    }
    const initial = debugOn;
    debugOn = false;
    if (initial) enableDebug(true, true);
    updateToggleText();
  }

  // 模块加载时就拦截联机函数，避免 ?autohost/?autojoin 在 DOMContentLoaded 先执行
  installOnlineBlock();

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();

  // 测试/Debug API
  window.SGS_DEBUG = {
    enable: function (on) { return enableDebug(!!on); },
    isOn: function () { return debugOn; },
    openPanel: openPanel,
    closePanel: closePanel,
    refresh: refreshPanel,
    currentTarget: currentTarget,
    makeDebugCard: makeDebugCard,
    actions: {
      damage: function (type, idx, sourceIdx) {
        const p = typeof idx === 'number' ? G.players[idx] : currentTarget();
        const source = typeof sourceIdx === 'number' ? G.players[sourceIdx] : null;
        if (p) dealDamage(source, p, 1, null, { damageType: type || 'normal' });
      },
      loseHp: function (idx) { const p = typeof idx === 'number' ? G.players[idx] : currentTarget(); if (p) loseHp(p, 1, 'DEBUG'); },
      gainCard: function (targetIdx, name, suit, point) {
        const p = G.players[targetIdx]; if (!p) return null;
        const card = makeDebugCard(name, suit || '♠', point || 'A'); p.hand.push(card); render(); return card;
      },
    },
  };
})();
