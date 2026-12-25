(function (global) {
  'use strict';

  const LiveApp = (global.LiveApp = global.LiveApp || {});
  const P = LiveApp.Painter;

  // 横向镜头：与椭圆镜头共用同一套跑道与全员队列，仅视角不同
  class HorizontalRenderer {
    constructor(ctx, config) {
      this.ctx = ctx;
      this.config = config;
      this.cfg = config.horizontal;
      this.elapsed = 0;
      this.view = new Map(); // 相对排头的位置，用于平滑入场和换位
      this.props = this._generateProps();
    }

    get laneCount() {
      return this.config.gameplay.lanes;
    }

    get rowStep() {
      const { rightMargin, formationStartX, visibleCols } = this.cfg;
      return (this.config.stage.width - rightMargin - formationStartX) / Math.max(1, visibleCols - 1);
    }

    _generateProps() {
      const { width, height } = this.config.stage;
      const { trackTop, trackHeight } = this.cfg;
      const trackBottom = trackTop + trackHeight;
      const rand = P.seededRandom(7);
      const items = [];
      for (let i = 0; i < 65; i++) {
        const isTop = i % 2 === 0;
        items.push({
          x: rand() * width,
          y: isTop
            ? 80 + rand() * (trackTop - 130)
            : trackBottom + 45 + rand() * (height - trackBottom - 100),
          kind: i % 5 === 0 ? 'flower' : 'tuft',
          scale: 0.75 + rand() * 0.5,
          tint: i % 2 === 0 ? '#92C6A8' : '#82BA9A',
        });
      }
      return items;
    }

    prepareBackground(canvas) {
      // 两边各留 30px，花草不会在拼接处被裁断。
      canvas.width = this.config.stage.width + 60;
      canvas.height = this.config.stage.height;
      const ctx = canvas.getContext('2d');
      this._drawGrass(ctx);
      this._drawTrackBase(ctx);
    }

    render(snapshot, dtSec, background) {
      this.elapsed += dtSec;
      const ctx = this.ctx;
      const lerp = Math.min(1, dtSec * 6.5);
      // 固定近景：休闲按跑操圈数推进，竞速时摄像机跟随第一名
      const race = snapshot.race;
      const isRacing = race && race.phase === 'racing' && race.entries;
      const worldDist = isRacing
        ? this.cfg.leaderX + (race.leaderDist / this.config.gameplay.lapMeters) * this.cfg.lapLengthPx
        : this.cfg.leaderX + snapshot.lapProgressFloat * this.cfg.lapLengthPx;

      this.drawBackground(background, worldDist, isRacing ? race : null);
      const hidden = isRacing
        ? this._drawRaceRunners(ctx, snapshot, lerp)
        : this._drawRunners(ctx, snapshot, lerp);
      this._drawHiddenHint(ctx, hidden, isRacing);
      P.drawRaceOverlay(ctx, snapshot, this.config, this.elapsed);
    }

    drawBackground(background, worldDist, race, outerLaneFirst = false) {
      const { width } = this.config.stage;
      const ctx = this.ctx;
      const shift = (Math.round(worldDist) + width) % background.width;
      ctx.drawImage(background, shift - background.width, 0);
      if (shift < width) ctx.drawImage(background, shift, 0);
      this._drawScenery(ctx, worldDist);
      this._drawTrack(ctx, worldDist, race, outerLaneFirst);
    }

    _markerX(worldDist, offset) {
      const lap = this.cfg.lapLengthPx;
      let rel = (worldDist - offset) % lap;
      if (rel < 0) rel += lap;
      if (rel > lap - 360) rel -= lap;
      return rel;
    }

    _drawGrass(ctx) {
      const { width, height } = ctx.canvas;
      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, '#D9F2E3');
      grad.addColorStop(0.5, '#CDEBD9');
      grad.addColorStop(1, '#BDE2CE');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      for (const p of this.props) {
        const x = p.x + 30;
        if (p.kind === 'tuft') {
          P.drawTuft(ctx, x, p.y, p.scale, p.tint);
        } else {
          P.drawFlower(ctx, x, p.y, p.scale);
        }
      }
    }

    _drawScenery(ctx, worldDist) {
      const { width } = this.config.stage;
      const { trackTop, trackHeight } = this.cfg;
      const inView = (x, pad) => x > -pad && x < width + pad;
      const standX = this._markerX(worldDist, 320);
      if (inView(standX, 240)) P.drawGrandstand(ctx, standX, trackTop - 22, 1);

      for (const offset of [920, 1520, 2120]) {
        const x = this._markerX(worldDist, offset);
        if (inView(x, 120)) P.drawTree(ctx, x, trackTop - 26, 1);
      }
      for (const offset of [150, 750, 1350, 1950]) {
        const x = this._markerX(worldDist, offset);
        if (inView(x, 120)) P.drawPennants(ctx, x, trackTop + trackHeight + 28);
      }
    }

    _drawTrackBase(ctx) {
      const { width } = ctx.canvas;
      const { trackTop, trackHeight } = this.cfg;
      const trackBottom = trackTop + trackHeight;

      ctx.fillStyle = 'rgba(74, 52, 40, 0.12)';
      ctx.fillRect(0, trackTop - 12, width, trackHeight + 24);

      const grad = ctx.createLinearGradient(0, trackTop, 0, trackBottom);
      grad.addColorStop(0, '#96B4D9');
      grad.addColorStop(0.5, '#8FAED4');
      grad.addColorStop(1, '#88A8CF');
      ctx.fillStyle = grad;
      ctx.fillRect(0, trackTop, width, trackHeight);

      ctx.fillStyle = 'rgba(255, 253, 247, 0.85)';
      ctx.fillRect(0, trackTop + 8, width, 6);
      ctx.fillRect(0, trackBottom - 14, width, 6);

      // 赛道外沿轻量运动会白色矮护栏（绘制在离屏底图中，随背景平滑卷动）
      const drawFence = (railY, postTop) => {
        ctx.fillStyle = 'rgba(255, 253, 247, 0.78)';
        ctx.fillRect(0, railY, width, 5);
        ctx.fillStyle = 'rgba(235, 228, 214, 0.9)';
        for (let px = 30; px < width; px += 95) {
          ctx.fillRect(px - 3, postTop, 6, 18);
        }
      };
      drawFence(trackTop - 22, trackTop - 25);
      drawFence(trackBottom + 16, trackBottom + 10);
    }

    _drawTrack(ctx, worldDist, race, outerLaneFirst) {
      const { width } = this.config.stage;
      const { trackTop, trackHeight } = this.cfg;
      const lanes = this.laneCount;
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 253, 247, 0.58)';
      ctx.lineWidth = 4;
      ctx.setLineDash([36, 32]);
      ctx.lineDashOffset = -worldDist;
      for (let i = 1; i < lanes; i++) {
        const y = trackTop + (trackHeight / lanes) * i;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
      ctx.restore();

      const { lapMeters } = this.config.gameplay;
      const metersAt = x => Math.round((worldDist - x) * lapMeters / this.cfg.lapLengthPx);
      for (let i = 1; i < 4; i++) {
        const x = this._markerX(worldDist, this.cfg.lapLengthPx * i / 4);
        if (race && metersAt(x) < 0) continue;
        if (x > -100 && x < width + 100) {
          ctx.fillStyle = 'rgba(255, 253, 247, 0.35)';
          ctx.fillRect(x - 3, trackTop + 14, 6, trackHeight - 28);
          ctx.fillStyle = '#A97852';
          ctx.fillRect(x - 4, trackTop - 40, 8, 34);
          P.drawBadge(ctx, x, trackTop - 52, `${race ? metersAt(x) : lapMeters * i / 4}m`);
        }
      }

      const startX = this._markerX(worldDist, 0);
      if (startX > -160 && startX < width + 160) {
        const meters = metersAt(startX);
        this._drawFinishLine(ctx, startX, !race ? '起 / 终点'
          : meters === race.trackMeters ? '🏁 终点' : meters ? `${meters}m` : '起跑', outerLaneFirst);
      }
    }

    _drawFinishLine(ctx, x, label, outerLaneFirst) {
      const { trackTop, trackHeight } = this.cfg;
      const lanes = this.laneCount;
      const trackBottom = trackTop + trackHeight;
      const colW = 22;
      const cellH = 26;
      const topY = trackTop + 14;
      const rows = Math.ceil((trackHeight - 28) / cellH);

      ctx.save();
      for (let r = 0; r < rows; r++) {
        const y = topY + r * cellH;
        const h = Math.min(cellH, trackBottom - 14 - y);
        for (let c = 0; c < 2; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? P.CREAM : P.INK;
          ctx.fillRect(x - colW + c * colW, y, colW, h);
        }
      }

      const laneH = trackHeight / lanes;
      ctx.fillStyle = 'rgba(255, 253, 247, 0.55)';
      ctx.font = `900 56px ${P.FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < lanes; i++) {
        ctx.fillText(String(outerLaneFirst ? lanes - i : i + 1), x + 48, trackTop + laneH * (i + 0.5) + 2);
      }

      // 起终点旗杆与横幅
      const poleTop = trackTop - 98;
      ctx.fillStyle = '#C99C6B';
      ctx.strokeStyle = P.INK;
      ctx.lineWidth = 3;
      ctx.fillRect(x - 5, poleTop, 10, 88);
      ctx.strokeRect(x - 5, poleTop, 10, 88);

      P.roundRect(ctx, x - 64, poleTop - 52, 128, 42, 14);
      ctx.fillStyle = '#FF7A59';
      ctx.fill();
      ctx.strokeStyle = P.CREAM;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = P.CREAM;
      ctx.font = `800 22px ${P.FONT}`;
      ctx.fillText(label, x, poleTop - 30);
      ctx.restore();
    }

    _drawRunners(ctx, snapshot, lerp) {
      const { width } = this.config.stage;
      const { trackTop, trackHeight, leaderX, formationStartX, visibleCols } = this.cfg;
      const lanes = snapshot.lanes;
      const laneCount = lanes.length;
      if (!snapshot.runners.length) {
        this.view.clear();
        return 0;
      }

      const laneH = trackHeight / laneCount;
      const step = this.rowStep;
      const base = 0.88;

      const seen = new Set();
      const items = [];
      let hidden = 0;

      // 4 条跑道（每道只显示前 visibleCols 排）
      for (let laneIdx = 0; laneIdx < laneCount; laneIdx++) {
        const lane = lanes[laneIdx];
        if (lane.length > visibleCols) hidden += lane.length - visibleCols;
        const ty = trackTop + laneH * (laneIdx + 0.5) + 26;
        const count = Math.min(lane.length, visibleCols);
        for (let pos = 0; pos < count; pos++) {
          const r = lane[pos];
          const tx = formationStartX + pos * step;
          let v = this.view.get(r.id);
          if (!v) {
            v = { x: width + 90, y: ty };
            this.view.set(r.id, v);
          }
          v.x += (tx - v.x) * lerp;
          v.y += (ty - v.y) * lerp;
          seen.add(r.id);

          items.push({
            r, x: v.x, y: v.y, leader: false, champion: r.id === snapshot.race.championId, highlighted: r.highlightTimer > 0,
          });
        }
      }

      // 独立领跑位：位于 4 道正前方
      if (snapshot.leader) {
        const r = snapshot.leader;
        const ty = trackTop + trackHeight / 2 + 24;
        let v = this.view.get(r.id);
        if (!v) {
          v = { x: leaderX, y: ty };
          this.view.set(r.id, v);
        }
        v.x += (leaderX - v.x) * lerp;
        v.y += (ty - v.y) * lerp;
        seen.add(r.id);

        items.push({
          r, x: v.x, y: v.y, leader: true, champion: r.id === snapshot.race.championId, highlighted: true,
        });
      }

      for (const id of this.view.keys()) {
        if (!seen.has(id)) this.view.delete(id);
      }

      items.sort((a, b) => a.y - b.y);
      P.drawTeam(ctx, items, this.config, this.elapsed, base, snapshot.race.phase !== 'idle');
      return hidden;
    }

    _drawRaceRunners(ctx, snapshot, lerp) {
      const { width } = this.config.stage;
      const { trackTop, trackHeight, leaderX, lapLengthPx } = this.cfg;
      const race = snapshot.race;
      const laneCount = snapshot.lanes.length;
      const laneH = trackHeight / laneCount;
      const pxPerMeter = lapLengthPx / this.config.gameplay.lapMeters;
      const firstId = race.rankings[0]?.id || null;
      const base = 0.88;

      const seen = new Set();
      const items = [];
      let hidden = 0;
      let offscreenFind = null;

      for (let idx = 0; idx < race.rankings.length; idx++) {
        const entry = race.rankings[idx];
        const { runner: r, boostKind, boostMult, boostVehicle } = entry;
        const laneIdx = race.laneMap.get(r.id) ?? 0;
        const tx = leaderX + (race.leaderDist - entry.distanceM) * pxPerMeter;
        const ty = trackTop + laneH * (laneIdx + 0.5) + 26;
        let v = this.view.get(r.id);
        if (!v) {
          v = { x: tx, y: ty };
          this.view.set(r.id, v);
        }
        v.x = entry.finished ? tx : v.x + (tx - v.x) * lerp;
        v.y += (ty - v.y) * lerp;
        seen.add(r.id);

        if (v.x > width + 110) {
          hidden++;
          if (r.finding && r.highlightTimer > 0 && (!offscreenFind || r.highlightTimer > offscreenFind.r.highlightTimer)) {
            offscreenFind = { r, rank: idx + 1 };
          }
          continue;
        }
        items.push({
          r, boostKind, boostMult, boostVehicle,
          x: v.x,
          y: v.y,
          leader: r.id === firstId,
          highlighted: r.id === firstId || !!boostKind || r.highlightTimer > 0,
        });
      }

      for (const id of this.view.keys()) {
        if (!seen.has(id)) this.view.delete(id);
      }

      items.sort((a, b) => a.y - b.y || a.highlighted - b.highlighted);
      P.drawTeam(ctx, items, this.config, this.elapsed, base, true);
      if (offscreenFind) {
        const { r, rank } = offscreenFind;
        P.drawFindHint(ctx, `→ ${P.shortLabel(r.nickname, 6)} 在第 ${rank} 名，发「加油」或点赞冲上来！`, this.config);
      }
      return hidden;
    }

    _drawHiddenHint(ctx, hidden, isRacing = false) {
      if (hidden <= 0) return;
      const { width } = this.config.stage;
      const y = 576;
      const text = isRacing
        ? `后方还有 ${hidden} 名选手正在追赶 · 切椭圆看全程`
        : `后方还有 ${hidden} 人在跑 · 切椭圆看全员`;

      ctx.save();
      ctx.font = `800 22px ${P.FONT}`;
      const w = ctx.measureText(text).width + 44;
      P.roundRect(ctx, width / 2 - w / 2, y - 22, w, 44, 999);
      ctx.fillStyle = 'rgba(42, 58, 36, 0.74)';
      ctx.fill();
      ctx.fillStyle = P.CREAM;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, width / 2, y + 1);
      ctx.restore();
    }
  }

  LiveApp.HorizontalRenderer = HorizontalRenderer;
})(window);
