/* ============================================================
   MOD：神夏侯渊 · 谁与争锋
   ------------------------------------------------------------
   兵贵神速：其他角色使用一张牌的结算结束后，你可以立即使用一张牌。
   唯快不破：每个角色的回合限一次，当你使用一张牌时：
     ① 目标包括其他角色 → 摸一张牌；
     ② 目标包括你自己 → 回复1点体力或摸两张牌。

   目标集合按“使用”时的额定目标判定：
   - 南蛮/万箭：所有其他角色（只触发①）
   - 桃园/五谷：全场所有角色（①②都触发）
   - 桃/酒/无中生有/装备：目标为自己（只触发②）
   - 杀/决斗/拆/顺/乐/兵：选中的其他角色（只触发①）
   响应牌（闪/无懈）属于“打出”，不触发唯快不破。
   ============================================================ */
(function () {
  'use strict';
  if (window.SGS_XIAHOU_MOD_LOADED) return;
  window.SGS_XIAHOU_MOD_LOADED = true;

  const MOD_VERSION = '1.0.2';
  const XH = '神·夏侯渊';
  const BINGUI = '兵贵神速';
  const FAST = '唯快不破';
  const BINGUI_AUDIO = '/audio/xiahou_bingui.mp3';

  function playBinguiSound() {
    try {
      if (typeof broadcastSfx === 'function') broadcastSfx(BINGUI_AUDIO, { volume: 0.9 });
    } catch (e) { /* 忽略 */ }
  }

  function log(msg, cls) { try { addLog(msg, cls || 'skill'); } catch (e) { /* 忽略 */ } }
  function render() { try { renderAll(); } catch (e) { /* 忽略 */ } }
  function sleep(ms) { return new Promise(r => setTimeout(r, ms || 220)); }
  function isGuest() { return typeof isOnlineGuest === 'function' && isOnlineGuest(); }
  function isHost() { return typeof isOnlineHost === 'function' && isOnlineHost(); }
  function isX(p) { return !!(p && p.hero === XH); }
  function hasSkill(p, name) {
    return !!(p && HEROES[p.hero] && Array.isArray(HEROES[p.hero].skills) && HEROES[p.hero].skills.includes(name));
  }
  function xiahouAlive() {
    return (G.players || []).find(p => p && p.alive && p.hero === XH) || null;
  }
  function zoneName(zone) {
    return zone === 'hand' ? '手牌' : zone === 'equip' ? '装备区' : zone === 'judge' ? '判定区' : '区域';
  }

  // 使用牌时的目标集合。优先使用引擎 helper；找不到时用同一套规则兜底。
  const SELF_CARDS = new Set(['桃', '酒', '无中生有', '闪电']);
  const OTHER_AOE = new Set(['南蛮入侵', '万箭齐发']);
  const ALL_AOE = new Set(['桃园结义', '五谷丰登']);
  function inferTargets(source, card, selectedTargets = []) {
    if (typeof inferUseTargets === 'function') {
      try { return inferUseTargets(source, card, selectedTargets) || []; } catch (e) { /* 忽略 */ }
    }
    if (!source || !card) return [];
    const sub = (card.sub || card.name || '');
    const alive = (G.players || []).filter(p => p && p.alive);
    if (OTHER_AOE.has(sub)) return alive.filter(p => p !== source);
    if (ALL_AOE.has(sub)) return alive.slice();
    if (SELF_CARDS.has(sub) || card.type === '装备') return [source];
    return (selectedTargets || []).map(i => G.players[i]).filter(Boolean);
  }

  function grantDraw(p, n, reason) {
    if (!p || !p.alive || !n) return;
    const cards = drawCards(n);
    if (cards && cards.length) {
      p.hand.push(...cards);
      log(`${p.name}·${reason}：摸 ${cards.length} 张牌。`, 'skill');
      render();
    }
  }

  // ------------------------------------------------------------------
  // 唯快不破
  // ------------------------------------------------------------------
  async function askFastChoice(p) {
    const options = [
      { text: '回复 1 点体力', value: 'heal' },
      { text: '摸两张牌', value: 'draw' },
    ];
    if (p.control === 'remote') {
      try {
        const res = await requestRemote('xiahou_choice', {
          title: FAST,
          subtitle: `${p.name}：目标包括你自己`,
          body: '唯快不破：请选择回复体力或摸牌。',
          options,
        }, p.seat);
        return res && res.value ? res.value : 'draw';
      } catch (e) {
        return 'draw';
      }
    }
    if (p.control === 'local' || p.isHuman) {
      return await new Promise(resolve => {
        openModal({
          title: FAST,
          subtitle: '目标包括你自己',
          body: '<div class="dim">你可以回复 1 点体力，或摸两张牌。</div>',
          closable: false,
          buttons: options.map(o => ({ text: o.text, value: o.value, cls: o.value === 'draw' ? 'primary' : '' })),
        }).then(v => resolve(v || 'draw'));
      });
    }
    return p.hp < p.maxHp ? 'heal' : 'draw';
  }

  async function triggerFast(p, card, targets) {
    if (!p || !p.alive || G.quit || G.gameOver) return;
    if (!hasSkill(p, FAST)) return;
    const turnNo = Number(G.turnNo || 0);
    if (p._xhFastTurn === turnNo) return;
    const ts = Array.isArray(targets) ? targets.filter(Boolean) : [];
    const hasOther = ts.some(t => t !== p);
    const hasSelf = ts.includes(p);
    if (!hasOther && !hasSelf) return;
    p._xhFastTurn = turnNo;
    log(`${p.name} 发动【${FAST}】。`, 'skill');
    if (hasOther) grantDraw(p, 1, `${FAST}①`);
    if (hasSelf) {
      const choice = await askFastChoice(p);
      if (G.quit || !p.alive) return;
      if (choice === 'heal') {
        if (p.hp < p.maxHp) {
          p.hp++;
          log(`${p.name}·${FAST}：回复 1 点体力（${p.hp}/${p.maxHp}）。`, 'heal');
        } else {
          log(`${p.name}·${FAST}：体力已满，回复效果未生效。`, 'sys');
        }
        render();
      } else {
        grantDraw(p, 2, `${FAST}②`);
      }
      await sleep(180);
    }
  }

  // ------------------------------------------------------------------
  // 额外使用牌：通用小工具
  // ------------------------------------------------------------------
  const NO_TARGET_CARDS = new Set(['桃', '酒', '无中生有', '桃园结义', '五谷丰登', '南蛮入侵', '万箭齐发']);

  function withPlayTurn(p, fn) {
    const saved = {
      current: G.current,
      phase: G.phase,
      isAnimating: G.isAnimating,
      turnEnding: G.turnEnding,
      awaitingResponse: G.awaitingResponse,
      modalOpen: G.modalOpen,
      actionState: G.actionState,
      usedSha: p.usedSha,
    };
    G.current = G.players.indexOf(p);
    G.phase = '出牌';
    G.isAnimating = false;
    G.turnEnding = false;
    G.awaitingResponse = false;
    G.modalOpen = false;
    p.usedSha = 0;
    try {
      return fn();
    } finally {
      G.current = saved.current;
      G.phase = saved.phase;
      G.isAnimating = saved.isAnimating;
      G.turnEnding = saved.turnEnding;
      G.awaitingResponse = saved.awaitingResponse;
      G.modalOpen = saved.modalOpen;
      G.actionState = saved.actionState;
      p.usedSha = saved.usedSha;
    }
  }

  function freeCardOptions(p) {
    if (!p || !p.alive || !Array.isArray(p.hand)) return [];
    return withPlayTurn(p, () => {
      const out = [];
      p.hand.forEach((card, idx) => {
        if (!card) return;
        const sub = (typeof effectiveSub === 'function' ? effectiveSub(card) : (card.sub || card.name || ''));
        if (sub === '闪' || sub === '无懈可击') return;
        const maxTargets = typeof targetCountForSub === 'function' ? targetCountForSub(sub) : 0;
        const AS = {
          type: 'card', cardIdx: idx, maxTargets, selectedTargets: [],
          convertedSub: null, isFire: false, skillName: null,
        };
        if (card.type === '装备') {
          out.push({
            cardId: card.id, cardIdx: idx, name: card.name || '装备',
            sub, type: card.type, suit: card.suit || '', point: card.point || '', targets: [],
          });
          return;
        }
        if (maxTargets > 0) {
          let valid = [];
          try { valid = Array.from(getPlayTargets(p, AS)); } catch (e) { valid = []; }
          if (!valid.length) return;
          out.push({
            cardId: card.id, cardIdx: idx, name: card.name || sub,
            sub, type: card.type, suit: card.suit || '', point: card.point || '',
            targets: valid.map(i => ({
              seat: G.players[i].seat != null ? G.players[i].seat : i,
              index: i,
              name: G.players[i].name, hero: G.players[i].hero,
            })),
          });
          return;
        }
        if (!NO_TARGET_CARDS.has(sub)) return;
        let ok = false;
        try { ok = canConfirmCard(p, AS); } catch (e) { ok = false; }
        if (!ok) return;
        out.push({
          cardId: card.id, cardIdx: idx, name: card.name || sub,
          sub, type: card.type, suit: card.suit || '', point: card.point || '', targets: [],
        });
      });
      return out;
    });
  }

  function cardLabelHtml(c) {
    const meta = `${c.sub || c.type || ''}${c.suit || c.point ? ` · ${c.suit || ''}${c.point || ''}` : ''}`;
    return `<div class="choose-card" data-card-id="${esc(c.cardId)}">
      <div class="cc-name">${esc(c.name)}</div><div class="cc-meta">${esc(meta)}</div></div>`;
  }

  function targetLabelHtml(t) {
    return `<div class="choose-card" data-seat="${esc(t.seat)}">
      <div class="cc-name">${esc(t.name || '玩家')}</div><div class="cc-meta">${esc(t.hero || '')}</div></div>`;
  }

  async function chooseFreeLocal(p, options) {
    if (!options.length) return null;
    const card = await new Promise(resolve => {
      openModal({
        title: BINGUI,
        subtitle: `${p.name}：是否立即使用一张牌？`,
        wide: true,
        closable: true,
        body: `<div class="dim" style="margin-bottom:8px">选择一张手牌使用；也可以取消。</div>
          <div class="modal-scroll"><div class="choose-grid" id="xhFreeGrid">${options.map(cardLabelHtml).join('')}</div></div>`,
        buttons: [{ text: '取消', value: null, cls: 'ghost' }],
        build: (content, close) => {
          content.querySelectorAll('#xhFreeGrid .choose-card').forEach(el => {
            el.onclick = () => {
              try { sound('click'); } catch (e) { /* 忽略 */ }
              close(options.find(o => String(o.cardId) === String(el.dataset.cardId)) || null);
            };
          });
        },
      }).then(resolve);
    });
    if (!card) return null;
    if (!card.targets || !card.targets.length) return { cardId: card.cardId, targetSeat: null };
    const seat = await new Promise(resolve => {
      openModal({
        title: BINGUI,
        subtitle: `选择【${card.name}】的目标`,
        wide: true,
        closable: true,
        body: `<div class="choose-grid" id="xhTargetGrid">${card.targets.map(targetLabelHtml).join('')}</div>`,
        buttons: [{ text: '取消', value: null, cls: 'ghost' }],
        build: (content, close) => {
          content.querySelectorAll('#xhTargetGrid .choose-card').forEach(el => {
            el.onclick = () => {
              try { sound('click'); } catch (e) { /* 忽略 */ }
              close(Number(el.dataset.seat));
            };
          });
        },
      }).then(resolve);
    });
    if (seat == null) return null;
    return { cardId: card.cardId, targetSeat: seat };
  }

  function aiFreePick(options) {
    if (!options.length) return null;
    const card = options[0];
    const target = card.targets && card.targets.length ? card.targets[0] : null;
    return { cardId: card.cardId, targetSeat: target ? target.seat : null };
  }

  async function useFreeCard(p, cardId, targetSeat) {
    if (!p || !p.alive || G.quit || G.gameOver) return false;
    const card = (p.hand || []).find(c => c && String(c.id) === String(cardId));
    if (!card) return false;
    const idx = p.hand.indexOf(card);
    if (idx < 0) return false;
    const sub = (typeof effectiveSub === 'function' ? effectiveSub(card) : (card.sub || card.name || ''));
    const maxTargets = typeof targetCountForSub === 'function' ? targetCountForSub(sub) : 0;
    let targetIdx = -1;
    if (targetSeat != null) {
      targetIdx = G.players.findIndex((q, i) => {
        if (!q) return false;
        if (q.seat != null) return Number(q.seat) === Number(targetSeat);
        return i === Number(targetSeat);
      });
    }
    const AS = freshActionState();
    AS.type = 'card';
    AS.cardIdx = idx;
    AS.maxTargets = maxTargets;
    AS.selectedTargets = targetIdx >= 0 ? [targetIdx] : [];
    AS.convertedSub = null;
    AS.isFire = false;
    const saved = {
      current: G.current, phase: G.phase, isAnimating: G.isAnimating,
      turnEnding: G.turnEnding, awaitingResponse: G.awaitingResponse,
      modalOpen: G.modalOpen, actionState: G.actionState, usedSha: p.usedSha,
    };
    G.current = G.players.indexOf(p);
    G.phase = '出牌';
    G.isAnimating = false;
    G.turnEnding = false;
    G.awaitingResponse = false;
    G.modalOpen = false;
    p.usedSha = 0;
    render();
    try {
      await executePlayCard(p, AS, { outOfTurn: true });
    } catch (e) {
      console.warn('[神夏侯渊] 额外使用牌失败', e);
    } finally {
      G.current = saved.current;
      G.phase = saved.phase;
      G.isAnimating = saved.isAnimating;
      G.turnEnding = saved.turnEnding;
      G.awaitingResponse = saved.awaitingResponse;
      G.modalOpen = saved.modalOpen;
      G.actionState = saved.actionState;
      p.usedSha = saved.usedSha;
      render();
    }
    // 牌如果还留在手里，说明 executePlayCard 因状态/目标原因没有真正打出
    return !p.hand.includes(card);
  }

  // ------------------------------------------------------------------
  // 兵贵神速
  // ------------------------------------------------------------------
  let binguiDepth = 0;
  async function triggerBinggui(usedBy) {
    if (G.quit || G.gameOver || binguiDepth > 0) return;
    const p = xiahouAlive();
    if (!p || p === usedBy || !p.hand || !p.hand.length) return;
    const options = freeCardOptions(p);
    if (!options.length) return;
    // 兵贵神速触发/额外用牌窗口打开时播放快速拔刀
    playBinguiSound();
    let pick = null;
    if (p.control === 'remote') {
      try {
        const res = await requestRemote('xiahou_free', {
          title: BINGUI,
          subtitle: `${p.name}：是否立即使用一张牌？`,
          cards: options,
        }, p.seat);
        pick = res && res.value ? res.value : null;
      } catch (e) {
        pick = null;
      }
    } else if (p.control === 'local' || p.isHuman) {
      pick = await chooseFreeLocal(p, options);
    } else {
      pick = aiFreePick(options);
    }
    if (!pick) return;
    binguiDepth++;
    try {
      const used = await useFreeCard(p, pick.cardId, pick.targetSeat);
      if (!used) toast('兵贵神速：这张牌现在不能使用（目标或状态已变化）', true);
    } finally {
      binguiDepth--;
    }
  }

  // ------------------------------------------------------------------
  // 朋友端：额外使用牌 / 唯快不破选择
  // ------------------------------------------------------------------
  function guestFree(msg) {
    const id = msg.id;
    const payload = msg.payload || {};
    const cards = Array.isArray(payload.cards) ? payload.cards : [];
    NET.currentRequest = { id, kind: msg.kind, payload };
    (async () => {
      const card = await new Promise(resolve => {
        openModal({
          title: payload.title || BINGUI,
          subtitle: payload.subtitle || '选择一张牌使用',
          wide: true,
          closable: true,
          body: `<div class="dim" style="margin-bottom:8px">选择一张手牌使用；也可以取消。</div>
            <div class="modal-scroll"><div class="choose-grid" id="xhGuestFree">${cards.map(cardLabelHtml).join('')}</div></div>`,
          buttons: [{ text: '取消', value: null, cls: 'ghost' }],
          build: (content, close) => {
            content.querySelectorAll('#xhGuestFree .choose-card').forEach(el => {
              el.onclick = () => {
                try { sound('click'); } catch (e) { /* 忽略 */ }
                close(cards.find(o => String(o.cardId) === String(el.dataset.cardId)) || null);
              };
            });
          },
        }).then(resolve);
      });
      if (!card) { sendReply(id, null); return; }
      if (!card.targets || !card.targets.length) {
        sendReply(id, { cardId: card.cardId, targetSeat: null });
        return;
      }
      const seat = await new Promise(resolve => {
        openModal({
          title: payload.title || BINGUI,
          subtitle: `选择【${card.name}】的目标`,
          wide: true,
          closable: true,
          body: `<div class="choose-grid" id="xhGuestTarget">${card.targets.map(targetLabelHtml).join('')}</div>`,
          buttons: [{ text: '取消', value: null, cls: 'ghost' }],
          build: (content, close) => {
            content.querySelectorAll('#xhGuestTarget .choose-card').forEach(el => {
              el.onclick = () => {
                try { sound('click'); } catch (e) { /* 忽略 */ }
                close(Number(el.dataset.seat));
              };
            });
          },
        }).then(resolve);
      });
      if (seat == null) sendReply(id, null);
      else sendReply(id, { cardId: card.cardId, targetSeat: seat });
    })().catch(e => { console.warn('[神夏侯渊] 额外使用牌窗口失败', e); sendReply(id, null); });
  }

  function guestChoice(msg) {
    const id = msg.id;
    const payload = msg.payload || {};
    NET.currentRequest = { id, kind: msg.kind, payload };
    const options = Array.isArray(payload.options) ? payload.options : [];
    openModal({
      title: payload.title || FAST,
      subtitle: payload.subtitle || '',
      body: `<div class="dim">${esc(payload.body || '请选择一项。')}</div>`,
      closable: false,
      buttons: options.map(o => ({ text: o.text, value: o.value, cls: '' })),
    }).then(value => sendReply(id, value == null ? 'draw' : value));
  }

  function installGuestNetHooks() {
    const orig = window.handleRemoteRequest;
    if (typeof orig === 'function') {
      window.handleRemoteRequest = function (msg) {
        if (msg && msg.kind === 'xiahou_free') { guestFree(msg); return; }
        if (msg && msg.kind === 'xiahou_choice') { guestChoice(msg); return; }
        return orig.apply(this, arguments);
      };
    }
  }

  // ------------------------------------------------------------------
  // 房主端 hook
  // ------------------------------------------------------------------
  function installHostHooks() {
    const origExecute = window.executePlayCard;
    if (typeof origExecute === 'function') {
      window.executePlayCard = async function (actor, action, opts) {
        const p = actor || G.players[0];
        const AS = action || G.actionState;
        let card = null;
        let targets = [];
        let willUse = false;
        try {
          if (p && AS && AS.type === 'card' && p.hand[AS.cardIdx]) {
            card = p.hand[AS.cardIdx];
            targets = inferTargets(p, card, AS.selectedTargets);
            willUse = !!(card && p.hand.includes(card) && canConfirmCard(p, AS));
          }
        } catch (e) { willUse = false; }
        if (willUse && isX(p)) {
          try { await triggerFast(p, card, targets); } catch (e) { console.warn('[神夏侯渊] 唯快不破失败', e); }
        }
        return await origExecute.apply(this, arguments);
      };
    }

    const origAi = window.aiUseCard;
    if (typeof origAi === 'function') {
      window.aiUseCard = async function (p, card, target) {
        const targets = inferTargets(p, card, target ? [G.players.indexOf(target)] : []);
        if (isX(p)) {
          try { await triggerFast(p, card, targets); } catch (e) { console.warn('[神夏侯渊] 唯快不破失败', e); }
        }
        return await origAi.apply(this, arguments);
      };
    }

    // useCard 是引擎在所有“使用牌”结算结束后统一触发的事件；
    // 它同时覆盖普通出牌、AI 出牌和技能视为使用牌，而且不会把响应“打出”算进来。
    const origFire = window.fireCustomEvent;
    if (typeof origFire === 'function') {
      window.fireCustomEvent = async function (ev, ctx) {
        const ret = await origFire.apply(this, arguments);
        try {
          if (ev === 'useCard' && ctx && ctx.source && !G.quit && !G.gameOver) {
            const sourced = ctx.source;
            const targets = Array.isArray(ctx.targets) ? ctx.targets : (ctx.target ? [ctx.target] : []);
            if (isX(sourced)) {
              // 技能“视为使用牌”等没有经过 executePlayCard 的使用，补一次唯快不破
              if (!sourced._xhFastTurn || sourced._xhFastTurn !== Number(G.turnNo || 0)) {
                await triggerFast(sourced, ctx.card, targets);
              }
            } else {
              await triggerBinggui(sourced);
            }
          }
        } catch (e) {
          console.warn('[神夏侯渊] useCard 事件处理失败', e);
        }
        return ret;
      };
    }
  }

  // ------------------------------------------------------------------
  // 注册
  // ------------------------------------------------------------------
  function registerHero() {
    try {
      if (CUSTOM_HEROES[XH]) wsUnregisterHero(XH);
    } catch (e) { /* 忽略 */ }
    try { WS_SAVED = (WS_SAVED || []).filter(x => x && x.name !== XH); } catch (e) { /* 忽略 */ }
    const def = {
      name: XH,
      title: '谁与争锋',
      kingdom: '神',
      gender: 'male',
      hp: 4,
      portrait: '渊',
      skills: [
        {
          name: BINGUI, kind: '触发', blocks: [],
          desc: '当其他角色使用了一张牌的结算结束后，你可以立即使用一张牌。',
        },
        {
          name: FAST, kind: '触发', blocks: [],
          desc: '每个角色的回合限一次，当你使用一张牌时：①若目标包括其他角色，你摸一张牌；②若目标包括你自己，你可以回复1点体力或摸两张牌。',
        },
      ],
    };
    wsRegisterHero(def);
    try {
      const pub = wsPublicHero(CUSTOM_HEROES[XH]);
      const i = WS_SAVED.findIndex(x => x && x.name === XH);
      if (i >= 0) WS_SAVED[i] = pub; else WS_SAVED.push(pub);
    } catch (e) { /* 忽略 */ }
    // 候选池 hook 链式包裹，避免覆盖其他 MOD 的 hook
    const prevHook = window.SGS_HERO_POOL_HOOK;
    window.SGS_HERO_POOL_HOOK = function (pool, mode) {
      let out = Array.isArray(pool) ? pool.slice() : [];
      try {
        if (typeof prevHook === 'function') {
          const p2 = prevHook(pool, mode);
          if (Array.isArray(p2)) out = p2.slice();
        }
      } catch (e) { /* 忽略 */ }
      if (HEROES[XH] && !out.includes(XH)) {
        if (out.length >= 5) out.pop();
        out.push(XH);
      }
      return out.slice(0, 5);
    };
  }

  function boot() {
    registerHero();
    installHostHooks();
    installGuestNetHooks();
    try { if (typeof preloadSfxFile === 'function') preloadSfxFile(BINGUI_AUDIO); } catch (e) { /* 忽略 */ }
    render();
    log(`MOD「神夏侯渊」已加载：${XH}（${MOD_VERSION}）。`, 'sys');
  }

  window.SGS_XIAHOU = {
    version: MOD_VERSION,
    get xiahou() { return xiahouAlive(); },
    inferTargets,
    freeCardOptions,
    useFreeCard,
    triggerFast,
    triggerBinggui,
    playBinguiSound,
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();


