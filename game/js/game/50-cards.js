/* 选牌五谷 / 响应 / 卡牌结算（源自 V12 主脚本第 3246 行起） */
/* ============================================================
   十四、选择目标牌 / 五谷
   ============================================================ */
function zoneCardList(target, sub) {
  const list = [];
  target.hand.forEach((c, i) => list.push({ zone:'hand', index:i, card:c, hidden:true }));
  target.equip.forEach((c, i) => list.push({ zone:'equip', index:i, card:c, hidden:false }));
  if (sub === '过河拆桥' || sub === '顺手牵羊') {
    target.judgeArea.forEach((c, i) => list.push({ zone:'judge', index:i, card:c, hidden:false }));
  }
  // 明牌排在前面，避免手牌很多时装备/判定区被挤到滚动区域下方
  list.sort((a, b) => Number(a.hidden) - Number(b.hidden));
  return list;
}
function removeZoneCard(target, pick) {
  if (!pick) return;
  if (pick.zone === 'hand') target.hand.splice(pick.index, 1);
  else if (pick.zone === 'equip') target.equip.splice(pick.index, 1);
  else if (pick.zone === 'judge') target.judgeArea.splice(pick.index, 1);
}
async function chooseTargetCard(source, target, sub) {
  const list = zoneCardList(target, sub);
  if (!list.length) return null;
  if (source.control === 'remote') {
    const entries = list.map((x, i) => ({
      idx: i,
      zone: x.zone,
      group: x.hidden ? 'hand' : 'open',
      label: x.zone === 'hand' ? '手牌' : x.card.name,
      meta: x.zone === 'hand' ? '未知' : `${x.zone === 'equip' ? '装备区' : '判定区'} · ${x.card.suit}${x.card.point}`,
    }));
    // 由“使用牌的人”选择目标区域里的牌，不是由目标选择
    const res = await requestRemote('zone', {
      title: sub,
      subtitle: `选择 ${target.name} 的一张牌`,
      entries,
      hint: '手牌为暗牌；装备区和判定区为明牌。',
    }, source.seat);
    if (!res || !res.value || res.value.value == null) return null;
    const idx = Number(res.value.value);
    return list[idx] || null;
  }
  if (source.control !== 'local' && !source.isHuman) {
    // AI 优先拆装备/判定区，其次手牌
    const equip = list.filter(x => x.zone === 'equip');
    const judge = list.filter(x => x.zone === 'judge');
    if ((sub === '过河拆桥' || sub === '顺手牵羊') && judge.length) return judge[randInt(judge.length)];
    if (equip.length) {
      const priority = equip.filter(x => x.card.sub === '武器' || x.card.sub === '防具' || x.card.horse);
      if (priority.length) return priority[randInt(priority.length)];
      return equip[randInt(equip.length)];
    }
    return list[randInt(list.length)];
  }
  return await new Promise(resolve => {
    const groups = [
      { key: 'open', title: '明牌 · 装备 / 判定区' },
      { key: 'hand', title: '手牌 · 暗牌' },
    ];
    const gridHtml = groups.map(g => {
      const items = list.map((x, i) => ({ x, i })).filter(o => (o.x.hidden ? 'hand' : 'open') === g.key);
      if (!items.length) return '';
      return `<div class="pick-group-title">${g.title}</div><div class="choose-grid">${items.map(o => {
        const x = o.x;
        if (x.zone === 'hand') {
          return `<div class="choose-card" data-i="${o.i}"><div class="cc-name">手牌</div><div class="cc-meta">未知</div></div>`;
        }
        return `<div class="choose-card" data-i="${o.i}"><div class="cc-name">${esc(x.card.name)}</div><div class="cc-meta">${x.zone === 'equip' ? '装备区' : '判定区'} · ${x.card.suit}${x.card.point}</div></div>`;
      }).join('')}</div>`;
    }).join('');
    openModal({
      title: sub,
      subtitle: `选择 ${target.name} 的一张牌`,
      wide: true,
      closable: true,
      body: `<div class="dim" style="margin-bottom:8px">手牌为暗牌；装备区和判定区为明牌。</div>
        <div class="modal-scroll">${gridHtml}</div>`,
      build: (content, close) => {
        content.querySelectorAll('.choose-card').forEach(el => {
          el.onclick = () => { sound('click'); close(list[Number(el.dataset.i)]); };
        });
        const actions = content.querySelector('.modal-actions');
        const cancel = document.createElement('button');
        cancel.className = 'btn ghost';
        cancel.textContent = '取消';
        cancel.onclick = () => { sound('click'); close(null); };
        actions.appendChild(cancel);
      },
    }).then(resolve);
  });
}
function chooseAiWuguCard(pool, player) {
  const rank = ['桃','酒','无中生有','杀','火杀','无懈可击','闪'];
  let best = null, bestScore = -1;
  for (const c of pool) {
    let score = 0;
    const ri = rank.indexOf(c.sub);
    if (ri >= 0) score = 10 - ri;
    if (c.type === '装备') score = Math.max(score, 4);
    if (c.sub === '闪电' || c.sub === '乐不思蜀' || c.sub === '兵粮寸断') score -= 2;
    if (score > bestScore) { bestScore = score; best = c; }
  }
  return best || pool[0];
}
async function chooseWuguCard(pool, player) {
  if (player && player.control === 'remote') {
    const res = await requestRemote('wugu', {
      pool: pool.map(c => ({ id: c.id, name: c.name, suit: c.suit, point: c.point, type: c.type })),
    }, player.seat);
    if (!res || !res.value || res.value.value == null) return null;
    return pool.find(c => c.id === res.value.value) || null;
  }
  return await new Promise(resolve => {
    openModal({
      title: '五谷丰登',
      subtitle: '选择一张牌获得',
      wide: true,
      body: `<div class="modal-scroll"><div class="choose-grid" id="wgGrid">
        ${pool.map((c, i) => `<div class="choose-card" data-i="${i}"><div class="cc-name">${esc(c.name)}</div><div class="cc-meta">${c.suit}${c.point} · ${esc(c.type)}</div></div>`).join('')}
      </div></div>`,
      build: (content, close) => {
        content.querySelectorAll('#wgGrid .choose-card').forEach(el => {
          el.onclick = () => { sound('click'); close(pool[Number(el.dataset.i)]); };
        });
      },
    }).then(resolve);
  });
}

/* ============================================================
   十五、响应系统
   ============================================================ */
function responseEntries(player, type, extra = {}) {
  if (!player) return [];
  const entries = [];
  const seen = new Set();
  const push = (card, as, note, weight) => {
    if (!card || seen.has(card)) return;
    seen.add(card);
    entries.push({ card, as, note, weight });
  };
  const isSha = c => c.sub === '杀' || c.sub === '火杀';
  const red = c => !!c.red;
  const outsideTurn = G.current !== G.players.indexOf(player);

  if (type === '闪') {
    player.hand.forEach(c => { if (c.sub === '闪') push(c, '闪', '', 0); });
    if (player.hero === '赵云') player.hand.forEach(c => { if (c.sub === '杀' || c.sub === '火杀') push(c, '闪', '龙胆', 1); });
  } else if (type === '杀') {
    player.hand.forEach(c => { if (isSha(c)) push(c, c.sub, '', 0); });
    if (player.hero === '赵云') player.hand.forEach(c => { if (c.sub === '闪') push(c, '杀', '龙胆', 1); });
    if (player.hero === '关羽') {
      player.hand.forEach(c => {
        if (red(c) && !isSha(c)) push(c, '杀', '武圣', c.sub === '桃' ? 3 : 2);
      });
    }
    if (player.hero === '神关羽') {
      player.hand.forEach(c => {
        if (c.suit === '♥' && !isSha(c)) push(c, '杀', '武神', c.sub === '桃' ? 3 : 2);
      });
    }
    if (player.hero === '宇智波斑白面具') {
      player.hand.forEach(c => {
        if (red(c) && !isSha(c)) push(c, '火杀', '扇焰', c.sub === '桃' ? 3 : 2);
      });
    }
  } else if (type === '桃') {
    player.hand.forEach(c => { if (c.sub === '桃') push(c, '桃', '', 0); });
    // 【酒】只能在“自己”濒死时当【桃】自救，不能用于救其他角色。
    if (extra && extra.forDying && extra.dead === player) {
      player.hand.forEach(c => { if (c.sub === '酒') push(c, '酒', '', 2); });
    }
    if (player.hero === '华佗' && outsideTurn) {
      player.hand.forEach(c => {
        if (red(c) && c.sub !== '桃') push(c, '桃', '急救', c.sub === '无懈可击' ? 4 : 3);
      });
    }
  } else if (type === '无懈可击') {
    player.hand.forEach(c => { if (c.sub === '无懈可击') push(c, '无懈可击', '', 0); });
  }
  entries.sort((a, b) => a.weight - b.weight);
  return entries;
}
function setHasRebounded(player, type) {
  if (type !== '桃' && player && player.hero === '宇智波斑白面具') player.hasRebounded = true;
}
async function askForResponse(player, type, prompt, source = null, extra = {}) {
  if (G.quit || !player || !player.alive) return null;
  const entries = responseEntries(player, type, extra);
  const hasBagua = type === '闪'
    && player.equip.some(e => e.effect === 'baguazhen')
    && !(source && source.equip.some(e => e.effect === 'ignoreArmor'))
    && !extra.noBagua;
  if (!entries.length && !hasBagua) return null;

  const isLocalChoice = player.control === 'local' || (player.control !== 'remote' && player.isHuman);
  if (player.control === 'remote' || isLocalChoice) {
    const buttons = [];
    if (hasBagua) buttons.push({ label:'发动【八卦阵】', sub:'判定红色则视为【闪】', value:'bagua', cls:'primary' });
    entries.forEach((e, i) => {
      buttons.push({
        label: type === '桃' ? `使用【${e.as}】` : `打出【${e.as}】`,
        sub: `${e.card.suit}${e.card.point} ${e.card.name}${e.note ? ` · ${e.note}` : ''}`,
        value: `c${i}`,
        cls: type === '桃' ? 'primary' : '',
      });
    });
    buttons.push({ label: extra.passLabel || '不响应', value: 'pass', cls: 'ghost' });
    let choice = null;
    if (player.control === 'remote') {
      const res = await requestRemote('respond', {
        info: prompt,
        subtitle: extra.subtitle || '',
        buttons,
        type,
      }, player.seat);
      choice = res ? res.value : null;
    } else {
      choice = await openRespondPanel(prompt, extra.subtitle || '', buttons);
    }
    if (choice === 'pass' || choice === null) return null;
    if (choice === 'bagua') {
      const jc = drawCard();
      if (!jc) return null;
      addLog(`八卦阵判定：${jc.suit}${jc.point}`, 'hl');
      renderAll();
      await sleep(380);
      discardCards([jc]);
      if (jc.red) {
        addLog('八卦阵判定为红色，视为打出【闪】。', 'skill');
        setHasRebounded(player, '闪');
        renderAll();
        await sleep(280);
        return { bagua: true, as:'闪' };
      }
      addLog('八卦阵判定为黑色，失效。', 'dim');
      renderAll();
      await sleep(250);
      return await askForResponse(player, type, prompt, source, { ...extra, noBagua:true });
    }
    const idx = Number(String(choice).slice(1));
    const entry = entries[idx];
    if (!entry) return null;
    const hi = player.hand.indexOf(entry.card);
    if (hi < 0) return null;
    player.hand.splice(hi, 1);
    discardCards([entry.card]);
    addLog(`${player.name} 打出了【${entry.as}】${entry.note ? `（${entry.note}）` : ''}。`, 'hl');
    setHasRebounded(player, type);
    renderAll();
    await sleep(260);
    return { card: entry.card, as: entry.as, note: entry.note };
  }

  // AI
  if (hasBagua && Math.random() < 0.9) {
    const jc = drawCard();
    if (jc) {
      addLog(`${player.name} 发动【八卦阵】判定：${jc.suit}${jc.point}`, 'hl');
      renderAll();
      await sleep(300);
      discardCards([jc]);
      if (jc.red) {
        addLog(`${player.name} 以八卦阵视为打出【闪】。`, 'skill');
        setHasRebounded(player, '闪');
        renderAll();
        await sleep(240);
        return { bagua: true, as:'闪' };
      }
      addLog('八卦阵判定为黑色，失效。', 'dim');
    }
  }
  if (!entries.length) return null;
  const entry = entries[0];
  const hi = player.hand.indexOf(entry.card);
  if (hi < 0) return null;
  player.hand.splice(hi, 1);
  discardCards([entry.card]);
  addLog(`${player.name} 打出了【${entry.as}】${entry.note ? `（${entry.note}）` : ''}。`, 'hl');
  setHasRebounded(player, type);
  renderAll();
  await sleep(220);
  return { card: entry.card, as: entry.as, note: entry.note };
}

function humanWuxieRelevant(human, source, target, card) {
  if (!human || !human.hand.some(c => c.sub === '无懈可击')) return false;
  if (!source) return false;
  const sub = effectiveSub(card);
  if (sub === '无中生有') return isEnemy(human, source);
  if (target) {
    return (target === human || !isEnemy(human, target)) && isEnemy(human, source);
  }
  return false;
}
function aiWantsWuxie(ai, source, target, card) {
  if (!ai || !ai.hand.some(c => c.sub === '无懈可击')) return false;
  if (!source) return false;
  const sub = effectiveSub(card);
  const enemySource = isEnemy(ai, source);
  if (sub === '无中生有') return enemySource && Math.random() < 0.72;
  if (sub === '闪电') return false;
  if (target) {
    const friendly = target === ai || !isEnemy(ai, target);
    if (friendly && enemySource) return Math.random() < 0.85;
    return false;
  }
  return false;
}
async function askForWuxie(source, target, card) {
  if (G.quit) return false;
  const sub = effectiveSub(card);
  if (sub === '闪电') return false;
  const players = G.players.filter(p => p.alive && p !== source);
  for (const p of players) {
    if (G.quit) return false;
    const entries = responseEntries(p, '无懈可击');
    if (!entries.length) continue;
    let used = false;
    if (p.control === 'local' || p.control === 'remote' || p.isHuman) {
      if (!humanWuxieRelevant(p, source, target, card)) continue;
      const res = await askForResponse(p, '无懈可击',
        `是否对${target ? ` ${target.name} 的` : ''}【${sub}】使用【无懈可击】？`,
        source, { subtitle: source ? `来源：${source.name}` : '' });
      if (res) used = true;
    } else {
      if (!aiWantsWuxie(p, source, target, card)) continue;
      const entry = entries[0];
      const hi = p.hand.indexOf(entry.card);
      if (hi < 0) continue;
      p.hand.splice(hi, 1);
      discardCards([entry.card]);
      addLog(`${p.name} 使用【无懈可击】。`, 'skill');
      if (typeof tableRespondCard === 'function') await tableRespondCard(p, entry.card, '无懈可击');
      setHasRebounded(p, '无懈可击');
      used = true;
      renderAll();
      await sleep(450);
    }
    if (used) {
      renderAll();
      await sleep(250);
      return true;
    }
  }
  return false;
}

/* ============================================================
   十六、卡牌结算
   ============================================================ */
/* ============================================================
   贯石斧 / 麒麟弓 / 酒 辅助
   ============================================================ */
function axeModal(cards, targetName, damage) {
  return new Promise(resolve => {
    const picked = new Set();
    openModal({
      title: '贯石斧',
      subtitle: '弃置两张牌，令此【杀】依然造成伤害',
      wide: true,
      closable: false,
      body: `<div class="dim" style="margin-bottom:8px">${esc(targetName || '目标')} 打出了【闪】。你可以弃置两张牌（手牌或装备区），令此【杀】依然造成${damage || 1}点伤害。</div>
        <div class="modal-scroll"><div class="choose-grid" id="axeGrid">${cards.map(c => {
          const zone = c.zone === 'equip' ? '装备区' : '手牌';
          return `<div class="choose-card" data-id="${esc(String(c.id))}"><div class="cc-name" style="color:${c.red ? '#e8a0a0' : 'var(--paper)'}">${esc(c.name)}</div><div class="cc-meta">${zone} · ${esc(c.suit || '')}${esc(c.point || '')}</div></div>`;
        }).join('')}</div></div>`,
      buttons: [{ text: '不发动', value: { skip: true }, cls: 'ghost' }],
      build: (content, close) => {
        const ok = document.createElement('button');
        ok.className = 'btn primary';
        ok.textContent = '发动贯石斧';
        ok.disabled = true;
        content.querySelector('.modal-actions').appendChild(ok);
        const render = () => {
          content.querySelectorAll('#axeGrid .choose-card').forEach(el => el.classList.toggle('on', picked.has(el.dataset.id)));
          ok.disabled = picked.size !== 2;
        };
        content.querySelectorAll('#axeGrid .choose-card').forEach(el => {
          el.onclick = () => {
            const id = el.dataset.id;
            if (picked.has(id)) picked.delete(id);
            else if (picked.size < 2) picked.add(id);
            try { sound('click'); } catch (e) { /* 忽略 */ }
            render();
          };
        });
        ok.onclick = () => {
          if (picked.size !== 2) return;
          try { sound('click'); } catch (e) { /* 忽略 */ }
          close({ ids: [...picked] });
        };
        render();
      },
    }).then(res => resolve(res || { skip: true }));
  });
}

function guestAxe(msg) {
  const payload = msg.payload || {};
  axeModal(Array.isArray(payload.cards) ? payload.cards : [], payload.targetName || '', payload.damage || 1)
    .then(res => sendReply(msg.id, res || { skip: true }));
}

function takeAxeCards(source, ids) {
  if (!source || !Array.isArray(ids) || ids.length !== 2) return null;
  if (new Set(ids.map(String)).size !== 2) return null;
  const picks = [];
  for (const id of ids) {
    const key = String(id);
    let zone = null, card = null;
    const hi = source.hand.findIndex(c => c && String(c.id) === key);
    if (hi >= 0) { zone = 'hand'; card = source.hand[hi]; }
    else {
      const ei = source.equip.findIndex(c => c && String(c.id) === key);
      if (ei >= 0) { zone = 'equip'; card = source.equip[ei]; }
    }
    if (!card || picks.some(p => p.card === card)) return null;
    picks.push({ zone, card });
  }
  for (const p of picks) {
    const arr = p.zone === 'hand' ? source.hand : source.equip;
    const i = arr.indexOf(p.card);
    if (i >= 0) arr.splice(i, 1);
  }
  return picks.map(p => p.card);
}

async function tryGuanshiFu(source, target, damage) {
  if (!source || !source.alive || !target || !target.alive) return false;
  if (!source.equip.some(e => e.effect === 'guanshifu')) return false;
  if (source.hand.length + source.equip.length < 2) return false;
  const views = [...source.hand, ...source.equip].map(c => ({
    id: c.id, zone: source.hand.includes(c) ? 'hand' : 'equip',
    name: c.name, suit: c.suit, point: c.point, type: c.type, sub: c.sub, red: !!c.red,
  }));
  let choice = null;
  if (source.control === 'remote') {
    const res = await requestRemote('axe', { cards: views, targetName: target.name, damage }, source.seat);
    choice = res && res.value ? res.value : { skip: true };
  } else if (source.control === 'local' || source.isHuman) {
    choice = await axeModal(views, target.name, damage);
  } else {
    if (!(target.hp <= damage || source.hand.length >= 2)) return false;
    const ids = [];
    source.hand.forEach(c => { if (ids.length < 2) ids.push(c.id); });
    if (ids.length < 2) source.equip.forEach(e => { if (ids.length < 2) ids.push(e.id); });
    choice = { ids };
  }
  if (!choice || choice.skip || !Array.isArray(choice.ids)) return false;
  const cards = takeAxeCards(source, choice.ids);
  if (!cards) return false;
  discardCards(cards);
  addLog(`${source.name} 发动【贯石斧】，弃置 ${cards.map(c => `【${c.name}】`).join('、')}，令此【杀】依然造成伤害。`, 'skill');
  renderAll();
  await sleep(260);
  return true;
}

async function triggerQilinBow(source, target) {
  if (!source || !source.alive || !target || !target.alive) return;
  if (!source.equip.some(e => e.effect === 'qilingong')) return;
  const horses = target.equip.filter(e => e.horse);
  if (!horses.length) return;
  let pick = null;
  if (source.control === 'remote') {
    const entries = horses.map((e, i) => ({
      idx: i, group: 'open', label: e.name,
      meta: `坐骑 · ${e.suit}${e.point}`,
    }));
    const res = await requestRemote('zone', {
      title: '麒麟弓', subtitle: `选择 ${target.name} 的一张坐骑牌弃置`, entries,
      hint: '麒麟弓：当你使用的【杀】对目标造成伤害时，可以弃置其装备区里的一张坐骑牌。',
    }, source.seat);
    if (res && res.value && res.value.value != null) pick = horses[Number(res.value.value)] || null;
  } else if (source.control === 'local' || source.isHuman) {
    pick = await new Promise(resolve => {
      openModal({
        title: '麒麟弓', subtitle: `弃置 ${target.name} 的一张坐骑牌`, wide: true, closable: false,
        body: `<div class="dim" style="margin-bottom:8px">当你使用的【杀】对目标角色造成伤害时，可以弃置其装备区里的一张坐骑牌。</div>
          <div class="modal-scroll"><div class="choose-grid">${horses.map((e, i) => `<div class="choose-card" data-i="${i}"><div class="cc-name">${esc(e.name)}</div><div class="cc-meta">坐骑 · ${e.suit}${e.point}</div></div>`).join('')}</div></div>`,
        buttons: [{ text: '不发动', value: null, cls: 'ghost' }],
        build: (content, close) => {
          content.querySelectorAll('.choose-card').forEach(el => {
            el.onclick = () => { try { sound('click'); } catch (e) { /* 忽略 */ } close(horses[Number(el.dataset.i)] || null); };
          });
        },
      }).then(resolve);
    });
  } else {
    pick = horses.find(e => e.horse === 1) || horses[0];
  }
  if (!pick) return;
  const idx = target.equip.indexOf(pick);
  if (idx < 0) return;
  target.equip.splice(idx, 1);
  discardCards([pick]);
  addLog(`${source.name} 发动【麒麟弓】，弃置 ${target.name} 的坐骑【${pick.name}】。`, 'skill');
  renderAll();
  await sleep(260);
}

async function resolveCard(source, card, target, opts = {}) {
  if (G.quit || !source || !card) return;
  const sub = effectiveSub(card);
  const isFire = opts.isFire || card._isFire || sub === '火杀';
  addLog(`${source.name} 使用【${sub}】${target ? ` → ${target.name}` : ''}。`, 'hl');
  renderAll();
  await sleep(300);
  if (G.quit) return;

  const noWuxieList = ['无懈可击','南蛮入侵','万箭齐发','桃园结义','五谷丰登','闪电'];
  if (card.type === '锦囊' && !noWuxieList.includes(sub)) {
    const wuxied = await askForWuxie(source, target, card);
    if (G.quit) return;
    if (wuxied) {
      addLog(`【${sub}】被【无懈可击】抵消。`, 'dim');
      renderAll();
      await sleep(300);
      return;
    }
  }

  let flipTrickTarget = false;
  if (source.hero === '宇智波斑白面具' && target && card.type === '锦囊'
      && !['决斗','南蛮入侵','万箭齐发','桃园结义','五谷丰登','无中生有','无懈可击','闪电'].includes(sub)) {
    flipTrickTarget = true;
  }

  switch (sub) {
    case '杀':
    case '火杀': {
      if (!target || !target.alive) return;
      if (target.hero === '诸葛亮' && target.hand.length === 0) {
        addLog('诸葛亮·空城：不能成为【杀】的目标，此牌无效。', 'sys');
        return;
      }
      source.usedSha++;
      const jiuBoost = !!(card && card._jiuBoost) || !!(source.flags && source.flags.jiu);
      if (source.flags) source.flags.jiu = false;
      if (card) card._jiuBoost = false;
      const shaDmg = 1 + (jiuBoost ? 1 : 0);
      if (jiuBoost) addLog('【酒】生效：本张【杀】伤害+1。', 'skill');
      if (source.hero === '神关羽' && card.suit === '♥') {
        addLog('神关羽·武神：红桃【杀】不可被闪避！', 'skill');
        await dealDamage(source, target, shaDmg, card, { damageType:isFire ? 'fire' : 'normal' });
        await triggerQilinBow(source, target);
        break;
      }
      const req = source.hero === '吕布' ? 2 : 1;
      let success = true;
      for (let i = 0; i < req; i++) {
        if (G.quit || !target.alive) break;
        const res = await askForResponse(target, '闪',
          `【${isFire ? '火杀' : '杀'}】：是否打出【闪】？${req > 1 ? `（无双：第${i+1}张）` : ''}`, source);
        if (!res) { success = false; break; }
      }
      let dealt = false;
      if (!success) {
        await dealDamage(source, target, shaDmg, card, { damageType:isFire ? 'fire' : 'normal' });
        dealt = true;
        if (source.hero === '宇智波斑白面具' && target.alive) {
          target.isFlipped = true;
          addLog(`宇智波斑白面具·神威：${target.name} 未能响应，被翻面。`, 'skill');
        }
      } else {
        if (target.hero === '宇智波斑白面具') {
          target.hasRebounded = true;
        }
        if (source.alive && target.alive && source.equip.some(e => e.effect === 'guanshifu')) {
          const forced = await tryGuanshiFu(source, target, shaDmg);
          if (forced) {
            await dealDamage(source, target, shaDmg, card, { damageType:isFire ? 'fire' : 'normal' });
            dealt = true;
          }
        }
      }
      if (dealt) await triggerQilinBow(source, target);
      break;
    }
    case '决斗': {
      if (!target || !target.alive) return;
      if (target.hero === '诸葛亮' && target.hand.length === 0) {
        addLog('诸葛亮·空城：不能成为【决斗】的目标。', 'sys');
        return;
      }
      let cur = target, oth = source, guard = 0, targetFailed = false;
      while (guard < 12) {
        if (G.quit || !cur.alive) break;
        const req = oth.hero === '吕布' ? 2 : 1;
        let success = true;
        for (let i = 0; i < req; i++) {
          if (G.quit) break;
          const res = await askForResponse(cur, '杀',
            `【决斗】：是否打出【杀】？${req > 1 ? `（无双：第${i+1}张）` : ''}`, oth);
          if (!res) { success = false; break; }
        }
        if (!success) {
          targetFailed = (cur === target);
          await dealDamage(oth, cur, 1, card, {});
          break;
        } else if (cur.hero === '宇智波斑白面具') {
          cur.hasRebounded = true;
        }
        [cur, oth] = [oth, cur];
        guard++;
      }
      if (targetFailed && target.alive && source.hero === '宇智波斑白面具') {
        target.isFlipped = true;
        addLog(`宇智波斑白面具·神威：${target.name} 决斗失败，被翻面。`, 'skill');
      }
      break;
    }
    case '过河拆桥':
    case '顺手牵羊': {
      if (!target || !target.alive) return;
      const pick = await chooseTargetCard(source, target, sub);
      if (!pick) { addLog('目标没有可处理的牌。', 'sys'); return; }
      removeZoneCard(target, pick);
      if (sub === '过河拆桥') {
        discardCards([pick.card]);
        addLog(`${source.name} 弃置了 ${target.name} 的【${pick.card.name}】。`, 'hl');
      } else {
        source.hand.push(pick.card);
        addLog(`${source.name} 获得了 ${target.name} 的一张牌${pick.zone === 'hand' ? '' : `（${pick.card.name}）`}。`, 'hl');
      }
      if (flipTrickTarget) flipByShenwei(source, target);
      break;
    }
    case '无中生有': {
      const cards = drawCards(2);
      source.hand.push(...cards);
      addLog(`${source.name} 摸了 ${cards.length} 张牌。`, 'sys');
      renderAll();
      await sleep(300);
      break;
    }
    case '南蛮入侵':
    case '万箭齐发': {
      const need = sub === '南蛮入侵' ? '杀' : '闪';
      for (const p of [...G.players]) {
        if (G.quit || G.gameOver) break;
        if (p === source || !p.alive) continue;
        if (await askForWuxie(source, p, card)) continue;
        const res = await askForResponse(p, need, `【${sub}】：是否打出【${need}】？`, source);
        if (!res) {
          await dealDamage(source, p, 1, card, {});
          if (source.hero === '宇智波斑白面具' && p.alive) {
            p.isFlipped = true;
            addLog(`宇智波斑白面具·神威：${p.name} 未能响应，被翻面。`, 'skill');
          }
        }
      }
      break;
    }
    case '桃园结义': {
      for (const p of G.players) {
        if (p.alive && p.hp < p.maxHp) {
          p.hp++;
          addLog(`${p.name} 回复1点体力。`, 'heal');
        }
      }
      renderAll();
      await sleep(350);
      break;
    }
    case '五谷丰登': {
      const revealed = drawCards(getAlive().length);
      if (revealed.length > 0) {
        addLog(`五谷丰登：亮出 ${revealed.map(c => `${c.suit}${c.point}${c.name}`).join('、')}。`, 'hl');
        const pool = [...revealed];
        // 原版规则：使用者先选一张，然后从使用者下家开始按座次依次选择。
        const aliveOrder = getAlive();
        const srcIdx = aliveOrder.indexOf(source);
        const pickOrder = srcIdx >= 0 ? [...aliveOrder.slice(srcIdx), ...aliveOrder.slice(0, srcIdx)] : aliveOrder;
        for (const p of pickOrder) {
          if (G.quit || !pool.length) break;
          let take = (p.control === 'local' || p.control === 'remote' || p.isHuman)
            ? await chooseWuguCard(pool, p) : chooseAiWuguCard(pool, p);
          if (!take) take = pool[0];
          const idx = pool.indexOf(take);
          if (idx >= 0) pool.splice(idx, 1);
          p.hand.push(take);
          addLog(`${p.name} 获得【${take.name}】。`, 'sys');
          renderAll();
          await sleep(280);
        }
        discardCards(pool);
      }
      break;
    }
    case '乐不思蜀':
    case '兵粮寸断': {
      if (!target || !target.alive) return;
      if (target.judgeArea.some(j => j.name === sub)) {
        addLog(`${target.name} 的判定区已有【${sub}】，此牌无效。`, 'sys');
        return;
      }
      target.judgeArea.push(card);
      card._inJudge = true;
      addLog(`【${sub}】置于 ${target.name} 的判定区。`, 'hl');
      break;
    }
    case '闪电': {
      if (source.judgeArea.some(j => j.name === '闪电')) {
        addLog('你的判定区已有【闪电】，此牌无效。', 'sys');
        return;
      }
      source.judgeArea.push(card);
      card._inJudge = true;
      addLog(`【闪电】置于 ${source.name} 的判定区。`, 'hl');
      break;
    }
    case '桃': {
      if (source.hp >= source.maxHp) {
        addLog(`${source.name} 体力已满，【桃】无法回复。`, 'sys');
        return;
      }
      source.hp++;
      addLog(`${source.name} 回复1点体力。`, 'heal');
      break;
    }
    case '酒': {
      if (source.flags && source.flags.jiuUsed) {
        addLog(`${source.name} 本回合已经使用过【酒】。`, 'sys');
        return;
      }
      source.flags = source.flags || {};
      source.flags.jiuUsed = true;
      source.flags.jiu = true;
      addLog(`${source.name} 使用【酒】，本回合下一张【杀】伤害+1。`, 'hl');
      break;
    }
    case '无懈可击': {
      addLog('【无懈可击】只能在响应时使用。', 'sys');
      return;
    }
    default:
      addLog(`【${sub}】暂无效果。`, 'sys');
  }

  if (flipTrickTarget && target && target.alive) flipByShenwei(source, target);
  renderAll();
  await sleep(280);
}

function flipByShenwei(source, target) {
  if (!target || !target.alive || target.isFlipped) return;
  target.isFlipped = true;
  addLog(`宇智波斑白面具·神威：${target.name} 被翻面。`, 'skill');
}

