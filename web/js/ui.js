(function (global) {
  'use strict';

  const LiveApp = (global.LiveApp = global.LiveApp || {});

  class UIController {
    constructor(config, eventBus, getSnapshot, options = {}) {
      this.config = config;
      this.eventBus = eventBus;
      this.getSnapshot = getSnapshot;
      this.disableSim = Boolean(options.disableSim);
      this.simSeq = 100;
      this.hudDirty = true;

      this.els = {
        app: document.getElementById('app'),
        simPanel: document.getElementById('simPanel'),
        btnHidePanel: document.getElementById('btnHidePanel'),
        btnShowPanel: document.getElementById('btnShowPanel'),
        runnerCount: document.getElementById('runnerCount'),
        lapLabel: document.getElementById('lapLabel'),
        likePrompt: document.getElementById('likePrompt'),
        progressFill: document.getElementById('progressFill'),
        progressPct: document.getElementById('progressPct'),
        dockRank: document.getElementById('dockRank'),
        rankTitle: document.getElementById('rankTitle'),
        rankTrack: document.getElementById('rankTrack'),
        giftDockTitle: document.getElementById('giftDockTitle'),
        giftDockList: document.getElementById('giftDockList'),
        cmdDockList: document.getElementById('cmdDockList'),
        notice: document.getElementById('giftNotice'),
        command: document.getElementById('simCommand'),
        leaderAvatar: document.getElementById('leaderAvatar'),
        leaderName: document.getElementById('leaderName'),
        queueHeader: document.getElementById('queueHeader'),
        queueList: document.getElementById('queueList'),
        simUserInput: document.getElementById('simUserInput'),
        btnPickNew: document.getElementById('btnPickNew'),
        simGiftButtons: document.getElementById('simGiftButtons'),
        btnVoice: document.getElementById('btnVoice'),
        btnToggleSfx: document.getElementById('btnToggleSfx'),
        btnToggleBgm: document.getElementById('btnToggleBgm'),
        btnCmdFindMe: document.getElementById('btnCmdFindMe'),
        btnCmdJump: document.getElementById('btnCmdJump'),
        btnCmdCheer: document.getElementById('btnCmdCheer'),
        btnSimLike: document.getElementById('btnSimLike'),
        btnAddBatch: document.getElementById('btnAddBatch'),
        btnFillQueue: document.getElementById('btnFillQueue'),
        btnFastForward: document.getElementById('btnFastForward'),
        btnReset: document.getElementById('btnReset'),
        btnCamera: document.getElementById('btnCamera'),
        eventLog: document.getElementById('eventLog'),
      };

      this.notices = [];
      this.rankKey = '';
      this.eventBus.on('gift:notice', gift => this._queueNotice(gift));
      this.eventBus.on('sim:reset', () => {
        this.notices.length = 0;
        this.rankKey = '';
        clearTimeout(this.noticeTimer);
        this.noticeTimer = null;
        this.els.notice.hidden = true;
      });
      this._buildGiftPanels('idle');
      this._bindEvents();

      this.eventBus.on('state:changed', ({ logText }) => {
        // 同帧内批量送礼只刷新一次 HUD，日志仍逐条保留。
        this.hudDirty = true;
        if (logText) this._appendLog(logText);
      });

      this.eventBus.on('camera:changed', (camera) => {
        const cols = this.config.horizontal.visibleCols;
        const label = {
          auto: '自动运镜',
          horizontal: `横向近景（领跑 + 前 ${cols} 排）`,
          oval: '椭圆全景（全员）',
        };
        this.els.btnCamera.textContent = `镜头：${label[camera]} · 按 V 切换`;
      });
    }

    _queueNotice({ user, giftId, count, phase }) {
      const now = performance.now();
      const pending = this.notices.find(n => n.user.id === user.id && n.giftId === giftId
        && n.phase === phase && now - n.started < 800);
      if (pending) {
        pending.count += count;
      } else {
        this.notices.push({ user, giftId, count, phase, started: now });
      }
      if (!this.noticeTimer) this.noticeTimer = setTimeout(() => this._showNotice(), 800);
    }

    _showNotice() {
      const el = this.els.notice;
      const next = this.notices[0];
      if (!next) {
        el.hidden = true;
        this.noticeTimer = null;
        return;
      }
      const delay = next.started + 800 - performance.now();
      if (delay > 0) {
        this.noticeTimer = setTimeout(() => this._showNotice(), delay);
        return;
      }
      el.hidden = false;
      const { user, giftId, count } = this.notices.shift();
      const name = Array.from(user.nickname).slice(0, 7).join('');
      const label = this.config.gifts[giftId].name;
      el.textContent = `${name} · ${label} ×${count}`;
      this.noticeTimer = setTimeout(() => this._showNotice(), this.notices.length > 2 ? 1000 : 1800);
    }

    _buildGiftPanels(phase) {
      this.giftPhase = phase;
      const progress = this.els.likePrompt.parentElement;
      if (phase === 'idle') document.querySelector('.hud-bottom').prepend(progress);
      else document.querySelector('.status-card').append(progress);
      const racing = phase === 'racing';
      const race = this.config.race;
      const transition = phase === 'countdown' || phase === 'podium';
      const reservation = phase === 'countdown' ? '发令后参赛' : '下轮跑操候场';
      const gifts = Object.values(this.config.gifts).filter(g => transition || (racing ? g.boostSec : g.actionLabel));
      const icon = (g, label = "") => `<img class="gift-icon-img" src="${g.iconUrl}" alt="${label}" />`;

      // 右侧角礼物玩法卡片
      const giftCard = this.els.giftDockList.parentElement;
      giftCard.classList.toggle('racing', racing);
      this.els.simGiftButtons.innerHTML = gifts
        .map(
          (g, idx) => {
            const mult = g.boostMult || race.giftMultiplier;
            const desc = racing
              ? `${g.boostLabel || '加速'}×${mult} ${g.boostSec}秒`
              : transition ? reservation : g.actionLabel;
            return `
          <button class="btn btn-gift${idx === gifts.length - 1 && gifts.length % 2 === 1 ? ' btn-wide' : ''}" data-gift="${g.id}">
            <span class="gift-emoji">${icon(g)}</span>
            <span>${g.name}</span>
            <span class="gift-desc">${desc}</span>
          </button>`;
          }
        )
        .join('');
      if (transition) {
        this.els.giftDockTitle.textContent = phase === 'countdown' ? '准备起跑' : '颁奖中';
        this.els.giftDockList.innerHTML = `<li class="dock-row">送礼登记</li><li class="dock-row">${reservation}</li><li class="dock-row">满员顺延</li>`;
        this.els.cmdDockList.innerHTML = '<li class="dock-row">暂停免费入场</li><li class="dock-row">「找我」「跳」可用</li>';
        return;
      }
      this.els.giftDockTitle.textContent = racing ? '⚡ 本局加速' : '🎁 本轮礼物';
      const giftRows = racing
        ? [
            { gift: this.config.gifts.heart, name: '任意棒', effect: `×${this.config.gifts.heart.boostMult}·${this.config.gifts.heart.boostSec}s` },
            ...[this.config.gifts.mirror, this.config.gifts.love].map(gift => ({
              gift, name: gift.name, effect: `${gift.boostLabel}×${gift.boostMult}·${gift.boostSec}s`,
            })),
          ]
        : [
            { gift: this.config.gifts.heart, name: '仙女棒', effect: this.config.gifts.heart.actionLabel },
            { gift: this.config.gifts.firework, name: '蓝棒', effect: '滑板' },
            { gift: this.config.gifts.pinwheel, name: '黄棒', effect: '自行车' },
            { gift: this.config.gifts.sunglasses, name: '药丸', effect: '抢领跑' },
          ];
      this.els.giftDockList.innerHTML = giftRows.map(({ gift: g, name, effect }) =>
        `<li class="dock-row"><span class="legend-icon">${icon(g, name)}</span><strong>${effect}</strong></li>`
      ).join('');

      // 右侧角弹幕说明卡片
      const likesToJoin = this.config.gameplay.likesToJoin;
      const cmdRows = racing
        ? [
            ['「加油」', `×${race.freeMultiplier}·${race.cheerDurationSec}s`],
            ['连续点赞', `×${race.freeMultiplier}·${race.likeDurationSec}s`],
            [`「加入」/${likesToJoin}赞`, '参战'],
            ['「找我」', '定位'],
          ]
        : [
            [`「加入」/${likesToJoin}赞`, '上场'],
            ['「换角色」', '换动物'],
            ['「换装扮」', '换配饰'],
            ['「找我」「跳」', '互动'],
          ];
      this.els.cmdDockList.innerHTML = cmdRows.map(([cmd, desc]) =>
        `<li class="dock-row"><span class="dock-row-left">${cmd}</span><strong>${desc}</strong></li>`
      ).join('');


    }

    _bindEvents() {
      // 模拟送礼按钮：严格通过 PROTOCOL.md 标准事件进入 eventBus
      this.els.simGiftButtons.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-gift]');
        if (!btn) return;
        const giftId = btn.dataset.gift;
        const user = this._resolveSimUser(giftId);
        this.emitGift(giftId, user);
      });

      this.els.btnPickNew.addEventListener('click', () => {
        const fresh = this._createRandomUser();
        this.setCurrentSimUser(fresh.nickname);
      });

      const { btnToggleSfx, btnToggleBgm, btnVoice } = this.els;
      const bgmNotice = document.getElementById('bgmNotice');
      this.eventBus.on('bgm:notice', message => {
        bgmNotice.textContent = message;
        bgmNotice.hidden = !message;
      });
      btnToggleSfx.checked = this.config.audio.enabledByDefault;
      btnToggleBgm.checked = this.config.audio.bgmEnabledByDefault;
      btnVoice.checked = this.config.audio.voiceEnabledByDefault;
      btnToggleSfx.onchange = () => LiveApp.sound.setEnabled(btnToggleSfx.checked);
      btnToggleBgm.onchange = () => LiveApp.sound.setBgmEnabled(btnToggleBgm.checked);
      btnVoice.onchange = () => {
        LiveApp.sound.voiceEnabled = btnVoice.checked;
        LiveApp.sound.stopVoice();
      };

      document.getElementById('simCommentForm').addEventListener('submit', e => {
        e.preventDefault();
        const content = this.els.command.value.trim();
        if (!content) return;
        const user = this._resolveSimUser(content === '加入' ? 'join' : 'comment');
        this.setCurrentSimUser(user.nickname);
        this.emitComment(content, user);
        this.els.command.select();
      });

      this.els.btnCmdFindMe.addEventListener('click', () => {
        this.emitComment('找我', this._resolveSimUser('comment'));
      });

      this.els.btnCmdJump.addEventListener('click', () => {
        this.emitComment('跳一下', this._resolveSimUser('comment'));
      });

      this.els.btnCmdCheer.addEventListener('click', () => {
        this.emitComment('加油', this._resolveSimUser('comment'));
      });

      this.els.btnSimLike.addEventListener('click', () => {
        this.emitLike(50, this._resolveSimUser('like'));
      });

      this.els.btnAddBatch.addEventListener('click', () => {
        const { maxRunners, runners } = this.getSnapshot();
        const need = Math.min(15, maxRunners - runners.length);
        if (need > 0) this._addBatch(need);
      });

      this.els.btnFillQueue.addEventListener('click', () => {
        const { maxRunners, runners, queue } = this.getSnapshot();
        const need = maxRunners + 6 - runners.length - queue.length;
        if (need > 0) this._addBatch(need);
      });

      this.els.btnFastForward.addEventListener('click', () => this.eventBus.emit('sim:fast-forward'));
      this.els.btnReset.addEventListener('click', () => this.eventBus.emit('sim:reset'));
      // 镜头只影响画面，不改玩法状态
      this.els.btnCamera.addEventListener('click', () => this.eventBus.emit('camera:toggle'));

      const toggleCleanMode = () => {
        if (this.disableSim) return;
        const isHidden = this.els.simPanel.classList.toggle('hidden');
        this.els.app.classList.toggle('clean-mode', isHidden);
        this.els.btnShowPanel.classList.toggle('hidden', !isHidden);
      };

      if (this.disableSim) {
        this.els.simPanel.classList.add('hidden');
        this.els.app.classList.add('clean-mode');
        this.els.btnShowPanel.classList.add('hidden');
      }

      this.els.btnHidePanel.addEventListener('click', toggleCleanMode);
      this.els.btnShowPanel.addEventListener('click', toggleCleanMode);

      document.addEventListener('keydown', (e) => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
        if ((e.key === 'h' || e.key === 'H') && !this.disableSim) toggleCleanMode();
        if (e.key === 'v' || e.key === 'V') this.eventBus.emit('camera:toggle');
      });
    }

    emitGift(giftId, user, count = 1) {
      this.eventBus.emit('interaction', {
        type: 'gift',
        giftId,
        count,
        user,
        timestamp: Date.now(),
      });
    }

    emitComment(content, user) {
      this.eventBus.emit('interaction', {
        type: 'comment',
        content,
        user,
        timestamp: Date.now(),
      });
    }

    emitLike(count, user) {
      this.eventBus.emit('interaction', {
        type: 'like',
        count,
        user,
        timestamp: Date.now(),
      });
    }

    setCurrentSimUser(nickname) {
      this.els.simUserInput.value = nickname || '';
    }

    _resolveSimUser(giftId) {
      const inputName = this.els.simUserInput.value.trim();
      const { runners, queue } = this.getSnapshot();
      const pool = runners.concat(queue);
      const existing = inputName ? pool.find((p) => p.nickname === inputName) : null;

      // 只要昵称框有名字，所有互动都作用于该观众
      if (existing) {
        return { id: existing.id, nickname: existing.nickname, avatar: '', level: existing.level };
      }
      if (inputName) {
        return {
          id: `u_custom_${inputName}`,
          nickname: inputName,
          avatar: '',
          level: 1 + Math.floor(Math.random() * 9),
        };
      }

      // 昵称框留空时：发「加入」生成新人；其他互动随机挑一位老观众
      if (giftId === 'join' || pool.length === 0) {
        const fresh = this._createRandomUser();
        return fresh;
      }
      const picked = pool[Math.floor(Math.random() * pool.length)];
      this.setCurrentSimUser(picked.nickname);
      return { id: picked.id, nickname: picked.nickname, avatar: '', level: picked.level };
    }

    _usedNames() {
      const { runners, queue } = this.getSnapshot();
      return new Set(runners.concat(queue).map((r) => r.nickname));
    }

    _addBatch(count) {
      const usedNames = this._usedNames();
      for (let i = 0; i < count; i++) {
        const user = this._createRandomUser(usedNames);
        usedNames.add(user.nickname);
        this.emitComment('加入', user);
      }
    }

    _createRandomUser(usedNames = this._usedNames()) {
      const names = this.config.demoNames;
      let nickname = '';

      for (let attempt = 0; attempt < 150; attempt++) {
        this.simSeq += 1;
        const base = names[this.simSeq % names.length];
        const round = Math.floor((this.simSeq - 101) / names.length);
        const candidate = round > 0 ? `${base}${round + 1}` : base;
        if (!usedNames.has(candidate)) {
          nickname = candidate;
          break;
        }
      }

      if (!nickname) {
        this.simSeq += 1;
        nickname = `跑友${this.simSeq}`;
      }

      return {
        id: `u_${this.simSeq}`,
        nickname,
        avatar: '',
        level: 1 + (this.simSeq % 12),
      };
    }

    syncHUD(snapshot) {
      this.hudDirty = false;
      const racing = snapshot.race.phase === 'racing';
      const idle = snapshot.race.phase === 'idle';
      if (snapshot.race.phase !== this.giftPhase) this._buildGiftPanels(snapshot.race.phase);
      const trackFull = snapshot.runners.length >= snapshot.maxRunners;
      this.els.btnAddBatch.disabled = !idle || trackFull;
      this.els.btnFillQueue.disabled = !idle || (trackFull && snapshot.queue.length >= 6);
      this.els.runnerCount.textContent = racing
        ? snapshot.race.rankings.length
        : `${snapshot.runners.length}/${snapshot.maxRunners}`;
      this.syncTiming(snapshot);

      this.els.leaderName.textContent = snapshot.leader?.nickname ?? '虚位以待';
      const sheet = snapshot.leader && this.config.avatars[snapshot.leader.avatarIndex].runSheet;
      // 离线版图集是内嵌数据，仅在动物变化时更新背景。
      if (sheet !== this.leaderSheet) {
        this.leaderSheet = sheet;
        const avatar = this.els.leaderAvatar;
        avatar.textContent = sheet ? '' : '★';
        avatar.style.backgroundImage = sheet ? `url("${sheet.url}")` : '';
        avatar.style.backgroundSize = sheet ? `${sheet.columns * 100}% auto` : '';
      }

      const visible = snapshot.queue.slice(0, this.config.gameplay.maxVisibleQueue);
      if (visible.length === 0) {
        this.els.queueHeader.textContent = trackFull ? '跑道已满'
          : `还有 ${snapshot.maxRunners - snapshot.runners.length} 个空位`;
        const prompt = !idle ? '发「找我」点亮自己' : trackFull ? '发「加入」排队候场'
          : snapshot.leader ? '发「加入」免费同跑' : '发「加入」成为首位领队';
        this.els.queueList.innerHTML = `<li class="queue-empty">${prompt}</li>`;
      } else {
        this.els.queueHeader.textContent = `${idle || snapshot.race.phase === 'countdown' ? '排队等候' : '下轮候场'} · ${snapshot.queue.length} 人`;
        this.els.queueList.innerHTML = visible
          .map(
            (q, i) => `
            <li class="queue-item">
              <span class="queue-rank">${i + 1}</span>
              <span class="queue-name">${this._escapeHtml(q.nickname)}</span>
            </li>`
          )
          .join('');
      }
    }

    _syncRankDock(snapshot) {
      const race = snapshot.race;
      const racing = race.phase === 'racing';
      const title = racing
        ? (race.graceTimer !== null
          ? `⚡ 实时榜 ⏱${Math.max(1, Math.ceil(race.graceTimer))}s`
          : race.leadChangeTimer > 0 ? '🔥 实时榜 · 易主' : '⚡ 实时排行')
        : '🏆 历史排行';
      if (this.els.rankTitle.textContent !== title) this.els.rankTitle.textContent = title;
      this.els.dockRank.classList.toggle('lead-change', racing && race.leadChangeTimer > 0);

      const medals = ['🥇', '🥈', '🥉'];
      const rows = racing
        ? race.rankings.slice(0, 5).map((item, idx) => ({
            id: item.id,
            prefix: `${idx + 1}.`,
            name: LiveApp.Painter.shortLabel(item.nickname, 5),
            val: item.finished ? '冲线' : '',
          }))
        : (race.history || []).slice(0, 5).map((item, idx) => ({
            id: item.id,
            prefix: medals[idx] || `${idx + 1}.`,
            name: LiveApp.Painter.shortLabel(item.nickname, 5),
            val: `${item.timeSec.toFixed(1)}s`,
          }));

      const track = this.els.rankTrack;
      if (!rows.length) {
        if (this.rankKey !== 'empty') {
          this.rankKey = 'empty';
          track.innerHTML = '<li class="dock-empty">暂无纪录<br>等你来冲线</li>';
        }
        return;
      }

      const key = (racing ? 'r:' : 'h:') + rows.map(r => `${r.id}:${r.val}`).join(',');
      if (key !== this.rankKey) {
        this.rankKey = key;
        track.innerHTML = rows.map(r =>
          `<li class="dock-row"><span class="dock-row-left">${r.prefix} ${this._escapeHtml(r.name)}</span>${r.val ? `<span class="rank-val">${r.val}</span>` : ''}</li>`
        ).join('');
      }
    }

    syncTiming(snapshot) {
      const race = snapshot.race;
      this._syncRankDock(snapshot);
      this.els.likePrompt.hidden = race.phase !== 'idle';
      this.els.lapLabel.hidden = race.phase === 'idle';
      const left = race.trackMeters - race.leaderDist;
      this.els.progressFill.classList.toggle('sprint', race.phase === 'racing' && left <= 200);
      if (race.phase !== 'idle') {
        if (race.phase === 'countdown') {
          this.els.lapLabel.textContent = `🏁 ${race.trackMeters}米准备`;
          this.els.progressFill.style.width = '100%';
          this.els.progressPct.textContent = `已满 ${race.triggerLikes} 赞`;
        } else if (race.phase === 'racing') {
          const pct = Math.min(100, Math.round((race.leaderDist / race.trackMeters) * 100));
          let label = `⚡ ${race.trackMeters}米竞速`;
          if (left <= 0) label = '🏁 首位冲线';
          else if (left <= 50) label = '🏁 终点冲刺';
          else if (left <= 100) label = '🔥 最后100米';
          else if (left <= 200) label = '🔥 最后200米';
          else if (race.leaderDist >= this.config.gameplay.lapMeters) label = '🔔 最后一圈';
          else if (race.leaderDist >= 200) label = '⚡ 首圈过半';
          this.els.lapLabel.textContent = label;
          this.els.progressFill.style.width = `${pct}%`;
          this.els.progressPct.textContent = `${Math.floor(race.leaderDist)}m`;
        } else {
          this.els.lapLabel.textContent = `🏆 颁奖 ${Math.max(1, Math.ceil(race.phaseTimer))}s`;
          this.els.progressFill.style.width = '100%';
          this.els.progressPct.textContent = '完赛';
        }
        return;
      }

      this.els.progressFill.style.width = `${race.likes / race.triggerLikes * 100}%`;
      const waiting = race.likes >= race.triggerLikes;
      this.els.likePrompt.textContent = waiting ? '发「加入」立即发令' : `集满${race.triggerLikes}赞开赛`;
      this.els.progressPct.textContent = waiting ? '赞已满 · 等首人' : `还差 ${race.triggerLikes - race.likes} 赞`;
    }

    _appendLog(text) {
      const now = new Date();
      const time = `${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
      const li = document.createElement('li');
      li.textContent = `[${time}] ${text}`;
      this.els.eventLog.prepend(li);
      while (this.els.eventLog.children.length > 24) {
        this.els.eventLog.removeChild(this.els.eventLog.lastChild);
      }
    }

    _escapeHtml(str) {
      return str.replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      }[ch]));
    }
  }

  LiveApp.UIController = UIController;
})(window);
