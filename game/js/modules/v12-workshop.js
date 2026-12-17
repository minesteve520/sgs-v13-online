
/* ===== V12 WORKSHOP ===== */
/* ============================================================
   V12 扩展模块 · 三、武将工坊（Scratch 式积木编程）
   自定义武将：属性 + 技能积木 → 编译为 JS → 接入游戏事件
   同时把内置武将展示为积木化结构（只读）
   ============================================================ */

/* ============================================================
   1. 积木定义
   ============================================================ */
const WS_STOP = { wsStop: true };
const WS_VARS = ['临时A', '临时B', '临时C', '目标数', '判定花色', '判定点数', '判定颜色', '目标1', '目标2', '目标组'];
const WS_PLAYER_OPTIONS = [
  ['self', '自己'], ['ctx.source', '事件来源'], ['ctx.target', '事件目标'],
  ['loop', '当前循环角色'], ['t1', '目标1'], ['t2', '目标2'],
];
const WS_PLAYER_SET_OPTIONS = [
  ['all', '所有存活角色'], ['others', '其他存活角色'], ['enemies', '敌方存活角色'],
  ['allies', '友方存活角色'], ['wounded', '已受伤角色'], ['males', '男性角色'],
  ['females', '女性角色'], ['targetGroup', '已选目标组'],
];
const WS_OP_OPTIONS = [['>=', '≥'], ['<=', '≤'], ['=', '＝'], ['>', '＞'], ['<', '＜'], ['!=', '≠']];
const WS_CARD_OPTIONS = [
  ['决斗', '决斗'], ['杀', '杀'], ['火杀', '火杀'], ['闪', '闪'], ['桃', '桃'],
  ['过河拆桥', '过河拆桥'], ['顺手牵羊', '顺手牵羊'], ['无中生有', '无中生有'],
  ['南蛮入侵', '南蛮入侵'], ['万箭齐发', '万箭齐发'], ['桃园结义', '桃园结义'], ['无懈可击', '无懈可击'],
];

/* ---------- 全局变量 · 角色查询构建器的选项 ---------- */
const WS_GLOBAL_BASE = [
  ['alive', '场上存活角色'],
  ['all', '所有角色（含阵亡）'],
  ['others', '其他存活角色'],
  ['self', '自己'],
  ['enemies', '敌方存活角色'],
  ['allies', '友方存活角色'],
];
const WS_GLOBAL_QUALS = [
  ['alive', '存活'],
  ['wounded', '已受伤'],
  ['fullHp', '满体力'],
  ['enemy', '敌方'],
  ['ally', '友方'],
  ['male', '男性'],
  ['female', '女性'],
  ['hasWeapon', '装备武器'],
  ['hasArmor', '装备防具'],
  ['hasHorse', '装备坐骑'],
  ['inRange', '在攻击范围内'],
  ['highestHp', '体力最高（选一人）'],
  ['lowestHp', '体力最低（选一人）'],
  ['maxHand', '手牌最多（选一人）'],
  ['minHand', '手牌最少（选一人）'],
  ['mostEquip', '装备最多（选一人）'],
  ['nearest', '距离自己最近（选一人）'],
  ['farthest', '距离自己最远（选一人）'],
  ['randomOne', '随机一名'],
  ['nth', '按顺序第 N 名'],
];
const WS_GLOBAL_PROPS = [
  ['count', '角色数量'],
  ['hp', '体力值'],
  ['maxHp', '体力上限'],
  ['hand', '手牌数'],
  ['equip', '装备数'],
  ['judge', '判定区牌数'],
  ['mark', '自定义标记数'],
  ['yinMark', '「颤音」标记数'],
  ['rage', '「暴怒」标记数'],
  ['stars', '「星」数'],
  ['usedSha', '本回合已使用【杀】'],
  ['cards', '区域内牌数（可筛牌）'],
];
const WS_GLOBAL_AGGS = [['sum', '合计'], ['max', '最大'], ['min', '最小'], ['avg', '平均'], ['count', '人数']];
const WS_GLOBAL_ZONES = [['hand', '手牌'], ['equip', '装备区'], ['judge', '判定区']];
const WS_GLOBAL_FILTERS = [['all', '全部牌'], ['name', '指定牌名'], ['color', '指定颜色'], ['type', '指定类别']];
const WS_IDS = { seq: 0 };
function wsNewId(prefix) { return (prefix || 'b') + (++WS_IDS.seq) + '_' + Math.random().toString(36).slice(2, 6); }
function wsClone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }

const WS_BLOCK_DEFS = [
  /* ---------- 事件 ---------- */
  { type: 'hat_active', cat: 'evt', hat: true, title: '主动技 · 出牌阶段发动', bodies: ['body'] },
  { type: 'hat_turn_start', cat: 'evt', hat: true, title: '当自己的回合开始时', bodies: ['body'] },
  { type: 'hat_play_start', cat: 'evt', hat: true, title: '当自己的出牌阶段开始时', bodies: ['body'] },
  { type: 'hat_turn_end', cat: 'evt', hat: true, title: '当自己的回合结束时', bodies: ['body'] },
  { type: 'hat_damaged', cat: 'evt', hat: true, title: '当自己受到伤害后', bodies: ['body'] },
  { type: 'hat_deal_damage', cat: 'evt', hat: true, title: '当自己造成伤害后', bodies: ['body'] },
  { type: 'hat_use_card', cat: 'evt', hat: true, title: '当自己使用牌后', bodies: ['body'] },
  { type: 'hat_targeted', cat: 'evt', hat: true, title: '当自己成为牌的目标后', bodies: ['body'] },
  { type: 'hat_responded', cat: 'evt', hat: true, title: '当自己打出响应牌后', bodies: ['body'] },
  { type: 'hat_judge', cat: 'evt', hat: true, title: '当自己进行判定后', bodies: ['body'] },
  { type: 'hat_dying', cat: 'evt', hat: true, title: '当自己进入濒死状态时', bodies: ['body'] },
  { type: 'hat_death', cat: 'evt', hat: true, title: '当自己死亡时', bodies: ['body'] },
  { type: 'hat_game_start', cat: 'evt', hat: true, title: '游戏开始时', bodies: ['body'] },

  /* ---------- 控制 ---------- */
  { type: 'ctrl_if', cat: 'ctrl', title: '如果 %cond% 那么', fields: { cond: { kind: 'cond' } }, bodies: ['body'] },
  { type: 'ctrl_if_else', cat: 'ctrl', title: '如果 %cond% 那么', fields: { cond: { kind: 'cond' } }, bodies: ['body', 'elseBody'], bodyLabels: { body: '那么', elseBody: '否则' } },
  { type: 'ctrl_repeat', cat: 'ctrl', title: '重复 %num% 次', fields: { num: { kind: 'number', def: '2' } }, bodies: ['body'] },
  { type: 'ctrl_for_each', cat: 'ctrl', title: '对 %set% 中的每名角色', fields: { set: { kind: 'playerset', def: 'others' } }, bodies: ['body'] },
  { type: 'ctrl_once', cat: 'ctrl', title: '每回合限一次：', bodies: ['body'] },
  { type: 'ctrl_wait', cat: 'ctrl', title: '等待 %num% 毫秒', fields: { num: { kind: 'number', def: '300' } } },
  { type: 'ctrl_stop', cat: 'ctrl', title: '结束本技能结算' },
  { type: 'ctrl_chance', cat: 'ctrl', title: '有 %num%％ 的几率', fields: { num: { kind: 'number', def: '50' } }, bodies: ['body'] },
  { type: 'ctrl_choose', cat: 'ctrl', title: '让玩家选择一项：%labelA% / %labelB%', fields: { labelA: { kind: 'text', def: '选项一' }, labelB: { kind: 'text', def: '选项二' } }, bodies: ['bodyA', 'bodyB'], bodyLabels: { bodyA: '选项一', bodyB: '选项二' } },

  /* ---------- 行动 ---------- */
  { type: 'act_draw', cat: 'act', title: '摸 %num% 张牌', fields: { num: { kind: 'number', def: '1' } } },
  { type: 'act_draw_for', cat: 'act', title: '令 %player% 摸 %num% 张牌', fields: { player: { kind: 'player', def: 'ctx.target' }, num: { kind: 'number', def: '1' } } },
  { type: 'act_discard_self', cat: 'act', title: '弃置自己 %num% 张手牌', fields: { num: { kind: 'number', def: '1' } } },
  { type: 'act_discard_for', cat: 'act', title: '令 %player% 弃置 %num% 张牌', fields: { player: { kind: 'player', def: 'ctx.target' }, num: { kind: 'number', def: '1' } } },
  { type: 'act_damage', cat: 'act', title: '对 %player% 造成 %num% 点 %dtype% 伤害', fields: { player: { kind: 'player', def: 'ctx.target' }, num: { kind: 'number', def: '1' }, dtype: { kind: 'select', def: 'normal', options: [['normal', '普通'], ['fire', '火焰'], ['thunder', '雷电']] } } },
  { type: 'act_heal', cat: 'act', title: '令 %player% 回复 %num% 点体力', fields: { player: { kind: 'player', def: 'self' }, num: { kind: 'number', def: '1' } } },
  { type: 'act_lose_hp', cat: 'act', title: '令 %player% 失去 %num% 点体力', fields: { player: { kind: 'player', def: 'ctx.target' }, num: { kind: 'number', def: '1' } } },
  { type: 'act_gain_card', cat: 'act', title: '获得 %player% 的一张 %zone% 牌', fields: { player: { kind: 'player', def: 'ctx.source' }, zone: { kind: 'select', def: 'hand', options: [['hand', '手牌'], ['equip', '装备区'], ['judge', '判定区']] } } },
  { type: 'act_add_mark', cat: 'act', title: '令 %player% 获得 %num% 枚「%mark%」标记', fields: { player: { kind: 'player', def: 'ctx.target' }, num: { kind: 'number', def: '1' }, mark: { kind: 'text', def: '标记' } } },
  { type: 'act_remove_mark', cat: 'act', title: '移除 %player% 的 %num% 枚「%mark%」标记', fields: { player: { kind: 'player', def: 'ctx.target' }, num: { kind: 'number', def: '1' }, mark: { kind: 'text', def: '标记' } } },
  { type: 'act_flip', cat: 'act', title: '令 %player% 翻面', fields: { player: { kind: 'player', def: 'ctx.target' } } },
  { type: 'act_judge', cat: 'act', title: '令 %player% 进行判定（花色/点数存入变量）', fields: { player: { kind: 'player', def: 'self' } } },
  { type: 'act_choose_target', cat: 'act', title: '令玩家选择 %num% 名 %filter% 角色，存入 %var%', fields: { num: { kind: 'number', def: '1' }, filter: { kind: 'select', def: 'othersAlive', options: [['othersAlive', '其他存活角色'], ['allAlive', '所有存活角色'], ['wounded', '已受伤角色'], ['enemies', '敌方角色']] }, var: { kind: 'var', def: '目标1' } } },
  { type: 'act_use_virtual', cat: 'act', title: '视为对 %player% 使用 %card%', fields: { player: { kind: 'player', def: 'ctx.target' }, card: { kind: 'select', def: '杀', options: WS_CARD_OPTIONS } } },
  { type: 'act_skip_phase', cat: 'act', title: '令 %player% 跳过 %phase% 阶段', fields: { player: { kind: 'player', def: 'ctx.target' }, phase: { kind: 'select', def: 'play', options: [['play', '出牌'], ['draw', '摸牌']] } } },
  { type: 'act_extra_turn', cat: 'act', title: '令 %player% 获得一个额外回合', fields: { player: { kind: 'player', def: 'self' } } },
  { type: 'act_give_cards', cat: 'act', title: '交给 %player% %num% 张手牌', fields: { player: { kind: 'player', def: 'ctx.target' }, num: { kind: 'number', def: '1' } } },
  { type: 'act_setvar', cat: 'act', title: '设置变量 %var% = %value%', fields: { var: { kind: 'var', def: '临时A' }, value: { kind: 'text', def: '0' } } },
  { type: 'act_addvar', cat: 'act', title: '变量 %var% 增加 %value%', fields: { var: { kind: 'var', def: '临时A' }, value: { kind: 'text', def: '1' } } },
  { type: 'act_set_gvar', cat: 'act', title: '设置全局变量 %gvar% = %value%', fields: { gvar: { kind: 'gvar', write: true, def: '' }, value: { kind: 'text', def: '0' } } },
  { type: 'act_add_gvar', cat: 'act', title: '全局变量 %gvar% 增加 %value%', fields: { gvar: { kind: 'gvar', write: true, def: '' }, value: { kind: 'text', def: '1' } } },
  { type: 'act_set_flag', cat: 'act', title: '设置技能标记 %flag% = %value%', fields: { flag: { kind: 'text', def: '标记1' }, value: { kind: 'text', def: '1' } } },
  { type: 'act_clear_flag', cat: 'act', title: '清除技能标记 %flag%', fields: { flag: { kind: 'text', def: '标记1' } } },
  { type: 'act_log', cat: 'act', title: '战报记录 %text%', fields: { text: { kind: 'text', def: '{自己} 发动了技能' } } },
  { type: 'act_toast', cat: 'act', title: '屏幕提示 %text%', fields: { text: { kind: 'text', def: '技能发动！' } } },
  { type: 'act_note', cat: 'act', title: '注释 %text%', fields: { text: { kind: 'text', def: '说明文字' } } },
  { type: 'act_js', cat: 'act', title: '高级脚本（异步 JavaScript）', fields: { script: { kind: 'script', def: '// 可以使用 W 对象，例如：\n// await W.draw(1);\n// 也可以访问 G、addLog 等全局对象' } } },

  /* ---------- 条件 ---------- */
  { type: 'cond_hp', cat: 'cond', cond: true, title: '%player% 的体力 %op% %num%', fields: { player: { kind: 'player', def: 'self' }, op: { kind: 'select', def: '<=', options: WS_OP_OPTIONS }, num: { kind: 'number', def: '2' } } },
  { type: 'cond_hand', cat: 'cond', cond: true, title: '%player% 的手牌数 %op% %num%', fields: { player: { kind: 'player', def: 'self' }, op: { kind: 'select', def: '>=', options: WS_OP_OPTIONS }, num: { kind: 'number', def: '1' } } },
  { type: 'cond_mark', cat: 'cond', cond: true, title: '%player% 的「%mark%」标记 %op% %num%', fields: { player: { kind: 'player', def: 'self' }, mark: { kind: 'text', def: '标记' }, op: { kind: 'select', def: '>=', options: WS_OP_OPTIONS }, num: { kind: 'number', def: '1' } } },
  { type: 'cond_alive', cat: 'cond', cond: true, title: '%player% 存活', fields: { player: { kind: 'player', def: 'ctx.target' } } },
  { type: 'cond_identity', cat: 'cond', cond: true, title: '%player% 的身份是 %identity%', fields: { player: { kind: 'player', def: 'ctx.target' }, identity: { kind: 'select', def: '反贼', options: [['主公', '主公'], ['忠臣', '忠臣'], ['反贼', '反贼'], ['内奸', '内奸'], ['混战', '混战']] } } },
  { type: 'cond_kingdom', cat: 'cond', cond: true, title: '%player% 的势力是 %kingdom%', fields: { player: { kind: 'player', def: 'ctx.target' }, kingdom: { kind: 'select', def: '蜀', options: [['蜀', '蜀'], ['魏', '魏'], ['吴', '吴'], ['群', '群'], ['神', '神'], ['崩', '崩']] } } },
  { type: 'cond_gender', cat: 'cond', cond: true, title: '%player% 的性别是 %gender%', fields: { player: { kind: 'player', def: 'ctx.target' }, gender: { kind: 'select', def: 'male', options: [['male', '男'], ['female', '女']] } } },
  { type: 'cond_flag', cat: 'cond', cond: true, title: '技能标记 %flag% %op% %num%', fields: { flag: { kind: 'text', def: '标记1' }, op: { kind: 'select', def: '>=', options: WS_OP_OPTIONS }, num: { kind: 'number', def: '1' } } },
  { type: 'cond_var', cat: 'cond', cond: true, title: '变量 %var% %op% %value%', fields: { var: { kind: 'var', def: '临时A' }, op: { kind: 'select', def: '>=', options: WS_OP_OPTIONS }, value: { kind: 'text', def: '1' } } },
  { type: 'cond_gvar', cat: 'cond', cond: true, title: '全局变量 %gvar% %op% %value%', fields: { gvar: { kind: 'gvar', def: '' }, op: { kind: 'select', def: '>=', options: WS_OP_OPTIONS }, value: { kind: 'text', def: '1' } } },
  { type: 'cond_random', cat: 'cond', cond: true, title: '有 %num%％ 概率成立', fields: { num: { kind: 'number', def: '50' } } },
  { type: 'cond_and', cat: 'cond', cond: true, title: '%cond1% 且 %cond2%', fields: { cond1: { kind: 'cond' }, cond2: { kind: 'cond' } } },
  { type: 'cond_or', cat: 'cond', cond: true, title: '%cond1% 或 %cond2%', fields: { cond1: { kind: 'cond' }, cond2: { kind: 'cond' } } },
  { type: 'cond_not', cat: 'cond', cond: true, title: '非 %cond%', fields: { cond: { kind: 'cond' } } },
  { type: 'cond_equipped', cat: 'cond', cond: true, title: '%player% 装备区有 %equipType%', fields: { player: { kind: 'player', def: 'self' }, equipType: { kind: 'select', def: 'weapon', options: [['weapon', '武器'], ['armor', '防具'], ['horse', '坐骑']] } } },
  { type: 'cond_distance', cat: 'cond', cond: true, title: '%p1% 与 %p2% 的距离 %op% %num%', fields: { p1: { kind: 'player', def: 'self' }, p2: { kind: 'player', def: 'ctx.target' }, op: { kind: 'select', def: '<=', options: WS_OP_OPTIONS }, num: { kind: 'number', def: '1' } } },
];
const WS_DEF_MAP = {};
WS_BLOCK_DEFS.forEach(d => { WS_DEF_MAP[d.type] = d; });
const WS_CAT_ORDER = [
  { key: 'evt', label: '事件积木（放在最外层）', open: true },
  { key: 'ctrl', label: '控制积木', open: true },
  { key: 'act', label: '行动积木', open: true },
  { key: 'cond', label: '条件积木（拖进“如果”的凹槽）', open: true },
];
const WS_EVENT_OF = {
  hat_active: 'active', hat_turn_start: 'turnStart', hat_play_start: 'playPhaseStart',
  hat_turn_end: 'turnEnd', hat_damaged: 'tookDamage', hat_deal_damage: 'dealDamage',
  hat_use_card: 'useCard', hat_targeted: 'targeted', hat_responded: 'responded',
  hat_judge: 'judge', hat_dying: 'dying', hat_death: 'death', hat_game_start: 'gameStart',
};
const WS_EVENT_LABEL = {
  active: '主动发动', turnStart: '回合开始', playPhaseStart: '出牌阶段开始', turnEnd: '回合结束',
  tookDamage: '受到伤害后', dealDamage: '造成伤害后', useCard: '使用牌后', targeted: '成为目标后',
  responded: '打出响应牌后', judge: '判定后', dying: '进入濒死时', death: '死亡时', gameStart: '游戏开始时',
};

/* ============================================================
   2. 运行时：自定义武将注册 / 事件分发 / API
   ============================================================ */
const CUSTOM_HEROES = {};         // name -> def
const CUSTOM_SKILL_MAP = {};      // skillName -> { hero, skill }
const CUSTOM_CONVERSIONS = {};    // hero -> [rule]
let WS_SAVED = [];                // 本机保存的武将定义（public）
let WS_EVENT_DEPTH = 0;

function wsPublicSkill(sk) {
  return {
    name: sk.name, desc: sk.desc || '', kind: sk.kind || '触发',
    oncePerTurn: !!sk.oncePerTurn,
    convert: sk.convert ? wsClone(sk.convert) : null,
    blocks: wsClone(sk.blocks || []),
  };
}
function wsPublicHero(hero) {
  return {
    name: hero.name, title: hero.title || '自定义武将', kingdom: hero.kingdom || '群',
    gender: hero.gender || 'male', hp: Number(hero.hp) || 4, portrait: hero.portrait || '',
    globals: wsClone(hero.globals || []),
    skills: (hero.skills || []).map(wsPublicSkill),
  };
}
function wsHeroFromPublic(pub) {
  return {
    name: pub.name, title: pub.title || '自定义武将', kingdom: pub.kingdom || '群',
    gender: pub.gender || 'male', hp: Number(pub.hp) || 4, portrait: pub.portrait || '',
    globals: wsClone(pub.globals || []),
    skills: (pub.skills || []).map(sk => ({
      name: sk.name, desc: sk.desc || '', kind: sk.kind || '触发',
      oncePerTurn: !!sk.oncePerTurn,
      convert: sk.convert ? wsClone(sk.convert) : null,
      blocks: wsClone(sk.blocks || []),
    })),
  };
}

/* ---------- 积木 → 代码 ---------- */
function wsGenCond(cond) {
  if (!cond) return 'false';
  const f = cond.fields || {};
  const P = (k) => `W.P(${JSON.stringify(f[k] || 'self')})`;
  const V = (k) => `W.V(${JSON.stringify(f[k] !== undefined ? f[k] : '0')})`;
  const OP = (k) => {
    const op = String(f[k] || '>=');
    return ['>=', '<=', '=', '>', '<', '!='].includes(op) ? (op === '=' ? '===' : op) : '>=';
  };
  switch (cond.type) {
    case 'cond_hp': return `(W.hp(${P('player')}) ${OP('op')} ${V('num')})`;
    case 'cond_hand': return `(W.hand(${P('player')}) ${OP('op')} ${V('num')})`;
    case 'cond_mark': return `(W.mark(${P('player')}, ${JSON.stringify(f.mark || '标记')}) ${OP('op')} ${V('num')})`;
    case 'cond_alive': return `(W.alive(${P('player')}))`;
    case 'cond_identity': return `(W.identity(${P('player')}) === ${JSON.stringify(f.identity || '反贼')})`;
    case 'cond_kingdom': return `(W.kingdom(${P('player')}) === ${JSON.stringify(f.kingdom || '群')})`;
    case 'cond_gender': return `(W.gender(${P('player')}) === ${JSON.stringify(f.gender || 'male')})`;
    case 'cond_flag': return `(W.flag(${JSON.stringify(f.flag || '标记1')}) ${OP('op')} ${V('num')})`;
    case 'cond_var': return `(W.V(${JSON.stringify(f.var || '临时A')}) ${OP('op')} ${V('value')})`;
    case 'cond_gvar': return `(W.getG(${JSON.stringify(String(f.gvar || ''))}) ${OP('op')} ${V('value')})`;
    case 'cond_random': return `(Math.random() * 100 < ${V('num')})`;
    case 'cond_and': return `(${wsGenCond(f.cond1)} && ${wsGenCond(f.cond2)})`;
    case 'cond_or': return `(${wsGenCond(f.cond1)} || ${wsGenCond(f.cond2)})`;
    case 'cond_not': return `(!${wsGenCond(f.cond)})`;
    case 'cond_equipped': return `(W.equipped(${P('player')}, ${JSON.stringify(f.equipType || 'weapon')}))`;
    case 'cond_distance': return `(W.distance2(${P('p1')}, ${P('p2')}) ${OP('op')} ${V('num')})`;
    default: return 'false';
  }
}
function wsGenValue(block, key, indent) {
  const d = WS_DEF_MAP[block.type];
  const fdef = (d && d.fields && d.fields[key]) || { kind: 'text' };
  const raw = block.fields ? block.fields[key] : '';
  const pad = '  '.repeat(indent || 0);
  if (fdef.kind === 'player') return `W.P(${JSON.stringify(raw || 'self')})`;
  if (fdef.kind === 'playerset') return JSON.stringify(raw || 'others');
  if (fdef.kind === 'number' || fdef.kind === 'text' || fdef.kind === 'var') {
    if (fdef.kind === 'var') return `W.V(${JSON.stringify(raw || '临时A')})`;
    const s = String(raw == null ? '' : raw).trim();
    if (/^-?\d+(\.\d+)?$/.test(s)) return s;
    if (fdef.kind === 'number') return `W.V(${JSON.stringify(s || '0')})`;
    return JSON.stringify(String(raw == null ? '' : raw));
  }
  return JSON.stringify(raw == null ? '' : raw);
}
function wsGenStack(blocks, indent) {
  if (!Array.isArray(blocks)) return '';
  const pad = '  '.repeat(indent || 0);
  const lines = [];
  blocks.forEach((b) => {
    if (!b || !WS_DEF_MAP[b.type]) return;
    const d = WS_DEF_MAP[b.type];
    if (d.hat || d.cond) return;
    const f = b.fields || {};
    const bodies = b.bodies || {};
    const body = (k) => wsGenStack(bodies[k] || [], (indent || 0) + 1);
    let code = '';
    switch (b.type) {
      case 'ctrl_if': code = `if (${wsGenCond(f.cond)}) {\n${body('body')}${pad}}`; break;
      case 'ctrl_if_else': code = `if (${wsGenCond(f.cond)}) {\n${body('body')}${pad}} else {\n${body('elseBody')}${pad}}`; break;
      case 'ctrl_repeat': {
        const iv = '__i_' + String(b.id).replace(/[^a-zA-Z0-9_]/g, '');
        code = `for (let ${iv} = 0; ${iv} < ${wsGenValue(b, 'num', indent)}; ${iv}++) {\n${body('body')}${pad}}`;
        break;
      }
      case 'ctrl_for_each': {
        const pv = '__p_' + String(b.id).replace(/[^a-zA-Z0-9_]/g, '');
        code = `for (const ${pv} of W.players(${wsGenValue(b, 'set', indent)})) {\n${pad}  W.setLoop(${pv});\n${body('body')}${pad}  W.clearLoop();\n${pad}}`;
        break;
      }
      case 'ctrl_once': code = `if (W.once(${JSON.stringify(b.id)})) {\n${body('body')}${pad}}`; break;
      case 'ctrl_wait': code = `await W.wait(${wsGenValue(b, 'num', indent)});`; break;
      case 'ctrl_stop': code = 'throw W.STOP;'; break;
      case 'ctrl_chance': code = `if (Math.random() * 100 < ${wsGenValue(b, 'num', indent)}) {\n${body('body')}${pad}}`; break;
      case 'ctrl_choose': {
        const labels = `[${JSON.stringify(String(f.labelA || '选项一'))}, ${JSON.stringify(String(f.labelB || '选项二'))}]`;
        const cv = '__c_' + String(b.id).replace(/[^a-zA-Z0-9_]/g, '');
        code = `{\n${pad}  const ${cv} = await W.chooseOption(${labels});\n${pad}  if (${cv} === 0) {\n${body('bodyA')}${pad}  } else {\n${body('bodyB')}${pad}  }\n${pad}}`;
        break;
      }
      case 'act_draw': code = `await W.draw(${wsGenValue(b, 'num', indent)});`; break;
      case 'act_draw_for': code = `await W.drawFor(${wsGenValue(b, 'player', indent)}, ${wsGenValue(b, 'num', indent)});`; break;
      case 'act_discard_self': code = `await W.discardSelf(${wsGenValue(b, 'num', indent)});`; break;
      case 'act_discard_for': code = `await W.discardFor(${wsGenValue(b, 'player', indent)}, ${wsGenValue(b, 'num', indent)});`; break;
      case 'act_damage': code = `await W.damage(${wsGenValue(b, 'player', indent)}, ${wsGenValue(b, 'num', indent)}, ${JSON.stringify(f.dtype || 'normal')});`; break;
      case 'act_heal': code = `await W.heal(${wsGenValue(b, 'player', indent)}, ${wsGenValue(b, 'num', indent)});`; break;
      case 'act_lose_hp': code = `await W.loseHp(${wsGenValue(b, 'player', indent)}, ${wsGenValue(b, 'num', indent)});`; break;
      case 'act_gain_card': code = `await W.gainCard(${wsGenValue(b, 'player', indent)}, ${JSON.stringify(f.zone || 'hand')});`; break;
      case 'act_add_mark': code = `await W.addMark(${wsGenValue(b, 'player', indent)}, ${JSON.stringify(f.mark || '标记')}, ${wsGenValue(b, 'num', indent)});`; break;
      case 'act_remove_mark': code = `await W.removeMark(${wsGenValue(b, 'player', indent)}, ${JSON.stringify(f.mark || '标记')}, ${wsGenValue(b, 'num', indent)});`; break;
      case 'act_flip': code = `await W.flip(${wsGenValue(b, 'player', indent)});`; break;
      case 'act_judge': code = `await W.judge(${wsGenValue(b, 'player', indent)});`; break;
      case 'act_choose_target': code = `await W.chooseTargets(${wsGenValue(b, 'num', indent)}, ${JSON.stringify(f.filter || 'othersAlive')}, ${JSON.stringify(f.var || '目标1')});`; break;
      case 'act_use_virtual': code = `await W.useVirtual(${wsGenValue(b, 'player', indent)}, ${JSON.stringify(f.card || '杀')});`; break;
      case 'act_skip_phase': code = `await W.skipPhase(${wsGenValue(b, 'player', indent)}, ${JSON.stringify(f.phase || 'play')});`; break;
      case 'act_extra_turn': code = `await W.extraTurn(${wsGenValue(b, 'player', indent)});`; break;
      case 'act_give_cards': code = `await W.giveCards(${wsGenValue(b, 'player', indent)}, ${wsGenValue(b, 'num', indent)});`; break;
      case 'act_setvar': code = `W.set(${JSON.stringify(f.var || '临时A')}, W.V(${JSON.stringify(String(f.value || '0'))}));`; break;
      case 'act_addvar': code = `W.set(${JSON.stringify(f.var || '临时A')}, W.V(${JSON.stringify(f.var || '临时A')}) + W.V(${JSON.stringify(String(f.value || '1'))}));`; break;
      case 'act_set_gvar': code = `W.setG(${JSON.stringify(String(f.gvar || ''))}, W.V(${JSON.stringify(String(f.value || '0'))}));`; break;
      case 'act_add_gvar': code = `W.addG(${JSON.stringify(String(f.gvar || ''))}, W.V(${JSON.stringify(String(f.value || '1'))}));`; break;
      case 'act_set_flag': code = `W.setFlag(${JSON.stringify(f.flag || '标记1')}, W.V(${JSON.stringify(String(f.value || '1'))}));`; break;
      case 'act_clear_flag': code = `W.clearFlag(${JSON.stringify(f.flag || '标记1')});`; break;
      case 'act_log': code = `W.log(${JSON.stringify(String(f.text || ''))});`; break;
      case 'act_toast': code = `W.toast(${JSON.stringify(String(f.text || ''))});`; break;
      case 'act_note': code = `/* ${String(f.text || '').replace(/\*\//g, '* /')} */`; break;
      case 'act_js': code = String(f.script || ''); break;
      default: code = '/* 未实现的积木 */';
    }
    const lines2 = String(code).split('\n');
    lines.push(lines2.map((ln, i) => (i === 0 ? pad + ln : (ln ? pad + ln : ln))).join('\n'));
  });
  return lines.join('\n') + (lines.length ? '\n' : '');
}
function wsSkillCodeText(skill) {
  const byEvent = {};
  (skill.blocks || []).forEach((hat) => {
    if (!hat || !WS_DEF_MAP[hat.type] || !WS_DEF_MAP[hat.type].hat) return;
    const ev = WS_EVENT_OF[hat.type];
    if (!ev) return;
    const body = wsGenStack((hat.bodies && hat.bodies.body) || [], 2);
    (byEvent[ev] = byEvent[ev] || []).push(body);
  });
  let out = `// 技能：${skill.name}（${skill.kind || '触发'}）\n`;
  if (skill.kind === '转化' && skill.convert) {
    out += `// 转化规则：${JSON.stringify(skill.convert)}\n`;
  }
  Object.keys(byEvent).forEach((ev) => {
    out += `\n// 事件：${WS_EVENT_LABEL[ev] || ev}\nW.on('${ev}', async (W) => {\n`;
    byEvent[ev].forEach((body) => { out += body; });
    out += `});\n`;
  });
  if (!Object.keys(byEvent).length) out += '// 还没有事件积木：请从积木盒拖入一个“事件”积木。\n';
  return out;
}
function wsBuildSkill(skill) {
  const byEvent = {};
  (skill.blocks || []).forEach((hat) => {
    if (!hat || !WS_DEF_MAP[hat.type] || !WS_DEF_MAP[hat.type].hat) return;
    const ev = WS_EVENT_OF[hat.type];
    if (!ev) return;
    (byEvent[ev] = byEvent[ev] || []).push(wsGenStack((hat.bodies && hat.bodies.body) || [], 1));
  });
  const handlers = {};
  Object.keys(byEvent).forEach((ev) => {
    const body = byEvent[ev].map(code => `try {\n${code}} catch (__e) { if (__e === W.STOP) return; throw __e; }`).join('\n');
    try {
      handlers[ev] = new Function('W', `return (async () => {\n${body}\n})();`);
    } catch (e) {
      throw new Error(`技能「${skill.name}」的「${WS_EVENT_LABEL[ev] || ev}」积木编译失败：${e.message}`);
    }
  });
  return handlers;
}

/* ---------- 注册 / 卸载 ---------- */
function wsRegisterHero(hero, opts = {}) {
  const name = String(hero.name || '').trim();
  if (!name) throw new Error('武将名字为空');
  const skills = hero.skills || [];
  const convs = [];
  const heroDef = {
    name, title: hero.title || '自定义武将', kingdom: hero.kingdom || '群',
    gender: hero.gender || 'male', hp: Math.max(1, Math.min(10, Number(hero.hp) || 4)),
    portrait: String(hero.portrait || '').slice(0, 2), globals: wsClone(hero.globals || []), skills: [],
  };
  for (const sk of skills) {
    const handler = wsBuildSkill(sk);
    const skillObj = {
      name: sk.name, desc: sk.desc || '', kind: sk.kind || '触发',
      oncePerTurn: !!sk.oncePerTurn,
      convert: sk.convert ? wsClone(sk.convert) : null,
      blocks: wsClone(sk.blocks || []),
      handlers: handler,
    };
    heroDef.skills.push(skillObj);
    SKILL_DESC[skillObj.name] = skillObj.desc || '自定义技能';
    CUSTOM_SKILL_MAP[skillObj.name] = { hero: name, skill: skillObj };
    if (skillObj.kind === '主动') ACTIVE_SKILLS.add(skillObj.name);
    if (skillObj.kind === '转化' && skillObj.convert) convs.push(skillObj.convert);
  }
  HEROES[name] = {
    hp: heroDef.hp, kingdom: heroDef.kingdom, gender: heroDef.gender,
    title: heroDef.title, portrait: heroDef.portrait,
    skills: heroDef.skills.map(s => s.name), custom: true,
  };
  CUSTOM_HEROES[name] = heroDef;
  CUSTOM_CONVERSIONS[name] = convs;
  return heroDef;
}
function wsUnregisterHero(name) {
  if (!CUSTOM_HEROES[name]) return;
  const def = CUSTOM_HEROES[name];
  (def.skills || []).forEach(sk => {
    delete SKILL_DESC[sk.name];
    delete CUSTOM_SKILL_MAP[sk.name];
    ACTIVE_SKILLS.delete(sk.name);
  });
  delete CUSTOM_CONVERSIONS[name];
  delete CUSTOM_HEROES[name];
  delete HEROES[name];
}
function wsGetSyncedDefs() {
  return WS_SAVED.map(wsPublicHero);
}
function wsLoadSavedHeroes() {
  WS_SAVED = [];
  try {
    const raw = localStorage.getItem('sgs12_custom_heroes_v1');
    if (!raw) return;
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return;
    arr.forEach(pub => {
      try {
        if (!pub || !pub.name) return;
        const hero = wsHeroFromPublic(pub);
        wsRegisterHero(hero);
        WS_SAVED.push(wsPublicHero(hero));
      } catch (e) { console.warn('[工坊] 读取自定义武将失败', e); }
    });
  } catch (e) { console.warn('[工坊] 读取存档失败', e); }
}
function wsPersistSaved() {
  try { localStorage.setItem('sgs12_custom_heroes_v1', JSON.stringify(WS_SAVED)); } catch (e) { console.warn(e); }
}
function wsSyncedRegister(pubList) {
  (pubList || []).forEach(pub => {
    try {
      if (!pub || !pub.name) return;
      const existing = CUSTOM_HEROES[pub.name];
      if (existing) wsUnregisterHero(pub.name);
      wsRegisterHero(wsHeroFromPublic(pub));
    } catch (e) { console.warn('[工坊] 同步武将失败', e); }
  });
}

/* ---------- 自定义武将事件分发 ---------- */
async function fireCustomEvent(ev, ctx = {}) {
  if (G.quit) return;
  if (G.gameOver && ev !== 'death') return;
  if (typeof isOnlineGuest === 'function' && isOnlineGuest()) return;
  if (ev === 'gameStart') {
    try { wsPrepareGlobals(); } catch (e) { console.error('[全局变量] 初始化失败', e); }
  }
  if (WS_EVENT_DEPTH > 8) return;
  const list = [];
  for (const p of G.players) {
    if (!p || !CUSTOM_HEROES[p.hero]) continue;
    if (ev !== 'death' && ev !== 'gameStart' && !p.alive) continue;
    const def = CUSTOM_HEROES[p.hero];
    (def.skills || []).forEach((sk) => {
      if (!sk.handlers || !sk.handlers[ev]) return;
      if (ev === 'tookDamage' && ctx.target !== p) return;
      if (ev === 'dealDamage' && ctx.source !== p) return;
      if (ev === 'useCard' && ctx.source !== p) return;
      if (ev === 'targeted' && ctx.target !== p) return;
      if (ev === 'responded' && ctx.player !== p) return;
      if (ev === 'judge' && ctx.player !== p) return;
      if (ev === 'dying' && ctx.player !== p) return;
      if (ev === 'death' && ctx.player !== p) return;
      if (['turnStart', 'playPhaseStart', 'turnEnd'].includes(ev) && ctx.player !== p) return;
      list.push({ p, sk });
    });
  }
  if (!list.length) return;
  WS_EVENT_DEPTH++;
  try {
    for (const item of list) {
      if (G.quit || G.gameOver) return;
      if (ev !== 'death' && ev !== 'gameStart' && !item.p.alive) continue;
      try {
        await item.sk.handlers[ev](wsMakeW(item.p, item.sk, ctx));
      } catch (e) {
        if (e !== WS_STOP) {
          console.error('[自定义武将]', e);
          addLog(`【${item.sk.name}】积木脚本出错：${e && e.message ? e.message : e}`, 'sys');
        }
      }
      renderAll();
    }
  } finally {
    WS_EVENT_DEPTH--;
  }
}

/* ---------- 给积木用的 W API ---------- */
function wsResolvePlayer(self, name, ctx, vars) {
  switch (name) {
    case 'self': return self;
    case 'ctx.source': return ctx.source || null;
    case 'ctx.target': return ctx.target || null;
    case 'loop': return vars['当前循环角色'] || null;
    case 't1': return vars['目标1'] || null;
    case 't2': return vars['目标2'] || null;
    default: return null;
  }
}

/* ============================================================
   全局变量运行时
   变量来源：手动值 / 角色查询（多定语嵌套）/ 表达式
   变量按「武将」存储，同一局内持续存在；新对局自动重置。
   ============================================================ */
function wsGlobalDefs(heroName) {
  const def = CUSTOM_HEROES[heroName];
  return def && Array.isArray(def.globals) ? def.globals : [];
}
function wsGlobalDefByName(heroName, name) {
  return wsGlobalDefs(heroName).find(g => g && g.name === name) || null;
}
function wsGlobalStore() {
  if (!G.wsGVars || G.wsGVars.epoch !== G.epoch) wsPrepareGlobals();
  return G.wsGVars.data;
}
function wsPrepareGlobals() {
  G.wsGVars = { epoch: G.epoch, data: {} };
  const seen = new Set();
  const heroes = [];
  (G.players || []).forEach(p => {
    if (!p || !p.hero || seen.has(p.hero) || !CUSTOM_HEROES[p.hero]) return;
    seen.add(p.hero);
    heroes.push(p.hero);
  });
  // 第一遍：手动变量 / 固定值（让后面的查询/表达式可以引用）
  heroes.forEach(h => {
    const bucket = G.wsGVars.data[h] = {};
    wsGlobalDefs(h).forEach(g => {
      if (!g || !g.name) return;
      if (g.kind === 'manual') bucket[g.name] = Number(g.init) || 0;
      else if (g.kind === 'fixed') bucket[g.name] = Number(g.value) || 0;
      else bucket[g.name] = 0;
    });
  });
  // 第二遍：标记为「游戏开始时计算」的查询 / 表达式
  heroes.forEach(h => {
    const player = G.players.find(p => p && p.hero === h);
    if (!player) return;
    const dummySkill = { name: '全局变量', handlers: {} };
    let W = null;
    try { W = wsMakeW(player, dummySkill, {}); } catch (e) { W = null; }
    wsGlobalDefs(h).forEach(g => {
      if (!g || !g.name) return;
      if ((g.kind === 'query' || g.kind === 'expr') && g.mode === 'init') {
        try { G.wsGVars.data[h][g.name] = wsEvalGlobal(g, player, W); } catch (e) { G.wsGVars.data[h][g.name] = 0; }
      }
    });
  });
}
function wsGlobalOwnerOf(self) {
  return self && self.hero && CUSTOM_HEROES[self.hero] ? self.hero : null;
}
function wsGlobalValue(self, name, W) {
  if (!self || !name) return null;
  const owner = wsGlobalOwnerOf(self);
  if (!owner) return null;
  const def = wsGlobalDefByName(owner, name);
  if (!def) return null;
  const store = wsGlobalStore();
  const bucket = store[owner] = store[owner] || {};
  if (def.kind === 'manual' || def.kind === 'fixed' || !def.kind) {
    return Number(bucket[name]) || 0;
  }
  if (def.mode === 'init') {
    if (bucket[name] === undefined) {
      try { bucket[name] = wsEvalGlobal(def, self, W); } catch (e) { bucket[name] = 0; }
    }
    return Number(bucket[name]) || 0;
  }
  const stack = (W && (W._gStack = W._gStack || [])) || [];
  if (!W && def.kind === 'expr') {
    try { W = wsMakeW(self, { name: '全局变量', handlers: {} }, {}); } catch (e) { W = null; }
  }
  if (W && W._gStack && W._gStack.includes(name)) return 0;
  if (W && W._gStack) W._gStack.push(name);
  try {
    const val = wsEvalGlobal(def, self, W);
    return Number.isFinite(val) ? val : 0;
  } catch (e) { return 0; }
  finally { if (W && W._gStack) W._gStack.pop(); }
}
function wsGlobalSet(self, name, value) {
  if (!self) return;
  const owner = wsGlobalOwnerOf(self);
  if (!owner || !wsGlobalDefByName(owner, name)) return;
  const store = wsGlobalStore();
  const bucket = store[owner] = store[owner] || {};
  bucket[name] = Number(value) || 0;
}
function wsGlobalAdd(self, name, value) {
  const cur = wsGlobalValue(self, name, null);
  wsGlobalSet(self, name, (Number(cur) || 0) + (Number(value) || 0));
}
function wsEvalGlobal(def, self, W) {
  if (!def) return 0;
  if (def.kind === 'fixed') return Number(def.value) || 0;
  if (def.kind === 'manual') return Number(def.init) || 0;
  if (def.kind === 'expr') return wsRunGlobalExpr(def.expr || '', self, W);
  if (def.kind === 'query') return wsRunGlobalQuery(def.query || {}, self);
  return 0;
}
function wsRunGlobalExpr(expr, self, W) {
  const code = String(expr || '').replace(/\$([A-Za-z0-9_\u4e00-\u9fa5]+)/g, (m, name) => `W.getG(${JSON.stringify(name)})`);
  try {
    const safeW = W || { getG: () => 0 };
    const fn = new Function('W', 'Math', 'return (' + code + ');');
    const val = fn(safeW, Math);
    return Number.isFinite(Number(val)) ? Number(val) : 0;
  } catch (e) { return 0; }
}
function wsRunGlobalQuery(q, self) {
  if (!self) self = G.players[0];
  if (!self) return 0;
  let list = G.players.filter(p => p);
  const base = q.base || 'alive';
  if (base === 'alive') list = list.filter(p => p.alive);
  else if (base === 'others') list = list.filter(p => p.alive && p !== self);
  else if (base === 'self') list = [self].filter(p => p);
  else if (base === 'enemies') list = list.filter(p => p.alive && p !== self && isEnemy(self, p));
  else if (base === 'allies') list = list.filter(p => p.alive && p !== self && !isEnemy(self, p));
  (q.quals || []).forEach(rule => { list = wsApplyGlobalQual(list, rule, self); });
  const prop = q.prop || 'count';
  const agg = q.agg || 'sum';
  if (prop === 'count') return list.length;
  const per = list.map(p => wsGlobalMetric(p, prop, q));
  if (agg === 'count') return per.length;
  if (!per.length) return 0;
  if (agg === 'max') return Math.max(...per);
  if (agg === 'min') return Math.min(...per);
  if (agg === 'avg') return per.reduce((a, b) => a + b, 0) / per.length;
  return per.reduce((a, b) => a + b, 0);
}
function wsApplyGlobalQual(list, rule, self) {
  const t = rule && rule.type;
  const alive = arr => arr.filter(p => p && p.alive);
  switch (t) {
    case 'alive': return alive(list);
    case 'wounded': return list.filter(p => p.alive && p.hp < p.maxHp);
    case 'fullHp': return list.filter(p => p.alive && p.hp >= p.maxHp);
    case 'enemy': return list.filter(p => p.alive && p !== self && isEnemy(self, p));
    case 'ally': return list.filter(p => p.alive && p !== self && !isEnemy(self, p));
    case 'male': return list.filter(p => p.alive && HEROES[p.hero] && HEROES[p.hero].gender === 'male');
    case 'female': return list.filter(p => p.alive && HEROES[p.hero] && HEROES[p.hero].gender === 'female');
    case 'hasWeapon': return list.filter(p => p.alive && p.equip.some(e => e.sub === '武器'));
    case 'hasArmor': return list.filter(p => p.alive && p.equip.some(e => e.sub === '防具'));
    case 'hasHorse': return list.filter(p => p.alive && p.equip.some(e => e.horse));
    case 'inRange': return list.filter(p => p.alive && getDistance(self, p) <= getAttackRange(self));
    case 'highestHp': {
      const a = alive(list); if (!a.length) return [];
      const v = Math.max(...a.map(p => p.hp));
      const one = a.find(p => p.hp === v); return one ? [one] : [];
    }
    case 'lowestHp': {
      const a = alive(list); if (!a.length) return [];
      const v = Math.min(...a.map(p => p.hp));
      const one = a.find(p => p.hp === v); return one ? [one] : [];
    }
    case 'maxHand': {
      const a = alive(list); if (!a.length) return [];
      const v = Math.max(...a.map(p => p.hand.length));
      const one = a.find(p => p.hand.length === v); return one ? [one] : [];
    }
    case 'minHand': {
      const a = alive(list); if (!a.length) return [];
      const v = Math.min(...a.map(p => p.hand.length));
      const one = a.find(p => p.hand.length === v); return one ? [one] : [];
    }
    case 'mostEquip': {
      const a = alive(list); if (!a.length) return [];
      const v = Math.max(...a.map(p => p.equip.length));
      const one = a.find(p => p.equip.length === v); return one ? [one] : [];
    }
    case 'nearest': {
      const a = alive(list); if (!a.length) return [];
      let best = a[0], bd = getDistance(self, best);
      a.forEach(p => { const d = getDistance(self, p); if (d < bd) { bd = d; best = p; } });
      return [best];
    }
    case 'farthest': {
      const a = alive(list); if (!a.length) return [];
      let best = a[0], bd = getDistance(self, best);
      a.forEach(p => { const d = getDistance(self, p); if (d > bd) { bd = d; best = p; } });
      return [best];
    }
    case 'randomOne': {
      const a = alive(list); return a.length ? [a[randInt(a.length)]] : [];
    }
    case 'nth': {
      const a = alive(list);
      const n = Math.max(1, Number(rule.n) || 1);
      return a.length >= n ? [a[n - 1]] : [];
    }
    default: return list;
  }
}
function wsGlobalZoneCards(p, zone) {
  if (!p) return [];
  if (zone === 'equip') return p.equip || [];
  if (zone === 'judge') return p.judgeArea || [];
  return p.hand || [];
}
function wsGlobalCardMatch(card, filter) {
  if (!card) return false;
  const f = filter || { mode: 'all' };
  if (!f.mode || f.mode === 'all') return true;
  if (f.mode === 'name') return String(card.name || '') === String(f.value || '');
  if (f.mode === 'color') return f.value === 'red' ? !!card.red : !card.red;
  if (f.mode === 'type') return String(card.type || '') === String(f.value || '');
  return true;
}
function wsGlobalMetric(p, prop, q) {
  if (!p) return 0;
  switch (prop) {
    case 'hp': return Math.max(0, p.hp);
    case 'maxHp': return p.maxHp;
    case 'hand': return p.hand.length;
    case 'equip': return p.equip.length;
    case 'judge': return p.judgeArea.length;
    case 'mark': return (p.wsMarks && Number(p.wsMarks[q.markName || '标记'])) || 0;
    case 'yinMark': return p.yinMark || 0;
    case 'rage': return p.rage || 0;
    case 'stars': return p.stars ? p.stars.length : 0;
    case 'usedSha': return p.usedSha || 0;
    case 'cards': {
      const cards = wsGlobalZoneCards(p, q.zone || 'hand');
      return cards.filter(c => wsGlobalCardMatch(c, q.filter)).length;
    }
    default: return 0;
  }
}

/* 全局变量预览文字（给工坊界面用） */
function wsGlobalLabel(list, key, fallback) {
  const item = (list || []).find(x => x[0] === key);
  return item ? item[1] : (fallback || key || '');
}
function wsGlobalQueryPreview(g) {
  const q = (g && g.query) || {};
  let s = wsGlobalLabel(WS_GLOBAL_BASE, q.base, '场上存活角色');
  (q.quals || []).forEach(rule => {
    let label = wsGlobalLabel(WS_GLOBAL_QUALS, rule.type, rule.type);
    if (rule.type === 'nth') label = `第 ${Number(rule.n) || 1} 名`;
    s += ' → ' + label;
  });
  const prop = q.prop || 'count';
  if (prop === 'count') {
    s += ' 的【数量】';
  } else if (prop === 'cards') {
    const zone = wsGlobalLabel(WS_GLOBAL_ZONES, q.zone, '手牌');
    const f = q.filter || { mode: 'all' };
    let fl = '全部牌';
    if (f.mode === 'name') fl = `【${f.value || '?'}】`;
    else if (f.mode === 'color') fl = f.value === 'red' ? '红色牌' : '黑色牌';
    else if (f.mode === 'type') fl = f.value || '牌';
    s += ` 的${zone}中${fl}的【数量·${wsGlobalLabel(WS_GLOBAL_AGGS, q.agg, '合计')}】`;
  } else {
    s += ` 的【${wsGlobalLabel(WS_GLOBAL_PROPS, prop, prop)}·${wsGlobalLabel(WS_GLOBAL_AGGS, q.agg, '合计')}】`;
  }
  return s;
}
function wsPlayerSet(self, setName, ctx, vars) {
  const alive = G.players.filter(p => p && p.alive);
  switch (setName) {
    case 'all': return alive;
    case 'others': return alive.filter(p => p !== self);
    case 'enemies': return alive.filter(p => p !== self && isEnemy(self, p));
    case 'allies': return alive.filter(p => p !== self && !isEnemy(self, p));
    case 'wounded': return alive.filter(p => p.hp < p.maxHp);
    case 'males': return alive.filter(p => HEROES[p.hero] && HEROES[p.hero].gender === 'male');
    case 'females': return alive.filter(p => HEROES[p.hero] && HEROES[p.hero].gender === 'female');
    case 'targetGroup': {
      const g = vars['目标组'];
      return Array.isArray(g) ? g.filter(p => p && p.alive) : [];
    }
    default: return [];
  }
}
function wsFmt(text, self, ctx, vars) {
  const map = {
    '自己': self ? self.name : '', '自身体力': self ? `${Math.max(0, self.hp)}/${self.maxHp}` : '',
    '来源': ctx.source ? ctx.source.name : '无', '目标': ctx.target ? ctx.target.name : '无',
    '体力': self ? Math.max(0, self.hp) : '', '最大体力': self ? self.maxHp : '',
    '手牌': self ? self.hand.length : '', '判定花色': vars['判定花色'] || '',
    '判定点数': vars['判定点数'] || '', '牌名': (ctx.card && ctx.card.name) || '',
    '技能': ctx.skillName || '', '伤害': ctx.amount != null ? ctx.amount : '',
  };
  return String(text || '').replace(/\{([^{}]{1,10})\}/g, (m, k) => (map[k] !== undefined ? map[k] : m));
}
function wsMakeW(self, skill, ctx) {
  const vars = {};
  const W = {};
  W.STOP = WS_STOP;
  W.self = self;
  W.skill = skill;
  W.ctx = ctx || {};
  W.vars = vars;
  W.G = G;
  W._gStack = [];
  W.P = (name) => wsResolvePlayer(self, name, W.ctx, vars);
  W.V = (v) => {
    if (typeof v === 'number') return v;
    const s = String(v == null ? '' : v).trim();
    if (!s) return 0;
    if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
    if (vars[s] !== undefined) return Number(vars[s]) || 0;
    const gv = wsGlobalValue(self, s, W);
    if (gv !== null) return gv;
    return 0;
  };
  W.getG = (name) => {
    const v = wsGlobalValue(self, name, W);
    return v === null ? 0 : v;
  };
  W.setG = (name, val) => {
    const v = W.V(val);
    wsGlobalSet(self, name, v);
    return v;
  };
  W.addG = (name, val) => {
    const next = W.getG(name) + W.V(val);
    wsGlobalSet(self, name, next);
    return next;
  };
  W.get = (k) => vars[k];
  W.set = (k, v) => { vars[k] = v; };
  W.players = (set) => wsPlayerSet(self, set, W.ctx, vars);
  W.setLoop = (p) => { vars['当前循环角色'] = p; };
  W.clearLoop = () => { delete vars['当前循环角色']; };
  W.hp = (p) => (p ? Math.max(0, p.hp) : 0);
  W.hand = (p) => (p ? p.hand.length : 0);
  W.alive = (p) => !!(p && p.alive);
  W.identity = (p) => (p ? p.identity : '');
  W.kingdom = (p) => (p && HEROES[p.hero] ? HEROES[p.hero].kingdom : '');
  W.gender = (p) => (p && HEROES[p.hero] ? HEROES[p.hero].gender : 'male');
  W.mark = (p, name) => (p && p.wsMarks ? Number(p.wsMarks[name] || 0) : 0);
  W.flag = (name) => Number((self.flags && self.flags['wsFlag_' + name]) || 0);
  W.equipped = (p, type) => {
    if (!p || !p.equip) return false;
    if (type === 'weapon') return p.equip.some(e => e.sub === '武器');
    if (type === 'armor') return p.equip.some(e => e.sub === '防具');
    if (type === 'horse') return p.equip.some(e => e.horse);
    return false;
  };
  W.distance2 = (a, b) => (a && b ? getDistance(a, b) : 99);
  W.wait = (ms) => sleep(Math.max(0, Number(ms) || 0));
  W.log = (text) => addLog(wsFmt(text, self, W.ctx, vars), 'skill');
  W.toast = (text) => toast(wsFmt(text, self, W.ctx, vars));
  W.once = (id) => {
    const key = 'wsOnce_' + skill.name + '_' + id;
    if (self.flags[key]) return false;
    self.flags[key] = true;
    return true;
  };
  W.setFlag = (name, v) => { self.flags['wsFlag_' + name] = v; };
  W.clearFlag = (name) => { delete self.flags['wsFlag_' + name]; };
  W.draw = async (n) => {
    const count = Math.max(0, Math.floor(W.V(n)));
    if (!count) return;
    const cards = drawCards(count);
    self.hand.push(...cards);
    addLog(`${self.name} 摸了 ${cards.length} 张牌。`, 'sys');
    renderAll();
    await sleep(260);
  };
  W.drawFor = async (p, n) => {
    if (!p) return;
    const count = Math.max(0, Math.floor(W.V(n)));
    if (!count) return;
    const cards = drawCards(count);
    p.hand.push(...cards);
    addLog(`${p.name} 摸了 ${cards.length} 张牌。`, 'sys');
    renderAll();
    await sleep(260);
  };
  W.discardSelf = async (n) => {
    const count = Math.min(self.hand.length, Math.max(0, Math.floor(W.V(n))));
    if (!count) return;
    const cards = self.hand.splice(0, count);
    discardCards(cards);
    addLog(`${self.name} 弃置了 ${count} 张手牌。`, 'sys');
    renderAll();
    await sleep(240);
  };
  W.discardFor = async (p, n) => {
    if (!p) return;
    const count = Math.min(p.hand.length, Math.max(0, Math.floor(W.V(n))));
    if (!count) return;
    const cards = p.hand.splice(0, count);
    discardCards(cards);
    addLog(`${p.name} 弃置了 ${count} 张手牌。`, 'sys');
    renderAll();
    await sleep(240);
  };
  W.damage = async (p, n, type) => {
    if (!p || !p.alive) return;
    const amount = Math.max(0, Math.floor(W.V(n)));
    if (!amount) return;
    await dealDamage(self, p, amount, null, { damageType: type || 'normal' });
  };
  W.heal = async (p, n) => {
    if (!p || !p.alive) return;
    const amount = Math.max(0, Math.floor(W.V(n)));
    if (!amount) return;
    const before = p.hp;
    p.hp = Math.min(p.maxHp, p.hp + amount);
    addLog(`${p.name} 回复了 ${p.hp - before} 点体力。`, 'heal');
    renderAll();
    await sleep(220);
  };
  W.loseHp = async (p, n) => {
    if (!p || !p.alive) return;
    const amount = Math.max(0, Math.floor(W.V(n)));
    if (!amount) return;
    await loseHp(p, amount, skill.name);
  };
  W.gainCard = async (p, zone) => {
    if (!p || !p.alive) return;
    const pick = pickRandomCard(p, [zone || 'hand']);
    if (!pick) return;
    if (pick.zone === 'hand') p.hand.splice(pick.index, 1);
    else if (pick.zone === 'equip') p.equip.splice(pick.index, 1);
    else p.judgeArea.splice(pick.index, 1);
    self.hand.push(pick.card);
    addLog(`${self.name} 获得了 ${p.name} 的一张牌。`, 'skill');
    renderAll();
    await sleep(240);
  };
  W.addMark = async (p, name, n) => {
    if (!p) return;
    p.wsMarks = p.wsMarks || {};
    const key = String(name || '标记');
    const add = Math.max(0, Math.floor(W.V(n)));
    p.wsMarks[key] = (p.wsMarks[key] || 0) + add;
    addLog(`${p.name} 获得 ${add} 枚「${key}」标记。`, 'skill');
    renderAll();
    await sleep(180);
  };
  W.removeMark = async (p, name, n) => {
    if (!p || !p.wsMarks) return;
    const key = String(name || '标记');
    const num = Math.max(0, Math.floor(W.V(n)));
    p.wsMarks[key] = Math.max(0, (p.wsMarks[key] || 0) - num);
    addLog(`${p.name} 移除了 ${num} 枚「${key}」标记。`, 'skill');
    renderAll();
    await sleep(160);
  };
  W.flip = async (p) => {
    if (!p || !p.alive) return;
    p.isFlipped = !p.isFlipped;
    addLog(`${p.name} ${p.isFlipped ? '被翻面' : '翻回正面'}。`, 'skill');
    renderAll();
    await sleep(200);
  };
  W.judge = async (p) => {
    if (!p) return null;
    const c = drawCard();
    if (!c) return null;
    vars['判定花色'] = c.suit;
    vars['判定点数'] = c.point;
    vars['判定颜色'] = c.red ? '红色' : '黑色';
    addLog(`${p.name} 判定：${c.suit}${c.point}`, 'hl');
    renderAll();
    if (typeof tableJudgeCard === 'function') await tableJudgeCard(c, p, { name: skill.name });
    else await sleep(420);
    discardCards([c]);
    renderAll();
    await sleep(120);
    return { suit: c.suit, point: c.point, red: c.red, card: c };
  };
  W.chooseTargets = async (n, filter, varName) => {
    let count = Math.max(1, Math.floor(W.V(n)));
    let cands = G.players.filter(p => p && p.alive);
    if (filter === 'othersAlive') cands = cands.filter(p => p !== self);
    else if (filter === 'wounded') cands = cands.filter(p => p.hp < p.maxHp);
    else if (filter === 'enemies') cands = cands.filter(p => isEnemy(self, p));
    if (!cands.length) { toast('没有可选目标', true); return []; }
    if (count > cands.length) count = cands.length;
    let chosen = [];
    const isLocal = self.control === 'local' || (self.control !== 'remote' && self.isHuman);
    if (isLocal) {
      chosen = await new Promise(resolve => {
        openModal({
          title: skill.name, subtitle: `选择 ${count} 名角色`, wide: true, closable: true,
          body: `<div class="choose-grid" id="wsTargetGrid">${cands.map((q, i) => `<div class="choose-card" data-i="${i}"><div class="cc-name">${esc(q.name)}</div><div class="cc-meta">${esc(q.hero)} · ${Math.max(0, q.hp)}/${q.maxHp}</div></div>`).join('')}</div>`,
          build: (content, close) => {
            const sel = new Set();
            const grid = content.querySelector('#wsTargetGrid');
            const actions = content.querySelector('.modal-actions');
            const ok = document.createElement('button');
            ok.className = 'btn primary';
            ok.textContent = '确定';
            ok.disabled = true;
            const render = () => {
              grid.querySelectorAll('.choose-card').forEach(el => el.classList.toggle('on', sel.has(Number(el.dataset.i))));
              ok.disabled = sel.size !== count;
            };
            grid.querySelectorAll('.choose-card').forEach(el => {
              el.onclick = () => {
                const i = Number(el.dataset.i);
                if (sel.has(i)) sel.delete(i);
                else if (sel.size >= count) { toast(`最多选择 ${count} 名角色`, true); return; }
                else sel.add(i);
                sound('click'); render();
              };
            });
            ok.onclick = () => close([...sel].map(i => cands[i]));
            const cancel = document.createElement('button');
            cancel.className = 'btn ghost';
            cancel.textContent = '取消';
            cancel.onclick = () => close(null);
            actions.appendChild(cancel);
            actions.appendChild(ok);
            render();
          },
        }).then(resolve);
      });
      if (!chosen) chosen = [];
    } else {
      chosen = cands.filter(p => isEnemy(self, p)).slice(0, count);
      if (!chosen.length) chosen = cands.slice(0, count);
      await sleep(260);
    }
    vars[varName] = count === 1 ? (chosen[0] || null) : chosen.slice();
    if (count === 1 && chosen[0]) vars['目标1'] = chosen[0];
    if (count === 2) { vars['目标1'] = chosen[0] || null; vars['目标2'] = chosen[1] || null; }
    if (count > 1) vars['目标组'] = chosen.slice();
    vars['目标数'] = chosen.length;
    return chosen;
  };
  W.chooseOption = async (labels) => {
    const list = Array.isArray(labels) ? labels : ['选项一', '选项二'];
    const isLocal = self.control === 'local' || (self.control !== 'remote' && self.isHuman);
    if (!isLocal) { await sleep(260); return 0; }
    const res = await openModal({
      title: skill.name, subtitle: '请选择一项',
      body: `<p>${list.map((x, i) => `${i + 1}. ${esc(x)}`).join('<br>')}</p>`,
      buttons: list.map((x, i) => ({ text: String(x), value: i, cls: i === 0 ? 'primary' : '' })),
    });
    return res == null ? 0 : Number(res);
  };
  W.useVirtual = async (target, cardName) => {
    const name = String(cardName || '杀');
    const isBasic = ['杀', '火杀', '闪', '桃'].includes(name);
    const virtual = {
      name, sub: name, type: isBasic ? '基本' : '锦囊', virtual: true,
      suit: '', point: '', red: false, _usedAs: null, _converted: false, _isFire: name === '火杀',
    };
    let realTarget = target;
    if (['桃'].includes(name)) realTarget = self;
    await resolveCard(self, virtual, realTarget, {});
  };
  W.giveCards = async (p, n) => {
    if (!p || !p.alive || p === self) return;
    const count = Math.min(self.hand.length, Math.max(0, Math.floor(W.V(n))));
    if (!count) return;
    let cards = [];
    const isLocal = self.control === 'local' || (self.control !== 'remote' && self.isHuman);
    if (isLocal) {
      cards = await new Promise(resolve => {
        openModal({
          title: skill.name, subtitle: `选择 ${count} 张手牌交给 ${p.name}`, wide: true, closable: true,
          body: `<div class="choose-grid" id="wsGiveGrid">${self.hand.map((c, i) => `<div class="choose-card" data-i="${i}"><div class="cc-name">${esc(c.name)}</div><div class="cc-meta">${esc(c.suit)}${esc(c.point)}</div></div>`).join('')}</div>`,
          build: (content, close) => {
            const sel = new Set();
            const grid = content.querySelector('#wsGiveGrid');
            const actions = content.querySelector('.modal-actions');
            const ok = document.createElement('button');
            ok.className = 'btn primary'; ok.textContent = '交给对方'; ok.disabled = true;
            const render = () => {
              grid.querySelectorAll('.choose-card').forEach(el => el.classList.toggle('on', sel.has(Number(el.dataset.i))));
              ok.disabled = sel.size !== count;
            };
            grid.querySelectorAll('.choose-card').forEach(el => {
              el.onclick = () => {
                const i = Number(el.dataset.i);
                if (sel.has(i)) sel.delete(i);
                else if (sel.size >= count) { toast(`最多选择 ${count} 张`, true); return; }
                else sel.add(i);
                sound('click'); render();
              };
            });
            ok.onclick = () => close([...sel].map(i => self.hand[i]));
            const cancel = document.createElement('button');
            cancel.className = 'btn ghost'; cancel.textContent = '取消';
            cancel.onclick = () => close(null);
            actions.appendChild(cancel); actions.appendChild(ok);
            render();
          },
        }).then(resolve);
      });
      if (!cards) cards = [];
    } else {
      cards = self.hand.slice(0, count);
      await sleep(200);
    }
    cards = cards.filter(Boolean);
    if (!cards.length) return;
    cards.forEach(c => {
      const i = self.hand.indexOf(c);
      if (i >= 0) self.hand.splice(i, 1);
    });
    p.hand.push(...cards);
    addLog(`${self.name} 将 ${cards.length} 张手牌交给 ${p.name}。`, 'skill');
    renderAll();
    await sleep(240);
  };
  W.skipPhase = async (p, phase) => {
    if (!p) return;
    if (phase === 'draw') p.flags.skipDraw = true;
    else p.flags.skipPlay = true;
    addLog(`${p.name} 将跳过${phase === 'draw' ? '摸牌' : '出牌'}阶段。`, 'skill');
    renderAll();
    await sleep(160);
  };
  W.extraTurn = async (p) => {
    if (!p) return;
    G.pendingExtraTurn = G.players.indexOf(p);
    addLog(`${p.name} 将获得一个额外回合。`, 'skill');
    renderAll();
    await sleep(160);
  };
  W.fmt = (text) => wsFmt(text, self, W.ctx, vars);
  W.api = { drawCard, drawCards, discardCards, dealDamage, loseHp, heal: null, addLog, renderAll, sleep, openModal, esc };
  return W;
}

/* ---------- 主动技 ---------- */
async function wsRunCustomActive(p, skillName) {
  const info = CUSTOM_SKILL_MAP[skillName];
  if (!info || !p) return;
  const skill = info.skill;
  if (!skill.handlers || !skill.handlers.active) { toast('这个技能没有主动触发的积木', true); return; }
  if (skill.oncePerTurn) {
    const key = 'wsUsed_' + skill.name;
    if (p.flags[key]) { toast('本回合已经发动过了', true); return; }
    p.flags[key] = true;
  }
  G.isAnimating = true;
  G.actionState = freshActionState();
  renderAll();
  addLog(`${p.name} 发动【${skill.name}】`, 'skill');
  sound('skill');
  try {
    await skill.handlers.active(wsMakeW(p, skill, { self: p, skillName: skill.name }));
  } catch (e) {
    if (e !== WS_STOP) {
      console.error(e);
      addLog(`【${skill.name}】积木脚本出错：${e && e.message ? e.message : e}`, 'sys');
      toast('技能脚本出错：' + (e && e.message ? e.message : e), true);
    }
  }
  G.isAnimating = false;
  renderAll();
  if (typeof publishState === 'function' && isOnlineHost()) publishState(true);
}
const _v12OrigSkillUsability = skillUsability;
skillUsability = function (p, s) {
  const info = CUSTOM_SKILL_MAP[s];
  if (info) {
    const sk = info.skill;
    if (!sk.handlers || !sk.handlers.active) return { can: false, reason: '这是触发/转化技能' };
    if (sk.oncePerTurn && p.flags['wsUsed_' + s]) return { can: false, reason: '本回合已发动' };
    return { can: true };
  }
  return _v12OrigSkillUsability(p, s);
};
const _v12OrigStartSkill = startSkill;
startSkill = function (skillName) {
  if (CUSTOM_SKILL_MAP[skillName]) {
    const p = G.players[0];
    if (!p || !p.alive || G.gameOver || G.quit) return;
    if (G.current !== 0 || G.phase !== '出牌' || G.isAnimating || G.turnEnding || G.awaitingResponse || G.modalOpen) return;
    const use = skillUsability(p, skillName);
    if (!use.can) { toast(use.reason || '现在无法发动', true); return; }
    if (typeof isOnlineGuest === 'function' && isOnlineGuest()) {
      // 联机客机：把“发动自定义主动技”交给房主结算
      if (!NET.currentRequest || NET.currentRequest.kind !== 'play') { toast('等待房主同步', true); return; }
      const AS = G.actionState;
      AS.type = 'skill';
      AS.skillName = skillName;
      AS.maxTargets = 0;
      AS.selectedTargets = [];
      guestSendPlayAction();
      return;
    }
    wsRunCustomActive(p, skillName);
    return;
  }
  return _v12OrigStartSkill(skillName);
};
const _v12OrigApplyRemoteSkillAction = applyRemoteSkillAction;
applyRemoteSkillAction = async function (p, action) {
  const info = action && CUSTOM_SKILL_MAP[action.skill];
  if (info) {
    if (!isOnlineHost() || !p || p.control !== 'remote' || !p.alive) return false;
    if (G.quit || G.gameOver || G.players[G.current] !== p || G.phase !== '出牌') return false;
    if (!HEROES[p.hero] || !HEROES[p.hero].skills.includes(action.skill)) return false;
    await wsRunCustomActive(p, action.skill);
    return true;
  }
  return _v12OrigApplyRemoteSkillAction(p, action);
};

/* ---------- 转化技：接入原有转换/响应系统 ---------- */
function wsCardMatchesRule(card, rule) {
  if (!card || !rule) return false;
  const from = rule.from || {};
  if (rule.to === '杀' && isShaCard(card)) return false;
  if (rule.to === '火杀' && (card.sub === '火杀' || card._usedAs === '火杀')) return false;
  if (rule.to === '闪' && card.sub === '闪') return false;
  if (rule.to === '桃' && card.sub === '桃') return false;
  if (rule.to === '无懈可击' && card.sub === '无懈可击') return false;
  if (rule.to === '过河拆桥' && card.sub === '过河拆桥') return false;
  if (from.color === 'red' && !card.red) return false;
  if (from.color === 'black' && card.red) return false;
  if (from.suit && card.suit !== from.suit) return false;
  if (from.name && card.sub !== from.name && card.name !== from.name) return false;
  return true;
}
const _v12OrigGetConversion = getConversion;
getConversion = function (card, actor = null) {
  const p = actor || G.players[0];
  const rules = p && CUSTOM_CONVERSIONS[p.hero];
  if (rules && rules.length && card) {
    for (const rule of rules) {
      if (!rule || !rule.to) continue;
      if (rule.outsideOnly && G.current === G.players.indexOf(p)) continue;
      if (wsCardMatchesRule(card, rule)) {
        return { sub: rule.to, label: rule.to, isFire: rule.to === '火杀' };
      }
    }
  }
  return _v12OrigGetConversion(card, actor);
};
const _v12OrigResponseEntries = responseEntries;
responseEntries = function (player, type, extra = {}) {
  const list = _v12OrigResponseEntries(player, type, extra);
  const rules = player && CUSTOM_CONVERSIONS[player.hero];
  if (!rules || !rules.length || !player.hand) return list;
  const outsideTurn = G.current !== G.players.indexOf(player);
  const want = type === '杀' ? ['杀', '火杀'] : [type];
  player.hand.forEach((c) => {
    rules.forEach(rule => {
      if (!rule || !want.includes(rule.to)) return;
      if (rule.outsideOnly && !outsideTurn) return;
      if (!wsCardMatchesRule(c, rule)) return;
      if (list.some(e => e.card === c)) return;
      list.push({ card: c, as: rule.to, note: '转化', weight: 2 });
    });
  });
  return list;
};

/* ---------- 联机同步自定义武将 ---------- */
const _v12OrigSendNet = sendNet;
sendNet = function (msg) {
  try {
    if (msg && typeof msg === 'object' && isOnlineHost() && ['welcome', 'start', 'draft_offer', 'lobby'].includes(msg.t)) {
      msg.customHeroes = wsGetSyncedDefs();
    }
  } catch (e) { /* 忽略 */ }
  return _v12OrigSendNet(msg);
};
const _v12OrigHandleGuestMessage = handleGuestMessage;
handleGuestMessage = function (msg) {
  try {
    if (msg && Array.isArray(msg.customHeroes) && msg.customHeroes.length) wsSyncedRegister(msg.customHeroes);
  } catch (e) { console.warn('[工坊] 应用房主武将失败', e); }
  return _v12OrigHandleGuestMessage(msg);
};

/* ============================================================
   3. 工坊界面
   ============================================================ */
const WS_EDIT = {
  view: 'empty',       // empty | editor | builtin
  hero: null,
  originalName: null,
  skillIdx: 0,
  sel: { owner: 'root', body: 'body' },
  condSel: null,       // 选中的条件凹槽 {ownerId, field}
  undo: [],
  dirty: false,
  builtinHero: null,
};
function wsCurrentSkill() {
  if (!WS_EDIT.hero || !WS_EDIT.hero.skills) return null;
  return WS_EDIT.hero.skills[WS_EDIT.skillIdx] || null;
}
function wsNewSkill(name, kind) {
  return {
    name: name || '新技能', desc: '', kind: kind || '主动',
    oncePerTurn: kind === '主动',
    convert: { from: { color: 'red' }, to: '杀', outsideOnly: false },
    blocks: [],
  };
}
function wsMakeNewHero() {
  return {
    name: '', title: '自定义武将', kingdom: '群', gender: 'male', hp: 4, portrait: '',
    globals: [],
    skills: [wsNewSkill('新技能', '主动')],
  };
}
function openWorkshop() {
  G.quit = false;
  G.gameOver = false;
  closeAllOverlays();
  WS_EDIT.view = 'empty';
  WS_EDIT.hero = null;
  WS_EDIT.originalName = null;
  WS_EDIT.undo = [];
  wsRenderAll();
  navTo('screen-workshop');
}
function workshopBack() {
  if (WS_EDIT.dirty && WS_EDIT.hero && !window.confirm('还有未保存的修改，确定返回主页吗？')) return;
  WS_EDIT.dirty = false;
  navTo('screen-home');
}
function wsMarkDirty() { WS_EDIT.dirty = true; }
function wsPushUndo() {
  const sk = wsCurrentSkill();
  if (!sk) return;
  WS_EDIT.undo.push(JSON.stringify(sk.blocks || []));
  if (WS_EDIT.undo.length > 40) WS_EDIT.undo.shift();
}
function wsUndo() {
  const sk = wsCurrentSkill();
  if (!sk || !WS_EDIT.undo.length) { toast('没有可撤销的操作', true); return; }
  sk.blocks = JSON.parse(WS_EDIT.undo.pop());
  wsMarkDirty();
  wsRenderCanvas();
  sound('click');
}
function wsFindBlock(id, blocks) {
  const arr = blocks || (wsCurrentSkill() ? wsCurrentSkill().blocks : []);
  for (const b of arr) {
    if (!b) continue;
    if (b.id === id) return b;
    for (const list of Object.values(b.bodies || {})) {
      const inBody = wsFindBlock(id, list);
      if (inBody) return inBody;
    }
    for (const f of Object.values(b.fields || {})) {
      if (f && typeof f === 'object' && f.type) {
        if (f.id === id) return f;
        const inField = wsFindBlock(id, [f]);
        if (inField) return inField;
      }
    }
  }
  return null;
}
function wsFindParent(id, blocks, parent) {
  const arr = blocks || (wsCurrentSkill() ? wsCurrentSkill().blocks : []);
  for (let i = 0; i < arr.length; i++) {
    const b = arr[i];
    if (!b) continue;
    if (b.id === id) return { arr, index: i, parent: parent || null };
    for (const [bk, list] of Object.entries(b.bodies || {})) {
      if (!Array.isArray(list)) continue;
      const r = wsFindParent(id, list, b);
      if (r) return r;
    }
    for (const [fk, f] of Object.entries(b.fields || {})) {
      if (f && typeof f === 'object' && f.type && f.id) {
        const r = wsFindParent(id, [f], b);
        if (r) return { ...r, fieldKey: fk, fieldOwner: b };
      }
    }
  }
  return null;
}
function wsContainsBlock(rootBlocks, id) {
  return !!wsFindBlock(id, rootBlocks);
}
/* 判断 blockId 是否位于 targetId 这个积木的内部（用于防止把积木拖进自己的子积木） */
function wsBlockHasDescendant(blockId, targetId) {
  if (!blockId || !targetId) return false;
  if (blockId === targetId) return true;
  const block = wsFindBlock(blockId);
  if (!block) return false;
  const walk = (b) => {
    if (!b) return false;
    if (b.id === targetId) return true;
    const bodies = b.bodies || {};
    if (Object.values(bodies).some(list => Array.isArray(list) && list.some(walk))) return true;
    const fields = b.fields || {};
    if (Object.values(fields).some(f => f && typeof f === 'object' && f.type && walk(f))) return true;
    return false;
  };
  return walk(block);
}
function wsFindTargetArray(ownerId, bodyKey) {
  if (ownerId === 'root') {
    const sk = wsCurrentSkill();
    if (!sk) return null;
    sk.blocks = sk.blocks || [];
    return sk.blocks;
  }
  const owner = wsFindBlock(ownerId);
  if (!owner) return null;
  owner.bodies = owner.bodies || {};
  if (!Array.isArray(owner.bodies[bodyKey])) owner.bodies[bodyKey] = [];
  return owner.bodies[bodyKey];
}
function wsCreateBlock(type) {
  const def = WS_DEF_MAP[type];
  if (!def) return null;
  const fields = {};
  Object.entries(def.fields || {}).forEach(([k, f]) => {
    if (f.kind === 'gvar') {
      const opts = wsGlobalOptions(!!f.write);
      fields[k] = opts.length ? opts[0][0] : '';
    } else {
      fields[k] = wsClone(f.def !== undefined ? f.def : '');
    }
  });
  const bodies = {};
  (def.bodies || []).forEach(b => { bodies[b] = []; });
  return { id: wsNewId(), type, fields, bodies };
}
function wsGlobalOptions(writeOnly) {
  const hero = WS_EDIT.hero;
  const list = (hero && hero.globals) || [];
  return list
    .filter(g => g && g.name)
    .filter(g => !writeOnly || g.kind === 'manual')
    .map(g => [g.name, g.name + (g.kind === 'manual' ? '（手动变量）' : '')]);
}
function wsFieldOptions(kind) {
  if (kind === 'player') return WS_PLAYER_OPTIONS;
  if (kind === 'playerset') return WS_PLAYER_SET_OPTIONS;
  return [];
}
function wsSelectHtml(attrs, options, value, cls) {
  return `<select ${attrs} class="${cls || ''}">${options.map(([v, label]) => `<option value="${esc(v)}" ${String(value) === String(v) ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select>`;
}
function wsCondSlotHtml(block, key) {
  const child = (block.fields || {})[key];
  return `<span class="ws-slot slot-cond" data-owner-id="${block.id}" data-field="${key}">${child ? wsBlockHtml(child, true) : '<span class="slot-ph">＋条件</span>'}</span>`;
}
function wsFieldHtml(block, key, fdef) {
  const f = fdef || { kind: 'text' };
  const value = (block.fields || {})[key];
  const attrs = `data-block="${block.id}" data-field="${key}"`;
  switch (f.kind) {
    case 'player':
    case 'playerset':
      return `<span class="ws-slot">${wsSelectHtml(attrs, wsFieldOptions(f.kind), value)}</span>`;
    case 'select':
      return `<span class="ws-slot">${wsSelectHtml(attrs, f.options || [], value)}</span>`;
    case 'var':
      return `<span class="ws-slot">${wsSelectHtml(attrs, WS_VARS.map(v => [v, v]), value || '临时A')}</span>`;
    case 'gvar': {
      const opts = wsGlobalOptions(!!f.write);
      if (!opts.length) return `<span class="ws-slot"><span class="slot-ph">${f.write ? '先定义手动变量' : '先定义全局变量'}</span></span>`;
      return `<span class="ws-slot">${wsSelectHtml(attrs, opts, value || opts[0][0])}</span>`;
    }
    case 'number': {
      const wide = String(value == null ? '' : value).length > 3 ? ' wide' : '';
      const varNames = [...WS_VARS, ...wsGlobalOptions().map(o => o[0])];
      const tip = '可填数字，也可填变量名：' + varNames.slice(0, 16).join('、');
      return `<span class="ws-slot"><input ${attrs} class="num${wide}" value="${esc(value == null ? '' : value)}" title="${esc(tip)}" spellcheck="false"></span>`;
    }
    case 'text':
      return `<span class="ws-slot"><input ${attrs} class="name" value="${esc(value == null ? '' : value)}" spellcheck="false"></span>`;
    case 'script':
      return `<div style="width:100%;margin-top:4px"><textarea ${attrs} class="ws-script-input" spellcheck="false">${esc(value == null ? '' : value)}</textarea></div>`;
    case 'cond':
      return wsCondSlotHtml(block, key);
    default:
      return `<span class="ws-slot"><input ${attrs} class="name" value="${esc(value == null ? '' : value)}" spellcheck="false"></span>`;
  }
}
function wsTitleHtml(block) {
  const def = WS_DEF_MAP[block.type];
  if (!def) return '<span class="ws-chip">未知积木</span>';
  return String(def.title).split(/(%[A-Za-z0-9_]+%)/g).map(part => {
    const m = /^%([A-Za-z0-9_]+)%$/.exec(part);
    if (!m) return part ? `<span class="ws-chip">${esc(part)}</span>` : '';
    return wsFieldHtml(block, m[1], (def.fields || {})[m[1]]);
  }).join('');
}
function wsBlockHtml(block, reporter) {
  const def = WS_DEF_MAP[block.type];
  if (!def) return '';
  const isHat = !!def.hat;
  const isCond = !!def.cond;
  const cls = ['ws-block', 'cat-' + def.cat];
  if (isHat) cls.push('hat');
  if (isCond) cls.push('reporter');
  const tools = `<span class="wb-tools">
      ${!isHat ? '' : ''}
      <span class="wb-tool" data-act="up" title="上移">↑</span>
      <span class="wb-tool" data-act="down" title="下移">↓</span>
      <span class="wb-tool" data-act="dup" title="复制">⧉</span>
      <span class="wb-tool" data-act="del" title="删除">✕</span>
    </span>`;
  const grip = `<span class="wb-grip" data-grip="1" title="拖动">⋮⋮</span>`;
  let html = `<div class="${cls.join(' ')}" data-id="${block.id}">`;
  html += `<div class="wb-main">${grip}<span class="wb-title">${wsTitleHtml(block)}</span>${tools}</div>`;
  if (!reporter) {
    (def.bodies || []).forEach((bk) => {
      if (def.bodyLabels && def.bodyLabels[bk]) html += `<div class="ws-chip" style="padding:2px 10px;font-size:9px;color:rgba(255,255,255,.55)">${esc(def.bodyLabels[bk])}</div>`;
      const list = (block.bodies && block.bodies[bk]) || [];
      html += `<div class="ws-body"><div class="ws-stack ${list.length ? '' : 'empty'}" data-owner="${block.id}" data-body="${bk}">${list.map(b => wsBlockHtml(b)).join('')}</div></div>`;
    });
  }
  html += '</div>';
  return html;
}
function wsRenderHeroList() {
  const box = $('wsHeroList');
  if (!box) return;
  let html = WS_SAVED.length ? '' : '<div style="font-size:10px;color:var(--muted-2);padding:4px 2px">还没有自定义武将</div>';
  WS_SAVED.forEach(pub => {
    const active = WS_EDIT.hero && WS_EDIT.hero.name === pub.name;
    html += `<div class="ws-hero-item ${active ? 'on' : ''}" data-name="${esc(pub.name)}" onclick="wsLoadHero(this.dataset.name)">
      <div class="wh-name">${esc(pub.name)} <span style="font-size:9px;color:var(--muted)">${esc(pub.kingdom || '群')} · ${pub.hp}血</span>
        <span class="wh-del" data-name="${esc(pub.name)}" title="删除" style="margin-left:auto;color:#d89a9a;font-size:10px">✕</span></div>
      <div class="wh-meta">${esc(pub.title || '')}</div>
      <div class="wh-skills">${pub.skills.map(s => esc(s.name)).join(' · ')}</div>
    </div>`;
  });
  box.innerHTML = html;
  box.querySelectorAll('.wh-del').forEach(el => {
    el.addEventListener('click', (ev) => { ev.stopPropagation(); wsDeleteHeroFromList(el.dataset.name); });
  });
}
function wsRenderBuiltinList() {
  const box = $('wsBuiltinList');
  if (!box) return;
  const names = Object.keys(HEROES).filter(h => !CUSTOM_HEROES[h]);
  let html = '';
  names.forEach(h => {
    const data = HEROES[h];
    if (!data) return;
    const active = WS_EDIT.view === 'builtin' && WS_EDIT.builtinHero === h;
    html += `<div class="ws-hero-item builtin ${active ? 'on' : ''}" onclick="wsShowBuiltin('${esc(h).replace(/'/g, "\\'")}')">
      <div class="wh-name">${esc(h)} <span style="font-size:9px;color:var(--muted)">${esc(data.kingdom)} · ${data.hp}血</span></div>
      <div class="wh-skills">${data.skills.map(esc).join(' · ')}</div>
    </div>`;
  });
  box.innerHTML = html;
}
function wsRenderPalette() {
  const body = $('wsPaletteBody');
  if (!body) return;
  let html = '';
  WS_CAT_ORDER.forEach(cat => {
    const defs = WS_BLOCK_DEFS.filter(d => d.cat === cat.key);
    if (!defs.length) return;
    html += `<details class="ws-palette-group" ${cat.open ? 'open' : ''}><summary>${cat.label}</summary><div class="ws-palette-items">`;
    defs.forEach(d => {
      const plain = d.title.replace(/%[A-Za-z0-9_]+%/g, '…');
      html += `<div class="ws-pal-item cat-${d.cat}" data-type="${d.type}" title="${esc(d.title)}">${esc(plain)}${d.cond ? '<small>条件 · 放进凹槽</small>' : d.hat ? '<small>事件 · 放最外层</small>' : ''}</div>`;
    });
    html += '</div></details>';
  });
  html += `<div class="ws-side-note" style="margin-top:10px">小提示：先放事件积木，再把行动积木放进它内部。变量：临时A/B/C、目标1/2/组、判定花色/点数。</div>`;
  body.innerHTML = html;
  body.querySelectorAll('.ws-pal-item').forEach(el => {
    // 只通过 pointerdown/pointerup 处理“点击添加 / 拖动”：
    // 若同时保留 click 监听，单击一次会被 pointerup 和 click 各添加一次（出现两份积木）。
    el.addEventListener('pointerdown', (ev) => {
      const type = el.dataset.type;
      const def = WS_DEF_MAP[type];
      if (!def) return;
      const label = def.title.replace(/%[A-Za-z0-9_]+%/g, '…');
      wsBeginDrag(ev, { kind: 'new', type, cat: def.cat, label });
    });
  });
}
function wsRenderAll() {
  wsRenderHeroList();
  wsRenderBuiltinList();
  wsRenderPalette();
  const empty = $('wsEmpty'), editor = $('wsEditor'), builtin = $('wsBuiltinView');
  if (WS_EDIT.view === 'editor' && WS_EDIT.hero) {
    if (empty) empty.style.display = 'none';
    if (builtin) builtin.style.display = 'none';
    if (editor) editor.style.display = 'flex';
    wsRenderEditor();
  } else if (WS_EDIT.view === 'builtin') {
    if (empty) empty.style.display = 'none';
    if (editor) editor.style.display = 'none';
    if (builtin) builtin.style.display = 'block';
    wsRenderBuiltinView();
  } else {
    if (empty) empty.style.display = 'grid';
    if (editor) editor.style.display = 'none';
    if (builtin) builtin.style.display = 'none';
  }
  const palette = document.querySelector('.ws-palette');
  if (palette) palette.style.display = WS_EDIT.view === 'editor' ? '' : 'none';
}
function wsRenderEditor() {
  wsRenderHeroForm();
  wsRenderSkillTabs();
  wsRenderSkillMeta();
  wsRenderCanvas();
}
function wsRenderHeroForm() {
  const box = $('wsHeroForm');
  if (!box || !WS_EDIT.hero) return;
  const h = WS_EDIT.hero;
  box.innerHTML = `
    <div class="ws-field"><label>武将名</label><input id="wsHeroName" maxlength="10" value="${esc(h.name)}" placeholder="例如：墨家巨子"></div>
    <div class="ws-field"><label>称号</label><input id="wsHeroTitle" maxlength="12" value="${esc(h.title || '')}" placeholder="例如：机关圣手"></div>
    <div class="ws-field"><label>势力</label><select id="wsHeroKingdom">${['蜀', '魏', '吴', '群', '神', '崩'].map(k => `<option ${h.kingdom === k ? 'selected' : ''}>${k}</option>`).join('')}</select></div>
    <div class="ws-field"><label>性别</label><select id="wsHeroGender"><option value="male" ${h.gender !== 'female' ? 'selected' : ''}>男</option><option value="female" ${h.gender === 'female' ? 'selected' : ''}>女</option></select></div>
    <div class="ws-field"><label>体力上限</label><input id="wsHeroHp" type="number" min="1" max="10" value="${Number(h.hp) || 4}"></div>
    <div class="ws-field"><label>头像字（1~2字）</label><input id="wsHeroPortrait" maxlength="2" value="${esc(h.portrait || '')}" placeholder="留空自动取首字"></div>`;
  const bind = (id, fn) => {
    const el = $(id);
    if (!el) return;
    el.addEventListener('input', () => { fn(el.value); wsMarkDirty(); });
    el.addEventListener('change', () => { fn(el.value); wsMarkDirty(); });
  };
  bind('wsHeroName', v => { h.name = v; });
  bind('wsHeroTitle', v => { h.title = v; });
  bind('wsHeroKingdom', v => { h.kingdom = v; });
  bind('wsHeroGender', v => { h.gender = v; });
  bind('wsHeroHp', v => { h.hp = Math.max(1, Math.min(10, Number(v) || 4)); });
  bind('wsHeroPortrait', v => { h.portrait = v.slice(0, 2); });
}
function wsRenderSkillTabs() {
  const box = $('wsSkillTabs');
  if (!box || !WS_EDIT.hero) return;
  let html = '';
  WS_EDIT.hero.skills.forEach((sk, i) => {
    html += `<button class="ws-skill-tab ${i === WS_EDIT.skillIdx ? 'on' : ''}" data-i="${i}" onclick="wsSelectSkill(${i})">
      ${esc(sk.name)} <span class="tab-del" data-close="${i}" title="删除技能">✕</span>
    </button>`;
  });
  html += `<button class="log-mini-btn" onclick="wsAddSkill()">+ 技能</button>
    <span style="font-size:9px;color:var(--muted-2);margin-left:auto">推荐先做一个「主动技」试试</span>`;
  box.innerHTML = html;
  box.querySelectorAll('[data-close]').forEach(el => {
    el.onclick = (ev) => { ev.stopPropagation(); wsDeleteSkill(Number(el.dataset.close)); };
  });
}
function wsRenderSkillMeta() {
  const box = $('wsSkillMeta');
  if (!box) return;
  const sk = wsCurrentSkill();
  if (!sk) { box.innerHTML = '<div class="dim">请先添加技能</div>'; return; }
  const kinds = ['主动', '触发', '转化'];
  box.innerHTML = `
    <div class="ws-field"><label>技能名</label><input id="wsSkillName" maxlength="12" value="${esc(sk.name)}"></div>
    <div class="ws-field"><label>类型</label><select id="wsSkillKind">${kinds.map(k => `<option value="${k}" ${sk.kind === k ? 'selected' : ''}>${k === '主动' ? '主动技（面板发动）' : k === '触发' ? '触发/锁定技（按事件自动）' : '转化技（当另一张牌用）'}</option>`).join('')}</select></div>
    <div class="ws-field"><label>限制</label><label style="display:flex;align-items:center;gap:5px;font-size:11px;color:var(--muted);padding-top:6px"><input type="checkbox" id="wsSkillOnce" ${sk.oncePerTurn ? 'checked' : ''} style="accent-color:var(--gold)"> 每回合限一次</label></div>
    <div class="ws-field" id="wsConvertRow" style="display:${sk.kind === '转化' ? 'flex' : 'none'};flex-direction:row;gap:6px;align-items:flex-end;flex-wrap:wrap"></div>
    <div class="ws-field wide"><label>技能描述</label><textarea id="wsSkillDesc" rows="2" maxlength="400">${esc(sk.desc || '')}</textarea></div>`;
  const bind = (id, fn) => {
    const el = $(id);
    if (!el) return;
    el.addEventListener('input', () => { fn(el.value); wsMarkDirty(); });
    el.addEventListener('change', () => { fn(el.value); wsMarkDirty(); });
  };
  bind('wsSkillName', v => { sk.name = v; wsRenderSkillTabs(); });
  bind('wsSkillKind', v => { sk.kind = v; wsMarkDirty(); wsRenderSkillMeta(); });
  bind('wsSkillOnce', () => { sk.oncePerTurn = $('wsSkillOnce').checked; wsMarkDirty(); });
  bind('wsSkillDesc', v => { sk.desc = v; });
  const convRow = $('wsConvertRow');
  if (convRow && sk.kind === '转化') {
    if (!sk.convert) sk.convert = { from: { color: 'red' }, to: '杀', outsideOnly: false };
    const c = sk.convert;
    convRow.innerHTML = `
      <div class="ws-field"><label>条件</label><select id="wsConvFrom">${[['red', '红色牌'], ['black', '黑色牌'], ['any', '任意牌'], ['heart', '♥ 红桃'], ['diamond', '♦ 方块'], ['club', '♣ 梅花'], ['spade', '♠ 黑桃']].map(([v, l]) => `<option value="${v}" ${((c.from && c.from.color === v) || (c.from && c.from.suit && (v === 'heart' && c.from.suit === '♥') || (v === 'diamond' && c.from.suit === '♦') || (v === 'club' && c.from.suit === '♣') || (v === 'spade' && c.from.suit === '♠'))) ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="ws-field"><label>视为</label><select id="wsConvTo">${['杀', '火杀', '闪', '桃', '过河拆桥', '无懈可击'].map(v => `<option ${c.to === v ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      <div class="ws-field"><label>限制</label><label style="display:flex;gap:4px;font-size:10px;color:var(--muted);padding-top:6px"><input type="checkbox" id="wsConvOutside" ${c.outsideOnly ? 'checked' : ''} style="accent-color:var(--gold)"> 仅回合外</label></div>`;
    const fromEl = $('wsConvFrom'), toEl = $('wsConvTo'), outEl = $('wsConvOutside');
    const apply = () => {
      const v = fromEl.value;
      const from = {};
      if (v === 'red' || v === 'black' || v === 'any') from.color = v;
      else from.suit = { heart: '♥', diamond: '♦', club: '♣', spade: '♠' }[v];
      sk.convert = { from, to: toEl.value, outsideOnly: !!outEl.checked };
      wsMarkDirty();
    };
    fromEl.addEventListener('change', apply);
    toEl.addEventListener('change', apply);
    outEl.addEventListener('change', apply);
  }
}
function wsRenderCanvas() {
  const box = $('wsCanvas');
  const sk = wsCurrentSkill();
  if (!box || !sk) return;
  sk.blocks = sk.blocks || [];
  const gs = wsGlobalOptions().map(o => o[0]);
  if ($('wsCanvasHint')) {
    $('wsCanvasHint').textContent = gs.length
      ? `数字框可填变量：${[...WS_VARS.slice(0, 5), ...gs].slice(0, 14).join('、')}；全局变量可在上方“全局变量”里编辑`
      : '从右侧积木盒拖入或点击添加；数字框可填：临时A/B/C、目标1/2/组、判定花色/点数';
  }
  if ($('wsGlobalCount')) $('wsGlobalCount').textContent = gs.length ? `(${gs.length})` : '';
  let html = `<div class="ws-stack ${sk.blocks.length ? '' : 'empty'}" data-owner="root" data-body="body">${sk.blocks.map(b => wsBlockHtml(b)).join('')}</div>`;
  if (!sk.blocks.length) html = `<div class="ws-canvas-empty">这个技能还没有积木。<br>从右侧「事件积木」开始，例如「主动技 · 出牌阶段发动」，<br>然后把「行动积木」放进它内部。</div>` + html;
  box.innerHTML = html;
  wsBindCanvasEvents(box);
  wsUpdateSelHighlight();
}
function wsBindCanvasEvents(box) {
  box.querySelectorAll('[data-grip]').forEach(el => {
    el.addEventListener('pointerdown', (ev) => {
      const blockEl = el.closest('.ws-block');
      if (!blockEl) return;
      const def = WS_DEF_MAP[(wsFindBlock(blockEl.dataset.id) || {}).type];
      if (!def) return;
      wsBeginDrag(ev, { kind: 'move', blockId: blockEl.dataset.id, cat: def.cat, label: def.title.replace(/%[A-Za-z0-9_]+%/g, '…') });
    });
  });
  box.querySelectorAll('.wb-tool').forEach(el => {
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const blockEl = el.closest('.ws-block');
      if (!blockEl) return;
      wsBlockTool(blockEl.dataset.id, el.dataset.act);
    });
  });
  box.querySelectorAll('[data-field]').forEach(el => {
    if (el.tagName === 'SELECT' || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
      el.addEventListener('input', () => {
        const block = wsFindBlock(el.dataset.block);
        if (!block) return;
        block.fields[el.dataset.field] = el.value;
        wsMarkDirty();
      });
      el.addEventListener('change', () => {
        const block = wsFindBlock(el.dataset.block);
        if (!block) return;
        block.fields[el.dataset.field] = el.value;
        wsMarkDirty();
      });
    }
  });
  box.onclick = (ev) => {
    if (ev.target.closest('input, select, textarea, button, .wb-tool, [data-grip]')) return;
    const condSlot = ev.target.closest('.ws-slot.slot-cond');
    if (condSlot) {
      WS_EDIT.condSel = { ownerId: condSlot.dataset.ownerId, field: condSlot.dataset.field };
      wsUpdateSelHighlight();
      sound('click');
      toast('已选中条件凹槽：点右侧的「条件积木」即可放入');
      return;
    }
    const stack = ev.target.closest('.ws-stack');
    if (!stack) return;
    WS_EDIT.sel = { owner: stack.dataset.owner, body: stack.dataset.body };
    WS_EDIT.condSel = null;
    wsUpdateSelHighlight();
    sound('click');
  };
}
function wsUpdateSelHighlight() {
  const box = $('wsCanvas');
  if (!box) return;
  box.querySelectorAll('.ws-stack').forEach(stack => {
    const on = stack.dataset.owner === WS_EDIT.sel.owner && stack.dataset.body === WS_EDIT.sel.body;
    stack.classList.toggle('sel-target', on);
  });
  box.querySelectorAll('.ws-slot.slot-cond').forEach(slot => {
    const on = !!WS_EDIT.condSel && slot.dataset.ownerId === WS_EDIT.condSel.ownerId && slot.dataset.field === WS_EDIT.condSel.field;
    slot.classList.toggle('cond-sel', on);
  });
}
function wsBlockTool(id, act) {
  const sk = wsCurrentSkill();
  if (!sk) return;
  const found = wsFindParent(id);
  wsPushUndo();
  if (act === 'del') {
    if (found) { found.arr.splice(found.index, 1); if (found.fieldOwner) found.fieldOwner.fields[found.fieldKey] = null; }
    if (WS_EDIT.sel.owner === id) WS_EDIT.sel = { owner: 'root', body: 'body' };
  } else if (act === 'dup') {
    const target = wsFindBlock(id);
    if (target) {
      const copy = wsClone(target);
      const reid = (b) => { b.id = wsNewId(); Object.values(b.bodies || {}).forEach(arr => arr.forEach(reid)); Object.values(b.fields || {}).forEach(f => { if (f && typeof f === 'object' && f.type) reid(f); }); };
      reid(copy);
      if (found) found.arr.splice(found.index + 1, 0, copy);
    }
  } else if ((act === 'up' || act === 'down') && found) {
    const dir = act === 'up' ? -1 : 1;
    const j = found.index + dir;
    if (j >= 0 && j < found.arr.length) {
      const tmp = found.arr[j]; found.arr[j] = found.arr[found.index]; found.arr[found.index] = tmp;
    }
  }
  wsMarkDirty();
  wsRenderCanvas();
  sound('click');
}
function wsSelectSkill(i) {
  WS_EDIT.skillIdx = i;
  WS_EDIT.sel = { owner: 'root', body: 'body' };
  WS_EDIT.condSel = null;
  wsRenderSkillTabs();
  wsRenderSkillMeta();
  wsRenderCanvas();
}
function wsAddSkill() {
  if (!WS_EDIT.hero) return;
  let n = WS_EDIT.hero.skills.length + 1;
  let name = '新技能' + n;
  while (WS_EDIT.hero.skills.some(s => s.name === name)) name = '新技能' + (++n);
  WS_EDIT.hero.skills.push(wsNewSkill(name, '主动'));
  WS_EDIT.skillIdx = WS_EDIT.hero.skills.length - 1;
  wsMarkDirty();
  wsRenderSkillTabs();
  wsRenderSkillMeta();
  wsRenderCanvas();
}
function wsDeleteSkill(i) {
  if (!WS_EDIT.hero || WS_EDIT.hero.skills.length <= 1) { toast('至少保留一个技能', true); return; }
  if (!window.confirm('删除技能「' + WS_EDIT.hero.skills[i].name + '」？')) return;
  WS_EDIT.hero.skills.splice(i, 1);
  WS_EDIT.skillIdx = Math.max(0, Math.min(WS_EDIT.skillIdx, WS_EDIT.hero.skills.length - 1));
  wsMarkDirty();
  wsRenderSkillTabs();
  wsRenderSkillMeta();
  wsRenderCanvas();
}
function wsClearSkillBlocks() {
  const sk = wsCurrentSkill();
  if (!sk || !sk.blocks.length) return;
  if (!window.confirm('清空当前技能的所有积木？')) return;
  wsPushUndo();
  sk.blocks = [];
  wsMarkDirty();
  wsRenderCanvas();
}
function wsSelectedTarget() {
  let t = WS_EDIT.sel || { owner: 'root', body: 'body' };
  if (t.owner !== 'root' && !wsFindBlock(t.owner)) t = { owner: 'root', body: 'body' };
  return t;
}
function wsAddBlockFromPalette(type) {
  const def = WS_DEF_MAP[type];
  if (!def) return;
  if (!WS_EDIT.hero) { toast('请先新建或选择一个武将', true); return; }
  if (type === 'act_set_gvar' || type === 'act_add_gvar') {
    if (!wsGlobalOptions(true).length) { toast('请先点画布上方的“全局变量”，定义一个“手动变量”', true); return; }
  }
  if (type === 'cond_gvar' && !wsGlobalOptions().length) {
    toast('请先点画布上方的“全局变量”定义变量', true);
    return;
  }
  if (def.hat) {
    const sk = wsCurrentSkill();
    if (!sk) return;
    if (sk.blocks.some(b => b.type === 'hat_active') && type === 'hat_active') { toast('主动技事件每技能只能放一个', true); return; }
    wsPushUndo();
    const block = wsCreateBlock(type);
    sk.blocks.push(block);
    WS_EDIT.sel = { owner: block.id, body: 'body' };
    wsMarkDirty();
    wsRenderCanvas();
    sound('click');
    return;
  }
  if (def.cond) {
    const cs = WS_EDIT.condSel;
    if (cs) {
      const owner = wsFindBlock(cs.ownerId);
      if (owner) {
        wsPushUndo();
        owner.fields[cs.field] = wsCreateBlock(type);
        WS_EDIT.condSel = null;
        wsMarkDirty();
        wsRenderCanvas();
        sound('click');
        return;
      }
    }
    toast('条件积木要拖进「如果」的凹槽；先点一下凹槽再点条件积木', true);
    return;
  }
  const target = wsSelectedTarget();
  if (target.owner === 'root') { toast('请先添加事件积木，并点击它内部再添加行动积木', true); return; }
  const arr = wsFindTargetArray(target.owner, target.body);
  if (!arr) return;
  wsPushUndo();
  arr.push(wsCreateBlock(type));
  wsMarkDirty();
  wsRenderCanvas();
  sound('click');
}

/* ---------- 拖拽 ---------- */
let WS_DRAG = null;
function wsBeginDrag(ev, payload) {
  if (ev.button !== undefined && ev.button !== 0) return;
  ev.preventDefault();
  const startX = ev.clientX, startY = ev.clientY;
  let started = false;
  let ghost = null;
  let lastTarget = null;
  const move = (e2) => {
    if (!started) {
      if (Math.hypot(e2.clientX - startX, e2.clientY - startY) < 6) return;
      started = true;
      ghost = document.createElement('div');
      ghost.className = 'ws-drag-ghost ws-pal-item cat-' + payload.cat;
      ghost.textContent = payload.label;
      document.body.appendChild(ghost);
      sound('click');
    }
    ghost.style.left = (e2.clientX + 12) + 'px';
    ghost.style.top = (e2.clientY + 10) + 'px';
    const t = wsDropTargetAt(e2.clientX, e2.clientY);
    if (t !== lastTarget) {
      wsClearDropHighlight();
      lastTarget = t;
      if (t) {
        const el = t.el;
        if (el) el.classList.add('drop-target');
      }
    }
    e2.preventDefault();
  };
  const up = (e2) => {
    document.removeEventListener('pointermove', move);
    if (ghost) ghost.remove();
    wsClearDropHighlight();
    const target = wsDropTargetAt(e2.clientX, e2.clientY);
    WS_DRAG = null;
    if (!started) {
      if (payload.kind === 'new') wsAddBlockFromPalette(payload.type);
      return;
    }
    if (!target) return;
    wsDropBlock(payload, target);
  };
  document.addEventListener('pointermove', move, { passive: false });
  document.addEventListener('pointerup', up, { once: true });
}
function wsDropTargetAt(x, y) {
  const el = document.elementFromPoint(x, y);
  if (!el) return null;
  const slot = el.closest('.ws-slot.slot-cond');
  if (slot) return { kind: 'cond', el: slot, ownerId: slot.dataset.ownerId, field: slot.dataset.field };
  const stack = el.closest('.ws-stack');
  if (stack) return { kind: 'stack', el: stack, ownerId: stack.dataset.owner, body: stack.dataset.body, x, y };
  return null;
}
function wsClearDropHighlight() {
  document.querySelectorAll('.ws-stack.drop-target, .ws-slot.drop-hint').forEach(el => el.classList.remove('drop-target', 'drop-hint'));
  document.querySelectorAll('.ws-drop-line').forEach(el => el.remove());
}
function wsDropBlock(payload, target) {
  const sk = wsCurrentSkill();
  if (!sk) return;
  const block = payload.kind === 'new' ? wsCreateBlock(payload.type) : wsFindBlock(payload.blockId);
  if (!block) return;
  const def = WS_DEF_MAP[block.type];
  if (!def) return;
  if (target.kind === 'cond') {
    if (!def.cond) { toast('只有“条件积木”能放进凹槽', true); return; }
    const owner = wsFindBlock(target.ownerId);
    if (!owner) return;
    if (payload.kind === 'move') {
      const found = wsFindParent(payload.blockId);
      if (found && found.fieldOwner === owner && found.fieldKey === target.field) return;
      if (found) {
        if (found.fieldOwner) found.fieldOwner.fields[found.fieldKey] = null;
        else found.arr.splice(found.index, 1);
      }
    }
    wsPushUndo();
    owner.fields[target.field] = block;
    wsMarkDirty();
    wsRenderCanvas();
    sound('click');
    return;
  }
  if (def.cond) { toast('条件积木要拖进「如果」的凹槽里', true); return; }
  if (def.hat && target.ownerId !== 'root') { toast('事件积木只能放在最外层', true); return; }
  if (!def.hat && target.ownerId === 'root') { toast('行动积木要放进事件积木内部', true); return; }
  if (payload.kind === 'move') {
    if (target.ownerId !== 'root' && wsBlockHasDescendant(payload.blockId, target.ownerId)) { toast('不能把积木放进它自己的内部', true); return; }
  }
  const arr = wsFindTargetArray(target.ownerId, target.body);
  if (!arr) return;
  let index = arr.length;
  const stackEl = target.el;
  if (stackEl) {
    const kids = [...stackEl.children].filter(el => el.classList.contains('ws-block'));
    for (let i = 0; i < kids.length; i++) {
      const r = kids[i].getBoundingClientRect();
      if (target.y < r.top + r.height / 2) { index = i; break; }
    }
  }
  wsPushUndo();
  if (payload.kind === 'move') {
    const found = wsFindParent(payload.blockId);
    if (!found) return;
    let movedBlock = block;
    if (found.fieldOwner) found.fieldOwner.fields[found.fieldKey] = null;
    else {
      if (found.arr === arr && found.index < index) index--;
      found.arr.splice(found.index, 1);
    }
    arr.splice(Math.max(0, Math.min(index, arr.length)), 0, movedBlock);
  } else {
    arr.splice(Math.max(0, Math.min(index, arr.length)), 0, block);
  }
  WS_EDIT.sel = { owner: target.ownerId, body: target.body };
  wsMarkDirty();
  wsRenderCanvas();
  sound('click');
}

/* ---------- 保存 / 导入导出 ---------- */
function wsValidateHero(hero, originalName) {
  if (!hero) return '没有正在编辑的武将';
  const name = String(hero.name || '').trim();
  if (!name) return '请先填写武将名字';
  if (name.length > 10) return '武将名字最多 10 个字';
  if (HEROES[name] && !CUSTOM_HEROES[name] && name !== originalName) return `「${name}」是内置武将，请换一个名字`;
  if (!hero.skills || !hero.skills.length) return '至少需要一个技能';
  const gseen = new Set();
  for (const g of (hero.globals || [])) {
    if (!g) continue;
    const gn = String(g.name == null ? '' : g.name);
    if (!gn.trim()) return '全局变量名不能为空';
    if (gn !== gn.trim()) return `全局变量名「${gn}」首尾不能有空格`;
    if (gn.length > 16) return `全局变量名「${gn}」太长了（最多 16 个字）`;
    if (WS_VARS.includes(gn)) return `全局变量「${gn}」和内置变量（临时A 等）重名，请换一个`;
    if (gseen.has(gn)) return `全局变量重复：「${gn}」`;
    gseen.add(gn);
    if (!['manual', 'query', 'expr'].includes(g.kind || 'manual')) return `全局变量「${gn}」类型无效`;
    if (g.kind === 'expr' && !String(g.expr || '').trim()) return `全局变量「${gn}」的表达式为空`;
  }
  const seen = new Set();
  for (const sk of hero.skills) {
    const skillName = String(sk.name || '').trim();
    if (!skillName) return '技能名不能为空';
    if (skillName.length > 12) return `技能名「${skillName}」太长了`;
    if (seen.has(skillName)) return `技能名重复：「${skillName}」`;
    seen.add(skillName);
    const builtinConflict = Object.entries(HEROES).some(([hn, h]) => !h.custom && h.skills.includes(skillName));
    if (builtinConflict) return `技能名「${skillName}」和内置武将技能重名，请换一个`;
    const otherConflict = Object.entries(CUSTOM_HEROES).some(([hn, h]) => hn !== originalName && h.name !== hero.name && h.skills.some(s => s.name === skillName));
    if (otherConflict) return `技能名「${skillName}」和其他自定义武将重名，请换一个`;
    if (sk.kind !== '转化') {
      const hasHat = (sk.blocks || []).some(b => WS_DEF_MAP[b.type] && WS_DEF_MAP[b.type].hat);
      if (!hasHat) return `技能「${skillName}」需要至少一个事件积木`;
      const hasBody = (sk.blocks || []).some(b => {
        const d = WS_DEF_MAP[b.type];
        return d && d.hat && Object.values(b.bodies || {}).some(list => Array.isArray(list) && list.length);
      });
      if (!hasBody) return `技能「${skillName}」的事件积木里面还是空的，请放入行动积木`;
    }
    try { wsBuildSkill(sk); } catch (e) { return e.message; }
  }
  return '';
}
function wsSaveCurrent(silent) {
  if (!WS_EDIT.hero) { if (!silent) toast('请先新建或选择一个武将', true); return false; }
  const originalName = WS_EDIT.originalName;
  const err = wsValidateHero(WS_EDIT.hero, originalName);
  if (err) { if (!silent) toast(err, true); else console.warn(err); return false; }
  try {
    const pub = wsPublicHero(WS_EDIT.hero);
    if (originalName && originalName !== pub.name) {
      wsUnregisterHero(originalName);
      const i = WS_SAVED.findIndex(x => x.name === originalName);
      if (i >= 0) WS_SAVED.splice(i, 1);
    } else {
      const i = WS_SAVED.findIndex(x => x.name === pub.name);
      if (i >= 0) WS_SAVED.splice(i, 1);
    }
    if (CUSTOM_HEROES[pub.name]) wsUnregisterHero(pub.name);
    wsRegisterHero(wsHeroFromPublic(pub));
    WS_SAVED.push(pub);
    wsPersistSaved();
    WS_EDIT.originalName = pub.name;
    WS_EDIT.dirty = false;
    if (!silent) {
      toast(`已保存「${pub.name}」，现在可以在选将/联机中使用！`);
      wsRenderAll();
    }
    return true;
  } catch (e) {
    console.error(e);
    if (!silent) toast('保存失败：' + (e.message || e), true);
    return false;
  }
}
function wsLoadHero(name) {
  const pub = WS_SAVED.find(x => x.name === name) || (CUSTOM_HEROES[name] ? wsPublicHero(CUSTOM_HEROES[name]) : null);
  if (!pub) { toast('找不到这个武将', true); return; }
  if (WS_EDIT.dirty && !window.confirm('放弃当前未保存的修改？')) return;
  WS_EDIT.hero = wsHeroFromPublic(pub);
  WS_EDIT.originalName = pub.name;
  WS_EDIT.skillIdx = 0;
  WS_EDIT.undo = [];
  WS_EDIT.dirty = false;
  WS_EDIT.view = 'editor';
  WS_EDIT.sel = { owner: 'root', body: 'body' };
  WS_EDIT.condSel = null;
  wsRenderAll();
}
function wsNewHeroAction() {
  if (WS_EDIT.dirty && !window.confirm('放弃当前未保存的修改？')) return;
  WS_EDIT.hero = wsMakeNewHero();
  WS_EDIT.originalName = null;
  WS_EDIT.skillIdx = 0;
  WS_EDIT.undo = [];
  WS_EDIT.dirty = true;
  WS_EDIT.view = 'editor';
  WS_EDIT.sel = { owner: 'root', body: 'body' };
  WS_EDIT.condSel = null;
  wsRenderAll();
  setTimeout(() => { const el = $('wsHeroName'); if (el) el.focus(); }, 50);
}
function wsDeleteHeroFromList(name) {
  if (!window.confirm(`删除自定义武将「${name}」？`)) return;
  wsUnregisterHero(name);
  WS_SAVED = WS_SAVED.filter(x => x.name !== name);
  wsPersistSaved();
  if (WS_EDIT.originalName === name) {
    WS_EDIT.hero = null;
    WS_EDIT.originalName = null;
    WS_EDIT.view = 'empty';
  }
  wsRenderAll();
  toast(`已删除「${name}」`);
}
function wsShowSkillCode() {
  const sk = wsCurrentSkill();
  if (!sk) return;
  let code = '';
  let err = '';
  try { wsBuildSkill(sk); code = wsSkillCodeText(sk); } catch (e) { err = e.message || String(e); code = wsSkillCodeText(sk); }
  openModal({
    title: `${sk.name} · 生成的代码`,
    subtitle: '积木会被编译成游戏内可运行的 JS；高级脚本积木会原样插入',
    wide: true,
    body: err ? `<div style="color:#e09090;font-size:12px;margin-bottom:8px">编译错误：${esc(err)}</div><pre class="ws-code">${esc(code)}</pre>` : `<pre class="ws-code">${esc(code)}</pre>`,
    buttons: [{ text: '复制代码', value: 'copy', cls: 'ghost' }, { text: '关闭', value: null, cls: 'primary' }],
  }).then(res => { if (res === 'copy') copyText(code); });
}
function wsOpenExport() {
  const list = WS_EDIT.hero ? [wsPublicHero(WS_EDIT.hero)] : WS_SAVED;
  if (!list.length) { toast('还没有可导出的武将', true); return; }
  const text = JSON.stringify(list.length === 1 ? list[0] : list, null, 2);
  openModal({
    title: '导出武将', subtitle: '复制下面的 JSON，发给朋友或保存到文件',
    wide: true,
    body: `<textarea class="turn-textarea" id="wsExportText" style="min-height:260px" spellcheck="false">${esc(text)}</textarea>`,
    buttons: [{ text: '复制 JSON', value: 'copy', cls: 'primary' }, { text: '关闭', value: null, cls: 'ghost' }],
  }).then(res => { if (res === 'copy') copyText(text); });
}
function wsExportCurrent() { wsOpenExport(); }
function wsOpenImport() {
  openModal({
    title: '导入武将', subtitle: '粘贴导出的 JSON（单个武将或数组）',
    wide: true,
    body: `<textarea class="turn-textarea" id="wsImportText" style="min-height:240px" spellcheck="false" placeholder="粘贴 JSON，例如 [{&quot;name&quot;:&quot;墨家巨子&quot;,...}]"></textarea>`,
    buttons: [{ text: '导入', value: 'ok', cls: 'primary' }, { text: '取消', value: null, cls: 'ghost' }],
  }).then(res => {
    if (res !== 'ok') return;
    const el = $('wsImportText');
    const text = el ? el.value.trim() : '';
    if (!text) { toast('没有内容', true); return; }
    let data;
    try { data = JSON.parse(text); } catch (e) { toast('JSON 格式不正确：' + e.message, true); return; }
    const list = Array.isArray(data) ? data : [data];
    let ok = 0, fail = 0;
    list.forEach(pub => {
      try {
        if (!pub || !pub.name || !Array.isArray(pub.skills)) throw new Error('缺少 name 或 skills');
        const existing = CUSTOM_HEROES[pub.name];
        if (existing) wsUnregisterHero(pub.name);
        // 重名时自动加后缀
        const original = pub.name;
        let candidate = original;
        let n = 2;
        while (HEROES[candidate] && !CUSTOM_HEROES[candidate]) { candidate = original + '·' + n; n++; }
        pub.name = candidate;
        const hero = wsHeroFromPublic(pub);
        // 重名技能自动加后缀
        hero.skills.forEach(sk => {
          let s = sk.name, k = 2;
          while (CUSTOM_SKILL_MAP[s] || Object.values(HEROES).some(h => !h.custom && h.skills.includes(s))) { s = sk.name + '·' + k; k++; }
          sk.name = s;
        });
        wsRegisterHero(hero);
        const pub2 = wsPublicHero(hero);
        const i = WS_SAVED.findIndex(x => x.name === pub2.name);
        if (i >= 0) WS_SAVED[i] = pub2; else WS_SAVED.push(pub2);
        ok++;
      } catch (e) { console.warn(e); fail++; }
    });
    wsPersistSaved();
    wsRenderAll();
    toast(`导入完成：成功 ${ok} 个${fail ? `，失败 ${fail} 个` : ''}`);
  });
}
function wsOpenHelp() {
  openModal({
    title: '武将工坊 · 玩法说明',
    subtitle: '像搭积木一样写技能逻辑',
    wide: true,
    body: `
      <div class="ws-help-grid">
        <div><b>① 新建武将</b><br>点左侧「+ 新建」，填名字、势力、体力，然后在下方写技能。技能分「主动技 / 触发技 / 转化技」。</div>
        <div><b>② 放事件积木</b><br>从右侧积木盒把「事件积木」拖到画布最外层：例如「主动技 · 出牌阶段发动」「当自己受到伤害后」。</div>
        <div><b>③ 往里放行动</b><br>点一下事件积木内部（出现虚线框），再点行动积木，或直接拖进去。行动积木会按从上到下的顺序执行。</div>
        <div><b>④ 加条件</b><br>「如果」积木有一个条件凹槽。点一下凹槽（它会亮起），再点右侧的紫色条件积木即可放入；也可以直接拖进去。「与/或/非」可以继续嵌套。</div>
        <div><b>变量</b><br>「目标1/目标2/目标组」由“选择目标”积木写入；「判定花色/点数」由“判定”积木写入；临时A/B/C 可以自己赋值。画布上方的「全局变量」可以定义整局持续的手动变量（用「设置/增加全局变量」积木修改）；也可以用“角色查询”生成“场上存活角色 → 敌方 → 体力最高 → 手牌数”这种多定语变量，或写表达式如 <code>$存活人数 * 2</code>，不需要写代码。数字输入框里直接填变量名即可使用。</div>
        <div><b>转化技</b><br>转化技可以把红色/黑色/某个花色的牌当作【杀】【闪】【桃】等使用或打出；例如“红色牌当【杀】”。</div>
        <div><b>高级脚本</b><br>最后一行“高级脚本”可以写异步 JS，使用 W 对象（W.draw / W.damage / W.players / W.chooseTargets / W.set / W.log …），也可以访问 G、addLog 等全局对象。这是实现特殊机制的后门。</div>
        <div><b>使用范围</b><br>保存后立即出现在选将/图鉴/联机选将里。联机时房主的自定义武将会自动同步给朋友；主动技在选择目标等操作时由房主代为点选。</div>
        <div><b>内置武将</b><br>左侧下方可查看所有内置武将的积木化结构（只读）。底部「复制为我的武将」可以生成一个可编辑的骨架，再修改。</div>
        <div><b>注意</b><br>积木可以表达常见事件、伤害、摸弃牌、标记、判定、转化等；极特殊的“锁定规则改写”需要通过高级脚本实现。删除武将只影响本机存档。</div>
      </div>
      <div class="online-warn" style="margin-top:12px">数字输入框可填：<code>1</code>、<code>2</code>，也可以填变量名：<code>临时A</code>、<code>判定点数</code>、<code>目标数</code>。</div>`,
    buttons: [{ text: '知道了', value: null, cls: 'primary' }],
  });
}
function wsTogglePalette() {
  const palette = document.querySelector('.ws-palette');
  if (!palette) return;
  palette.classList.toggle('collapsed');
  const collapsed = palette.classList.contains('collapsed');
  const btn = palette.querySelector('.ws-palette-head .log-mini-btn');
  if (btn) btn.textContent = collapsed ? '展开积木盒' : '收起';
  toast(collapsed ? '积木盒已收起，点“展开积木盒”可重新展开' : '积木盒已展开');
}

/* ============================================================
   全局变量编辑器
   ============================================================ */
function wsDefaultGlobalQuery() {
  return {
    base: 'alive', quals: [], prop: 'count', agg: 'sum',
    zone: 'hand', markName: '标记', filter: { mode: 'all', value: '' },
  };
}
function wsMakeGlobalVar(hero) {
  let n = 1, name = '';
  do { name = '变量' + n++; } while ((hero.globals || []).some(g => g.name === name));
  return {
    name, kind: 'manual', init: '0', mode: 'dynamic',
    expr: '1+1', value: '0', query: wsDefaultGlobalQuery(),
  };
}
function wsGlobalEditorCtx() {
  return WS_EDIT.hero ? (WS_EDIT.hero.globals = WS_EDIT.hero.globals || []) : [];
}
function wsGvSelect(field, options, value, extraAttr) {
  return `<select ${extraAttr || ''} data-gf="${field}">${options.map(([v, label]) => `<option value="${esc(v)}" ${String(value) === String(v) ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select>`;
}
function wsGlobalCardHtml(g, i) {
  const kind = g.kind || 'manual';
  let body = '';
  if (kind === 'manual') {
    body = `<div class="ws-gv-row"><label>初始值</label>
        <input type="number" data-gf="init" value="${esc(g.init == null ? '0' : g.init)}" step="1">
        <span class="ws-gv-hint">新对局开始时重置为该值；可用「设置全局变量 / 全局变量增加」积木修改。</span></div>`;
  } else if (kind === 'query') {
    body = wsGlobalQueryHtml(g, i);
  } else {
    body = `<div class="ws-gv-row"><label>计算时机</label>
        ${wsGvSelect('mode', [['dynamic', '每次使用时计算'], ['init', '游戏开始时计算一次']], g.mode || 'dynamic')}</div>
      <div class="ws-gv-row"><label>表达式</label>
        <textarea data-gf="expr" rows="2" spellcheck="false">${esc(g.expr || '1+1')}</textarea></div>
      <div class="ws-gv-hint">支持 <code>+ - * / ( )</code> 与数字；用 <code>$变量名</code> 引用其它全局变量，例如 <code>$存活人数 * 2 + 1</code>。</div>`;
  }
  const kindSel = `<select data-gf="kind">
      <option value="manual" ${kind === 'manual' ? 'selected' : ''}>手动变量（可被积木修改）</option>
      <option value="query" ${kind === 'query' ? 'selected' : ''}>角色查询（多定语嵌套）</option>
      <option value="expr" ${kind === 'expr' ? 'selected' : ''}>表达式（自动计算）</option>
    </select>`;
  return `<div class="ws-gv-card" data-gi="${i}">
    <div class="ws-gv-head">
      <span class="ws-gv-idx">#${i + 1}</span>
      <input class="ws-gv-name" data-gf="name" value="${esc(g.name || '')}" maxlength="16" placeholder="变量名，例如：存活人数">
      ${kindSel}
      <button class="log-mini-btn" data-act="delGlobal" title="删除这个变量">删除</button>
    </div>
    <div class="ws-gv-body">${body}</div>
  </div>`;
}
function wsGlobalQueryHtml(g, i) {
  const q = g.query = Object.assign(wsDefaultGlobalQuery(), g.query || {});
  q.quals = Array.isArray(q.quals) ? q.quals : [];
  q.filter = Object.assign({ mode: 'all', value: '' }, q.filter || {});
  if (!q.prop) q.prop = 'count';
  if (!q.agg) q.agg = 'sum';
  if (!q.zone) q.zone = 'hand';
  if (!q.markName) q.markName = '标记';
  if (q.prop === 'cards' && q.filter.mode === 'type' && !q.filter.value) q.filter.value = '基本';
  const qualsHtml = q.quals.map((rule, qi) => {
    let extra = '';
    if (rule.type === 'nth') {
      extra = `<input type="number" min="1" step="1" data-qf="n" value="${Number(rule.n) || 1}" title="第几名" style="width:52px">`;
    }
    return `<div class="ws-gv-qual" data-qi="${qi}">
      <span class="ws-gv-qidx">定语 ${qi + 1}</span>
      <select data-qf="type">${WS_GLOBAL_QUALS.map(([v, label]) => `<option value="${esc(v)}" ${rule.type === v ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select>
      ${extra}
      <button class="log-mini-btn" data-act="delQual">删除</button>
    </div>`;
  }).join('') || '<div class="ws-gv-empty">还没有定语：当前直接以“基础角色”为范围。</div>';
  let filterHtml = '';
  if (q.prop === 'cards') {
    const mode = q.filter.mode || 'all';
    let valueControl = '';
    if (mode === 'name') {
      valueControl = `<input data-gf="filterValue" data-fmode="name" value="${esc(q.filter.value || '')}" placeholder="牌名，如 杀" style="width:92px">`;
    } else if (mode === 'color') {
      valueControl = `<select data-gf="filterValue" data-fmode="color"><option value="red" ${q.filter.value === 'red' ? 'selected' : ''}>红色</option><option value="black" ${q.filter.value === 'black' ? 'selected' : ''}>黑色</option></select>`;
    } else if (mode === 'type') {
      valueControl = `<select data-gf="filterValue" data-fmode="type">${['基本', '锦囊', '装备'].map(v => `<option ${q.filter.value === v ? 'selected' : ''}>${v}</option>`).join('')}</select>`;
    }
    filterHtml = `<div class="ws-gv-row"><label>区域</label>${wsGvSelect('zone', WS_GLOBAL_ZONES, q.zone)}
      <label>筛选</label>${wsGvSelect('filterMode', WS_GLOBAL_FILTERS, mode)}
      ${valueControl ? `<label>条件</label>${valueControl}` : ''}</div>`;
  }
  const markHtml = q.prop === 'mark'
    ? `<div class="ws-gv-row"><label>标记名</label><input data-gf="markName" value="${esc(q.markName || '标记')}" maxlength="12" placeholder="自定义标记名" style="width:110px"><span class="ws-gv-hint">对应积木「获得标记」使用的名字。</span></div>`
    : '';
  return `<div class="ws-gv-row"><label>基础角色</label>${wsGvSelect('base', WS_GLOBAL_BASE, q.base)}
      <label>计算时机</label>${wsGvSelect('mode', [['dynamic', '每次使用时计算'], ['init', '游戏开始时计算一次']], g.mode || 'dynamic')}</div>
    <div class="ws-gv-subtitle">定语链（从上到下依次筛选/挑选，可嵌套多层）</div>
    <div class="ws-gv-quals">${qualsHtml}
      <button class="log-mini-btn" data-act="addQual">＋ 添加定语</button></div>
    <div class="ws-gv-row"><label>取值</label>${wsGvSelect('prop', WS_GLOBAL_PROPS, q.prop)}
      ${q.prop !== 'count' ? `<label>聚合</label>${wsGvSelect('agg', WS_GLOBAL_AGGS, q.agg)}` : `<span class="ws-gv-hint">“角色数量”会直接取基础+定语筛选后的人数。</span>`}</div>
    ${markHtml}${filterHtml}
    <div class="ws-gv-preview">计算结果：<b>${esc(wsGlobalQueryPreview(g))}</b></div>`;
}
function wsRenderGlobalList(box) {
  if (!box) return;
  const hero = WS_EDIT.hero;
  if (!hero) return;
  const globals = wsGlobalEditorCtx();
  const toolbar = `<div class="ws-gv-toolbar"><span>共 ${globals.length} 个全局变量</span>
      <button class="btn small primary" data-act="addGlobal">＋ 新增全局变量</button></div>
    <div class="ws-gv-note">
      <div>• 定义后，所有积木的 <b>数字输入框</b> 里都可以直接填写变量名（如 <code>存活人数</code>）。</div>
      <div>• 角色查询支持多定语嵌套，例如：<b>场上存活角色 → 敌方 → 体力最高 → 手牌数</b>，就是“体力最高的敌方存活角色的手牌数”。</div>
      <div>• 手动变量可以被「设置全局变量 / 全局变量增加」积木修改，新对局会重置为初始值。</div>
      <div>• 变量名不能和内置变量（临时A、目标1、判定点数等）重名，也不能重复。</div>
    </div>`;
  box.innerHTML = toolbar + (globals.length
    ? globals.map(wsGlobalCardHtml).join('')
    : '<div class="ws-gv-empty" style="padding:18px 0">还没有全局变量，点上面的“＋ 新增全局变量”。</div>');
  box.onclick = (ev) => {
    const btn = ev.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    const card = btn.closest('[data-gi]');
    const gi = card ? Number(card.dataset.gi) : -1;
    const g = gi >= 0 ? globals[gi] : null;
    if (act === 'addGlobal') {
      globals.push(wsMakeGlobalVar(hero));
    } else if (act === 'delGlobal' && g) {
      globals.splice(gi, 1);
    } else if (act === 'addQual' && g) {
      g.query = g.query || wsDefaultGlobalQuery();
      g.query.quals = g.query.quals || [];
      g.query.quals.push({ type: 'alive' });
    } else if (act === 'delQual' && g) {
      const qi = Number(btn.closest('[data-qi]') ? btn.closest('[data-qi]').dataset.qi : -1);
      if (qi >= 0 && g.query && Array.isArray(g.query.quals)) g.query.quals.splice(qi, 1);
    }
    wsMarkDirty();
    wsRenderGlobalList(box);
  };
  box.oninput = (ev) => {
    const el = ev.target;
    if (!el || !el.dataset) return;
    const card = el.closest('[data-gi]');
    if (!card) return;
    const g = globals[Number(card.dataset.gi)];
    if (!g) return;
    const field = el.dataset.gf;
    if (el.dataset.qf) {
      const qi = Number(el.closest('[data-qi]') ? el.closest('[data-qi]').dataset.qi : -1);
      if (qi < 0 || !g.query || !g.query.quals[qi]) return;
      const rule = g.query.quals[qi];
      if (el.dataset.qf === 'n') rule.n = Math.max(1, Number(el.value) || 1);
      wsMarkDirty();
      return;
    }
    if (!field) return;
    if (field === 'name') { g.name = el.value; wsMarkDirty(); return; }
    if (field === 'init') { g.init = el.value; wsMarkDirty(); return; }
    if (field === 'expr') { g.expr = el.value; wsMarkDirty(); return; }
    if (field === 'markName') { g.query.markName = el.value; wsMarkDirty(); return; }
    if (field === 'filterValue') {
      g.query.filter = g.query.filter || { mode: 'all', value: '' };
      g.query.filter.value = el.value;
      wsMarkDirty();
      return;
    }
  };
  box.onchange = (ev) => {
    const el = ev.target;
    if (!el || el.tagName !== 'SELECT') return;
    const card = el.closest('[data-gi]');
    if (!card) return;
    const g = globals[Number(card.dataset.gi)];
    if (!g) return;
    if (el.dataset.qf) {
      const qi = Number(el.closest('[data-qi]') ? el.closest('[data-qi]').dataset.qi : -1);
      if (qi < 0 || !g.query || !g.query.quals[qi]) return;
      g.query.quals[qi].type = el.value;
      wsMarkDirty();
      wsRenderGlobalList(box);
      return;
    }
    const field = el.dataset.gf;
    if (field === 'kind') {
      g.kind = el.value;
      if (g.kind === 'query' && !g.query) g.query = wsDefaultGlobalQuery();
      if (g.kind === 'expr' && !g.expr) g.expr = '1+1';
    } else if (field === 'mode') {
      g.mode = el.value;
    } else if (field === 'base') {
      g.query.base = el.value;
    } else if (field === 'prop') {
      g.query.prop = el.value;
      if (g.query.prop === 'cards') g.query.filter = Object.assign({ mode: 'all', value: '' }, g.query.filter || {});
      if (g.query.prop === 'mark' && !g.query.markName) g.query.markName = '标记';
    } else if (field === 'agg') {
      g.query.agg = el.value;
    } else if (field === 'zone') {
      g.query.zone = el.value;
    } else if (field === 'filterMode') {
      g.query.filter = g.query.filter || { mode: 'all', value: '' };
      g.query.filter.mode = el.value;
      if (el.value === 'color') g.query.filter.value = 'red';
      else if (el.value === 'type') g.query.filter.value = '基本';
      else g.query.filter.value = '';
    } else if (field === 'filterValue') {
      g.query.filter = g.query.filter || { mode: 'all', value: '' };
      g.query.filter.value = el.value;
    }
    wsMarkDirty();
    wsRenderGlobalList(box);
  };
}
function wsOpenGlobals() {
  if (!WS_EDIT.hero) { toast('请先新建或选择一个武将', true); return; }
  WS_EDIT.hero.globals = WS_EDIT.hero.globals || [];
  openModal({
    title: '全局变量',
    subtitle: '定义后可在任意积木中使用，无需每次重算',
    wide: true,
    className: 'ws-globals-modal',
    body: `<div class="ws-gv-wrap"><div id="wsGvList"></div></div>`,
    buttons: [{ text: '完成', value: null, cls: 'primary' }],
    build: (content) => {
      wsRenderGlobalList(content.querySelector('#wsGvList'));
    },
  }).then(() => {
    wsMarkDirty();
    wsRenderAll();
  });
}

/* ---------- 内置武将积木结构展示 ---------- */
function wsBuiltinData(hero) {
  const data = window.BUILTIN_BLOCK_SCRIPTS && window.BUILTIN_BLOCK_SCRIPTS[hero];
  if (data && data.length) return data;
  const h = HEROES[hero];
  if (!h) return [];
  return h.skills.map(name => ({
    name, kind: '技能', desc: SKILL_DESC[name] || '',
    blocks: [
      { t: 'ev', text: '触发/发动时机：见技能描述' },
      { t: 'effect', text: SKILL_DESC[name] || '暂无描述' },
    ],
  }));
}
function wsShowBuiltin(hero) {
  WS_EDIT.view = 'builtin';
  WS_EDIT.builtinHero = hero;
  wsRenderAll();
}
function wsRenderBuiltinView() {
  const box = $('wsBuiltinView');
  if (!box) return;
  const hero = WS_EDIT.builtinHero;
  const h = HEROES[hero];
  if (!h) { box.innerHTML = '<div class="ws-builtin-empty">找不到该武将</div>'; return; }
  const k = KINGDOMS[h.kingdom] || KINGDOMS['群'];
  const data = wsBuiltinData(hero);
  box.innerHTML = `
    <div class="ws-builtin-head">
      <div class="bh-avatar" style="--hero-a:${k.a};--hero-b:${k.b}">${esc(heroPortraitChar(hero))}</div>
      <div>
        <div class="bh-name">${esc(hero)} <span class="ws-note">内置武将 · 只读</span></div>
        <div class="bh-meta">${esc(h.kingdom)} · ${h.gender === 'female' ? '女' : '男'} · ${h.hp}体力 · ${esc(h.title || '')}</div>
      </div>
      <div style="margin-left:auto;display:flex;gap:6px;flex-wrap:wrap">
        <button class="btn small primary" onclick="wsCopyBuiltin('${esc(hero).replace(/'/g, "\\'")}')">复制为我的武将</button>
        <button class="btn small ghost" onclick="wsBackToEditor()">返回我的武将</button>
      </div>
    </div>
    ${data.map(skill => `
      <div class="ws-builtin-skill">
        <h4>${esc(skill.name)} <span class="kind">${esc(skill.kind || '技能')}</span></h4>
        <div class="bdesc">${esc(skill.desc || '')}</div>
        <div class="ws-builtin-blocks">${(skill.blocks || []).map(b => wsRenderDisplayBlock(b)).join('')}</div>
      </div>`).join('')}
    <div class="online-warn" style="margin-top:12px">内置武将使用引擎原生逻辑（不是积木运行），这里只是把它的技能结构画成积木，方便你学习后复刻。点“复制为我的武将”会生成可编辑的骨架。</div>`;
}
function wsRenderDisplayBlock(b) {
  const map = { ev: ['evt', '时机'], cost: ['act', '消耗'], cond: ['cond', '条件'], effect: ['act', '效果'], note: ['builtin', '说明'] };
  const [cat, label] = map[b.t] || map.note;
  return `<div class="ws-block cat-${cat}" style="opacity:.96"><div class="wb-main" style="cursor:default"><span class="ws-note">${label}</span><span class="wb-title">${esc(b.text)}</span></div></div>`;
}
const WS_CONV_GUESS = {
  '武圣': { from: { color: 'red' }, to: '杀' },
  '龙胆': { from: { name: '闪' }, to: '杀' },
  '急救': { from: { color: 'red' }, to: '桃', outsideOnly: true },
  '奇袭': { from: { color: 'black' }, to: '过河拆桥' },
  '扇焰': { from: { color: 'red' }, to: '火杀' },
  '神关羽': { from: { suit: '♥' }, to: '杀' },
};
function wsCopyBuiltin(hero) {
  const h = HEROES[hero];
  if (!h) return;
  const data = wsBuiltinData(hero);
  let baseName = hero + '·复刻';
  let name = baseName, n = 2;
  while (HEROES[name]) { name = baseName + n; n++; }
  const converted = {
    name, title: h.title || '自定义武将', kingdom: h.kingdom || '群', gender: h.gender || 'male',
    hp: h.hp || 4, portrait: h.portrait || heroPortraitChar(hero), globals: [],
    skills: data.map((entry, idx) => {
      const guess = WS_CONV_GUESS[entry.name] || (entry.name === '武神' ? { from: { suit: '♥' }, to: '杀' } : null);
      const kind = guess ? '转化' : (String(entry.kind || '').includes('主动') ? '主动' : '触发');
      let skillName = entry.name;
      let sn = 2;
      while (CUSTOM_SKILL_MAP[skillName] || Object.values(HEROES).some(hh => !hh.custom && hh.skills.includes(skillName))) { skillName = entry.name + '·' + sn; sn++; }
      const notes = (entry.blocks || []).map(b => ({ id: wsNewId(), type: 'act_note', fields: { text: b.text }, bodies: {} }));
      const blocks = [];
      if (kind === '转化') {
        // 转化技只放一条注释，规则由转化设置生成
        blocks.push({ id: wsNewId(), type: 'act_note', fields: { text: '转化规则见技能设置（条件/视为）' }, bodies: {} });
      } else {
        const hat = { id: wsNewId(), type: kind === '主动' ? 'hat_active' : 'hat_play_start', fields: {}, bodies: { body: notes } };
        blocks.push(hat);
      }
      return {
        name: skillName, desc: entry.desc || '', kind,
        oncePerTurn: kind === '主动',
        convert: guess ? { from: guess.from, to: guess.to, outsideOnly: !!guess.outsideOnly } : null,
        blocks,
      };
    }),
  };
  WS_EDIT.hero = converted;
  WS_EDIT.originalName = null;
  WS_EDIT.skillIdx = 0;
  WS_EDIT.undo = [];
  WS_EDIT.dirty = true;
  WS_EDIT.view = 'editor';
  WS_EDIT.sel = { owner: 'root', body: 'body' };
  wsRenderAll();
  toast('已生成可编辑骨架：' + name);
}
function wsBackToEditor() {
  if (WS_EDIT.hero) { WS_EDIT.view = 'editor'; wsRenderAll(); }
  else { WS_EDIT.view = 'empty'; wsRenderAll(); }
}
function wsPlayCurrent() {
  if (isOnline()) { toast('联机中不能直接试玩，请在选将时选择自定义武将', true); return; }
  if (!wsSaveCurrent(true)) { toast('请先补全武将信息和积木脚本', true); return; }
  const name = WS_EDIT.hero.name;
  if (!window.confirm(`用「${name}」开始一局单挑试玩？`)) return;
  WS_EDIT.dirty = false;
  navTo('screen-game');
  initGame('duel', name, '混战');
}

/* ---------- 工坊入口与别名（给 onclick 用） ---------- */
function wsNewHeroActionAlias() { wsNewHeroAction(); }
window.wsNewHero = wsNewHeroAction;
window.wsSaveCurrent = wsSaveCurrent;
window.wsExportCurrent = wsExportCurrent;
window.wsOpenImport = wsOpenImport;
window.wsOpenHelp = wsOpenHelp;
window.wsShowBuiltin = wsShowBuiltin;
window.wsCopyBuiltin = wsCopyBuiltin;
window.wsBackToEditor = wsBackToEditor;
window.wsLoadHero = wsLoadHero;
window.wsSelectSkill = wsSelectSkill;
window.wsAddSkill = wsAddSkill;
window.wsDeleteSkill = wsDeleteSkill;
window.wsBlockTool = wsBlockTool;
window.wsShowSkillCode = wsShowSkillCode;
window.wsClearSkillBlocks = wsClearSkillBlocks;
window.wsTogglePalette = wsTogglePalette;
window.wsOpenGlobals = wsOpenGlobals;
window.wsPlayCurrent = wsPlayCurrent;
window.wsNewHero = wsNewHeroAction;
window.wsOpenExport = wsOpenExport;
window.wsDeleteHeroFromList = wsDeleteHeroFromList;

/* 加载本机自定义武将（在 DOM 加载完成后，避免阻塞游戏初始化） */
document.addEventListener('DOMContentLoaded', () => {
  try {
    wsLoadSavedHeroes();
    if (WS_EDIT.view === 'empty') wsRenderAll();
  } catch (e) { console.error('[工坊] 初始化失败', e); }
});

