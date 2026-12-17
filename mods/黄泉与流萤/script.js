/* ============================================================
   MOD：黄泉与流萤（崩坏：星穹铁道风格）
   ------------------------------------------------------------
   黄泉：无之诏刀
     - 一空（锁定）：任意角色获得牌后，其手中同名牌化为「虚无」；
       虚无没有牌面信息，进入弃牌堆时恢复；其它角色在有非虚无手牌时不能弃置虚无。
     - 返渡（主动，出牌阶段限一次）：弃任意张虚无，获得等量「残梦」；
       觉醒后每次发动额外获得 1 点护甲。
     - 缭断（主动）：弃 X 枚残梦，摸 X 张牌，或向至多 X 名角色分配 X 点雷电伤害。
     - 尽染（觉醒）：累计造成 4 点雷电伤害后，将所有桃/酒移出游戏，获得 2 点护甲。
   流萤：壳中萤火
     - 完全燃烧（觉醒）：你的第一回合结束后，失去 1 点体力，获得过载、焦土，
       然后开始一个额外的回合。
     - 过载（锁定）：你对一名其他角色使用单指牌时，其须弃一张牌，否则你与ta各受 1 点火焰伤害。
     - 焦土（限定）：出牌阶段或濒死时，回复 1 点体力，然后对每个手牌数小于 2 的其他角色造成 1 点火焰伤害；
       若濒死时已发动过，可重置并立即发动一次，然后失去焦土。

   说明：MOD 脚本只在房主本机加载；朋友通过公网链接只接收武将资料，
   实际结算始终在房主端执行。
   ============================================================ */
(function () {
  'use strict';
  if (window.SGS_HUANGQUAN_MOD_LOADED) return;
  window.SGS_HUANGQUAN_MOD_LOADED = true;

  const MOD_VERSION = '1.2.4';
  const DREAM = '残梦';
  const ARMOR = '护甲';
  const VOID_NAME = '虚无';
  const JINRAN_AUDIO = '/audio/huangquan_jinran.wav';
  const JINRAN_LAYER_AUDIO = '/audio/huangquan_jinran_layer.mp3';
  const VOID_WHOOSH_AUDIO = '/audio/huangquan_void_whoosh.mp3';
  const WANQUAN_AUDIO = '/audio/liuying_wanquan.mp3';
  const JIAOTU_AUDIO = '/audio/liuying_jiaotu_explosion.mp3';
  const FAST_WHOOSH_AUDIO = '/audio/whoosh_fast.mp3';
  const YH = '黄泉';
  const LY = '流萤';

  // ------------------------------------------------------------------
  // 小工具
  // ------------------------------------------------------------------
  function playerOf(W) { return (W && W.self) || null; }
  function alive(name) { return G && G.players ? G.players.find(p => p && p.hero === name && p.alive) : null; }
  function marksOf(p, create) {
    if (!p) return {};
    if (!p.wsMarks && create) p.wsMarks = {};
    return p.wsMarks || {};
  }
  function getMark(p, key) { return Number(marksOf(p, false)[key] || 0); }
  function addMark(p, key, n) {
    if (!p || !n) return;
    const m = marksOf(p, true);
    m[key] = Math.max(0, Number(m[key] || 0) + Number(n));
    if (key === ARMOR) m[key] = Math.min(5, m[key]);
    if (m[key] <= 0) delete m[key];
  }
  function setMark(p, key, n) { if (!p) return; const m = marksOf(p, true); m[key] = Math.max(0, Number(n || 0)); if (key === ARMOR) m[key] = Math.min(5, m[key]); if (m[key] <= 0) delete m[key]; }
  function baseName(card) {
    if (!card) return '';
    if (card._isVoid && card._yhOriginal) return card._yhOriginal.name || '';
    return card.name || '';
  }
  // 同名牌：按牌名归类；【杀】【火杀】【雷杀】【冰杀】视为同名（官方规则：属性是牌面信息，不是牌名）。
  function sameNameKey(card) {
    const n = baseName(card);
    if (n === '火杀' || n === '雷杀' || n === '冰杀') return '杀';
    return n;
  }
  // 额定目标为“一名（其他）角色”的牌；AOE/无目标/目标为牌的不在此列。
  const SINGLE_TARGET_USE = new Set([
    '杀', '火杀', '雷杀', '冰杀', '决斗', '过河拆桥', '顺手牵羊', '借刀杀人',
    '火攻', '乐不思蜀', '兵粮寸断', '桃', '无中生有', '酒',
  ]);
  function isSingleTargetUse(card) {
    if (!card) return false;
    const sub = card._usedAs || card.sub || card.name || '';
    return SINGLE_TARGET_USE.has(sub);
  }
  function isVoid(card) {
    // 房主侧用 _isVoid 精确判断；朋友端只收到牌名「虚无」，用牌名兜底。
    return !!(card && (card._isVoid || card.name === VOID_NAME));
  }
  function hasSkill(p, name) { return !!(p && HEROES[p.hero] && HEROES[p.hero].skills && HEROES[p.hero].skills.includes(name)); }
  function hasNonVoidHand(p) { return !!(p && p.hand && p.hand.some(c => !isVoid(c))); }
  function canDiscardVoid(p) { return !p || p.hero === YH || !hasNonVoidHand(p); }
  // 弃牌阶段：若手里还有普通牌，虚无必须和“全部普通牌”一起选择。
  // 结算时会把普通牌先弃掉，弃完普通牌后虚无就可以合法弃置，
  // 避免「4 张虚无 + 1 张普通牌，却要弃 2 张」时无解卡死。
  function voidSelectionLegal(p, idxs) {
    if (!p || canDiscardVoid(p)) return true;
    if (!Array.isArray(idxs) || !idxs.length) return true;
    const selected = new Set(idxs.map(i => Number(i)));
    const hasVoid = idxs.some(i => p.hand[i] && isVoid(p.hand[i]));
    if (!hasVoid) return true;
    return !p.hand.some((c, i) => !isVoid(c) && !selected.has(i));
  }
  function fmtCard(c) {
    if (!c) return '';
    if (isVoid(c)) return '【虚无】' + (c.suit || '') + (c.point || '');
    return '【' + (c.name || '?') + '】';
  }
  function log(msg, cls) { try { addLog(msg, cls || 'skill'); } catch (e) { /* 忽略 */ } }
  function render() { try { renderAll(); } catch (e) { /* 忽略 */ } }
  function sleepShort(ms) { return new Promise(r => setTimeout(r, ms || 250)); }

  // ------------------------------------------------------------------
  // 虚无牌
  // ------------------------------------------------------------------
  const VOID_FIELDS = ['name', 'type', 'sub', 'suit', 'point', 'red', 'range', 'effect', 'horse'];
  function makeVoid(card) {
    if (!card || card._isVoid) return card;
    if (card.virtual) return card;
    const original = {};
    VOID_FIELDS.forEach(k => { original[k] = card[k]; });
    card._yhOriginal = original;
    card._isVoid = true;
    card.name = VOID_NAME;
    card.type = '';
    card.sub = '';
    card.range = undefined;
    card.effect = undefined;
    card.horse = undefined;
    // 花色、点数保留（规则要求保留）
    return card;
  }
  function restoreVoid(card) {
    if (!card || !card._isVoid || !card._yhOriginal) return card;
    Object.keys(card._yhOriginal).forEach(k => { card[k] = card._yhOriginal[k]; });
    delete card._yhOriginal;
    delete card._isVoid;
    return card;
  }
  function restoreAllVoid() {
    if (!G || !G.players) return;
    const owners = new Set();
    for (const p of G.players) {
      ['hand', 'equip', 'judgeArea', 'stars'].forEach(zone => {
        if (Array.isArray(p[zone])) p[zone].forEach(c => {
          if (c && c._isVoid) owners.add(playerSeat(p));
          restoreVoid(c);
        });
      });
    }
    owners.forEach(playVoidWhooshForSeat);
  }
  function scanVoid() {
    if (typeof isOnlineGuest === 'function' && isOnlineGuest()) return;
    if (!G || !G.players || !G.players.length) return;
    const yh = alive(YH);
    if (!yh) {
      // 黄泉不在场：把残留的虚无恢复，避免失效技能永久污染牌
      let any = false;
      for (const p of G.players) {
        ['hand', 'equip', 'judgeArea', 'stars'].forEach(zone => {
          if (Array.isArray(p[zone])) for (const c of p[zone]) if (c._isVoid) any = true;
        });
      }
      if (any) restoreAllVoid();
      return;
    }
    for (const p of G.players) {
      if (!p || !Array.isArray(p.hand)) continue;
      if (!(p._yhSeen instanceof Set)) {
        // 首次扫描（含开局发牌）：记录为已处理，不追溯。官方规则：因获得牌发动的技能
        // 不考虑分发起始手牌导致的获得牌。
        p._yhSeen = new Set(p.hand.map(c => c && c.id));
        continue;
      }
      const newly = p.hand.filter(c => c && !p._yhSeen.has(c.id));
      if (newly.length) {
        // “任意角色获得牌后，其手中的同名牌转化为虚无”：
        // 只要发生一次获得牌（即使获得的是虚无牌），就检查整手牌，
        // 把所有同名组（≥2 张）全部转化，不要求与本次获得的牌同名，也不保留正常牌。
        const groups = new Map();
        for (const c of p.hand) {
          if (!c || c._isVoid || c.virtual) continue;
          const key = sameNameKey(c);
          if (!key) continue;
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key).push(c);
        }
        let transformed = false;
        for (const list of groups.values()) {
          if (list.length >= 2) {
            list.forEach(c => {
              if (c && !c._isVoid) transformed = true;
              makeVoid(c);
              if (c && c._isVoid) c._yhOwnerSeat = playerSeat(p);
            });
          }
        }
        if (transformed) playVoidWhooshForSeat(playerSeat(p));
      }
      for (const c of p.hand) if (c && c._isVoid) c._yhOwnerSeat = playerSeat(p);
      p._yhSeen = new Set(p.hand.map(c => c && c.id));
    }
  }

  // ------------------------------------------------------------------
  // 黄泉：第一轮结束后体力上限变为 2
  // ------------------------------------------------------------------
  function hpTick() {
    if (typeof isOnlineGuest === 'function' && isOnlineGuest()) return;
    if (!G || !G.players || !G.players.length || G.gameOver) return;
    const p = G.players.find(x => x && x.hero === YH && x.alive);
    if (!p || p.yhHpSet) return;
    const n = Number(G.players.length) || 2;
    // turnNo 在每名角色回合开始时 +1；第一轮所有角色各行动一次后，turnNo 会大于人数
    if (Number(G.turnNo || 0) <= n) return;
    p.yhHpSet = true;
    p.maxHp = 2;
    p.hp = Math.min(p.hp, 2);
    log('黄泉·无之诏刀：第一轮结束，体力上限变为 2。', 'sys');
    render();
  }

  // ------------------------------------------------------------------
  // 黄泉：残梦、护甲、返渡、缭断、尽染
  // ------------------------------------------------------------------
  function isTaoOrJiu(card) {
    const n = baseName(card);
    return n === '桃' || n === '酒';
  }
  function removeTaoJiuFromGame() {
    let count = 0;
    const prune = (arr) => {
      if (!Array.isArray(arr)) return arr;
      const kept = [];
      for (const c of arr) {
        if (isTaoOrJiu(c)) { count++; restoreVoid(c); }
        else kept.push(c);
      }
      return kept;
    };
    G.deck = prune(G.deck || []);
    G.discard = prune(G.discard || []);
    for (const p of G.players) {
      p.hand = prune(p.hand || []);
      p.equip = prune(p.equip || []);
      p.judgeArea = prune(p.judgeArea || []);
      p.stars = prune(p.stars || []);
    }
    log('尽染：将牌堆、弃牌堆、场上与所有角色手中的【桃】【酒】移出游戏（共 ' + count + ' 张）。', 'hl');
    return count;
  }
  async function triggerJinran(p) {
    if (!p || p.yhJinran) return;
    p.yhJinran = true;
    // 尽染发动时立即切换到黑红视觉，并持续到本局结束
    try { document.body.classList.add('yh-jinran'); } catch (e) { /* 忽略 */ }
    showFx('yh', '尽染', '无之诏刀 · 尽染');
    log('黄泉·尽染：累计造成 4 点雷电伤害，觉醒！', 'skill');
    await sleepShort(350);
    removeTaoJiuFromGame();
    addMark(p, ARMOR, 2);
    log('尽染：黄泉获得 2 点护甲值。', 'skill');
    render();
    await sleepShort(500);
  }

  async function modalPickVoid(p) {
    const cards = p.hand.filter(isVoid);
    if (!cards.length) return [];
    return new Promise(resolve => {
      let settled = false;
      const finish = (v) => { if (!settled) { settled = true; resolve(v); } };
      openModal({
        title: '返渡',
        subtitle: '选择任意张「虚无」弃置，获得等量「残梦」',
        wide: true,
        body: `<div class="dim" style="margin-bottom:8px">当前手牌：${p.hand.length} 张，其中虚无 ${cards.length} 张。</div>
          <div class="modal-scroll"><div class="choose-grid" id="yhVoidPick">
          ${cards.map((c, i) => `<div class="choose-card" data-i="${i}">
            <div class="cc-name">${esc(VOID_NAME)}</div>
            <div class="cc-meta">${esc(c.suit || '')}${esc(c.point || '')} · 已无牌面</div>
          </div>`).join('')}</div></div>
          <div class="dim" id="yhVoidCount" style="margin-top:8px">已选 0 张</div>`,
        build: (content, close) => {
          const sel = new Set();
          const grid = content.querySelector('#yhVoidPick');
          const countEl = content.querySelector('#yhVoidCount');
          const actions = content.querySelector('.modal-actions');
          const update = () => {
            grid.querySelectorAll('.choose-card').forEach(el => el.classList.toggle('on', sel.has(Number(el.dataset.i))));
            countEl.textContent = `已选 ${sel.size} 张`;
            ok.disabled = sel.size === 0;
          };
          grid.querySelectorAll('.choose-card').forEach(el => {
            el.onclick = () => {
              const i = Number(el.dataset.i);
              if (sel.has(i)) sel.delete(i); else sel.add(i);
              sound('click'); update();
            };
          });
          const cancel = document.createElement('button');
          cancel.className = 'btn ghost'; cancel.textContent = '取消';
          cancel.onclick = () => { finish([]); close(null); };
          const ok = document.createElement('button');
          ok.className = 'btn primary'; ok.textContent = '弃置并充能'; ok.disabled = true;
          ok.onclick = () => { finish([...sel].map(i => cards[i])); close(null); };
          actions.appendChild(cancel); actions.appendChild(ok);
          update();
        },
      }).then(v => { if (!settled) finish([]); });
    });
  }

  async function skillFandu(W) {
    const p = playerOf(W);
    if (!p || !p.alive) return;
    if (p.flags && p.flags.yhFanduUsed) { toast('返渡本回合已经发动过了', true); return; }
    const hasVoid = p.hand.some(isVoid);
    if (!hasVoid) { toast('手里没有「虚无」牌', true); return; }
    const picked = await modalPickVoid(p);
    if (!picked || !picked.length) return;
    if (p.flags) p.flags.yhFanduUsed = true;
    playVoidWhooshForSeat(playerSeat(p));
    let n = 0;
    for (const card of picked) {
      const idx = p.hand.indexOf(card);
      if (idx < 0) continue;
      p.hand.splice(idx, 1);
      discardCards([card]);
      n++;
    }
    addMark(p, DREAM, n);
    if (p.yhJinran) addMark(p, ARMOR, 1);
    showFx('yh', '返渡', '返渡 · 残梦 +' + n);
    log(`黄泉·返渡：弃置 ${n} 张虚无，获得 ${n} 枚「残梦」${p.yhJinran ? '，并获得 1 点护甲' : ''}。`, 'skill');
    render();
    await sleepShort(350);
  }

  function modalNumber(title, subtitle, min, max, initial) {
    return new Promise(resolve => {
      let settled = false;
      const finish = v => { if (!settled) { settled = true; resolve(v); } };
      openModal({
        title, subtitle,
        body: `<div style="padding:8px 0 14px"><input id="yhNumInput" type="number" min="${min}" max="${max}" value="${initial || min}"
          style="width:140px;padding:8px 10px;border-radius:8px;border:1px solid rgba(201,162,77,.4);background:rgba(0,0,0,.3);color:var(--paper);font-size:18px;text-align:center"></div>`,
        build: (content, close) => {
          const input = content.querySelector('#yhNumInput');
          const actions = content.querySelector('.modal-actions');
          const ok = document.createElement('button');
          ok.className = 'btn primary'; ok.textContent = '确定';
          ok.onclick = () => {
            let v = Math.floor(Number(input.value));
            if (!Number.isFinite(v)) v = min;
            v = Math.max(min, Math.min(max, v));
            finish(v); close(null);
          };
          const cancel = document.createElement('button');
          cancel.className = 'btn ghost'; cancel.textContent = '取消';
          cancel.onclick = () => { finish(null); close(null); };
          actions.appendChild(cancel); actions.appendChild(ok);
          setTimeout(() => { try { input.focus(); input.select(); } catch (e) { } }, 30);
        },
      }).then(v => { if (!settled) finish(null); });
    });
  }

  async function modalDamageAllocation(p, x) {
    // 原文是“选择至多X名角色”，没有“其他”，所以自己也可以被分配伤害；
    // 默认把其他角色放在前面，避免一打开就默认打自己。
    const targets = G.players.filter(o => o && o.alive && o !== p)
      .concat(G.players.filter(o => o && o.alive && o === p));
    if (!targets.length) return [];
    return new Promise(resolve => {
      let settled = false;
      const finish = v => { if (!settled) { settled = true; resolve(v); } };
      const first = Math.min(targets.length, x);
      const init = targets.map((o, i) => i === 0 ? x - (first - 1) : (i < first ? 1 : 0));
      openModal({
        title: '缭断',
        subtitle: `分配 ${x} 点雷电伤害（选择至多 ${x} 名角色，每名至少 1 点）`,
        wide: true,
        body: `<div class="dim" style="margin-bottom:8px">勾选角色并填写伤害；合计必须为 ${x}。</div>
          <div class="modal-scroll"><div class="yh-alloc">
          ${targets.map((o, i) => `<label class="yh-alloc-row" data-i="${i}">
            <input type="checkbox" class="yh-alloc-check" ${init[i] > 0 ? 'checked' : ''}>
            <span class="yh-alloc-name">${esc(o.name)} · ${esc(o.hero)} <small>手牌 ${o.hand.length}</small></span>
            <input type="number" class="yh-alloc-num" min="0" max="${x}" value="${init[i]}" ${init[i] > 0 ? '' : 'disabled'}>
          </label>`).join('')}</div></div>
          <div class="dim" id="yhAllocTotal" style="margin-top:8px">合计：${x} / ${x}</div>`,
        build: (content, close) => {
          const rows = [...content.querySelectorAll('.yh-alloc-row')];
          const totalEl = content.querySelector('#yhAllocTotal');
          const actions = content.querySelector('.modal-actions');
          const read = () => {
            let total = 0, count = 0;
            const result = [];
            rows.forEach((row, i) => {
              const check = row.querySelector('.yh-alloc-check');
              const num = row.querySelector('.yh-alloc-num');
              num.disabled = !check.checked;
              if (!check.checked) { num.value = 0; return; }
              let v = Math.floor(Number(num.value) || 0);
              if (v < 1) { v = 1; num.value = 1; }
              total += v; count++;
              result.push({ target: targets[i], amount: v });
            });
            totalEl.textContent = `合计：${total} / ${x}（目标 ${count} 名）`;
            totalEl.style.color = total === x && count > 0 && count <= x ? '#9fc8aa' : '#e09090';
            ok.disabled = !(total === x && count > 0 && count <= x);
            return result;
          };
          rows.forEach(row => {
            row.querySelector('.yh-alloc-check').onchange = () => { read(); };
            row.querySelector('.yh-alloc-num').oninput = () => { read(); };
          });
          const cancel = document.createElement('button');
          cancel.className = 'btn ghost'; cancel.textContent = '取消';
          cancel.onclick = () => { finish(null); close(null); };
          const ok = document.createElement('button');
          ok.className = 'btn primary'; ok.textContent = '造成伤害'; ok.disabled = false;
          ok.onclick = () => { const r = read(); if (ok.disabled) return; finish(r); close(null); };
          actions.appendChild(cancel); actions.appendChild(ok);
          read();
        },
      }).then(v => { if (!settled) finish(null); });
    });
  }

  async function skillLiaoduan(W) {
    const p = playerOf(W);
    if (!p || !p.alive) return;
    const marks = getMark(p, DREAM);
    if (marks < 1) { toast('没有「残梦」可以弃置', true); return; }
    const x = await modalNumber('缭断', `弃置多少枚「残梦」？（当前 ${marks}）`, 1, marks, 1);
    if (!x) return;
    const mode = await openModal({
      title: '缭断',
      subtitle: `弃置 ${x} 枚残梦`,
      body: '<p>选择缭断的结算方式：</p>',
      buttons: [
        { text: `摸 ${x} 张牌`, value: 'draw', cls: 'primary' },
        { text: `分配 ${x} 点雷电伤害`, value: 'damage' },
      ],
    });
    if (!mode) return;
    if (mode === 'draw') {
      addMark(p, DREAM, -x);
      const cards = drawCards(x);
      p.hand.push(...cards);
      showFx('yh', '缭断', '缭断 · 摸牌');
      log(`黄泉·缭断：弃置 ${x} 枚残梦，摸 ${cards.length} 张牌。`, 'skill');
      render();
      await sleepShort(350);
      return;
    }
    const alloc = await modalDamageAllocation(p, x);
    if (!alloc || !alloc.length) return;
    addMark(p, DREAM, -x);
    showFx('yh', '缭断', '缭断 · 雷罚');
    log(`黄泉·缭断：弃置 ${x} 枚残梦，对 ${alloc.length} 名角色分配 ${x} 点雷电伤害。`, 'skill');
    render();
    await sleepShort(300);
    for (const item of alloc) {
      if (G.quit || G.gameOver) break;
      if (!item.target || !item.target.alive) continue;
      await dealDamage(p, item.target, item.amount, null, { damageType: 'thunder' });
      await sleepShort(250);
    }
    render();
  }

  async function skillJinran(W) {
    const p = playerOf(W);
    const ctx = (W && W.ctx) || {};
    if (!p || !p.alive || !ctx.source || ctx.source !== p) return;
    if (ctx.damageType !== 'thunder') return;
    p.yhThunder = Number(p.yhThunder || 0) + Number(ctx.amount || 0);
    log(`黄泉·尽染：累计造成雷电伤害 ${p.yhThunder}/4。`, 'sys');
    if (p.yhThunder >= 4 && !p.yhJinran) {
      await triggerJinran(p);
    }
  }

  // ------------------------------------------------------------------
  // 流萤：完全燃烧、过载、焦土
  // ------------------------------------------------------------------
  async function activateJiaotu(p) {
    if (!p || !p.alive) return;
    if (p.hp < p.maxHp) {
      p.hp += 1;
      log(`流萤·焦土：回复 1 点体力（${p.hp}/${p.maxHp}）。`, 'heal');
    }
    // 火焰爆炸 LY-A3 + 极速掠过 XH-W2 同时播放
    playJiaotuSounds();
    showFx('ly', '焦土', '焦土 · 萤火');
    render();
    // 卡点：火焰爆炸播放 2.3 秒后再触发扣血动画
    await sleepShort(2300);
    if (G.quit || G.gameOver) return;
    const targets = G.players.filter(o => o && o !== p && o.alive && o.hand.length < 2);
    for (const o of targets) {
      if (G.quit || G.gameOver) break;
      log(`焦土：对 ${o.name} 造成 1 点火焰伤害。`, 'skill');
      await dealDamage(p, o, 1, null, { damageType: 'fire' });
      await sleepShort(180);
    }
    if (!targets.length) log('焦土：没有手牌数小于2的其他角色。', 'sys');
    render();
  }

  async function skillJiaotu(W) {
    const p = playerOf(W);
    if (!p || !p.alive) return;
    if (p.jiaotuUsed) { toast('限定技「焦土」已经发动过了', true); return; }
    p.jiaotuUsed = true;
    await activateJiaotu(p);
  }

  async function skillJiaotuDying(W) {
    const p = playerOf(W);
    if (!p || p.hp > 0 || !hasSkill(p, '焦土')) return;
    if (!p.jiaotuUsed) {
      p.jiaotuUsed = true;
      log('流萤在濒死状态发动限定技「焦土」。', 'skill');
      await activateJiaotu(p);
      return;
    }
    if (!p.jiaotuReset) {
      p.jiaotuReset = true;
      p.jiaotuUsed = false;
      log('流萤·焦土：限定技已发动过，重置并立即再发动一次。', 'skill');
      await activateJiaotu(p);
      removeSkill(p, '焦土');
      log('流萤失去了「焦土」。', 'sys');
    }
  }

  function resetLiuyingDynamic(p) {
    if (!p) return;
    p.liuyingWanquan = false;
    p.jiaotuUsed = false;
    p.jiaotuReset = false;
    removeSkill(p, '过载');
    removeSkill(p, '焦土');
  }

  async function skillWanquan(W) {
    const p = playerOf(W);
    if (!p || !p.alive || p.liuyingWanquan) return;
    p.liuyingWanquan = true;
    playWanquanSound();
    log('流萤·完全燃烧：第一回合结束，失去 1 点体力，获得【过载】和【焦土】，并获得一个额外回合。', 'skill');
    showFx('ly', '完全燃烧', '完全燃烧');
    addDynamicSkill(p.hero, {
      name: '过载', desc: '锁定技，你对一名其他角色使用单指牌时，该角色须弃置一张牌；若无法弃置，则视为你对自己与该角色各造成1点火焰伤害。AOE牌不触发。', kind: '锁定',
    }, {});
    addDynamicSkill(p.hero, {
      name: '焦土', desc: '限定技，出牌阶段或你处于濒死状态时，你可以回复1点体力，然后对所有当前手牌数小于2的其他角色各造成1点火焰伤害。若你处于濒死状态时限定技已发动过，你可以重置并立即发动一次此技能，然后失去【焦土】。', kind: '主动',
    }, {
      active: skillJiaotu,
      dying: skillJiaotuDying,
    });
    await loseHp(p, 1, '完全燃烧');
    if (p.alive && !G.gameOver && !G.quit) {
      // 第一回合结束后，再获得一个额外回合（引擎在 finishTurn 中消费）。
      if (G.pendingExtraTurn === null || G.pendingExtraTurn === undefined) {
        G.pendingExtraTurn = G.players.indexOf(p);
      }
      log('流萤·完全燃烧：本回合结束后，流萤开始一个额外的回合。', 'skill');
    }
    render();
  }

  function discardableCards(target) {
    const list = [];
    if (target.hand) for (const c of target.hand) if (!isVoid(c) || canDiscardVoid(target)) list.push({ zone: 'hand', card: c });
    if (target.equip) for (const c of target.equip) list.push({ zone: 'equip', card: c });
    if (!list.length && target.judgeArea) for (const c of target.judgeArea) list.push({ zone: 'judge', card: c });
    return list;
  }

  // 过载：由使用者选择弃置哪张牌（不再随机）。
  // 朋友端通过 zone 请求弹窗选择，房主/单机端直接开窗，AI 仍自动选择。
  async function chooseOverdriveDiscard(target) {
    const list = discardableCards(target);
    if (!list.length) return null;
    const zoneName = (z) => z === 'hand' ? '手牌' : z === 'equip' ? '装备区' : '判定区';
    const cardMeta = (x) => `${zoneName(x.zone)} · ${x.card.suit || ''}${x.card.point || ''}`;
    if (target.control === 'remote') {
      const entries = list.map((x, i) => ({
        idx: i, zone: x.zone, label: x.card.name || '牌', meta: cardMeta(x), group: 'self',
      }));
      const res = await requestRemote('zone', {
        title: '过载',
        subtitle: `${target.name} 选择弃置一张牌`,
        entries,
        hint: '过载：请选择要弃置的一张牌。',
        noCancel: true,
      }, target.seat);
      if (!res || !res.value || res.value.value == null) return null;
      return list[Number(res.value.value)] || null;
    }
    if (target.control !== 'local' && !target.isHuman) {
      return list[Math.floor(Math.random() * list.length)] || null;
    }
    return await new Promise(resolve => {
      openModal({
        title: '过载',
        subtitle: `${target.name} 选择弃置一张牌`,
        wide: true,
        closable: false,
        body: `<div class="dim" style="margin-bottom:8px">选择一张牌弃置；手牌与装备区均可选择。</div>
          <div class="modal-scroll"><div class="choose-grid" id="odGrid">${list.map((x, i) =>
            `<div class="choose-card" data-i="${i}"><div class="cc-name">${esc(x.card.name || '牌')}</div>
             <div class="cc-meta">${esc(cardMeta(x))}</div></div>`).join('')}</div></div>`,
        build: (content, close) => {
          content.querySelectorAll('#odGrid .choose-card').forEach(el => {
            el.onclick = () => { try { sound('click'); } catch (e) { /* 忽略 */ } close(list[Number(el.dataset.i)]); };
          });
        },
      }).then(resolve);
    });
  }

  async function overdriveBeforeResolve(source, card, target) {
    if (typeof isOnlineGuest === 'function' && isOnlineGuest()) return;
    const p = source;
    if (!p || !p.alive || !hasSkill(p, '过载')) return;
    if (!target || target === p || !target.alive) return;
    // “对一名其他角色使用牌”只包括额定单目标牌；AOE（南蛮/万箭/桃园/五谷）不触发。
    if (!isSingleTargetUse(card)) return;
    const choices = discardableCards(target);
    if (choices.length) {
      const pick = await chooseOverdriveDiscard(target);
      if (!pick) return;
      if (pick.zone === 'hand') {
        const idx = target.hand.indexOf(pick.card);
        if (idx >= 0) target.hand.splice(idx, 1);
      } else if (pick.zone === 'equip') {
        const idx = target.equip.indexOf(pick.card);
        if (idx >= 0) target.equip.splice(idx, 1);
      } else if (pick.zone === 'judge') {
        const idx = target.judgeArea.indexOf(pick.card);
        if (idx >= 0) target.judgeArea.splice(idx, 1);
      }
      discardCards([pick.card]);
      log(`流萤·过载：${target.name} 弃置 ${fmtCard(pick.card)}。`, 'skill');
      showFx('ly', '过载', '过载');
      try { sound('skill'); } catch (e) { /* 忽略 */ }
      render();
      await sleepShort(220);
      return;
    }
    log(`流萤·过载：${target.name} 无法弃牌，双方各受到 1 点火焰伤害。`, 'skill');
    showFx('ly', '过载', '过载 · 燃烧');
    try { sound('hit'); } catch (e) { /* 忽略 */ }
    await dealDamage(p, p, 1, null, { damageType: 'fire' });
    if (target.alive) await dealDamage(p, target, 1, null, { damageType: 'fire' });
    render();
  }

  // ------------------------------------------------------------------
  // 技能注册
  // ------------------------------------------------------------------
  const YH_DEF = {
    name: YH, title: '无之诏刀', kingdom: '崩', gender: 'female', hp: 4, portrait: '泉',
    skills: [
      { name: '一空', desc: '锁定技，任意角色获得牌后，其手中的同名牌转化为除花色、点数外无牌面信息的「虚无」牌。其它角色持有除「虚无」外手牌时不能弃置「虚无」。进入弃牌堆时，「虚无」恢复原本牌面信息。', kind: '锁定', blocks: [] },
      { name: '返渡', desc: '出牌阶段限一次，你可以将任意张「虚无」弃置，然后获得等量「残梦」充能。觉醒后每次发动额外获得1点护甲。', kind: '主动', blocks: [] },
      { name: '缭断', desc: '出牌阶段，你可以弃置X个「残梦」，然后摸X张牌，或选择至多X名角色，对这些角色分配X点雷电伤害。', kind: '主动', blocks: [] },
      { name: '尽染', desc: '觉醒技，你累计造成4点雷电伤害后，将牌堆、弃牌堆、场上、所有角色手中的「桃」「酒」移出游戏，你获得2点护甲值。之后你每次使用「返渡」时，获得1点护甲值。', kind: '觉醒', blocks: [] },
    ],
  };
  const LY_DEF = {
    name: LY, title: '壳中萤火', kingdom: '崩', gender: 'female', hp: 4, portrait: '萤',
    skills: [
      { name: '完全燃烧', desc: '觉醒技，你的第一回合结束后，你失去1点体力并获得【过载】和【焦土】，然后你开始一个额外的回合。', kind: '觉醒', blocks: [] },
    ],
  };

  function updateSaved(name) {
    try {
      const def = CUSTOM_HEROES[name];
      if (!def) return;
      const pub = wsPublicHero(def);
      const i = WS_SAVED.findIndex(x => x.name === name);
      if (i >= 0) WS_SAVED[i] = pub; else WS_SAVED.push(pub);
      if (typeof wsPersistSaved === 'function') { /* 不把 MOD 武将写入玩家本地存档 */ }
    } catch (e) { console.warn('[MOD] 更新武将资料失败', e); }
  }

  function registerNative(def, handlers) {
    wsRegisterHero(def);
    const custom = CUSTOM_HEROES[def.name];
    if (!custom) return;
    for (const sk of custom.skills) {
      if (handlers[sk.name]) sk.handlers = handlers[sk.name];
    }
    updateSaved(def.name);
  }

  function addDynamicSkill(heroName, skillDef, handlers) {
    const def = CUSTOM_HEROES[heroName];
    if (!def) return;
    if (def.skills.some(s => s.name === skillDef.name)) return;
    const skill = {
      name: skillDef.name, desc: skillDef.desc || '', kind: skillDef.kind || '触发',
      oncePerTurn: !!skillDef.oncePerTurn, convert: null, blocks: [], handlers: handlers || {},
    };
    def.skills.push(skill);
    if (HEROES[heroName] && Array.isArray(HEROES[heroName].skills)) HEROES[heroName].skills.push(skill.name);
    CUSTOM_SKILL_MAP[skill.name] = { hero: heroName, skill };
    SKILL_DESC[skill.name] = skill.desc;
    if (skill.kind === '主动') ACTIVE_SKILLS.add(skill.name);
    updateSaved(heroName);
    broadcastModHeroSkills(heroName);
    render();
  }

  function removeSkill(p, name) {
    if (!p) return;
    const heroName = p.hero;
    const def = CUSTOM_HEROES[heroName];
    if (!def) return;
    def.skills = def.skills.filter(s => s.name !== name);
    if (HEROES[heroName] && Array.isArray(HEROES[heroName].skills)) {
      HEROES[heroName].skills = HEROES[heroName].skills.filter(s => s !== name);
    }
    ACTIVE_SKILLS.delete(name);
    delete CUSTOM_SKILL_MAP[name];
    updateSaved(heroName);
    broadcastModHeroSkills(heroName);
    render();
  }

  // ------------------------------------------------------------------
  // 联机：MOD 资料 / 技能 / 特效同步
  // ------------------------------------------------------------------
  const MOD_HERO_NAMES = [YH, LY];

  function broadcastModHeroSkills(heroName) {
    if (typeof isOnlineHost !== 'function' || !isOnlineHost() || typeof sendNet !== 'function') return;
    const def = CUSTOM_HEROES[heroName];
    if (!def) return;
    try {
      sendNet({
        t: 'event', kind: 'mod_hero_sync',
        payload: {
          hero: heroName,
          skills: def.skills.map(s => ({ name: s.name, desc: s.desc || '', kind: s.kind || '触发' })),
          jinran: document.body.classList.contains('yh-jinran'),
        },
      });
    } catch (e) { /* 忽略 */ }
  }

  // 朋友端：用房主发来的技能列表刷新 MOD 武将技能。
  // 保留本地原生 handlers，只增删技能名与描述，主动技由房主结算。
  function applyGuestHeroSkills(payload) {
    if (typeof isOnlineGuest !== 'function' || !isOnlineGuest()) return;
    if (!payload || !payload.hero) return;
    const heroName = payload.hero;
    if (!MOD_HERO_NAMES.includes(heroName)) return;
    const def = CUSTOM_HEROES[heroName];
    if (!def) return;
    const wanted = Array.isArray(payload.skills) ? payload.skills : [];
    const wantedNames = wanted.map(s => s.name).filter(Boolean);
    // 更新/新增
    for (const item of wanted) {
      if (!item || !item.name) continue;
      let sk = (def.skills || []).find(s => s.name === item.name);
      if (!sk) {
        sk = {
          name: item.name, desc: item.desc || '', kind: item.kind || '触发',
          oncePerTurn: false, convert: null, blocks: [],
          // 朋友端只需通过可用性检查；真正发动会由 startSkill 的客机分支交给房主结算
          handlers: item.kind === '主动' ? { active: async () => {} } : {},
        };
        def.skills.push(sk);
      } else {
        sk.desc = item.desc || sk.desc || '';
        sk.kind = item.kind || sk.kind || '触发';
      }
      if (HEROES[heroName] && !HEROES[heroName].skills.includes(item.name)) {
        HEROES[heroName].skills.push(item.name);
      }
      CUSTOM_SKILL_MAP[item.name] = { hero: heroName, skill: sk };
      SKILL_DESC[item.name] = sk.desc;
      if (sk.kind === '主动') ACTIVE_SKILLS.add(item.name);
      else ACTIVE_SKILLS.delete(item.name);
    }
    // 删除房主端已经不存在的动态技能
    def.skills = def.skills.filter(s => wantedNames.includes(s.name));
    if (HEROES[heroName] && Array.isArray(HEROES[heroName].skills)) {
      HEROES[heroName].skills = HEROES[heroName].skills.filter(s => wantedNames.includes(s));
    }
    for (const s of Object.keys(CUSTOM_SKILL_MAP)) {
      if (CUSTOM_SKILL_MAP[s] && CUSTOM_SKILL_MAP[s].hero === heroName && !wantedNames.includes(s)) {
        delete CUSTOM_SKILL_MAP[s];
        ACTIVE_SKILLS.delete(s);
      }
    }
    if (payload.jinran) {
      try { document.body.classList.add('yh-jinran'); } catch (e) { /* 忽略 */ }
    }
    render();
  }

  function applyGuestFx(payload) {
    if (!payload) return;
    if (payload.jinran) {
      try { document.body.classList.add('yh-jinran'); } catch (e) { /* 忽略 */ }
    }
    showFx(payload.kind === 'ly' ? 'ly' : 'yh', payload.label || '', payload.sub || '');
  }

  function decorateHostMessage(msg) {
    if (!msg || typeof isOnlineHost !== 'function' || !isOnlineHost()) return msg;
    if (['welcome', 'start', 'lobby', 'draft_offer'].includes(msg.t)) {
      msg.modJinran = document.body.classList.contains('yh-jinran');
    }
    return msg;
  }

  function installGuestNetHooks() {
    // 离开联机时清掉觉醒视觉状态，避免主页/大厅残留红黑虚空主题
    const origLeaveOnline = window.leaveOnline;
    if (typeof origLeaveOnline === 'function') {
      window.leaveOnline = function () {
        try { document.body.classList.remove('yh-jinran'); } catch (e) { /* 忽略 */ }
        return origLeaveOnline.apply(this, arguments);
      };
    }
    // 房主发消息时附带 MOD 觉醒视觉状态
    const origSendNet = window.sendNet;
    if (typeof origSendNet === 'function') {
      window.sendNet = function (msg) {
        try { decorateHostMessage(msg); } catch (e) { /* 忽略 */ }
        return origSendNet.apply(this, arguments);
      };
    }
    const origSendNetTo = window.sendNetTo;
    if (typeof origSendNetTo === 'function') {
      window.sendNetTo = function (seat, msg) {
        try { decorateHostMessage(msg); } catch (e) { /* 忽略 */ }
        return origSendNetTo.apply(this, arguments);
      };
    }
    // 朋友端拦截 MOD 事件（自定义武将同步、技能特效）
    const origGuestMsg = window.handleGuestMessage;
    if (typeof origGuestMsg === 'function') {
      window.handleGuestMessage = function (msg) {
        if (msg && typeof msg === 'object') {
          if (msg.modJinran !== undefined) {
            try { document.body.classList.toggle('yh-jinran', !!msg.modJinran); } catch (e) { /* 忽略 */ }
          }
          if (msg.t === 'event' && msg.kind === 'mod_fx') {
            applyGuestFx(msg.payload || {});
            return;
          }
          if (msg.t === 'event' && msg.kind === 'mod_hero_sync') {
            applyGuestHeroSkills(msg.payload || {});
            return;
          }
          if (msg.t === 'start') {
            try { document.body.classList.remove('yh-jinran'); } catch (e) { /* 忽略 */ }
          }
        }
        return origGuestMsg.apply(this, arguments);
      };
    }
    // 房主同步武将时不要把 MOD 原武将重新注册成空积木
    const origSync = window.wsSyncedRegister;
    if (typeof origSync === 'function') {
      window.wsSyncedRegister = function (pubList) {
        try {
          const pubs = Array.isArray(pubList) ? pubList : [];
          const rest = [];
          for (const pub of pubs) {
            if (!pub || !pub.name) continue;
            if (MOD_HERO_NAMES.includes(pub.name)) {
              if (typeof isOnlineGuest === 'function' && isOnlineGuest()) {
                applyGuestHeroSkills({ hero: pub.name, skills: pub.skills || [] });
              }
            } else {
              rest.push(pub);
            }
          }
          return origSync.call(this, rest);
        } catch (e) {
          console.warn('[MOD] 同步武将处理失败', e);
          return origSync.apply(this, arguments);
        }
      };
    }
  }

  // ------------------------------------------------------------------
  // 引擎 hook
  // ------------------------------------------------------------------
  function installHooks() {
    if (window.SGS_HUANGQUAN_HOOKS) return;
    window.SGS_HUANGQUAN_HOOKS = true;
    installGuestNetHooks();

    const origRender = window.renderAll;
    if (typeof origRender === 'function') {
      window.renderAll = function () {
        try { scanVoid(); } catch (e) { console.warn('[MOD] 一空扫描失败', e); }
        try { hpTick(); } catch (e) { console.warn('[MOD] 黄泉体力检查失败', e); }
        return origRender.apply(this, arguments);
      };
    }

    const origDiscardCards = window.discardCards;
    if (typeof origDiscardCards === 'function') {
      window.discardCards = function (cards) {
        try {
          if (Array.isArray(cards)) {
            const owners = voidOwnerSeats(cards);
            owners.forEach(playVoidWhooshForSeat);
          }
        } catch (e) { /* 忽略 */ }
        if (Array.isArray(cards)) cards.forEach(restoreVoid);
        return origDiscardCards.apply(this, arguments);
      };
    }
    const origFinalize = window.finalizeUsedCard;
    if (typeof origFinalize === 'function') {
      window.finalizeUsedCard = function (card) {
        restoreVoid(card);
        return origFinalize.apply(this, arguments);
      };
    }

    const origConfirm = window.confirmDiscard;
    if (typeof origConfirm === 'function') {
      window.confirmDiscard = function () {
        try {
          const p = G && G.players ? G.players[0] : null;
          if (p && !canDiscardVoid(p)) {
            const idxs = Array.isArray(G.selectedDiscardIdxs) ? G.selectedDiscardIdxs : [];
            if (idxs.some(i => p.hand[i] && isVoid(p.hand[i])) && !voidSelectionLegal(p, idxs)) {
              toast('一空：请先选中全部普通手牌，再弃置「虚无」', true);
              return;
            }
          }
        } catch (e) { /* 忽略 */ }
        return origConfirm.apply(this, arguments);
      };
    }
    const origGuestDiscard = window.guestSendDiscardAction;
    if (typeof origGuestDiscard === 'function') {
      window.guestSendDiscardAction = function () {
        try {
          const p = G && G.players ? G.players[0] : null;
          if (p && !canDiscardVoid(p)) {
            const idxs = Array.isArray(G.selectedDiscardIdxs) ? G.selectedDiscardIdxs : [];
            if (idxs.some(i => p.hand[i] && isVoid(p.hand[i])) && !voidSelectionLegal(p, idxs)) {
              toast('一空：请先选中全部普通手牌，再弃置「虚无」', true);
              return;
            }
          }
        } catch (e) { /* 忽略 */ }
        return origGuestDiscard.apply(this, arguments);
      };
    }
    const origHint = window.updateHintAndButtons;
    if (typeof origHint === 'function') {
      window.updateHintAndButtons = function () {
        const ret = origHint.apply(this, arguments);
        try {
          const p = G && G.players ? G.players[0] : null;
          if (G.isDiscarding && p && !canDiscardVoid(p) && hasNonVoidHand(p) && p.hand.some(isVoid)) {
            const hint = $('actionHintBar');
            if (hint && !hint.querySelector('.yh-discard-rule')) {
              hint.insertAdjacentHTML('beforeend',
                '<span class="hint-sub yh-discard-rule" style="display:block;color:#e0b76c;margin-top:4px">'
                + '一空：需先选中全部普通手牌；弃掉普通牌后，「虚无」才可弃置</span>');
            }
          }
        } catch (e) { /* 忽略 */ }
        return ret;
      };
    }

    // 虚无牌没有牌面信息，不能作为牌使用（弃牌阶段仍可被选择/被返渡批量弃置）
    const origSelectCard = window.onSelectCard;
    if (typeof origSelectCard === 'function') {
      window.onSelectCard = function (idx) {
        try {
          if (!G.isDiscarding) {
            const p = G.players && G.players[0];
            const c = p && p.hand && p.hand[idx];
            if (c && isVoid(c)) {
              toast('「虚无」没有牌面信息，不能打出', true);
              return;
            }
          }
        } catch (e) { /* 忽略 */ }
        return origSelectCard.apply(this, arguments);
      };
    }

    const origRemotePlay = window.applyRemotePlayAction;
    if (typeof origRemotePlay === 'function') {
      window.applyRemotePlayAction = function (p, action) {
        try {
          const id = action && action.cardId;
          if (p && p.hand && id != null) {
            const c = p.hand.find(x => x.id === id);
            if (c && isVoid(c)) { toast('「虚无」没有牌面信息，不能打出', true); return false; }
          }
        } catch (e) { /* 忽略 */ }
        return origRemotePlay.apply(this, arguments);
      };
    }

    const origRemoteDiscard = window.applyRemoteDiscard;
    if (typeof origRemoteDiscard === 'function') {
      window.applyRemoteDiscard = function (p, ids, count) {
        try {
          if (p && !canDiscardVoid(p) && Array.isArray(ids)) {
            const idxs = [];
            let missing = false;
            for (const id of ids) {
              const i = p.hand.findIndex(c => c.id === id);
              if (i < 0) { missing = true; break; }
              idxs.push(i);
            }
            if (!missing && idxs.some(i => isVoid(p.hand[i])) && !voidSelectionLegal(p, idxs)) {
              toast('一空：请先选中全部普通手牌，再弃置「虚无」', true);
              return false;
            }
          }
        } catch (e) { /* 忽略 */ }
        return origRemoteDiscard.apply(this, arguments);
      };
    }

    const origRandom = window.discardRandomFrom;
    if (typeof origRandom === 'function') {
      window.discardRandomFrom = function (player, zones) {
        zones = zones || ['hand', 'equip'];
        try {
          if (player && player.hero !== YH && hasNonVoidHand(player) && player.hand.some(isVoid)) {
            const pool = [];
            zones.forEach(z => {
              const arr = z === 'hand' ? player.hand : z === 'equip' ? player.equip : z === 'judge' ? player.judgeArea : null;
              if (!arr) return;
              arr.forEach((c, i) => {
                if (z === 'hand' && isVoid(c)) return;
                pool.push({ zone: z, index: i, card: c });
              });
            });
            if (!pool.length) return null;
            const pick = pool[Math.floor(Math.random() * pool.length)];
            if (pick.zone === 'hand') player.hand.splice(pick.index, 1);
            else if (pick.zone === 'equip') player.equip.splice(pick.index, 1);
            else player.judgeArea.splice(pick.index, 1);
            discardCards([pick.card]);
            return pick.card;
          }
        } catch (e) { /* 忽略 */ }
        return origRandom.apply(this, arguments);
      };
    }

    const origExec = window.executePlayCard;
    if (typeof origExec === 'function') {
      window.executePlayCard = async function (actor, action) {
        try {
          const p = actor || (G && G.players ? G.players[G.current] : null);
          const idx = action && action.cardIdx;
          const card = p && p.hand && Number.isInteger(idx) ? p.hand[idx] : null;
          if (card && isVoid(card)) {
            toast('「虚无」没有牌面信息，不能使用', true);
            return;
          }
        } catch (e) { /* 忽略 */ }
        return origExec.apply(this, arguments);
      };
    }

    // 过载：必须在牌结算之前触发，所以包在 resolveCard 外层。
    const origResolve = window.resolveCard;
    if (typeof origResolve === 'function') {
      window.resolveCard = async function (source, card, target, opts) {
        try { await overdriveBeforeResolve(source, card, target); } catch (e) { console.warn('[MOD] 过载触发失败', e); }
        return origResolve.apply(this, arguments);
      };
    }

    const origCardHtml = window.cardHtml;
    if (typeof origCardHtml === 'function') {
      window.cardHtml = function (card) {
        let html = origCardHtml.apply(this, arguments);
        if (card && isVoid(card)) html = String(html).replace('class="card ', 'class="card card-void ');
        return html;
      };
    }
    const origMiniCardHtml = window.miniCardHtml;
    if (typeof origMiniCardHtml === 'function') {
      window.miniCardHtml = function (card) {
        let html = origMiniCardHtml.apply(this, arguments);
        if (card && isVoid(card)) html = String(html).replace('class="mini-card ', 'class="mini-card mini-card-void ');
        return html;
      };
    }

    // 引擎在扣减体力前调用这个钩子：护甲先扣，但仍视为“受到伤害”（继续走伤害事件）。
    window.SGS_ARMOR_ABSORB = function (target, amount) {
      try {
        if (!target || !target.alive) return amount;
        const armor = getMark(target, ARMOR);
        if (armor <= 0) return amount;
        const raw = Math.max(0, Number(amount) || 0);
        const absorbed = Math.min(armor, raw);
        if (!absorbed) return amount;
        setMark(target, ARMOR, armor - absorbed);
        log(`护甲：${target.name} 的 ${absorbed} 点护甲抵消了伤害（剩余护甲 ${getMark(target, ARMOR)}）。`, 'sys');
        render();
        return Math.max(0, raw - absorbed);
      } catch (e) { /* 忽略 */ }
      return amount;
    };

    const origSkillUsability = window.skillUsability;
    if (typeof origSkillUsability === 'function') {
      window.skillUsability = function (p, s) {
        try {
          if (s === '一空' || s === '尽染' || s === '完全燃烧' || s === '过载') {
            return { can: false, reason: '' };
          }
          if (s === '返渡') {
            if (p && p.flags && p.flags.yhFanduUsed) return { can: false, reason: '本回合已发动过' };
            if (!p || !p.hand || !p.hand.some(isVoid)) return { can: false, reason: '手里没有「虚无」牌' };
          }
          if (s === '缭断' && getMark(p, DREAM) < 1) return { can: false, reason: '没有「残梦」' };
          if (s === '焦土' && p && p.jiaotuUsed) return { can: false, reason: '限定技已发动过' };
        } catch (e) { /* 忽略 */ }
        return origSkillUsability.apply(this, arguments);
      };
    }
  }

  // ------------------------------------------------------------------
  // 视觉特效
  // ------------------------------------------------------------------
  function injectCss() {
    if (document.getElementById('sgsHuangquanStyle')) return;
    const style = document.createElement('style');
    style.id = 'sgsHuangquanStyle';
    style.textContent = `
      .card-void{filter:saturate(.55) brightness(.92);border-color:rgba(168,120,255,.65)!important}
      .card-void .card-name{color:#c8a8ff!important;text-shadow:0 0 8px rgba(150,90,255,.55)}
      .mini-card-void{filter:saturate(.5) brightness(.9);border-color:rgba(168,120,255,.55)}
      /* 尽染觉醒后：黑红雷光 + 黑红闪烁的虚无牌面 */
      body.yh-jinran .card-void{
        filter:none!important;
        border-color:rgba(205,20,25,.9)!important;
        background:linear-gradient(155deg,rgba(18,0,0,.97),rgba(64,4,7,.94))!important;
        box-shadow:0 0 10px rgba(220,0,0,.55),inset 0 0 18px rgba(110,0,0,.7);
        animation:yhVoidPulse 1.15s ease-in-out infinite;
      }
      body.yh-jinran .card-void .card-name{
        color:#ff2727!important;
        text-shadow:0 0 6px #ff0000,0 0 14px rgba(150,0,0,.95),0 0 24px rgba(70,0,0,.85);
        animation:yhVoidText 1.05s steps(2,end) infinite;
      }
      body.yh-jinran .card-void .card-sub,body.yh-jinran .card-void .corner{color:#ff9a9a!important;text-shadow:0 0 6px rgba(180,0,0,.75)}
      body.yh-jinran .mini-card-void{filter:none;border-color:rgba(205,20,25,.85)!important;box-shadow:0 0 8px rgba(210,0,0,.45);animation:yhVoidPulse 1.15s ease-in-out infinite}
      body.yh-jinran .sgs-fx.yh .sgs-fx-flash{
        background:radial-gradient(circle at 50% 45%,rgba(175,0,0,.42),transparent 58%),linear-gradient(180deg,rgba(30,0,0,.55),transparent 62%);
      }
      body.yh-jinran .sgs-fx.yh .sgs-arc{
        width:3px;
        background:linear-gradient(180deg,transparent,rgba(255,35,35,.98),rgba(65,0,0,.95),transparent);
        filter:blur(.2px) drop-shadow(0 0 7px #ff1a1a) drop-shadow(0 0 18px rgba(120,0,0,.9));
      }
      body.yh-jinran .sgs-fx.yh .sgs-fx-label{
        color:#fff0f0;
        text-shadow:0 0 12px rgba(255,80,80,.9),0 0 32px rgba(170,0,0,.98),0 0 54px rgba(80,0,0,.8);
      }
      .sgs-fx{position:fixed;inset:0;z-index:3000;pointer-events:none;overflow:hidden}
      @keyframes yhVoidPulse{0%,100%{box-shadow:0 0 7px rgba(190,0,0,.38),inset 0 0 12px rgba(80,0,0,.5)}50%{box-shadow:0 0 18px rgba(255,20,20,.72),inset 0 0 22px rgba(130,0,0,.8)}}
      @keyframes yhVoidText{0%,100%{opacity:.72}50%{opacity:1}}
      .sgs-fx .sgs-fx-flash{position:absolute;inset:0;animation:sgsFxFade 1.15s ease forwards}
      .sgs-fx.yh .sgs-fx-flash{background:radial-gradient(circle at 50% 45%,rgba(172,85,255,.32),transparent 58%),linear-gradient(180deg,rgba(120,30,80,.18),transparent 60%)}
      .sgs-fx.ly .sgs-fx-flash{background:radial-gradient(circle at 50% 55%,rgba(86,255,196,.26),transparent 58%),linear-gradient(180deg,rgba(30,140,100,.16),transparent 60%)}
      .sgs-fx .sgs-fx-label{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%);font-family:var(--serif);font-size:42px;letter-spacing:.18em;color:#fff;text-shadow:0 0 12px rgba(255,255,255,.8),0 0 32px rgba(160,100,255,.9);animation:sgsFxLabel 1.3s ease forwards;white-space:nowrap}
      .sgs-fx.ly .sgs-fx-label{text-shadow:0 0 12px rgba(255,255,255,.8),0 0 32px rgba(80,255,190,.9)}
      .sgs-fx .sgs-arc{position:absolute;left:50%;top:48%;width:2px;height:46vh;background:linear-gradient(180deg,transparent,rgba(212,170,255,.95),transparent);transform-origin:50% 0;filter:blur(.3px);animation:sgsFxArc 1s ease forwards}
      .sgs-fx .sgs-spark{position:absolute;width:5px;height:5px;border-radius:50%;background:#a8ffd8;box-shadow:0 0 10px #5effc0;animation:sgsFxSpark 1.2s ease-out forwards}
      .yh-alloc-row{display:flex;align-items:center;gap:10px;padding:7px 8px;border-radius:8px;border:1px solid rgba(255,255,255,.06);background:rgba(0,0,0,.18);margin-bottom:6px}
      .yh-alloc-row input[type=checkbox]{width:16px;height:16px}
      .yh-alloc-name{flex:1;font-size:12px;color:var(--paper)}
      .yh-alloc-name small{color:var(--muted-2)}
      .yh-alloc-num{width:64px;padding:4px 6px;border-radius:6px;border:1px solid rgba(201,162,77,.35);background:rgba(0,0,0,.3);color:var(--paper);text-align:center}
      @keyframes sgsFxFade{0%{opacity:0}12%{opacity:1}70%{opacity:.8}100%{opacity:0}}
      @keyframes sgsFxLabel{0%{opacity:0;transform:translate(-50%,-50%) scale(.75)}18%{opacity:1;transform:translate(-50%,-50%) scale(1.04)}75%{opacity:.9}100%{opacity:0;transform:translate(-50%,-54%) scale(1.1)}}
      @keyframes sgsFxArc{0%{opacity:0;transform:rotate(var(--r)) scaleY(.2)}30%{opacity:1}100%{opacity:0;transform:rotate(var(--r)) scaleY(1.1)}}
      @keyframes sgsFxSpark{0%{opacity:0;transform:translate(0,0) scale(.4)}20%{opacity:1}100%{opacity:0;transform:translate(var(--dx),var(--dy)) scale(1.4)}}
    `;
    document.head.appendChild(style);
  }

  function playJinranSound() {
    try {
      // 两段同时播放：用户提供的低音下潜 + 电影低频冲击
      if (typeof playSfxFile === 'function') {
        playSfxFile(JINRAN_AUDIO, { volume: 0.9 });
        playSfxFile(JINRAN_LAYER_AUDIO, { volume: 0.8 });
      }
    } catch (e) { /* 忽略 */ }
  }

  let lastVoidWhooshAt = new Map();
  function playerSeat(p) {
    if (!p) return -1;
    if (p.seat !== null && p.seat !== undefined && p.seat !== '') {
      const seat = Number(p.seat);
      if (Number.isInteger(seat) && seat >= 0) return seat;
    }
    return (G && Array.isArray(G.players)) ? G.players.indexOf(p) : -1;
  }
  function playVoidWhooshForSeat(seat) {
    const s = Number(seat);
    if (!Number.isInteger(s) || s < 0) return;
    const now = Date.now();
    if (now - (lastVoidWhooshAt.get(s) || 0) < 1200) return; // 同一玩家 1.2 秒内只响一次
    lastVoidWhooshAt.set(s, now);
    try {
      // HQ-F1：幽灵掠过/虚空感，2 倍速、50% 音量。
      // 只给“这张虚无牌的主人”播放：敌人转化不会让你听到。
      if (typeof playSfxForSeat === 'function') {
        playSfxForSeat(VOID_WHOOSH_AUDIO, s, { rate: 2, volume: 0.5 });
      }
    } catch (e) { /* 忽略 */ }
  }
  function playVoidWhoosh(seat) {
    // 调试/兼容：不传座位时默认只响给本地玩家
    playVoidWhooshForSeat(seat === undefined ? 0 : seat);
  }

  function voidOwnerSeats(cards) {
    const seats = new Set();
    if (!Array.isArray(cards) || !G || !Array.isArray(G.players)) return seats;
    for (const c of cards) {
      if (!c || !c._isVoid) continue;
      let seat = c._yhOwnerSeat;
      if (seat === undefined || seat === null) {
        for (const p of G.players) {
          const zones = ['hand', 'equip', 'judgeArea', 'stars'];
          if (zones.some(z => Array.isArray(p[z]) && p[z].includes(c))) { seat = playerSeat(p); break; }
        }
      }
      const n = Number(seat);
      if (Number.isInteger(n) && n >= 0) seats.add(n);
    }
    return seats;
  }

  function playWanquanSound() {
    try {
      if (typeof broadcastSfx === 'function') broadcastSfx(WANQUAN_AUDIO, { volume: 0.9 });
    } catch (e) { /* 忽略 */ }
  }

  function playJiaotuSounds() {
    try {
      if (typeof broadcastSfx === 'function') {
        // 火焰爆炸 + 极速掠过同时播放
        broadcastSfx(JIAOTU_AUDIO, { volume: 0.9 });
        broadcastSfx(FAST_WHOOSH_AUDIO, { volume: 0.65 });
      }
    } catch (e) { /* 忽略 */ }
  }

  function showFx(kind, label, sub) {
    try {
      injectCss();
      // 尽染觉醒专属低音下潜音效（房主与朋友端都播放）
      if (label && String(label).indexOf('尽染') >= 0) playJinranSound();
      // 房主端播放时同步给朋友端，保证联机双方都能看到技能特效
      if (typeof isOnlineHost === 'function' && isOnlineHost() && typeof sendNet === 'function') {
        try {
          sendNet({ t: 'event', kind: 'mod_fx', payload: {
            kind, label, sub,
            jinran: document.body.classList.contains('yh-jinran'),
          } });
        } catch (e) { /* 忽略 */ }
      }
      // 同一时刻只保留一个全屏技能动画：新动画（尤其是尽染）直接接替旧动画，
      // 避免缭断/尽染字幕重叠、互相遮挡。
      document.querySelectorAll('.sgs-fx').forEach(el => { try { el.remove(); } catch (e) { } });
      const fx = document.createElement('div');
      fx.className = 'sgs-fx ' + (kind === 'ly' ? 'ly' : 'yh');
      let html = '<div class="sgs-fx-flash"></div>';
      if (kind === 'ly') {
        for (let i = 0; i < 18; i++) {
          const dx = (Math.random() * 260 - 130).toFixed(0);
          const dy = (-Math.random() * 300 - 80).toFixed(0);
          html += `<span class="sgs-spark" style="left:${40 + Math.random() * 20}%;top:${52 + Math.random() * 18}%;--dx:${dx}px;--dy:${dy}px;animation-delay:${(Math.random() * .35).toFixed(2)}s"></span>`;
        }
      } else {
        for (let i = 0; i < 9; i++) {
          html += `<span class="sgs-arc" style="--r:${(i * 20 - 80)}deg;left:${45 + Math.random() * 10}%;animation-delay:${(Math.random() * .2).toFixed(2)}s"></span>`;
        }
      }
      html += `<div class="sgs-fx-label">${esc(label || '')}${sub ? `<small style="display:block;font-size:11px;letter-spacing:.24em;opacity:.7;margin-top:8px">${esc(sub)}</small>` : ''}</div>`;
      fx.innerHTML = html;
      document.body.appendChild(fx);
      setTimeout(() => { try { fx.remove(); } catch (e) { } }, 1450);
    } catch (e) { /* 忽略 */ }
  }

  // ------------------------------------------------------------------
  // 注册与启动
  // ------------------------------------------------------------------
  function boot() {
    injectCss();
    try {
      if (typeof preloadSfxFile === 'function') {
        [JINRAN_AUDIO, JINRAN_LAYER_AUDIO, VOID_WHOOSH_AUDIO, WANQUAN_AUDIO, JIAOTU_AUDIO, FAST_WHOOSH_AUDIO].forEach(preloadSfxFile);
      }
    } catch (e) { /* 忽略 */ }
    try { document.body.classList.remove('yh-jinran'); } catch (e) { /* 忽略 */ }
    // 先清掉 localStorage 里可能保存过的同名旧版，保证 MOD 的原生处理器生效
    for (const n of [YH, LY]) {
      try { if (CUSTOM_HEROES[n]) wsUnregisterHero(n); } catch (e) { /* 忽略 */ }
      WS_SAVED = WS_SAVED.filter(x => x.name !== n);
    }
    CARD_DESC[VOID_NAME] = '「虚无」没有牌面信息，只保留花色与点数；进入弃牌堆时恢复原本的牌。其它角色持有非「虚无」手牌时不能弃置它。';
    registerNative(YH_DEF, {
      '一空': { gameStart: async (W) => { try { const p = W.self; if (p) { p.yhHpSet = false; p.yhJinran = false; p.yhThunder = 0; } document.body.classList.remove('yh-jinran'); if (G && G.players) G.players.forEach(x => { x._yhSeen = new Set((x.hand || []).map(c => c && c.id)); }); } catch (e) { } }, death: async () => { restoreAllVoid(); } },
      '返渡': { active: skillFandu },
      '缭断': { active: skillLiaoduan },
      '尽染': { dealDamage: skillJinran },
    });
    registerNative(LY_DEF, {
      '完全燃烧': { gameStart: async (W) => { try { resetLiuyingDynamic(W.self); } catch (e) { } }, turnEnd: skillWanquan },
    });
    // 保证这两名 MOD 武将出现在单机/联机的开局候选池里，方便直接试玩。
    // 链式包裹其他 MOD 的 hook，避免互相覆盖。
    const prevPoolHook = window.SGS_HERO_POOL_HOOK;
    window.SGS_HERO_POOL_HOOK = function (pool, mode) {
      let out = Array.isArray(pool) ? pool.slice() : [];
      try {
        if (typeof prevPoolHook === 'function') {
          const p2 = prevPoolHook(pool, mode);
          if (Array.isArray(p2)) out = p2.slice();
        }
      } catch (e) { /* 忽略 */ }
      for (const n of [YH, LY]) {
        if (HEROES[n] && !out.includes(n)) {
          if (out.length >= 5) out.pop();
          out.push(n);
        }
      }
      return out.slice(0, 5);
    };
    installHooks();
    render();
    log('MOD「黄泉与流萤」已加载：黄泉（无之诏刀）、流萤（壳中萤火）。', 'sys');
    if (typeof WS_EDIT !== 'undefined' && WS_EDIT.view === 'empty' && typeof wsRenderAll === 'function') {
      try { wsRenderAll(); } catch (e) { /* 忽略 */ }
    }
  }

  // 调试接口（测试/排错用）
  window.SGS_HUANGQUAN = {
    version: MOD_VERSION,
    makeVoid, restoreVoid, restoreAllVoid, scanVoid, triggerJinran, activateJiaotu,
    playJinranSound, playVoidWhoosh, playWanquanSound, playJiaotuSounds,
    get yh() { return alive(YH); },
    get ly() { return alive(LY); },
    addMark, getMark, hasSkill, addDynamicSkill, removeSkill, showFx,
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();



