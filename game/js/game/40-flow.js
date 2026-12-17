/* 玩家开局 / 回合流程 / 胜负 / 伤害濒死（源自 V12 主脚本第 1871 行起） */
/* ============================================================
   九、玩家与开局
   ============================================================ */
function createPlayer(name, hero, identity, isHuman, opts = {}) {
  const base = HEROES[hero];
  const bonus = identity === '主公' ? 1 : 0;
  const maxHp = base.hp + bonus;
  return {
    name, hero, identity, isHuman,
    seat: opts.seat != null ? opts.seat : null,
    control: opts.control || (isHuman ? 'local' : 'ai'),
    hp: maxHp, maxHp,
    hand: [], equip: [], judgeArea: [],
    stars: [], rage: 0, yinMark: 0, nightmare: 0,
    alive: true, usedSha: 0, renDeGiven: 0, flags: {},
    fog: false, isFlipped: false, hasRebounded: false,
    dying: false, deathResolved: false,
  };
}

const NO_DLC_ENEMY_KEY = 'sgs13_no_dlc_enemy';

function noDlcEnemyEnabled() {
  try { return localStorage.getItem(NO_DLC_ENEMY_KEY) === '1'; } catch (e) { return false; }
}

function isDlcHero(name) {
  return !!(name && (CUSTOM_HEROES[name] || (HEROES[name] && HEROES[name].custom)));
}

function updateNoDlcEnemyButton() {
  const btn = $('btnNoDlcEnemy');
  if (!btn) return;
  const on = noDlcEnemyEnabled();
  btn.dataset.on = on ? '1' : '0';
  btn.classList.toggle('on', on);
  btn.textContent = `敌人不选择DLC武将：${on ? '开' : '关'}`;
  btn.title = on
    ? '已开启：单人模式中 AI 对手只从非 DLC 武将里选择；你仍然可以选择 DLC 武将。'
    : '关闭时 AI 对手也可能随机到 DLC 武将；点击可开启。';
}

function toggleNoDlcEnemy() {
  const next = !noDlcEnemyEnabled();
  try { localStorage.setItem(NO_DLC_ENEMY_KEY, next ? '1' : '0'); } catch (e) { /* 忽略 */ }
  updateNoDlcEnemyButton();
  try { sound('click'); } catch (e) { /* 忽略 */ }
  toast(next ? '已开启：敌人不会选择 DLC 武将' : '已关闭：敌人可能选择 DLC 武将');
}

try {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', updateNoDlcEnemyButton, { once: true });
  else updateNoDlcEnemyButton();
} catch (e) { /* 忽略 */ }

function startSelectPhase(mode) {
  G.mode = mode;
  let pool = shuffle(Object.keys(HEROES)).slice(0, 5);
  if (typeof window.SGS_HERO_POOL_HOOK === "function") {
    try { pool = window.SGS_HERO_POOL_HOOK(pool, typeof mode !== "undefined" ? mode : G.mode) || pool; } catch (e) { console.error("[MOD] 武将候选池 hook 失败", e); }
  }
  const list = $('heroSelectList');
  list.innerHTML = '';
  G.selectedHeroForGame = null;
  G.selectedIdentity = '主公';
  $('btnConfirmHero').disabled = true;
  const identityBox = $('identitySelectContainer');
  if (mode === 'standard' || mode === 'military8') identityBox.style.display = 'flex';
  else identityBox.style.display = 'none';

  pool.forEach(h => {
    const data = HEROES[h];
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
      $('btnConfirmHero').disabled = false;
    };
    list.appendChild(div);
  });
  navTo('screen-select');
}

function confirmHero() {
  if (!G.selectedHeroForGame) return;
  if (isOnlineGuest()) {
    sendNet({ t: 'draft_pick', hero: G.selectedHeroForGame });
    NET.actionPending = true;
    if ($('btnConfirmHero')) $('btnConfirmHero').disabled = true;
    if ($('selectSubheading')) $('selectSubheading').textContent = '已提交 · 等待房主开始…';
    return;
  }
  if (isOnlineHost()) {
    NET.hostPick = G.selectedHeroForGame;
    const remaining = (NET.draftPool || []).filter(h => h !== NET.hostPick);
    if (!remaining.length) { toast('没有可选的剩余武将', true); return; }
    if (NET.onlineSeats === 3) {
      if (!onlineSeatConnected(1)) { toast('等待 1 号朋友加入', true); return; }
      sendNetTo(1, { t: 'draft_offer', pool: remaining, hint: '房主已选 · 请选择你的武将（1 号位）' });
      if ($('btnConfirmHero')) $('btnConfirmHero').disabled = true;
      if ($('selectSubheading')) $('selectSubheading').textContent = '等待 1 号朋友选将…';
    } else {
      sendNetTo(1, { t: 'draft_offer', pool: remaining, hint: '房主已选 · 请选择你的武将' });
      if ($('btnConfirmHero')) $('btnConfirmHero').disabled = true;
      if ($('selectSubheading')) $('selectSubheading').textContent = '等待朋友选将…';
    }
    return;
  }
  const identityMode = G.mode === 'standard' || G.mode === 'military8';
  G.selectedIdentity = identityMode ? $('playerIdentitySelect').value : '混战';
  G.hideIdentities = $('hideIdentityCheckbox').checked;
  navTo('screen-game');
  initGame(G.mode, G.selectedHeroForGame, G.selectedIdentity);
}

async function initGame(mode, playerHero, playerIdentity, onlineConfig = null) {
  if (isOnlineGuest()) return;
  G.mode = mode;
  const onlineMode = !!onlineConfig;
  G.turnNo = 0;
  G.quit = false;
  G.gameOver = false;
  G.isAnimating = false;
  G.turnEnding = false;
  G.isDiscarding = false;
  G.discardBusy = false;
  G.discardCount = 0;
  G.selectedDiscardIdxs = [];
  G.pendingExtraTurn = null;
  G._roundNo = 0;
  G._roundActors = new Set();
  G.humanDead = false;
  G.playerKillCount = 0;
  G.log = [];
  G.actionState = freshActionState();
  G.epoch++;
  closeAllOverlays();
  const over = $('gameOverOverlay'); if (over) over.classList.remove('show');

  G.deck = []; G.discard = []; G.players = [];
  let id = 0;
  for (const c of CARD_POOL) {
    for (let i = 0; i < c.count; i++) {
      const suit = SUITS[randInt(4)];
      const point = POINTS[randInt(13)];
      G.deck.push({
        id: id++, name: c.name, type: c.type, sub: c.sub,
        suit, point, red: RED_SUITS.includes(suit),
        range: c.range, effect: c.effect, horse: c.horse,
        _usedAs: null, _converted: false, _taken: false,
      });
    }
  }
  shuffle(G.deck);

  let playerCount = 4;
  let identities = [];
  if (mode === 'duel') { playerCount = 2; identities = ['混战','混战']; }
  else if (mode === 'melee') { playerCount = 3; identities = ['混战','混战','混战']; }
  else if (mode === 'military8') {
    playerCount = 8;
    identities = ['主公','忠臣','忠臣','反贼','反贼','反贼','反贼','内奸'];
  } else {
    playerCount = 4;
    identities = ['主公','忠臣','反贼','内奸'];
  }

  const isIdentityMode = mode === 'standard' || mode === 'military8';
  if (isIdentityMode) {
    const idx = identities.indexOf(playerIdentity);
    if (idx >= 0) identities.splice(idx, 1);
    shuffle(identities);
  }

  if (onlineConfig) {
    const heroes = Array.isArray(onlineConfig.heroes) ? onlineConfig.heroes : [];
    const names = onlineConfig.names || ['房主', '朋友'];
    const controls = onlineConfig.controls || ['local', 'remote'];
    const onlineCount = Math.max(2, heroes.length || names.length || 2);
    for (let i = 0; i < onlineCount; i++) {
      const ctrl = controls[i] || (i === 0 ? 'local' : 'remote');
      G.players.push(createPlayer(
        names[i] || (i === 0 ? '房主' : `朋友${i}`),
        heroes[i], '混战', ctrl === 'local',
        { seat: i, control: ctrl }
      ));
    }
  } else {
    let aiPool = Object.keys(HEROES).filter(h => h !== playerHero);
    // 单人模式可选：敌人不选择 DLC/自定义武将（玩家自己的候选池不受影响）
    if (noDlcEnemyEnabled()) {
      const basePool = aiPool.filter(h => !isDlcHero(h));
      if (basePool.length) aiPool = basePool;
    }
    const used = [playerHero];
    for (let i = 0; i < playerCount; i++) {
      let hero;
      if (i === 0) hero = playerHero;
      else {
        do { hero = aiPool[randInt(aiPool.length)]; }
        while (used.includes(hero) && used.length < aiPool.length);
        used.push(hero);
      }
      const isHuman = i === 0;
      const name = isHuman ? '你' : `对手 ${i}`;
      const identity = isHuman
        ? (isIdentityMode ? playerIdentity : '混战')
        : (identities.shift() || '混战');
      G.players.push(createPlayer(name, hero, identity, isHuman));
    }
  }

  for (const p of G.players) {
    p.hand = drawCards(4);
    if (p.hero === '神吕布') p.rage = 2;
    if (p.hero === '神诸葛亮') p.stars = drawCards(7);
  }

  G.hideIdentities = onlineConfig ? false : !!G.hideIdentities;
  addLog(`对局开始 · ${MODE_NAMES[mode] || mode}`, 'sys');
  if (onlineMode) {
    addLog('联机对局：' + G.players.map(p => `${p.name}·${p.hero}（座位${p.seat}）`).join(' / '), 'hl');
  } else {
    addLog(`你的身份是【${G.players[0].identity}】，武将【${G.players[0].hero}】。`, 'hl');
  }

  if (isIdentityMode) {
    const lordIdx = G.players.findIndex(p => p.identity === '主公');
    G.current = lordIdx >= 0 ? lordIdx : 0;
  } else {
    G.current = randInt(G.players.length);
  }
  G.phase = '准备';
  renderAll();
  if (isOnlineHost()) publishState(true);
  if (!isOnlineGuest() && typeof fireCustomEvent === 'function') {
    try { await fireCustomEvent('gameStart', {}); } catch (e) { console.error(e); }
  }
  startTurn();
}

/* ============================================================
   十、回合流程
   ============================================================ */
function showTurnBanner(p) {
  const banner = $('turnBanner');
  if (!banner) return;
  banner.textContent = p.isHuman ? '你的回合' : `${p.name} 的回合`;
  banner.style.color = p.isHuman ? '#f0d58f' : '#d89a9a';
  banner.style.borderColor = p.isHuman ? 'rgba(201,162,77,.55)' : 'rgba(192,74,74,.5)';
  banner.classList.add('show');
  sound('turn');
  setTimeout(() => banner.classList.remove('show'), 900);
}

function heroDrawPhaseCount(p) {
  const h = p && HEROES[p.hero];
  if (h && typeof h.drawPhaseCount === 'function') {
    try { return Math.max(0, Number(h.drawPhaseCount(p)) || 0); } catch (e) { /* 忽略 */ }
  }
  return 2;
}

function heroHandLimit(p) {
  const h = p && HEROES[p.hero];
  if (h && typeof h.handLimit === 'function') {
    try { return Math.max(0, Number(h.handLimit(p)) || 0); } catch (e) { /* 忽略 */ }
  }
  return Math.max(0, p ? p.hp : 0);
}

async function startTurn(isExtraTurn = false) {
  if (isOnlineGuest()) return;
  if (G.gameOver || G.quit) return;
  const p = G.players[G.current];
  if (!p || !p.alive) { nextTurn(); return; }
  G.phase = '准备';
  G.turnEnding = false;
  G.isAnimating = false;
  G.isDiscarding = false;
  G.actionState = freshActionState();
  p.flags = {};
  p.usedSha = 0;
  p.renDeGiven = 0;
  p.hasRebounded = false;
  p.dying = false;

  // 轮次追踪：所有当前存活角色都行动过后，下一名新行动角色开启新一轮。
  // 额外回合不会重复开启轮次；死亡角色不会卡住轮次推进。
  const pIdx = G.players.indexOf(p);
  if (!(G._roundActors instanceof Set)) G._roundActors = new Set();
  const aliveIdxs = G.players.map((q, i) => (q && q.alive ? i : -1)).filter(i => i >= 0);
  let roundStarted = false;
  if (!G._roundNo) {
    G._roundNo = 1;
    G._roundActors.clear();
    roundStarted = true;
  } else {
    const allAliveActed = aliveIdxs.length > 0 && aliveIdxs.every(i => G._roundActors.has(i));
    // 额外回合不算新一轮；自然转回已行动角色时，才开启新一轮。
    if (allAliveActed && !isExtraTurn) {
      G._roundNo++;
      G._roundActors.clear();
      roundStarted = true;
    }
  }
  G._roundActors.add(pIdx);
  if (roundStarted && typeof fireCustomEvent === 'function') {
    try { await fireCustomEvent('roundStart', { round: G._roundNo, player: p }); } catch (e) { console.error(e); }
    if (G.quit || G.gameOver) return;
    if (!p.alive) { renderAll(); await sleep(300); if (!G.gameOver) nextTurn(); return; }
  }

  if (p.hero === '神诸葛亮') {
    const anyFog = G.players.some(q => q.fog);
    if (anyFog) addLog('【大雾】消散，直到神诸葛亮的下个回合开始。', 'sys');
    G.players.forEach(q => { q.fog = false; });
  }
  renderAll();

  // 卡芙卡·悲剧尽头的颤音：在目标回合开始前触发
  const kafka = findKafka();
  if (kafka && kafka !== p && p.yinMark > 0) {
    const skipped = await kafkaTragedy(kafka, p);
    if (G.quit || G.gameOver) return;
    if (skipped) {
      renderAll();
      await sleep(500);
      if (!G.gameOver) nextTurn();
      return;
    }
    if (!p.alive) {
      renderAll();
      await sleep(450);
      if (!G.gameOver) nextTurn();
      return;
    }
  }

  if (p.isFlipped) {
    p.isFlipped = false;
    addLog(`${p.name} 处于翻面状态，跳过此回合并翻回正面。`, 'sys');
    renderAll();
    await sleep(850);
    nextTurn();
    return;
  }

  showTurnBanner(p);
  G.phase = '准备';
  renderAll();
  await sleep(620);
  if (G.quit || G.gameOver) return;

  // 战报回合分隔 + 自定义武将【回合开始】触发
  G.turnNo = (G.turnNo || 0) + 1;
  addLog(`第 ${G.turnNo} 回合 · ${p.name}`, 'turn-sep');
  renderAll();
  if (typeof fireCustomEvent === 'function') {
    try { await fireCustomEvent('turnStart', { player: p }); } catch (e) { console.error(e); }
    if (G.quit || G.gameOver) return;
    if (!p.alive) { renderAll(); await sleep(300); if (!G.gameOver) nextTurn(); return; }
  }

  // 诸葛亮·观星
  if (p.hero === '诸葛亮') {
    await performGuanxing(p);
    if (G.quit || G.gameOver) return;
    if (!p.alive) { nextTurn(); return; }
  }

  // 判定阶段
  G.phase = '判定';
  renderAll();
  await sleep(350);
  await resolveJudgePhase(p);
  if (G.quit || G.gameOver) return;
  if (!p.alive) { renderAll(); await sleep(400); if (!G.gameOver) nextTurn(); return; }

  // 摸牌阶段
  G.phase = '摸牌';
  renderAll();
  await sleep(350);
  const drawCount = p.flags.skipDraw ? 0 : heroDrawPhaseCount(p);
  let drawn = [];
  if (drawCount > 0) {
    if (p.flags.skipDraw) addLog(`${p.name} 的摸牌阶段被跳过。`, 'sys');
    else {
      drawn = await drawPhaseCards(p, drawCount);
    }
  } else if (p.flags.skipDraw) {
    addLog(`${p.name} 的摸牌阶段被【兵粮寸断】跳过。`, 'sys');
  }
  if (p.hero === '神诸葛亮' && drawn.length > 0) {
    await performQixing(p, drawn);
    if (G.quit || G.gameOver) return;
  }
  if (!p.alive) { nextTurn(); return; }
  renderAll();
  await sleep(250);

  // 出牌阶段
  G.phase = '出牌';
  renderAll();
  if (p.flags.skipPlay) {
    addLog(`${p.name} 的出牌阶段被【乐不思蜀】跳过。`, 'sys');
    await sleep(700);
    await endTurn();
    return;
  }
  if (typeof fireCustomEvent === 'function') {
    try { await fireCustomEvent('playPhaseStart', { player: p }); } catch (e) { console.error(e); }
    if (G.quit || G.gameOver) return;
    if (!p.alive) { renderAll(); await sleep(300); if (!G.gameOver) nextTurn(); return; }
  }
  if (p.control === 'remote') {
    await remotePlayTurn(p);
  } else if (p.control === 'local' || p.isHuman) {
    updateActionUI();
  } else {
    await aiTurn(p);
  }
}

async function kafkaTragedy(kafka, target) {
  if (G.quit || !target.alive || target.yinMark <= 0) return false;
  const marks = target.yinMark;
  let choice = 'no';
  const isLocalChoice = kafka.control === 'local' || (kafka.control !== 'remote' && kafka.isHuman);
  if (kafka.control === 'remote') {
    const res = await requestRemote('kafka', { marks, targetName: target.name }, kafka.seat);
    choice = res && res.value ? res.value : 'no';
  } else if (isLocalChoice) {
    choice = await openModal({
      title: '悲剧尽头的颤音',
      subtitle: `卡芙卡 · ${target.name} 拥有 ${marks} 枚「颤音」`,
      body: `<p>回合开始前，你可以令其：</p>
        <p class="dim">1. 弃置2枚「颤音」，跳过此回合；<br>2. 进行X次判定（X为其「颤音」数），结算后其失去N点体力（N为♣/♠结果数）。</p>`,
      buttons: [
        { text: `① 弃2枚颤音，跳过回合${marks < 2 ? '（不足）' : ''}`, value:'skip', cls:'primary', disabled: marks < 2 },
        { text: `② 令其进行 ${marks} 次判定`, value:'judge' },
        { text: '不发动', value:'no', cls:'ghost' },
      ],
    });
  } else {
    const enemy = isEnemy(kafka, target);
    if (enemy && marks >= 2) {
      choice = Math.random() < 0.6 ? 'skip' : 'judge';
    } else if (enemy) {
      choice = 'judge';
    } else {
      choice = 'no';
    }
    await sleep(650);
  }
  if (G.quit) return false;
  if (choice === 'skip' && marks >= 2) {
    target.yinMark -= 2;
    addLog(`卡芙卡发动【悲剧尽头的颤音】：${target.name} 弃2枚「颤音」，跳过此回合。`, 'skill');
    sound('skill');
    renderAll();
    return true;
  }
  if (choice === 'judge') {
    addLog(`卡芙卡发动【悲剧尽头的颤音】：${target.name} 进行 ${marks} 次判定。`, 'skill');
    sound('skill');
    let N = 0;
    for (let i = 0; i < marks; i++) {
      if (G.quit || !target.alive) break;
      const jc = drawCard();
      if (!jc) break;
      addLog(`判定：${jc.suit}${jc.point}`, 'hl');
      renderAll();
      await sleep(400);
      if (jc.suit === '♦') {
        const draw = drawCard();
        if (draw) kafka.hand.push(draw);
        const lost = discardRandomFrom(target, ['hand', 'equip']);
        addLog(`♦：卡芙卡摸一张牌${lost ? `，${target.name} 弃置【${lost.name}】` : ''}。`, 'skill');
      } else if (jc.suit === '♣') {
        N++;
        addLog('♣：N+1。', 'skill');
      } else if (jc.suit === '♠') {
        if (target.hp < target.maxHp) {
          target.hp++;
          addLog(`♠：${target.name} 回复1点体力，N+1。`, 'skill');
        } else {
          addLog('♠：体力已满，N+1。', 'skill');
        }
        N++;
      } else {
        addLog('♥：无事发生。', 'dim');
      }
      discardCards([jc]);
      renderAll();
      await sleep(240);
    }
    if (N > 0 && target.alive && !G.quit) {
      addLog(`判定完成，${target.name} 失去 ${N} 点体力。`, 'dmg');
      await loseHp(target, N, '颤音');
    }
    return false;
  }
  return false;
}

async function performGuanxing(p) {
  if (G.quit) return;
  const x = Math.min(5, getAlive().length);
  if (x <= 0) return;
  const cards = [];
  for (let i = 0; i < x; i++) {
    const c = drawCard();
    if (!c) break;
    cards.push(c);
  }
  if (!cards.length) return;
  addLog(`诸葛亮·观星：观看牌堆顶 ${cards.length} 张牌。`, 'skill');

  if (p.control === 'remote') {
    const res = await requestRemote('guanxing', {
      cards: cards.map(c => ({ id: c.id, name: c.name, suit: c.suit, point: c.point, type: c.type, sub: c.sub })),
    }, p.seat);
    if (!res || !res.value) {
      G.deck.push(...cards.slice().reverse());
      return;
    }
    const topIds = Array.isArray(res.value.topIds) ? res.value.topIds : [];
    const bottomIds = Array.isArray(res.value.bottomIds) ? res.value.bottomIds : [];
    const top = topIds.map(id => cards.find(c => c.id === id)).filter(Boolean);
    const bottom = bottomIds.map(id => cards.find(c => c.id === id)).filter(Boolean);
    if (top.length + bottom.length !== cards.length || new Set(top.concat(bottom).map(c => c.id)).size !== cards.length) {
      G.deck.push(...cards.slice().reverse());
      return;
    }
    G.deck.unshift(...bottom);
    G.deck.push(...top.slice().reverse());
    addLog(`观星：${top.length} 张置于牌堆顶，${bottom.length} 张置于牌堆底。`, 'sys');
    renderAll();
    await sleep(350);
    return;
  }

  if (p.control !== 'local' && !p.isHuman) {
    const good = [];
    const bad = [];
    for (const c of cards) {
      const useful = ['杀','火杀','闪','桃','无中生有','无懈可击'].includes(c.sub) || c.type === '装备';
      (useful ? good : bad).push(c);
    }
    // 顶牌必须在 push 后最后被 pop 到：按展示顺序倒序压入
    G.deck.unshift(...bad);
    G.deck.push(...good.slice().reverse());
    addLog(`观星：将 ${good.length} 张置于牌堆顶，${bad.length} 张置于牌堆底。`, 'sys');
    renderAll();
    await sleep(500);
    return;
  }

  const result = await openModal({
      title: '观星',
      subtitle: `观看牌堆顶 ${cards.length} 张 · 点击切换置于牌堆顶/底`,
      wide: true,
      body: `<div class="dim" style="margin-bottom:8px">置于牌堆顶的牌会按此处从左到右的顺序被先摸到。</div>
        <div class="modal-scroll"><div class="choose-grid" id="gxGrid"></div></div>`,
      build: (content, close) => {
        const topFlags = cards.map(() => true);
        const grid = content.querySelector('#gxGrid');
        const renderGrid = () => {
          grid.innerHTML = cards.map((c, i) => `
            <div class="choose-card ${topFlags[i] ? 'on' : ''}" data-i="${i}">
              <div class="cc-name">${esc(c.name)}</div>
              <div class="cc-meta">${c.suit}${c.point} · ${topFlags[i] ? '牌堆顶' : '牌堆底'}</div>
            </div>`).join('');
          grid.querySelectorAll('.choose-card').forEach(el => {
            el.onclick = () => {
              const i = Number(el.dataset.i);
              topFlags[i] = !topFlags[i];
              sound('click');
              renderGrid();
            };
          });
        };
        renderGrid();
        const actions = content.querySelector('.modal-actions');
        const btnAll = document.createElement('button');
        btnAll.className = 'btn ghost';
        btnAll.textContent = '全部置底';
        btnAll.onclick = () => { topFlags.fill(false); sound('click'); renderGrid(); };
        const btnConfirm = document.createElement('button');
        btnConfirm.className = 'btn primary';
        btnConfirm.textContent = '确认排列';
        btnConfirm.onclick = () => {
          sound('click');
          const top = [], bottom = [];
          cards.forEach((c, i) => (topFlags[i] ? top : bottom).push(c));
          close({ top, bottom });
        };
        const btnTop = document.createElement('button');
        btnTop.className = 'btn ghost';
        btnTop.textContent = '全部置顶';
        btnTop.onclick = () => { topFlags.fill(true); sound('click'); renderGrid(); };
        actions.appendChild(btnTop);
        actions.appendChild(btnAll);
        actions.appendChild(btnConfirm);
      },
  });
  if (!result) {
    G.deck.push(...cards.slice().reverse());
    return;
  }
  const { top = [], bottom = [] } = result;
  G.deck.unshift(...bottom);
  G.deck.push(...top.slice().reverse());
  addLog(`观星：${top.length} 张置于牌堆顶，${bottom.length} 张置于牌堆底。`, 'sys');
  renderAll();
  await sleep(350);
}

async function performQixing(p, drawn) {
  if (G.quit || p.hero !== '神诸葛亮' || p.stars.length === 0 || p.hand.length === 0) return;
  const maxSwap = Math.min(p.hand.length, p.stars.length);
  if (maxSwap <= 0) return;

  if (p.control === 'remote') {
    const res = await requestRemote('qixing', {
      stars: p.stars.map((c, i) => cardView(c, i, p.seat, p.seat)),
      hand: p.hand.map((c, i) => cardView(c, i, p.seat, p.seat)),
      maxSwap,
    }, p.seat);
    if (!res || !res.value) return;
    const ids = Array.isArray(res.value.handCardIds) ? res.value.handCardIds : [];
    if (!ids.length || new Set(ids).size !== ids.length) return;
    const indices = [];
    for (const id of ids) {
      const i = p.hand.findIndex(c => c.id === id);
      if (i < 0) return;
      indices.push(i);
    }
    const n = Math.min(indices.length, p.stars.length);
    if (n <= 0) return;
    const handCards = indices.slice(0, n).sort((a, b) => b - a).map(i => p.hand.splice(i, 1)[0]).filter(Boolean);
    const starCards = p.stars.splice(0, handCards.length);
    p.stars.push(...handCards);
    p.hand.push(...starCards);
    addLog(`神诸葛亮·七星：用 ${handCards.length} 张手牌替换了等量「星」。`, 'skill');
    renderAll();
    await sleep(450);
    return;
  }

  if (p.control !== 'local' && !p.isHuman) {
    let swapped = 0;
    for (const c of [...p.hand]) {
      if (swapped >= maxSwap) break;
      const useful = ['杀','火杀','闪','桃','无中生有','无懈可击'].includes(c.sub) || c.type === '装备';
      if (useful) continue;
      const starIdx = p.stars.findIndex(s => ['杀','火杀','闪','桃','无中生有','无懈可击'].includes(s.sub) || s.type === '装备');
      if (starIdx < 0) continue;
      const handIdx = p.hand.indexOf(c);
      if (handIdx < 0) continue;
      const [handCard] = p.hand.splice(handIdx, 1);
      const [starCard] = p.stars.splice(starIdx, 1);
      p.stars.push(handCard);
      p.hand.push(starCard);
      swapped++;
    }
    if (swapped > 0) {
      addLog(`神诸葛亮·七星：用 ${swapped} 张手牌替换了等量「星」。`, 'skill');
      renderAll();
      await sleep(450);
    }
    return;
  }

  const selected = await openModal({
      title: '七星',
      subtitle: '摸牌阶段 · 用任意张手牌替换等量的「星」',
      wide: true,
      body: `<div class="dim" style="margin-bottom:8px">点击选择要放入星区的手牌；将按顺序取走星区前 N 张牌。</div>
        <div class="dim">当前星区：${p.stars.length} 枚</div>
        <div class="modal-scroll" style="margin:6px 0 8px">
          <div class="choose-grid" id="qxStars">
            ${p.stars.map(s => `<div class="preview-card"><div class="mini-card"><span class="mc-name">${esc(s.name)}</span></div><div><div style="font-size:11px;color:var(--paper)">${s.suit}${s.point} ${esc(s.name)}</div><div class="dim">星</div></div></div>`).join('')}
          </div>
        </div>
        <div class="dim" style="margin-bottom:5px">选择手牌：</div>
        <div class="modal-scroll"><div class="choose-grid" id="qxHand">
          ${p.hand.map((c, i) => `<div class="choose-card" data-i="${i}"><div class="cc-name">${esc(c.name)}</div><div class="cc-meta">${c.suit}${c.point} · ${esc(c.type)}</div></div>`).join('')}
        </div></div>`,
      build: (content, close) => {
        const sel = new Set();
        const grid = content.querySelector('#qxHand');
        const renderSel = () => {
          grid.querySelectorAll('.choose-card').forEach(el => el.classList.toggle('on', sel.has(Number(el.dataset.i))));
          confirmBtn.disabled = sel.size === 0;
          countEl.textContent = `已选 ${sel.size} 张`;
        };
        const countEl = document.createElement('div');
        countEl.className = 'dim';
        countEl.style.marginTop = '8px';
        content.querySelector('.modal-body').appendChild(countEl);
        const actions = content.querySelector('.modal-actions');
        const confirmBtn = document.createElement('button');
        confirmBtn.className = 'btn primary';
        confirmBtn.textContent = '交换';
        confirmBtn.disabled = true;
        confirmBtn.onclick = () => {
          if (sel.size === 0) return;
          sound('click');
          close([...sel]);
        };
        const skipBtn = document.createElement('button');
        skipBtn.className = 'btn ghost';
        skipBtn.textContent = '不交换';
        skipBtn.onclick = () => { sound('click'); close(null); };
        grid.querySelectorAll('.choose-card').forEach(el => {
          el.onclick = () => {
            const i = Number(el.dataset.i);
            if (sel.has(i)) sel.delete(i); else if (sel.size < maxSwap) sel.add(i);
            else { toast(`最多替换 ${maxSwap} 张`, true); return; }
            sound('click');
            renderSel();
          };
        });
        actions.appendChild(skipBtn);
        actions.appendChild(confirmBtn);
        renderSel();
      },
  });
  if (!selected || !selected.length) return;
  const n = Math.min(selected.length, p.stars.length);
  const handCards = selected.slice(0, n).sort((a,b)=>b-a).map(i => p.hand.splice(i, 1)[0]).filter(Boolean);
  const starCards = p.stars.splice(0, handCards.length);
  p.stars.push(...handCards);
  p.hand.push(...starCards);
  addLog(`神诸葛亮·七星：用 ${handCards.length} 张手牌替换了等量「星」。`, 'skill');
  renderAll();
  await sleep(450);
}

async function resolveJudgePhase(p) {
  if (!p || !p.alive) return;
  const judges = [...p.judgeArea];
  for (const judge of judges) {
    if (G.quit || !p.alive) break;
    const idx = p.judgeArea.indexOf(judge);
    if (idx >= 0) p.judgeArea.splice(idx, 1);
    const jc = drawCard();
    if (!jc) {
      discardCards([judge]);
      addLog('牌堆无牌，判定跳过。', 'sys');
      break;
    }
    addLog(`${p.name} 判定【${judge.name}】：${jc.suit}${jc.point}`, 'hl');
    renderAll();
    if (typeof tableJudgeCard === 'function') await tableJudgeCard(jc, p, judge);
    else await sleep(420);

    if (judge.sub === '乐不思蜀') {
      if (jc.suit !== '♥') {
        p.flags.skipPlay = true;
        addLog('判定生效：跳过出牌阶段。', 'dmg');
      } else {
        addLog('判定未生效。', 'dim');
      }
      discardCards([judge]);
    } else if (judge.sub === '兵粮寸断') {
      if (jc.suit !== '♣') {
        p.flags.skipDraw = true;
        addLog('判定生效：跳过摸牌阶段。', 'dmg');
      } else {
        addLog('判定未生效。', 'dim');
      }
      discardCards([judge]);
    } else if (judge.sub === '闪电') {
      const points = ['2','3','4','5','6','7','8','9'];
      if (jc.suit === '♠' && points.includes(jc.point)) {
        addLog(`闪电击中 ${p.name}！`, 'dmg');
        discardCards([judge]);
        await dealDamage(null, p, 3, null, { damageType:'thunder' });
        if (!p.alive || G.gameOver) break;
      } else {
        const next = getNextAlive(p);
        if (next && next !== p) {
          next.judgeArea.push(judge);
          judge._inJudge = true;
          addLog(`【闪电】未生效，移至 ${next.name} 的判定区。`, 'sys');
        } else {
          discardCards([judge]);
        }
      }
    } else {
      discardCards([judge]);
    }
    if (!G.quit && !G.gameOver && typeof fireCustomEvent === 'function') {
      try { await fireCustomEvent('judge', { player: p, judgeCard: jc, delayed: judge }); } catch (e) { console.error(e); }
    }
    discardCards([jc]);
    renderAll();
    await sleep(240);
  }
}

async function drawPhaseCards(p, n) {
  const drawn = [];
  for (let i = 0; i < n; i++) {
    if (G.quit) break;
    const c = drawCard();
    if (!c) break;
    p.hand.push(c);
    drawn.push(c);
    renderAll();
    const from = $('deckArea');
    const to = p.isHuman ? $('playerHand') : document.querySelectorAll('.opponent-card')[G.players.indexOf(p) - 1];
    await animateCardFly(from, to, c, p.isHuman);
  }
  if (drawn.length) addLog(`${p.name} 摸了 ${drawn.length} 张牌。`, 'sys');
  renderAll();
  return drawn;
}

/* ============================================================
   十一、结束阶段与胜负
   ============================================================ */
async function endTurn() {
  if (isOnlineGuest()) return;
  if (G.gameOver || G.quit) return;
  const p = G.players[G.current];
  if (!p || !p.alive) { nextTurn(); return; }
  if (G.isAnimating || G.turnEnding || G.awaitingResponse || G.modalOpen) return;
  G.turnEnding = true;
  G.phase = '弃牌';
  G.actionState = freshActionState();
  renderAll();
  const overflow = Math.max(0, p.hand.length - heroHandLimit(p));
  if (overflow > 0 && p.control === 'remote') {
    G.turnEnding = false;
    G.phase = '弃牌';
    G.discardCount = overflow;
    renderAll();
    publishState(true);
    let done = false;
    while (!done && !G.quit) {
      const reply = await requestRemote('discard', { count: overflow, seat: p.seat }, p.seat);
      if (!reply || G.quit) return;
      const ids = reply.action && Array.isArray(reply.action.cardIds) ? reply.action.cardIds : null;
      if (ids && applyRemoteDiscard(p, ids, overflow)) {
        done = true;
      } else {
        sendNet({ t: 'event', kind: 'invalid', payload: { msg: '弃牌无效，请选择恰好 ' + overflow + ' 张手牌。' } });
      }
    }
    G.discardCount = 0;
    G.phase = '结束';
    G.turnEnding = true;
    renderAll();
    await afterDiscard(p);
    return;
  }
  if (overflow > 0 && p.control === 'local') {
    G.isDiscarding = true;
    G.discardBusy = false;
    G.discardCount = overflow;
    G.selectedDiscardIdxs = [];
    G.turnEnding = false;
    renderAll();
    return;
  }
  if (overflow > 0) {
    const ordered = p.hand.map((c, i) => ({ c, i })).sort((a, b) => {
      const va = !!(a.c && (a.c._isVoid || a.c.name === '虚无'));
      const vb = !!(b.c && (b.c._isVoid || b.c.name === '虚无'));
      if (va !== vb) return va ? 1 : -1;
      return a.i - b.i;
    });
    const drop = ordered.slice(0, overflow).map(o => o.i).sort((a, b) => b - a);
    const cards = [];
    for (const i of drop) {
      const c = p.hand.splice(i, 1)[0];
      if (c) cards.push(c);
    }
    discardCards(cards);
    addLog(`${p.name} 弃置了 ${overflow} 张牌。`, 'sys');
    renderAll();
    await sleep(300);
  }
  G.phase = '结束';
  renderAll();
  await afterDiscard(p);
}

async function confirmDiscard() {
  if (isOnlineGuest()) return;
  if (!G.isDiscarding) return;
  if (G.selectedDiscardIdxs.length !== G.discardCount) return;
  if (G.discardBusy) return;
  G.discardBusy = true;
  const p = G.players[0];
  const idxs = G.selectedDiscardIdxs.slice().sort((a, b) => {
    const ca = p.hand[a], cb = p.hand[b];
    const va = !!(ca && (ca._isVoid || ca.name === '虚无'));
    const vb = !!(cb && (cb._isVoid || cb.name === '虚无'));
    if (va !== vb) return va ? 1 : -1; // 普通牌先弃，虚无后弃
    return b - a;
  });
  G.isDiscarding = false;
  G.turnEnding = true;
  G.phase = '结束';
  renderAll();
  for (const i of idxs) {
    const c = p.hand.splice(i, 1)[0];
    if (!c) continue;
    discardCards([c]);
    await animateCardFly($('playerHand'), $('discardArea'), c, true);
  }
  G.selectedDiscardIdxs = [];
  addLog('你弃置了手牌。', 'sys');
  G.discardBusy = false;
  renderAll();
  await afterDiscard(p);
}

async function afterDiscard(p) {
  if (G.gameOver || G.quit) return;
  if (!p.alive) { nextTurn(); return; }
  G.phase = '结束';
  renderAll();
  if (p.hero === '神诸葛亮') {
    await performDawu(p);
    if (G.gameOver || G.quit) return;
  }
  if (p.hero === '貂蝉' && p.alive) {
    const c = drawCard();
    if (c) { p.hand.push(c); addLog('貂蝉·闭月：摸一张牌。', 'skill'); renderAll(); await sleep(350); }
  }
  if (!G.gameOver && !G.quit && typeof fireCustomEvent === 'function') {
    try { await fireCustomEvent('turnEnd', { player: p }); } catch (e) { console.error(e); }
    if (G.gameOver || G.quit) return;
  }
  await processRebound(p);
  if (G.gameOver || G.quit) return;
  await finishTurn();
}

async function finishTurn() {
  if (G.gameOver || G.quit) return;
  if (G.pendingExtraTurn !== null) {
    const idx = G.pendingExtraTurn;
    G.pendingExtraTurn = null;
    if (G.players[idx] && G.players[idx].alive) {
      G.current = idx;
      await startTurn(true);
      return;
    }
  }
  nextTurn();
}

async function processRebound(endedPlayer) {
  if (G.gameOver || G.quit) return;
  const rebounder = G.players.find(pl => pl.alive && pl.hero === '宇智波斑白面具' && pl.hasRebounded);
  if (!rebounder) return;
  rebounder.hasRebounded = false;
  addLog('宇智波斑白面具·反弹触发。', 'skill');
  sound('skill');
  let choice = '2';
  const isLocalChoice = rebounder.control === 'local' || (rebounder.control !== 'remote' && rebounder.isHuman);
  if (rebounder.control === 'remote') {
    const res = await requestRemote('rebound', { endedName: endedPlayer.name }, rebounder.seat);
    choice = res && res.value === '1' ? '1' : '2';
  } else if (isLocalChoice) {
    choice = await openModal({
      title: '反弹',
      subtitle: `成功响应了 ${endedPlayer.name} 的牌`,
      body: `<p>当前回合结束，请选择：</p>
        <p class="dim">① 你立即开始一个额外回合；<br>② 视为 ${endedPlayer.name} 对其下家角色使用一张【决斗】。</p>`,
      buttons: [
        { text:'① 立即开始额外回合', value:'1', cls:'primary' },
        { text:'② 令其使用【决斗】', value:'2' },
      ],
    });
  } else {
    choice = '2';
    await sleep(450);
  }
  if (choice === '1') {
    G.pendingExtraTurn = G.players.indexOf(rebounder);
    addLog(`反弹：${rebounder.name} 将在本回合结束后获得一个额外回合。`, 'skill');
    renderAll();
    return;
  }
  const next = getNextAlive(endedPlayer);
  if (next && next !== endedPlayer) {
    addLog(`反弹：视为 ${endedPlayer.name} 对 ${next.name} 使用【决斗】。`, 'skill');
    await resolveCard(endedPlayer, { name:'决斗', sub:'决斗', type:'锦囊', virtual:true, suit:'', point:'', red:false }, next, {});
    renderAll();
    await sleep(350);
  }
}

function nextTurn() {
  if (G.gameOver || G.quit) return;
  if (checkGameOver()) return;
  const n = G.players.length;
  if (!n) return;
  const start = G.current;
  for (let i = 1; i <= n; i++) {
    const idx = (start + i) % n;
    if (G.players[idx] && G.players[idx].alive) {
      G.current = idx;
      startTurn();
      return;
    }
  }
  checkGameOver();
}

function checkGameOver() {
  if (isOnlineGuest()) return true;
  if (G.gameOver) return true;
  if (G.quit) return true;
  const alive = getAlive();
  const human = G.players[0];
  if (G.mode === 'duel' || G.mode === 'melee') {
    if (alive.length <= 1) {
      const winner = alive[0] || null;
      const win = winner ? (winner === human) : null;
      const sub = winner ? `${winner.name}（${winner.hero}）站到了最后。` : '无人存活。';
      const detail = `模式：${MODE_NAMES[G.mode]}<br>你的击杀：${G.playerKillCount}`;
      if (isOnlineHost()) {
        // 混战/单挑由最后存活者获胜：必须按每位朋友自己的座位分别判断胜负，
        // 不能给所有朋友发送同一个 win 值（3 人局会出现 2 号位获胜却显示失败）。
        const guestSeats = typeof onlineGuestSeats === 'function' ? onlineGuestSeats() : [1];
        guestSeats.forEach(seat => {
          const guest = G.players.find(p => p && p.seat === seat);
          const guestWin = winner ? (winner === guest || winner.seat === seat) : null;
          sendNetTo(seat, {
            t: 'event', kind: 'gameover',
            payload: { win: guestWin, sub, detail },
          });
        });
      }
      showGameOver({
        win,
        title: win === null ? '平局' : win ? '对局胜利' : '对局失败',
        seal: win === null ? '和' : win ? '胜' : '败',
        sub, detail,
      });
      return true;
    }
    return false;
  }

  const lord = alive.find(p => p.identity === '主公');
  const rebels = alive.filter(p => p.identity === '反贼');
  const spies = alive.filter(p => p.identity === '内奸');
  let winningSide = null;
  if (!lord) {
    if (rebels.length > 0) winningSide = '反贼';
    else if (spies.length > 0) winningSide = '内奸';
    else winningSide = 'draw';
  } else if (rebels.length === 0 && spies.length === 0) {
    winningSide = '主公方';
  } else if (alive.length === 1 && alive[0].identity === '内奸') {
    winningSide = '内奸';
  } else {
    return false;
  }

  const humanSide = human.identity === '主公' || human.identity === '忠臣' ? '主公方'
    : human.identity === '反贼' ? '反贼'
    : human.identity === '内奸' ? '内奸' : '混战';
  let win = null;
  if (winningSide === 'draw') win = null;
  else win = humanSide === winningSide;
  const sideText = winningSide === '主公方' ? '主公方胜利' : winningSide === '反贼' ? '反贼胜利' : winningSide === '内奸' ? '内奸胜利' : '平局';
  const survivors = alive.map(p => `${p.name}（${p.hero}）`).join('、');
  showGameOver({
    win,
    title: win === null ? '平局' : win ? '对局胜利' : '对局失败',
    seal: win === null ? '和' : win ? '胜' : '败',
    sub: winningSide === 'draw' ? '所有角色均已阵亡。' : `${sideText} · ${survivors}`,
    detail: `模式：${MODE_NAMES[G.mode]}<br>你的身份：${human.identity}<br>你的击杀：${G.playerKillCount}`,
  });
  return true;
}

function showGameOver({ win, title, seal, sub, detail }) {
  if (G.gameOver) return;
  G.gameOver = true;
  G.isAnimating = false;
  G.turnEnding = false;
  G.isDiscarding = false;
  G.actionState = freshActionState();
  closeAllOverlays();
  const box = $('resultBox');
  box.className = 'result-box ' + (win === true ? 'win' : win === false ? 'lose' : 'draw');
  $('resultSeal').textContent = seal;
  $('resultTitle').textContent = title;
  $('resultSub').textContent = sub;
  $('resultDetail').innerHTML = detail;
  try { renderAll(); } catch (e) {}
  $('gameOverOverlay').classList.add('show');
  updateHintAndButtons();
  sound(win === true ? 'win' : 'lose');
}

function showRemoteGameOver(payload) {
  if (!isOnlineGuest()) return;
  const p = payload || {};
  const win = p.win === true ? true : p.win === false ? false : null;
  G.gameOver = true;
  G.isAnimating = false;
  G.turnEnding = false;
  G.isDiscarding = false;
  G.actionState = freshActionState();
  closeAllOverlays();
  const box = $('resultBox');
  if (box) box.className = 'result-box ' + (win === true ? 'win' : win === false ? 'lose' : 'draw');
  if ($('resultSeal')) $('resultSeal').textContent = win === true ? '胜' : win === false ? '败' : '和';
  if ($('resultTitle')) $('resultTitle').textContent = win === true ? '对局胜利' : win === false ? '对局失败' : '平局';
  if ($('resultSub')) $('resultSub').textContent = p.sub || '';
  if ($('resultDetail')) $('resultDetail').innerHTML = p.detail || '';
  if ($('gameOverOverlay')) $('gameOverOverlay').classList.add('show');
  setNetChip('对局结束');
  sound(win === true ? 'win' : 'lose');
}

function quitToHome() {
  G.quit = true;
  G.gameOver = true;
  G.isAnimating = false;
  G.turnEnding = false;
  G.isDiscarding = false;
  closeAllOverlays();
  $('gameOverOverlay').classList.remove('show');
  $('respondPanel').classList.remove('show');
  navTo('screen-home');
}
function returnHomeAfterGame() {
  quitToHome();
}
function againGame() {
  if (isOnline()) { againOnline(); return; }
  $('gameOverOverlay').classList.remove('show');
  G.gameOver = false;
  G.quit = false;
  startSelectPhase(G.mode);
}
function againOnline() {
  const overlay = $('gameOverOverlay');
  if (overlay) overlay.classList.remove('show');
  if (isOnlineHost()) {
    sendNet({ t: 'event', kind: 'rematch_lobby', payload: {} });
    G.gameOver = false;
    G.quit = false;
    G.players = [];
    G.log = [];
    G.actionState = freshActionState();
    closeAllOverlays();
    navTo('screen-lobby');
    updateLobbyUI('host');
    toast('已回到大厅，可以重新开始选将。');
  } else if (isOnlineGuest()) {
    toast('等待房主重新开始。', true);
  }
}
function confirmQuit() {
  if (isOnline()) {
    if (window.confirm('确定离开联机对局吗？')) leaveOnline('home');
    return;
  }
  if (G.gameOver) { quitToHome(); return; }
  if (window.confirm('确定返回主页吗？当前对局将结束。')) quitToHome();
}

/* 结束前初始化结束按钮 */
document.addEventListener('DOMContentLoaded', () => {
  const homeBtn = $('btnHomeAfterGame');
  if (homeBtn) homeBtn.onclick = () => {
    sound('click');
    if (isOnline()) leaveOnline('home'); else returnHomeAfterGame();
  };
  const againBtn = $('btnAgainGame');
  if (againBtn) againBtn.onclick = () => {
    sound('click');
    if (isOnline()) againOnline(); else againGame();
  };
});

/* ============================================================
   十二、失去体力 / 伤害 / 濒死 / 死亡
   ============================================================ */
function addYinMark(target, num) {
  if (G.quit || !target || num <= 0) return;
  const kafka = findKafka();
  if (!kafka) return;
  let current = target.yinMark || 0;
  if (current >= 5) {
    kafka.hp = Math.min(kafka.maxHp, kafka.hp + num);
    addLog(`【温柔亦同残酷】：${target.name} 已达5枚「颤音」，卡芙卡回复 ${num} 点体力。`, 'skill');
    renderAll();
    return;
  }
  const add = Math.min(num, 5 - current);
  target.yinMark = current + add;
  const overflow = num - add;
  addLog(`${target.name} 获得 ${add} 枚「颤音」印记。`, 'skill');
  if (overflow > 0) {
    kafka.hp = Math.min(kafka.maxHp, kafka.hp + overflow);
    addLog(`【温柔亦同残酷】：卡芙卡回复 ${overflow} 点体力。`, 'skill');
  }
  renderAll();
}

async function loseHp(target, amount, reason = '') {
  if (!target || !target.alive || amount <= 0 || G.quit) return;
  target.hp -= amount;
  addLog(`${target.name} 失去 ${amount} 点体力${reason ? `（${reason}）` : ''}。`, 'dmg');
  animateDamage(G.players.indexOf(target), amount, 'loss');
  sound('hit');
  vibrate([40, 30, 40]);
  renderAll();
  await sleep(420);
  if (target.hp <= 0) await handleDying(target, null);
}

async function dealDamage(source, target, amount, card = null, opts = {}) {
  if (!target || !target.alive || amount <= 0 || G.quit) return;
  const damageType = opts.damageType || (card && (effectiveSub(card) === '火杀' || card._isFire) ? 'fire' : 'normal');
  if (target.fog && damageType !== 'thunder') {
    addLog(`【大雾】保护了 ${target.name}，防止了 ${amount} 点${damageType === 'fire' ? '火焰' : ''}伤害。`, 'skill');
    renderAll();
    await sleep(350);
    return;
  }
  let hpLoss = amount;
  if (typeof window.SGS_ARMOR_ABSORB === 'function') {
    try {
      const remaining = window.SGS_ARMOR_ABSORB(target, amount, damageType, opts);
      if (typeof remaining === 'number') hpLoss = Math.max(0, Math.min(amount, remaining));
    } catch (e) { console.error('[护甲] 处理失败', e); }
  }
  target.hp -= hpLoss;
  addLog(`${target.name} 受到 ${amount} 点${damageType === 'fire' ? '火焰' : damageType === 'thunder' ? '雷电' : ''}伤害${source ? `（${source.name}）` : ''}。`, 'dmg');
  animateDamage(G.players.indexOf(target), amount, damageType);
  sound('hit');
  vibrate([50, 30, 50]);
  renderAll();

  if (source && source.hero === '神吕布' && source.alive) source.rage += amount;
  if (target.hero === '神吕布' && target.alive) target.rage += amount;
  if (source && source.hero === '卡芙卡' && target !== source && target.alive) addYinMark(target, 1);

  if (!G.quit && !G.gameOver && typeof fireCustomEvent === 'function') {
    try {
      await fireCustomEvent('tookDamage', { target, source, amount, damageType, card });
      if (source && source.alive) await fireCustomEvent('dealDamage', { target, source, amount, damageType, card });
    } catch (e) { console.error(e); }
  }
  if (target.hp <= 0) {
    await handleDying(target, source);
    if (G.quit || G.gameOver) return;
  }

  if (!target.alive) { renderAll(); await sleep(250); return; }

  // 曹操·奸雄
  if (target.hero === '曹操' && card && !card.virtual) {
    if (G.discard.includes(card)) {
      const di = G.discard.indexOf(card);
      if (di >= 0) G.discard.splice(di, 1);
    }
    card._usedAs = null;
    card._converted = false;
    card._isFire = false;
    target.hand.push(card);
    addLog(`曹操·奸雄：获得【${card.name}】。`, 'skill');
    sound('skill');
  }

  // 司马懿·反馈
  if (target.hero === '司马懿' && source && source.alive) {
    const pick = pickRandomCard(source, ['hand', 'equip']);
    if (pick) {
      if (pick.zone === 'hand') source.hand.splice(pick.index, 1);
      else source.equip.splice(pick.index, 1);
      target.hand.push(pick.card);
      addLog(`司马懿·反馈：获得 ${source.name} 的一张牌。`, 'skill');
      sound('skill');
    }
  }

  // 夏侯惇·刚烈
  if (target.hero === '夏侯惇' && source && source.alive && target.alive) {
    addLog('夏侯惇发动【刚烈】，进行判定。', 'skill');
    sound('skill');
    renderAll();
    await sleep(450);
    const jc = drawCard();
    if (jc) {
      addLog(`刚烈判定：${jc.suit}${jc.point}`, 'hl');
      renderAll();
      await sleep(450);
      discardCards([jc]);
      if (jc.suit !== '♥') {
        let choice = 'damage';
        if (source.control === 'remote') {
          const res = await requestRemote('ganglie', { canDiscard: source.hand.length >= 2 }, source.seat);
          choice = res && res.value ? res.value : 'damage';
          if (choice !== 'discard' && choice !== 'damage') choice = 'damage';
        } else if (source.control === 'local' || source.isHuman) {
          const optsList = [];
          if (source.hand.length >= 2) optsList.push({ text:`弃置两张手牌（${source.hand.length}张可选）`, value:'discard', cls:'primary' });
          optsList.push({ text:'受到1点伤害', value:'damage' });
          choice = await openModal({
            title: '刚烈',
            subtitle: '夏侯惇的伤害来源选择一项',
            body: '<p>请选择刚烈的效果：</p>',
            buttons: optsList,
          }) || 'damage';
        } else {
          choice = source.hand.length >= 2 ? 'discard' : 'damage';
          await sleep(350);
        }
        if (choice === 'discard' && source.hand.length >= 2) {
          const cards = source.hand.splice(0, 2);
          discardCards(cards);
          addLog(`${source.name} 弃置两张手牌。`, 'sys');
        } else {
          addLog(`刚烈：${source.name} 受到1点伤害。`, 'dmg');
          await dealDamage(target, source, 1, null, {});
        }
      } else {
        addLog('判定为红桃，刚烈未生效。', 'dim');
      }
    }
  }
  renderAll();
  await sleep(300);
}

/* ============================================================
   十三、濒死与死亡
   ============================================================ */
function getSaveEntries(saver, dead) {
  return responseEntries(saver, '桃', { forDying:true, dead });
}
function shouldSaveAi(saver, dead) {
  if (G.quit || !saver || !dead) return false;
  if (saver === dead) return true;
  if (G.mode === 'duel' || G.mode === 'melee') return false;
  if (saver.identity === '内奸') {
    if (dead.identity === '主公') {
      return getAlive().some(p => p.identity === '反贼');
    }
    return false;
  }
  return !isEnemy(saver, dead) && Math.random() < 0.9;
}

async function handleDying(dead, killer) {
  if (G.quit || !dead || !dead.alive || dead.hp > 0 || dead.dying) return;
  dead.dying = true;
  addLog(`${dead.name} 处于濒死状态！需要 ${1 - dead.hp} 点回复（【桃】，自己可使用【酒】）。`, 'dmg');
  const dyingEl = dead.isHuman
    ? $('playerArea')
    : document.querySelectorAll('.opponent-card')[G.players.indexOf(dead) - 1];
  if (dyingEl) dyingEl.classList.add('dying-pulse');
  sound('kill');
  renderAll();
  await sleep(550);

  const n = G.players.length;
  const start = Math.max(0, G.players.indexOf(dead));
  outer:
  for (let offset = 0; offset < n; offset++) {
    if (G.quit) break;
    const saver = G.players[(start + offset) % n];
    if (!saver || !saver.alive) continue;
    while (dead.hp <= 0 && dead.alive) {
      if (G.quit) break;
      const entries = getSaveEntries(saver, dead);
      if (!entries.length) break;
      let picked = null;
      const isLocalChoice = saver.control === 'local' || (saver.control !== 'remote' && saver.isHuman);
      if (saver.control === 'remote' || isLocalChoice) {
        const buttons = entries.map((e, i) => ({
          label: `使用【${e.as}】`,
          sub: `${e.card.suit}${e.card.point} ${e.card.name}${e.note ? ` · ${e.note}` : ''}`,
          value: i,
          cls: 'primary',
        }));
        buttons.push({ label: '不救', value: -1, cls: 'ghost' });
        const info = saver === dead ? '是否使用【桃】或【酒】自救？' : `是否对 ${dead.name} 使用【桃】？`;
        const subtitle = `当前体力 ${dead.hp}/${dead.maxHp} · 还需 ${1 - dead.hp} 点回复`;
        let choice = null;
        if (saver.control === 'remote') {
          const res = await requestRemote('dying', { info, subtitle, buttons }, saver.seat);
          choice = res ? res.value : null;
        } else {
          choice = await openRespondPanel(info, subtitle, buttons);
        }
        if (choice === null || choice === -1) break;
        picked = entries[Number(choice)];
      } else {
        if (saver !== dead && !shouldSaveAi(saver, dead)) break;
        if (saver === dead && !shouldSaveAi(saver, dead)) break;
        picked = entries[0];
        await sleep(450);
      }
      if (!picked) break;
      const idx = saver.hand.indexOf(picked.card);
      if (idx < 0) break;
      saver.hand.splice(idx, 1);
      discardCards([picked.card]);
      const useName = picked.note === '急救' ? '【急救】' : (picked.as === '酒' ? '【酒】' : '【桃】');
      if (typeof tablePeekCard === 'function') await tablePeekCard(picked.card, saver, `使用${useName}`);
      dead.hp++;
      addLog(`${saver.name} ${saver === dead ? '对自己' : `对 ${dead.name} `}使用${useName}，${dead.name} 回复1点体力。`, 'heal');
      if (dead.hero === '孙权' && dead.identity === '主公' && saver !== dead && HEROES[saver.hero].kingdom === '吴') {
        dead.hp++;
        addLog('孙权·救援：额外回复1点体力。', 'skill');
        sound('skill');
      }
      renderAll();
      await sleep(400);
      if (dead.hp > 0) break;
    }
    if (dead.hp > 0) break outer;
  }

  if (dyingEl) dyingEl.classList.remove('dying-pulse');
  dead.dying = false;
  if (dead.hp <= 0) {
    await handleDeath(dead, killer);
  } else {
    addLog(`${dead.name} 被救回，当前体力 ${dead.hp}。`, 'heal');
    renderAll();
    await sleep(400);
  }
}

async function handleDeath(dead, killer) {
  if (G.quit || !dead || !dead.alive) return;
  dead.alive = false;
  dead.deathResolved = true;
  addLog(`${dead.name} 阵亡！身份是【${dead.identity}】，武将【${dead.hero}】。`, 'dmg');
  if (dead.isHuman) {
    G.humanDead = true;
    addLog('你已阵亡，进入观战。', 'sys');
  }
  sound('kill');
  vibrate(120);

  const allCards = [...dead.hand, ...dead.equip, ...dead.judgeArea];
  if (dead.isHuman) {
    for (const c of allCards) await animateCardFly($('playerArea'), $('discardArea'), c, true);
  }
  discardCards(dead.hand.splice(0));
  discardCards(dead.equip.splice(0));
  discardCards(dead.judgeArea.splice(0));
  renderAll();
  await sleep(450);

  if (killer && killer.alive && killer !== dead) {
    if (dead.identity === '反贼') {
      const cards = drawCards(3);
      killer.hand.push(...cards);
      addLog(`${killer.name} 击杀反贼，摸三张牌。`, 'hl');
      renderAll();
    }
    if (dead.identity === '忠臣' && killer.identity === '主公') {
      const cards = killer.hand.splice(0);
      const equips = killer.equip.splice(0);
      discardCards(cards);
      discardCards(equips);
      addLog(`${killer.name} 误杀忠臣，弃置所有手牌和装备。`, 'dmg');
      renderAll();
    }
    if (killer.isHuman) showKillBanner();
  }

  checkGameOver();
  renderAll();
  await sleep(550);
}

