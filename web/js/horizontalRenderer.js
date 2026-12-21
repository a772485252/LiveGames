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
          tint: i % 2 === 0 ? '#85BC4C' : '#76AD3F',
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
      const { width } = this.config.stage;
      const ctx = this.ctx;
      const longest = Math.max(1, ...snapshot.lanes.map((lane) => lane.length));
      const span = Math.min(width - 2 * this.cfg.sideMargin, (longest - 1) * 220);
      const step = span / Math.max(1, longest - 1);
      const lerp = Math.min(1, dtSec * 6.5);
      // 人数变化时跑道和队伍共用同一个平滑移动的排头坐标。
      const target = (width - span) / 2;
      this.frontX = this.view.size ? this.frontX + (target - this.frontX) * lerp : target;
      const worldDist = this.frontX + snapshot.lapProgressFloat * this.cfg.lapLengthPx;

      const shift = (Math.round(worldDist) + width) % background.width;
      ctx.drawImage(background, shift - background.width, 0);
      if (shift < width) ctx.drawImage(background, shift, 0);
      this._drawScenery(ctx, worldDist);
      this._drawTrack(ctx, worldDist);
      this._drawRunners(ctx, snapshot, longest, step, lerp);
      P.drawLapBanner(ctx, snapshot, width / 2, 494);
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
      grad.addColorStop(0, '#B3DF78');
      grad.addColorStop(0.5, '#A5D56A');
      grad.addColorStop(1, '#97C95C');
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
      grad.addColorStop(0, '#DF644B');
      grad.addColorStop(1, '#CE533B');
      ctx.fillStyle = grad;
      ctx.fillRect(0, trackTop, width, trackHeight);

      ctx.fillStyle = 'rgba(255, 253, 247, 0.85)';
      ctx.fillRect(0, trackTop + 8, width, 6);
      ctx.fillRect(0, trackBottom - 14, width, 6);
    }

    _drawTrack(ctx, worldDist) {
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

      for (let i = 1; i < 4; i++) {
        const x = this._markerX(worldDist, this.cfg.lapLengthPx * i / 4);
        if (x > -100 && x < width + 100) {
          ctx.fillStyle = 'rgba(255, 253, 247, 0.35)';
          ctx.fillRect(x - 3, trackTop + 14, 6, trackHeight - 28);
          ctx.fillStyle = '#A97852';
          ctx.fillRect(x - 4, trackTop - 40, 8, 34);
          P.drawBadge(ctx, x, trackTop - 52, `${this.config.gameplay.lapMeters * i / 4}m`);
        }
      }

      const startX = this._markerX(worldDist, 0);
      if (startX > -160 && startX < width + 160) {
        this._drawFinishLine(ctx, startX);
      }
    }

    _drawFinishLine(ctx, x) {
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
        ctx.fillText(String(i + 1), x + 48, trackTop + laneH * (i + 0.5) + 2);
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
      ctx.fillText('起 / 终点', x, poleTop - 30);
      ctx.restore();
    }

    _drawRunners(ctx, snapshot, longest, step, lerp) {
      const { width } = this.config.stage;
      const { trackTop, trackHeight } = this.cfg;
      const lanes = snapshot.lanes;
      const laneCount = lanes.length;
      if (!snapshot.runners.length) {
        this.view.clear();
        return;
      }

      const laneH = trackHeight / laneCount;
      const base = Math.max(0.64, 1.12 - Math.max(0, longest - 4) * 0.045);
      const leaderId = snapshot.leader ? snapshot.leader.id : null;

      const seen = new Set();
      const items = [];
      for (let laneIdx = 0; laneIdx < laneCount; laneIdx++) {
        const lane = lanes[laneIdx];
        const ty = trackTop + laneH * (laneIdx + 0.5) + 26;
        for (let pos = 0; pos < lane.length; pos++) {
          const r = lane[pos];
          const from = this.view.get(r.id) ?? (pos === 0 ? 0 : width + 90 - this.frontX);
          const offset = from + (pos * step - from) * lerp;
          this.view.set(r.id, offset);
          seen.add(r.id);

          const leader = r.id === leaderId;
          items.push({
            r, x: this.frontX + offset, y: ty, leader, highlighted: leader || r.highlightTimer > 0,
            minTop: laneIdx === 0 ? trackTop - laneH / 2 : ty - laneH + 8,
          });
        }
      }

      for (const id of this.view.keys()) {
        if (!seen.has(id)) this.view.delete(id);
      }

      P.drawTeam(ctx, items, this.config, this.elapsed, base, {
        compact: longest > 1 && step < 160,
      });
    }
  }

  LiveApp.HorizontalRenderer = HorizontalRenderer;
})(window);
