/* ============================================================
   MOD：银狼
   ------------------------------------------------------------
   银狼 / 朋克洛德的骇客 / 崩 / 3 体力
     · 注入：摸牌阶段改为查看牌堆顶7张，取走一种花色的全部牌，其余排序放回牌堆顶。
     · 黑箱：出牌阶段限一次，展示手牌；本回合符合条件的牌无次数/距离限制，
             先放入黑箱队列，等到下一个“未发动注入”的出牌阶段开始时依次结算。
     · 禁止访问：其他角色计算与银狼的距离时 +（已损体力+1）。
   ============================================================ */
(function () {
  'use strict';

  const MOD_VERSION = '1.1.0';
  const YL = '银狼';
  const TITLE = '朋克洛德的骇客';
  const SUITS = { '♠': '黑桃', '♥': '红桃', '♣': '梅花', '♦': '方片' };
  const DELAYED = ['乐不思蜀', '兵粮寸断', '闪电'];
  const SUIT_ORDER = ['♠', '♥', '♣', '♦'];

  function lostHp(p) {
    return Math.max(0, (Number(p && p.maxHp) || 0) - (Number(p && p.hp) || 0));
  }
  function isHostSide() {
    return !(typeof isOnlineGuest === 'function' && isOnlineGuest());
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function cardText(c) {
    if (!c) return '?';
    return `${c.name || '牌'}${c.suit || ''}${c.point || ''}`;
  }
  function updateSaved() {
    try {
      const def = CUSTOM_HEROES[YL];
      if (!def || typeof wsPublicHero !== 'function') return;
      const pub = wsPublicHero(def);
      const i = WS_SAVED.findIndex(x => x.name === YL);
      if (i >= 0) WS_SAVED[i] = pub; else WS_SAVED.push(pub);
    } catch (e) { console.warn('[银狼] 更新武将资料失败', e); }
  }

  // ------------------------------------------------------------------
  // 牌性判断
  // ------------------------------------------------------------------
  function isBlackboxCard(card) {
    if (!card) return false;
    if (card.type === '装备') return false;
    const sub = effectiveSub(card) || card.sub || card.name || '';
    if (['桃', '酒', '闪', '无懈可击'].includes(sub)) return false;
    // 实际牌堆里基本牌 type 为「基本」（不是「基本牌」）；兼容两种写法。
    if (card.type === '基本' || card.type === '基本牌') return true;
    if (card.type === '锦囊') return !DELAYED.includes(sub);
    return false;
  }

  function unrestrictedCard(p, card) {
    return !!(p && p.hero === YL && p.flags && p.flags.yinlangBlackbox && isBlackboxCard(card));
  }

  // ------------------------------------------------------------------
  // 黑箱：队列存储 / 顺序结算
  // ------------------------------------------------------------------
  function discardQueuedItem(item) {
    const c = item && item.card;
    if (!c) return;
    c._ylQueued = false;
    if (!G.discard.includes(c)) G.discard.push(c);
  }

  function discardQueue(p, reason) {
    if (!p || !Array.isArray(p._ylQueue) || !p._ylQueue.length) return;
    const q = p._ylQueue.splice(0);
    q.forEach(discardQueuedItem);
    addLog(`${p.name}·黑箱：${reason || '队列清除'}，${q.length} 张牌进入弃牌堆。`, 'sys');
    renderAll();
  }

  function validYlTarget(card, t) {
    if (!t || !t.alive) return false;
    const sub = effectiveSub(card);
    if ((sub === '杀' || sub === '火杀' || sub === '雷杀' || sub === '决斗') && t.hero === '诸葛亮' && t.hand.length === 0) return false;
    if (sub === '过河拆桥' && !(t.hand.length || t.equip.length || t.judgeArea.length)) return false;
    if (sub === '顺手牵羊' && !(t.hand.length || t.equip.length)) return false;
    return true;
  }

  async function resolveQueue(p) {
    if (!p || p.hero !== YL || !p.alive) return;
    if (p._ylResolving) return;
    const q = Array.isArray(p._ylQueue) ? p._ylQueue.splice(0) : [];
    if (!q.length) return;
    p._ylResolving = true;
    addLog(`${p.name}·黑箱：进入独立结算流程，按放入顺序依次结算 ${q.length} 张牌。`, 'skill');
    renderAll();
    await sleep(260);
    for (let i = 0; i < q.length; i++) {
      const item = q[i];
      if (G.quit || G.gameOver || !p.alive) {
        discardQueuedItem(item);
        for (let j = i + 1; j < q.length; j++) discardQueuedItem(q[j]);
        break;
      }
      const card = item.card;
      const sub = effectiveSub(card);
      const stored = (Array.isArray(item.targets) ? item.targets.slice() : (item.target ? [item.target] : [])).filter(Boolean);
      const valid = stored.filter(t => validYlTarget(card, t));
      if (stored.length && !valid.length) {
        discardQueuedItem(item);
        addLog(`黑箱：【${sub}】所有目标均已不合法，进入弃牌堆。`, 'sys');
        renderAll();
        await sleep(220);
        continue;
      }
      let target = item.target || null;
      if (target && !valid.includes(target)) target = null;
      if (!target && valid.length === 1 && ['杀', '火杀', '雷杀', '决斗', '过河拆桥', '顺手牵羊', '乐不思蜀', '兵粮寸断'].includes(sub)) {
        target = valid[0];
      }
      const opts = Object.assign({}, item.opts || {}, { targets: valid });
      addLog(`黑箱结算（${i + 1}/${q.length}）：【${sub}】${target ? ` → ${target.name}` : ''}`, 'hl');
      // 这些牌是在之前的回合“使用”的；延迟结算不应占用当前回合的【杀】次数。
      const usedShaBefore = p.usedSha || 0;
      try {
        await origResolveCard(p, card, target, opts);
      } catch (e) {
        console.error('[银狼] 黑箱结算失败', e);
        addLog(`黑箱：【${sub}】结算出错，进入弃牌堆。`, 'sys');
      } finally {
        p.usedSha = usedShaBefore;
      }
      card._ylQueued = false;
      if (!G.discard.includes(card) && !cardInPlay(card)) G.discard.push(card);
      renderAll();
      await sleep(280);
      if (G.quit || G.gameOver || !p.alive) {
        for (let j = i + 1; j < q.length; j++) discardQueuedItem(q[j]);
        break;
      }
    }
    p._ylResolving = false;
    renderAll();
  }

  async function onPlayPhaseStart(p) {
    if (!p || p.hero !== YL || !p.alive) return;
    if (p.flags && p.flags.yinlangInjected) return;
    if (!Array.isArray(p._ylQueue) || !p._ylQueue.length) return;
    await resolveQueue(p);
  }

  async function activateBlackbox(p) {
    if (!p || p.hero !== YL || !p.alive) return;
    if (p.flags.yinlangBlackboxUsed) {
      toast('本回合已经发动过【黑箱】', true);
      return;
    }
    p.flags.yinlangBlackboxUsed = true;
    p.flags.yinlangBlackbox = true;
    const handText = p.hand.length ? p.hand.map(cardText).join('、') : '（无）';
    addLog(`${p.name}·黑箱：展示所有手牌（${handText}）。本回合使用除桃、酒外的非延时类锦囊和基本牌无次数、距离限制，并进入独立结算流程。`, 'skill');
    renderAll();
  }

  // ------------------------------------------------------------------
  // 注入：替换摸牌阶段
  // ------------------------------------------------------------------
  let origDrawPhaseCards = null;

  function restoreTopCards(cards) {
    for (let i = cards.length - 1; i >= 0; i--) G.deck.push(cards[i]);
  }

  function cardViewForInject(c) {
    return { id: c.id, name: c.name, suit: c.suit, point: c.point, red: !!c.red };
  }

  function aiInjectChoice(cards) {
    if (!cards || cards.length < 2) return { skip: true };
    const counts = {};
    cards.forEach(c => { counts[c.suit] = (counts[c.suit] || 0) + 1; });
    let best = null, bestN = 0;
    for (const s of SUIT_ORDER) {
      if ((counts[s] || 0) > bestN) { best = s; bestN = counts[s]; }
    }
    if (!best || bestN < 2) return { skip: true };
    const remaining = cards.filter(c => c.suit !== best);
    return { suit: best, orderIds: remaining.map(c => c.id) };
  }

  function injectModal(cards) {
    return new Promise(resolve => {
      let suit = null;
      let order = [];
      openModal({
        title: '注入',
        subtitle: `查看牌堆顶 ${cards.length} 张`,
        wide: true,
        closable: false,
        body: `<div class="dim" style="margin-bottom:8px">先选择一种花色取走该花色全部牌；上方牌堆顶牌会高亮对应花色的牌，其余牌可调整顺序后放回牌堆顶。</div>
          <div id="ylSuitPick" style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:8px 0 12px"></div>
          <div class="dim" style="margin-bottom:4px">牌堆顶 ${cards.length} 张（从上到下）</div>
          <div class="modal-scroll" style="max-height:210px"><div class="choose-grid" id="ylAllCards"></div></div>
          <div class="dim" id="ylRemainTip" style="margin:8px 0 6px"></div>
          <div class="modal-scroll"><div id="ylOrderList"></div></div>`,
        buttons: [{ text: '不发动', value: { skip: true }, cls: 'ghost' }],
        build: (content, close) => {
          const suitBox = content.querySelector('#ylSuitPick');
          const allBox = content.querySelector('#ylAllCards');
          const remainTip = content.querySelector('#ylRemainTip');
          const orderBox = content.querySelector('#ylOrderList');
          const actions = content.querySelector('.modal-actions');
          const ok = document.createElement('button');
          ok.className = 'btn primary';
          ok.textContent = '取走并放回';
          ok.disabled = true;
          actions.appendChild(ok);
          ok.onclick = () => {
            if (!suit) return;
            try { sound('click'); } catch (e) { /* 忽略 */ }
            close({ suit, orderIds: order.map(c => c.id) });
          };
          const render = () => {
            // 四个花色选项始终显示；文本明确写出“选择该花色”。
            suitBox.innerHTML = SUIT_ORDER.map(s => {
              const n = cards.filter(c => c.suit === s).length;
              return `<button type="button" class="btn small ${suit === s ? 'primary' : ''}" data-suit="${s}" ${n === 0 ? 'disabled' : ''}
                style="display:flex;flex-direction:column;align-items:center;gap:2px;padding:8px 4px;line-height:1.25">
                <span style="font-size:16px;font-weight:700">${s} ${SUITS[s] || s}</span>
                <span style="font-size:10px;opacity:.8">${n} 张</span>
                <span style="font-size:10px;opacity:.95">选择该花色</span>
              </button>`;
            }).join('');
            suitBox.querySelectorAll('[data-suit]').forEach(btn => {
              btn.onclick = () => {
                try { sound('click'); } catch (e) { /* 忽略 */ }
                suit = btn.dataset.suit;
                order = cards.filter(c => c.suit !== suit);
                render();
              };
            });
            // 七张牌全部显示；所选花色对应的牌高亮并标记“取走”。
            allBox.innerHTML = cards.map(c => {
              const taken = !!suit && c.suit === suit;
              return `<div class="choose-card ${taken ? 'on' : ''}" data-card-id="${esc(String(c.id))}"
                style="${taken ? 'box-shadow:0 0 0 1px var(--gold-2),0 0 16px rgba(201,162,77,.38);' : ''}">
                <div class="cc-name" style="color:${c.red ? '#e8a0a0' : 'var(--paper)'}">${esc(c.name)}</div>
                <div class="cc-meta">${c.suit}${c.point}</div>
                ${taken ? '<div class="cc-meta" style="color:var(--gold-2);font-weight:700">取走</div>' : ''}
              </div>`;
            }).join('');
            remainTip.textContent = suit
              ? `已取走 ${suit} ${SUITS[suit] || suit} 全部 ${cards.length - order.length} 张；其余 ${order.length} 张按下方顺序放回牌堆顶（越靠上越先摸到），可继续调整。`
              : '请先选择要取走的花色。';
            orderBox.innerHTML = !suit
              ? ''
              : (order.length
                ? order.map((c, i) => `<div class="preview-card" style="display:flex;align-items:center;gap:8px;margin-bottom:5px;padding:6px 8px">
                    <span style="width:22px;color:var(--muted)">${i + 1}</span>
                    <span style="flex:1;color:${c.red ? '#e8a0a0' : '#c9d3df'}">${esc(cardText(c))}</span>
                    <button type="button" class="btn small ghost" data-up="${i}" ${i === 0 ? 'disabled' : ''}>↑</button>
                    <button type="button" class="btn small ghost" data-down="${i}" ${i === order.length - 1 ? 'disabled' : ''}>↓</button>
                  </div>`).join('')
                : '<div class="dim">其余牌为空；确认后全部取走。</div>');
            orderBox.querySelectorAll('[data-up]').forEach(btn => {
              btn.onclick = () => {
                const i = Number(btn.dataset.up);
                if (i > 0) { [order[i - 1], order[i]] = [order[i], order[i - 1]]; render(); }
              };
            });
            orderBox.querySelectorAll('[data-down]').forEach(btn => {
              btn.onclick = () => {
                const i = Number(btn.dataset.down);
                if (i < order.length - 1) { [order[i + 1], order[i]] = [order[i], order[i + 1]]; render(); }
              };
            });
            ok.disabled = !suit;
          };
          render();
        },
      }).then(resolve);
    });
  }

  async function yinlangInject(p, n) {
    if (!p || p.hero !== YL || !p.alive) return origDrawPhaseCards.apply(this, arguments);
    p.flags = p.flags || {};
    p.flags.yinlangInjected = false;
    const cards = [];
    for (let i = 0; i < 7; i++) {
      if (G.quit) break;
      const c = drawCard();
      if (!c) break;
      cards.push(c);
    }
    if (!cards.length) return await origDrawPhaseCards(p, n);

    let choice = null;
    if (p.control === 'remote' && isOnlineHost()) {
      const res = await requestRemote('yinlang_inject', { cards: cards.map(cardViewForInject), drawCount: n }, p.seat);
      choice = (res && res.value) ? res.value : { skip: true };
    } else if (p.control === 'ai' || (!p.isHuman && p.control !== 'local')) {
      choice = aiInjectChoice(cards);
    } else {
      choice = await injectModal(cards);
    }

    if (!choice || choice.skip || !choice.suit) {
      restoreTopCards(cards);
      addLog(`${p.name}·注入：未发动，正常摸牌。`, 'sys');
      return await origDrawPhaseCards(p, n);
    }

    const chosen = cards.filter(c => c.suit === choice.suit);
    if (!chosen.length) {
      restoreTopCards(cards);
      return await origDrawPhaseCards(p, n);
    }
    const remaining = cards.filter(c => c.suit !== choice.suit);
    let ordered = [];
    if (Array.isArray(choice.orderIds)) {
      ordered = choice.orderIds.map(id => remaining.find(c => String(c.id) === String(id))).filter(Boolean);
    }
    const used = new Set(ordered.map(c => String(c.id)));
    remaining.forEach(c => { if (!used.has(String(c.id))) ordered.push(c); });

    for (let i = ordered.length - 1; i >= 0; i--) G.deck.push(ordered[i]);
    p.hand.push(...chosen);
    p.flags.yinlangInjected = true;
    addLog(`${p.name}·注入：查看牌堆顶 ${cards.length} 张，取走${SUITS[choice.suit] || choice.suit}共 ${chosen.length} 张（${chosen.map(cardText).join('、') || '无'}），其余 ${ordered.length} 张按顺序放回牌堆顶。`, 'skill');
    renderAll();
    try { sound('skill'); } catch (e) { /* 忽略 */ }
    await sleep(260);
    return chosen;
  }

  // ------------------------------------------------------------------
  // 网络请求 / 包装已有引擎钩子
  // ------------------------------------------------------------------
  let origResolveCard = null;

  function installRemoteRequestHook() {
    if (typeof window.handleRemoteRequest !== 'function' || window.__ylRemoteHook) return;
    window.__ylRemoteHook = true;
    const orig = window.handleRemoteRequest;
    window.handleRemoteRequest = function (msg) {
      if (msg && msg.kind === 'yinlang_inject') {
        const cards = Array.isArray(msg.payload && msg.payload.cards) ? msg.payload.cards : [];
        injectModal(cards).then(res => sendReply(msg.id, res || { skip: true }));
        return;
      }
      return orig.apply(this, arguments);
    };
  }

  function installDrawHook() {
    if (typeof window.drawPhaseCards !== 'function' || window.__ylDrawHook) return;
    window.__ylDrawHook = true;
    origDrawPhaseCards = window.drawPhaseCards;
    window.drawPhaseCards = async function (p, n) {
      if (isHostSide() && p && p.hero === YL && p.alive) return await yinlangInject(p, n);
      return origDrawPhaseCards.apply(this, arguments);
    };
  }

  function installQueueHooks() {
    if (typeof window.resolveCard === 'function' && !window.__ylResolveHook) {
      window.__ylResolveHook = true;
      origResolveCard = window.resolveCard;
      window.resolveCard = async function (source, card, target, opts) {
        if (isHostSide() && source && source.hero === YL && source._ylInPlay
            && source.flags && source.flags.yinlangBlackbox && !source._ylResolving
            && isBlackboxCard(card)) {
          const targets = (Array.isArray(opts && opts.targets) ? opts.targets.slice() : (target ? [target] : []));
          source._ylQueue = Array.isArray(source._ylQueue) ? source._ylQueue : [];
          // 若本回合已经使用【酒】，把增伤效果跟随这张【杀】进入黑箱；
          // 否则延迟到下一回合结算时，回合标志已被清空，酒的增伤会丢失。
          if (source.flags && source.flags.jiu && (effectiveSub(card) === '杀' || effectiveSub(card) === '火杀')) {
            card._jiuBoost = true;
            source.flags.jiu = false;
          }
          const storedOpts = Object.assign({}, opts || {});
          storedOpts.targets = targets.slice();
          source._ylQueue.push({ card, target: target || null, targets, opts: storedOpts });
          card._ylQueued = true;
          addLog(`${source.name}·黑箱：将【${effectiveSub(card)}】放入黑箱（第 ${source._ylQueue.length} 张，等待结算）。`, 'skill');
          renderAll();
          await sleep(160);
          return;
        }
        return origResolveCard.apply(this, arguments);
      };
    }
    if (typeof window.executePlayCard === 'function' && !window.__ylExecuteHook) {
      window.__ylExecuteHook = true;
      const origExec = window.executePlayCard;
      window.executePlayCard = async function (actor, action, opts) {
        const p = actor || (G && G.players ? G.players[0] : null);
        if (p) {
          const prev = !!p._ylInPlay;
          p._ylInPlay = true;
          try { return await origExec.apply(this, arguments); }
          finally { p._ylInPlay = prev; }
        }
        return origExec.apply(this, arguments);
      };
    }
    if (typeof window.finalizeUsedCard === 'function' && !window.__ylFinalizeHook) {
      window.__ylFinalizeHook = true;
      const origFinalize = window.finalizeUsedCard;
      window.finalizeUsedCard = function (card) {
        if (card && card._ylQueued) return;
        return origFinalize.apply(this, arguments);
      };
    }
  }

  function ensureHeroAttr() {
    if (HEROES[YL]) HEROES[YL].unrestrictedCard = unrestrictedCard;
    if (CUSTOM_HEROES[YL]) CUSTOM_HEROES[YL].unrestrictedCard = unrestrictedCard;
    // 朋友端收到房主武将同步时会重新 wsRegisterHero，可能冲掉脚本注册的原生处理器；
    // 这里补回【黑箱】的主动/出牌阶段/阵亡处理器，保证朋友端仍能发动。
    const custom = CUSTOM_HEROES[YL];
    if (custom && Array.isArray(custom.skills)) {
      for (const sk of custom.skills) {
        if (HANDLERS[sk.name]) sk.handlers = HANDLERS[sk.name];
      }
    }
  }

  function installAttrHooks() {
    if (typeof window.wsSyncedRegister === 'function' && !window.__ylSyncHook) {
      window.__ylSyncHook = true;
      const origSync = window.wsSyncedRegister;
      window.wsSyncedRegister = function (list) {
        const r = origSync.apply(this, arguments);
        try { ensureHeroAttr(); } catch (e) { /* 忽略 */ }
        return r;
      };
    }
    if (typeof window.applyView === 'function' && !window.__ylViewHook) {
      window.__ylViewHook = true;
      const origApply = window.applyView;
      window.applyView = function (view) {
        const r = origApply.apply(this, arguments);
        try { ensureHeroAttr(); } catch (e) { /* 忽略 */ }
        return r;
      };
    }
  }

  function installDistanceHook() {
    if (typeof window.getDistance !== 'function' || window.__ylDistanceHook) return;
    window.__ylDistanceHook = true;
    const orig = window.getDistance;
    window.getDistance = function (source, target) {
      let d = orig.apply(this, arguments);
      if (target && target.hero === YL && source && source !== target && d < 90) {
        d += lostHp(target);
      }
      return d;
    };
  }

  // ------------------------------------------------------------------
  // 注册
  // ------------------------------------------------------------------
  const HERO_DEF = {
    name: YL,
    title: TITLE,
    kingdom: '崩',
    gender: 'female',
    hp: 3,
    portrait: '银',
    skills: [
      {
        name: '注入',
        desc: '摸牌阶段，你可以改为查看牌堆顶的7张牌，然后你可以取走其中一种花色的牌，然后调整其余牌的顺序并放回牌堆顶。',
        kind: '触发', blocks: [],
      },
      {
        name: '黑箱',
        desc: '出牌阶段限一次，你可以展示所有的手牌，若如此做，本回合内你使用除桃、酒外的非延时类锦囊和基本牌无次数和距离限制，且进入独立的结算流程；该流程中所有牌的结算停止在恰好出牌后，直至你进入一个回合内未发动过【注入】的出牌阶段后，将这些牌按你放入的顺序依次结算。（若一张牌的结算未完成时，所有的目标均已不合法或你阵亡，该牌进入弃牌堆）',
        kind: '主动', oncePerTurn: true, blocks: [],
      },
      {
        name: '禁止访问',
        desc: '锁定技，其他角色计算与你的距离+X。（X为你已损失的体力值）',
        kind: '锁定', blocks: [],
      },
    ],
  };

  const HANDLERS = {
    '注入': {},
    '黑箱': {
      active: async W => { await activateBlackbox(W.self); },
      playPhaseStart: async W => { await onPlayPhaseStart(W.self); },
      death: async W => {
        const p = W.self;
        if (p && p._ylQueue && p._ylQueue.length) discardQueue(p, '银狼阵亡');
      },
    },
    '禁止访问': {},
  };

  function registerHero() {
    try {
      if (CUSTOM_HEROES[YL]) wsUnregisterHero(YL);
      wsRegisterHero(HERO_DEF);
      const custom = CUSTOM_HEROES[YL];
      if (custom && Array.isArray(custom.skills)) {
        for (const sk of custom.skills) {
          if (HANDLERS[sk.name]) sk.handlers = HANDLERS[sk.name];
        }
      }
      if (HEROES[YL]) HEROES[YL].unrestrictedCard = unrestrictedCard;
      if (CUSTOM_HEROES[YL]) CUSTOM_HEROES[YL].unrestrictedCard = unrestrictedCard;
      updateSaved();    } catch (e) { console.warn('[银狼] 注册失败', e); }
  }

  function installPoolHook() {
    const prev = window.SGS_HERO_POOL_HOOK;
    if (prev && prev.__ylPoolHook) return;
    const hook = function (pool, mode) {
      let out = Array.isArray(pool) ? pool.slice() : [];
      try {
        if (typeof prev === 'function') {
          const p2 = prev(pool, mode);
          if (Array.isArray(p2)) out = p2.slice();
        }
      } catch (e) { /* 忽略 */ }
      if (HEROES[YL] && !out.includes(YL)) {
        if (out.length >= 5) out.pop();
        out.push(YL);
      }
      return out.slice(0, 5);
    };
    hook.__ylPoolHook = true;
    window.SGS_HERO_POOL_HOOK = hook;
  }

  function boot() {
    registerHero();
    ensureHeroAttr();
    installRemoteRequestHook();
    installDrawHook();
    installQueueHooks();
    installDistanceHook();
    installAttrHooks();
    installPoolHook();
    try {
      setTimeout(installPoolHook, 0);
      window.addEventListener('load', installPoolHook, { once: true });
    } catch (e) { /* 忽略 */ }
    try { addLog(`MOD「银狼」已加载：${YL}（${MOD_VERSION}）。`, 'sys'); } catch (e) { /* 忽略 */ }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();

  window.SGS_YINLANG = {
    version: MOD_VERSION,
    name: YL,
    boot,
    injectModal,
    yinlangInject,
    activateBlackbox,
    resolveQueue,
    discardQueue,
    isBlackboxCard,
    unrestrictedCard,
    installPoolHook,
  };
})();



