(function (app) {
  'use strict';

  function bindDemo(ui) {
    const button = document.getElementById('btnDemo');
    const cues = {
      idle: [[0,'加入'], [3,'找我'], [5,'跳'], [7,'换角色'], [9,'换装扮'], [11,'heart'],
        [13,'pinwheel'], [16,'firework'], [19,'sunglasses'], [20,50], [21,50], [22,50], [24,50]],
      countdown: [[1,'heart','云朵']],
      racing: [[4,'加油'], [9,50], [15,'heart'], [23,'mirror'], [33,'love'],
        [41,'切镜头'], [49,'切镜头'], [56,'切镜头'], [60,'rose'], [63,'找我'], [66,'lollipop'], [69,'跳'],
        [72,'pinwheel'], [75,'firework'],
        [78,'mirror'], [79,'heart'], [89,'加油'], [98,'heart']],
      podium: [[2,'heart','小柚子']],
    };
    let timer, phase, index, started;
    function stop() {
      clearInterval(timer);
      timer = phase = null;
      button.textContent = '▶ 自动演示';
    }
    function step() {
      const { race } = ui.getSnapshot();
      if (phase !== race.phase) {
        if (phase && race.phase === 'idle') return stop();
        phase = race.phase;
        index = 0;
        started = performance.now();
      }
      const cue = cues[phase][index];
      const elapsed = phase === 'racing' ? race.elapsed : (performance.now() - started) / 1000;
      if (!cue || elapsed < cue[0]) return;
      index++;
      const [, action, nickname = '小栗子'] = cue;
      const user = { id: 'actor_' + nickname, nickname, level: 1 };
      if (action === '切镜头') ui.eventBus.emit('camera:toggle');
      else if (typeof action === 'number') ui.emitLike(action, user);
      else if (app.CONFIG.gifts[action]) ui.emitGift(action, user);
      else ui.emitComment(action, user);
    }
    ui.eventBus.on('sim:reset', stop);
    button.onclick = () => {
      if (timer) return stop();
      const snapshot = ui.getSnapshot();
      if (snapshot.race.phase === 'idle' && snapshot.runners.length < 5) ui.els.btnAddBatch.click();
      button.textContent = '■ 停止演示';
      timer = setInterval(step, 200);
      step();
    };
  }

  function bindRecorder(stage) {
    const button = document.getElementById('btnRecord');
    const status = document.getElementById('recordStatus');
    const mimeType = ['video/mp4;codecs=avc1.42E028,mp4a.40.2', 'video/mp4;codecs=avc1.42E028,opus', 'video/mp4']
      .find(type => window.MediaRecorder?.isTypeSupported(type));
    if (!mimeType || !window.CropTarget || !navigator.mediaDevices?.getDisplayMedia ||
        !HTMLVideoElement.prototype.requestVideoFrameCallback || !HTMLCanvasElement.prototype.captureStream) {
      button.disabled = true;
      status.textContent = '当前环境不支持舞台录制或 MP4 编码，请使用新版桌面 Edge 或 Chrome';
      return;
    }

    let recorder;
    button.onclick = async () => {
      button.disabled = true;
      if (recorder) {
        if (recorder.state !== 'inactive') recorder.stop();
        return;
      }
      let source, output, clock, frame;
      const video = document.createElement('video');
      const chunks = [];
      function release() {
        clearInterval(clock);
        if (frame !== undefined) video.cancelVideoFrameCallback(frame);
        video.srcObject = null;
        source?.getTracks().forEach(track => track.stop());
        output?.getTracks().forEach(track => track.stop());
        stage.closest('.app-shell').classList.remove('recording');
        recorder = null;
        button.disabled = false;
        button.textContent = '● 开始录制';
      }
      try {
        status.textContent = '请选择当前标签页，可勾选分享标签页音频';
        source = await navigator.mediaDevices.getDisplayMedia({
          video: { displaySurface: 'browser', frameRate: 30 }, audio: true,
          preferCurrentTab: true, selfBrowserSurface: 'include', surfaceSwitching: 'exclude', systemAudio: 'exclude',
        });
        const [track] = source.getVideoTracks();
        if (!track.cropTo) throw Error('请选择当前游戏标签页，不能选择窗口或屏幕');
        const target = await CropTarget.fromElement(stage);
        await track.cropTo(target).catch(() => { throw Error('裁剪失败，请重新选择当前游戏标签页'); });
        stage.closest('.app-shell').classList.add('recording');
        video.muted = true;
        video.srcObject = source;
        await video.play();

        // 面板开关和窗口缩放会改变捕获区域尺寸，编码画布始终保持竖屏分辨率。
        const canvas = document.createElement('canvas');
        const { width, height } = app.CONFIG.stage;
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d', { alpha: false });
        function draw() {
          ctx.drawImage(video, 0, 0, width, height);
          frame = video.requestVideoFrameCallback(draw);
        }
        draw();
        output = canvas.captureStream(30);
        for (const audio of source.getAudioTracks()) output.addTrack(audio);
        recorder = new MediaRecorder(output, {
          mimeType: source.getAudioTracks().length ? mimeType : mimeType.split(',')[0],
          videoBitsPerSecond: 6500000,
        });
        recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
        let failed = false;
        recorder.onerror = () => { failed = true; };
        recorder.onstop = () => {
          release();
          if (failed || !chunks.length) {
            status.textContent = 'MP4 编码失败，请检查浏览器编码支持后重试';
            return;
          }
          const link = document.createElement('a');
          link.href = URL.createObjectURL(new Blob(chunks, { type: 'video/mp4' }));
          link.download = '爪爪运动会-' + Date.now() + '.mp4';
          link.click();
          setTimeout(() => URL.revokeObjectURL(link.href), 60000);
          status.textContent = '已发起 MP4 下载，请查看浏览器下载列表';
        };
        track.onended = () => { if (recorder?.state === 'recording') recorder.stop(); };
        recorder.start(1000);
        const start = performance.now();
        const sound = source.getAudioTracks().length ? '含标签页音频' : '静音';
        const update = () => {
          const seconds = Math.floor((performance.now() - start) / 1000);
          status.textContent = '录制中 ' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') + ' · ' + sound + ' · H 显示面板';
        };
        update();
        clock = setInterval(update, 1000);
        button.textContent = '■ 停止并导出 MP4';
        button.disabled = false;
      } catch (error) {
        release();
        status.textContent = error.name === 'NotAllowedError' ? '未授权或已取消共享，可重新录制' : '录制失败 · ' + error.message;
      }
    };
  }

  app.bindDemo = (ui, stage) => {
    bindDemo(ui);
    bindRecorder(stage);
  };
})(window.LiveApp);
