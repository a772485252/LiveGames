(function (global) {
  'use strict';

  const LiveApp = (global.LiveApp = global.LiveApp || {});

  class UIController {
    constructor(config, eventBus, getSnapshot) {
      this.config = config;
      this.eventBus = eventBus;
      this.getSnapshot = getSnapshot;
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
        giftLegend: document.getElementById('giftLegend'),
        leaderAvatar: document.getElementById('leaderAvatar'),
        leaderName: document.getElementById('leaderName'),
        queueCount: document.getElementById('queueCount'),
        queueList: document.getElementById('queueList'),
        simUserInput: document.getElementById('simUserInput'),
        btnPickNew: document.getElementById('btnPickNew'),
        simGiftButtons: document.getElementById('simGiftButtons'),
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

      this._buildGiftPanels(false);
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

    _buildGiftPanels(racing) {
      this.showingRaceGifts = racing;
      const race = this.config.race;
      this.els.giftLegend.classList.toggle('racing', racing);
      const gifts = Object.values(this.config.gifts);
      const icon = g => g.wandColor
        ? `<svg viewBox="0 0 32 32" width="1em" height="1em" aria-hidden="true" stroke="#60402f" stroke-width="1.6" stroke-linejoin="round">
            <path d="M4 26L17 13l3 3L7 29z" fill="#ffd697"/>
            <path d="M17 2l5 5 7-1-3 7 3 6-7-1-5 5-1-7-7-3 7-4z" fill="${g.wandColor}"/>
            <path d="M6 5v6M3 8h6M25 23v6M22 26h6" stroke="${g.wandColor}" stroke-linecap="round" stroke-width="2.5"/>
          </svg>`
        : g.icon;
      this.els.giftLegend.innerHTML = racing
        ? `<span>免费 ×${race.freeMultiplier}</span><span>发「加油」+${race.cheerDurationSec}秒（冷却${race.cheerCooldownSec}秒） · 每${race.likesPerBoost}赞 +${race.likeDurationSec}秒</span>
           <span>礼物 ×${race.giftMultiplier}</span><span>仙女棒（全色）+${race.giftDurationSec.heart}秒 · 能力药丸 +${race.giftDurationSec.sunglasses}秒</span>`
        : `<span>每件<br>+${this.config.gameplay.giftDurationSec}秒</span>` + gifts
        .map(
          (g) =>
            `<span class="legend-item"><span class="legend-icon">${icon(g)}</span>${g.name}<strong>${g.actionLabel}</strong></span>`
        )
        .join('');

      this.els.simGiftButtons.innerHTML = gifts
        .map(
          (g, idx) => `
          <button class="btn btn-gift${idx === gifts.length - 1 && gifts.length % 2 === 1 ? ' btn-wide' : ''}" data-gift="${g.id}">
            <span class="gift-emoji">${icon(g)}</span>
            <span>${g.name}</span>
            <span class="gift-desc">${racing ? `×${race.giftMultiplier} 加速${race.giftDurationSec[g.id]}秒` : g.actionLabel}</span>
          </button>`
        )
        .join('');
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

      this.els.btnToggleSfx.addEventListener('click', () => {
        const sound = LiveApp.sound;
        if (!sound) return;
        const on = sound.setEnabled(!sound.enabled);
        this.els.btnToggleSfx.textContent = on ? '🔊 音效：开' : '🔇 音效：关';
        if (!on) this.els.btnToggleBgm.textContent = '🥁 跑操节拍：关';
        if (on) sound.play('join');
      });

      this.els.btnToggleBgm.addEventListener('click', () => {
        const sound = LiveApp.sound;
        if (!sound) return;
        const on = sound.setBgmEnabled(!sound.bgmEnabled);
        this.els.btnToggleBgm.textContent = on ? '🥁 跑操节拍：开' : '🥁 跑操节拍：关';
        if (on) this.els.btnToggleSfx.textContent = '🔊 音效：开';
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
        const isHidden = this.els.simPanel.classList.toggle('hidden');
        this.els.app.classList.toggle('clean-mode', isHidden);
        this.els.btnShowPanel.classList.toggle('hidden', !isHidden);
      };

      this.els.btnHidePanel.addEventListener('click', toggleCleanMode);
      this.els.btnShowPanel.addEventListener('click', toggleCleanMode);

      document.addEventListener('keydown', (e) => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
        if (e.key === 'h' || e.key === 'H') toggleCleanMode();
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

      // 只要昵称框有名字，所有礼物（含仙女棒续时）都作用于该观众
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

      // 昵称框留空时：点仙女棒生成新人加入；点其他礼物随机挑一位老观众
      if (giftId === 'heart' || pool.length === 0) {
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
        this.emitGift('heart', user);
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
      if (racing !== this.showingRaceGifts) this._buildGiftPanels(racing);
      const trackFull = snapshot.runners.length >= snapshot.maxRunners;
      this.els.btnAddBatch.disabled = trackFull;
      this.els.btnFillQueue.disabled = trackFull && snapshot.queue.length >= 6;
      this.els.runnerCount.textContent = racing
        ? snapshot.race.rankings.length
        : `${snapshot.runners.length}/${snapshot.maxRunners}`;
      this.syncTiming(snapshot);

      if (snapshot.leader) {
        const av = this.config.avatars[snapshot.leader.avatarIndex] || this.config.avatars[0];
        this.els.leaderAvatar.textContent = av.emoji;
        this.els.leaderName.textContent = snapshot.leader.nickname;
      } else {
        this.els.leaderAvatar.textContent = this.config.avatars[0].emoji;
        this.els.leaderName.textContent = '虚位以待';
      }

      this.els.queueCount.textContent = String(snapshot.queue.length);
      const visible = snapshot.queue.slice(0, this.config.gameplay.maxVisibleQueue);
      if (visible.length === 0) {
        this.els.queueList.innerHTML = '<li class="queue-empty">暂无排队，送任意礼物加入</li>';
      } else {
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

    syncTiming(snapshot) {
      const race = snapshot.race;
      this.els.likePrompt.hidden = race.phase !== 'idle';
      this.els.lapLabel.hidden = race.phase === 'idle';
      if (race.phase !== 'idle') {
        if (race.phase === 'countdown') {
          this.els.lapLabel.textContent = `🏁 发令 ${Math.max(1, Math.ceil(race.phaseTimer))}s`;
          this.els.progressFill.style.width = '100%';
          this.els.progressPct.textContent = `已满 ${race.triggerLikes} 赞`;
        } else if (race.phase === 'racing') {
          const pct = Math.min(100, Math.round((race.leaderDist / race.trackMeters) * 100));
          this.els.lapLabel.textContent = `⚡ ${race.trackMeters}米竞速`;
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
      this.els.progressPct.textContent = `还差 ${race.triggerLikes - race.likes} 赞`;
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
