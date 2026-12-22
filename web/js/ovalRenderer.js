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
      this.panel = { left: cx - 170, right: cx + 170, top: cy - 224, bottom: cy + 206 };
      this.elapsed = 0;
      this.view = new Map(); // runnerId -> { offset, lane } 仅用于平滑移动
      this.props = this._generateProps();
    }

    get innerCornerR() {
      return this.cfg.cornerR - this.cfg.trackWidth;
    }

    get laneCount() {
      return this.config.gameplay.lanes;
    }

    _generateProps() {
      const { width, height } = this.config.stage;
      const { cx, cy, halfW, halfH, cornerR } = this.cfg;
      const straightX = halfW - cornerR;
      const straightY = halfH - cornerR;
      const rand = P.seededRandom(42);
      const items = [];
      for (let i = 0; i < 90; i++) {
        const x = 24 + rand() * (width - 48);
        const y = 460 + rand() * (height - 490);
        const dx = Math.max(0, Math.abs(x - cx) - straightX);
        const dy = Math.max(0, Math.abs(y - cy) - straightY);
        if (Math.hypot(dx, dy) < cornerR + 24) continue;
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

    // 带圆弧的矩形操场：从左侧直道中点逆时针出发，后半圈中心对称。
    _trackPoint(progress, lane) {
      const { cx, cy, halfW, halfH, cornerR, trackWidth } = this.cfg;
      const p = progress - Math.floor(progress);
      const side = p < 0.5 ? 1 : -1;
      const dx = halfW - cornerR;
      const dy = halfH - cornerR;
      const rMid = this.innerCornerR + trackWidth / 2;
      const r = this.innerCornerR + (lane + 0.5) * (trackWidth / this.laneCount);
      const qArc = (Math.PI / 2) * rMid;
      const halfLap = 2 * dy + 2 * dx + 2 * qArc;
      const d = (p % 0.5) * 2 * halfLap;

      if (d < dy) {
        return { x: cx - side * (dx + r), y: cy + side * d, facing: side, heading: (side * Math.PI) / 2 };
      }
      if (d < dy + qArc) {
        const a = (d - dy) / rMid;
        return {
          x: cx - side * (dx + r * Math.cos(a)),
          y: cy + side * (dy + r * Math.sin(a)),
          facing: side,
          heading: (side * Math.PI) / 2 - a,
        };
      }
      if (d < dy + qArc + 2 * dx) {
        const s = d - dy - qArc;
        return {
          x: cx + side * (-dx + s),
          y: cy + side * (dy + r),
          facing: side,
          heading: side === 1 ? 0 : Math.PI,
        };
      }
      if (d < dy + 2 * qArc + 2 * dx) {
        const a = (d - dy - qArc - 2 * dx) / rMid;
        return {
          x: cx + side * (dx + r * Math.sin(a)),
          y: cy + side * (dy + r * Math.cos(a)),
          facing: side,
          heading: (side === 1 ? 0 : Math.PI) - a,
        };
      }
      const s = halfLap - d;
      return { x: cx + side * (dx + r), y: cy + side * s, facing: side, heading: (-side * Math.PI) / 2 };
    }

    _trackPath(ctx, inset, dy = 0) {
      const { cx, cy, halfW, halfH, cornerR } = this.cfg;
      const w = (halfW - inset) * 2;
      const h = (halfH - inset) * 2;
      P.roundRect(ctx, cx - w / 2, cy + dy - h / 2, w, h, Math.max(0, cornerR - inset));
    }

    _drawField(ctx) {
      const { width, height } = this.config.stage;
      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, '#B5E17A');
      grad.addColorStop(0.5, '#A5D56A');
      grad.addColorStop(1, '#94C659');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // 顶部轻校园天空氛围（位于抖音顶部状态栏附近，仅作视觉装饰，不放关键信息）
      const skyGrad = ctx.createLinearGradient(0, 0, 0, 260);
      skyGrad.addColorStop(0, '#BFEAFF');
      skyGrad.addColorStop(0.75, '#DFF4E5');
      skyGrad.addColorStop(1, 'rgba(181, 225, 122, 0)');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, width, 260);

      // 柔和白云
      ctx.fillStyle = 'rgba(255, 253, 247, 0.72)';
      for (const [bx, by, br] of [[170, 108, 36], [210, 100, 44], [254, 110, 32], [835, 96, 34], [876, 88, 42], [918, 98, 30]]) {
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
      }

      // 顶部左右斜挂彩旗
      const flagColors = ['#FF8B6A', '#FFD166', '#6EC6FF', '#8BD46E'];
      for (const side of [-1, 1]) {
        ctx.save();
        const sx = side === -1 ? 0 : width;
        const ex = side === -1 ? 330 : width - 330;
        ctx.strokeStyle = 'rgba(74, 52, 40, 0.35)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(sx, 148);
        ctx.quadraticCurveTo(sx - side * 165, 120, ex, 40);
        ctx.stroke();
        for (let i = 0; i < 6; i++) {
          const t = (i + 0.5) / 6;
          const x = sx + (ex - sx) * t;
          const y = 148 * (1 - t) * (1 - t) + 240 * (1 - t) * t + 40 * t * t;
          ctx.fillStyle = flagColors[i % flagColors.length];
          ctx.beginPath();
          ctx.moveTo(x - 16, y);
          ctx.lineTo(x + 16, y - 4 * side);
          ctx.lineTo(x, y + 32);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      for (const p of this.props) {
        if (p.kind === 'tuft') {
          P.drawTuft(ctx, p.x, p.y, p.scale, p.tint);
        } else {
          P.drawFlower(ctx, p.x, p.y, p.scale);
        }
      }

      // 只放在操场四角的空地上，避开顶部 HUD 与加宽后的跑道
      P.drawGrandstand(ctx, 102, 532, 0.46);
      P.drawTree(ctx, 986, 526, 0.76);
      P.drawPennants(ctx, 996, 600);
      P.drawTree(ctx, 88, 1812, 0.78);
      P.drawTree(ctx, 174, 1862, 0.6);
      P.drawTree(ctx, 992, 1812, 0.76);
    }

    _drawTrack(ctx) {
      const { cx, cy, halfW, trackWidth } = this.cfg;
      const lanes = this.laneCount;
      const laneW = trackWidth / lanes;

      // 外圈立体投影与浅色道牙边
      this._trackPath(ctx, -14, 12);
      ctx.fillStyle = 'rgba(74, 52, 40, 0.16)';
      ctx.fill();

      this._trackPath(ctx, -7, 0);
      ctx.fillStyle = '#EFE9DC';
      ctx.fill();

      // 四条跑道由外到内微区分色，增强层次与道次辨识度
      const laneColors = ['#DD634A', '#D3563D', '#DD634A', '#CF5138'];
      ctx.save();
      for (let i = 0; i < lanes; i++) {
        this._trackPath(ctx, i * laneW);
        ctx.fillStyle = laneColors[i % laneColors.length];
        ctx.fill();
      }
      ctx.restore();

      // 内圈浅色道牙边
      ctx.save();
      this._trackPath(ctx, trackWidth - 2);
      ctx.strokeStyle = 'rgba(74, 52, 40, 0.18)';
      ctx.lineWidth = 10;
      ctx.stroke();

      // 内外白边 + 车道虚线
      ctx.strokeStyle = 'rgba(255, 253, 247, 0.92)';
      ctx.lineWidth = 6;
      this._trackPath(ctx, 4);
      ctx.stroke();
      this._trackPath(ctx, trackWidth - 4);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 253, 247, 0.58)';
      ctx.lineWidth = 3.5;
      ctx.setLineDash([26, 22]);
      for (let i = 1; i < lanes; i++) {
        this._trackPath(ctx, i * laneW);
        ctx.stroke();
      }
      ctx.restore();

      // 右侧直道轻量方向箭头（逆时针向上）
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 253, 247, 0.34)';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 0; i < lanes; i++) {
        const ax = cx + halfW - (i + 0.5) * laneW;
        for (const ay of [cy - 34, cy + 34]) {
          ctx.beginPath();
          ctx.moveTo(ax - 11, ay + 6);
          ctx.lineTo(ax, ay - 6);
          ctx.lineTo(ax + 11, ay + 6);
          ctx.stroke();
        }
      }
      ctx.restore();

      this._drawStartLine(ctx);
    }

    _drawStartLine(ctx) {
      const { cx, cy, halfW, trackWidth } = this.cfg;
      const lanes = this.laneCount;
      const innerHalfW = halfW - trackWidth;
      const left = cx - halfW;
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
        ctx.fillText(String(i + 1), cx - innerHalfW - (i + 0.5) * laneW, cy + 36);
      }
      ctx.restore();
    }

    _drawInfield(ctx) {
      const { cx, cy, halfW, halfH, trackWidth } = this.cfg;
      const innerW = halfW - trackWidth;
      const innerH = halfH - trackWidth;

      ctx.save();
      this._trackPath(ctx, trackWidth + 2);
      ctx.clip();
      const top = cy - innerH;
      const bottom = cy + innerH;
      for (let y = top, i = 0; y < bottom; y += 52, i++) {
        ctx.fillStyle = i % 2 === 0 ? '#9ED160' : '#92C655';
        ctx.fillRect(cx - innerW, y, innerW * 2, 52);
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
      const w = right - left;
      const h = bottom - top;

      ctx.save();
      // 轻暖阴影
      P.roundRect(ctx, left, top + 6, w, h, 30);
      ctx.fillStyle = 'rgba(74, 52, 40, 0.14)';
      ctx.fill();

      P.roundRect(ctx, left, top, w, h, 30);
      ctx.fillStyle = 'rgba(255, 252, 244, 0.96)';
      ctx.fill();
      ctx.strokeStyle = P.CREAM;
      ctx.lineWidth = 4;
      ctx.stroke();

      ctx.translate(cx, top);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // 1) 顶部免费弹幕互动轮播提示（第 5 圈冲刺时切换暖橙提醒）
      const tips = [
        '发「找我」点亮自己的小动物',
        '发「跳一下」随机小动物起跳',
        `送 💗 即可加入同跑 ${this.config.gameplay.heartDurationSec} 秒`,
      ];
      const isSprint = snapshot.isFinalLap && !snapshot.lapBannerText;
      const tipText = snapshot.lapBannerText
        || (isSprint ? `🔥 第 ${snapshot.lapInRound}/${snapshot.lapsPerRound} 圈 · 最后一圈冲刺` : tips[Math.floor(this.elapsed / 4) % tips.length]);
      P.roundRect(ctx, -w / 2 + 16, 16, w - 32, 48, 16);
      ctx.fillStyle = isSprint ? '#FFE7D8' : '#EEF7E3';
      ctx.fill();
      ctx.strokeStyle = isSprint ? '#FF9A76' : '#C9E4A8';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = isSprint ? '#9E3818' : '#386224';
      ctx.font = `800 20px ${P.FONT}`;
      ctx.fillText(tipText, 0, 41, w - 52);

      // 2) 中段：领队与排队状态
      P.roundRect(ctx, -64, 78, 128, 34, 17);
      ctx.fillStyle = '#FFE3B5';
      ctx.fill();
      ctx.fillStyle = '#924021';
      ctx.font = `800 20px ${P.FONT}`;
      ctx.fillText('★ 领队', 0, 96);

      ctx.fillStyle = P.INK;
      ctx.font = `900 32px ${P.FONT}`;
      const name = leader
        ? this.config.avatars[leader.avatarIndex].emoji + ' ' + leader.nickname
        : '虚位以待';
      ctx.fillText(P.shortLabel(name, 8), 0, 140, w - 40);

      ctx.fillStyle = '#715647';
      ctx.font = `700 20px ${P.FONT}`;
      if (queue.length) {
        ctx.fillText(`排队 ${queue.length} 人 · 下一位 ${P.shortLabel(queue[0].nickname, 5)}`, 0, 178, w - 36);
      } else {
        ctx.fillText(leader ? '暂无排队 · 送 💗 立刻加入' : '发弹幕互动 · 送 💗 抢领跑', 0, 178, w - 36);
      }

      // 3) 下段：两列图文礼物玩法表
      P.roundRect(ctx, -w / 2 + 16, 204, w - 32, 34, 12);
      ctx.fillStyle = '#4A3428';
      ctx.fill();
      ctx.fillStyle = '#FFFDF7';
      ctx.font = `800 19px ${P.FONT}`;
      ctx.fillText('🐾 礼物玩法', 0, 222);

      const gifts = Object.values(this.config.gifts);
      ctx.textAlign = 'left';
      for (let i = 0; i < gifts.length; i++) {
        const g = gifts[i];
        const col = i % 2;
        const row = Math.floor(i / 2);
        const gx = -w / 2 + 24 + col * 150;
        const gy = 266 + row * 54;
        ctx.font = `700 26px ${P.FONT}`;
        ctx.fillText(g.icon, gx, gy + 2);
        ctx.fillStyle = P.INK;
        ctx.font = `800 18px ${P.FONT}`;
        ctx.fillText(g.name, gx + 34, gy - 8, 108);
        ctx.fillStyle = '#B8432A';
        ctx.font = `700 16px ${P.FONT}`;
        const desc = g.id === 'heart' ? `${g.actionLabel}${this.config.gameplay.heartDurationSec}秒` : g.actionLabel;
        ctx.fillText(desc, gx + 34, gy + 14, 108);
      }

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
      // 固定排距，领跑位于方阵正前方，队尾与领跑之间留空。
      const rowGap = 1 / (Math.ceil(this.config.gameplay.maxRunners / laneCount) + 1);
      const lerp = Math.min(1, dtSec * 6.5);
      const base = Math.min(0.78, this.cfg.trackWidth / laneCount / 96);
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
          items.push({ r, ...pt, leader: false, highlighted: r.highlightTimer > 0 });
        }
      }

      // 独立领跑位：在 4 道中线正前方领跑
      if (snapshot.leader) {
        const r = snapshot.leader;
        const targetOffset = rowGap * 0.9;
        const midLane = (laneCount - 1) / 2;
        let v = this.view.get(r.id);
        if (!v) {
          v = { offset: targetOffset, lane: midLane };
          this.view.set(r.id, v);
        }
        v.offset += (targetOffset - v.offset) * lerp;
        v.lane += (midLane - v.lane) * lerp;
        seen.add(r.id);

        const pt = this._trackPoint(lap + v.offset, v.lane);
        items.push({ r, ...pt, leader: true, highlighted: true });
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
