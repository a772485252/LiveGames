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
      this.nextLoveAt = 0;
      this.nextNormalAt = 0;
    }

    prepareBackground() {
      this.cam.ready = false;
      this.shot = null;
      if (this.worldCanvas) return;
      const { worldWidth, worldHeight } = this.world;
      this.worldCanvas = document.createElement('canvas');
      this.worldCanvas.width = worldWidth;
      this.worldCanvas.height = worldHeight;
      const ctx = this.worldCanvas.getContext('2d');
      this.world._drawField(ctx);
      this.world._drawTrack(ctx);
      this.world._drawInfield(ctx);
    }

    focus(id, kind, now) {
      // 普通礼物和「找我」共用冷却，只有「爱的爆炸」能打断普通特写。
      if (kind === 'love') {
        if (now < this.nextLoveAt) return;
        this.nextLoveAt = now + 8;
      } else {
        if (now < this.nextNormalAt || (this.shot && now < this.shot.end)) return;
        this.nextNormalAt = now + 10;
      }
      this.shot = { id, kind, start: now, end: now + (kind === 'love' ? 2.8 : 2) };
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
        let point;
        let shotZoom = 1.35;
        let weight = 0;
        if (this.shot && (remaining <= 100 || race.elapsed >= this.shot.end)) this.shot = null;
        const shot = this.shot;
        if (shot) {
          subject = rankings.find(r => r.id === shot.id);
          if (subject) {
            point = world._racePoint(subject, race);
            // 一旦入弯，本次特写沿用俯视近景，出弯时不再次切镜。
            if (point.onCurve) shot.onCurve = true;
            if (shot.kind === 'love' && !shot.onCurve) {
              return {
                subject, point, giftFront: true, front: 1, finishT: 0,
                x: point.x, y: point.y, zoom: 1.75,
                angle: Math.PI / 2 - point.heading,
                sx: topCenterX, sy: 1160,
              };
            }
            weight = ease((race.elapsed - shot.start) / 0.45) * ease((shot.end - race.elapsed) / 0.6);
          }
        }
        if (!subject && midRace && race.leadChangeTimer > 0) {
          subject = rankings[0];
          point = world._racePoint(subject, race);
          shotZoom = cruiseZoom + 0.16;
          weight = ease(race.leadChangeTimer);
        }
        weight *= ease((remaining - 100) / 12);
        // 起跑直道朝屏幕下方，进弯前收回透视，特写优先。
        const straightLeft = cfg.halfH - cfg.cornerR - leaderDist * world.pxPerMeter;
        const front = ease(race.elapsed / 1.2) * ease((6 - race.elapsed) / 2)
          * ease(straightLeft / 280) * (1 - weight);
        const x = mix(topDownX, leaderPt.x, finishT + front);
        const y = mix(topDownY, leaderPt.y, finishT + front);
        const followZoom = mix(topDownZoom, 1.75, front);
        const followY = mix(mix(startY, topCenterY, startPullIn), 1240, front);
        return {
          subject, point, front,
          x: point ? mix(x, point.x, weight) : x,
          y: point ? mix(y, point.y, weight) : y,
          zoom: mix(mix(followZoom, finishZoom, finishT), shotZoom, weight),
          angle: finishT * Math.PI / 2,
          sx: mix(topCenterX + 60 * front, finishScreenX, finishT),
          sy: mix(followY, finishScreenY, finishT),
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

    // 直道只需四分之一圈的整数倍旋转，直接从底图取横条或竖条。
    _drawFrontTrack(ctx, depth, tilt) {
      const { x, y, sx, sy, zoom, angle } = this.cam;
      const { width, height } = this.worldCanvas;
      ctx.translate(sx, sy);
      ctx.transform(1, 0, tilt, 1, 0, 0);
      ctx.rotate(angle);
      const horizontal = Math.abs(angle) === Math.PI / 2;
      const reverse = angle < 0 || angle === Math.PI;
      const origin = horizontal ? x : y;
      const offset = dy => dy / (zoom * (1 + dy * depth));
      let from = offset(-sy);
      for (let dy = -sy; dy < this.world.config.stage.height - sy; dy += 4) {
        const to = offset(dy + 4);
        const src = origin + (reverse ? -to : from);
        const dst = reverse ? -dy - 4 : dy;
        if (src < (horizontal ? width : height) && src + to - from > 0) {
          const scale = zoom * (1 + (dy + 2) * depth);
          if (horizontal) {
            ctx.drawImage(this.worldCanvas, src, 0, to - from, height,
              dst, -y * scale, 4, height * scale);
          } else {
            ctx.drawImage(this.worldCanvas, 0, src, width, to - from,
              -x * scale, dst, width * scale, 4);
          }
        }
        from = to;
      }
    }

    render(snapshot, dtSec) {
      const { world } = this;
      const { ctx, config, cfg } = world;
      const { race } = snapshot;
      const racing = race.phase === 'racing';

      if (race.phase === 'countdown' && this.lastPhase !== 'countdown') {
        this.cam.ready = false;
        this.nextLoveAt = 0;
        this.nextNormalAt = 0;
      }
      this.lastPhase = race.phase;

      const target = this._computeTarget(snapshot);
      // 直道特写直接切入、跟随和切回，避免整张操场旋转。
      if (!this.cam.ready || target.giftFront || this.cam.giftFront) {
        this.cam.giftFront = target.giftFront;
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

      const front = target.front || 0;
      const depth = front * 0.00052;
      const tilt = front * 0.24;
      const { sx, sy } = this.cam;
      const projectPoint = pt => {
        const p = matrix.transformPoint(pt);
        if (front) {
          const dy = p.y - sy;
          const scale = 1 / (1 - dy * depth);
          p.x = sx + (p.x - sx + tilt * dy) * scale;
          p.y = sy + dy * scale;
        }
        return p;
      };
      ctx.save();
      if (front) this._drawFrontTrack(ctx, depth, tilt);
      else {
        ctx.setTransform(matrix);
        ctx.drawImage(this.worldCanvas, 0, 0);
      }
      ctx.restore();

      if (racing) {
        const markerPt = projectPoint({ x: cfg.cx - cfg.halfW + cfg.trackWidth + 150, y: cfg.cy });
        if (markerPt.x > -80 && markerPt.x < width + 80 && markerPt.y > 460 && markerPt.y < height - 60) {
          const finalLap = race.leaderDist >= race.trackMeters - config.gameplay.lapMeters;
          LiveApp.Painter.drawBadge(ctx, markerPt.x, markerPt.y, finalLap ? '🏁 终点' : `起点 / ${config.gameplay.lapMeters}m`);
        }
      }

      const angle = this.cam.angle;
      const finishT = target.finishT;
      const runnerScale = mix(Math.min(0.9 + front * 0.25, 0.32 + 0.44 * this.cam.zoom), 0.90, finishT);
      const camera = {
        subject: target.subject,
        point: target.point,
        scale: runnerScale,
        laneWidth: cfg.trackWidth / world.laneCount * this.cam.zoom,
        project(pt, leader) {
          const p = projectPoint(pt);
          if (front) {
            const scale = 1 + (p.y - sy) * depth;
            const featured = target.giftFront ? pt === target.point : leader;
            pt.scale = runnerScale * scale * mix(1, featured ? 1.30 : 1.15, front);
            pt.laneWidth = this.laneWidth * scale;
          }
          pt.x = p.x;
          pt.y = p.y + finishT * 26;
          if (Math.abs(angle) > 0.001) {
            pt.heading += angle;
            const dx = Math.cos(pt.heading);
            if (Math.abs(dx) > 0.001) pt.facing = Math.sign(dx);
            else if (target.giftFront) pt.facing = 1;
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
