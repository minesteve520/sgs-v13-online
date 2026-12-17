
/* ===== V12 CORE ===== */
/* ============================================================
   V12 扩展模块 · 一、战报日志 & 牌桌对抗动画
   （本文件会被内联进 三国杀_工坊联机版_V12.html）
   ============================================================ */

/* ============================================================
   1. 战报日志：结构化、可滚动、全览筛选
   ============================================================ */
const V12_LOG_CAP = 160;
const V12_LOG_CATEGORY = {
  all: { label: '全部', test: () => true },
  play: { label: '出牌', test: (l) => l.cls === 'hl' },
  damage: { label: '伤害', test: (l) => l.cls === 'dmg' },
  heal: { label: '恢复', test: (l) => l.cls === 'heal' || /回复/.test(l.msg) },
  skill: { label: '技能', test: (l) => l.cls === 'skill' },
  system: { label: '系统', test: (l) => l.cls === 'sys' || l.cls === 'dim' || l.cls === 'turn-sep' },
};
let V12_LOG_FILTER = 'all';
let V12_LOG_MODAL = false;
let V12_LOG_PINNED = true;

addLog = function (msg, cls = '') {
  if (G.quit) return;
  G.log.unshift({ id: ++G.logId, msg, cls: cls || '' });
  if (G.log.length > V12_LOG_CAP) G.log.pop();
  renderLog();
};

function v12LogIcon(cls) {
  switch (cls) {
    case 'dmg': return '✖';
    case 'heal': return '✚';
    case 'skill': return '✦';
    case 'hl': return '▸';
    case 'sys': return '·';
    case 'dim': return '·';
    default: return '▹';
  }
}
function v12EscapeReg(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
function v12LogCardClass(text) {
  const n = String(text);
  if (/火/.test(n)) return 'fire';
  if (['诸葛连弩', '青釭剑', '八卦阵', '赤兔', '的卢'].includes(n)) return 'equip';
  if (/桃|桃园结义/.test(n)) return 'red';
  if (/♥|♦/.test(n)) return 'red';
  return '';
}
function v12LogRichText(msg) {
  let h = esc(String(msg || ''));
  try {
    const names = new Set();
    if (G.players && G.players.length) {
      G.players.forEach(p => {
        if (p && p.name && p.name.length >= 2) names.add(p.name);
        if (p && p.hero && p.hero.length >= 2) names.add(p.hero);
      });
    }
    if (names.size) {
      const sorted = [...names].sort((a, b) => b.length - a.length);
      const re = new RegExp('(' + sorted.map(v12EscapeReg).join('|') + ')', 'g');
      h = h.replace(re, '<b class="log-name">$1</b>');
    }
  } catch (e) { /* 忽略高亮失败 */ }
  h = h.replace(/【([^】]{1,16})】/g, (m, x) => {
    return `<span class="log-card ${v12LogCardClass(x)}">${x}</span>`;
  });
  h = h.replace(/(\d+)\s*点(体力|伤害)/g, '<b class="log-num">$1</b>点$2');
  return h;
}
function v12LogLineHtml(entry) {
  if (!entry) return '';
  if (entry.cls === 'turn-sep') {
    return `<div class="log-line turn-sep"><span class="log-text">${esc(entry.msg)}</span></div>`;
  }
  return `<div class="log-line ${entry.cls || ''}" data-log-id="${entry.id}"><span class="log-ico">${v12LogIcon(entry.cls)}</span><span class="log-text">${v12LogRichText(entry.msg)}</span></div>`;
}

renderLog = function () {
  const list = $('logList');
  if (!list) return;
  if ($('turnNoLabel')) $('turnNoLabel').textContent = `第 ${G.turnNo || 1} 回合`;
  const scroller = list;
  const nearBottom = V12_LOG_PINNED || scroller.clientHeight === 0
    || scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 28;
  const chronological = G.log.slice().reverse();
  if (!chronological.length) {
    scroller.innerHTML = '<div class="log-empty">战报会记录在这里 · 好戏开场</div>';
    return;
  }
  const newestId = G.log.length ? G.log[0].id : -1;
  let html = '';
  chronological.forEach((l) => {
    const isNewest = l.id === newestId && l.cls !== 'turn-sep';
    if (isNewest) {
      html += v12LogLineHtml(l).replace('class="log-line ', 'class="log-line newest ');
    } else {
      html += v12LogLineHtml(l);
    }
  });
  if (!nearBottom) html += '<div class="log-scroll-tip" onclick="v12JumpLogBottom()">↓ 回到最新</div>';
  scroller.innerHTML = html;
  if (nearBottom) {
    V12_LOG_PINNED = true;
    requestAnimationFrame(() => { scroller.scrollTop = scroller.scrollHeight; });
  }
  if (V12_LOG_MODAL) v12RenderFullLog();
};
function v12JumpLogBottom() {
  const list = $('logList');
  if (!list) return;
  V12_LOG_PINNED = true;
  list.scrollTop = list.scrollHeight;
}
document.addEventListener('DOMContentLoaded', () => {
  const list = $('logList');
  if (!list) return;
  list.addEventListener('scroll', () => {
    if (list.clientHeight === 0) return;
    V12_LOG_PINNED = list.scrollHeight - list.scrollTop - list.clientHeight < 36;
  });
});

function v12PlainLog() {
  return G.log.slice().reverse().map(l => l.msg).join('\n');
}
function v12RenderFullLog() {
  const box = $('logFullList');
  if (!box) return;
  const filter = V12_LOG_CATEGORY[V12_LOG_FILTER] || V12_LOG_CATEGORY.all;
  const list = G.log.slice().reverse().filter(filter.test);
  if (!list.length) {
    box.innerHTML = '<div class="log-empty">这个分类下还没有记录</div>';
    return;
  }
  box.innerHTML = list.map(v12LogLineHtml).join('');
  const wrap = $('logFullWrap');
  if (wrap) requestAnimationFrame(() => { wrap.scrollTop = wrap.scrollHeight; });
}
function v12SetLogFilter(key) {
  if (!V12_LOG_CATEGORY[key]) return;
  V12_LOG_FILTER = key;
  document.querySelectorAll('#logFilterBar .log-filter').forEach(el => {
    el.classList.toggle('on', el.dataset.f === key);
  });
  v12RenderFullLog();
}
function openBattleLog() {
  V12_LOG_MODAL = true;
  V12_LOG_FILTER = 'all';
  const filters = Object.entries(V12_LOG_CATEGORY).map(([k, v]) =>
    `<button class="log-filter ${k === 'all' ? 'on' : ''}" data-f="${k}" onclick="v12SetLogFilter('${k}')">${v.label}</button>`
  ).join('');
  openModal({
    title: '对局战报',
    subtitle: `最近 ${G.log.length} 条 · 按时间顺序 · 可筛选与复制`,
    wide: true,
    body: `<div class="log-full-tools" id="logFilterBar">${filters}</div>
           <div class="log-full-wrap" id="logFullWrap"><div class="log-full-list" id="logFullList"></div></div>`,
    buttons: [
      { text: '复制战报', value: 'copy', cls: 'ghost' },
      { text: '关闭', value: null, cls: 'primary' },
    ],
    build: (content) => {
      const bar = content.querySelector('#logFilterBar');
      if (bar) bar.querySelectorAll('.log-filter').forEach(el => {
        el.onclick = () => { sound('click'); v12SetLogFilter(el.dataset.f); };
      });
    },
  }).then(res => {
    V12_LOG_MODAL = false;
    if (res === 'copy') copyText(v12PlainLog());
  });
  v12RenderFullLog();
}

/* ============================================================
   2. 牌桌对抗动画
   出牌 → 停在牌桌；响应牌 → 盖在上一张上；结算后一起进入弃牌堆。
   ============================================================ */
const V12_TABLE = {
  entries: [],
  depth: 0,
  seq: 0,
  lastCaption: '',
  clearing: false,
};
function v12TableStrip() { return $('tableStrip'); }
function v12TableCardsBox() { return $('tableCards'); }
function v12TableCaptionEl() { return $('tableCaption'); }
function v12TableFaceHtml(card, as, tag) {
  const name = as || (card && card.name) || '牌';
  const suit = (card && card.suit) ? card.suit : '';
  const point = (card && card.point) ? card.point : '';
  const red = !!(card && card.red) || /♥|♦/.test(suit);
  const isFire = /火/.test(name) || !!(card && card._isFire);
  const isEquip = !!(card && card.type === '装备');
  const cls = [isFire ? 'fire' : '', isEquip ? 'equip' : ''].join(' ');
  return {
    cls,
    html: `
      <span class="tc-suit ${red ? 'red' : 'black'}">${esc(suit)}</span>
      <span class="tc-point">${esc(point)}</span>
      <span class="tc-name">${esc(name)}</span>
      ${tag ? `<span class="tc-tag">${esc(tag)}</span>` : ''}`,
  };
}
function v12TableShow() {
  const strip = v12TableStrip();
  if (strip) strip.classList.add('show');
}
function v12TableHideIfEmpty() {
  if (V12_TABLE.entries.length) return;
  const strip = v12TableStrip();
  if (strip) strip.classList.remove('show');
  if (v12TableCaptionEl()) v12TableCaptionEl().innerHTML = '';
  V12_TABLE.lastCaption = '';
}
function v12TableLayout() {
  V12_TABLE.entries.forEach((entry, i) => {
    if (!entry.el) return;
    const dx = -26 + i * 25;
    const dy = -i * 7;
    const rot = i === 0 ? -4 : 5;
    entry.el.style.setProperty('--dx', dx + 'px');
    entry.el.style.setProperty('--dy', dy + 'px');
    entry.el.style.setProperty('--rot', rot + 'deg');
    entry.el.style.zIndex = String(10 + i);
    entry.el.classList.toggle('cover', i > 0);
  });
  const cap = v12TableCaptionEl();
  if (cap) cap.innerHTML = V12_TABLE.lastCaption || '';
}
function v12TableAdd(entry, silent) {
  if (!entry || !entry.el) return;
  V12_TABLE.entries.push(entry);
  const box = v12TableCardsBox();
  if (box) box.appendChild(entry.el);
  v12TableShow();
  v12TableLayout();
  requestAnimationFrame(() => {
    if (entry.el) entry.el.classList.add('enter');
  });
  if (!silent) v12TableNetSend({
    act: 'add',
    key: entry.key,
    role: entry.role,
    card: entry.card || null,
    as: entry.as || '',
    tag: entry.tag || '',
    caption: entry.caption || '',
    suit: entry.suit || '',
    point: entry.point || '',
    red: !!entry.red,
    cls: entry.cls || '',
  });
}
function v12TableBuildEl(entry) {
  const el = document.createElement('div');
  el.className = 'table-card ' + (entry.cls || '');
  el.dataset.key = entry.key;
  const face = entry.faceHtml || v12TableFaceHtml(entry.card, entry.as, entry.tag).html;
  el.innerHTML = face + (entry.owner ? `<span class="tc-owner">${esc(entry.owner)}</span>` : '');
  if (entry.role === 'response' || entry.role === 'judge') el.classList.add('cover');
  return el;
}
function v12TablePlayed(source, card, target, opts) {
  if (!card) return Promise.resolve();
  const sub = (typeof effectiveSub === 'function') ? effectiveSub(card) : (card.name || '');
  const asName = opts && opts.as ? opts.as : sub;
  const caption = `${source ? esc(source.name) : '某角色'} 使用【${esc(asName)}】${target ? ` → ${esc(target.name)}` : ''}`;
  const entry = {
    key: 't' + (++V12_TABLE.seq),
    role: 'base',
    card: v12TableCardData(card),
    as: asName,
    owner: source ? (source.isHuman ? '你' : source.name) : '',
    caption,
    tag: card._converted && card.name !== asName ? `转化·${asName}` : '',
    cls: v12TableFaceHtml(card, asName).cls,
    faceHtml: v12TableFaceHtml(card, asName, card._converted && card.name !== asName ? `转化·${asName}` : '').html,
  };
  entry.el = v12TableBuildEl(entry);
  V12_TABLE.lastCaption = caption;
  v12TableAdd(entry, false);
  return sleep(70);
}
function v12TableCardData(card) {
  if (!card) return null;
  return {
    id: card.id, name: card.name || '', suit: card.suit || '', point: card.point || '',
    type: card.type || '', sub: card.sub || '', red: !!card.red,
    _usedAs: card._usedAs || null, _converted: !!card._converted, _isFire: !!card._isFire,
  };
}
function v12TableRespond(player, card, as, opts = {}) {
  const caption = `${player ? esc(player.name) : '某角色'} ${as === '桃' ? '使用' : '打出'}【${esc(as || '牌')}】`;
  const tag = opts.tag || (card && card.virtual ? '视为' : '');
  const entry = {
    key: 't' + (++V12_TABLE.seq),
    role: 'response',
    card: v12TableCardData(card),
    as: as || (card && card.name) || '牌',
    owner: player ? (player.isHuman ? '你' : player.name) : '',
    caption,
    tag,
    cls: v12TableFaceHtml(card, as).cls,
    faceHtml: v12TableFaceHtml(card, as, tag).html,
  };
  entry.el = v12TableBuildEl(entry);
  V12_TABLE.lastCaption = caption;
  v12TableAdd(entry, false);
  const top = entry.el;
  if (top) {
    top.classList.add('clashed');
    setTimeout(() => top && top.classList.remove('clashed'), 460);
  }
  const strip = v12TableStrip();
  if (strip) { strip.classList.add('show'); }
  sound('card');
  vibrate(14);
  if (V12_TABLE.depth === 0) {
    setTimeout(() => { if (V12_TABLE.depth === 0) v12TableClearAll(); }, 900);
  }
  return sleep(110);
}
function v12TableJudgeCard(jc, player, delayed) {
  if (!jc || typeof tablePeekCard !== 'function') { /* 兼容 */ }
  const caption = `${player ? esc(player.name) : '某角色'} 判定【${esc(delayed && delayed.name ? delayed.name : '判定')}】：${esc(jc.suit || '')}${esc(jc.point || '')}`;
  const entry = {
    key: 't' + (++V12_TABLE.seq),
    role: 'judge',
    card: v12TableCardData(jc),
    as: jc.name || '',
    owner: player ? (player.isHuman ? '你' : player.name) : '',
    caption,
    tag: '判定',
    cls: v12TableFaceHtml(jc, jc.name).cls,
    faceHtml: v12TableFaceHtml(jc, jc.name, '判定').html,
  };
  entry.el = v12TableBuildEl(entry);
  V12_TABLE.lastCaption = caption;
  v12TableAdd(entry, false);
  const strip = v12TableStrip();
  if (strip) strip.classList.add('judge');
  if ($('tableJudgeTip')) $('tableJudgeTip').textContent = '判定 · JUDGE';
  renderAll();
  return sleep(520).then(async () => {
    await v12TableRemoveEntries([entry]);
    if (strip) strip.classList.remove('judge');
    renderAll();
    await sleep(240);
  });
}
function v12TablePeekCard(card, player, captionText) {
  if (!card) return Promise.resolve();
  const caption = `${esc(player ? player.name : '某角色')} ${esc(captionText || '使用【桃】')}`;
  const entry = {
    key: 't' + (++V12_TABLE.seq),
    role: 'peek',
    card: v12TableCardData(card),
    as: card.name || '',
    owner: player ? (player.isHuman ? '你' : player.name) : '',
    caption,
    tag: '',
    cls: v12TableFaceHtml(card, card.name).cls,
    faceHtml: v12TableFaceHtml(card, card.name).html,
  };
  entry.el = v12TableBuildEl(entry);
  V12_TABLE.lastCaption = caption;
  v12TableAdd(entry, false);
  return sleep(700).then(async () => {
    await v12TableRemoveEntries([entry]);
    await sleep(150);
  });
}
async function v12TableRemoveEntries(entries) {
  const kill = entries.filter(e => e && e.el && V12_TABLE.entries.includes(e));
  if (!kill.length) return;
  V12_TABLE.entries = V12_TABLE.entries.filter(e => !kill.includes(e));
  kill.forEach((e, i) => {
    e.el.style.setProperty('--outx', (i % 2 ? 55 : -55) + 'px');
    e.el.style.setProperty('--outy', '130px');
    e.el.classList.add('out');
  });
  if (!V12_TABLE.entries.length) {
    const strip = v12TableStrip();
    if (strip) strip.classList.remove('show');
  }
  v12TableLayout();
  V12_TABLE.lastCaption = V12_TABLE.entries.length ? V12_TABLE.lastCaption : '';
  await sleep(300);
  kill.forEach(e => { if (e.el && e.el.parentNode) e.el.parentNode.removeChild(e.el); });
  if (!V12_TABLE.entries.length) v12TableHideIfEmpty();
  v12TableNetSend({ act: 'remove', keys: kill.map(e => e.key) });
}
async function v12TableTrimFrom(mark) {
  if (V12_TABLE.entries.length <= mark) return;
  const remove = V12_TABLE.entries.slice(mark);
  await v12TableRemoveEntries(remove);
}
async function v12TableClearAll() {
  if (V12_TABLE.clearing) return;
  V12_TABLE.clearing = true;
  const all = V12_TABLE.entries.slice();
  V12_TABLE.entries = [];
  if (all.length) {
    all.forEach((e, i) => {
      if (!e.el) return;
      e.el.style.setProperty('--outx', (i % 2 ? 65 : -65) + 'px');
      e.el.style.setProperty('--outy', '150px');
      e.el.classList.add('out');
    });
    v12TableNetSend({ act: 'clear' });
    await sleep(300);
    all.forEach(e => { if (e.el && e.el.parentNode) e.el.parentNode.removeChild(e.el); });
  } else {
    v12TableNetSend({ act: 'clear' });
  }
  const strip = v12TableStrip();
  if (strip) { strip.classList.remove('show'); strip.classList.remove('judge'); }
  if (v12TableCaptionEl()) v12TableCaptionEl().innerHTML = '';
  V12_TABLE.lastCaption = '';
  V12_TABLE.clearing = false;
}
function v12TableNetSend(payload) {
  if (typeof isOnlineHost !== 'function' || !isOnlineHost()) return;
  try { sendNet({ t: 'event', kind: 'table', payload }); } catch (e) { /* 忽略 */ }
}
function v12HandleTableNetEvent(payload) {
  if (!payload || !isOnlineGuest()) return;
  if (payload.act === 'add') {
    const entry = {
      key: payload.key,
      role: payload.role || 'base',
      card: payload.card || null,
      as: payload.as || '',
      owner: payload.owner || '',
      caption: payload.caption || '',
      tag: payload.tag || '',
      cls: payload.cls || '',
      faceHtml: v12TableFaceHtml(payload.card, payload.as || (payload.card && payload.card.name), payload.tag).html,
      fromGuest: true,
    };
    entry.el = v12TableBuildEl(entry);
    V12_TABLE.lastCaption = entry.caption;
    v12TableAdd(entry, true);
  } else if (payload.act === 'remove') {
    const keys = Array.isArray(payload.keys) ? payload.keys : [];
    const remove = V12_TABLE.entries.filter(e => keys.includes(e.key));
    v12TableRemoveEntries(remove);
  } else if (payload.act === 'clear') {
    v12TableClearAll();
  }
}

/* ---- 拦截结算流程，把牌放上牌桌 ---- */
const _v12OrigResolveCard = resolveCard;
resolveCard = async function (source, card, target, opts = {}) {
  if (G.quit) return undefined;
  const isRoot = V12_TABLE.depth === 0;
  const mark = V12_TABLE.entries.length;
  V12_TABLE.depth++;
  try {
    await v12TablePlayed(source, card, target, opts || {});
    if (typeof fireCustomEvent === 'function' && !G.quit && !G.gameOver && target && target.alive) {
      try { await fireCustomEvent('targeted', { source, target, card }); } catch (e) { console.error(e); }
      if (G.quit || G.gameOver) return undefined;
    }
    const result = await _v12OrigResolveCard(source, card, target, opts);
    if (typeof fireCustomEvent === 'function' && !G.quit && !G.gameOver) {
      const useTargets = Array.isArray(opts.targets) ? opts.targets : (target ? [target] : []);
      try { await fireCustomEvent('useCard', { source, target, card, sub: effectiveSub(card), targets: useTargets }); } catch (e) { console.error(e); }
    }
    return result;
  } finally {
    V12_TABLE.depth = Math.max(0, V12_TABLE.depth - 1);
    if (isRoot) await v12TableClearAll();
    else await v12TableTrimFrom(mark);
  }
};

const _v12OrigAskForResponse = askForResponse;
askForResponse = async function (player, type, prompt, source = null, extra = {}) {
  const res = await _v12OrigAskForResponse(player, type, prompt, source, extra);
  if (res && !G.quit) {
    try {
      if (res.bagua) {
        await v12TableRespond(player, { name: '闪', suit: '', point: '', type: '基本', virtual: true }, '闪', { tag: '八卦阵' });
      } else if (res.card) {
        await v12TableRespond(player, res.card, res.as || type, { tag: res.note || '' });
      }
    } catch (e) { console.error(e); }
    if (typeof fireCustomEvent === 'function') {
      try { await fireCustomEvent('responded', { player, source, card: res.card || null, as: res.as || type, bagua: !!res.bagua }); } catch (e) { console.error(e); }
    }
  }
  return res;
};

const _v12OrigHandleDying = handleDying;
handleDying = async function (dead, killer) {
  if (typeof fireCustomEvent === 'function' && dead && dead.alive && dead.hp <= 0 && !dead.dying) {
    try { await fireCustomEvent('dying', { player: dead, killer }); } catch (e) { console.error(e); }
    if (G.quit) return;
  }
  return _v12OrigHandleDying(dead, killer);
};

const _v12OrigHandleDeath = handleDeath;
handleDeath = async function (dead, killer) {
  const result = await _v12OrigHandleDeath(dead, killer);
  if (typeof fireCustomEvent === 'function' && dead && !dead.alive) {
    try { await fireCustomEvent('death', { player: dead, killer }); } catch (e) { console.error(e); }
  }
  return result;
};

/* 牌桌同步：接管客机收到的 table 事件 */
const _v12OrigHandleRemoteEvent = handleRemoteEvent;
handleRemoteEvent = function (msg) {
  if (msg && msg.kind === 'table') {
    try { v12HandleTableNetEvent(msg.payload || {}); } catch (e) { console.error(e); }
    return;
  }
  return _v12OrigHandleRemoteEvent(msg);
};

/* 新对局开始时清空牌桌 */
const _v12OrigRenderAll = renderAll;
renderAll = function () {
  if (G.quit || !G.players.length) {
    if (!G.players.length && V12_TABLE.entries.length) {
      V12_TABLE.entries = [];
      const box = v12TableCardsBox();
      if (box) box.innerHTML = '';
      v12TableHideIfEmpty();
    }
    return;
  }
  return _v12OrigRenderAll.apply(this, arguments);
};

/* 补充：把伤害数字的样式也用于浮动文本（保持原逻辑，不额外处理） */

