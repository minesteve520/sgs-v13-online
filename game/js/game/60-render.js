/* 渲染与界面 / 动画播报 / 选牌技能 / 远程操作（源自 V12 主脚本第 3796 行起） */
/* ============================================================
   十七、渲染与界面状态
   ============================================================ */
function targetCountForSub(sub) {
  return ['杀','火杀','决斗','过河拆桥','顺手牵羊','乐不思蜀','兵粮寸断'].includes(sub) ? 1 : 0;
}
function resetActionState() {
  G.actionState = freshActionState();
  updateHintAndButtons();
}
function heroUnrestrictedCard(p, card, AS) {
  const h = p && HEROES[p.hero];
  if (h && typeof h.unrestrictedCard === 'function') {
    try { return !!h.unrestrictedCard(p, card, AS); } catch (e) { /* 忽略 */ }
  }
  return false;
}

function getPlayContext(actor = null, action = null) {  const p = actor || G.players[0], AS = action || G.actionState;
  if (!p) return null;
  if (AS.type === 'card') {
    const card = p.hand[AS.cardIdx];
    if (!card) return null;
    const sub = AS.convertedSub || card.sub;
    return { kind:'card', card, sub, converted:!!AS.convertedSub, isFire: AS.isFire || sub === '火杀', maxTargets:AS.maxTargets };
  }
  if (AS.type === 'skill') {
    let card = AS.zoneCard || null;
    if (!card && AS.cardIdx != null) card = p.hand[AS.cardIdx] || null;
    return { kind:'skill', skill:AS.skillName, card, sub:null, converted:false, isFire:false, maxTargets:AS.maxTargets };
  }
  return null;
}
function getPlayTargets(actor = null, action = null) {
  const p = actor || G.players[0], AS = action || G.actionState;
  const set = new Set();
  if (!p || G.gameOver || G.quit || G.players[G.current] !== p || G.phase !== '出牌'
      || G.isAnimating || G.turnEnding || G.awaitingResponse || G.modalOpen) return set;
  if (!AS.type || AS.maxTargets <= 0) return set;

  let kind = null, card = null;
  if (AS.type === 'card') {
    card = p.hand[AS.cardIdx];
    if (!card) return set;
    const sub = AS.convertedSub || card.sub;
    if (sub === '杀' || sub === '火杀') kind = 'kill';
    else if (sub === '决斗') kind = 'duel';
    else if (sub === '过河拆桥') kind = 'dismantle';
    else if (sub === '顺手牵羊') kind = 'snatch';
    else if (sub === '乐不思蜀') kind = 'lebu';
    else if (sub === '兵粮寸断') kind = 'bingliang';
    else return set;
  } else if (AS.type === 'skill') {
    if (AS.skillName === '仁德') kind = 'rende';
    else if (AS.skillName === '青囊') kind = 'qingnang';
    else if (AS.skillName === '奇袭') kind = 'qixi';
    else if (AS.skillName === '离间') kind = 'lijian';
    else if (AS.skillName === '月光摩挲连绵') kind = 'yueguang';
    else return set;
  } else return set;

  const noDist = (kind === 'kill' || kind === 'snatch') && heroUnrestrictedCard(p, card, AS);
  for (let i = 0; i < G.players.length; i++) {
    const t = G.players[i];
    if (!t || !t.alive) continue;
    const self = t === p;
    if (self && kind !== 'qingnang') continue;

    if (kind === 'kill') {
      if (t.hero === '诸葛亮' && t.hand.length === 0) continue;
      const heart = p.hero === '神关羽' && card && card.suit === '♥';
      const flame = p.hero === '宇智波斑白面具' && AS.convertedSub === '火杀';
      if (!noDist && !heart && !flame && getDistance(p, t) > getAttackRange(p)) continue;
    } else if (kind === 'duel') {
      if (t.hero === '诸葛亮' && t.hand.length === 0) continue;
    } else if (kind === 'dismantle' || kind === 'qixi') {
      if (!(t.hand.length || t.equip.length || t.judgeArea.length)) continue;
    } else if (kind === 'snatch') {
      if (!(t.hand.length || t.equip.length)) continue;
      if (!noDist && getDistance(p, t) > 1) continue;
    } else if (kind === 'lebu') {
      if (t.judgeArea.some(j => j.name === '乐不思蜀')) continue;
    } else if (kind === 'bingliang') {
      if (t.judgeArea.some(j => j.name === '兵粮寸断')) continue;
      if (getDistance(p, t) > 1) continue;
    } else if (kind === 'qingnang') {
      if (t.hp >= t.maxHp) continue;
    } else if (kind === 'lijian') {
      if (HEROES[t.hero].gender !== 'male') continue;
      if (t.hero === '诸葛亮' && t.hand.length === 0) continue;
    }
    set.add(i);
  }
  return set;
}

function canConfirmCard(actor = null, action = null) {
  const p = actor || G.players[0], AS = action || G.actionState;
  const ctx = getPlayContext(p, AS);
  if (!ctx || ctx.kind !== 'card') return false;
  const card = ctx.card, sub = ctx.sub;
  if (!AS.convertedSub && (card.sub === '无懈可击' || card.sub === '闪')) return false;
  if (sub === '桃' && p.hp >= p.maxHp) return false;
  if (sub === '酒' && p.flags && p.flags.jiuUsed) return false;
  if (card.type === '装备' && !AS.convertedSub) return true;
  if (AS.maxTargets > 0) {
    if (AS.selectedTargets.length < AS.maxTargets) return false;
    const valid = getPlayTargets(p, AS);
    if (!AS.selectedTargets.every(i => valid.has(i))) return false;
  }
  if (sub === '杀' || sub === '火杀') {
    const proxy = { ...card, _converted:!!AS.convertedSub, _usedAs:sub };
    if (!canUseUnlimitedSha(p, proxy) && p.usedSha >= 1) return false;
  }
  return true;
}
function canConfirmSkill(actor = null, action = null) {
  const p = actor || G.players[0], AS = action || G.actionState;
  const valid = getPlayTargets(p, AS);
  const targetsOk = AS.selectedTargets.every(i => valid.has(i));
  switch (AS.skillName) {
    case '仁德': return AS.multiCardIdxs.length > 0 && AS.selectedTargets.length === 1 && targetsOk;
    case '制衡': return AS.multiCardIdxs.length > 0 && !p.flags.zhihengUsed;
    case '青囊': return AS.cardIdx != null && !!p.hand[AS.cardIdx] && AS.selectedTargets.length === 1 && targetsOk && !p.flags.qingnangUsed;
    case '奇袭': { const c = p.hand[AS.cardIdx]; return !!c && !c.red && AS.selectedTargets.length === 1 && targetsOk; }
    case '离间': return AS.cardIdx != null && !!p.hand[AS.cardIdx] && AS.selectedTargets.length === 2 && targetsOk && !p.flags.lijianUsed;
    case '月光摩挲连绵': return !!AS.zoneCard && AS.selectedTargets.length >= 1 && targetsOk;
    default: return false;
  }
}

function updateActionUI() {
  renderHand();
  updateHintAndButtons();
}

function updateHintAndButtons() {
  const hintEl = $('actionHintBar');
  const row = $('actionRow');
  if (!hintEl || !row) return;
  row.innerHTML = '';
  const p = G.players[0];
  const AS = G.actionState;
  const setHint = (html) => { hintEl.innerHTML = html; };
  const addBtn = (text, cls, onClick, disabled = false) => {
    const b = document.createElement('button');
    b.className = 'btn ' + (cls || '');
    b.textContent = text;
    b.disabled = !!disabled;
    b.onclick = onClick;
    row.appendChild(b);
    return b;
  };

  if (G.gameOver) { setHint('对局结束'); return; }
  if (G.quit) { setHint('已离开对局'); return; }
  if (!p) { setHint('等待开始…'); return; }
  if (isOnlineGuest() && NET.actionPending) { setHint('已发送，等待房主结算…'); return; }
  if (G.humanDead || !p.alive) {
    setHint(`你已阵亡 · 观战中 <span class="hint-sub">${G.players[G.current] ? G.players[G.current].name + ' 的回合' : ''}</span>`);
    return;
  }
  if (G.current !== 0) {
    const cur = G.players[G.current];
    setHint(`对手回合 · ${cur ? `${cur.name}（${cur.hero}）` : ''} <span class="hint-sub">${G.phase}阶段</span>`);
    return;
  }
  if (isOnlineGuest() && !G.isDiscarding && (!NET.currentRequest || NET.currentRequest.kind !== 'play')) {
    setHint('等待房主同步操作…');
    return;
  }
  if (G.isDiscarding) {
    setHint(`请选择 ${G.discardCount} 张牌弃置 <span class="hint-sub">已选 ${G.selectedDiscardIdxs.length}/${G.discardCount}</span>`);
    addBtn('确认弃牌', 'primary ' + (G.selectedDiscardIdxs.length === G.discardCount ? 'highlight' : ''),
      () => { sound('click'); if (isOnlineGuest()) guestSendDiscardAction(); else confirmDiscard(); },
      G.selectedDiscardIdxs.length !== G.discardCount);
    return;
  }
  if (G.phase !== '出牌') {
    setHint(`当前阶段：${G.phase} <span class="hint-sub">请稍候</span>`);
    return;
  }
  if (G.awaitingResponse || G.modalOpen) {
    setHint('等待响应…');
    return;
  }
  if (G.isAnimating || G.turnEnding) {
    setHint('结算中…');
    return;
  }

  const onEnd = () => {
    if (G.isAnimating || G.turnEnding || G.awaitingResponse || G.modalOpen || G.isDiscarding) return;
    if (G.current !== 0 || G.phase !== '出牌') return;
    sound('click');
    if (isOnlineGuest()) { guestSendEndAction(); return; }
    G.actionState = freshActionState();
    updateHintAndButtons();
    endTurn();
  };
  const onSkill = () => {
    if (G.isAnimating || G.turnEnding || G.awaitingResponse || G.modalOpen || G.isDiscarding) return;
    sound('click');
    openSkillPanel();
  };

  if (!AS.type) {
    setHint('出牌阶段 <span class="hint-sub">选择手牌打出，或发动武将技能</span>');
    addBtn('技能', '', onSkill);
    addBtn('结束阶段', 'primary', onEnd);
    return;
  }

  if (AS.type === 'card') {
    const card = p.hand[AS.cardIdx];
    if (!card) { G.actionState = freshActionState(); setHint('出牌阶段'); return; }
    const sub = AS.convertedSub || card.sub;
    let hint = '';
    if (AS.convertedSub) hint = `已转化为【${AS.convertedSub}】 · `;
    else if (card.type === '装备') hint = `可装备【${card.name}】 · `;
    if (AS.maxTargets > 0) hint += `请选择 ${AS.maxTargets} 名目标（已选 ${AS.selectedTargets.length}/${AS.maxTargets}）`;
    else hint += '可直接打出';
    if (sub === '桃' && p.hp >= p.maxHp) hint = '体力已满，【桃】无法使用';
    if (sub === '酒' && p.flags && p.flags.jiuUsed) hint = '本回合已使用过【酒】';
    else if (sub === '酒') hint = '使用后本回合下一张【杀】伤害+1';
    if (sub === '无懈可击' && !AS.convertedSub) hint = '【无懈可击】只能在响应时使用';
    if (sub === '闪' && !AS.convertedSub) hint = '【闪】只能在响应时使用';
    if ((sub === '杀' || sub === '火杀') && !canUseUnlimitedSha(p, { ...card, _converted:!!AS.convertedSub, _usedAs:sub }) && p.usedSha >= 1) hint = '本回合【杀】已用完';
    setHint(hint);

    addBtn('取消', 'ghost', () => { sound('click'); G.actionState = freshActionState(); renderAll(); });

    const conv = getConversion(card);
    if (conv && !AS.convertedSub) {
      addBtn(`转为【${conv.label}】`, '', () => {
        sound('click');
        const AS2 = G.actionState;
        AS2.convertedSub = conv.sub;
        AS2.isFire = conv.isFire;
        AS2.maxTargets = targetCountForSub(conv.sub);
        AS2.selectedTargets = [];
        renderAll();
      });
    }

    const confirmText = card.type === '装备' && !AS.convertedSub ? '装备' : (AS.convertedSub ? `打出【${AS.convertedSub}】` : '出牌');
    const ok = canConfirmCard();
    addBtn(confirmText, 'primary ' + (ok ? 'highlight' : ''), () => {
      if (!canConfirmCard()) return;
      sound('click');
      if (isOnlineGuest()) guestSendPlayAction(); else executePlayCard();
    }, !ok);
    return;
  }

  if (AS.type === 'skill') {
    const s = AS.skillName;
    let hint = '';
    if (s === '仁德') {
      hint = AS.multiCardIdxs.length === 0 ? '请选择要交给目标的手牌（可多选）'
        : AS.selectedTargets.length === 0 ? '请选择一名其他角色'
        : `将 ${AS.multiCardIdxs.length} 张手牌交给目标`;
    } else if (s === '制衡') {
      hint = `请选择要弃置的手牌（可多选）· 已选 ${AS.multiCardIdxs.length} 张`;
    } else if (s === '青囊') {
      hint = AS.cardIdx == null ? '请选择一张手牌弃置'
        : AS.selectedTargets.length === 0 ? '请选择一名已受伤角色（可包括自己）'
        : '点击发动青囊';
    } else if (s === '奇袭') {
      hint = AS.cardIdx == null ? '请选择一张黑色手牌'
        : AS.selectedTargets.length === 0 ? '请选择一名区域内有牌的角色'
        : '点击发动奇袭';
    } else if (s === '离间') {
      hint = AS.cardIdx == null ? '请选择一张手牌弃置'
        : AS.selectedTargets.length < 2 ? `请选择两名男性角色（${AS.selectedTargets.length}/2）`
        : '点击发动离间';
    } else if (s === '月光摩挲连绵') {
      hint = `请选择目标（${AS.selectedTargets.length}/${AS.maxTargets}）`;
    }
    setHint(hint);
    addBtn('取消', 'ghost', () => { sound('click'); G.actionState = freshActionState(); renderAll(); });
    const ok = canConfirmSkill();
    addBtn('发动技能', 'primary ' + (ok ? 'highlight' : ''), () => {
      if (!canConfirmSkill()) return;
      sound('click');
      if (isOnlineGuest()) guestSendPlayAction(); else executeSkill();
    }, !ok);
  }
}

function guestSendPlayAction() {
  if (!isOnlineGuest() || !NET.currentRequest || NET.currentRequest.kind !== 'play') return;
  const p = G.players[0], AS = G.actionState;
  if (!p || !p.alive || AS.type == null) return;
  let action = null;
  if (AS.type === 'card') {
    const card = p.hand[AS.cardIdx];
    if (!card) return;
    if (card.type === '装备' && !AS.convertedSub) {
      action = { type: 'equip', cardId: card.id };
    } else {
      action = {
        type: 'play', cardId: card.id,
        convertedSub: AS.convertedSub || null,
        isFire: !!AS.isFire,
        targetSeats: AS.selectedTargets.map(viewSeatToActual),
      };
    }
  } else if (AS.type === 'skill') {
    const card = AS.cardIdx != null ? p.hand[AS.cardIdx] : null;
    const cardIds = (AS.multiCardIdxs || []).map(i => p.hand[i] && p.hand[i].id).filter(Boolean);
    action = {
      type: 'skill', skill: AS.skillName,
      cardId: card ? card.id : null, cardIds,
      zoneCardId: AS.zoneCard ? AS.zoneCard.id : null,
      zoneType: AS.zoneType || null,
      targetSeats: AS.selectedTargets.map(viewSeatToActual),
    };
  }
  if (!action) return;
  const id = NET.currentRequest.id;
  NET.actionPending = true;
  sendNet({ t: 'reply', id, ok: true, action });
  NET.currentRequest = null;
  G.actionState = freshActionState();
  renderAll();
}

function guestSendEndAction() {
  if (!isOnlineGuest() || !NET.currentRequest || NET.currentRequest.kind !== 'play') return;
  const id = NET.currentRequest.id;
  NET.actionPending = true;
  sendNet({ t: 'reply', id, ok: true, action: { type: 'end' } });
  NET.currentRequest = null;
  G.actionState = freshActionState();
  updateHintAndButtons();
}

function guestSendDiscardAction() {
  if (!isOnlineGuest()) return;
  // 弃牌请求理论上在 NET.currentRequest 中；若被其他同步冲掉，则用最近一次弃牌请求兜底。
  const req = (NET.currentRequest && NET.currentRequest.kind === 'discard')
    ? NET.currentRequest
    : (NET.lastDiscardRequest && NET.lastDiscardRequest.kind === 'discard' ? NET.lastDiscardRequest : null);
  if (!req) { toast('弃牌请求已失效，请等待房主重新同步', true); return; }
  if (G.selectedDiscardIdxs.length !== G.discardCount) return;
  const p = G.players[0];
  const ids = G.selectedDiscardIdxs.map(i => p.hand[i] && p.hand[i].id).filter(Boolean);
  if (ids.length !== G.discardCount) { toast('选中的手牌已变化，请重新选择', true); return; }
  const id = req.id;
  NET.actionPending = true;
  NET.currentRequest = null;
  NET.lastDiscardRequest = null;
  G.isDiscarding = false;
  G.selectedDiscardIdxs = [];
  sendNet({ t: 'reply', id, ok: true, action: { type: 'discard', cardIds: ids } });
  updateHintAndButtons();
}

function getConversion(card, actor = null) {
  const p = actor || G.players[0];
  if (!p || !card) return null;
  if (p.hero === '关羽' && card.red && card.sub !== '杀' && card.sub !== '火杀') return { sub:'杀', label:'杀', isFire:false };
  if (p.hero === '宇智波斑白面具' && card.red && card.sub !== '火杀') return { sub:'火杀', label:'火杀', isFire:true };
  if (p.hero === '甘宁' && !card.red && card.sub !== '过河拆桥') return { sub:'过河拆桥', label:'过河拆桥', isFire:false };
  if (p.hero === '赵云' && card.sub === '闪') return { sub:'杀', label:'杀', isFire:false };
  if (p.hero === '神关羽' && card.suit === '♥' && card.sub !== '杀' && card.sub !== '火杀') return { sub:'杀', label:'杀', isFire:false };
  return null;
}

/* ============================================================
   十八、渲染
   ============================================================ */
function renderAll() {
  if (G.quit || !G.players.length) return;
  const p = G.players[0];
  const cur = G.players[G.current];
  const AS = G.actionState;
  const valid = getPlayTargets();

  $('gameModeLabel').textContent = MODE_NAMES[G.mode] || G.mode;
  $('turnIndicator').textContent = G.gameOver ? '对局结束'
    : (cur ? `${cur.isHuman ? '你的回合' : cur.name + ' 的回合'} · ${G.phase}阶段` : '—');
  $('phaseLabel').textContent = `${G.phase}阶段`;
  $('deckCount').textContent = G.deck.length;
  $('discardCount').textContent = G.discard.length;

  // 玩家
  const portrait = $('playerPortrait');
  portrait.textContent = heroPortraitChar(p.hero);
  portrait.style.cssText = heroStyleVars(p.hero) + (!p.alive ? 'filter:grayscale(1);opacity:.55;' : '');
  $('playerName').innerHTML = `${esc(p.name)} <small>${esc(p.hero)} · ${esc(HEROES[p.hero].title)}</small>`;
  const k = kingdomInfo(p.hero);
  const kc = $('playerKingdom');
  kc.textContent = HEROES[p.hero].kingdom;
  kc.style.color = k.color;
  kc.style.borderColor = k.color;
  const idEl = $('playerIdentity');
  idEl.textContent = p.identity;
  idEl.style.color = p.identity === '主公' ? 'var(--gold-2)' : p.identity === '反贼' ? '#e09a9a' : p.identity === '内奸' ? '#c0a0e0' : p.identity === '忠臣' ? '#9fc8aa' : '#aab4c0';
  $('playerHpText').textContent = `${Math.max(0, p.hp)}/${p.maxHp}${p.hp > p.maxHp ? '+' : ''}`;
  let pips = '';
  for (let i = 0; i < p.maxHp; i++) pips += `<span class="hp-pip ${i < Math.min(p.hp, p.maxHp) ? 'on' : ''}"></span>`;
  $('playerHpBar').innerHTML = pips;

  const skillsEl = $('playerSkills');
  skillsEl.innerHTML = HEROES[p.hero].skills.map(s => {
    const off = UNIMPLEMENTED.has(s);
    const passive = !ACTIVE_SKILLS.has(s);
    return `<span class="skill-chip ${off ? 'off' : passive ? 'passive' : ''}" title="${esc(skillDescFor(p.hero, s))}">${esc(s)}${off ? ' ·未实装' : ''}</span>`;
  }).join('');
  skillsEl.onclick = () => showSkillDetail(p.hero);
  $('playerName').onclick = () => showSkillDetail(p.hero);

  const status = [];
  if (p.yinMark > 0) status.push(`<span class="badge badge-yin">颤音 ${p.yinMark}</span>`);
  if (p.rage > 0) status.push(`<span class="badge badge-rage">暴怒 ${p.rage}</span>`);
  if (p.stars.length > 0) status.push(`<span class="badge badge-star">星 ${p.stars.length}</span>`);
  if (p.wsMarks) Object.entries(p.wsMarks).forEach(([k, v]) => { if (Number(v) > 0) status.push(`<span class="badge badge-star">${esc(k)} ${v}</span>`); });
  if (p.fog) status.push('<span class="badge badge-fog">大雾</span>');
  if (p.isFlipped) status.push('<span class="badge badge-flip">翻面</span>');
  if (!p.alive) status.push('<span class="badge badge-flip">阵亡</span>');
  $('playerStatus').innerHTML = status.join('');

  $('playerJudgeArea').innerHTML = p.judgeArea.map(j => `<span class="judge-badge">${esc(j.name)}</span>`).join('');

  setEquipSlot('slot-weapon', p.equip.find(e => e.sub === '武器'), '武器');
  setEquipSlot('slot-armor', p.equip.find(e => e.sub === '防具'), '防具');
  setEquipSlot('slot-horse-1', p.equip.find(e => e.horse === -1), '-1马');
  setEquipSlot('slot-horse+1', p.equip.find(e => e.horse === 1), '+1马');

  const selfChip = $('selfTargetChip');
  const selfSelected = AS.selectedTargets.includes(0);
  const showSelf = AS.type !== null && AS.maxTargets > 0 && valid.has(0);
  selfChip.classList.toggle('show', showSelf);
  selfChip.classList.toggle('selected', showSelf && selfSelected);
  selfChip.textContent = selfSelected ? '已选择自己' : '选择自己';

  // 对手
  const oppEl = $('opponents');
  oppEl.innerHTML = '';
  for (let i = 1; i < G.players.length; i++) {
    const o = G.players[i];
    const targetable = o.alive && AS.type !== null && AS.maxTargets > 0 && valid.has(i);
    const selected = AS.selectedTargets.includes(i);
    const div = document.createElement('div');
    div.className = `opponent-card ${o.alive ? '' : 'dead'} ${G.current === i ? 'active-turn' : ''} ${o.isFlipped ? 'flipped' : ''} ${targetable ? 'targetable' : ''} ${selected ? 'selected-target' : ''}`;
    div.style.cssText = heroStyleVars(o.hero);
    const showIdentity = !( (G.mode === 'standard' || G.mode === 'military8')
      && G.hideIdentities && o.identity !== '主公' && o.alive && !G.gameOver );
    const idText = (G.mode === 'standard' || G.mode === 'military8')
      ? (showIdentity ? o.identity : '？') : '混战';
    let hpPips = '';
    for (let j = 0; j < o.maxHp; j++) hpPips += `<span class="hp-pip ${j < Math.min(o.hp, o.maxHp) ? 'on' : ''}"></span>`;
    const equipChips = o.equip.map(e => `<span class="opp-equip-chip">${esc(e.name)}</span>`).join('');
    const badges = [];
    if (o.yinMark > 0) badges.push(`<span class="badge badge-yin">颤音 ${o.yinMark}</span>`);
    if (o.rage > 0) badges.push(`<span class="badge badge-rage">暴怒 ${o.rage}</span>`);
    if (o.stars.length > 0) badges.push(`<span class="badge badge-star">星 ${o.stars.length}</span>`);
    if (o.wsMarks) Object.entries(o.wsMarks).forEach(([k, v]) => { if (Number(v) > 0) badges.push(`<span class="badge badge-star">${esc(k)} ${v}</span>`); });
    if (o.fog) badges.push('<span class="badge badge-fog">大雾</span>');
    if (o.isFlipped) badges.push('<span class="badge badge-flip">翻面</span>');
    const judgeHtml = o.judgeArea.length
      ? `<div class="opp-judge">${o.judgeArea.map(j => `<span class="judge-badge">${esc(j.name)}</span>`).join('')}</div>` : '';

    div.innerHTML = `
      ${judgeHtml}
      <div class="opp-top">
        <div class="opp-portrait">${esc(heroPortraitChar(o.hero))}</div>
        <div class="opp-name-wrap">
          <div class="opp-name">${esc(o.name)}</div>
          <div class="opp-hero">${esc(o.hero)}</div>
        </div>
        <div class="opp-identity">${esc(idText)}</div>
      </div>
      <div class="opp-hp-row">
        <div class="opp-hp-pips">${hpPips}</div>
        <span class="opp-hp-text">${Math.max(0, o.hp)}/${o.maxHp}</span>
        <span class="opp-hand-count">手牌 ${o.hand.length}</span>
      </div>
      <div class="opp-skills">${HEROES[o.hero].skills.join(' · ')}</div>
      <div class="opp-equip-row">${equipChips}</div>
      <div class="opp-badges">${badges.join('')}</div>`;

    div.onclick = () => {
      if (targetable) handleTargetClick(i);
      else if (G.current === 0 || G.gameOver) showOpponentInfo(i);
      else toast('对手回合中，暂不能查看详情');
    };
    oppEl.appendChild(div);
  }

  renderLog();
  renderHand();
  updateHintAndButtons();
  if (isOnlineHost()) publishState();
}

function setEquipSlot(id, eq, label) {
  const el = $(id);
  if (!el) return;
  el.className = 'equip-slot' + (eq ? ' has-card' : '');
  el.title = eq ? (CARD_DESC[eq.name] || '') : label;
  if (eq) {
    const icon = eq.horse ? (eq.horse === -1 ? '−1' : '+1') : eq.sub === '武器' ? '刃' : eq.sub === '防具' ? '甲' : '马';
    el.innerHTML = `<span class="eq-icon">${icon}</span><span class="eq-name">${esc(eq.name)}</span>`;
  } else {
    el.innerHTML = `<span class="eq-slot-name">${label}</span>`;
  }
}

function renderHand() {
  const p = G.players[0];
  const el = $('playerHand');
  if (!p || !el) return;
  const AS = G.actionState;
  const canBase = G.current === 0 && p.alive && !G.gameOver && !G.quit
    && !G.isAnimating && !G.turnEnding && !G.awaitingResponse && !G.modalOpen;
  const selectable = G.isDiscarding || (G.phase === '出牌' && canBase && !G.isDiscarding);
  let html = '';
  p.hand.forEach((c, i) => {
    let selected = false;
    if (G.isDiscarding) selected = G.selectedDiscardIdxs.includes(i);
    else if (AS.type === 'card') selected = AS.cardIdx === i;
    else if (AS.type === 'skill') selected = AS.cardIdx === i || AS.multiCardIdxs.includes(i);
    let disabled = !selectable;
    if (AS.type === 'skill' && AS.skillName === '月光摩挲连绵') disabled = true;
    if (AS.type === 'skill' && AS.skillName === '奇袭' && c.red) disabled = true;
    html += cardHtml(c, i, selected, disabled);
  });
  el.innerHTML = html;
  el.querySelectorAll('.card').forEach(node => {
    node.onclick = () => onSelectCard(Number(node.dataset.idx));
  });
}

/* ============================================================
   十九、动画与播报
   ============================================================ */
function animateCardFly(fromEl, toEl, card, showFace = true) {
  if (G.quit || !fromEl || !toEl) return Promise.resolve();
  return new Promise(async resolve => {
    const r1 = fromEl.getBoundingClientRect();
    const r2 = toEl.getBoundingClientRect();
    const clone = document.createElement('div');
    clone.className = 'card-fly' + (showFace ? '' : ' back');
    if (showFace && card) {
      clone.innerHTML = `<div class="cf-name">${esc(card.name || '')}</div><div class="cf-sub">${card.suit || ''}${card.point || ''} ${esc(card.type || '')}</div>`;
    }
    clone.style.left = `${r1.left + r1.width / 2 - 32}px`;
    clone.style.top = `${r1.top + r1.height / 2 - 45}px`;
    document.body.appendChild(clone);
    await sleep(20);
    clone.style.left = `${r2.left + r2.width / 2 - 32}px`;
    clone.style.top = `${r2.top + r2.height / 2 - 45}px`;
    clone.style.transform = 'scale(.55)';
    clone.style.opacity = '.28';
    await sleep(390);
    clone.remove();
    resolve();
  });
}

function animateDamage(index, amount, type = 'normal') {
  const el = index === 0 ? $('playerArea') : document.querySelectorAll('.opponent-card')[index - 1];
  if (el) {
    el.classList.add('anim-shake');
    setTimeout(() => el.classList.remove('anim-shake'), 430);
  }
  const rect = el ? el.getBoundingClientRect() : { left: window.innerWidth / 2, top: window.innerHeight / 2, width: 0, height: 0 };
  const ft = document.createElement('div');
  ft.className = 'float-text' + (type === 'loss' ? ' loss' : '');
  if (type === 'fire') ft.style.color = '#ffb37a';
  if (type === 'thunder') ft.style.color = '#a9c7ff';
  ft.textContent = `-${amount}`;
  ft.style.left = `${rect.left + rect.width / 2 - 12}px`;
  ft.style.top = `${rect.top + Math.min(rect.height / 2, 40)}px`;
  document.body.appendChild(ft);
  setTimeout(() => ft.remove(), 1100);
  vibrate([45, 25, 45]);
}

function showKillBanner() {
  if (G.quit) return;
  G.playerKillCount++;
  const texts = ['', '一破：卧龙出山', '二破：一战成名', '三破：天下无双', '四破：举世皆惊', '五破：神鬼莫测'];
  const banner = $('killBanner');
  if (!banner) return;
  banner.textContent = texts[Math.min(G.playerKillCount, 5)];
  banner.classList.add('show');
  sound('kill');
  vibrate(100);
  setTimeout(() => banner.classList.remove('show'), 1900);
}

/* ============================================================
   二十、信息弹窗 / 大雾
   ============================================================ */
function skillTagsHtml(hero) {
  return HEROES[hero].skills.map(s => `<span class="skill-chip ${UNIMPLEMENTED.has(s) ? 'off' : !ACTIVE_SKILLS.has(s) ? 'passive' : ''}" style="cursor:default">${esc(s)}${UNIMPLEMENTED.has(s) ? ' ·未实装' : ''}</span>`).join('');
}
function showSkillDetail(heroName) {
  const data = HEROES[heroName];
  if (!data) return;
  if (G.players.length && G.current !== 0 && !G.gameOver) {
    toast('对手回合中，暂不能查看详情');
    return;
  }
  const k = KINGDOMS[data.kingdom] || KINGDOMS['群'];
  const body = `
    <div style="display:flex;gap:12px;align-items:center;margin-bottom:10px">
      <div class="hero-select-card" style="${heroStyleVars(heroName)};min-height:0;width:88px;height:110px;padding:8px;cursor:default">
        <div class="h-avatar" style="width:52px;height:52px;font-size:24px">${esc(heroPortraitChar(heroName))}</div>
        <div class="h-name" style="font-size:13px">${esc(heroName)}</div>
        <div class="h-meta" style="color:#e09090">❤ ${data.hp}</div>
      </div>
      <div style="flex:1">
        <div style="font-family:var(--serif);font-size:17px;color:var(--gold-2)">${esc(data.title)}</div>
        <div class="dim" style="margin-top:5px">${data.kingdom}势力 · ${data.gender === 'female' ? '女' : '男'} · ${data.hp}体力上限</div>
        <div style="margin-top:8px">${skillTagsHtml(heroName)}</div>
      </div>
    </div>
    ${data.skills.map(s => `<div class="preview-card" style="align-items:flex-start;flex-direction:column;gap:4px">
      <div style="color:#8fc09a;font-weight:600;font-size:12px">${esc(s)}${UNIMPLEMENTED.has(s) ? ' <span class="tag off">未实装</span>' : ''}</div>
      <div class="dim" style="font-size:11px;line-height:1.55">${esc(skillDescFor(heroName, s))}</div>
    </div>`).join('')}`;
  openModal({
    title: heroName,
    subtitle: `${data.kingdom} · ${data.title}`,
    body,
    wide: true,
    buttons: [{ text:'关闭', value:null, cls:'ghost' }],
  });
}
function showOpponentInfo(index) {
  const o = G.players[index];
  if (!o) return;
  const identityMode = G.mode === 'standard' || G.mode === 'military8';
  const reveal = !identityMode ? true : (!G.hideIdentities || o.identity === '主公' || !o.alive || G.gameOver);
  const badges = [
    o.yinMark > 0 ? `颤音 ${o.yinMark}` : '',
    o.rage > 0 ? `暴怒 ${o.rage}` : '',
    o.stars.length > 0 ? `星 ${o.stars.length}` : '',
    o.fog ? '大雾' : '',
    o.isFlipped ? '翻面' : '',
    ...(o.wsMarks ? Object.entries(o.wsMarks).filter(([, v]) => Number(v) > 0).map(([k, v]) => `${k} ${v}`) : []),
    !o.alive ? '阵亡' : '',
  ].filter(Boolean).join(' · ') || '无';
  const body = `
    <div class="dim" style="line-height:1.8">
      体力：${Math.max(0, o.hp)}/${o.maxHp} · 手牌：${o.hand.length} 张<br>
      身份：${reveal ? esc(o.identity) : '？'} · 状态：${esc(badges)}<br>
      装备：${o.equip.length ? o.equip.map(e => esc(e.name)).join('、') : '无'}<br>
      判定区：${o.judgeArea.length ? o.judgeArea.map(j => esc(j.name)).join('、') : '无'}
    </div>
    <div style="margin-top:12px">${o.skills ? '' : ''}${skillTagsHtml(o.hero)}</div>
    <div style="margin-top:10px">
      ${HEROES[o.hero].skills.map(s => `<p class="skill-line" style="font-size:11px;line-height:1.6;margin:5px 0"><b style="color:#8fc09a">${esc(s)}</b>：${esc(skillDescFor(o.hero, s))}</p>`).join('')}
    </div>`;
  openModal({
    title: `${o.name} · ${o.hero}`,
    subtitle: `${HEROES[o.hero].kingdom} · ${HEROES[o.hero].title}`,
    body,
    wide: true,
    buttons: [{ text:'关闭', value:null, cls:'ghost' }],
  });
}

async function performDawu(p) {
  if (G.quit || !p.alive || p.hero !== '神诸葛亮' || p.stars.length === 0) return;
  const alive = G.players.filter(q => q.alive);
  let selected = [];
  if (p.control === 'remote') {
    const res = await requestRemote('dawu', {
      alive: alive.map(q => ({ seat: q.seat, name: q.name, hero: q.hero, hp: q.hp, maxHp: q.maxHp })),
      max: p.stars.length,
    }, p.seat);
    if (!res || !res.value) return;
    selected = (Array.isArray(res.value.seats) ? res.value.seats : [])
      .map(seat => G.players.findIndex(q => q.seat === seat))
      .filter(i => i >= 0);
    selected = [...new Set(selected)];
    if (selected.length > p.stars.length) selected = selected.slice(0, p.stars.length);
  } else if (p.control === 'local' || p.isHuman) {
    selected = await openModal({
        title: '大雾',
        subtitle: '结束阶段 · 弃置任意张「星」，令等量角色获得大雾',
        wide: true,
        closable: true,
        body: `<div class="dim" style="margin-bottom:8px">当前星：${p.stars.length} 枚。大雾持续到你的下回合开始，防止非雷电伤害。</div>
          <div class="choose-grid" id="dwGrid">
            ${alive.map((q, i) => `<div class="choose-card" data-i="${i}">
              <div class="cc-name">${q.isHuman ? '你' : esc(q.name)}</div>
              <div class="cc-meta">${esc(q.hero)} · ${Math.max(0, q.hp)}/${q.maxHp}</div>
            </div>`).join('')}
          </div>`,
        build: (content, close) => {
          const sel = new Set();
          const grid = content.querySelector('#dwGrid');
          const count = document.createElement('div');
          count.className = 'dim';
          count.style.marginTop = '8px';
          content.querySelector('.modal-body').appendChild(count);
          const actions = content.querySelector('.modal-actions');
          const confirm = document.createElement('button');
          confirm.className = 'btn primary';
          confirm.textContent = '发动大雾';
          const skip = document.createElement('button');
          skip.className = 'btn ghost';
          skip.textContent = '不发动';
          const renderSel = () => {
            grid.querySelectorAll('.choose-card').forEach(el => el.classList.toggle('on', sel.has(Number(el.dataset.i))));
            count.textContent = `已选 ${sel.size} 名角色（消耗 ${sel.size} 枚星）`;
            confirm.disabled = sel.size === 0;
          };
          grid.querySelectorAll('.choose-card').forEach(el => {
            el.onclick = () => {
              const i = Number(el.dataset.i);
              if (sel.has(i)) sel.delete(i);
              else {
                if (sel.size >= p.stars.length) { toast('「星」不足', true); return; }
                sel.add(i);
              }
              sound('click');
              renderSel();
            };
          });
          confirm.onclick = () => { if (sel.size) close([...sel]); };
          skip.onclick = () => { sound('click'); close(null); };
          actions.appendChild(skip);
          actions.appendChild(confirm);
          renderSel();
        },
    });
  } else {
    const allies = alive.filter(q => q === p || !isEnemy(p, q));
    allies.sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp));
    selected = allies.slice(0, Math.min(2, p.stars.length)).map(q => G.players.indexOf(q));
    await sleep(350);
  }
  if (!selected || !selected.length || G.quit) return;
  const n = Math.min(selected.length, p.stars.length);
  const stars = p.stars.splice(0, n);
  discardCards(stars);
  selected.slice(0, n).forEach(i => {
    const q = G.players[i];
    if (q && q.alive) {
      q.fog = true;
      addLog(`大雾：${q.name} 获得保护（直到神诸葛亮的下回合开始）。`, 'skill');
    }
  });
  sound('skill');
  renderAll();
  await sleep(400);
}

/* ============================================================
   二十一、玩家选牌与目标
   ============================================================ */
function onSelectCard(idx) {
  const p = G.players[0], AS = G.actionState;
  if (G.quit || G.gameOver || !p || !p.alive) return;
  sound('click');
  if (G.isDiscarding) {
    if (G.selectedDiscardIdxs.includes(idx)) {
      G.selectedDiscardIdxs = G.selectedDiscardIdxs.filter(i => i !== idx);
    } else if (G.selectedDiscardIdxs.length < G.discardCount) {
      G.selectedDiscardIdxs.push(idx);
    }
    // 完整重绘，确保「确认弃牌」按钮的禁用态与已选数量始终同步。
    renderAll();
    return;
  }
  if (G.current !== 0 || G.phase !== '出牌' || G.isAnimating || G.turnEnding
      || G.awaitingResponse || G.modalOpen) return;

  if (AS.type === 'skill') {
    if (AS.skillName === '月光摩挲连绵') return;
    if (AS.skillName === '仁德' || AS.skillName === '制衡') {
      const k = AS.multiCardIdxs.indexOf(idx);
      if (k >= 0) AS.multiCardIdxs.splice(k, 1);
      else AS.multiCardIdxs.push(idx);
      AS.multiCardIdxs = [...new Set(AS.multiCardIdxs)];
      renderAll();
      return;
    }
    if (AS.skillName === '青囊' || AS.skillName === '奇袭' || AS.skillName === '离间') {
      if (AS.skillName === '奇袭' && p.hand[idx] && p.hand[idx].red) {
        toast('奇袭需要黑色牌', true);
        return;
      }
      AS.cardIdx = idx;
      AS.selectedTargets = [];
      renderAll();
      return;
    }
    return;
  }

  if (AS.type === 'card' && AS.cardIdx === idx) {
    G.actionState = freshActionState();
    renderAll();
    return;
  }
  const card = p.hand[idx];
  if (!card) return;
  G.actionState = freshActionState();
  const AS2 = G.actionState;
  AS2.type = 'card';
  AS2.cardIdx = idx;
  AS2.maxTargets = targetCountForSub(card.sub);
  AS2.selectedTargets = [];
  renderAll();
}

function handleTargetClick(index) {
  const p = G.players[0], AS = G.actionState;
  if (G.quit || G.gameOver || !p || !p.alive) return;
  if (G.current !== 0 || G.phase !== '出牌' || G.isAnimating || G.turnEnding
      || G.awaitingResponse || G.modalOpen) return;
  if (!AS.type || AS.maxTargets <= 0) return;
  if (index === 0 && !(AS.type === 'skill' && AS.skillName === '青囊')) return;
  const valid = getPlayTargets();
  if (!valid.has(index)) {
    toast('该角色不是合法目标', true);
    return;
  }
  const pos = AS.selectedTargets.indexOf(index);
  if (pos >= 0) AS.selectedTargets.splice(pos, 1);
  else {
    if (AS.selectedTargets.length >= AS.maxTargets) AS.selectedTargets.shift();
    AS.selectedTargets.push(index);
  }
  sound('click');
  vibrate(8);
  renderAll();
}

/* ============================================================
   二十二、技能面板与发动
   ============================================================ */
function skillUsability(p, s) {
  if (UNIMPLEMENTED.has(s)) return { can:false, reason:'本版未实装' };
  if (!ACTIVE_SKILLS.has(s)) return { can:false, reason:'' };
  if (s === '仁德') {
    return p.hand.length > 0 ? { can:true } : { can:false, reason:'没有手牌' };
  }
  if (s === '制衡') {
    if (p.flags.zhihengUsed) return { can:false, reason:'本回合已发动' };
    return p.hand.length > 0 ? { can:true } : { can:false, reason:'没有手牌' };
  }
  if (s === '苦肉') {
    return p.alive ? { can:true } : { can:false, reason:'已阵亡' };
  }
  if (s === '青囊') {
    if (p.flags.qingnangUsed) return { can:false, reason:'本回合已发动' };
    if (!p.hand.length) return { can:false, reason:'没有手牌' };
    if (!G.players.some(q => q.alive && q.hp < q.maxHp)) return { can:false, reason:'没有已受伤角色' };
    return { can:true };
  }
  if (s === '奇袭') {
    return p.hand.some(c => !c.red) ? { can:true } : { can:false, reason:'没有黑色手牌' };
  }
  if (s === '离间') {
    if (p.flags.lijianUsed) return { can:false, reason:'本回合已发动' };
    if (!p.hand.length) return { can:false, reason:'没有手牌' };
    const males = G.players.filter(q => q.alive && q !== p && HEROES[q.hero].gender === 'male'
      && !(q.hero === '诸葛亮' && q.hand.length === 0));
    return males.length >= 2 ? { can:true } : { can:false, reason:'存活男性角色不足两名' };
  }
  if (s === '神愤') {
    if (p.flags.shenfenUsed) return { can:false, reason:'本回合已发动' };
    return p.rage >= 6 ? { can:true } : { can:false, reason:`暴怒不足（${p.rage}/6）` };
  }
  if (s === '月光摩挲连绵') {
    const cards = p.hand.length + p.equip.length + p.judgeArea.length;
    if (!cards) return { can:false, reason:'区域内没有牌' };
    if (!G.players.some(q => q.alive && q !== p)) return { can:false, reason:'没有其他存活角色' };
    return { can:true };
  }
  return { can:false, reason:'' };
}

function openSkillPanel() {
  const p = G.players[0];
  if (!p || G.gameOver || G.quit) return;
  const skills = HEROES[p.hero].skills;
  const body = skills.map(s => {
    const active = ACTIVE_SKILLS.has(s);
    const off = UNIMPLEMENTED.has(s);
    const use = skillUsability(p, s);
    return `<div class="preview-card" style="align-items:flex-start;flex-direction:column;gap:6px;margin-bottom:8px;width:100%">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%">
        <div style="color:${off ? '#d89a9a' : active ? '#8fc09a' : '#aab4c0'};font-weight:700;font-size:13px">
          ${esc(s)}
          <span class="tag" style="margin-left:4px">${off ? '未实装' : active ? '主动' : '锁定/被动'}</span>
        </div>
        ${active && !off ? `<button class="btn small ${use.can ? 'primary' : ''}" data-skill="${esc(s)}" ${use.can ? '' : 'disabled'}>发动</button>` : ''}
      </div>
      <div class="dim" style="font-size:11px;line-height:1.6">${esc(skillDescFor(p.hero, s))}</div>
      ${(!use.can && use.reason) ? `<div style="font-size:10px;color:#e09090">${esc(use.reason)}</div>` : ''}
    </div>`;
  }).join('');
  openModal({
    title: `${p.hero} · 技能`,
    subtitle: `${HEROES[p.hero].kingdom} · ${HEROES[p.hero].title}`,
    body,
    wide: true,
    buttons: [{ text:'关闭', value:null, cls:'ghost' }],
    build: (content, close) => {
      content.querySelectorAll('[data-skill]').forEach(btn => {
        btn.onclick = () => {
          const s = btn.dataset.skill;
          close(null);
          startSkill(s);
        };
      });
    },
  });
}

async function chooseYueguangCard(p) {
  const list = [];
  p.hand.forEach((c, i) => list.push({ zone:'hand', index:i, card:c }));
  p.equip.forEach((c, i) => list.push({ zone:'equip', index:i, card:c }));
  p.judgeArea.forEach((c, i) => list.push({ zone:'judge', index:i, card:c }));
  if (!list.length) return null;
  return await new Promise(resolve => {
    openModal({
      title: '月光摩挲连绵',
      subtitle: '弃置你区域内一张牌',
      wide: true,
      closable: true,
      body: `<div class="dim" style="margin-bottom:8px">手牌、装备区和判定区均可选择。若弃置的是装备牌，可以额外指定一名角色。</div>
        <div class="modal-scroll"><div class="choose-grid" id="ygGrid">
          ${list.map((x, i) => `<div class="choose-card" data-i="${i}">
            <div class="cc-name">${esc(x.card.name)}</div>
            <div class="cc-meta">${x.zone === 'hand' ? '手牌' : x.zone === 'equip' ? '装备区' : '判定区'} · ${x.card.suit}${x.card.point}</div>
          </div>`).join('')}
        </div></div>`,
      build: (content, close) => {
        content.querySelectorAll('#ygGrid .choose-card').forEach(el => {
          el.onclick = () => { sound('click'); close(list[Number(el.dataset.i)]); };
        });
      },
    }).then(resolve);
  });
}

async function startSkill(skillName) {
  const p = G.players[0];
  if (G.quit || G.gameOver || !p || !p.alive) return;
  if (G.current !== 0 || G.phase !== '出牌' || G.isAnimating || G.turnEnding
      || G.awaitingResponse || G.modalOpen) return;
  const use = skillUsability(p, skillName);
  if (!use.can) { toast(use.reason || '现在无法发动该技能', true); return; }
  G.actionState = freshActionState();
  const AS = G.actionState;
  AS.type = 'skill';
  AS.skillName = skillName;

  if (skillName === '苦肉' || skillName === '神愤') {
    AS.maxTargets = 0;
    renderAll();
    if (isOnlineGuest()) guestSendPlayAction();
    else executeSkill();
    return;
  }
  if (skillName === '月光摩挲连绵') {
    const pick = await chooseYueguangCard(p);
    if (!pick || G.quit) { G.actionState = freshActionState(); renderAll(); return; }
    AS.zoneCard = pick.card;
    AS.zoneType = pick.zone;
    AS.zoneIndex = pick.index;
    AS.maxTargets = pick.card.type === '装备' ? 2 : 1;
    AS.selectedTargets = [];
    renderAll();
    return;
  }
  if (skillName === '仁德') AS.maxTargets = 1;
  else if (skillName === '青囊') AS.maxTargets = 1;
  else if (skillName === '奇袭') AS.maxTargets = 1;
  else if (skillName === '离间') AS.maxTargets = 2;
  else AS.maxTargets = 0;
  renderAll();
}


