/* 牌堆区域 / 距离与规则（源自 V12 主脚本第 1734 行起） */
/* ============================================================
   七、牌堆与区域
   ============================================================ */
function drawCard() {
  if (G.deck.length === 0) {
    if (G.discard.length > 0) {
      G.deck = shuffle(G.discard.splice(0));
      addLog('牌堆耗尽，弃牌堆重新洗入牌堆。', 'sys');
    } else {
      addLog('牌堆与弃牌堆均已空。', 'sys');
      return null;
    }
  }
  const drawn = G.deck.pop() || null;
  if (drawn) {
    drawn._usedAs = null;
    drawn._converted = false;
    drawn._isFire = false;
    drawn._taken = false;
  }
  return drawn;
}
function drawCards(n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const c = drawCard();
    if (!c) break;
    out.push(c);
  }
  return out;
}
function discardCards(cards) {
  for (const c of cards) {
    if (!c) continue;
    c._taken = false;
    c._inJudge = false;
    if (!G.discard.includes(c)) G.discard.push(c);
  }
}
function cardInPlay(card) {
  if (!card) return false;
  for (const p of G.players) {
    if (p.hand.includes(card) || p.equip.includes(card) || p.judgeArea.includes(card)) return true;
  }
  return false;
}
function finalizeUsedCard(card) {
  if (!card) return;
  if (cardInPlay(card)) return;
  if (G.discard.includes(card)) return;
  G.discard.push(card);
}
function removeCardFromHand(player, cardOrIndex) {
  const idx = typeof cardOrIndex === 'number' ? cardOrIndex : player.hand.indexOf(cardOrIndex);
  if (idx < 0) return null;
  return player.hand.splice(idx, 1)[0] || null;
}
function pickRandomCard(player, zones = ['hand', 'equip']) {
  const pool = [];
  zones.forEach(z => {
    if (z === 'hand') player.hand.forEach((c, i) => pool.push({ zone:'hand', index:i, card:c }));
    if (z === 'equip') player.equip.forEach((c, i) => pool.push({ zone:'equip', index:i, card:c }));
    if (z === 'judge') player.judgeArea.forEach((c, i) => pool.push({ zone:'judge', index:i, card:c }));
  });
  if (pool.length === 0) return null;
  return pool[randInt(pool.length)];
}
function discardRandomFrom(player, zones = ['hand', 'equip']) {
  const pick = pickRandomCard(player, zones);
  if (!pick) return null;
  if (pick.zone === 'hand') player.hand.splice(pick.index, 1);
  else if (pick.zone === 'equip') player.equip.splice(pick.index, 1);
  else player.judgeArea.splice(pick.index, 1);
  discardCards([pick.card]);
  return pick.card;
}

/* ============================================================
   八、距离与规则工具
   ============================================================ */
function getDistance(source, target) {
  if (!source || !target) return 99;
  if (source === target) return 0;
  const alive = G.players.filter(p => p.alive);
  const i = alive.indexOf(source), j = alive.indexOf(target);
  if (i < 0 || j < 0) return 99;
  const raw = Math.abs(i - j);
  const dist = Math.min(raw, alive.length - raw);
  const minus = source.equip.some(e => e.horse === -1) ? 1 : 0;
  const plus = target.equip.some(e => e.horse === 1) ? 1 : 0;
  return Math.max(1, dist - minus + plus);
}
function getWeapon(player) { return player.equip.find(e => e.sub === '武器') || null; }
function getAttackRange(player) {
  const w = getWeapon(player);
  return w && w.range ? w.range : 1;
}
function isEnemy(p1, p2) {
  if (!p1 || !p2 || p1 === p2) return false;
  if (p1.identity === '混战' || p2.identity === '混战') return true;
  if (p1.identity === p2.identity) return false;
  if (p1.identity === '主公' && p2.identity === '忠臣') return false;
  if (p1.identity === '忠臣' && p2.identity === '主公') return false;
  if (p1.identity === '反贼' && p2.identity === '反贼') return false;
  return true;
}
function isShaCard(card) {
  if (!card) return false;
  const sub = card._usedAs || card.sub;
  return sub === '杀' || sub === '火杀';
}
function effectiveSub(card) {
  if (!card) return '';
  return card._usedAs || card.sub;
}
function physicalName(card) { return card ? card.name : ''; }
function canUseUnlimitedSha(player, card) {
  if (player.equip.some(e => e.effect === 'unlimited')) return true;
  if (player.hero === '张飞') return true;
  if (player.hero === '宇智波斑白面具' && card && card._converted && effectiveSub(card) === '火杀') return true;
  if (HEROES[player.hero] && typeof HEROES[player.hero].unrestrictedCard === 'function') {
    try { if (HEROES[player.hero].unrestrictedCard(player, card)) return true; } catch (e) { /* 忽略 */ }
  }
  return false;
}
function isHeartCard(card) { return card && card.suit === '♥'; }
function getNextAlive(player) {
  const n = G.players.length;
  if (!n) return null;
  const start = G.players.indexOf(player);
  for (let i = 1; i <= n; i++) {
    const p = G.players[(start + i) % n];
    if (p && p.alive) return p;
  }
  return null;
}
function getAlive() { return G.players.filter(p => p.alive); }
function findKafka() { return G.players.find(p => p.alive && p.hero === '卡芙卡') || null; }
function findSima() { return G.players.find(p => p.alive && p.hero === '司马懿') || null; }

