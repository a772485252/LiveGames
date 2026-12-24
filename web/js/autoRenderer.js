(function (global) {
  'use strict';

  const LiveApp = global.LiveApp;
  const mix = (a, b, t) => a + (b - a) * t;
  function ease(t) {
    t = Math.max(0, Math.min(1, t));
    return t * t * (3 - 2 * t);
  }

  class AutoRenderer {
    constructor(oval, stage) {
      this.oval = oval;
      this.stage = stage;
    }

    prepareBackground() {
      // 场外装饰保持正向。只让透明的跑道层跟着相机旋转、缩放。
      if (this.field) return;
      const { width, height } = this.oval.config.stage;
      this.field = document.createElement('canvas');
      this.field.width = width;
      this.field.height = height;
      this.oval._drawField(this.field.getContext('2d'));
      this.track = this.field.cloneNode();
      const ctx = this.track.getContext('2d');
      this.oval._drawTrack(ctx);
      this.oval._drawInfield(ctx);
    }

    render(snapshot, dtSec) {
      const { oval } = this;
      const { ctx, config, cfg } = oval;
      const { race } = snapshot;
      const near = config.horizontal;
      const racing = race.phase === 'racing';
      const lap = racing ? race.leaderDist / config.gameplay.lapMeters : 0;
      // 每半圈经过一条长直道的中点，两侧直道向相反方向旋转。
      const straight = Math.round(lap * 2);
      const half = (cfg.halfH - cfg.cornerR) / oval.lapLength;
      let h = 1;
      if (racing) {
        // 全景发令，直道中段跟拍，进入弯道前恢复全景。
        const opening = 1 - ease(lap / (half * 0.32));
        const offset = Math.abs(lap - straight / 2) / half;
        h = Math.max(opening, ease((offset - 0.55) / 0.45));
      } else if (race.phase === 'podium') {
        h = ease((config.race.podiumSec - race.phaseTimer) / 1.6);
      }

      oval.elapsed += dtSec;
      this.stage.style.setProperty('--team-opacity', String(1 - ease(h / 0.35)));
      ctx.drawImage(this.field, 0, 0);
      let camera = null;
      ctx.save();
      if (h < 1) {
        const focus = oval._trackPoint(lap, (oval.laneCount - 1) / 2);
        const angle = (straight % 2 ? -1 : 1) * (1 - h) * Math.PI / 2;
        const zoom = Math.pow(near.trackHeight / cfg.trackWidth, 1 - h);
        const matrix = new DOMMatrix()
          .translate(mix(near.formationStartX, focus.x, h), mix(near.trackTop + near.trackHeight / 2, focus.y, h))
          .rotate(angle * 180 / Math.PI).scale(zoom).translate(-focus.x, -focus.y);
        ctx.setTransform(matrix);
        // 只投影落脚点，保留每位选手的真实跑程和道次。
        camera = {
          scale: mix(0.88, cfg.runnerScale, h),
          project(pt) {
            const { x, y } = matrix.transformPoint(pt);
            pt.x = x;
            pt.y = y + (1 - h) * 26;
            pt.heading += angle;
            const dx = Math.cos(pt.heading);
            if (Math.abs(dx) > 0.001) pt.facing = Math.sign(dx);
          },
        };
      }
      ctx.drawImage(this.track, 0, 0);
      ctx.restore();

      const panel = ease((h - 0.73) / 0.27);
      if (panel > 0) {
        ctx.save();
        ctx.globalAlpha = panel;
        oval._drawScoreboard(ctx, snapshot);
        if (racing) oval._drawRaceMarker(ctx, race);
        ctx.restore();
      }
      if (racing) oval._drawRaceRunners(ctx, snapshot, dtSec, camera);
      else oval._drawRunners(ctx, snapshot, dtSec, camera);
      LiveApp.Painter.drawRaceOverlay(ctx, snapshot, config);
    }
  }

  LiveApp.AutoRenderer = AutoRenderer;
})(window);
