/* ============================================================
   V13 音效资源层
   ------------------------------------------------------------
   优先播放 audio/ 目录里的素材；缺失或播放失败时自动回退到
   原来的 WebAudio 合成音，所以删掉素材也不会没声音。
   素材按需加载，避免拖慢第一次进入游戏。
   ============================================================ */
(function () {
  const FILES = {
    click: 'click.wav',
    card: 'card.wav',
    hit: 'hit.wav',
    skill: 'skill.wav',
    kill: 'kill.wav',
    turn: 'turn.wav',
    win: 'win.wav',
    lose: 'lose.wav',
  };
  const samples = {};
  const failed = {};
  const originalSound = typeof window.sound === 'function' ? window.sound : null;

  function getSample(type) {
    if (samples[type]) return samples[type];
    if (failed[type] || !FILES[type]) return null;
    try {
      const audio = new Audio('/audio/' + FILES[type]);
      audio.preload = 'auto';
      audio.volume = 0.55;
      audio.addEventListener('error', function () { failed[type] = true; delete samples[type]; });
      samples[type] = audio;
      return audio;
    } catch (e) {
      failed[type] = true;
      return null;
    }
  }

  window.sound = function (type) {
    const sample = getSample(type);
    if (sample) {
      try {
        sample.currentTime = 0;
        const p = sample.play();
        if (p && p.catch) p.catch(function () {
          failed[type] = true;
          delete samples[type];
          if (originalSound) originalSound(type);
        });
        return;
      } catch (e) { /* 回退 */ }
    }
    if (originalSound) originalSound(type);
  };

  // 可选背景音乐：第一次点击后才加载；没有 BGM 文件就安静
  let bgmStarted = false;
  function startBgm() {
    if (bgmStarted) return;
    bgmStarted = true;
    try {
      const bgm = new Audio('/audio/bgm.wav');
      bgm.loop = true;
      bgm.volume = 0.14;
      const p = bgm.play();
      if (p && p.catch) p.catch(function () { /* 没有 BGM 就安静 */ });
    } catch (e) { /* 忽略 */ }
  }
  document.addEventListener('pointerdown', startBgm, { once: true });
})();
