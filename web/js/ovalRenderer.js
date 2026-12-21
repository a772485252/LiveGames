(function (global) {
  'use strict';

  const LiveApp = (global.LiveApp = global.LiveApp || {});
  const P = LiveApp.Painter;

  // 椭圆镜头：全员沿 4 赛道逆时针真绕圈，人多时使用
  class OvalRenderer {
    constructor(ctx, config) {
      this.ctx = ctx;
      this.config = config;
      this.cfg = config.oval;
      const { cx, cy } = this.cfg;
      this.panel = { left: cx - 160, right: cx + 160, top: cy - 110, bottom: cy + 110 };
      this.elapsed = 0;
      this.view = new Map(); // runnerId -> { offset, lane } 仅用于平滑移动
      this.props = this._generateProps();
    }

    get innerRadius() {
      return this.cfg.outerRadius - this.cfg.trackWidth;
    }

    get laneCount() {
      return this.config.gameplay.lanes;
    }

    _generateProps() {
      const { width, height } = this.config.stage;
      const { cx, cy, outerRadius, straightLen } = this.cfg;
      const halfS = straightLen / 2;
      const rand = P.seededRandom(42);
      const items = [];
      for (let i = 0; i < 90; i++) {
        const x = 30 + rand() * (width - 60);
        const y = 480 + rand() * (height - 560);
        const dy = Math.max(0, Math.abs(y - cy) - halfS);
        if (Math.hypot(x - cx, dy) < outerRadius + 30) continue;
        items.push({
          x,
          y,
          kind: i % 4 === 0 ? 'flower' : 'tuft',
          scale: 0.72 + rand() * 0.45,
          tint: i % 2 === 0 ? '#85BC4C' : '#76AD3F',
        });
      }
      return items;
    }

    prepareBackground(canvas) {
      canvas.width = this.config.stage.width;
      canvas.height = this.config.stage.height;
      const ctx = canvas.getContext('2d');
      this._drawField(ctx);
      this._drawTrack(ctx);
      this._drawInfield(ctx);
    }

    render(snapshot, dtSec, background) {
      this.elapsed += dtSec;
      const ctx = this.ctx;
      ctx.drawImage(background, 0, 0);
      this._drawScoreboard(ctx, snapshot);
      this._drawRunners(ctx, snapshot, dtSec);
    }

    // 从左侧中点逆时针出发。半圈由两段半直道和一个半圆组成，后半圈中心对称。
    _trackPoint(progress, lane) {
      const { cx, cy, trackWidth, straightLen } = this.cfg;
      const p = progress - Math.floor(progress);
      const side = p < 0.5 ? 1 : -1;
      // 用中线确定整排的进度和角度，各道只改变半径。
      const mid = this.innerRadius + trackWidth / 2;
      const radius = this.innerRadius + (lane + 0.5) * trackWidth / this.laneCount;
      const halfLap = straightLen + Math.PI * mid;
      const d = (p % 0.5) * 2 * halfLap;
      const halfS = straightLen / 2;
      const angle = Math.max(0, Math.min(Math.PI, (d - halfS) / mid));
      const straight = Math.min(d, halfS, halfLap - d);
      return {
        x: cx - side * radius * Math.cos(angle),
        y: cy + side * (straight + radius * Math.sin(angle)),
        facing: side,
        heading: side * Math.PI / 2 - angle,
      };
    }

    _stadiumPath(ctx, radius, dy = 0) {
      const { cx, cy, straightLen } = this.cfg;
      const halfS = straightLen / 2;
      ctx.beginPath();
      ctx.arc(cx, cy + dy - halfS, radius, Math.PI, 0, false);
      ctx.lineTo(cx + radius, cy + dy + halfS);
      ctx.arc(cx, cy + dy + halfS, radius, 0, Math.PI, false);
      ctx.closePath();
    }

    _drawField(ctx) {
      const { width, height } = this.config.stage;
      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, '#B5E17A');
      grad.addColorStop(0.5, '#A5D56A');
      grad.addColorStop(1, '#94C659');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      for (const p of this.props) {
        if (p.kind === 'tuft') {
          P.drawTuft(ctx, p.x, p.y, p.scale, p.tint);
        } else {
          P.drawFlower(ctx, p.x, p.y, p.scale);
        }
      }

      // 只放在椭圆四角的空地上，避开顶部 HUD
      P.drawGrandstand(ctx, 125, 610, 0.55);
      P.drawTree(ctx, 960, 580, 0.85);
      P.drawPennants(ctx, 985, 660);
      P.drawTree(ctx, 90, 1580, 0.9);
      P.drawTree(ctx, 220, 1640, 0.7);
      P.drawTree(ctx, 990, 1560, 0.85);
    }

    _drawTrack(ctx) {
      const { cx, cy, outerRadius, trackWidth, straightLen } = this.cfg;
      const lanes = this.laneCount;
      const inner = this.innerRadius;
      const halfS = straightLen / 2;
      const laneW = trackWidth / lanes;

      // 外圈投影
      this._stadiumPath(ctx, outerRadius + 12, 10);
      ctx.fillStyle = 'rgba(74, 52, 40, 0.14)';
      ctx.fill();

      // 跑道本体（外轮廓减内轮廓）
      ctx.save();
      const grad = ctx.createLinearGradient(0, cy - halfS - outerRadius, 0, cy + halfS + outerRadius);
      grad.addColorStop(0, '#E2684F');
      grad.addColorStop(0.5, '#D95B43');
      grad.addColorStop(1, '#CC513A');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy - halfS, outerRadius, Math.PI, 0, false);
      ctx.lineTo(cx + outerRadius, cy + halfS);
      ctx.arc(cx, cy + halfS, outerRadius, 0, Math.PI, false);
      ctx.closePath();
      ctx.moveTo(cx + inner, cy - halfS);
      ctx.arc(cx, cy - halfS, inner, 0, Math.PI, true);
      ctx.lineTo(cx - inner, cy + halfS);
      ctx.arc(cx, cy + halfS, inner, Math.PI, 0, true);
      ctx.closePath();
      ctx.fill('evenodd');
      ctx.restore();

      // 内外白边 + 车道虚线
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 253, 247, 0.9)';
      ctx.lineWidth = 6;
      this._stadiumPath(ctx, outerRadius - 4);
      ctx.stroke();
      this._stadiumPath(ctx, inner + 4);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 253, 247, 0.55)';
      ctx.lineWidth = 3.5;
      ctx.setLineDash([26, 22]);
      for (let i = 1; i < lanes; i++) {
        this._stadiumPath(ctx, inner + i * laneW);
        ctx.stroke();
      }
      ctx.restore();

      this._drawStartLine(ctx);
    }

    _drawStartLine(ctx) {
      const { cx, cy, outerRadius, trackWidth } = this.cfg;
      const lanes = this.laneCount;
      const inner = this.innerRadius;
      const left = cx - outerRadius;
      const cellW = 20;
      const rowH = 14;
      const cols = Math.ceil(trackWidth / cellW);

      ctx.save();
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < cols; c++) {
          const x = left + c * cellW;
          const w = Math.min(cellW, left + trackWidth - x);
          ctx.fillStyle = (r + c) % 2 === 0 ? P.CREAM : P.INK;
          ctx.fillRect(x, cy - rowH + r * rowH, w, rowH);
        }
      }

      const laneW = trackWidth / lanes;
      ctx.fillStyle = 'rgba(255, 253, 247, 0.75)';
      ctx.font = `800 26px ${P.FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < lanes; i++) {
        ctx.fillText(String(i + 1), cx - inner - (i + 0.5) * laneW, cy + 36);
      }
      ctx.restore();
    }

    _drawInfield(ctx) {
      const { cx, cy, straightLen } = this.cfg;
      const inner = this.innerRadius;
      const halfS = straightLen / 2;

      ctx.save();
      this._stadiumPath(ctx, inner - 2);
      ctx.clip();
      const top = cy - halfS - inner;
      const bottom = cy + halfS + inner;
      for (let y = top, i = 0; y < bottom; y += 52, i++) {
        ctx.fillStyle = i % 2 === 0 ? '#9ED160' : '#92C655';
        ctx.fillRect(cx - inner, y, inner * 2, 52);
      }
      ctx.strokeStyle = 'rgba(255, 253, 247, 0.5)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, 120, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    _drawScoreboard(ctx, snapshot) {
      const { cx, cy } = this.cfg;
      const { leader, queue } = snapshot;
      const { left, right, top, bottom } = this.panel;
      ctx.save();
      P.roundRect(ctx, left, top, right - left, bottom - top, 32);
      ctx.fillStyle = 'rgba(255, 252, 244, 0.97)';
      ctx.fill();
      ctx.strokeStyle = P.CREAM;
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.translate(cx, cy);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      P.roundRect(ctx, -76, -96, 152, 40, 20);
      ctx.fillStyle = '#FFE3B5';
      ctx.fill();
      ctx.fillStyle = '#924021';
      ctx.font = `800 24px ${P.FONT}`;
      ctx.fillText('★ 领队', 0, -75);
      ctx.fillStyle = P.INK;
      ctx.font = `900 34px ${P.FONT}`;
      const name = leader
        ? this.config.avatars[leader.avatarIndex].emoji + ' ' + leader.nickname
        : '虚位以待';
      ctx.fillText(P.shortLabel(name, 8), 0, -25, 280);
      ctx.fillStyle = '#715647';
      ctx.font = `700 24px ${P.FONT}`;
      ctx.fillText(`排队等候 · ${queue.length} 人`, 0, 19);
      ctx.font = `700 22px ${P.FONT}`;
      const next = queue.length ? '下一位  ' + P.shortLabel(queue[0].nickname, 7) : '暂无排队';
      ctx.fillText(snapshot.lapBannerText || next, 0, 66, 272);
      ctx.restore();
    }

    _drawRunners(ctx, snapshot, dtSec) {
      const lanes = snapshot.lanes;
      const totalRunners = snapshot.runners.length;
      if (totalRunners === 0) {
        this.view.clear();
        return;
      }

      const laneCount = lanes.length;
      // 固定排距，队尾与排头之间留空。人数增减只改变队伍长度。
      const rowGap = 1 / (Math.ceil(this.config.gameplay.maxRunners / laneCount) + 1);
      const lerp = Math.min(1, dtSec * 6.5);
      const base = Math.min(0.68, this.cfg.trackWidth / laneCount / 96);
      const leaderId = snapshot.leader ? snapshot.leader.id : null;
      const lap = snapshot.lapProgressFloat || 0;

      const seen = new Set();
      const items = [];
      for (let laneIdx = 0; laneIdx < laneCount; laneIdx++) {
        const lane = lanes[laneIdx];
        for (let pos = 0; pos < lane.length; pos++) {
          const r = lane[pos];
          const targetOffset = -pos * rowGap;

          let v = this.view.get(r.id);
          if (!v) {
            v = { offset: targetOffset, lane: laneIdx };
            this.view.set(r.id, v);
          }
          v.offset += (targetOffset - v.offset) * lerp;
          v.lane += (laneIdx - v.lane) * lerp;
          seen.add(r.id);

          const pt = this._trackPoint(lap + v.offset, v.lane);
          const leader = r.id === leaderId;
          items.push({ r, ...pt, leader, highlighted: leader || r.highlightTimer > 0 });
        }
      }

      for (const id of this.view.keys()) {
        if (!seen.has(id)) this.view.delete(id);
      }

      items.sort((a, b) => a.y - b.y);
      P.drawTeam(ctx, items, this.config, this.elapsed, base, {
        compact: true,
        panel: this.panel,
      });
    }
  }

  LiveApp.OvalRenderer = OvalRenderer;
})(window);
