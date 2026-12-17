/* ============================================================
   V13 稳定性补丁
   ------------------------------------------------------------
   1. 响应面板看门狗：动画/点击竞态导致“等待响应”但面板丢失时自动恢复
   2. 结算中屏蔽技能详情/武将详情弹窗，避免和响应/动画互相覆盖
   3. 新响应到来时收掉旧的响应/模态，避免旧 Promise 永久挂起
   ============================================================ */
(function () {
  'use strict';
  if (window.SGS_STABILITY_LOADED) return;
  window.SGS_STABILITY_LOADED = true;

  let stuckTicks = 0;

  function isBusy() {
    return !!(G && !G.quit && !G.gameOver
      && (G.isAnimating || G.turnEnding || G.awaitingResponse || G.modalOpen));
  }
  function busyToast() {
    try { toast('正在结算，请稍候…', true); } catch (e) { /* 忽略 */ }
  }
  function panelShown() {
    const p = document.getElementById('respondPanel');
    return !!(p && p.classList.contains('show'));
  }
  function recoverResponse(why) {
    try { if (typeof closeRespondSilently === 'function') closeRespondSilently(); } catch (e) { /* 忽略 */ }
    if (G) {
      G.awaitingResponse = false;
      G.responseCloser = null;
      G.actionState = typeof freshActionState === 'function' ? freshActionState() : G.actionState;
    }
    try { addLog('检测到响应状态异常，已自动恢复。', 'sys'); } catch (e) { /* 忽略 */ }
    try { renderAll(); updateHintAndButtons(); } catch (e) { /* 忽略 */ }
    console.warn('[稳定性] 响应面板异常，已恢复：', why || '');
  }

  // 动画/响应/弹窗期间，不允许再弹技能详情，避免多个全屏层互相覆盖
  function guardInfoModals() {
    ['showSkillDetail', 'showOpponentInfo', 'openSkillPanel'].forEach(function (name) {
      const orig = window[name];
      if (typeof orig !== 'function') return;
      window[name] = function () {
        if (isBusy()) { busyToast(); return; }
        return orig.apply(this, arguments);
      };
    });
  }

  // 新响应优先：收掉旧响应/模态，避免旧 Promise 无人 resolve
  function guardRespondPanel() {
    const orig = window.openRespondPanel;
    if (typeof orig !== 'function') return;
    window.openRespondPanel = function () {
      try {
        if (G && G.awaitingResponse) {
          if (typeof closeRespondSilently === 'function') closeRespondSilently();
        }
        if (G && G.modalOpen) {
          if (typeof closeModalSilently === 'function') closeModalSilently();
        }
      } catch (e) { /* 忽略 */ }
      return orig.apply(this, arguments);
    };
  }

  // 每 600ms 检查一次：awaitingResponse 与响应面板必须一致
  function watchdog() {
    if (!G || G.quit || G.gameOver) { stuckTicks = 0; return; }
    // 观察牌局期间弹窗/响应面板被有意隐藏，不算卡死
    if (G.observeMode) { stuckTicks = 0; return; }
    const shown = panelShown();
    if (G.awaitingResponse) {
      if (!G.responseCloser) {
        stuckTicks++;
        if (stuckTicks >= 2) { stuckTicks = 0; recoverResponse('responseCloser 丢失'); }
        return;
      }
      if (!shown && !G.modalOpen) {
        stuckTicks++;
        if (stuckTicks >= 2) { stuckTicks = 0; recoverResponse('等待响应但没有响应面板'); }
      } else {
        stuckTicks = 0;
      }
    } else {
      stuckTicks = 0;
      if (shown) {
        // 响应已结束但面板还残留：收掉
        try {
          const p = document.getElementById('respondPanel');
          if (p) p.classList.remove('show');
          G.responseCloser = null;
        } catch (e) { /* 忽略 */ }
      }
    }
  }

  function boot() {
    guardInfoModals();
    guardRespondPanel();
    setInterval(watchdog, 600);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();

