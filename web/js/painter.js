(function (global) {
  'use strict';

  const LiveApp = (global.LiveApp = global.LiveApp || {});

  // 两种镜头共用的绘制工具：角色、名牌、气泡、场景小物件，保证画风统一
  const INK = '#4A3428';
  const CREAM = '#FFFDF7';
  const FONT = '"PingFang SC", "Microsoft YaHei", sans-serif';
  function loadImage(url) {
    const image = new Image();
    image.src = url;
    return image;
  }
  const outfits = loadImage(LiveApp.CONFIG.outfitSheet.url);
  const images = LiveApp.CONFIG.avatars.map(({ runSheet, skateSheet, bikeSheet, wardrobe }) => ({
    run: loadImage(runSheet.url),
    skate: loadImage(skateSheet.url),
    bike: loadImage(bikeSheet.url),
    pawMasks: runSheet.anchors.map((_, frame) => {
      const paw = wardrobe.paws[frame];
      return paw && new Path2D(`M0 0H${runSheet.cell}V${runSheet.cell}H0Z ${paw}`);
    }),
  }));
  const nameplateCache = new WeakMap();
  // 青蛙帽遮住短耳，兔子的长耳从帽后伸出。
  const hoodMask = new Path2D('M-180 60 H-81 Q-70 24 -52 14 H52 Q70 24 81 60 H180 V300 H-180Z');
  const handlebarMask = new Path2D('M0 0H256V256H0Z M72 130Q75 115 92 119L123 130L156 121Q175 120 169 144L123 157L82 144Q72 143 72 130Z');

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

  // ---------- 角色 ----------

  // facing: -1 朝左（素材默认），1 朝右（仅翻转本体，文字另画不镜像）
  function drawCharacter(ctx, item, config, elapsed) {
    const { x, y, r: runner, scale, facing, highlighted, leader, heading = Math.PI } = item;
    const { runSheet: sheet, skateSheet, bikeSheet, wardrobe } = config.avatars[runner.avatarIndex];
    const { run, skate, bike, pawMasks } = images[runner.avatarIndex];
    const vehicle = config.vehicles[runner.vehicleIndex].id;
    const skating = vehicle === 'skate' && skate.naturalWidth > 0;
    const cycling = vehicle === 'bike' && bike.naturalWidth > 0;
    const sprite = cycling ? bike : skating ? skate : run;
    const outfit = config.outfits[runner.outfitIndex].id;
    const accessory = wardrobe[outfit];
    const { cell, size, anchors } = sheet;
    const columns = cycling ? config.cycling.columns : skating ? skateSheet.columns : sheet.columns;
    const phase = (elapsed * sheet.fps + runner.phaseOffset * 0.08) % anchors.length;
    let frame = Math.floor(phase);
    let glide = 0;
    const motionTime = elapsed + runner.phaseOffset;
    if (cycling) {
      const { cycleSec, frames } = config.cycling;
      frame = Math.floor((motionTime % cycleSec) / cycleSec * frames);
    } else if (skating) {
      const { cycleSec, pushSec, glideFrames } = config.skating;
      const time = motionTime % cycleSec;
      const pushFrames = skateSheet.poses.length;
      frame = 0;
      if (runner.jumpTimer <= 0) {
        if (time < pushSec) {
          frame = Math.floor(time / pushSec * pushFrames);
        } else {
          glide = (time - pushSec) / (cycleSec - pushSec);
          frame = pushFrames - 1 + Math.round(glideFrames * Math.sin(glide * Math.PI));
        }
      }
    }
    // 每三帧迈一步。收腿时最低，腾空时最高，换帧时头顶和配饰保持连续。
    const stride = skating || cycling ? 0 : -Math.cos((phase - 1.4) * 2 * Math.PI / 3);
    const footY = skating ? 22 : 34;
    const jumpProgress = runner.jumpTimer > 0 ? 1 - Math.min(1, runner.jumpTimer / 0.75) : 0;
    const jumpArc = runner.jumpTimer > 0 ? Math.sin(jumpProgress * Math.PI) * 30 : 0;
    const shadowLift = jumpArc + Math.max(0, stride) * 8;
    // 名牌以整格高度避让，避免跟随步伐上下抖动。
    const ratio = size / cell;
    item.plateBottom = Math.round(y + (footY - size - jumpArc) * scale);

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

    const age = config.gameplay.bubbleDurationSec - runner.bubbleTimer;
    if (runner.bubbleGift === 'firework' && age < 0.5) {
      const burst = 1 - age / 0.5;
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
    ctx.ellipse(0, 34, Math.max(14, 32 - shadowLift * 0.45), Math.max(5, 10 - jumpArc * 0.14), 0, 0, Math.PI * 2);
    ctx.fill();

    if (facing === 1) ctx.scale(-1, 1);
    ctx.translate(0, -jumpArc);
    if (skating) {
      if (runner.jumpTimer > 0) ctx.rotate(Math.sin(jumpProgress * Math.PI * 2) * 0.1);
      // 滑板尾迹
      const axle = 26;
      const tail = 46;
      ctx.strokeStyle = 'rgba(255, 227, 138, 0.75)';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tail, 26);
      ctx.lineTo(tail + 16 + Math.sin(elapsed * 14) * 5, 26);
      ctx.moveTo(tail - 4, 32);
      ctx.lineTo(tail + 8 + Math.cos(elapsed * 14) * 4, 32);
      ctx.stroke();
      // 滑板轮子
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(-axle, 33, 5.5, 0, Math.PI * 2);
      ctx.arc(axle, 33, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFD166';
      ctx.beginPath();
      ctx.arc(-axle, 33, 2.2, 0, Math.PI * 2);
      ctx.arc(axle, 33, 2.2, 0, Math.PI * 2);
      ctx.fill();
      // 滑板板面
      ctx.beginPath();
      ctx.moveTo(-35, footY);
      ctx.lineTo(35, footY);
      ctx.bezierCurveTo(42, 22, 43, 13, tail, 18);
      ctx.quadraticCurveTo(50, 29, 33, 30);
      ctx.lineTo(-33, 30);
      ctx.quadraticCurveTo(-50, 29, -tail, 18);
      ctx.bezierCurveTo(-43, 13, -42, 22, -35, footY);
      ctx.closePath();
      ctx.fillStyle = '#FF9F43';
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.8;
      ctx.stroke();
      roundRect(ctx, -axle - 4, 24.5, axle * 2 + 8, 4, 2);
      ctx.fillStyle = '#FFE89E';
      ctx.fill();
    }

    ctx.translate(0, footY);
    if (sprite.naturalWidth) {
      let center, crown, tilt, neckX, neckY, scarfTilt, eyeX, eyeY;
      ctx.scale(ratio, ratio);
      if (glide > 0) {
        // 蹬地帧已包含重心变化，仅在双脚回板后补一次轻微起伏。
        const crouch = (1 - Math.cos(glide * 2 * Math.PI)) / 2;
        ctx.transform(1, 0, 0.04 * crouch, 1 - 0.045 * crouch, 0, 0);
      }
      if (skating || cycling) {
        // 骑行时头部固定，滑行摆臂帧沿用收脚后的配饰锚点。
        const pose = cycling ? bikeSheet.pose : skateSheet.poses[Math.min(frame, skateSheet.poses.length - 1)];
        [center, crown, tilt, neckX, neckY, eyeX, eyeY] = pose;
        scarfTilt = tilt;
        const origin = cycling ? config.cycling.origin : skateSheet.origin;
        ctx.translate(-origin[0], -origin[1]);
      } else {
        [center, , crown] = anchors[frame];
        [tilt, neckX, neckY, scarfTilt] = wardrobe.poses[frame];
        eyeX = center + wardrobe.eyeOffset[0];
        eyeY = crown + wardrobe.eyeOffset[1];
        const originY = crown + sheet.crownHeight + sheet.bob * stride;
        ctx.translate(-center, -originY);
      }
      const accessoryScale = cycling ? config.cycling.accessoryScale : 1;
      const hood = outfit === 'frog' && !wardrobe.earsOutside && outfits.naturalWidth;
      if (hood) {
        ctx.save();
        ctx.translate(center, crown);
        ctx.rotate(tilt);
        ctx.scale(accessoryScale, accessoryScale);
        ctx.clip(hoodMask);
        ctx.scale(1 / accessoryScale, 1 / accessoryScale);
        ctx.rotate(-tilt);
        ctx.translate(-center, -crown);
      }
      // 裁剪使用图集实际帧宽，绘制和配饰继续使用母版坐标。
      const sourceCell = sprite.naturalWidth / columns;
      ctx.drawImage(sprite, frame % columns * sourceCell, Math.floor(frame / columns) * sourceCell,
        sourceCell, sourceCell, 0, 0, cell, cell);
      if (hood) ctx.restore();
      if (outfits.naturalWidth) {
        if (outfit === 'scarf') {
          if (cycling) ctx.clip(handlebarMask, 'evenodd');
          if (sprite === run && pawMasks[frame]) ctx.clip(pawMasks[frame], 'evenodd');
          drawAccessory(ctx, config.outfitSheet.scarf, accessory, neckX, neckY, scarfTilt, accessoryScale);
        } else if (outfit === 'shades') {
          drawAccessory(ctx, config.outfitSheet.shades, accessory, eyeX, eyeY, tilt, accessoryScale);
        } else if (accessory) {
          drawAccessory(ctx, config.outfitSheet[outfit], accessory, center, crown, tilt, accessoryScale);
        }
      }
    }
    ctx.restore();
  }

  function drawAccessory(ctx, src, box, x, y, angle, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    ctx.drawImage(outfits, ...src, ...box);
    ctx.restore();
  }

  // ---------- 名牌 / 气泡 / 横幅 ----------

  function drawTeam(ctx, items, config, elapsed, base) {
    const width = config.stage.width;
    for (const it of items) {
      it.scale = it.leader || (it.highlighted && it.r.finding) ? base * 1.12 : base;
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
