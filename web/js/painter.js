(function (global) {
  'use strict';

  const LiveApp = (global.LiveApp = global.LiveApp || {});

  // 两种镜头共用的绘制工具：角色、名牌、气泡、场景小物件，保证画风统一
  const INK = '#4A3428';
  const CREAM = '#FFFDF7';
  const FONT = '"PingFang SC", "Microsoft YaHei", sans-serif';
  const spriteCache = new Map();
  const heads = LiveApp.CONFIG.avatars.map(({ headUrl }) => {
    const image = new Image();
    image.src = headUrl;
    return image;
  });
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

  function getSprite(url) {
    let img = spriteCache.get(url);
    if (!img) {
      img = new Image();
      img.src = url;
      spriteCache.set(url, img);
    }
    return img.complete && img.naturalWidth > 0 ? img : null;
  }

  // ---------- 角色 ----------

  // facing: -1 朝左（素材默认），1 朝右（仅翻转本体，文字另画不镜像）
  function drawCharacter(ctx, item, config, elapsed) {
    const { x, y, r: runner, scale, facing, highlighted, leader, heading = Math.PI } = item;
    const avatarCfg = config.avatars[runner.avatarIndex];
    const sheet = !leader && avatarCfg.runSheet;
    const runImage = sheet && getSprite(sheet.url);
    const frame = runImage ? Math.floor(elapsed * sheet.fps + runner.phaseOffset * 0.08) % sheet.anchors.length : 0;
    // 用现有气泡的前半秒做反馈，连送时直接重播。
    const age = config.gameplay.bubbleDurationSec - runner.bubbleTimer;
    const burst = runner.bubbleTimer > 0 ? Math.max(0, 1 - age / 0.5) : 0;
    const jumpProgress = runner.jumpTimer > 0 ? 1 - Math.min(1, runner.jumpTimer / 0.75) : 0;
    const jumpArc = runner.jumpTimer > 0 ? Math.sin(jumpProgress * Math.PI) * 30 : 0;
    const phase = leader ? (elapsed / 1.5 + runner.phaseOffset / (2 * Math.PI)) % 1 : 0;
    const skate = leader ? getSkatePose(phase, jumpArc) : null;
    const cycle = leader ? phase * Math.PI * 2 : elapsed * 8 + runner.phaseOffset * 0.08;
    const swing = Math.sin(cycle);
    const strideLift = runImage ? (frame % 3 === 2 ? 8 : 0) : swing * swing * 4;
    const bounce = leader ? 10 - skate.push * 5 + swing * 1.0 : strideLift + jumpArc;
    // 名牌随起跳移动，给滑行姿态和跑步起伏留出固定空间。
    item.plateBottom = Math.round(y + (avatarCfg.headBox[1] - (leader ? 14 : 4) - jumpArc) * scale);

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
    ctx.ellipse(0, 34, Math.max(14, 32 - (leader ? jumpArc : bounce) * 0.45), Math.max(5, 10 - jumpArc * 0.14), 0, 0, Math.PI * 2);
    ctx.fill();

    if (facing === 1) ctx.scale(-1, 1);
    const head = heads[runner.avatarIndex];
    // 领队和滑板共用起跳位移与空中微翘板角度。
    if (leader) {
      ctx.translate(0, -jumpArc);
      if (runner.jumpTimer > 0) ctx.rotate(Math.sin(jumpProgress * Math.PI * 2) * 0.1);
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
    }

    if (leader && head.naturalWidth) {
      drawSkaterFeet(ctx, avatarCfg.limbColor, skate);
      ctx.rotate(-0.07 - skate.push * 0.04);
    }
    if (burst > 0) {
      const pop = Math.sin(Math.PI * burst);
      ctx.scale(1 + pop * 0.13, 1 + pop * 0.06);
    }
    if (runImage) {
      const { cell, columns, size, anchors } = sheet;
      const [center, ground, crown] = anchors[frame];
      const ratio = size / cell;
      // 跑步起伏已画在帧内，只额外叠加互动起跳。
      const top = 34 - ground * ratio - jumpArc;
      ctx.drawImage(runImage, frame % columns * cell, Math.floor(frame / columns) * cell,
        cell, cell, -center * ratio, top, size, size);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      drawAccessory(ctx, runner.gender, top + crown * ratio + 4);
    } else if (head.naturalWidth) {
      const armSwing = leader ? skate.stroke * 0.22 + swing * 0.2 : swing;
      drawVectorCharacter(ctx, avatarCfg, head, runner.gender, leader, bounce, armSwing, Math.cos(cycle));
    }
    ctx.restore();
  }

  function smoothStep(t) {
    t = Math.max(0, Math.min(1, t));
    return t * t * (3 - 2 * t);
  }

  function getSkatePose(phase, jumpArc) {
    // 贴合 Q 版无腿短爪比例：靠身体微蹲带动后脚在板尾轻点轻蹬，离地时自动收回。
    const grounded = 1 - smoothStep(jumpArc / 10);
    const drop = smoothStep(phase / 0.14) * (1 - smoothStep((phase - 0.36) / 0.18)) * grounded;
    const stroke = smoothStep((phase - 0.12) / 0.26) * (1 - smoothStep((phase - 0.42) / 0.2)) * grounded;
    return {
      push: drop,
      stroke,
      x: 15 - drop + stroke * 6,
      y: 15 + drop * 10,
      footAngle: -stroke * 0.25,
    };
  }

  function drawSkaterFeet(ctx, color, skate) {
    const { x, y, footAngle } = skate;
    ctx.fillStyle = color;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.ellipse(-15, 15, 11, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(x, y, 11, 7, footAngle, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  function drawVectorCharacter(ctx, cfg, head, gender, leader, bounce, swing, lift) {
    ctx.save();
    ctx.translate(0, -bounce);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const limbColor = cfg.limbColor;

    // 滑行时双臂随节奏微摆保持平衡，跑步时绘制后脚。
    ctx.fillStyle = limbColor;
    ctx.beginPath();
    if (leader) ctx.ellipse(-26 - swing * 4, 7 - swing * 3.5, 14, 7, 0.12 + swing * 0.22, 0, Math.PI * 2);
    else ctx.ellipse(3 - swing * 17, 25 - 10 * Math.max(0, lift), 11, 8, -swing * 0.35, 0, Math.PI * 2);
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

    ctx.fillStyle = limbColor;
    if (!leader) {
      ctx.beginPath();
      ctx.ellipse(-3 + swing * 17, 25 - 10 * Math.max(0, -lift), 11, 8, swing * 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 摆臂
    ctx.fillStyle = limbColor;
    ctx.beginPath();
    if (leader) ctx.ellipse(24 - swing * 4, 9 + swing * 3.5, 14, 7, 0.16 - swing * 0.22, 0, Math.PI * 2);
    else ctx.ellipse(7 - swing * 14, 7, 10, 7, -swing * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const [left, top, size] = cfg.headBox;
    ctx.drawImage(head, left, top, size, size);
    drawAccessory(ctx, gender, cfg.hatY);
    ctx.restore();
  }

  function drawAccessory(ctx, gender, y) {
    if (gender === 'female') drawBow(ctx, 18, y);
    else drawCap(ctx, 0, y);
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

  function drawTeam(ctx, items, config, elapsed, base) {
    const width = config.stage.width;
    for (const it of items) {
      const { highlighted } = it;
      it.scale = highlighted ? base * 1.12 : base;
      drawCharacter(ctx, it, config, elapsed);
    }

    const ordered = items.slice().sort(
      (a, b) => a.leader - b.leader || a.highlighted - b.highlighted || a.y - b.y
    );
    for (const it of ordered) {
      const { x, plateBottom } = it;
      if (x < 0 || x > width) continue;
      const plate = getNameplate(it);
      const left = Math.max(4, Math.min(width - plate.width - 4, Math.round(x - plate.width / 2)));
      it.plateTop = Math.max(464, plateBottom - plate.height);
      ctx.drawImage(plate, left, it.plateTop);
    }

    // 只画优先级最高的三个气泡，领队和近期互动最后绘制。
    const bubbleCandidates = items.filter(({ r, plateTop }) =>
      r.bubbleTimer > 0 && r.bubbleText && plateTop >= 464 + 38
    ).sort(
      (a, b) => b.leader - a.leader || b.r.highlightTimer - a.r.highlightTimer
        || b.r.lastActiveAt - a.r.lastActiveAt
    );
    for (let i = Math.min(3, bubbleCandidates.length) - 1; i >= 0; i--) {
      const { x, r, plateTop } = bubbleCandidates[i];

      ctx.save();
      ctx.font = `700 18px ${FONT}`;
      const text = r.bubbleGift ? config.gifts[r.bubbleGift].icon + ' ' + r.bubbleText : r.bubbleText;
      const bubbleW = Math.ceil(ctx.measureText(text).width) + 26;
      const left = Math.max(4, Math.min(width - bubbleW - 4, Math.round(x - bubbleW / 2)));
      ctx.globalAlpha = Math.min(1, r.bubbleTimer / 0.3);
      drawBubble(ctx, left + bubbleW / 2, plateTop - 21, text, bubbleW);
      ctx.restore();
    }
  }

  function getNameplate({ r: runner, leader, highlighted }) {
    const finding = runner.highlightTimer > 0 && runner.finding;
    let plates = nameplateCache.get(runner);
    if (!plates) {
      plates = new Map();
      nameplateCache.set(runner, plates);
    }
    const key = (leader ? 'leader' : highlighted ? 'highlight' : 'normal') + (finding ? ':find' : '');
    let canvas = plates.get(key);
    if (!canvas) {
      canvas = document.createElement('canvas');
      paintNameplate(canvas, runner, leader, highlighted, finding);
      plates.set(key, canvas);
    }
    return canvas;
  }

  function shortLabel(text, maxChars) {
    const chars = Array.from(text);
    return chars.length > maxChars ? chars.slice(0, maxChars).join('') + '…' : text;
  }

  function paintNameplate(canvas, runner, leader, highlighted, finding) {
    const ctx = canvas.getContext('2d');
    const label = runner.nickname;
    const full = leader || highlighted;
    const fontSize = full ? 22 : 19;
    const pillH = full ? 30 : 25;
    ctx.font = `700 ${fontSize}px ${FONT}`;
    const textW = ctx.measureText(label).width;
    const pillW = textW + (full ? 36 : 12);
    canvas.width = Math.ceil(Math.max(pillW, leader ? 76 : 0)) + 6;
    canvas.height = leader ? 66 : (full ? 38 : 29);
    ctx.translate(canvas.width / 2, canvas.height - (full ? 19 : 14.5));
    ctx.font = `700 ${fontSize}px ${FONT}`;

    roundRect(ctx, -pillW / 2, -pillH / 2, pillW, pillH, 999);
    ctx.fillStyle = leader ? '#FFD166' : highlighted ? '#FFDDE5' : '#FFFBEF';
    ctx.fill();
    ctx.strokeStyle = finding ? '#FF6944' : INK;
    ctx.lineWidth = finding ? 4 : 2;
    ctx.stroke();

    ctx.textBaseline = 'middle';
    if (full) {
      ctx.fillStyle = leader ? CREAM : '#FFD166';
      ctx.beginPath();
      ctx.arc(-pillW / 2 + 14, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = INK;
      ctx.font = '800 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(runner.level), -pillW / 2 + 14, 0.5);

      ctx.font = `700 ${fontSize}px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText(label, -pillW / 2 + 28, 0.5);
    } else {
      ctx.fillStyle = INK;
      ctx.textAlign = 'center';
      ctx.fillText(label, 0, 0.5);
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
    drawCharacter,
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
