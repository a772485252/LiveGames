(function (global) {
  'use strict';

  const LiveApp = (global.LiveApp = global.LiveApp || {});

  function bootstrap() {
    const config = LiveApp.CONFIG;
    const eventBus = new LiveApp.EventBus();
    const gameState = new LiveApp.GameState(config, eventBus);
    const ctx = document.getElementById('playgroundCanvas').getContext('2d');
    // 固定镜头共用离屏底图，自动运镜逐帧投影场地。
    const background = document.createElement('canvas');
    const renderers = {
      horizontal: new LiveApp.HorizontalRenderer(ctx, config),
      oval: new LiveApp.OvalRenderer(ctx, config),
    };
    const stageEl = document.getElementById('stage');
    renderers.auto = new LiveApp.AutoRenderer(renderers.oval, stageEl);
    const params = new URLSearchParams(location.search);
    const rawEventsUrl = params.get('events');
    let cloudEventsUrl = null;
    if (rawEventsUrl) {
      try {
        const parsed = new URL(rawEventsUrl);
        if (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && parsed.hostname === '127.0.0.1')) {
          cloudEventsUrl = parsed.toString();
        }
      } catch {
        cloudEventsUrl = null;
      }
    }
    const disableSim = params.has('events');
    const ui = new LiveApp.UIController(config, eventBus, () => gameState.getSnapshot(), { disableSim });

    // 镜头切换：只换渲染器，状态机与队列顺序不变
    let camera = config.camera.default;
    let cameraBeforeRace = null;
    const applyCamera = (next) => {
      camera = next;
      renderers[camera].prepareBackground(background);
      stageEl.style.removeProperty('--team-opacity');
      stageEl.classList.toggle('camera-oval', camera === 'oval');
      eventBus.emit('camera:changed', camera);
    };
    eventBus.on('camera:toggle', () => {
      const modes = gameState.phase === 'idle' ? ['horizontal', 'oval'] : ['auto', 'oval', 'horizontal'];
      applyCamera(modes[(modes.indexOf(camera) + 1) % modes.length]);
    });
    applyCamera(camera);
    eventBus.on('gift:notice', ({ giftId, boost, user }) => {
      if (camera === 'auto' && boost) {
        renderers.auto.focus(user.id, giftId === 'love' ? 'love' : 'normal', gameState.raceElapsed);
      }
    });
    eventBus.on('runner:find', id => {
      if (camera === 'auto') renderers.auto.focus(id, 'normal', gameState.raceElapsed);
    });

    if (!disableSim) {
      LiveApp.eventBus = eventBus;
      LiveApp.gameState = gameState;
    }

    const selfTest = location.origin === 'http://127.0.0.1:8788';
    if (cloudEventsUrl) LiveApp.connectCloudEvents(eventBus, cloudEventsUrl);
    else if (disableSim) console.error('云端互动地址无效，请使用 HTTPS');
    else if (selfTest) LiveApp.connectSelfTest(eventBus);
    const demoCount = (selfTest || disableSim) ? 0 : config.gameplay.initialDemoRunners;
    for (let i = 0; i < demoCount; i++) {
      const name = config.demoNames[i % config.demoNames.length];
      ui.emitComment('加入', {
        id: `demo_${i + 1}`,
        nickname: name,
        avatar: '',
        level: 1 + (i % 9),
      });
    }
    const initial = gameState.getSnapshot();
    if (initial.runners.length > 0) {
      ui.setCurrentSimUser(initial.runners[initial.runners.length - 1].nickname);
    }

    // 在演示观众填充后再挂载音频引擎，避免打开页面瞬间触发一连串入场音效
    LiveApp.sound = new LiveApp.SoundEngine(config, eventBus);
    if (!disableSim) LiveApp.bindDemo(ui, stageEl);

    let lastTs = performance.now();
    let hudAccum = 0;

    function loop() {
      const now = performance.now();
      const dtSec = (now - lastTs) / 1000;
      lastTs = now;

      gameState.advanceClock();
      const snapshot = gameState.getSnapshot();
      // 只在进入和退出竞速时切换，保留局内手动选镜。
      const inRace = snapshot.race.phase !== 'idle';
      if (inRace && cameraBeforeRace === null) {
        cameraBeforeRace = camera;
        applyCamera('auto');
      } else if (!inRace && cameraBeforeRace !== null) {
        if (camera !== cameraBeforeRace) applyCamera(cameraBeforeRace);
        cameraBeforeRace = null;
      }
      renderers[camera].render(snapshot, Math.min(0.05, dtSec), background);

      // 倒计时与进度条每 250ms 刷新一次 DOM，避免每帧操作 DOM
      hudAccum += dtSec;
      if (ui.hudDirty || hudAccum >= 0.25) {
        hudAccum = 0;
        LiveApp.sound.updateVoice(snapshot, now);
        if (ui.hudDirty) ui.syncHUD(snapshot);
        else ui.syncTiming(snapshot);
      }

      requestAnimationFrame(loop);
    }

    requestAnimationFrame(loop);
  }

  document.addEventListener('DOMContentLoaded', bootstrap);
})(window);
