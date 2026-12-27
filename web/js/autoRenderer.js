(function (global) {
  'use strict';

  const LiveApp = global.LiveApp;
  const mix = (a, b, t) => a + (b - a) * t;
  function ease(t) {
    t = Math.max(0, Math.min(1, t));
    return t * t * (3 - 2 * t);
  }

  // 竞速自动运镜：基于超出单屏的大操场，俯视跟随大部队、弯道拉远看场地，冲线平滑转横向近景。
  class AutoRenderer {
    constructor(oval, stage) {
      this.stage = stage;
      this.world = new LiveApp.OvalRenderer(oval.ctx, oval.config, oval.config.raceTrack);
      this.cam = { x: 0, y: 0, zoom: 0.5, angle: 0, sx: 540, sy: 1100, ready: false };
      this.lastPhase = null;
    }

    prepareBackground() {
      this.cam.ready = false;
      this.giftShot = null;
      if (this.worldCanvas) return;
      const { worldWidth, worldHeight } = this.world;
      this.worldCanvas = document.createElement('canvas');
      this.worldCanvas.width = worldWidth;
      this.worldCanvas.height = worldHeight;
      const ctx = this.worldCanvas.getContext('2d');
      this.world._drawField(ctx);
      this.world._drawTrack(ctx);
      this.world._drawInfield(ctx);
      // 距离牌按单圈标记，随场地缓存，第二圈仍指向同一位置。
      const lap = this.world.config.gameplay.lapMeters;
      for (let m = 100; m < lap; m += 100) {
        const pt = this.world._trackPoint(m / lap, -1.8);
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.scale(2.1, 2.1);
        LiveApp.Painter.drawBadge(ctx, 0, 0, `本圈 ${m}m`);
        ctx.restore();
      }
    }

    focusGift(id) {
      if (!this.giftShot) this.giftShot = { id, start: null };
    }

    _computeTarget(snapshot) {
      const { world } = this;
      const { config, cfg } = world;
      const { race } = snapshot;
      const near = config.horizontal;
      const lapM = config.gameplay.lapMeters;
      const totalLaps = race.trackMeters / lapM;
      const midLane = (world.laneCount - 1) / 2;

      const stageW = config.stage.width;
      const stageH = config.stage.height;
      const topCenterX = stageW / 2;
      const topCenterY = 1100;
      const wideZoom = 0.45;
      const turnZoom = 0.66;
      const closeZoom = 1.06;
      const finishZoom = near.trackHeight / cfg.trackWidth;
      const finishScreenX = near.formationStartX;
      const finishScreenY = near.trackTop + near.trackHeight / 2;

      const startPullIn = ease(race.leaderDist / lapM / 0.06);
      let startZoom = 0.9;
      let startY = topCenterY;
      if (startPullIn < 1) {
        const rows = Math.max(...snapshot.lanes.map(lane => lane.length));
        const depth = LiveApp.Painter.raceRowOffset(rows, world.raceGap);
        startZoom = Math.max(0.74, Math.min(0.9, 900 / Math.max(1, depth)));
        startY += Math.min(420, depth * startZoom / 2);
      }
      if (race.phase === 'countdown') {
        const startPt = world._trackPoint(0, midLane);
        const t = ease(1 - race.phaseTimer / config.race.countdownSec);
        return {
          x: startPt.x,
          y: startPt.y,
          zoom: startZoom * mix(0.92, 1, t),
          angle: 0,
          sx: topCenterX,
          sy: startY,
          finishT: 0,
          followRate: 3.5,
        };
      }

      if (race.phase === 'racing') {
        const leaderDist = race.leaderDist;
        const leaderLap = leaderDist / lapM;
        const leaderPt = world._trackPoint(leaderLap, midLane);

        // 计算领先大部队中心，避免镜头只盯单人而丢失后方混战，同时保证第一名不出画。
        let packDist = leaderDist;
        const rankings = race.rankings;
        if (rankings && rankings.length > 1) {
          const count = Math.min(8, rankings.length);
          let sum = 0;
          for (let i = 0; i < count; i++) sum += rankings[i].distanceM;
          packDist = Math.max(leaderDist - 24, mix(sum / count, leaderDist, 0.52));
        }

        // 冲线前平滑收束到第一名，沿最后直道旋转过渡为横向近景。
        const finishStartLap = totalLaps - 0.13;
        const finishT = ease((leaderLap - finishStartLap) / 0.06);
        const focusDist = mix(packDist, leaderDist, finishT);
        const focusLap = focusDist / lapM;
        const focusPt = world._trackPoint(focusLap, midLane);

        // 弯道处平滑拉远看清更多场地与追赶态势，直道拉近跟拍大部队。
        const lapFrac = focusLap - Math.floor(focusLap);
        const turnFactor = Math.pow(Math.abs(Math.sin(lapFrac * Math.PI * 2)), 1.6);
        const cruiseZoom = mix(closeZoom, turnZoom, turnFactor);
        const remaining = race.trackMeters - leaderDist;
        const midRace = startPullIn === 1 && remaining > 100;
        const topDownZoom = mix(startZoom, cruiseZoom, startPullIn);

        // 弯道拉远时略向内场中心偏移，画面能容纳更多跑道和对手。
        const pullCenter = 0.25 * turnFactor * (1 - finishT);
        const topDownX = mix(focusPt.x, cfg.cx, pullCenter);
        const topDownY = mix(focusPt.y, cfg.cy, pullCenter);

        // 特写与回切共用比赛时钟，连送不延长镜头，最后 100 米优先跟拍领跑者。
        let subject;
        let shotZoom = 1.35;
        let weight = 0;
        if (!midRace) this.giftShot = null;
        if (this.giftShot) {
          const shot = this.giftShot;
          shot.start ??= race.elapsed;
          const age = race.elapsed - shot.start;
          if (age >= 8) this.giftShot = null;
          if (age < 2.8) {
            subject = rankings.find(r => r.id === shot.id);
            if (subject) {
              weight = ease(age / 0.45) * ease((2.8 - age) / 0.6);
            }
          }
        }
        if (!subject && midRace && race.leadChangeTimer > 0) {
          subject = rankings[0];
          shotZoom = cruiseZoom + 0.16;
          weight = ease(race.leadChangeTimer);
        }
        weight *= ease((remaining - 100) / 12);
        const point = subject && world._racePoint(subject, race);
        const x = mix(topDownX, leaderPt.x, finishT);
        const y = mix(topDownY, leaderPt.y, finishT);
        return {
          subject, point,
          x: point ? mix(x, point.x, weight) : x,
          y: point ? mix(y, point.y, weight) : y,
          zoom: mix(mix(topDownZoom, finishZoom, finishT), shotZoom, weight),
          angle: finishT * Math.PI / 2,
          sx: mix(topCenterX, finishScreenX, finishT),
          sy: mix(mix(startY, topCenterY, startPullIn), finishScreenY, finishT),
          finishT,
          followRate: mix(4.8, 18, finishT),
        };
      }

      // 颁奖阶段：从冲线横向近景平滑拉回大操场全景。
      const podiumT = ease((config.race.podiumSec - race.phaseTimer) / 1.8);
      const finishPt = world._trackPoint(0, midLane);
      const finishT = 1 - podiumT;
      return {
        x: mix(finishPt.x, cfg.cx, podiumT),
        y: mix(finishPt.y, cfg.cy, podiumT),
        zoom: mix(finishZoom, wideZoom, podiumT),
        angle: finishT * Math.PI / 2,
        sx: mix(finishScreenX, topCenterX, podiumT),
        sy: mix(finishScreenY, topCenterY, podiumT),
        finishT,
        followRate: 5,
      };
    }

    render(snapshot, dtSec) {
      const { world } = this;
      const { ctx, config, cfg } = world;
      const { race } = snapshot;
      const racing = race.phase === 'racing';

      if (race.phase === 'countdown' && this.lastPhase !== 'countdown') {
        this.cam.ready = false;
      }
      this.lastPhase = race.phase;

      const target = this._computeTarget(snapshot);
      if (!this.cam.ready) {
        this.cam.x = target.x;
        this.cam.y = target.y;
        this.cam.zoom = target.zoom;
        this.cam.angle = target.angle;
        this.cam.sx = target.sx;
        this.cam.sy = target.sy;
        this.cam.ready = true;
      } else {
        const k = 1 - Math.exp(-target.followRate * dtSec);
        this.cam.x += (target.x - this.cam.x) * k;
        this.cam.y += (target.y - this.cam.y) * k;
        this.cam.zoom += (target.zoom - this.cam.zoom) * k;
        this.cam.angle += (target.angle - this.cam.angle) * k;
        this.cam.sx += (target.sx - this.cam.sx) * k;
        this.cam.sy += (target.sy - this.cam.sy) * k;
      }

      world.elapsed += dtSec;
      this.stage.style.setProperty('--team-opacity', String(ease((target.finishT - 0.65) / 0.35)));

      const { width, height } = config.stage;
      ctx.fillStyle = '#CDEBD9';
      ctx.fillRect(0, 0, width, height);

      const matrix = new DOMMatrix()
        .translate(this.cam.sx, this.cam.sy)
        .rotate(this.cam.angle * 180 / Math.PI)
        .scale(this.cam.zoom)
        .translate(-this.cam.x, -this.cam.y);

      ctx.save();
      ctx.setTransform(matrix);
      ctx.drawImage(this.worldCanvas, 0, 0);
      ctx.restore();

      if (racing) {
        const markerPt = matrix.transformPoint({ x: cfg.cx - cfg.halfW + cfg.trackWidth + 150, y: cfg.cy });
        if (markerPt.x > -80 && markerPt.x < width + 80 && markerPt.y > 460 && markerPt.y < height - 60) {
          const finalLap = race.leaderDist >= race.trackMeters - config.gameplay.lapMeters;
          LiveApp.Painter.drawBadge(ctx, markerPt.x, markerPt.y, finalLap ? '🏁 终点' : `起点 / ${config.gameplay.lapMeters}m`);
        }
      }

      const angle = this.cam.angle;
      const finishT = target.finishT;
      const runnerScale = mix(Math.min(0.9, 0.32 + 0.44 * this.cam.zoom), 0.90, finishT);
      const camera = {
        subject: target.subject,
        point: target.point,
        scale: runnerScale,
        laneWidth: cfg.trackWidth / world.laneCount * this.cam.zoom,
        project(pt) {
          const p = matrix.transformPoint(pt);
          pt.x = p.x;
          pt.y = p.y + finishT * 26;
          if (Math.abs(angle) > 0.001) {
            pt.heading += angle;
            const dx = Math.cos(pt.heading);
            if (Math.abs(dx) > 0.001) pt.facing = Math.sign(dx);
          }
        },
        cull(pt) {
          return pt.x < -120 || pt.x > width + 120 || pt.y < 320 || pt.y > height + 140;
        },
      };

      if (racing) world._drawRaceRunners(ctx, snapshot, camera);
      else world._drawRunners(ctx, snapshot, dtSec, camera);
      LiveApp.Painter.drawRaceOverlay(ctx, snapshot, config, world.elapsed);
    }
  }

  LiveApp.AutoRenderer = AutoRenderer;
})(window);
