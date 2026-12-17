/* ============================================================
   MOD：星核猎手流萤
   ------------------------------------------------------------
   流萤的新形态（不是原来的「流萤·壳中萤火」）：
     星核猎手－流萤 / 格拉默铁骑 / 崩 / 4 体力
       · 完全燃烧（锁定）
       · 超新星过载（锁定）
       · 自破碎的天空坠落
       · 焦土作战（限定）
   ============================================================ */
(function () {
  'use strict';

  const MOD_VERSION = '1.2.0';
  const NAME = '星核猎手－流萤';
  const KINGDOM = '崩';
  const TITLE = '格拉默铁骑';

  const SFX = {
    wanquan: [
      { src: '/audio/xinghe_wanquan_energy.mp3', volume: 0.5, stopAt: 2.6 },
      { src: '/audio/xinghe_wanquan_sparkle.mp3', volume: 0.24, stopAt: 1.8 },
    ],
    supernova: [
      { src: '/audio/xinghe_supernova_shockwave.mp3', volume: 0.16, stopAt: 1.3 },
      { src: '/audio/xinghe_supernova_shatter.mp3', volume: 0.42, stopAt: 1.5 },
    ],
    skyfall: [
      { src: '/audio/xinghe_skyfall_glass.mp3', volume: 0.55, stopAt: 2.0 },
      { src: '/audio/xinghe_skyfall_heartbeat.mp3', volume: 0.3, stopAt: 3.0 },
    ],
    jiaotu: [
      { src: '/audio/xinghe_jiaotu_fire.mp3', volume: 0.5, stopAt: 2.0 },
    ],
  };

  const ART = {
    render: '/textures/xinghe/firefly_render.png',
    avatar: '/textures/xinghe/firefly_icon.png',
    bg: '/textures/xinghe/firefly_card.jpg',
    icon: {
      wanquan: '/textures/xinghe/skill_wanquan.png',
      supernova: '/textures/xinghe/skill_deathstar.png',
      skyfall: '/textures/xinghe/skill_slash.png',
      jiaotu: '/textures/xinghe/skill_jiaotu.png',
    },
  };
  const ALL_AUDIO = Object.values(SFX).flat().map(x => x.src);

  const SUPERNOVA_CARDS = new Set(['杀', '火杀', '雷杀', '决斗', '过河拆桥', '顺手牵羊']);

  function lostHp(p) {
    return Math.max(0, (Number(p && p.maxHp) || 0) - (Number(p && p.hp) || 0));
  }
  function lostPlusOne(p) {
    return lostHp(p) + 1;
  }

  function heroPlayer() {
    if (!G || !Array.isArray(G.players)) return null;
    return G.players.find(x => x && x.hero === NAME) || null;
  }
  function heroIndex() {
    const p = heroPlayer();
    return p && G && Array.isArray(G.players) ? G.players.indexOf(p) : -1;
  }
  function isHostSide() {
    return !(typeof isOnlineGuest === 'function' && isOnlineGuest());
  }

  function ensureHeroStats() {
    const h = HEROES[NAME];
    if (h) {
      h.handLimit = lostPlusOne;
      h.drawPhaseCount = lostPlusOne;
    }
    const c = CUSTOM_HEROES[NAME];
    if (c) {
      c.handLimit = lostPlusOne;
      c.drawPhaseCount = lostPlusOne;
    }
  }

  function updateSaved() {
    try {
      const def = CUSTOM_HEROES[NAME];
      if (!def || typeof wsPublicHero !== 'function') return;
      const pub = wsPublicHero(def);
      const i = WS_SAVED.findIndex(x => x.name === NAME);
      if (i >= 0) WS_SAVED[i] = pub; else WS_SAVED.push(pub);
    } catch (e) { console.warn('[星核猎手流萤] 更新武将资料失败', e); }
  }

  // ------------------------------------------------------------------
  // 音效 / 特效（第一版先用现有星穹主题音色；后续可替换为选定的素材）
  // ------------------------------------------------------------------
  function playCue(key) {
    const list = Array.isArray(SFX[key]) ? SFX[key] : (SFX[key] ? [{ src: SFX[key], volume: 0.88 }] : []);
    if (!list.length || typeof broadcastSfx !== 'function') return;
    for (const cue of list) {
      try { broadcastSfx(cue.src, { volume: cue.volume, stopAt: cue.stopAt }); } catch (e) { /* 忽略 */ }
    }
  }

  function preloadArt() {
    try {
      [ART.render, ART.avatar, ART.bg, ...Object.values(ART.icon)].forEach(src => {
        const img = new Image();
        img.src = src;
      });
    } catch (e) { /* 忽略 */ }
  }

  function injectCss() {
    if (document.getElementById('xh-fx-css')) return;
    const style = document.createElement('style');
    style.id = 'xh-fx-css';
    style.textContent = `
      #xhFxLayer{position:fixed;inset:0;z-index:9998;pointer-events:none;overflow:hidden}
      .xh-local{position:fixed;left:var(--x);top:var(--y);width:var(--size);height:var(--size);
        transform:translate(-50%,-50%);pointer-events:none}
      .xh-local .xh-ring{position:absolute;left:50%;top:50%;width:48%;height:48%;margin:-24% 0 0 -24%;
        border:1.5px solid rgba(150,255,220,.75);border-radius:50%;
        box-shadow:0 0 22px rgba(85,255,195,.35),inset 0 0 18px rgba(120,255,210,.16);
        animation:xhRing .95s ease-out forwards}
      .xh-local .xh-ring.r2{animation-delay:.1s;border-color:rgba(255,232,170,.55)}
      .xh-local .xh-ring.r3{animation-delay:.2s;border-color:rgba(255,255,255,.35)}
      .xh-local .xh-core{position:absolute;left:50%;top:50%;width:26%;height:26%;margin:-13% 0 0 -13%;border-radius:50%;
        background:radial-gradient(circle,rgba(235,255,248,.98) 0 5%,rgba(100,255,205,.8) 14%,rgba(20,190,140,.18) 45%,transparent 70%);
        box-shadow:0 0 40px 10px rgba(96,255,205,.3);animation:xhCore 1.05s ease-out forwards}
      .xh-local .xh-render{position:absolute;left:50%;top:50%;height:94%;max-width:82%;object-fit:contain;
        transform:translate(-50%,-50%);opacity:0;mix-blend-mode:screen;
        filter:drop-shadow(0 0 18px rgba(100,255,206,.36));animation:xhRender 1.2s ease-out forwards}
      .xh-local .xh-bg-disc{position:absolute;inset:6%;border-radius:50%;background-size:cover;background-position:center;
        opacity:0;mix-blend-mode:screen;filter:saturate(1.15) brightness(.85);
        -webkit-mask-image:radial-gradient(circle,#000 28%,transparent 70%);mask-image:radial-gradient(circle,#000 28%,transparent 70%);
        animation:xhBg 1.15s ease-out forwards}
      .xh-local .xh-flame{position:absolute;bottom:8%;width:11%;height:var(--fh,42%);border-radius:50% 50% 30% 30%;
        background:linear-gradient(0deg,rgba(80,255,200,0),rgba(120,255,215,.55) 35%,rgba(245,255,250,.85) 78%,rgba(255,255,255,0));
        filter:blur(5px);transform-origin:50% 100%;animation:xhFlame 1s ease-out forwards}
      .xh-local .xh-ember{position:absolute;left:var(--ex,50%);top:var(--ey,54%);width:4px;height:4px;border-radius:50%;
        background:radial-gradient(circle,#fff 0 25%,#7dffd0 55%,rgba(40,220,170,0) 76%);box-shadow:0 0 9px #78ffd2;
        animation:xhEmber 1.05s ease-out forwards}
      .xh-local .xh-shard{position:absolute;left:50%;top:50%;width:5px;height:20px;border-radius:2px;
        background:linear-gradient(180deg,rgba(255,255,255,.95),rgba(120,255,215,.55),rgba(90,255,200,0));
        box-shadow:0 0 8px rgba(130,255,220,.6);transform-origin:50% 50%;animation:xhShard .75s ease-out forwards}
      .xh-local .xh-badge{position:absolute;left:50%;top:86%;transform:translate(-50%,0);display:flex;align-items:center;gap:6px;
        padding:4px 10px 4px 6px;border:1px solid rgba(126,255,208,.24);border-radius:999px;
        background:rgba(5,18,15,.52);backdrop-filter:blur(3px);white-space:nowrap;opacity:0;animation:xhBadge 1.2s ease-out forwards}
      .xh-local.badge-above .xh-badge{top:auto;bottom:86%}
      .xh-local .xh-badge .xh-icon{width:26px;height:26px;object-fit:contain;filter:drop-shadow(0 0 7px rgba(120,255,210,.75)) brightness(1.25)}
      .xh-local .xh-badge .xh-avatar{width:21px;height:21px;border-radius:50%;background-size:cover;background-position:center;
        border:1px solid rgba(210,255,240,.6);box-shadow:0 0 10px rgba(100,255,206,.4)}
      .xh-local .xh-badge b{font-family:"STSong","SimSun",serif;font-size:15px;font-weight:400;letter-spacing:.1em;
        color:#effff9;text-shadow:0 0 12px rgba(124,255,211,.65)}
      .xh-local .xh-badge small{font-family:"Microsoft YaHei",sans-serif;font-size:9px;letter-spacing:.05em;
        color:rgba(191,255,231,.68)}
      .xh-beam{position:fixed;top:0;width:min(170px,24vw);transform:translateX(-50%);
        background:linear-gradient(180deg,transparent 0%,rgba(160,255,235,.05) 12%,rgba(150,255,230,.3) 55%,rgba(240,255,252,.85) 100%);
        filter:blur(2px);opacity:0;animation:xhBeam 1s ease-out forwards}
      .xh-local.xh-jiaotu .xh-ring{border-color:rgba(255,190,110,.72);box-shadow:0 0 22px rgba(255,160,70,.3),inset 0 0 18px rgba(255,180,90,.14)}
      .xh-local.xh-jiaotu .xh-core{background:radial-gradient(circle,rgba(255,250,230,.98) 0 5%,rgba(255,186,98,.85) 14%,rgba(230,90,30,.2) 45%,transparent 70%);box-shadow:0 0 40px 10px rgba(255,150,70,.3)}
      .xh-local.xh-jiaotu .xh-flame{background:linear-gradient(0deg,rgba(255,120,40,0),rgba(255,170,80,.58) 35%,rgba(255,245,220,.9) 78%,rgba(255,255,255,0))}
      .xh-local.xh-jiaotu .xh-ember{background:radial-gradient(circle,#fff 0 25%,#ffb45e 55%,rgba(230,80,30,0) 76%);box-shadow:0 0 9px #ff9a45}
      .xh-local.xh-jiaotu .xh-badge{border-color:rgba(255,205,140,.25);background:rgba(24,10,5,.5)}
      .xh-local.xh-jiaotu .xh-badge b{text-shadow:0 0 12px rgba(255,170,90,.65)}
      .xh-local.xh-jiaotu .xh-badge .xh-icon{filter:drop-shadow(0 0 7px rgba(255,180,95,.8)) brightness(1.2)}
      .xh-local.xh-skyfall .xh-badge{top:92%}
      .xh-local.xh-skyfall.badge-above .xh-badge{bottom:92%}
      .xh-local.xh-supernova .xh-badge b{font-size:13px}
      .xh-local.xh-supernova .xh-badge .xh-icon{width:22px;height:22px}
      @keyframes xhRing{0%{transform:scale(.32);opacity:0}22%{opacity:1}100%{transform:scale(2.15);opacity:0}}
      @keyframes xhCore{0%{transform:scale(.2);opacity:0}20%{opacity:1}68%{opacity:.75}100%{transform:scale(1.12);opacity:0}}
      @keyframes xhRender{0%{opacity:0;transform:translate(-50%,-46%) scale(.96)}24%{opacity:.34}70%{opacity:.2}100%{opacity:0;transform:translate(-50%,-52%) scale(1.01)}}
      @keyframes xhBg{0%{opacity:0;transform:scale(.93)}26%{opacity:.3}100%{opacity:0;transform:scale(1.03)}}
      @keyframes xhFlame{0%{opacity:0;transform:scaleY(.2)}28%{opacity:.88}100%{opacity:0;transform:translateY(-24px) scaleY(1.12)}}
      @keyframes xhEmber{0%{opacity:0;transform:translate(0,0) scale(.5)}16%{opacity:1}100%{opacity:0;transform:translate(var(--dx,0),var(--dy,-70px)) scale(.2)}}
      @keyframes xhShard{0%{opacity:0;transform:translate(-50%,-50%) rotate(var(--rot,0deg))}18%{opacity:1}100%{opacity:0;transform:translate(calc(-50% + var(--dx,80px)),calc(-50% + var(--dy,-50px))) rotate(calc(var(--rot,0deg) + 90deg)) scale(.45)}}
      @keyframes xhBadge{0%{opacity:0;transform:translate(-50%,5px)}16%{opacity:1;transform:translate(-50%,0)}78%{opacity:1}100%{opacity:0}}
      @keyframes xhBeam{0%{opacity:0;transform:translateX(-50%) scaleY(.12);transform-origin:50% 0}18%{opacity:.9}72%{opacity:.6}100%{opacity:0;transform:translateX(-50%) scaleY(1.02);transform-origin:50% 0}}
      @media(max-width:620px){
        .xh-local .xh-badge b{font-size:13px}.xh-local .xh-badge{padding:3px 8px 3px 5px;gap:4px}
        .xh-local .xh-badge .xh-icon{width:20px;height:20px}.xh-local .xh-badge .xh-avatar{width:17px;height:17px}
        .xh-local .xh-badge small{display:none}
      }
    `;
    document.head.appendChild(style);
  }

  function fxSeatOf(p) {
    if (!p) return 0;
    if (p.seat !== null && p.seat !== undefined && p.seat !== '') {
      const s = Number(p.seat);
      if (Number.isInteger(s) && s >= 0) return s;
    }
    return (G && Array.isArray(G.players)) ? Math.max(0, G.players.indexOf(p)) : 0;
  }

  function anchorForSeat(seat) {
    const s = Number(seat);
    let visualIdx = s;
    if (G && Array.isArray(G.players)) {
      const found = G.players.findIndex(p => p && Number(p.seat) === s);
      if (found >= 0) visualIdx = found;
    }
    if (visualIdx <= 0) return document.getElementById('playerArea') || document.getElementById('tableStage');
    const cards = document.querySelectorAll('.opponent-card');
    return cards[visualIdx - 1] || document.getElementById('playerArea') || document.getElementById('tableStage');
  }

  function showXhFxLocal(kind, label, sub, seat) {
    try {
      injectCss();
      let layer = document.getElementById('xhFxLayer');
      if (!layer) {
        layer = document.createElement('div');
        layer.id = 'xhFxLayer';
        document.body.appendChild(layer);
      }
      layer.querySelectorAll('.xh-local,.xh-beam').forEach(el => { try { el.remove(); } catch (e) { /* 忽略 */ } });
      const k = ['wanquan', 'supernova', 'skyfall', 'jiaotu'].includes(kind) ? kind : 'wanquan';
      const anchor = anchorForSeat(seat);
      const rect = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : null;
      const vw = window.innerWidth || 1280, vh = window.innerHeight || 720;
      const isArea = !!(anchor && anchor.id === 'playerArea');
      const cx = rect && rect.width ? rect.left + rect.width / 2 : vw / 2;
      const cy = rect && rect.height ? (isArea ? rect.top + rect.height * 0.30 : rect.top + rect.height / 2) : vh * 0.5;
      const baseW = rect && rect.width ? rect.width : 360;
      let size = Math.min(420, Math.max(270, baseW * 0.72));
      if (k === 'supernova') size = Math.min(240, Math.max(160, baseW * 0.82));
      if (k === 'skyfall') size = Math.min(460, Math.max(300, baseW * 0.76));
      // 锚点靠近屏幕边缘时把特效收进可视区，避免从顶部/底部被裁掉。
      const cxSafe = Math.max(size / 2 + 8, Math.min(vw - size / 2 - 8, cx));
      const cySafe = Math.max(size / 2 + 8, Math.min(vh - size / 2 - 8, cy));

      const fx = document.createElement('div');
      fx.className = 'xh-local xh-' + k + (cySafe > vh * 0.62 ? ' badge-above' : '');
      fx.style.setProperty('--x', cxSafe + 'px');
      fx.style.setProperty('--y', cySafe + 'px');
      fx.style.setProperty('--size', size + 'px');

      const icon = ART.icon[k] || ART.icon.wanquan;
      let inner = '';
      if (k === 'wanquan') {
        inner += `<img class="xh-render" src="${ART.render}" alt="">`;
        const fhs = [46, 62, 54, 72, 50, 58];
        fhs.forEach((fh, i) => {
          inner += `<i class="xh-flame" style="left:${14 + i * 13}%;--fh:${fh}%;animation-delay:${(i * 0.045).toFixed(2)}s"></i>`;
        });
      } else if (k === 'supernova' || k === 'skyfall') {
        inner += `<div class="xh-bg-disc" style="background-image:url('${ART.bg}')"></div>`;
      }
      if (k !== 'supernova') {
        inner += `<div class="xh-ring r1"></div><div class="xh-ring r2"></div><div class="xh-ring r3"></div><div class="xh-core"></div>`;
      } else {
        inner += `<div class="xh-ring r1"></div><div class="xh-ring r2"></div>`;
      }
      if (k === 'supernova') {
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2 + 0.2;
          const dist = 55 + Math.random() * 55;
          inner += `<i class="xh-shard" style="--dx:${(Math.cos(a) * dist).toFixed(0)}px;--dy:${(Math.sin(a) * dist).toFixed(0)}px;--rot:${(a * 180 / Math.PI).toFixed(0)}deg;animation-delay:${(Math.random() * 0.08).toFixed(2)}s"></i>`;
        }
      } else {
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2 + Math.random() * 0.35;
          const dx = Math.cos(a) * (30 + Math.random() * 55);
          const dy = k === 'skyfall' ? -(45 + Math.random() * 80) : (Math.sin(a) * 35 - 30 - Math.random() * 45);
          inner += `<i class="xh-ember" style="--ex:${48 + Math.random() * 8}%;--ey:${52 + Math.random() * 10}%;--dx:${dx.toFixed(0)}px;--dy:${dy.toFixed(0)}px;animation-delay:${(Math.random() * 0.28).toFixed(2)}s"></i>`;
        }
      }
      inner += `<div class="xh-badge"><img class="xh-icon" src="${icon}" alt=""><span class="xh-avatar" style="background-image:url('${ART.avatar}')"></span><b>${escapeHtml(label || '')}</b>${sub ? `<small>${escapeHtml(sub)}</small>` : ''}</div>`;
      fx.innerHTML = inner;
      layer.appendChild(fx);
      if (k === 'skyfall') {
        const beam = document.createElement('div');
        beam.className = 'xh-beam';
        beam.style.left = cxSafe + 'px';
        beam.style.height = Math.max(60, cySafe - 6) + 'px';
        layer.appendChild(beam);
      }
      setTimeout(() => {
        try { fx.remove(); } catch (e) { /* 忽略 */ }
        layer.querySelectorAll('.xh-beam').forEach(el => { try { el.remove(); } catch (e) { /* 忽略 */ } });
      }, 1450);
    } catch (e) { /* 忽略 */ }
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function showXhFx(kind, label, sub, anchorPlayer) {
    const seat = fxSeatOf(anchorPlayer || heroPlayer());
    showXhFxLocal(kind, label, sub, seat);
    try {
      if (typeof isOnlineHost === 'function' && isOnlineHost() && typeof sendNet === 'function') {
        sendNet({ t: 'event', kind: 'xh_fx', payload: { kind, label, sub, seat } });
      }
    } catch (e) { /* 忽略 */ }
  }

  function installGuestFxHook() {
    if (typeof window.handleGuestMessage !== 'function' || window.__xhFxGuestHook) return;
    window.__xhFxGuestHook = true;
    const orig = window.handleGuestMessage;
    window.handleGuestMessage = function (msg) {
      try {
        if (msg && msg.t === 'event' && msg.kind === 'xh_fx' && msg.payload) {
          showXhFxLocal(msg.payload.kind, msg.payload.label, msg.payload.sub, msg.payload.seat);
          return;
        }
      } catch (e) { /* 忽略 */ }
      return orig.apply(this, arguments);
    };
  }

  // ------------------------------------------------------------------
  // 完全燃烧：每一轮开始失去 1 点体力
  // ------------------------------------------------------------------
  async function onRoundStartWanquan(p) {
    if (!p || !p.alive || p.hero !== NAME) return;
    ensureHeroStats();
    showXhFx('wanquan', '完全燃烧', '星核猎手 · 格拉默铁骑', p);
    playCue('wanquan');
    addLog(`${p.name}·完全燃烧：每一轮开始，失去 1 点体力。`, 'skill');
    renderAll();
    await sleep(260);
    if (G.quit || G.gameOver || !p.alive) return;
    await loseHp(p, 1, '完全燃烧');
    if (G.quit || G.gameOver) return;
    ensureHeroStats();
    renderAll();
    await sleep(220);
  }

  // ------------------------------------------------------------------
  // 自破碎的天空坠落：每轮一次，敌人失去最后手牌/阵亡后额外回合
  // ------------------------------------------------------------------
  function beginSkyfallWatch(p) {
    if (!p || !p.alive || p.hero !== NAME || !G || !Array.isArray(G.players)) return;
    if (G.current !== G.players.indexOf(p)) return;
    p._xhWatch = true;
    p._xhHands = new Map();
    for (const q of G.players) {
      if (!q) continue;
      p._xhHands.set(q, Array.isArray(q.hand) ? q.hand.length : 0);
    }
  }

  function endSkyfallWatch(p) {
    if (p) p._xhWatch = false;
  }

  function checkSkyfallLastHand() {
    if (!isHostSide() || !G || !Array.isArray(G.players)) return;
    const p = heroPlayer();
    if (!p || !p.alive || !p._xhWatch || p._xhSkyfallUsed) return;
    if (G.current !== G.players.indexOf(p)) return;
    if (!(p._xhHands instanceof Map)) { beginSkyfallWatch(p); return; }
    for (const q of G.players) {
      if (!q || q === p || !q.alive) continue;
      const prev = Number(p._xhHands.get(q) || 0);
      const now = Array.isArray(q.hand) ? q.hand.length : 0;
      p._xhHands.set(q, now);
      if (prev > 0 && now === 0) {
        triggerSkyfall(p, '失去最后的手牌');
        return;
      }
    }
  }

  function triggerSkyfall(p, reason) {
    if (!p || !p.alive || p.hero !== NAME || p._xhSkyfallUsed) return;
    if (G.quit || G.gameOver) return;
    if (G.current !== G.players.indexOf(p)) return;
    p._xhSkyfallUsed = true;
    p._xhWatch = false;
    p.xhJiaotuUsed = false;
    showXhFx('skyfall', '自破碎的天空坠落', reason || '', p)
    playCue('skyfall');
    addLog(`${p.name}·自破碎的天空坠落：${reason || '条件触发'}，本回合结束后开始额外回合；焦土作战重置。`, 'skill');
    G.pendingExtraTurn = G.players.indexOf(p);
    renderAll();
  }

  function installSkyfallHooks() {
    if (typeof window.renderAll === 'function' && !window.__xhSkyfallRenderHook) {
      window.__xhSkyfallRenderHook = true;
      const origRender = window.renderAll;
      window.renderAll = function () {
        const result = origRender.apply(this, arguments);
        try { checkSkyfallLastHand(); } catch (e) { /* 忽略 */ }
        return result;
      };
    }
    if (typeof window.handleDeath === 'function' && !window.__xhSkyfallDeathHook) {
      window.__xhSkyfallDeathHook = true;
      const origDeath = window.handleDeath;
      window.handleDeath = async function (dead, killer) {
        const result = await origDeath.apply(this, arguments);
        try {
          const p = heroPlayer();
          if (p && p.alive && p._xhWatch && dead && dead !== p) triggerSkyfall(p, '其他角色阵亡');
        } catch (e) { /* 忽略 */ }
        return result;
      };
    }
  }

  // ------------------------------------------------------------------
  // 焦土作战：进入濒死时回复 2 点体力
  // ------------------------------------------------------------------
  async function onDyingJiaotu(p) {
    if (!p || !p.alive || p.hero !== NAME || p.hp > 0) return;
    if (p.xhJiaotuUsed) return;
    p.xhJiaotuUsed = true;
    const before = p.hp;
    p.hp = Math.min(p.maxHp, p.hp + 2);
    if (p.hp > 0) p.dying = false;
    showXhFx('jiaotu', '焦土作战', '限定技 · 濒死回复', p);
    playCue('jiaotu');
    addLog(`${p.name}·焦土作战：进入濒死，回复 2 点体力（${before} → ${p.hp}）。`, 'heal');
    renderAll();
    await sleep(600);
  }

  // ------------------------------------------------------------------
  // 超新星过载：对一名其他角色使用指定单指牌时，其弃置已损体力张牌
  // ------------------------------------------------------------------
  function isSupernovaCard(card) {
    if (!card) return false;
    let sub = card.sub || card.name || '';
    try { if (typeof effectiveSub === 'function') sub = effectiveSub(card) || sub; } catch (e) { /* 忽略 */ }
    return SUPERNOVA_CARDS.has(String(sub));
  }

  function discardZoneList(target) {
    const list = [];
    if (!target) return list;
    // 超新星过载按手牌数结算：手牌不足时弃置所有手牌，不涉及装备区。
    if (Array.isArray(target.hand)) {
      target.hand.forEach(c => { if (c) list.push({ zone: 'hand', card: c }); });
    }
    return list;
  }

  function zoneLabel(x) {
    if (!x || !x.card) return '';
    const zone = x.zone === 'hand' ? '手牌' : '装备';
    return `${zone} · ${x.card.name || '牌'}${x.card.suit || ''}${x.card.point || ''}`;
  }

  function chooseLocalDiscard(target, list, idx, total, title) {
    return new Promise(resolve => {
      openModal({
        title: title || '超新星过载',
        subtitle: `${target.name} 须弃置 ${total} 张牌（${idx + 1}/${total}）`,
        wide: true,
        closable: false,
        body: `<div class="dim" style="margin-bottom:8px">选择 1 张牌弃置。</div>
          <div class="modal-scroll"><div class="choose-grid">${list.map((x, i) =>
            `<div class="choose-card" data-i="${i}"><div class="cc-name">${escapeHtml(x.card.name || '牌')}</div>
             <div class="cc-meta">${escapeHtml(zoneLabel(x))}</div></div>`).join('')}</div></div>`,
        build: (content, close) => {
          content.querySelectorAll('.choose-card').forEach(el => {
            el.onclick = () => {
              try { sound('click'); } catch (e) { /* 忽略 */ }
              close(list[Number(el.dataset.i)]);
            };
          });
        },
      }).then(resolve);
    });
  }

  async function chooseDiscardForSupernova(target, idx, total) {
    const list = discardZoneList(target);
    if (!list.length) return null;
    if (target.control === 'remote') {
      const entries = list.map((x, i) => ({
        idx: i,
        zone: x.zone,
        label: x.card.name || '牌',
        meta: zoneLabel(x),
        group: 'self',
      }));
      const res = await requestRemote('zone', {
        title: '超新星过载',
        subtitle: `${target.name} 须弃置 ${total} 张牌（${idx + 1}/${total}）`,
        entries,
        hint: '超新星过载：请选择要弃置的牌。',
        noCancel: true,
      }, target.seat);
      if (!res || !res.value || res.value.value == null) return null;
      return list[Number(res.value.value)] || null;
    }
    if (target.control === 'local' || target.isHuman) {
      return await chooseLocalDiscard(target, list, idx, total, '超新星过载');
    }
    return list[Math.floor(Math.random() * list.length)] || null;
  }

  async function triggerSupernova(source, target, card) {
    if (!source || !target || source === target || !source.alive || !target.alive) return;
    if (source.hero !== NAME || !isSupernovaCard(card)) return;
    const count = Math.max(1, lostHp(source));
    showXhFx('supernova', '超新星过载', `${target.name} 弃置 ${count} 张牌`, target);
    playCue('supernova');
    addLog(`${source.name}·超新星过载：对 ${target.name} 使用${card.name || ''}，其须弃置 ${count} 张牌。`, 'skill');
    let discarded = 0;
    for (let i = 0; i < count; i++) {
      const pick = await chooseDiscardForSupernova(target, i, count);
      if (!pick) break;
      const zone = pick.zone === 'equip' ? target.equip : target.hand;
      const pos = Array.isArray(zone) ? zone.indexOf(pick.card) : -1;
      if (pos < 0) break;
      zone.splice(pos, 1);
      discardCards([pick.card]);
      discarded++;
      addLog(`超新星过载：${target.name} 弃置${zoneLabel(pick)}。`, 'skill');
      renderAll();
      await sleep(130);
    }
    if (!discarded) addLog('超新星过载：目标没有可弃置的牌。', 'sys');
    renderAll();
  }

  function installSupernovaHook() {
    if (typeof window.resolveCard !== 'function' || window.__xhSupernovaHook) return;
    window.__xhSupernovaHook = true;
    const origResolve = window.resolveCard;
    window.resolveCard = async function (source, card, target, opts) {
      if (isHostSide()) {
        try {
          await triggerSupernova(source, target, card);
        } catch (e) { console.warn('[星核猎手流萤] 超新星过载结算失败', e); }
        if (G && (G.quit || G.gameOver)) return undefined;
      }
      return origResolve.apply(this, arguments);
    };
  }

  // ------------------------------------------------------------------
  // 注册
  // ------------------------------------------------------------------
  const HERO_DEF = {
    name: NAME,
    title: TITLE,
    kingdom: KINGDOM,
    gender: 'female',
    hp: 4,
    portrait: '星',
    skills: [
      {
        name: '完全燃烧',
        desc: '锁定技，每轮开始时，你失去1点体力。你的手牌上限和摸牌阶段的摸牌数始终为你已损失的体力值+1。',
        kind: '锁定', blocks: [],
      },
      {
        name: '超新星过载',
        // 本次按用户要求只同步官方化文案，技能逻辑保持不变。
        desc: '锁定技，当你对一名其他角色使用牌时，该角色须弃置X张牌（X为你已损失的体力值且至少为1）。若其手牌数不足X张，则弃置其所有手牌。',
        kind: '锁定', blocks: [],
      },
      {
        name: '自破碎的天空坠落',
        desc: '每轮限一次，若其他角色在你的回合内失去最后的手牌或阵亡，当前回合结束后，你进行一个额外的回合。',
        kind: '触发', blocks: [],
      },
      {
        name: '焦土作战',
        desc: '限定技，当你进入濒死状态时，你可以回复2点体力。当【自破碎的天空坠落】触发时，你重置此技能。',
        kind: '限定', blocks: [],
      },
    ],
  };

  const HANDLERS = {
    '完全燃烧': {
      gameStart: async W => {
        const p = W.self;
        if (!p) return;
        ensureHeroStats();
        p.xhJiaotuUsed = false;
        p._xhSkyfallUsed = false;
        p._xhWatch = false;
      },
      roundStart: async W => { await onRoundStartWanquan(W.self); },
    },
    '超新星过载': {},
    '自破碎的天空坠落': {
      gameStart: async W => {
        const p = W.self;
        if (!p) return;
        p._xhSkyfallUsed = false;
        p._xhWatch = false;
      },
      roundStart: async W => {
        const p = W.self;
        if (p) p._xhSkyfallUsed = false;
      },
      turnStart: async W => { beginSkyfallWatch(W.self); },
      turnEnd: async W => { endSkyfallWatch(W.self); },
    },
    '焦土作战': {
      dying: async W => { await onDyingJiaotu(W.self); },
    },
  };

  function registerHero() {
    try {
      if (CUSTOM_HEROES[NAME]) wsUnregisterHero(NAME);
      wsRegisterHero(HERO_DEF);
      ensureHeroStats();
      const custom = CUSTOM_HEROES[NAME];
      if (custom && Array.isArray(custom.skills)) {
        for (const sk of custom.skills) {
          if (HANDLERS[sk.name]) sk.handlers = HANDLERS[sk.name];
        }
      }
      updateSaved();
    } catch (e) { console.warn('[星核猎手流萤] 注册失败', e); }
  }

  function installPoolHook() {
    const prev = window.SGS_HERO_POOL_HOOK;
    if (prev && prev.__xhPoolHook) return;
    const hook = function (pool, mode) {
      let out = Array.isArray(pool) ? pool.slice() : [];
      try {
        if (typeof prev === 'function') {
          const p2 = prev(pool, mode);
          if (Array.isArray(p2)) out = p2.slice();
        }
      } catch (e) { /* 忽略 */ }
      if (HEROES[NAME] && !out.includes(NAME)) {
        if (out.length >= 5) out.pop();
        out.push(NAME);
      }
      return out.slice(0, 5);
    };
    hook.__xhPoolHook = true;
    window.SGS_HERO_POOL_HOOK = hook;
  }

  function boot() {
    injectCss();
    preloadArt();
    try { if (typeof preloadSfxFile === 'function') ALL_AUDIO.forEach(preloadSfxFile); } catch (e) { /* 忽略 */ }
    registerHero();
    installGuestFxHook();
    installSkyfallHooks();
    installSupernovaHook();
    installPoolHook();
    ensureHeroStats();
    // 其他 MOD 可能在本 MOD 之后安装候选池 hook；等页面完全加载后再包一层，确保新武将出现在候选池。
    try {
      setTimeout(installPoolHook, 0);
      window.addEventListener('load', installPoolHook, { once: true });
    } catch (e) { /* 忽略 */ }
    try { addLog(`MOD「星核猎手流萤」已加载：${NAME}（${MOD_VERSION}）。`, 'sys'); } catch (e) { /* 忽略 */ }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();

  window.SGS_XINGHE_LIUYING = {
    version: MOD_VERSION,
    name: NAME,
    boot,
    lostHp,
    onRoundStartWanquan,
    onDyingJiaotu,
    triggerSkyfall,
    triggerSupernova,
    showXhFx,
    beginSkyfallWatch,
    ensureHeroStats,
  };
})();







