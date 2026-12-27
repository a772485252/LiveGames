(function (global) {
  'use strict';

  const LiveApp = (global.LiveApp = global.LiveApp || {});

  // 各镜头共用角色、名牌、气泡和场景小物件。
  const INK = '#4A3428';
  const CREAM = '#FFFDF7';
  const FONT = '"PingFang SC", "Microsoft YaHei", sans-serif';
  function loadImage(url) {
    const image = new Image();
    image.src = url;
    return image;
  }
  const outfits = loadImage(LiveApp.CONFIG.outfitSheet.url);
  const giftIcons = Object.fromEntries(Object.values(LiveApp.CONFIG.gifts).map(g => [g.id, loadImage(g.iconUrl)]));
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
  function drawCharacter(ctx, item, config, elapsed, raceActive = false) {
    const { x, y, r: runner, scale, facing, highlighted, leader } = item;
    const { runSheet: sheet, skateSheet, bikeSheet, wardrobe } = config.avatars[runner.avatarIndex];
    const { run, skate, bike, pawMasks } = images[runner.avatarIndex];
    const vehicle = raceActive
      ? (item.boostVehicle || 'run')
      : (item.boostVehicle || config.vehicles[runner.vehicleIndex].id);
    const skating = vehicle === 'skate' && skate.naturalWidth > 0;
    const cycling = vehicle === 'bike' && bike.naturalWidth > 0;
    const sprite = cycling ? bike : skating ? skate : run;
    const outfit = config.outfits[runner.outfitIndex].id;
    const accessory = wardrobe[outfit];
    const { cell, size, anchors } = sheet;
    const columns = cycling ? config.cycling.columns : skating ? skateSheet.columns : sheet.columns;
    // 竞速加速时以更高步频播放动作，代替速度线特效；动作倍率设上限避免过高帧率闪烁。
    const speedMult = Math.min(2.2, item.boostMult || 1);
    // 竞速动作随累计跑程推进，切换倍率时保留当前步相。
    const motion = item.distanceM === undefined
      ? elapsed * speedMult
      : (item.distanceM + config.race.maxStartGapM) / config.race.baseSpeedMps;
    const phase = (motion * sheet.fps + runner.phaseOffset * 0.08) % anchors.length;
    let frame = Math.floor(phase);
    let glide = 0;
    const motionTime = motion + runner.phaseOffset;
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
    const shadowLift = jumpArc + Math.max(0, stride) * 4;
    // 名牌以整格高度避让，避免跟随步伐上下抖动。
    const spriteScale = cycling ? (config.cycling.scale || 1) : 1;
    const ratio = (size * spriteScale) / cell;
    item.plateBottom = Math.round(y + (footY - size * spriteScale - jumpArc) * scale);

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    if (item.ready) {
      ctx.translate(0, 34);
      ctx.scale(1.04, 0.9);
      ctx.translate(0, -34);
    }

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

    ctx.fillStyle = 'rgba(74, 52, 40, 0.22)';
    ctx.beginPath();
    ctx.ellipse(0, 34, Math.max(14, (cycling ? 42 : 32) - shadowLift * 0.45), Math.max(5, 10 - jumpArc * 0.14), 0, 0, Math.PI * 2);
    ctx.fill();

    if (facing === 1) ctx.scale(-1, 1);
    ctx.translate(0, -jumpArc);
    if (cycling && runner.jumpTimer > 0) {
      ctx.rotate(Math.sin(jumpProgress * Math.PI) * 0.32);
    }
    if (cycling) {
      const pulse = Math.sin(elapsed * 16);
      const boosting = speedMult > 1;
      ctx.save();
      ctx.lineCap = 'round';
      if (boosting) {
        // 竞速自行车冲刺：多道加长疾风尾迹 + 轮尾星光，拉满 19 抖币档速度感。
        ctx.strokeStyle = 'rgba(255, 214, 102, 0.92)';
        ctx.lineWidth = 4.8;
        ctx.beginPath();
        ctx.moveTo(50, 12);
        ctx.lineTo(108 + pulse * 10, 12);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(130, 224, 255, 0.9)';
        ctx.lineWidth = 3.8;
        ctx.beginPath();
        ctx.moveTo(54, 23);
        ctx.lineTo(120 - pulse * 9, 23);
        ctx.moveTo(46, 33);
        ctx.lineTo(94 + Math.cos(elapsed * 16) * 8, 33);
        ctx.stroke();

        for (let i = 0; i < 3; i++) {
          const t = (elapsed * 3.2 + i * 0.33) % 1;
          const sx = 54 + t * 62;
          const sy = 6 + ((i * 11) % 24) - Math.sin(t * Math.PI) * 6;
          const sr = (1 - t) * 4.5 + 1.4;
          ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 227, 138, 0.95)' : 'rgba(255, 253, 247, 0.95)';
          ctx.beginPath();
          ctx.arc(sx, sy, sr, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // 休闲骑行：轻量双道微风尾迹，与滑板保持同级动感。
        ctx.strokeStyle = 'rgba(255, 245, 204, 0.8)';
        ctx.lineWidth = 3.8;
        ctx.beginPath();
        ctx.moveTo(52, 20);
        ctx.lineTo(74 + pulse * 6, 20);
        ctx.moveTo(48, 30);
        ctx.lineTo(66 + Math.cos(elapsed * 14) * 5, 30);
        ctx.stroke();
      }
      ctx.restore();
    }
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

  function raceRowOffset(row, gap) {
    return row > 0 ? (row + 0.2) * gap : 0;
  }

  // 固定起跑排距，扣除计分已包含的起跑差，最后 60 米平滑对齐终点。
  function raceSpacing(entry, config, pxPerMeter, gap) {
    if (!entry.startRow) return 0;
    const startGap = Math.min(config.maxStartGapM, entry.startRow * config.rowPenaltyM);
    const extra = raceRowOffset(entry.startRow, gap) - startGap * pxPerMeter;
    return extra * Math.min(1, (config.trackMeters - entry.distanceM) / 60);
  }

  function drawTeam(ctx, items, config, elapsed, base, raceActive) {
    const width = config.stage.width;
    for (const it of items) {
      it.scale = (it.scale ?? base) * (it.leader || (it.highlighted && it.r.finding) ? 1.12 : 1);
      drawCharacter(ctx, it, config, elapsed, raceActive);
    }

    const ordered = items.slice().sort(
      (a, b) => a.leader - b.leader || a.highlighted - b.highlighted || a.y - b.y
    );
    for (const it of ordered) {
      const { x, plateBottom } = it;
      if (x < 0 || x > width) continue;
      const plate = getNameplate(it);
      const ratio = it.plateWidth ? Math.max(0.72, Math.min(1, it.plateWidth / plate.width)) : 1;
      const w = plate.width * ratio;
      const h = plate.height * ratio;
      const left = Math.max(4, Math.min(width - w - 4, Math.round(x - w / 2)));
      it.plateTop = Math.max(464, plateBottom - h);
      ctx.drawImage(plate, left, it.plateTop, w, h);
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
      const icon = giftIcons[r.bubbleGift];
      const iconSpace = icon?.naturalWidth ? 30 : 0;
      const bubbleW = Math.ceil(ctx.measureText(r.bubbleText).width) + 26 + iconSpace;
      const left = Math.max(4, Math.min(width - bubbleW - 4, Math.round(x - bubbleW / 2)));
      ctx.globalAlpha = Math.min(1, r.bubbleTimer / 0.3);
      drawBubble(ctx, left + bubbleW / 2, plateTop - 21, r.bubbleText, bubbleW, icon, iconSpace);
      ctx.restore();
    }
  }

  function getNameplate({ r: runner, leader, highlighted, champion }) {
    const finding = runner.highlightTimer > 0 && runner.finding;
    let plates = nameplateCache.get(runner);
    if (!plates) {
      plates = new Map();
      nameplateCache.set(runner, plates);
    }
    const key = (leader ? 'leader' : highlighted ? 'highlight' : 'normal')
      + (finding ? ':find' : '') + (champion ? ':champ' : '');
    let canvas = plates.get(key);
    if (!canvas) {
      canvas = document.createElement('canvas');
      paintNameplate(canvas, runner, leader, highlighted, finding, champion);
      plates.set(key, canvas);
    }
    return canvas;
  }

  function shortLabel(text, maxChars) {
    const chars = Array.from(text);
    return chars.length > maxChars ? chars.slice(0, maxChars).join('') + '…' : text;
  }

  function paintNameplate(canvas, runner, leader, highlighted, finding, champion) {
    const ctx = canvas.getContext('2d');
    const label = champion ? `🏆 ${runner.nickname}` : runner.nickname;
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

  function drawBubble(ctx, x, y, text, w, icon, iconSpace) {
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
    if (iconSpace) ctx.drawImage(icon, x - w / 2 + 10, y - 13, 26, 26);
    ctx.fillText(text, x + iconSpace / 2, y + 1);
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

  // 屏外发「找我」时的方向与名次提示胶囊（位于底部安全区上方）
  function drawFindHint(ctx, text, config) {
    const { width, height } = config.stage;
    ctx.save();
    ctx.font = `800 24px ${FONT}`;
    const w = Math.min(width - 80, ctx.measureText(text).width + 52);
    const y = height - 300;
    roundRect(ctx, width / 2 - w / 2, y - 26, w, 52, 999);
    ctx.fillStyle = 'rgba(74, 52, 40, 0.9)';
    ctx.fill();
    ctx.strokeStyle = '#FFD166';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = CREAM;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, width / 2, y + 1, w - 32);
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

  function drawPodiumCrown(ctx, x, y, scale = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.moveTo(-22, 10);
    ctx.lineTo(-26, -12);
    ctx.lineTo(-10, -2);
    ctx.lineTo(0, -18);
    ctx.lineTo(10, -2);
    ctx.lineTo(26, -12);
    ctx.lineTo(22, 10);
    ctx.closePath();
    ctx.fillStyle = '#FFD166';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.fillStyle = '#FF7A59';
    ctx.beginPath();
    ctx.arc(0, -2, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawPodiumOverlay(ctx, race, config, elapsed) {
    const cx = config.stage.width / 2;
    const boxW = 840;
    const boxH = race.bestRaceTime ? 696 : 656;
    const top = 580;
    const left = cx - boxW / 2;

    // 外阴影与奶油白主卡片
    roundRect(ctx, left, top + 12, boxW, boxH, 38);
    ctx.fillStyle = 'rgba(74, 52, 40, 0.24)';
    ctx.fill();
    roundRect(ctx, left, top, boxW, boxH, 38);
    ctx.fillStyle = 'rgba(255, 251, 239, 0.97)';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.stroke();

    // 柔和内金边
    roundRect(ctx, left + 10, top + 10, boxW - 20, boxH - 20, 30);
    ctx.strokeStyle = '#FFD166';
    ctx.lineWidth = 4;
    ctx.stroke();

    // 卡片内部裁剪区域：背景放射光晕 + 持续飘落彩带 + 顶部彩旗
    ctx.save();
    roundRect(ctx, left + 12, top + 12, boxW - 24, boxH - 24, 28);
    ctx.clip();

    // 冠军后方暖金光晕
    const glow = ctx.createRadialGradient(cx, top + 310, 20, cx, top + 310, 290);
    glow.addColorStop(0, 'rgba(255, 214, 102, 0.36)');
    glow.addColorStop(0.6, 'rgba(255, 227, 138, 0.12)');
    glow.addColorStop(1, 'rgba(255, 251, 239, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(left + 12, top + 12, boxW - 24, boxH - 24);

    // 持续飘落彩带（确定性分布，零内存分配）
    const confettiColors = ['#FFD166', '#FF7A59', '#6EC6FF', '#8BD46E', '#FF9FB8'];
    for (let i = 0; i < 24; i++) {
      const seed = i * 137.5;
      const fall = ((elapsed * (0.26 + (i % 4) * 0.06) + i * 0.17) % 1);
      const px = left + 40 + ((seed * 3.7) % (boxW - 80)) + Math.sin(elapsed * 2.2 + i) * 18;
      const py = top + 18 + fall * (boxH - 40);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(elapsed * (i % 2 ? 2.4 : -2.1) + i);
      ctx.globalAlpha = Math.sin(fall * Math.PI) * 0.72;
      ctx.fillStyle = confettiColors[i % confettiColors.length];
      ctx.fillRect(-5, -9, 10, 18);
      ctx.restore();
    }

    // 顶部左右小彩旗
    const flagColors = ['#FF7A59', '#FFD166', '#6EC6FF', '#8BD46E'];
    for (const side of [-1, 1]) {
      const sx = side === -1 ? left + 20 : left + boxW - 20;
      const ex = cx + side * 215;
      ctx.strokeStyle = 'rgba(74, 52, 40, 0.35)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(sx, top + 74);
      ctx.quadraticCurveTo((sx + ex) / 2, top + 64, ex, top + 20);
      ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const t = (i + 0.5) / 4;
        const fx = sx + (ex - sx) * t;
        const fy = (top + 74) * (1 - t) * (1 - t) + 2 * (top + 64) * (1 - t) * t + (top + 20) * t * t;
        ctx.fillStyle = flagColors[i % flagColors.length];
        ctx.beginPath();
        ctx.moveTo(fx - 12, fy);
        ctx.lineTo(fx + 12, fy - 2 * side);
        ctx.lineTo(fx, fy + 24);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    ctx.restore();

    // 顶部荣誉丝带标题
    const ribbonW = 476;
    const ribbonH = 66;
    const ribbonY = top + 24;
    roundRect(ctx, cx - ribbonW / 2, ribbonY + 5, ribbonW, ribbonH, 24);
    ctx.fillStyle = 'rgba(74, 52, 40, 0.16)';
    ctx.fill();
    roundRect(ctx, cx - ribbonW / 2, ribbonY, ribbonW, ribbonH, 24);
    ctx.fillStyle = '#FF7A59';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = CREAM;
    ctx.font = `900 34px ${FONT}`;
    ctx.fillText(`🏆 ${race.trackMeters} 米竞速颁奖台`, cx, ribbonY + ribbonH / 2 + 1);

    // 经典 2-1-3 立体领奖台（左亚军、中冠军、右季军）
    const top3 = race.rankings.slice(0, 3);
    const baseY = top + 556;
    const colW = 228;
    const gap = 18;
    const slots = [
      {
        idx: 1, rank: 2, x: cx - colW - gap, h: 138, scale: 0.96,
        topFill: '#F4F7FC', bodyTop: '#E2E9F5', bodyBot: '#C7D3E6',
        medal: '🥈 亚军', badgeBg: '#EDF2FA',
      },
      {
        idx: 0, rank: 1, x: cx, h: 186, scale: 1.12,
        topFill: '#FFF8D6', bodyTop: '#FFE082', bodyBot: '#F5B942',
        medal: '🥇 冠军', badgeBg: '#FFF3C4',
      },
      {
        idx: 2, rank: 3, x: cx + colW + gap, h: 112, scale: 0.94,
        topFill: '#FDF0E6', bodyTop: '#F4C5A3', bodyBot: '#DF9B71',
        medal: '🥉 季军', badgeBg: '#FCE6D6',
      },
    ];

    // 领奖台地面投影
    ctx.fillStyle = 'rgba(74, 52, 40, 0.14)';
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 8, 372, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    // 先画三座台柱，再画登台角色（避免角色被相邻台面遮挡）
    for (const s of slots) {
      const standTop = baseY - s.h;
      const sx = s.x - colW / 2;

      // 台柱正面
      const grad = ctx.createLinearGradient(0, standTop, 0, baseY);
      grad.addColorStop(0, s.bodyTop);
      grad.addColorStop(1, s.bodyBot);
      roundRect(ctx, sx, standTop, colW, s.h, 18);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      ctx.stroke();

      // 台顶高光条
      roundRect(ctx, sx + 4, standTop + 4, colW - 8, 16, 10);
      ctx.fillStyle = s.topFill;
      ctx.fill();

      const item = top3[s.idx];
      const innerTop = standTop + 22;
      const innerH = s.h - 24;
      if (!item) {
        ctx.fillStyle = 'rgba(74, 52, 40, 0.45)';
        ctx.font = `800 22px ${FONT}`;
        ctx.fillText(s.medal, s.x, innerTop + innerH * 0.42);
        ctx.font = `700 18px ${FONT}`;
        ctx.fillText('虚位以待', s.x, innerTop + innerH * 0.72);
        continue;
      }

      // 名次标签
      ctx.fillStyle = INK;
      ctx.font = `900 ${s.rank === 1 ? 26 : 22}px ${FONT}`;
      ctx.fillText(s.medal, s.x, innerTop + innerH * 0.22);

      // 昵称胶囊
      const nameY = innerTop + innerH * 0.54;
      const pillW = colW - 26;
      const pillH = s.rank === 1 ? 38 : 32;
      roundRect(ctx, s.x - pillW / 2, nameY - pillH / 2, pillW, pillH, 999);
      ctx.fillStyle = 'rgba(255, 253, 247, 0.94)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(74, 52, 40, 0.22)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.font = `900 ${s.rank === 1 ? 23 : 20}px ${FONT}`;
      ctx.fillText(shortLabel(item.nickname, 7), s.x, nameY + 1, pillW - 18);

      // 成绩
      ctx.fillStyle = s.rank === 1 ? '#A63A1F' : '#5E4234';
      ctx.font = `800 ${s.rank === 1 ? 21 : 18}px ${FONT}`;
      const result = item.finished && item.timeSec !== null
        ? `${item.timeSec.toFixed(1)}s 冲线`
        : `${Math.round(item.distanceM)}m`;
      ctx.fillText(result, s.x, innerTop + innerH * 0.84);
    }

    // 复用手绘小动物与装扮站上台面，冠军欢呼起跳并戴皇冠
    for (const s of slots) {
      const item = top3[s.idx];
      if (!item) continue;
      const standTop = baseY - s.h;
      const period = s.rank === 1 ? 1.5 : 2.3;
      const localT = (elapsed + s.rank * 0.55) % period;
      const jumpTimer = localT < 0.75 ? 0.75 - localT : 0;
      const fakeRunner = {
        avatarIndex: item.avatarIndex || 0,
        outfitIndex: item.outfitIndex || 0,
        vehicleIndex: 0,
        phaseOffset: s.rank * 1.9,
        jumpTimer,
      };
      const charItem = {
        x: s.x,
        y: standTop - 30 * s.scale,
        r: fakeRunner,
        scale: s.scale,
        facing: s.rank === 2 ? 1 : -1,
        highlighted: s.rank === 1,
        leader: false,
      };
      drawCharacter(ctx, charItem, config, elapsed, true);
      if (s.rank === 1) {
        const crownBob = Math.sin(elapsed * 5) * 3;
        drawPodiumCrown(ctx, s.x, charItem.plateBottom - 16 + crownBob, 1.05);
      }
    }

    // 底部纪录与倒计时
    ctx.textAlign = 'center';
    if (race.bestRaceTime) {
      const recY = top + 604;
      const recText = race.isNewRecord
        ? `🎉 刷新本场最快纪录：${race.bestRaceTime.timeSec.toFixed(1)} 秒！`
        : `⚡ 本场最快纪录：${shortLabel(race.bestRaceTime.nickname, 6)} ${race.bestRaceTime.timeSec.toFixed(1)} 秒`;
      if (race.isNewRecord) {
        ctx.font = `900 23px ${FONT}`;
        const rw = Math.min(boxW - 80, ctx.measureText(recText).width + 44);
        roundRect(ctx, cx - rw / 2, recY - 21, rw, 42, 999);
        ctx.fillStyle = '#FFE8D9';
        ctx.fill();
        ctx.strokeStyle = '#FF7A59';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = '#C84226';
      } else {
        ctx.font = `800 22px ${FONT}`;
        ctx.fillStyle = '#7D6455';
      }
      ctx.fillText(recText, cx, recY + 1);
    }

    ctx.fillStyle = '#7D6455';
    ctx.font = `800 23px ${FONT}`;
    ctx.fillText(`${Math.max(1, Math.ceil(race.phaseTimer))} 秒后新一轮跑操，候场者优先`, cx, top + boxH - 38);
  }

  function drawRaceOverlay(ctx, snapshot, config, elapsed = 0) {
    const race = snapshot.race;
    if (!race || race.phase === 'idle') return;
    const { width } = config.stage;
    const cx = width / 2;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const ready = race.phase === 'countdown';
    if (ready || (race.phase === 'racing' && race.elapsed < 0.65)) {
      const label = ready ? String(Math.ceil(race.phaseTimer)) : 'GO!';
      const t = ready ? Math.ceil(race.phaseTimer) - race.phaseTimer : race.elapsed / 0.65;
      ctx.translate(width * 0.16, 790);
      const pulse = 1 + 0.14 * (1 - t) ** 3;
      ctx.scale(pulse, pulse);
      ctx.font = '900 132px ' + FONT;
      ctx.lineJoin = 'round';
      ctx.lineWidth = 18;
      ctx.strokeStyle = CREAM;
      ctx.strokeText(label, 0, 0);
      ctx.fillStyle = '#E75A34';
      ctx.fillText(label, 0, 0);
      ctx.restore();
      return;
    }

    // 全员同时冲线会直接进入颁奖，用比赛时钟让彩带跨阶段连续播放。
    const winner = race.rankings[0];
    if (winner?.finished) {
      const podiumAge = race.phase === 'podium' ? config.race.podiumSec - race.phaseTimer : 0;
      const t = (race.elapsed - winner.timeSec + podiumAge) / 1.6;
      if (t < 1) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, (1 - t) * 3);
        const colors = ['#FFD166', '#FF7A59', '#87DBBF', CREAM];
        for (let i = 0; i < 48; i++) {
          const side = i % 2 ? 1 : -1;
          const x = cx + side * (470 - (120 + i * 37 % 460) * t);
          const y = 870 - (620 + i * 73 % 550) * t + 1070 * t * t;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(i + side * t * 10);
          ctx.fillStyle = colors[(i + Math.floor(i / 4)) % colors.length];
          ctx.fillRect(-5, -11, 10, 22);
          ctx.restore();
        }
        ctx.restore();
      }
    }

    if (race.phase === 'racing') {
      ctx.restore();
      return;
    }

    if (race.phase === 'podium') {
      drawPodiumOverlay(ctx, race, config, elapsed);
      ctx.restore();
    }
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
    raceRowOffset,
    raceSpacing,
    shortLabel,
    drawRaceOverlay,
    drawBadge,
    drawFindHint,
    drawTuft,
    drawFlower,
    drawTree,
    drawGrandstand,
    drawPennants,
    seededRandom,
  };
})(window);
