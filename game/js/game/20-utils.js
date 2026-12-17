/* 基础工具 / 弹窗 / 卡片 HTML / 图鉴（源自 V12 主脚本第 1421 行起） */
/* ============================================================
   三、基础工具
   ============================================================ */
const $ = (id) => document.getElementById(id);
loadTurnSettings();
const sleep = (ms) => (G.quit ? Promise.resolve() : new Promise(res => setTimeout(res, ms)));
const randInt = (max) => Math.floor(Math.random() * Math.max(1, max));
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const heroPortraitChar = (name) => {
  const h = HEROES[name];
  if (h && h.portrait) return String(h.portrait).slice(0, 2);
  if (name === '宇智波斑白面具') return '斑';
  if (name.startsWith('神')) return name.slice(1, 2);
  return String(name).slice(0, 1);
};
const kingdomOf = (hero) => HEROES[hero] ? HEROES[hero].kingdom : '群';
const kingdomInfo = (hero) => KINGDOMS[kingdomOf(hero)] || KINGDOMS['群'];
const heroStyleVars = (hero) => {
  const k = kingdomInfo(hero);
  return `--kingdom-color:${k.color};--kingdom-glow:${k.glow};--hero-a:${k.a};--hero-b:${k.b};`;
};

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function vibrate(pattern) {
  try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) {}
}

/* 音效 */
let audioCtx = null;
function sound(type) {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain); gain.connect(audioCtx.destination);
    const cfg = {
      click: { type:'sine', f:420, f2:360, g:.07, d:.08 },
      card:  { type:'triangle', f:280, f2:560, g:.08, d:.13 },
      hit:   { type:'sawtooth', f:150, f2:55, g:.13, d:.24 },
      skill: { type:'square', f:520, f2:720, g:.07, d:.22 },
      kill:  { type:'sine', f:780, f2:180, g:.12, d:.5 },
      turn:  { type:'sine', f:300, f2:520, g:.06, d:.35 },
      win:   { type:'triangle', f:520, f2:880, g:.09, d:.6 },
      lose:  { type:'sine', f:320, f2:120, g:.09, d:.7 },
    }[type];
    if (!cfg) return;
    osc.type = cfg.type;
    osc.frequency.setValueAtTime(cfg.f, now);
    osc.frequency.exponentialRampToValueAtTime(cfg.f2, now + cfg.d);
    gain.gain.setValueAtTime(cfg.g, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + cfg.d);
    osc.start(now); osc.stop(now + cfg.d + .02);
  } catch (e) {}
}

function navTo(id) {
  document.querySelectorAll('.screen').forEach(el => el.classList.remove('active'));
  const el = $(id);
  if (el) el.classList.add('active');
}

/* 日志 */
function addLog(msg, cls = '') {
  if (G.quit) return;
  G.log.unshift({ id: ++G.logId, msg, cls });
  if (G.log.length > 60) G.log.pop();
  renderLog();
}
function renderLog() {
  const list = $('logList');
  if (!list) return;
  // 战报只显示最新4条；reverse后为“旧→新”，最新一条固定在列表底部。
  // 每行 flex:0 0 auto 且固定行高，容器不够高时只裁掉最旧的行，不会互相压叠。
  const lines = G.log.slice(0, 4).reverse();
  list.innerHTML = lines.map((l, i) => {
    const isNewest = i === lines.length - 1;
    const opacity = Math.max(.45, .55 + i * .15);
    const title = String(l.msg).replace(/"/g, '&quot;');
    return `<div class="log-line ${l.cls}${isNewest ? ' newest' : ''}" style="opacity:${opacity}" title="${title}">${l.msg}</div>`;
  }).join('');
}
function toast(msg, warn = false) {
  if (G.quit) return;
  const stack = $('toastStack');
  if (!stack) return;
  const el = document.createElement('div');
  el.className = 'toast' + (warn ? ' warn' : '');
  el.textContent = msg;
  stack.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateY(-6px)'; el.style.transition = 'all .25s'; }, 1600);
  setTimeout(() => el.remove(), 2000);
}

/* ============================================================
   四、弹窗 / 响应面板
   ============================================================ */
function openModal({ title = '', subtitle = '', body = '', buttons = [], build = null, closable = false, wide = false, className = '' }) {
  return new Promise(resolve => {
    if (G.quit) { resolve(null); return; }
    sgsResetObserve();
    const overlay = $('modalOverlay');
    const content = $('modalContent');
    content.className = 'modal-box' + (wide ? ' wide' : '') + (className ? ' ' + className : '');
    content.innerHTML = `
      <div class="modal-ornament"></div>
      <div class="modal-title">${title}${subtitle ? `<small>${subtitle}</small>` : ''}</div>
      <div class="modal-body">${body}</div>
      <div class="modal-actions ${buttons.length > 2 ? 'row' : ''}"></div>`;
    const actions = content.querySelector('.modal-actions');
    let settled = false;
    const close = (value) => {
      if (settled) return;
      settled = true;
      if (G && G.observeMode) sgsResetObserve();
      overlay.classList.remove('show');
      G.modalOpen = false;
      G.modalCloser = null;
      resolve(value);
    };
    G.modalCloser = close;
    if (build) {
      try { build(content, close); } catch (e) { console.error(e); }
    }
    buttons.forEach(b => {
      const btn = document.createElement('button');
      btn.className = 'btn ' + (b.cls || '');
      btn.textContent = b.text;
      btn.disabled = !!b.disabled;
      btn.onclick = () => { sound('click'); close(b.value); };
      actions.appendChild(btn);
    });
    actions.appendChild(sgsObserveButton());
    if (closable) {
      const x = document.createElement('button');
      x.className = 'icon-btn';
      x.style.cssText = 'position:absolute;right:12px;top:12px;';
      x.textContent = '关闭';
      x.onclick = () => { sound('click'); close(null); };
      content.appendChild(x);
      overlay.onclick = (e) => { if (e.target === overlay) close(null); };
    } else {
      overlay.onclick = null;
    }
    overlay.classList.add('show');
    G.modalOpen = true;
  });
}

function closeModalSilently() {
  sgsResetObserve();
  const overlay = $('modalOverlay');
  if (overlay) overlay.classList.remove('show');
  if (G.modalCloser) {
    const c = G.modalCloser;
    G.modalCloser = null;
    G.modalOpen = false;
    try { c(null); } catch (e) {}
  }
  G.modalOpen = false;
}

function openRespondPanel(info, subtitle, buttons) {
  return new Promise(resolve => {
    if (G.quit) { resolve(null); return; }
    sgsResetObserve();
    const panel = $('respondPanel');
    const infoEl = $('respondInfo');
    const actions = $('respondActions');
    infoEl.innerHTML = `${info}${subtitle ? `<small>${subtitle}</small>` : ''}`;
    actions.innerHTML = '';
    let settled = false;
    const close = (value) => {
      if (settled) return;
      settled = true;
      if (G && G.observeMode) sgsResetObserve();
      panel.classList.remove('show');
      G.awaitingResponse = false;
      G.responseCloser = null;
      resolve(value);
    };
    G.responseCloser = close;
    buttons.forEach((b, i) => {
      const btn = document.createElement('button');
      btn.className = 'btn respond-btn ' + (b.cls || '');
      btn.innerHTML = `${esc(b.label)}${b.sub ? `<span class="rb-sub">${esc(b.sub)}</span>` : ''}`;
      btn.disabled = !!b.disabled;
      btn.onclick = () => { sound('click'); close(b.value !== undefined ? b.value : i); };
      actions.appendChild(btn);
    });
    actions.appendChild(sgsObserveButton());
    panel.classList.add('show');
    G.awaitingResponse = true;
  });
}

function closeRespondSilently() {
  sgsResetObserve();
  const panel = $('respondPanel');
  if (panel) panel.classList.remove('show');
  const c = G.responseCloser;
  G.responseCloser = null;
  G.awaitingResponse = false;
  if (c) { try { c(null); } catch (e) {} }
}

/* ============================================================
   四·五、观察牌局模式
   ------------------------------------------------------------
   技能/选牌弹窗带厚重背景模糊，查看场上情况时很挡视线。
   弹窗内提供“观察牌局”：临时隐藏弹窗和背景，保留对局状态；
   右下角固定显示“返回技能交互”。观察期间牌面只读，不会误触。
   ============================================================ */
let sgsObserveShown = [];

function sgsObserveBar() {
  let bar = document.getElementById('sgsObserveBar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'sgsObserveBar';
    bar.innerHTML = '<span class="sgs-observe-tip">观察牌局中 · 对局已暂停</span>'
      + '<button type="button" id="sgsObserveReturn">返回技能交互</button>';
    document.body.appendChild(bar);
    const btn = bar.querySelector('#sgsObserveReturn');
    if (btn) btn.onclick = () => { try { sound('click'); } catch (e) { /* 忽略 */ } sgsExitObserve(); };
  }
  bar.classList.add('show');
  return bar;
}

function sgsEnterObserve() {
  if (document.body.classList.contains('sgs-observing')) return;
  sgsObserveShown = [];
  ['modalOverlay', 'respondPanel'].forEach(id => {
    const el = document.getElementById(id);
    if (el && el.classList.contains('show')) {
      sgsObserveShown.push(el);
      el.classList.add('sgs-observe-hidden');
    }
  });
  if (!sgsObserveShown.length) return;
  document.body.classList.add('sgs-observing');
  if (typeof G !== 'undefined' && G) G.observeMode = true;
  sgsObserveBar();
}

function sgsExitObserve() {
  sgsObserveShown.forEach(el => { try { el.classList.remove('sgs-observe-hidden'); } catch (e) { /* 忽略 */ } });
  sgsObserveShown = [];
  document.body.classList.remove('sgs-observing');
  if (typeof G !== 'undefined' && G) G.observeMode = false;
  const bar = document.getElementById('sgsObserveBar');
  if (bar) bar.classList.remove('show');
}

function sgsResetObserve() {
  try { sgsExitObserve(); } catch (e) { /* 忽略 */ }
}

function sgsObserveButton() {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn ghost sgs-observe-btn';
  btn.textContent = '观察牌局';
  btn.onclick = () => { try { sound('click'); } catch (e) { /* 忽略 */ } sgsEnterObserve(); };
  return btn;
}

/* ============================================================
   四·六、MOD 音效播放 / 联机同步
   ============================================================ */
const SGS_SFX_CACHE = new Map();

function sgsSfxPath(src) {
  const s = String(src || '');
  return /^\/audio\/[A-Za-z0-9_.-]+\.(mp3|wav|ogg)$/i.test(s) ? s : '';
}

function preloadSfxFile(src) {
  const path = sgsSfxPath(src);
  if (!path) return null;
  try {
    let audio = SGS_SFX_CACHE.get(path);
    if (!audio) {
      audio = new Audio(path);
      audio.preload = 'auto';
      SGS_SFX_CACHE.set(path, audio);
    }
    return audio;
  } catch (e) { return null; }
}

function playSfxFile(src, opts = {}) {
  const path = sgsSfxPath(src);
  if (!path) return null;
  try {
    const audio = preloadSfxFile(path);
    if (!audio) return null;
    try { audio.pause(); } catch (e) { /* 忽略 */ }
    try { audio.currentTime = 0; } catch (e) { /* 忽略 */ }
    const volume = Math.max(0, Math.min(1, Number(opts.volume) || 0));
    const rate = Math.max(0.25, Math.min(4, Number(opts.rate) || 1));
    audio.volume = Number.isFinite(volume) && volume > 0 ? volume : 1;
    audio.playbackRate = rate;
    try { if (audio._sgsStopTimer) clearTimeout(audio._sgsStopTimer); } catch (e) { /* 忽略 */ }
    audio._sgsStopTimer = null;
    const stopAt = Math.max(0, Math.min(30, Number(opts.stopAt) || 0));
    if (stopAt > 0) {
      audio._sgsStopTimer = setTimeout(() => {
        try { audio.pause(); } catch (e) { /* 忽略 */ }
        audio._sgsStopTimer = null;
      }, stopAt * 1000);
    }
    const p = audio.play();
    if (p && typeof p.catch === 'function') p.catch(() => { /* 自动播放限制 */ });
    return audio;
  } catch (e) { return null; }
}

function broadcastSfx(src, opts = {}) {
  playSfxFile(src, opts);
  if (typeof isOnlineHost === 'function' && isOnlineHost() && typeof sendNet === 'function') {
    try {
      sendNet({
        t: 'event', kind: 'audio_cue',
        payload: {
          src: sgsSfxPath(src), volume: Number(opts.volume) || 0,
          rate: Number(opts.rate) || 1, stopAt: Number(opts.stopAt) || 0,
        },
      });
    } catch (e) { /* 忽略 */ }
  }
}

/* 只让指定座位（真人）听到的音效：
   - 单机：只有座位 0（玩家本人）播放，AI/敌方不播放；
   - 联机房主：座位 0 本地播放，其他座位只发给对应朋友；
   - 联机朋友：只接受自己座位的音效。
   这样 3 人及以上也不会把某个人的私有音效串给其他人。 */
function playSfxForSeat(src, seat, opts = {}) {
  const path = sgsSfxPath(src);
  const target = Number(seat);
  if (!path || !Number.isInteger(target) || target < 0) return;
  const payload = {
    src: path, target,
    volume: Number(opts.volume) || 0,
    rate: Number(opts.rate) || 1,
  };
  if (typeof isOnline === 'function' && isOnline()) {
    if (typeof isOnlineHost === 'function' && isOnlineHost()) {
      if (target === 0) playSfxFile(path, opts);
      else if (typeof sendNetTo === 'function') {
        try { sendNetTo(target, { t: 'event', kind: 'audio_cue', payload }); } catch (e) { /* 忽略 */ }
      }
    } else if (typeof isOnlineGuest === 'function' && isOnlineGuest()) {
      if (target === Number(NET.mySeat)) playSfxFile(path, opts);
    }
    return;
  }
  // 单机/本地：仅玩家本人（座位 0）能听到自己的音效
  if (target === 0) playSfxFile(path, opts);
}

function closeAllOverlays() {
  sgsResetObserve();
  closeModalSilently();
  closeRespondSilently();
  const gameOver = $('gameOverOverlay');
  if (gameOver) gameOver.classList.remove('show');
}

/* ============================================================
   五、卡片 HTML 小工具
   ============================================================ */
function cardTypeLabel(card) {
  if (!card) return '';
  return card.range ? `${card.sub} · 范围${card.range}` : card.sub;
}
function miniCardHtml(card, extraClass = '') {
  if (!card) return '';
  const red = card.red ? 'red' : '';
  const fire = card.sub === '火杀' || card.name === '火杀' ? 'fire' : '';
  const equip = card.type === '装备' ? 'equip' : '';
  return `<div class="mini-card ${fire} ${equip} ${extraClass}" title="${esc(CARD_DESC[card.name] || '')}">
    <span class="mc-suit ${red}" style="color:${card.red ? '#a83232' : '#2b2b2b'}">${card.suit || ''}</span>
    <span class="mc-name">${esc(card.name || '')}</span>
  </div>`;
}
function cardHtml(card, idx, selected, disabled) {
  const redClass = card.red ? 'red' : 'black';
  const fire = (card.sub === '火杀' || card._usedAs === '火杀') ? 'fire' : '';
  const equip = card.type === '装备' ? 'equip-card' : '';
  return `<div class="card ${fire} ${equip} ${selected ? 'selected' : ''} ${disabled ? 'disabled' : ''}"
      data-idx="${idx}" title="${esc(CARD_DESC[card.name] || '')}">
    <div class="corner ${redClass}"><span class="suit">${card.suit}</span><span class="point">${card.point}</span></div>
    <div class="card-name">${esc(card.name)}</div>
    <div class="card-sub">${esc(cardTypeLabel(card))}</div>
    ${card.type === '装备' ? '<div class="card-kicker">装备</div>' : ''}
  </div>`;
}

/* ============================================================
   六、图鉴
   ============================================================ */
function skillDescFor(heroName, skillName) {
  try {
    const def = CUSTOM_HEROES && CUSTOM_HEROES[heroName];
    const sk = def && Array.isArray(def.skills) ? def.skills.find(x => x && x.name === skillName) : null;
    if (sk && sk.desc) return sk.desc;
  } catch (e) { /* 忽略 */ }
  return SKILL_DESC[skillName] || '暂无描述';
}

function showGuide(type) {
  const list = $('guideList');
  const title = $('guideTitle');
  if (!list || !title) return;
  if (type === 'hero') {
    title.textContent = '武将图鉴';
    let html = '';
    for (const [name, data] of Object.entries(HEROES)) {
      const k = KINGDOMS[data.kingdom] || KINGDOMS['群'];
      html += `<div class="guide-item" style="--accent:${k.color}">
        <h4>${esc(name)} <span style="color:${k.color};font-size:11px;font-weight:400">${data.kingdom} · ${data.gender === 'female' ? '女' : '男'} · ${data.hp}体力</span>${data.custom ? ' <span class="tag" style="background:rgba(93,154,107,.16);color:#9fc8aa">自定义</span>' : ''}</h4>
        <div class="screen-subheading" style="margin:0 0 4px;text-align:left;font-size:10px;letter-spacing:.06em;color:var(--muted)">${esc(data.title)}</div>
        ${data.skills.map(s => `<p class="skill-line"><b>${esc(s)}</b>${UNIMPLEMENTED.has(s) ? ' <span class="tag off">未实装</span>' : ''}：${esc(skillDescFor(name, s))}</p>`).join('')}
      </div>`;
    }
    list.innerHTML = html;
  } else if (type === 'card') {
    title.textContent = '卡牌图鉴';
    const groups = [
      { key:'基本', label:'基本牌' },
      { key:'锦囊', label:'锦囊牌' },
      { key:'装备', label:'装备牌' },
    ];
    let html = '';
    for (const g of groups) {
      const cards = CARD_POOL.filter(c => c.type === g.key);
      html += `<div class="guide-item" style="--accent:var(--gold)">
        <h4>${g.label} <span class="tag">${cards.reduce((n,c)=>n+c.count,0)} 张</span></h4>
        <div class="modal-scroll" style="max-height:none">
          ${cards.map(c => `<p class="skill-line"><b>${esc(c.name)}</b> <span style="color:var(--muted)">×${c.count}</span>：${esc(CARD_DESC[c.name] || '')}</p>`).join('')}
        </div>
      </div>`;
    }
    list.innerHTML = html;
  } else if (type === 'update') {
    title.textContent = '更新日志 · 全明星V13';
    list.innerHTML = `
      <div class="guide-item" style="--accent:var(--blue)">
        <h4>全明星V13 · 桌面版 + 一键联机 <span class="tag">最新</span></h4>
        <p class="skill-line"><b>1. 桌面版：</b>双击 <code>Game.exe</code> 启动，自动打开游戏窗口和本地服务器；不再需要 bat、不需要手动开命令行。</p>
        <p class="skill-line"><b>2. 一键好友联机：</b>联机页点「创建公网房间」，游戏内自动开启公网隧道并生成邀请链接；朋友用浏览器打开即可，不需要安装游戏。</p>
        <p class="skill-line"><b>3. 文件夹结构：</b>game 本体、mods 模组、heroes 武将、audio 音效、textures 贴图全部分开，改完刷新即可，不需要重新打包。</p>
        <p class="skill-line"><b>4. 自定义内容：</b>把武将 JSON 放进 heroes，或按 mods 示例做模组；音效和贴图可直接替换。</p>
        <p class="skill-line"><b>5. 附赠 MOD：</b>mods/黄泉与流萤 已内置黄泉、流萤两名崩铁风格武将，含虚无牌、残梦/护甲、觉醒与限定技。</p>
        <p class="skill-line"><b>6. 调试模式：</b>主页底部「调试模式」或网址加 ?debug=1，提供伤害/流失体力/透视/获得指定牌等测试功能；开启时多人联机入口关闭。</p>
        <p class="skill-line"><b>7. 稳定性：</b>新增响应面板看门狗，结算期间屏蔽详情弹窗，技能全屏动画不再遮挡响应/结算界面。</p>
        <p class="skill-line"><b>8. 流萤加强：</b>完全燃烧追加一个额外回合；焦土改为对所有手牌数小于2的其他角色造成火焰伤害。</p>
        <p class="skill-line"><b>9. 联机扩展：</b>新增 3 人混战联机（房主 + 2 位朋友），MOD 脚本同步到朋友端；修复联机入口残留房间状态问题。</p>
        <p class="skill-line"><b>10. 规则修复：</b>一空「虚无」批量弃置不再卡死；过载改为目标自己选牌弃置；过河拆桥/顺手牵羊正确显示装备区与判定区明牌。宇智波斑·白面具称号改为「狂热的救世主」。</p>
        <p class="skill-line"><b>11. 新武将：</b>神·夏侯渊（谁与争锋）——兵贵神速、唯快不破；支持额外使用牌，并正确区分南蛮/万箭、桃园/五谷的目标集合。</p>
        <p class="skill-line"><b>12. 交互修复：</b>技能/选牌弹窗与响应面板新增「观察牌局」/「返回技能交互」；修复兵贵神速额外用牌在数字牌 ID 下点了牌却不执行的问题。</p>
        <p class="skill-line"><b>13. 联机入口：</b>恢复「创建局域网房间」；公网失败时保留局域网房间；支持固定 Cloudflare Named Tunnel，减少临时隧道限流影响。</p>
        <p class="skill-line"><b>14. 尽染音效：</b>黄泉「尽染」觉醒时播放专属低音下潜音效。</p>
        <p class="skill-line"><b>15. 单人选敌：</b>模式选择界面新增「敌人不选择DLC武将」开关，开启后 AI 只选非 DLC 武将。</p>
        <p class="skill-line"><b>16. DLC 音效：</b>流萤完全燃烧/焦土、黄泉尽染/虚无、夏侯渊兵贵神速接入专属音效；焦土火焰爆炸播放 2.3 秒后再扣血，联机两端同步。</p>
        <p class="skill-line"><b>17. 私有音效：</b>虚无转化/回收音效只让虚无牌的主人听到；3 人及以上按座位定向，误发也会被其他座位忽略。</p>
        <p class="skill-line"><b>18. 新 DLC 武将：</b>新增「星核猎手－流萤」（格拉默铁骑），含完全燃烧、超新星过载、自破碎的天空坠落、焦土作战。</p>
        <p class="skill-line"><b>19. 星核猎手素材：</b>超新星过载 X 保底为 1；实装 7 个专属音效与官方立绘、角色头像、星火背景、4 个技能图标特效。</p>
        <p class="skill-line"><b>20. 演出重做：</b>取消全屏立绘/背景叠加与强爆炸音；改为玩家区/目标区的星环、火舌、碎裂、坠落光柱与局部立绘虚影，并调低音量、截断长尾。</p>
        <p class="skill-line"><b>21. 新 DLC 武将：</b>新增「银狼」（朋克洛德的骇客），含注入、黑箱、禁止访问；黑箱实现独立队列、无次数/距离限制、延迟到未发动注入的出牌阶段结算。</p>
        <p class="skill-line"><b>22. 银狼黑箱修复：</b>修正实际牌堆基本牌类型识别（“基本”而非“基本牌”）；修复黑箱期间杀/火杀仍受距离/次数限制以及真实基本牌无法进入黑箱队列的问题。</p>
        <p class="skill-line"><b>23. 反馈修复：</b>弃牌阶段确认增加请求兜底与完整重绘，避免已选满却无法弃牌；五谷丰登改为使用者先选、再按座次依次选择；三人混战按每位朋友自己的座位分别判定胜负。</p>
        <p class="skill-line"><b>24. 原版牌扩展：</b>加入【酒】【贯石斧】【麒麟弓】。【酒】出牌阶段限一次令下一张【杀】伤害+1，自己濒死时可当【桃】自救；【贯石斧】可在【杀】被【闪】抵消时弃两张牌强命；【麒麟弓】可在【杀】造成伤害时弃置目标坐骑。</p>
        <p class="skill-line"><b>25. 银狼调整：</b>【注入】改为七张牌全部显示、四花色按钮带“选择该花色”并高亮对应牌；【禁止访问】削弱为 X=已损失体力值。</p>
        <p class="skill-line"><b>26. 联机入口整理：</b>主页只保留“联机对战”；桌面版隐藏旧的中转标签/手动建房/加入/TURN 设置；邀请链接统一为 <code>?autjoin=房间码</code> 短链接（公网 https / 局域网 http://局域网IP），不再生成带 127.0.0.1 与 desktop_token 的旧链接；补充公网域名差异说明。</p>
        <p class="skill-line"><b>27. 公网稳定性：</b>修复旧补丁覆盖导致 Serveo 备用通道未生效的问题；Cloudflare quick tunnel 的 API 超时/被限流时自动切换 Serveo（无需账号），本会话内记住优先 Serveo；公网域名说明加入 serveousercontent.com。</p>
        <p class="skill-line"><b>28. 固定联机站（Render）：</b>新增固定网址联机模式与 Render 部署包；固定 HTTPS 入口，无需隧道/无警告页；房主创建房间、朋友打开 <code>?autjoin=</code> 链接；Render 免费实例会休眠，房主页面需保持打开。</p>
      </div>
      <div class="guide-item" style="--accent:var(--green)">
        <h4>V12.1 · 工坊变量 + 懒人联机</h4>
        <p class="skill-line"><b>1. 修复：</b>工坊里点击一次积木不会再出现两份（之前 pointerup 和 click 各触发了一次添加）。</p>
        <p class="skill-line"><b>2. 全局变量：</b>画布上方新增「全局变量」按钮。可以定义「手动变量」（像编程里的 x，可用积木修改/累加）、「角色查询」（多定语嵌套，例如 场上存活角色 → 敌方 → 体力最高 → 手牌数）、「表达式」（如 $存活人数 * 2）。所有数字输入框都能直接填变量名。</p>
        <p class="skill-line"><b>3. 懒人联机助手：</b>游戏目录新增「三国杀联机助手.bat」。双击后自动检测/下载 Node、启动中转服务器、开启 Cloudflare 免费公网隧道并打开控制台网页；一键生成朋友邀请链接，全程不需要注册或登录第三方账号。不会用的时候先看《三国杀_懒人联机助手_使用说明》。</p>
        <p class="skill-line"><b>4. 自动建房：</b>房主游戏会自动创建房间，朋友点邀请链接会自动加入；也可继续用原来的手动房间码方式。</p>
      </div>
      <div class="guide-item" style="--accent:var(--gold)">
        <h4>V12 · 工坊联机版</h4>
        <p class="skill-line"><b>1. 战报日志重做：</b>战报现在常驻可滚动，按回合分隔、按类型着色；【牌名】显示为卡牌小标签，伤害/回复数字高亮；顶部「全览」可以看完整战报、按出牌/伤害/恢复/技能/系统筛选，并一键复制战报。</p>
        <p class="skill-line"><b>2. 牌桌对抗动画：</b>使用的牌会停留在牌桌条上；对方打出【闪】【杀】【无懈可击】等响应牌时会盖在上一张牌上并闪光，结算后一起飞入弃牌堆；判定牌也会在牌桌上展示。</p>
        <p class="skill-line"><b>3. 武将工坊：</b>首页新增「武将工坊」。可以像搭积木一样创建武将：事件积木 + 行动积木 + 条件积木，支持主动技、触发技、转化技，能实现摸牌/弃牌/伤害/回复/标记/判定/翻面/额外出牌/视为使用牌等大量效果；高级玩家还可以用「高级脚本」直接写 JS。所有内置武将都能以积木结构查看，并可一键复制为可编辑骨架。</p>
        <p class="skill-line"><b>4. 异地联机：</b>联机页新增「中转服务器」模式（WebSocket）。双方都主动连接同一台中转服务器，不需要 TURN、不需要公网 IP、不需要内网穿透；配套 <b>sgs-relay-server</b> 服务器与部署说明。原来的 P2P 直连（PeerJS + WebRTC）保留，局域网可以直接用。</p>
        <p class="skill-line"><b>5. 内置武将积木图鉴：</b>工坊左侧可查看 19 名内置武将、34 个技能的积木化结构说明，方便学习后修改成自己的武将。</p>
        <p class="skill-line"><b>6. 兼容与保留：</b>V10 的修复、V11 的联机选将、房主权威结算、TURN 设置全部保留；单机模式与联机模式均可用自定义武将。</p>
      </div>
      <div class="guide-item" style="--accent:var(--blue)">
        <h4>联机方式怎么选？</h4>
        <p class="skill-line"><b>中转服务器（推荐）：</b>把 <b>sgs-relay-server</b> 部署到 Render 等免费平台，双方打开同一网址或用 <code>wss://你的域名/ws</code> 作为中转地址，异地稳定联机，没有 TURN 麻烦。</p>
        <p class="skill-line"><b>P2P 直连：</b>同一 Wi-Fi 下最简单；异地打洞失败时点「TURN 网络设置」配置 Metered 免费 TURN 或自己的 coturn。</p>
      </div>
      <div class="guide-item" style="--accent:var(--purple)">
        <h4>卡芙卡 · 技能定义</h4>
        <p class="skill-line"><b>【悲剧尽头的颤音】</b>X为该角色的「颤音」数；N为本次判定中结果为♣或♠的次数。</p>
        <p class="skill-line"><b>【温柔亦同残酷】</b>N为该角色本次应获得的「颤音」数；超出5枚的部分改为你回复等量体力。</p>
      </div>`;
  }
  navTo('screen-guide');
}


