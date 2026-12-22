(function (global) {
  'use strict';

  const LiveApp = (global.LiveApp = global.LiveApp || {});

  // 两种镜头共用的绘制工具：角色、名牌、气泡、场景小物件，保证画风统一
  const INK = '#4A3428';
  const CREAM = '#FFFDF7';
  const FONT = '"PingFang SC", "Microsoft YaHei", sans-serif';
  const spriteCache = new Map();
  const headCache = new WeakMap();
  const nameplateCache = new WeakMap();

  function roundRect(ctx, x, y, w, h, r) {
    // 半径不能超过短边一半，否则 arcTo 会画出巨型弧线（胶囊用 999 表示全圆角）
    const rr = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawSprite(ctx, url, x, y, w, h) {
    let img = spriteCache.get(url);
    if (!img) {
      img = new Image();
      img.src = url;
      spriteCache.set(url, img);
    }
    if (img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, x, y, w, h);
    }
  }

  // ---------- 角色 ----------

  // facing: -1 朝左（素材默认），1 朝右（仅翻转本体，文字另画不镜像）
  function drawCharacter(ctx, item, config, elapsed) {
    const { x, y, r: runner, scale, facing, highlighted, leader, heading = Math.PI } = item;
    const avatarCfg = config.avatars[runner.avatarIndex];
    // 用现有气泡的前半秒做反馈，连送时直接重播。
    const age = config.gameplay.bubbleDurationSec - runner.bubbleTimer;
    const burst = runner.bubbleTimer > 0 ? Math.max(0, 1 - age / 0.5) : 0;
    const cycle = elapsed * 11 + runner.phaseOffset * 0.08;
    const swing = Math.sin(cycle);
    const jumpArc = runner.jumpTimer > 0 ? Math.sin(Math.min(1, runner.jumpTimer / 0.75) * Math.PI) * 30 : 0;
    const bounce = swing * swing * 6 + jumpArc;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    if (highlighted) {
      const pulse = 1 + Math.sin(elapsed * 7) * 0.08;
      ctx.strokeStyle = leader ? '#FF7A59' : '#FFD166';
      ctx.fillStyle = leader ? 'rgba(255, 122, 89, 0.24)' : 'rgba(255, 209, 102, 0.3)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(0, 32, 42 * pulse, 15 * pulse, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (leader) {
        ctx.strokeStyle = '#FFE38A';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(0, 32, 50 * pulse, 20 * pulse, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    if (burst > 0 && runner.bubbleGift === 'firework') {
      ctx.save();
      ctx.rotate(heading);
      ctx.globalAlpha = burst;
      ctx.strokeStyle = '#FFF1AC';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = -1; i <= 1; i++) {
        ctx.moveTo(-24, 12 * i);
        ctx.lineTo(-36 - (i === 0 ? 50 : 30) * burst, 12 * i);
      }
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = 'rgba(74, 52, 40, 0.22)';
    ctx.beginPath();
    ctx.ellipse(0, 34, Math.max(14, 32 - bounce * 0.45), Math.max(5, 10 - jumpArc * 0.14), 0, 0, Math.PI * 2);
    ctx.fill();

    // 领跑专属金色滑板与轻尾迹（仅表现层，不改变队伍排位）
    if (leader) {
      ctx.save();
      if (facing === 1) ctx.scale(-1, 1);
      ctx.translate(0, -jumpArc * 0.5);
      // 滑板尾迹
      ctx.strokeStyle = 'rgba(255, 227, 138, 0.75)';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(32, 26);
      ctx.lineTo(48 + Math.sin(elapsed * 14) * 5, 26);
      ctx.moveTo(28, 32);
      ctx.lineTo(40 + Math.cos(elapsed * 14) * 4, 32);
      ctx.stroke();
      // 滑板轮子
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(-16, 33, 5.5, 0, Math.PI * 2);
      ctx.arc(16, 33, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFD166';
      ctx.beginPath();
      ctx.arc(-16, 33, 2.2, 0, Math.PI * 2);
      ctx.arc(16, 33, 2.2, 0, Math.PI * 2);
      ctx.fill();
      // 滑板板面
      roundRect(ctx, -32, 22, 64, 10, 5);
      ctx.fillStyle = '#FF9F43';
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.8;
      ctx.stroke();
      roundRect(ctx, -20, 24.5, 40, 4, 2);
      ctx.fillStyle = '#FFE89E';
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    if (burst > 0) {
      const pop = Math.sin(Math.PI * burst);
      ctx.scale(1 + pop * 0.13, 1 + pop * 0.06);
    }
    if (facing === 1) ctx.scale(-1, 1);
    if (avatarCfg.spriteUrl) {
      drawSprite(ctx, avatarCfg.spriteUrl, -48, -68 - bounce, 96, 96);
    } else {
      const head = getHead(avatarCfg, runner.gender, runner.bubbleTimer > 0);
      drawVectorCharacter(ctx, avatarCfg, head, bounce, swing, Math.cos(cycle));
    }
    ctx.restore();

    ctx.restore();
  }

  function drawVectorCharacter(ctx, cfg, head, bounce, swing, lift) {
    ctx.save();
    ctx.translate(0, -bounce);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const limbColor = cfg.earOuter || cfg.bodyColor;

    // 脚向后蹬地时贴近地面，向前收腿时抬起。
    ctx.fillStyle = limbColor;
    ctx.beginPath();
    ctx.ellipse(3 - swing * 17, 25 - 10 * Math.max(0, lift), 11, 8, -swing * 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 身体 + 肚皮
    ctx.fillStyle = cfg.bodyColor;
    ctx.beginPath();
    ctx.ellipse(0, 6, 26, 23, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = cfg.bellyColor;
    ctx.beginPath();
    ctx.ellipse(-4, 9, 14, 13, 0, 0, Math.PI * 2);
    ctx.fill();

    // 前脚
    ctx.fillStyle = limbColor;
    ctx.beginPath();
    ctx.ellipse(-3 + swing * 17, 25 - 10 * Math.max(0, -lift), 11, 8, swing * 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 摆臂
    ctx.fillStyle = limbColor;
    ctx.beginPath();
    ctx.ellipse(7 - swing * 14, 7, 10, 7, -swing * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.drawImage(head, -40, -80, 80, 88);
    ctx.restore();
  }

  // 同一形象和装扮只缓存常态与互动笑脸。
  function getHead(cfg, gender, happy) {
    let heads = headCache.get(cfg);
    if (!heads) {
      heads = new Map();
      headCache.set(cfg, heads);
    }
    const key = happy ? gender + ':smile' : gender;
    if (heads.has(key)) return heads.get(key);

    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 176;
    const ctx = canvas.getContext('2d');
    ctx.scale(2, 2);
    ctx.translate(40, 80);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const limbColor = cfg.earOuter || cfg.bodyColor;

    // 耳朵
    if (cfg.shape === 'bunny') {
      drawBunnyEar(ctx, -14, -50, -0.18, limbColor, cfg.earInner);
      drawBunnyEar(ctx, 12, -52, 0.15, limbColor, cfg.earInner);
    } else if (cfg.shape === 'shiba') {
      drawTriEar(ctx, -20, -40, -1, limbColor, cfg.earInner);
      drawTriEar(ctx, 16, -42, 1, limbColor, cfg.earInner);
    } else {
      drawRoundEar(ctx, -22, -40, limbColor, cfg.earInner);
      drawRoundEar(ctx, 20, -40, limbColor, cfg.earInner);
    }

    // 头
    ctx.fillStyle = cfg.bodyColor;
    ctx.beginPath();
    ctx.ellipse(0, -24, 30, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const panda = cfg.id === 'panda';
    if (cfg.shape === 'shiba' || cfg.id === 'bear') {
      ctx.fillStyle = cfg.bellyColor;
      ctx.beginPath();
      ctx.ellipse(-5, -13, cfg.shape === 'shiba' ? 19 : 12, 10, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const side of [-1, 1]) {
      const x = -5 + side * 10;
      ctx.fillStyle = cfg.cheekColor;
      ctx.beginPath();
      ctx.ellipse(x + side * 4, -15, 6, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
      if (panda) {
        ctx.fillStyle = limbColor;
        ctx.beginPath();
        ctx.ellipse(x, -25, 7, 9, -side * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = ctx.strokeStyle = panda ? CREAM : INK;
      ctx.beginPath();
      if (happy) {
        ctx.arc(x, -23, 4, Math.PI, 2 * Math.PI);
        ctx.stroke();
      } else {
        ctx.arc(x, -25, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.strokeStyle = INK;
    ctx.fillStyle = cfg.shape === 'bunny' ? cfg.cheekColor : INK;
    ctx.beginPath();
    ctx.ellipse(-5, -19, 3.5, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-5, -15, happy ? 6 : 4, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();

    if (gender === 'female') {
      drawBow(ctx, 18, -46);
    } else {
      drawCap(ctx, 0, -47);
    }
    heads.set(key, canvas);
    return canvas;
  }

  function drawRoundEar(ctx, x, y, outer, inner) {
    ctx.fillStyle = outer;
    ctx.beginPath();
    ctx.arc(x, y, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = inner;
    ctx.beginPath();
    ctx.arc(x, y, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawBunnyEar(ctx, x, y, rot, outer, inner) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = outer;
    ctx.beginPath();
    ctx.ellipse(0, 0, 9, 20, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = inner;
    ctx.beginPath();
    ctx.ellipse(0, 2, 4.5, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawTriEar(ctx, x, y, dir, outer, inner) {
    ctx.fillStyle = outer;
    ctx.beginPath();
    ctx.moveTo(x - 10, y + 10);
    ctx.lineTo(x + dir * 2, y - 14);
    ctx.lineTo(x + 12, y + 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = inner;
    ctx.beginPath();
    ctx.moveTo(x - 4, y + 7);
    ctx.lineTo(x + dir, y - 6);
    ctx.lineTo(x + 6, y + 7);
    ctx.closePath();
    ctx.fill();
  }

  function drawBow(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#FF8FA3';
    ctx.beginPath();
    ctx.ellipse(-8, 0, 8, 5.5, -0.2, 0, Math.PI * 2);
    ctx.ellipse(8, 0, 8, 5.5, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FF5D7A';
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawCap(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#5BA4CF';
    ctx.beginPath();
    ctx.arc(0, 4, 18, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#3F84B0';
    ctx.beginPath();
    ctx.ellipse(-18, 4, 11, 4, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // ---------- 名牌 / 气泡 / 横幅 ----------

  function overlaps(a, b) {
    return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  }

  // 全员名牌常驻显示（不因碰脸隐藏闪烁）；按普通 -> 高亮 -> 领队分层置顶，气泡限制并发并防重叠。
  function drawTeam(ctx, items, config, elapsed, base, { compact, panel }) {
    const width = config.stage.width;
    for (const it of items) {
      const { highlighted } = it;
      it.scale = highlighted ? base * 1.12 : base;
      drawCharacter(ctx, it, config, elapsed);
    }

    // 普通名牌先画，高亮与领队后画置顶；高优先级名牌先占位，普通名牌重叠时原地缩成两字短牌避免跳动
    const ordered = items.slice().sort(
      (a, b) => a.leader - b.leader || a.highlighted - b.highlighted || a.y - b.y
    );
    const bubbleBoxes = panel ? [panel] : [];
    const platePos = new Map();
    const occupied = [];
    const placements = [];

    // 先由高优先级到低优先级定版型，再按从底到顶顺序绘制
    for (let i = ordered.length - 1; i >= 0; i--) {
      const it = ordered[i];
      const { x, y, r, scale } = it;
      if (x < 0 || x > width) continue;
      let plate = getNameplate(r, it, compact, false);
      let left = Math.max(4, Math.min(width - plate.width - 4, Math.round(x - plate.width / 2)));
      let top = Math.max(464, Math.round(y - (compact && !it.highlighted ? 49 : 62) * scale) - plate.height);
      let box = { left, top, right: left + plate.width, bottom: top + plate.height };

      if (compact && !it.leader && !it.highlighted && occupied.some((other) => overlaps(box, other))) {
        plate = getNameplate(r, it, compact, true);
        left = Math.max(4, Math.min(width - plate.width - 4, Math.round(x - plate.width / 2)));
        top = Math.max(464, Math.round(y - 49 * scale) - plate.height);
        box = { left, top, right: left + plate.width, bottom: top + plate.height };
      }
      occupied.push(box);
      placements.push({ it, plate, left, top });
    }

    for (let i = placements.length - 1; i >= 0; i--) {
      const { it, plate, left, top } = placements[i];
      ctx.drawImage(plate, left, top);
      platePos.set(it.r.id, { left, top });
    }

    // 临时气泡按领队与近期互动优先，最多同屏 3 个且互相避让
    const bubbleCandidates = items.slice().sort(
      (a, b) => b.leader - a.leader || b.r.highlightTimer - a.r.highlightTimer
        || b.r.lastActiveAt - a.r.lastActiveAt
    );
    let bubbles = 0;
    for (const it of bubbleCandidates) {
      const { x, r } = it;
      if (bubbles >= 3 || !r.bubbleText || r.bubbleTimer <= 0) continue;
      const pos = platePos.get(r.id);
      if (!pos || pos.top - 38 < 464) continue;

      ctx.save();
      ctx.font = `700 18px ${FONT}`;
      const text = r.bubbleGift ? config.gifts[r.bubbleGift].icon + ' ' + r.bubbleText : r.bubbleText;
      const bubbleW = Math.ceil(ctx.measureText(text).width) + 26;
      const left = Math.max(4, Math.min(width - bubbleW - 4, Math.round(x - bubbleW / 2)));
      const box = { left, top: pos.top - 38, right: left + bubbleW, bottom: pos.top - 4 };
      if (!bubbleBoxes.some((other) => overlaps(box, other))) {
        bubbleBoxes.push(box);
        ctx.globalAlpha = Math.min(1, r.bubbleTimer / 0.3);
        drawBubble(ctx, box.left + bubbleW / 2, box.top + 17, text, bubbleW);
        bubbles++;
      }
      ctx.restore();
    }
  }

  function getNameplate(runner, { leader, highlighted }, compact, tight) {
    const full = leader || highlighted || !compact;
    const isTight = !full && Boolean(tight);
    // 按样式键缓存（如正常三字与拥挤两字），避免过弯临界点反复重绘；观众离场随对象回收。
    let plates = nameplateCache.get(runner);
    if (!plates) {
      plates = new Map();
      nameplateCache.set(runner, plates);
    }
    const key = `${full ? 1 : 0}:${leader ? 1 : 0}:${highlighted ? 1 : 0}:${isTight ? 1 : 0}:${runner.level}`;
    let canvas = plates.get(key);
    if (!canvas) {
      canvas = document.createElement('canvas');
      paintNameplate(canvas, runner, full, leader, highlighted, isTight);
      plates.set(key, canvas);
    }
    return canvas;
  }

  function shortLabel(text, maxChars) {
    const chars = Array.from(text);
    return chars.length > maxChars ? chars.slice(0, maxChars).join('') + '…' : text;
  }

  function paintNameplate(canvas, runner, full, leader, highlighted, tight) {
    const ctx = canvas.getContext('2d');
    // 全景普通名牌默认取前三字；拥挤重叠时原地缩成两字，保持位置稳定。
    const label = full
      ? shortLabel(runner.nickname, 6)
      : Array.from(runner.nickname).slice(0, tight ? 2 : 3).join('');

    const fontSize = full ? 22 : 19;
    const pillH = full ? 30 : 25;
    ctx.font = `700 ${fontSize}px ${FONT}`;
    const textW = ctx.measureText(label).width;
    const maxW = tight ? 42 : 62;
    const pillW = full ? textW + 36 : Math.min(textW, maxW) + 12;
    canvas.width = Math.ceil(Math.max(pillW, leader ? 76 : 0)) + 6;
    canvas.height = leader ? 66 : (full ? 38 : 29);
    ctx.translate(canvas.width / 2, canvas.height - (full ? 19 : 14.5));
    ctx.font = `700 ${fontSize}px ${FONT}`;

    roundRect(ctx, -pillW / 2, -pillH / 2, pillW, pillH, 999);
    ctx.fillStyle = leader || highlighted ? 'rgba(74, 52, 40, 0.9)' : 'rgba(64, 44, 32, 0.84)';
    ctx.fill();
    if (leader || highlighted) {
      ctx.strokeStyle = leader ? '#FF7A59' : '#FFD166';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.textBaseline = 'middle';
    if (full) {
      ctx.fillStyle = '#FFD166';
      ctx.beginPath();
      ctx.arc(-pillW / 2 + 14, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = INK;
      ctx.font = '800 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(runner.level), -pillW / 2 + 14, 0.5);

      ctx.fillStyle = CREAM;
      ctx.font = `700 ${fontSize}px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText(label, -pillW / 2 + 28, 0.5);
    } else {
      ctx.fillStyle = CREAM;
      ctx.textAlign = 'center';
      ctx.fillText(label, 0, 0.5, pillW - 10);
    }

    if (leader) {
      roundRect(ctx, -37, -42, 74, 24, 12);
      ctx.fillStyle = INK;
      ctx.fill();
      ctx.strokeStyle = '#FFD166';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-28, -35);
      ctx.lineTo(-22, -30);
      ctx.lineTo(-17, -38);
      ctx.lineTo(-12, -30);
      ctx.lineTo(-6, -35);
      ctx.lineTo(-9, -24);
      ctx.lineTo(-25, -24);
      ctx.closePath();
      ctx.fillStyle = '#FFD166';
      ctx.fill();
      ctx.fillStyle = CREAM;
      ctx.font = `800 16px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('领队', 12, -29.5);
    }
  }

  function drawBubble(ctx, x, y, text, w) {
    const h = 32;
    roundRect(ctx, x - w / 2, y - h / 2, w, h, 14);
    ctx.fillStyle = 'rgba(255, 252, 244, 0.96)';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + 1);
  }

  function drawLapBanner(ctx, snapshot, cx, cy) {
    if (!snapshot.lapBannerText || snapshot.lapBannerTimer <= 0) return;
    const alpha = snapshot.lapBannerTimer < 0.6 ? snapshot.lapBannerTimer / 0.6 : 1;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `800 32px ${FONT}`;
    const w = Math.max(320, ctx.measureText(snapshot.lapBannerText).width + 76);
    const h = 68;

    roundRect(ctx, cx - w / 2, cy - h / 2 + 6, w, h, 999);
    ctx.fillStyle = 'rgba(74, 52, 40, 0.16)';
    ctx.fill();

    roundRect(ctx, cx - w / 2, cy - h / 2, w, h, 999);
    ctx.fillStyle = 'rgba(255, 252, 244, 0.97)';
    ctx.fill();
    ctx.strokeStyle = '#FF7A59';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(snapshot.lapBannerText, cx, cy + 2);
    ctx.restore();
  }

  function drawBadge(ctx, x, y, text) {
    ctx.save();
    ctx.font = `800 18px ${FONT}`;
    const w = Math.max(78, ctx.measureText(text).width + 28);
    const h = 32;
    roundRect(ctx, x - w / 2, y - h / 2, w, h, 999);
    ctx.fillStyle = 'rgba(255, 252, 244, 0.94)';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + 1);
    ctx.restore();
  }

  // ---------- 场景小物件 ----------

  function drawTuft(ctx, x, y, s, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-8, -14, -14, -18);
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(0, -16, 2, -22);
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(9, -12, 15, -16);
    ctx.stroke();
    ctx.restore();
  }

  function drawFlower(ctx, x, y, s) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.fillStyle = '#FFFDF5';
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 6, Math.sin(a) * 6, 4.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#FFD166';
    ctx.beginPath();
    ctx.arc(0, 0, 3.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawTree(ctx, x, bottomY, scale) {
    ctx.save();
    ctx.translate(x, bottomY);
    ctx.scale(scale, scale);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';

    ctx.fillStyle = 'rgba(74, 52, 40, 0.14)';
    ctx.beginPath();
    ctx.ellipse(0, 4, 38, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#A97852';
    roundRect(ctx, -10, -48, 20, 50, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#68B44B';
    ctx.beginPath();
    ctx.arc(-20, -64, 24, 0, Math.PI * 2);
    ctx.arc(20, -62, 22, 0, Math.PI * 2);
    ctx.arc(0, -82, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#85CD63';
    ctx.beginPath();
    ctx.arc(-8, -88, 16, 0, Math.PI * 2);
    ctx.arc(10, -76, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawGrandstand(ctx, x, bottomY, scale) {
    ctx.save();
    ctx.translate(x, bottomY);
    ctx.scale(scale, scale);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';

    ctx.fillStyle = 'rgba(74, 52, 40, 0.14)';
    ctx.beginPath();
    ctx.ellipse(0, 6, 132, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    const steps = [
      { y: -22, w: 236, color: '#D8AE7E' },
      { y: -44, w: 220, color: '#E4C093' },
      { y: -66, w: 204, color: '#EED2AC' },
    ];
    for (const s of steps) {
      ctx.fillStyle = s.color;
      roundRect(ctx, -s.w / 2, s.y, s.w, 22, 5);
      ctx.fill();
      ctx.stroke();
    }

    ctx.fillStyle = '#C99C6B';
    ctx.fillRect(-100, -138, 10, 74);
    ctx.strokeRect(-100, -138, 10, 74);
    ctx.fillRect(90, -138, 10, 74);
    ctx.strokeRect(90, -138, 10, 74);

    ctx.fillStyle = '#FFF7E6';
    roundRect(ctx, -124, -158, 248, 30, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FF7A59';
    for (let i = -96; i <= 72; i += 48) {
      ctx.fillRect(i, -156, 22, 26);
    }

    const flagColors = ['#FF7A59', '#FFD166', '#68C14F'];
    for (let i = 0; i < 5; i++) {
      const fx = -88 + i * 44;
      ctx.fillStyle = flagColors[i % flagColors.length];
      ctx.beginPath();
      ctx.moveTo(fx - 12, -128);
      ctx.lineTo(fx + 12, -128);
      ctx.lineTo(fx, -110);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPennants(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.moveTo(-64, 0);
    ctx.quadraticCurveTo(0, 12, 64, 0);
    ctx.stroke();

    const colors = ['#FF7A59', '#FFD166', CREAM];
    for (let i = 0; i < 4; i++) {
      const px = -45 + i * 30;
      const py = 5 + (i === 1 || i === 2 ? 2 : 0);
      ctx.fillStyle = colors[i % colors.length];
      ctx.beginPath();
      ctx.moveTo(px - 10, py);
      ctx.lineTo(px + 10, py);
      ctx.lineTo(px, py + 22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // 可复现的伪随机，保证每次刷新草地点缀一致
  function seededRandom(seed) {
    let s = seed;
    return () => {
      s = (s * 1664525 + 1013904223) % 4294967296;
      return s / 4294967296;
    };
  }

  LiveApp.Painter = {
    INK,
    CREAM,
    FONT,
    roundRect,
    drawTeam,
    shortLabel,
    drawLapBanner,
    drawBadge,
    drawTuft,
    drawFlower,
    drawTree,
    drawGrandstand,
    drawPennants,
    seededRandom,
  };
})(window);
