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
      this.panel = { left: cx - 180, right: cx + 180, top: cy - 280, bottom: cy + 220 };
      this.elapsed = 0;
      this.view = new Map(); // runnerId -> { row, lane } 仅用于平滑移动
      this.props = this._generateProps();
      const gifts = Object.values(config.gifts);
      this.casualGifts = gifts.filter(g => !g.boostSec);
      this.raceGifts = gifts.filter(g => g.boostSec);
    }

    get innerCornerR() {
      return this.cfg.cornerR - this.cfg.trackWidth;
    }

    get rowGap() {
      return 1 / (Math.ceil(this.config.gameplay.maxRunners / this.laneCount) + 1);
    }

    get lapLength() {
      const { halfW, halfH, cornerR, trackWidth } = this.cfg;
      return 4 * (halfW + halfH - 2 * cornerR) + 2 * Math.PI * (cornerR - trackWidth / 2);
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
        this._drawRaceRunners(ctx, snapshot, dtSec);
      } else {
        this._drawRunners(ctx, snapshot, dtSec);
      }
      P.drawRaceOverlay(ctx, snapshot, this.config);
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
      ctx.strokeStyle = 'rgba(255, 253, 247, 0.5)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, 120, 0, Math.PI * 2);
      ctx.stroke();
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

      // 1) 顶部免费弹幕互动轮播提示（竞速阶段切换暖橙提醒）
      const race = snapshot.race;
      const tips = [
        '发「找我」点亮自己的小动物',
        '发「跳一下」让自己的小动物起跳',
        '发「加油」为自己的小动物助威',
        '发「加入」免费跑操',
        '发「柴犬」「小兔」「小猫」换角色',
        '发「墨镜」「青蛙帽」换装，发「跑步」下车',
      ];
      const isRaceActive = race.phase !== 'idle';
      let tipText = '';
      if (race.phase === 'countdown') {
        tipText = `🏁 发令倒计时 ${Math.max(1, Math.ceil(race.phaseTimer))}s`;
      } else if (race.phase === 'racing') {
        const cfg = this.config.race;
        tipText = `×${cfg.freeMultiplier} · 加油 +${cfg.cheerDurationSec}秒 · 每${cfg.likesPerBoost}赞 +${cfg.likeDurationSec}秒`;
      } else if (race.phase === 'podium') {
        tipText = `🏆 颁奖中 · ${Math.max(1, Math.ceil(race.phaseTimer))}s 后恢复跑操`;
      } else {
        tipText = tips[Math.floor(this.elapsed / 4) % tips.length];
      }
      P.roundRect(ctx, -w / 2 + 16, 16, w - 32, 48, 16);
      ctx.fillStyle = isRaceActive ? '#FFE7D8' : '#EEF7E3';
      ctx.fill();
      ctx.strokeStyle = isRaceActive ? '#FF9A76' : '#C9E4A8';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = isRaceActive ? '#9E3818' : '#386224';
      ctx.font = `800 20px ${P.FONT}`;
      ctx.fillText(tipText, 0, 41, w - 52);

      // 直接复用跑道上的领队和动画时钟。
      if (leader) {
        P.drawCharacter(ctx, {
          x: -86, y: 241, r: leader, scale: 1.24, leader: true, highlighted: true,
        }, this.config, this.elapsed, isRaceActive);
      }
      const textX = leader ? 77 : 0;
      P.roundRect(ctx, textX - 58, 108, 116, 34, 17);
      ctx.fillStyle = '#FFD166';
      ctx.fill();
      ctx.fillStyle = P.INK;
      ctx.font = `800 20px ${P.FONT}`;
      ctx.fillText('★ 领队', textX, 126);

      ctx.font = `900 27px ${P.FONT}`;
      ctx.fillText(leader ? P.shortLabel(leader.nickname, 6) : '虚位以待', textX, 174, 166);

      ctx.fillStyle = '#715647';
      ctx.font = `700 20px ${P.FONT}`;
      if (queue.length) {
        ctx.fillText(`排队 ${queue.length} 人`, textX, 216, 166);
        ctx.fillText(`下一位 ${P.shortLabel(queue[0].nickname, 4)}`, textX, 247, 166);
      } else {
        ctx.fillText(leader ? '暂无排队' : '发「加入」领跑', textX, 222);
      }

      // 3) 下段：两列图文礼物玩法表
      P.roundRect(ctx, -w / 2 + 16, 310, w - 32, 34, 12);
      ctx.fillStyle = '#4A3428';
      ctx.fill();
      ctx.fillStyle = '#FFFDF7';
      ctx.font = `800 19px ${P.FONT}`;
      const racing = race.phase === 'racing';
      if (isRaceActive && !racing) {
        ctx.fillText('感谢大家参与', 0, 328);
        ctx.restore();
        return;
      }
      const title = racing ? `⚡ 礼物 ×${this.config.race.giftMultiplier} · 时长可累加`
        : '休闲礼物 · 发「加入」免费同跑';
      ctx.fillText(title, 0, 328);

      const gifts = racing ? this.raceGifts : this.casualGifts;
      ctx.textAlign = 'left';
      for (let i = 0; i < gifts.length; i++) {
        const g = gifts[i];
        const col = i % 2;
        const row = Math.floor(i / 2);
        const gx = -w / 2 + 24 + col * (w / 2 - 16);
        const gy = 370 + row * 48;
        ctx.font = `700 26px ${P.FONT}`;
        ctx.fillText(g.icon, gx, gy + 2);
        ctx.fillStyle = P.INK;
        ctx.font = `800 18px ${P.FONT}`;
        ctx.fillText(g.name, gx + 34, gy - 8, 108);
        ctx.fillStyle = '#B8432A';
        ctx.font = `700 16px ${P.FONT}`;
        ctx.fillText(racing ? `加速 +${g.boostSec}秒` : g.actionLabel, gx + 34, gy + 14, 108);
      }

      ctx.restore();
    }

    _drawRunners(ctx, snapshot, dtSec, camera = null) {
      const lerp = Math.min(1, dtSec * 6.5);
      const base = camera ? camera.scale : this.cfg.runnerScale;
      const gap = this.rowGap;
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

        const pt = this._trackPoint(snapshot.lapProgressFloat - v.row * gap, v.lane);
        if (camera) camera.project(pt);
        const leader = r === snapshot.leader;
        items.push({ r, ...pt, leader, highlighted: leader || r.highlightTimer > 0 });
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

    _drawRaceRunners(ctx, snapshot, dtSec, camera = null) {
      const race = snapshot.race;
      const lerp = Math.min(1, dtSec * 8);
      const base = camera ? camera.scale : this.cfg.runnerScale;
      const firstId = race.rankings[0]?.id || null;

      const seen = new Set();
      const items = [];
      for (const entry of race.rankings) {
        const { runner: r, boostKind } = entry;
        const laneIdx = race.laneMap.get(r.id) ?? 0;
        const targetProgress = entry.distanceM / this.config.gameplay.lapMeters;
        let v = this.view.get(r.id);
        if (!v) {
          v = { row: 0, lane: laneIdx };
          this.view.set(r.id, v);
        }
        v.lane += (laneIdx - v.lane) * lerp;
        seen.add(r.id);

        const pt = this._trackPoint(targetProgress, v.lane);
        if (camera) camera.project(pt);
        items.push({
          r, boostKind,
          ...pt,
          leader: r.id === firstId,
          highlighted: r.id === firstId || !!boostKind || r.highlightTimer > 0,
        });
      }

      for (const id of this.view.keys()) {
        if (!seen.has(id)) this.view.delete(id);
      }

      items.sort((a, b) => a.y - b.y || a.highlighted - b.highlighted);
      P.drawTeam(ctx, items, this.config, this.elapsed, base, true);
    }
  }

  LiveApp.OvalRenderer = OvalRenderer;
})(window);
