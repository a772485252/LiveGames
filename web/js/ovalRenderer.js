(function (global) {
  'use strict';

  const LiveApp = (global.LiveApp = global.LiveApp || {});
  const P = LiveApp.Painter;

  // 椭圆镜头：全员沿 4 赛道逆时针真绕圈，人多时使用
  class OvalRenderer {
    constructor(ctx, config, cfg = config.oval) {
      this.ctx = ctx;
      this.config = config;
      this.cfg = cfg;
      this.pxPerMeter = this.lapLength / config.gameplay.lapMeters;
      this.worldWidth = cfg.width || config.stage.width;
      this.worldHeight = cfg.height || config.stage.height;
      const { cx, cy } = this.cfg;
      this.panel = { left: cx - 175, right: cx + 175, top: cy - 135, bottom: cy + 135 };
      this.elapsed = 0;
      this.view = new Map(); // runnerId -> { row, lane } 仅用于平滑移动
      this.props = this._generateProps();
    }

    get innerCornerR() {
      return this.cfg.cornerR - this.cfg.trackWidth;
    }

    get rowGap() {
      return 1 / (Math.ceil(this.config.gameplay.maxRunners / this.laneCount) + 1);
    }

    get raceGap() {
      return this.cfg.trackWidth / this.laneCount * 1.3;
    }

    get lapLength() {
      const { halfW, halfH, cornerR, trackWidth } = this.cfg;
      return 4 * (halfW + halfH - 2 * cornerR) + 2 * Math.PI * (cornerR - trackWidth / 2);
    }

    get laneCount() {
      return this.config.gameplay.lanes;
    }

    _generateProps() {
      const width = this.worldWidth;
      const height = this.worldHeight;
      const isWorld = !!this.cfg.width;
      const { cx, cy, halfW, halfH, cornerR } = this.cfg;
      const straightX = halfW - cornerR;
      const straightY = halfH - cornerR;
      const rand = P.seededRandom(42);
      const items = [];
      const count = isWorld ? 180 : 90;
      const topPad = isWorld ? 48 : 460;
      for (let i = 0; i < count; i++) {
        const x = 24 + rand() * (width - 48);
        const y = topPad + rand() * (height - topPad - 30);
        const dx = Math.max(0, Math.abs(x - cx) - straightX);
        const dy = Math.max(0, Math.abs(y - cy) - straightY);
        if (Math.hypot(dx, dy) < cornerR + 24) continue;
        items.push({
          x,
          y,
          kind: i % 4 === 0 ? 'flower' : 'tuft',
          scale: (isWorld ? 0.95 : 0.72) + rand() * 0.45,
          tint: i % 2 === 0 ? '#92C6A8' : '#82BA9A',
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
      const race = snapshot.race;
      if (race && race.phase === 'racing' && race.entries) {
        this._drawRaceMarker(ctx, race);
        this._drawRaceRunners(ctx, snapshot);
      } else {
        this._drawRunners(ctx, snapshot, dtSec);
      }
      P.drawRaceOverlay(ctx, snapshot, this.config, this.elapsed);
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
      const halfLap = this.lapLength / 2;
      const d = (p % 0.5) * 2 * halfLap;

      if (d < dy) {
        return { x: cx - side * (dx + r), y: cy + side * d, facing: side, heading: (side * Math.PI) / 2 };
      }
      if (d < dy + qArc) {
        const a = (d - dy) / rMid;
        return {
          x: cx - side * (dx + r * Math.cos(a)),
          y: cy + side * (dy + r * Math.sin(a)),
          onCurve: true,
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
          onCurve: true,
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
      const width = this.worldWidth;
      const height = this.worldHeight;
      if (this.cfg.width) {
        // 大操场采用纯草地底色，与镜头边缘无缝衔接
        ctx.fillStyle = '#CDEBD9';
        ctx.fillRect(0, 0, width, height);
        for (const p of this.props) {
          if (p.kind === 'tuft') P.drawTuft(ctx, p.x, p.y, p.scale, p.tint);
          else P.drawFlower(ctx, p.x, p.y, p.scale);
        }
        const { cx, cy, halfW, halfH } = this.cfg;
        P.drawGrandstand(ctx, cx - halfW - 40, cy - halfH + 80, 0.78);
        P.drawGrandstand(ctx, cx + halfW + 40, cy + halfH - 80, 0.78);
        P.drawTree(ctx, cx + halfW + 60, cy - halfH + 60, 1.05);
        P.drawTree(ctx, cx + halfW + 130, cy - halfH + 170, 0.88);
        P.drawPennants(ctx, cx + halfW + 70, cy - halfH + 260);
        P.drawTree(ctx, cx - halfW - 70, cy + halfH - 60, 1.08);
        P.drawTree(ctx, cx - halfW - 140, cy + halfH - 180, 0.85);
        P.drawTree(ctx, cx - halfW - 60, cy - 320, 0.92);
        P.drawTree(ctx, cx + halfW + 70, cy + 300, 0.96);
        P.drawPennants(ctx, cx - halfW - 75, cy + 280);
        return;
      }

      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, '#D9F2E3');
      grad.addColorStop(0.5, '#CDEBD9');
      grad.addColorStop(1, '#BDE2CE');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // 顶部轻校园天空氛围（位于抖音顶部状态栏附近，仅作视觉装饰，不放关键信息）
      const skyGrad = ctx.createLinearGradient(0, 0, 0, 260);
      skyGrad.addColorStop(0, '#BFEAFF');
      skyGrad.addColorStop(0.75, '#DFF4E5');
      skyGrad.addColorStop(1, 'rgba(217, 242, 227, 0)');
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
      const laneColors = ['#8FAED4', '#96B4D9', '#8FAED4', '#89A9D0'];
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
        ctx.fillStyle = i % 2 === 0 ? '#DCF1EA' : '#D3EBE3';
        ctx.fillRect(cx - innerW, y, innerW * 2, 52);
      }

      // 校园运动会迷你足球场标线（外框、中线、中圈、上下禁区框）
      const padX = Math.max(24, Math.round(innerW * 0.14));
      const padY = Math.max(48, Math.round(innerH * 0.12));
      const pitchW = Math.max(80, (innerW - padX) * 2);
      const pitchH = Math.max(160, (innerH - padY) * 2);
      const pitchLeft = cx - pitchW / 2;
      const pitchTop = cy - pitchH / 2;
      const boxW = Math.round(pitchW * 0.56);
      const boxH = Math.round(pitchH * 0.14);
      const centerR = Math.round(Math.min(pitchW, pitchH) * 0.24);

      ctx.strokeStyle = 'rgba(255, 253, 247, 0.58)';
      ctx.lineWidth = this.cfg.width ? 5 : 3.5;
      ctx.strokeRect(pitchLeft, pitchTop, pitchW, pitchH);
      // 中线与中圈
      ctx.beginPath();
      ctx.moveTo(pitchLeft, cy);
      ctx.lineTo(pitchLeft + pitchW, cy);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, centerR, 0, Math.PI * 2);
      ctx.stroke();
      // 上下禁区框
      ctx.strokeRect(cx - boxW / 2, pitchTop, boxW, boxH);
      ctx.strokeRect(cx - boxW / 2, pitchTop + pitchH - boxH, boxW, boxH);

      // 中圈内淡色爪印水印（呼应「爪爪运动会」）
      const pawS = centerR * 0.36;
      ctx.fillStyle = 'rgba(255, 253, 247, 0.38)';
      ctx.beginPath();
      ctx.ellipse(cx, cy + pawS * 0.32, pawS * 0.68, pawS * 0.54, 0, 0, Math.PI * 2);
      ctx.fill();
      for (const [ox, oy, ang] of [
        [-0.78, -0.25, -0.35], [-0.28, -0.62, -0.12],
        [0.28, -0.62, 0.12], [0.78, -0.25, 0.35],
      ]) {
        ctx.beginPath();
        ctx.ellipse(cx + ox * pawS, cy + oy * pawS, pawS * 0.24, pawS * 0.32, ang, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawScoreboard(ctx, snapshot) {
      const { cx } = this.cfg;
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
      ctx.fillStyle = '#FFFBEF';
      ctx.fill();
      ctx.strokeStyle = P.CREAM;
      ctx.lineWidth = 4;
      ctx.stroke();

      ctx.translate(cx, top);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // 内场大屏只展示领队与排队状态，礼物与弹幕由顶部常驻卡片统一展示避免重复。
      const isRaceActive = snapshot.race.phase !== 'idle';
      if (leader) {
        P.drawCharacter(ctx, {
          x: -82, y: 184, r: leader, scale: 1.24, leader: true, highlighted: true,
        }, this.config, this.elapsed, isRaceActive);
      }
      const textX = leader ? 74 : 0;
      P.roundRect(ctx, textX - 58, 52, 116, 34, 17);
      ctx.fillStyle = '#FFD166';
      ctx.fill();
      ctx.fillStyle = P.INK;
      ctx.font = `800 20px ${P.FONT}`;
      ctx.fillText('★ 领队', textX, 70);

      ctx.font = `900 27px ${P.FONT}`;
      ctx.fillText(leader ? P.shortLabel(leader.nickname, 6) : '虚位以待', textX, 118, 166);

      ctx.fillStyle = '#715647';
      ctx.font = `700 20px ${P.FONT}`;
      if (queue.length) {
        ctx.fillText(`排队 ${queue.length} 人`, textX, 162, 166);
        ctx.fillText(`下一位 ${P.shortLabel(queue[0].nickname, 4)}`, textX, 194, 166);
      } else {
        ctx.fillText(leader ? '暂无排队' : '发「加入」领跑', textX, 168);
      }

      ctx.restore();
    }

    _drawRunners(ctx, snapshot, dtSec, camera = null) {
      const lerp = Math.min(1, dtSec * 6.5);
      const base = camera ? camera.scale : this.cfg.runnerScale;
      const countdown = snapshot.race.phase === 'countdown';
      const gap = countdown ? this.raceGap / this.lapLength : this.rowGap;
      const laneWidth = camera?.laneWidth ?? this.cfg.trackWidth / this.laneCount;
      const seen = new Set();
      const items = [];

      // 只平滑队列中的排号和道次，运镜时不追逐上一帧的屏幕坐标。
      const add = (r, row, lane) => {
        let v = this.view.get(r.id);
        if (!v) {
          v = { row, lane };
          this.view.set(r.id, v);
        }
        v.row += (row - v.row) * lerp;
        v.lane += (lane - v.lane) * lerp;
        seen.add(r.id);

        if (countdown) {
          v.row = row;
          v.lane = lane;
        }
        const progress = countdown ? -P.raceRowOffset(row + 1, gap) : snapshot.lapProgressFloat - v.row * gap;
        const pt = this._trackPoint(progress, v.lane);
        if (camera) {
          camera.project(pt);
          if (camera.cull && camera.cull(pt)) return;
        }
        if (countdown) pt.y -= 5 * Math.abs(Math.sin(this.elapsed * 14 + r.phaseOffset));
        const leader = r === snapshot.leader;
        const champion = r.id === snapshot.race.championId;
        items.push({
          r, ...pt, leader, champion, highlighted: leader || r.highlightTimer > 0,
          ready: countdown && snapshot.race.phaseTimer <= 1,
          plateWidth: countdown && !leader ? laneWidth + 4 : null,
        });
      };
      snapshot.lanes.forEach((lane, i) => lane.forEach((r, row) => add(r, row, i)));
      if (snapshot.leader) add(snapshot.leader, -0.9, (this.laneCount - 1) / 2);

      for (const id of this.view.keys()) {
        if (!seen.has(id)) this.view.delete(id);
      }

      items.sort((a, b) => a.y - b.y);
      P.drawTeam(ctx, items, this.config, this.elapsed, base, snapshot.race.phase !== 'idle');
    }

    _drawRaceMarker(ctx, race) {
      const { cx, cy, halfW, trackWidth } = this.cfg;
      const finalLap = race.leaderDist >= race.trackMeters - this.config.gameplay.lapMeters;
      P.drawBadge(ctx, cx - halfW + trackWidth / 2, cy + 78, finalLap ? '🏁 终点' : `起点 / ${this.config.gameplay.lapMeters}m`);
    }

    _racePoint(entry, race) {
      const extra = P.raceSpacing(entry, this.config.race, this.pxPerMeter, this.raceGap);
      return this._trackPoint((entry.distanceM * this.pxPerMeter - extra) / this.lapLength, race.laneMap.get(entry.id) ?? 0);
    }

    _drawRaceRunners(ctx, snapshot, camera = null) {
      const race = snapshot.race;
      const base = camera ? camera.scale : this.cfg.runnerScale;
      const firstId = race.rankings[0]?.id || null;

      this.view.clear();
      const items = [];
      let offscreenFind = null;
      for (let idx = 0; idx < race.rankings.length; idx++) {
        const entry = race.rankings[idx];
        const { runner: r, boostKind, boostMult, boostVehicle } = entry;
        const pt = camera?.subject === entry ? camera.point : this._racePoint(entry, race);
        if (camera) {
          camera.project(pt, idx === 0);
          if (camera.cull && camera.cull(pt)) {
            if (r.finding && r.highlightTimer > 0 && (!offscreenFind || r.highlightTimer > offscreenFind.r.highlightTimer)) {
              offscreenFind = { r, rank: idx + 1, pt };
            }
            continue;
          }
        }
        items.push({
          r, boostKind, boostMult, boostVehicle, distanceM: entry.distanceM,
          ...pt,
          plateWidth: r.id === firstId ? null : (pt.laneWidth ?? camera?.laneWidth ?? this.cfg.trackWidth / this.laneCount) + 4,
          leader: r.id === firstId,
          highlighted: r.id === firstId || !!boostKind || r.highlightTimer > 0,
        });
      }

      items.sort((a, b) => a.y - b.y || a.highlighted - b.highlighted);
      P.drawTeam(ctx, items, this.config, this.elapsed, base, true);
      if (offscreenFind) {
        const { r, rank, pt } = offscreenFind;
        const { width, height } = this.config.stage;
        const arrow = pt.y < 320 ? '↑' : pt.y > height ? '↓' : pt.x < 0 ? '←' : '→';
        P.drawFindHint(ctx, `${arrow} ${P.shortLabel(r.nickname, 6)} 在第 ${rank} 名，发「加油」或点赞冲上来！`, this.config);
      }
    }
  }

  LiveApp.OvalRenderer = OvalRenderer;
})(window);
