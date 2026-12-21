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

    render(snapshot, dtSec) {
      this.elapsed += dtSec;
      const { width, height } = this.config.stage;
      const ctx = this.ctx;
      ctx.clearRect(0, 0, width, height);

      this._drawField(ctx);
      this._drawTrack(ctx);
      this._drawInfield(ctx, snapshot);
      this._drawRunners(ctx, snapshot, dtSec);

      const { cx, cy, straightLen } = this.cfg;
      P.drawLapBanner(ctx, snapshot, cx, cy - straightLen / 2 - this.innerRadius + 120);
    }

    // 逆时针赛道坐标：progress=0 在左直道中点；返回坐标与朝向（1 朝右 / -1 朝左）
    _trackPoint(progress, laneFloat) {
      const { cx, cy, trackWidth, straightLen } = this.cfg;
      const lanes = this.laneCount;
      const R = this.innerRadius + (laneFloat + 0.5) * (trackWidth / lanes);
      const halfS = straightLen / 2;
      const arc = Math.PI * R;
      const total = 2 * straightLen + 2 * arc;

      let p = progress % 1;
      if (p < 0) p += 1;
      const d = p * total;

      if (d < halfS) return { x: cx - R, y: cy + d, facing: 1 };
      if (d < halfS + arc) {
        const a = Math.PI - (d - halfS) / R;
        return { x: cx + R * Math.cos(a), y: cy + halfS + R * Math.sin(a), facing: 1 };
      }
      if (d < halfS + arc + straightLen) {
        return { x: cx + R, y: cy + halfS - (d - halfS - arc), facing: -1 };
      }
      if (d < halfS + 2 * arc + straightLen) {
        const a = -(d - halfS - arc - straightLen) / R;
        return { x: cx + R * Math.cos(a), y: cy - halfS + R * Math.sin(a), facing: -1 };
      }
      return { x: cx - R, y: cy - halfS + (d - halfS - 2 * arc - straightLen), facing: 1 };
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

    _drawInfield(ctx, snapshot) {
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

      // 里程牌放在内场边缘，避免伸进顶部 HUD
      P.drawBadge(ctx, cx - inner + 58, cy, '起/终点');
      P.drawBadge(ctx, cx, cy + halfS + inner - 34, '100m');
      P.drawBadge(ctx, cx + inner - 48, cy, '200m');
      P.drawBadge(ctx, cx, top + 34, '300m');

      this._drawScoreboard(ctx, snapshot);
    }

    _drawScoreboard(ctx, snapshot) {
      const { cx, cy } = this.cfg;
      const w = 320;
      const h = 300;
      const lapMeters = this.config.gameplay.lapMeters;
      const lapFrac = (snapshot.lapProgressFloat || 0) % 1;
      const leader = snapshot.leader;
      const leaderEmoji = leader
        ? (this.config.avatars[leader.avatarIndex] || this.config.avatars[0]).emoji
        : '🐻';

      ctx.save();
      P.roundRect(ctx, cx - w / 2, cy - h / 2 + 8, w, h, 28);
      ctx.fillStyle = 'rgba(74, 52, 40, 0.16)';
      ctx.fill();
      P.roundRect(ctx, cx - w / 2, cy - h / 2, w, h, 28);
      ctx.fillStyle = 'rgba(255, 252, 244, 0.95)';
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 4;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#7D6455';
      ctx.font = `800 20px ${P.FONT}`;
      ctx.fillText(`当前 ${snapshot.runners.length} / ${snapshot.maxRunners} 人同跑`, cx, cy - 112);

      ctx.fillStyle = P.INK;
      ctx.font = `900 50px ${P.FONT}`;
      ctx.fillText(`第 ${snapshot.currentLap} 圈`, cx, cy - 60);

      ctx.fillStyle = '#3F6F2B';
      ctx.font = `800 24px ${P.FONT}`;
      ctx.fillText(`${Math.round(lapFrac * lapMeters)}m / ${lapMeters}m`, cx, cy - 8);

      const barW = 240;
      P.roundRect(ctx, cx - barW / 2, cy + 16, barW, 14, 999);
      ctx.fillStyle = 'rgba(74, 52, 40, 0.12)';
      ctx.fill();
      P.roundRect(ctx, cx - barW / 2, cy + 16, Math.max(14, barW * lapFrac), 14, 999);
      ctx.fillStyle = '#68C14F';
      ctx.fill();

      P.roundRect(ctx, cx - 130, cy + 48, 260, 42, 999);
      ctx.fillStyle = 'rgba(255, 122, 89, 0.14)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 122, 89, 0.45)';
      ctx.lineWidth = 2;
      ctx.stroke();

      const leaderText = leader ? `${leaderEmoji} 领队：${leader.nickname}` : '🐻 领队虚位以待';
      ctx.fillStyle = P.INK;
      ctx.font = `800 20px ${P.FONT}`;
      ctx.fillText(leaderText.length > 13 ? leaderText.slice(0, 12) + '…' : leaderText, cx, cy + 70);

      // 椭圆镜头下隐藏右下角浮窗，排队人数并入大屏
      ctx.fillStyle = '#7D6455';
      ctx.font = `700 19px ${P.FONT}`;
      ctx.fillText(`排队等候 ${snapshot.queue.length} 人`, cx, cy + 118);
      ctx.restore();
    }

    _baseScale(count) {
      if (count <= 20) return 0.9;
      if (count >= 45) return 0.62;
      return 0.9 - ((count - 20) / 25) * 0.28;
    }

    _drawRunners(ctx, snapshot, dtSec) {
      const lanes = snapshot.lanes;
      const totalRunners = snapshot.runners.length;
      if (totalRunners === 0) {
        this.view.clear();
        return;
      }

      const laneCount = lanes.length;
      const rowGap = 1 / (Math.ceil(this.config.gameplay.maxRunners / laneCount) + 1);
      const lerp = Math.min(1, dtSec * 6.5);
      const base = this._baseScale(totalRunners);
      const compact = totalRunners > 30;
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
            v = { offset: targetOffset - 0.035, lane: laneIdx };
            this.view.set(r.id, v);
          }
          v.offset += (targetOffset - v.offset) * lerp;
          v.lane += (laneIdx - v.lane) * lerp;
          seen.add(r.id);

          const pt = this._trackPoint(lap + v.offset, v.lane);
          const leader = r.id === leaderId;
          items.push({ r, x: pt.x, y: pt.y, facing: pt.facing, leader, highlighted: leader || r.highlightTimer > 0 });
        }
      }

      for (const id of this.view.keys()) {
        if (!seen.has(id)) this.view.delete(id);
      }

      items.sort((a, b) => a.y - b.y);

      // 本体 -> 普通名牌 -> 高亮名牌与气泡，分层防遮挡
      for (const it of items) {
        const avatar = this.config.avatars[it.r.avatarIndex] || this.config.avatars[0];
        P.drawCharacter(ctx, it.x, it.y, it.r, avatar, this.elapsed, {
          scale: it.highlighted ? base * 1.18 : base,
          facing: it.facing,
          highlighted: it.highlighted,
          leader: it.leader,
        });
      }
      for (const it of items) {
        if (it.highlighted) continue;
        P.drawNameplate(ctx, it.x, it.y, it.r, { scale: base, compact });
      }
      for (const it of items) {
        if (!it.highlighted) continue;
        const scale = base * 1.18;
        P.drawNameplate(ctx, it.x, it.y, it.r, { scale, leader: it.leader, highlighted: true });
        if (it.r.bubbleText && it.r.bubbleTimer > 0) {
          P.drawBubble(ctx, it.x, it.y - (it.leader ? 136 : 108) * scale, it.r.bubbleText);
        }
      }
    }
  }

  LiveApp.OvalRenderer = OvalRenderer;
})(window);
