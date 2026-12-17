/* ============================================================
   V13 外部武将加载
   ------------------------------------------------------------
   数据来源：server.js 动态生成的 /api/mods.js
     heroes/*.json          单个武将（数组或单对象）
     mods/<MOD>/mod.json    MOD 清单，可带 heroes 数组 / heroesFile
     mods/<MOD>/heroes/*.json
   文件夹或文件名以 _ 开头的会被 server.js 跳过，适合放示例模板。
   ============================================================ */
(function () {
  function registerModHeroes() {
    const data = window.SGS_MODS;
    if (!data || !Array.isArray(data.heroes)) return;
    const loaded = [];
    for (const pub of data.heroes) {
      try {
        if (!pub || typeof pub.name !== 'string' || !Array.isArray(pub.skills)) continue;
        const name = pub.name.trim();
        if (!name) continue;
        // 不能覆盖内置武将；允许覆盖本机同名自定义武将（MOD 优先）
        if (HEROES[name] && !CUSTOM_HEROES[name]) {
          console.warn('[MOD] 武将名与内置武将冲突，已跳过：' + name);
          continue;
        }
        if (CUSTOM_HEROES[name]) wsUnregisterHero(name);
        const hero = wsHeroFromPublic(pub);
        wsRegisterHero(hero);
        const publicHero = wsPublicHero(hero);
        const idx = WS_SAVED.findIndex(x => x.name === name);
        if (idx >= 0) WS_SAVED[idx] = publicHero;
        else WS_SAVED.push(publicHero);
        loaded.push(name);
      } catch (err) {
        console.warn('[MOD] 加载武将失败：' + (pub && pub.name ? pub.name : '?') + '：' + (err && err.message ? err.message : err));
      }
    }
    if (loaded.length) {
      console.log('[MOD] 已加载外部武将：' + loaded.join('、'));
      try { if (WS_EDIT.view === 'empty') wsRenderAll(); } catch (e) { /* 忽略 */ }
    }
  }
  document.addEventListener('DOMContentLoaded', registerModHeroes);
})();
