(function (global) {
  'use strict';

  const LiveApp = (global.LiveApp = global.LiveApp || {});

  // 两种镜头共用的绘制工具：角色、名牌、气泡、场景小物件，保证画风统一
  const INK = '#4A3428';
  const CREAM = '#FFFDF7';
  const FONT = '"PingFang SC", "Microsoft YaHei", sans-serif';
  const spriteCache = new Map();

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
  function drawCharacter(ctx, x, y, runner, avatarCfg, elapsed, opts) {
    const { scale = 1, facing = -1, highlighted = false, leader = false } = opts;
    const cycle = elapsed * 11 + runner.phaseOffset;
    const bounce = Math.abs(Math.sin(cycle)) * 9;
    const swing = Math.sin(cycle);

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
    }

    ctx.fillStyle = 'rgba(74, 52, 40, 0.22)';
    ctx.beginPath();
    ctx.ellipse(0, 34, 32 - bounce * 0.5, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    if (facing === 1) ctx.scale(-1, 1);
    if (avatarCfg.spriteUrl) {
      drawSprite(ctx, avatarCfg.spriteUrl, -48, -68 - bounce, 96, 96);
    } else {
      drawVectorCharacter(ctx, avatarCfg, runner.gender, bounce, swing);
    }
    ctx.restore();

    ctx.restore();
  }

  function drawVectorCharacter(ctx, cfg, gender, bounce, swing) {
    ctx.save();
    ctx.translate(0, -bounce);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const limbColor = cfg.earOuter || cfg.bodyColor;

    // 后脚
    ctx.fillStyle = limbColor;
    ctx.beginPath();
    ctx.ellipse(8 - swing * 12, 24, 10, 8, -swing * 0.3, 0, Math.PI * 2);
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
    ctx.ellipse(-8 + swing * 12, 25, 10, 8, swing * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 摆臂
    ctx.fillStyle = cfg.bodyColor;
    ctx.beginPath();
    ctx.ellipse(6 + swing * 10, 4, 9, 6.5, swing * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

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

    // 腮红
    ctx.fillStyle = cfg.cheekColor;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.ellipse(-18, -17, 6.5, 4, 0, 0, Math.PI * 2);
    ctx.ellipse(8, -17, 6.5, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // 眼睛与嘴
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(-13, -24, 3.6, 0, Math.PI * 2);
    ctx.arc(3, -24, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-5, -18, 4.5, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();

    if (gender === 'female') {
      drawBow(ctx, 18, -46);
    } else {
      drawCap(ctx, 0, -47);
    }
    ctx.restore();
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

  // compact：人多时的精简名牌；领队与高亮角色始终用完整名牌
  function drawNameplate(ctx, x, y, runner, opts) {
    const { scale = 1, leader = false, highlighted = false, compact = false } = opts;
    const full = leader || highlighted || !compact;
    const maxChars = full ? 6 : 4;
    const label = runner.nickname.length > maxChars
      ? runner.nickname.slice(0, maxChars) + '…'
      : runner.nickname;

    ctx.save();
    ctx.translate(x, y - 72 * scale);

    const fontSize = full ? 18 : 13;
    const pillH = full ? 28 : 22;
    ctx.font = `700 ${fontSize}px ${FONT}`;
    const pillW = ctx.measureText(label).width + (full ? 36 : 16);

    roundRect(ctx, -pillW / 2, -pillH / 2, pillW, pillH, 999);
    ctx.fillStyle = full ? 'rgba(74, 52, 40, 0.86)' : 'rgba(74, 52, 40, 0.72)';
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
      ctx.fillText(label, 0, 0.5);
    }

    if (leader) {
      const tagW = 60;
      const tagH = 24;
      const tagY = -30;
      roundRect(ctx, -tagW / 2, tagY - tagH / 2, tagW, tagH, 999);
      ctx.fillStyle = '#FF7A59';
      ctx.fill();
      ctx.strokeStyle = CREAM;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = CREAM;
      ctx.font = `800 14px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('领队', 0, tagY + 0.5);
    }
    ctx.restore();
  }

  function drawBubble(ctx, x, y, text) {
    ctx.save();
    ctx.font = `700 18px ${FONT}`;
    const w = ctx.measureText(text).width + 26;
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
    ctx.restore();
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
    drawNameplate,
    drawBubble,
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
