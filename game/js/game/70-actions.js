/* 执行出牌技能 / AI（源自 V12 主脚本第 4766 行起） */
/* ============================================================
   二十二·五、房主处理客人的远程操作
   ============================================================ */
function applyRemoteDiscard(p, ids, count) {
  if (!p || !Array.isArray(ids) || ids.length !== count) return false;
  if (new Set(ids).size !== ids.length) return false;
  const picked = [];
  for (const id of ids) {
    const i = p.hand.findIndex(c => c.id === id);
    if (i < 0) return false;
    picked.push(i);
  }
  picked.sort((a, b) => {
    const ca = p.hand[a], cb = p.hand[b];
    const va = !!(ca && (ca._isVoid || ca.name === '虚无'));
    const vb = !!(cb && (cb._isVoid || cb.name === '虚无'));
    if (va !== vb) return va ? 1 : -1; // 普通牌先弃，虚无后弃
    return b - a;
  });
  const cards = [];
  for (const i of picked) {
    const c = p.hand.splice(i, 1)[0];
    if (c) cards.push(c);
  }
  discardCards(cards);
  addLog(`${p.name} 弃置了 ${cards.length} 张手牌。`, 'sys');
  return true;
}

async function applyRemotePlayAction(p, action) {
  if (!isOnlineHost() || !p || p.control !== 'remote' || !p.alive) return false;
  if (G.quit || G.gameOver || G.players[G.current] !== p || G.phase !== '出牌') return false;
  const AS = freshActionState();
  if (action.type === 'equip' || (action.type === 'play' && action.equip)) {
    const card = p.hand.find(c => c.id === action.cardId);
    if (!card || card.type !== '装备') return false;
    AS.type = 'card';
    AS.cardIdx = p.hand.indexOf(card);
    AS.maxTargets = 0;
    AS.selectedTargets = [];
    G.actionState = AS;
    await executePlayCard(p, AS);
    return true;
  }
  if (action.type === 'play') {
    const card = p.hand.find(c => c.id === action.cardId);
    if (!card) return false;
    if (card.type === '装备' && !action.convertedSub) {
      AS.type = 'card';
      AS.cardIdx = p.hand.indexOf(card);
      G.actionState = AS;
      await executePlayCard(p, AS);
      return true;
    }
    const conv = getConversion(card, p);
    const convertedSub = action.convertedSub || null;
    if (convertedSub && (!conv || conv.sub !== convertedSub)) return false;
    if (!convertedSub && (card.sub === '闪' || card.sub === '无懈可击')) return false;
    const finalSub = convertedSub || card.sub;
    AS.type = 'card';
    AS.cardIdx = p.hand.indexOf(card);
    AS.convertedSub = convertedSub;
    AS.isFire = convertedSub ? (convertedSub === '火杀' || !!(conv && conv.isFire)) : (card.sub === '火杀');
    AS.maxTargets = targetCountForSub(finalSub);
    AS.selectedTargets = Array.isArray(action.targetSeats) ? action.targetSeats.slice() : [];
    if (!canConfirmCard(p, AS)) return false;
    G.actionState = AS;
    await executePlayCard(p, AS);
    return true;
  }
  return false;
}

async function applyRemoteSkillAction(p, action) {
  if (!isOnlineHost() || !p || p.control !== 'remote' || !p.alive) return false;
  if (G.quit || G.gameOver || G.players[G.current] !== p || G.phase !== '出牌') return false;
  const skill = action.skill;
  if (!skill || !HEROES[p.hero].skills.includes(skill)) return false;
  const use = skillUsability(p, skill);
  if (!use.can) return false;
  const AS = freshActionState();
  AS.type = 'skill';
  AS.skillName = skill;
  AS.selectedTargets = Array.isArray(action.targetSeats) ? action.targetSeats.slice() : [];

  if (skill === '仁德' || skill === '制衡') {
    const ids = Array.isArray(action.cardIds) ? action.cardIds : [];
    if (!ids.length) return false;
    const idxs = [];
    for (const id of new Set(ids)) {
      const i = p.hand.findIndex(c => c.id === id);
      if (i < 0) return false;
      idxs.push(i);
    }
    AS.multiCardIdxs = idxs;
    AS.maxTargets = skill === '仁德' ? 1 : 0;
  } else if (skill === '青囊' || skill === '奇袭' || skill === '离间') {
    const i = p.hand.findIndex(c => c.id === action.cardId);
    if (i < 0) return false;
    AS.cardIdx = i;
    AS.maxTargets = skill === '离间' ? 2 : 1;
  } else if (skill === '月光摩挲连绵') {
    let idx = -1, card = null;
    if (action.zoneType === 'hand') {
      idx = p.hand.findIndex(c => c.id === action.zoneCardId); card = p.hand[idx];
    } else if (action.zoneType === 'equip') {
      idx = p.equip.findIndex(c => c.id === action.zoneCardId); card = p.equip[idx];
    } else if (action.zoneType === 'judge') {
      idx = p.judgeArea.findIndex(c => c.id === action.zoneCardId); card = p.judgeArea[idx];
    }
    if (!card) return false;
    AS.zoneCard = card;
    AS.zoneType = action.zoneType;
    AS.zoneIndex = idx;
    AS.maxTargets = card.type === '装备' ? 2 : 1;
  } else if (skill === '苦肉' || skill === '神愤') {
    AS.maxTargets = 0;
  } else {
    return false;
  }

  if (skill !== '苦肉' && skill !== '神愤' && !canConfirmSkill(p, AS)) return false;
  G.actionState = AS;
  await executeSkill(p, AS);
  return true;
}

async function remotePlayTurn(p) {
  if (!isOnlineHost() || !p || p.control !== 'remote') return;
  if (G.quit || G.gameOver) return;
  publishState(true);
  while (!G.quit && !G.gameOver && p.alive && G.players[G.current] === p && G.phase === '出牌') {
    const reply = await requestRemote('play', { seat: p.seat }, p.seat);
    if (!reply || G.quit || G.gameOver) return;
    if (G.players[G.current] !== p || G.phase !== '出牌') break;
    const action = reply.action;
    if (!action) {
      sendNet({ t: 'event', kind: 'invalid', payload: { msg: '没有收到有效操作。' } });
      continue;
    }
    if (action.type === 'end') break;
    let ok = false, err = '';
    try {
      if (action.type === 'play' || action.type === 'equip') ok = await applyRemotePlayAction(p, action);
      else if (action.type === 'skill') ok = await applyRemoteSkillAction(p, action);
      else err = '不支持的操作类型。';
    } catch (e) {
      console.error(e);
      err = e && e.message ? e.message : '结算失败。';
    }
    if (!ok) {
      sendNet({ t: 'event', kind: 'invalid', payload: { msg: err || '操作无效或目标不合法。' } });
      publishState(true);
    } else {
      publishState(true);
    }
  }
  if (G.quit || G.gameOver) return;
  await endTurn();
}

/* ============================================================
   二十三、执行出牌 / 技能
   ============================================================ */
// 一张牌“使用”时的目标集合。AOE 的目标与单指牌不同：
// - 南蛮/万箭：所有其他存活角色
// - 桃园/五谷：全场所有存活角色（包括自己）
// - 桃/酒/无中/装备：默认目标为自己
// 响应牌（闪/无懈）不经过这里，它们属于“打出”而不是“使用”。
function inferUseTargets(source, card, selectedTargets = []) {
  if (!source || !card) return [];
  const sub = typeof effectiveSub === 'function' ? effectiveSub(card) : (card.sub || card.name || '');
  const alive = (G.players || []).filter(p => p && p.alive);
  if (sub === '南蛮入侵' || sub === '万箭齐发') return alive.filter(p => p !== source);
  if (sub === '桃园结义' || sub === '五谷丰登') return alive.slice();
  if (['桃', '酒', '无中生有', '闪电'].includes(sub) || card.type === '装备') return [source];
  const list = Array.isArray(selectedTargets) ? selectedTargets : [];
  return list.map(i => G.players[i]).filter(p => p && p.alive);
}

async function executePlayCard(actor = null, action = null, opts = {}) {
  if (isOnlineGuest()) return;
  const p = actor || G.players[0], AS = action || G.actionState;
  if (G.quit || G.gameOver || !p || !p.alive || G.isAnimating || G.turnEnding) return;
  if (!opts.outOfTurn && (G.players[G.current] !== p || G.phase !== '出牌' || G.awaitingResponse || G.modalOpen)) return;
  if (G.awaitingResponse || G.modalOpen) return;
  if (AS.type !== 'card') return;
  const card = p.hand[AS.cardIdx];
  if (!card) { G.actionState = freshActionState(); renderAll(); return; }
  const finalSub = AS.convertedSub || card.sub;

  if (card.type === '装备' && !AS.convertedSub) {
    const ci = p.hand.indexOf(card);
    if (ci < 0) return;
    G.isAnimating = true;
    const old = card.sub === '坐骑'
      ? p.equip.find(e => e.horse === card.horse)
      : p.equip.find(e => e.sub === card.sub);
    if (old) {
      const oi = p.equip.indexOf(old);
      if (oi >= 0) p.equip.splice(oi, 1);
      discardCards([old]);
      addLog(`弃置了旧装备【${old.name}】。`, 'sys');
    }
    p.hand.splice(ci, 1);
    p.equip.push(card);
    sound('card');
    addLog(`${p.name} 装备了【${card.name}】。`, 'hl');
    if (p === G.players[0]) await animateCardFly($('playerHand'), $('playerArea'), card, true);
    else await sleep(120);
    G.actionState = freshActionState();
    G.isAnimating = false;
    renderAll();
    return;
  }

  if (!AS.convertedSub && (card.sub === '无懈可击' || card.sub === '闪')) {
    toast(card.sub === '闪' ? '【闪】只能在响应时使用' : '【无懈可击】只能在响应时使用', true);
    return;
  }
  if (finalSub === '桃' && p.hp >= p.maxHp) {
    toast('体力已满，无法使用【桃】', true);
    return;
  }
  if (!canConfirmCard(p, AS)) return;
  const target = AS.selectedTargets.length ? G.players[AS.selectedTargets[0]] : null;
  card._usedAs = AS.convertedSub || null;
  card._converted = !!AS.convertedSub;
  card._isFire = AS.isFire || finalSub === '火杀' || card.sub === '火杀';
  const useTargets = inferUseTargets(p, card, AS.selectedTargets);
  const ci = p.hand.indexOf(card);
  if (ci < 0) return;
  p.hand.splice(ci, 1);
  G.actionState = freshActionState();
  G.isAnimating = true;
  renderAll();
  sound('card');
  vibrate(18);
  await sleep(140);
  await resolveCard(p, card, target, { isFire: card._isFire, targets: useTargets });
  finalizeUsedCard(card);
  G.isAnimating = false;
  if (G.quit) return;
  if (G.gameOver) { renderAll(); return; }
  if (!p.alive) {
    if (!opts.outOfTurn && !G.gameOver) nextTurn();
    return;
  }
  renderAll();
}

async function performShenfen(p) {
  if (G.quit || !p || !p.alive || p.flags.shenfenUsed || p.rage < 6) return;
  p.flags.shenfenUsed = true;
  p.rage -= 6;
  addLog('神吕布发动【神愤】！', 'skill');
  sound('skill');
  renderAll();
  await sleep(500);
  for (const other of G.players) {
    if (G.quit || G.gameOver || !p.alive) break;
    if (other === p || !other.alive) continue;
    await dealDamage(p, other, 1, null, {});
    if (G.quit || G.gameOver) break;
    if (other.alive) {
      const hand = other.hand.splice(0, Math.min(4, other.hand.length));
      discardCards(hand);
      const eq = other.equip.splice(0);
      discardCards(eq);
      addLog(`${other.name} 弃置装备区所有牌和最多四张手牌。`, 'skill');
    }
    renderAll();
    await sleep(350);
  }
  renderAll();
}

async function executeSkill(actor = null, action = null) {
  if (isOnlineGuest()) return;
  const p = actor || G.players[0], AS = action || G.actionState;
  if (G.quit || G.gameOver || !p || !p.alive || G.isAnimating) return;
  if (G.players[G.current] !== p || G.phase !== '出牌' || G.awaitingResponse || G.modalOpen) return;
  const skillName = AS.skillName;
  if (!skillName) return;
  G.isAnimating = true;
  if (p === G.players[0]) updateActionUI();
  sound('skill');
  renderAll();

  switch (skillName) {
    case '仁德': {
      const target = G.players[AS.selectedTargets[0]];
      const idxs = [...new Set(AS.multiCardIdxs)].sort((a, b) => b - a);
      if (!target || !target.alive || !idxs.length) break;
      const cards = [];
      for (const i of idxs) {
        const c = p.hand.splice(i, 1)[0];
        if (c) cards.push(c);
      }
      if (!cards.length) break;
      const prior = p.renDeGiven || 0;
      target.hand.push(...cards);
      p.renDeGiven = prior + cards.length;
      addLog(`仁德：${p.name} 将 ${cards.length} 张手牌交给 ${target.name}。`, 'skill');
      if (prior < 2 && p.renDeGiven >= 2 && p.hp < p.maxHp) {
        p.hp++;
        addLog('仁德：回复1点体力。', 'heal');
      }
      break;
    }
    case '制衡': {
      if (p.flags.zhihengUsed) break;
      const idxs = [...new Set(AS.multiCardIdxs)].sort((a, b) => b - a);
      if (!idxs.length) break;
      const cards = [];
      for (const i of idxs) {
        const c = p.hand.splice(i, 1)[0];
        if (c) cards.push(c);
      }
      discardCards(cards);
      const drawn = drawCards(cards.length);
      p.hand.push(...drawn);
      p.flags.zhihengUsed = true;
      addLog(`制衡：弃置 ${cards.length} 张牌，摸 ${drawn.length} 张牌。`, 'skill');
      break;
    }
    case '苦肉': {
      await loseHp(p, 1, '苦肉');
      if (p.alive) {
        const cards = drawCards(2);
        p.hand.push(...cards);
        addLog(`苦肉：失去1点体力，摸 ${cards.length} 张牌。`, 'skill');
      }
      break;
    }
    case '青囊': {
      if (p.flags.qingnangUsed) break;
      const card = p.hand[AS.cardIdx];
      const target = G.players[AS.selectedTargets[0]];
      if (!card || !target || !target.alive || target.hp >= target.maxHp) break;
      const ci = p.hand.indexOf(card);
      if (ci < 0) break;
      p.hand.splice(ci, 1);
      discardCards([card]);
      target.hp++;
      p.flags.qingnangUsed = true;
      addLog(`青囊：${target.name} 回复1点体力。`, 'heal');
      break;
    }
    case '奇袭': {
      const card = p.hand[AS.cardIdx];
      const target = G.players[AS.selectedTargets[0]];
      if (!card || card.red || !target || !target.alive) break;
      const ci = p.hand.indexOf(card);
      if (ci < 0) break;
      p.hand.splice(ci, 1);
      discardCards([card]);
      addLog(`奇袭：将黑色牌当【过河拆桥】使用。`, 'skill');
      const virtual = { name:'过河拆桥', sub:'过河拆桥', type:'锦囊', virtual:true, suit:card.suit, point:card.point, red:card.red };
      await resolveCard(p, virtual, target, {});
      break;
    }
    case '离间': {
      if (p.flags.lijianUsed) break;
      const card = p.hand[AS.cardIdx];
      const t1 = G.players[AS.selectedTargets[0]];
      const t2 = G.players[AS.selectedTargets[1]];
      if (!card || !t1 || !t2 || !t1.alive || !t2.alive || t1 === t2) break;
      if (HEROES[t1.hero].gender !== 'male' || HEROES[t2.hero].gender !== 'male') break;
      const ci = p.hand.indexOf(card);
      if (ci < 0) break;
      p.hand.splice(ci, 1);
      discardCards([card]);
      p.flags.lijianUsed = true;
      addLog(`离间：${t1.name} 对 ${t2.name} 发起【决斗】。`, 'skill');
      await resolveCard(t1, { name:'决斗', sub:'决斗', type:'锦囊', virtual:true, suit:'', point:'', red:false }, t2, {});
      break;
    }
    case '神愤': {
      await performShenfen(p);
      break;
    }
    case '月光摩挲连绵': {
      const card = AS.zoneCard;
      if (!card) break;
      let removed = null;
      if (AS.zoneType === 'hand') {
        const i = p.hand.indexOf(card);
        if (i >= 0) removed = p.hand.splice(i, 1)[0];
      } else if (AS.zoneType === 'equip') {
        const i = p.equip.indexOf(card);
        if (i >= 0) removed = p.equip.splice(i, 1)[0];
      } else if (AS.zoneType === 'judge') {
        const i = p.judgeArea.indexOf(card);
        if (i >= 0) removed = p.judgeArea.splice(i, 1)[0];
      }
      if (!removed) break;
      discardCards([removed]);
      const targets = AS.selectedTargets.map(i => G.players[i]).filter(q => q && q.alive);
      addLog(`月光摩挲连绵：弃置【${removed.name}】，指定 ${targets.length} 名角色获得「颤音」。`, 'skill');
      for (const t of targets) addYinMark(t, 1);
      break;
    }
    default: break;
  }

  G.actionState = freshActionState();
  G.isAnimating = false;
  if (G.quit) return;
  if (G.gameOver) { renderAll(); return; }
  if (!p.alive) {
    if (G.players[G.current] === p) nextTurn();
    return;
  }
  renderAll();
}

/* ============================================================
   二十四、AI 逻辑
   ============================================================ */
function aiWantsEquip(p, card) {
  if (!p || !card || card.type !== '装备') return false;
  if (card.sub === '武器') {
    const cur = getWeapon(p);
    if (!cur) return true;
    if (card.effect === 'unlimited' && cur.effect !== 'unlimited') return true;
    if (cur.effect === 'unlimited') return false;
    return (card.range || 1) > (cur.range || 1);
  }
  if (card.sub === '防具') return !p.equip.some(e => e.sub === '防具');
  if (card.sub === '坐骑') return !p.equip.some(e => e.horse === card.horse);
  return false;
}

async function aiEquip(p, card) {
  if (!p || !card) return;
  const old = card.sub === '坐骑'
    ? p.equip.find(e => e.horse === card.horse)
    : p.equip.find(e => e.sub === card.sub);
  if (old) {
    const oi = p.equip.indexOf(old);
    if (oi >= 0) p.equip.splice(oi, 1);
    discardCards([old]);
    addLog(`${p.name} 弃置旧装备【${old.name}】。`, 'sys');
  }
  const ci = p.hand.indexOf(card);
  if (ci < 0) return;
  p.hand.splice(ci, 1);
  p.equip.push(card);
  addLog(`${p.name} 装备了【${card.name}】。`, 'hl');
  sound('card');
  renderAll();
  await sleep(260);
}

function getAiAttackCandidates(p) {
  const candidates = [];
  const add = (card, meta, weight) => {
    const proxy = { ...card, _usedAs: meta.as, _converted: meta.converted, _isFire: meta.isFire };
    candidates.push({ card, meta, weight, proxy });
  };
  p.hand.forEach(c => {
    const sub = c.sub;
    if (sub === '杀' || sub === '火杀') {
      add(c, { as: sub, converted:false, isFire: sub === '火杀' }, 0);
    }
    if (p.hero === '赵云' && sub === '闪') {
      add(c, { as:'杀', converted:true, isFire:false }, 1);
    }
    if (p.hero === '关羽' && c.red && sub !== '杀' && sub !== '火杀') {
      add(c, { as:'杀', converted:true, isFire:false }, sub === '桃' ? 4 : 2);
    }
    if (p.hero === '神关羽' && c.suit === '♥' && sub !== '杀' && sub !== '火杀') {
      add(c, { as:'杀', converted:true, isFire:false }, sub === '桃' ? 4 : 2);
    }
    if (p.hero === '宇智波斑白面具' && c.red && sub !== '火杀') {
      add(c, { as:'火杀', converted:true, isFire:true }, sub === '桃' ? 4 : sub === '杀' ? 1 : 2);
    }
  });
  candidates.sort((a, b) => a.weight - b.weight);
  return candidates;
}

function aiValidTargets(p, kind, card, meta) {
  const out = [];
  for (const t of G.players) {
    if (!t || !t.alive || t === p) continue;
    if (!isEnemy(p, t)) continue;
    if (kind === 'kill') {
      if (t.hero === '诸葛亮' && t.hand.length === 0) continue;
      const heart = p.hero === '神关羽' && card && card.suit === '♥';
      const flame = p.hero === '宇智波斑白面具' && meta && meta.converted && meta.as === '火杀';
      if (!heart && !flame && getDistance(p, t) > getAttackRange(p)) continue;
    } else if (kind === 'duel') {
      if (t.hero === '诸葛亮' && t.hand.length === 0) continue;
    } else if (kind === 'dismantle' || kind === 'qixi') {
      if (!(t.hand.length || t.equip.length || t.judgeArea.length)) continue;
    } else if (kind === 'snatch') {
      if (!(t.hand.length || t.equip.length)) continue;
      if (getDistance(p, t) > 1) continue;
    } else if (kind === 'lebu') {
      if (t.judgeArea.some(j => j.name === '乐不思蜀')) continue;
    } else if (kind === 'bingliang') {
      if (t.judgeArea.some(j => j.name === '兵粮寸断')) continue;
      if (getDistance(p, t) > 1) continue;
    } else if (kind === 'yueguang') {
      // any
    }
    out.push(t);
  }
  return out;
}

function chooseAiTarget(p, kind, card, meta) {
  const list = aiValidTargets(p, kind, card, meta);
  if (!list.length) return null;
  if (p.identity === '反贼') {
    const lord = list.find(t => t.identity === '主公');
    if (lord) return lord;
  }
  if (kind === 'lebu' || kind === 'bingliang') {
    return list.slice().sort((a, b) => b.hand.length - a.hand.length)[0];
  }
  if (kind === 'dismantle' || kind === 'snatch') {
    return list.slice().sort((a, b) => (b.equip.length * 2 + b.judgeArea.length) - (a.equip.length * 2 + a.judgeArea.length))[0];
  }
  if (kind === 'duel') {
    return list.slice().sort((a, b) => (a.hand.length + a.hp) - (b.hand.length + b.hp))[0];
  }
  return list.slice().sort((a, b) => a.hp - b.hp)[0];
}

function getAiTrickCard(p) {
  const tricks = [];
  const add = (card, target, priority) => tricks.push({ card, target, priority });
  for (const c of p.hand) {
    if (c.type !== '锦囊') continue;
    if (['无懈可击','闪电','无中生有'].includes(c.sub)) continue;
    if (c.sub === '决斗') {
      const t = chooseAiTarget(p, 'duel', c, null);
      if (t) add(c, t, 1);
    } else if (c.sub === '过河拆桥') {
      const t = chooseAiTarget(p, 'dismantle', c, null);
      if (t) add(c, t, 2);
    } else if (c.sub === '顺手牵羊') {
      const t = chooseAiTarget(p, 'snatch', c, null);
      if (t) add(c, t, 3);
    } else if (c.sub === '乐不思蜀') {
      const t = chooseAiTarget(p, 'lebu', c, null);
      if (t) add(c, t, 4);
    } else if (c.sub === '兵粮寸断') {
      const t = chooseAiTarget(p, 'bingliang', c, null);
      if (t) add(c, t, 5);
    } else if (c.sub === '南蛮入侵' || c.sub === '万箭齐发') {
      if (G.players.some(q => q.alive && q !== p && isEnemy(p, q))) add(c, null, 6);
    } else if (c.sub === '桃园结义') {
      if (G.players.some(q => q.alive && (q === p || !isEnemy(p, q)) && q.hp < q.maxHp)) add(c, null, 7);
    } else if (c.sub === '五谷丰登') {
      add(c, null, 8);
    }
  }
  tricks.sort((a, b) => a.priority - b.priority);
  return tricks[0] || null;
}

async function aiUseCard(p, card, target) {
  if (!p || !card || G.quit) return;
  const idx = p.hand.indexOf(card);
  if (idx < 0) return;
  const useTargets = inferUseTargets(p, card, target ? [G.players.indexOf(target)] : []);
  p.hand.splice(idx, 1);
  renderAll();
  sound('card');
  await sleep(140);
  await resolveCard(p, card, target, { isFire: !!card._isFire, targets: useTargets });
  finalizeUsedCard(card);
  renderAll();
  await sleep(220);
}

async function aiPreTurnSkills(p) {
  if (G.quit || !p || !p.alive) return;
  await sleep(380);
  if (G.quit || !p.alive) return;

  // 制衡
  if (p.hero === '孙权' && !p.flags.zhihengUsed) {
    const bad = p.hand.filter(c => ['闪电','乐不思蜀','兵粮寸断'].includes(c.sub));
    if (bad.length > 0) {
      p.flags.zhihengUsed = true;
      for (const c of bad) {
        const i = p.hand.indexOf(c);
        if (i >= 0) p.hand.splice(i, 1);
        discardCards([c]);
      }
      const drawn = drawCards(bad.length);
      p.hand.push(...drawn);
      addLog(`${p.name} 发动【制衡】，换掉 ${bad.length} 张牌。`, 'skill');
      renderAll();
      await sleep(500);
    }
  }

  // 苦肉
  if (p.hero === '黄盖' && p.hp > 2 && p.hand.length < 2) {
    await loseHp(p, 1, '苦肉');
    if (G.quit) return;
    if (p.alive) {
      const cards = drawCards(2);
      p.hand.push(...cards);
      addLog(`${p.name} 发动【苦肉】，摸 ${cards.length} 张牌。`, 'skill');
      renderAll();
      await sleep(450);
    }
  }
  if (!p.alive) return;

  // 青囊
  if (p.hero === '华佗' && !p.flags.qingnangUsed) {
    const wounded = G.players.filter(q => q.alive && (q === p || !isEnemy(p, q)) && q.hp < q.maxHp)
      .sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp));
    if (wounded.length && p.hand.length) {
      const card = p.hand.find(c => c.sub !== '桃' && c.sub !== '无懈可击') || p.hand[0];
      if (card) {
        const ci = p.hand.indexOf(card);
        if (ci >= 0) p.hand.splice(ci, 1);
        discardCards([card]);
        const target = wounded[0];
        target.hp++;
        p.flags.qingnangUsed = true;
        addLog(`${p.name} 发动【青囊】，令 ${target.name} 回复1点体力。`, 'skill');
        renderAll();
        await sleep(450);
      }
    }
  }

  // 神愤
  if (p.hero === '神吕布' && !p.flags.shenfenUsed && p.rage >= 6) {
    await performShenfen(p);
    if (G.quit || G.gameOver || !p.alive) return;
  }

  // 离间
  if (p.hero === '貂蝉' && !p.flags.lijianUsed && p.hand.length) {
    const males = G.players.filter(q => q.alive && q !== p && HEROES[q.hero].gender === 'male'
      && isEnemy(p, q) && !(q.hero === '诸葛亮' && q.hand.length === 0));
    if (males.length >= 2) {
      const card = p.hand.find(c => !['桃','无懈可击'].includes(c.sub)) || p.hand[0];
      if (card) {
        const ci = p.hand.indexOf(card);
        if (ci >= 0) p.hand.splice(ci, 1);
        discardCards([card]);
        p.flags.lijianUsed = true;
        const t1 = males[0], t2 = males[1];
        addLog(`${p.name} 发动【离间】：${t1.name} 对 ${t2.name} 发起【决斗】。`, 'skill');
        await resolveCard(t1, { name:'决斗', sub:'决斗', type:'锦囊', virtual:true, suit:'', point:'', red:false }, t2, {});
        if (G.quit || G.gameOver || !p.alive) return;
        renderAll();
        await sleep(420);
      }
    }
  }

  // 月光摩挲连绵
  if (p.hero === '卡芙卡' && p.hand.length) {
    const enemies = G.players.filter(q => q.alive && q !== p && isEnemy(p, q));
    if (enemies.length) {
      const card = p.hand.find(c => !['桃','无懈可击'].includes(c.sub)) || p.hand[0];
      if (card) {
        const ci = p.hand.indexOf(card);
        if (ci >= 0) p.hand.splice(ci, 1);
        discardCards([card]);
        const t1 = chooseAiTarget(p, 'yueguang', card, null);
        if (t1) {
          addLog(`${p.name} 发动【月光摩挲连绵】，弃置【${card.name}】。`, 'skill');
          addYinMark(t1, 1);
          if (card.type === '装备') {
            const t2 = enemies.find(q => q !== t1);
            if (t2) addYinMark(t2, 1);
          }
          renderAll();
          await sleep(380);
        }
      }
    }
  }
  if (!p.alive) return;
}

async function aiTurn(p) {
  if (G.quit || G.gameOver || !p || !p.alive) return;
  addLog(`${p.name} 正在思考…`, 'sys');
  await sleep(550);
  if (G.quit || G.gameOver || !p.alive) return;

  await aiPreTurnSkills(p);
  if (G.quit || G.gameOver) return;
  if (!p.alive) { nextTurn(); return; }

  let guard = 0;
  while (guard < 14 && p.alive && !G.gameOver && !G.quit && G.phase === '出牌') {
    guard++;
    let actionTaken = false;

    // 无中生有
    const wuzhong = p.hand.find(c => c.sub === '无中生有');
    if (wuzhong) {
      wuzhong._usedAs = null; wuzhong._converted = false; wuzhong._isFire = false;
      await aiUseCard(p, wuzhong, null);
      actionTaken = true;
    }

    // 桃
    if (!actionTaken && p.hp < p.maxHp) {
      const tao = p.hand.find(c => c.sub === '桃');
      if (tao) {
        tao._usedAs = null; tao._converted = false; tao._isFire = false;
        await aiUseCard(p, tao, null);
        actionTaken = true;
      }
    }

    // 酒：本回合还没有酒效果、手里有杀且能指定目标时使用
    if (!actionTaken && !p.flags.jiuUsed && !p.flags.jiu) {
      const wine = p.hand.find(c => c.sub === '酒');
      const sha = p.hand.find(c => c.sub === '杀' || c.sub === '火杀');
      if (wine && sha) {
        const wineTarget = chooseAiTarget(p, 'kill', sha, null);
        if (wineTarget) {
          wine._usedAs = null; wine._converted = false; wine._isFire = false;
          await aiUseCard(p, wine, null);
          actionTaken = true;
        }
      }
    }

    // 装备
    if (!actionTaken) {
      const eq = p.hand.find(c => c.type === '装备' && aiWantsEquip(p, c));
      if (eq) {
        await aiEquip(p, eq);
        actionTaken = true;
      }
    }

    // 杀
    if (!actionTaken) {
      const candidates = getAiAttackCandidates(p).filter(x =>
        canUseUnlimitedSha(p, x.proxy) || p.usedSha < 1
      );
      if (candidates.length) {
        const chosen = candidates[0];
        const target = chooseAiTarget(p, 'kill', chosen.card, chosen.meta);
        if (target) {
          chosen.card._usedAs = chosen.meta.as;
          chosen.card._converted = chosen.meta.converted;
          chosen.card._isFire = chosen.meta.isFire;
          await aiUseCard(p, chosen.card, target);
          actionTaken = true;
        }
      }
    }

    // 锦囊
    if (!actionTaken) {
      const trick = getAiTrickCard(p);
      if (trick) {
        trick.card._usedAs = null;
        trick.card._converted = false;
        trick.card._isFire = false;
        await aiUseCard(p, trick.card, trick.target);
        actionTaken = true;
      }
    }

    if (G.quit || G.gameOver) return;
    if (!p.alive) { nextTurn(); return; }
    if (!actionTaken) break;
    await sleep(480);
  }

  if (G.quit || G.gameOver) return;
  if (!p.alive) { nextTurn(); return; }
  await endTurn();
}
