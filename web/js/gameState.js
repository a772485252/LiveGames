(function (global) {
  'use strict';

  const LiveApp = (global.LiveApp = global.LiveApp || {});

  class GameState {
    constructor(config, eventBus) {
      this.config = config;
      this.eventBus = eventBus;
      // 跑道结构归状态机统一维护：每条跑道独立成队，切镜头不变
      this.lanes = this._createEmptyLanes();
      this.queue = [];
      this.leaderId = null;
      this.lapProgressFloat = 0;
      this.completedLaps = 0;
      this.lapBannerText = '';
      this.lapBannerTimer = 0;

      // 策略映射表：新增礼物只需在此注册处理器
      this.giftHandlers = {
        heart: (user, count) => this._handleJoinOrCheer(user, count),
        rose: (user, count) => this._handleChangeGender(user, count),
        lollipop: (user, count) => this._handleChangeAvatar(user, count),
        firework: (user, count) => this._handleCutInLine(user, count),
      };

      this.eventBus.on('interaction', (payload) => this.handleInteraction(payload));
    }

    // 外部事件入口边界：做必要校验，内部方法遵守契约直接执行
    handleInteraction(payload) {
      if (!payload || payload.type !== 'gift' || !payload.user || !payload.user.id) {
        return;
      }
      const giftMeta = this.config.gifts[payload.giftId];
      const handler = this.giftHandlers[payload.giftId];
      if (!giftMeta || !handler) return;

      const count = Math.max(1, Number(payload.count) || 1);
      const user = {
        id: String(payload.user.id),
        nickname: String(payload.user.nickname || '热心观众').slice(0, 12),
        avatar: payload.user.avatar || '',
        level: Number(payload.user.level) || 1,
      };

      const logText = handler(user, count, giftMeta);
      this._recalcLeader();

      this.eventBus.emit('state:changed', {
        snapshot: this.getSnapshot(),
        logText,
      });
    }

    _createEmptyLanes() {
      return Array.from({ length: this.config.gameplay.lanes }, () => []);
    }

    // 按行交错扁平化（各道排头在前），供 HUD、模拟面板与跨轮保留复用
    get runners() {
      const list = [];
      const maxLen = Math.max(0, ...this.lanes.map((l) => l.length));
      for (let pos = 0; pos < maxLen; pos++) {
        for (const lane of this.lanes) {
          if (lane[pos]) list.push(lane[pos]);
        }
      }
      return list;
    }

    _runnerCount() {
      let total = 0;
      for (const lane of this.lanes) total += lane.length;
      return total;
    }

    _pickShortestLane() {
      let bestIdx = 0;
      for (let i = 1; i < this.lanes.length; i++) {
        if (this.lanes[i].length < this.lanes[bestIdx].length) {
          bestIdx = i;
        }
      }
      return bestIdx;
    }

    _pickLongestLane() {
      let bestIdx = this.lanes.length - 1;
      for (let i = this.lanes.length - 2; i >= 0; i--) {
        if (this.lanes[i].length > this.lanes[bestIdx].length) {
          bestIdx = i;
        }
      }
      return bestIdx;
    }

    tick(dtSec) {
      // 更新角色倒计时、气泡与高亮，清理到点下场的角色
      const exited = [];
      for (const lane of this.lanes) {
        for (let i = lane.length - 1; i >= 0; i--) {
          const r = lane[i];
          r.remainingSec -= dtSec;
          if (r.bubbleTimer > 0) {
            r.bubbleTimer = Math.max(0, r.bubbleTimer - dtSec);
            if (r.bubbleTimer === 0) r.bubbleText = '';
          }
          if (r.highlightTimer > 0) {
            r.highlightTimer = Math.max(0, r.highlightTimer - dtSec);
          }
          if (r.remainingSec <= 0) {
            lane.splice(i, 1);
            exited.push(r);
          }
        }
      }

      // 有空位时，从排队头部依次补位上场
      const promoted = [];
      while (this._runnerCount() < this.config.gameplay.maxRunners && this.queue.length > 0) {
        const next = this.queue.shift();
        next.bubbleText = '排队补位上场!';
        next.bubbleTimer = 2.6;
        next.highlightTimer = 3.2;
        const laneIdx = this._pickShortestLane();
        this.lanes[laneIdx].push(next);
        promoted.push(next);
      }

      if (exited.length > 0 || promoted.length > 0) {
        this._recalcLeader();
        const exitNames = exited.slice(0, 3).map((r) => r.nickname).join('、');
        const exitSummary = exited.length > 3 ? `${exitNames} 等 ${exited.length} 人` : exitNames;
        let logText = `${exitSummary} 时限已到下场`;
        if (promoted.length > 0) {
          const promoNames = promoted.slice(0, 3).map((r) => r.nickname).join('、');
          const promoSummary = promoted.length > 3 ? `${promoNames} 等 ${promoted.length} 人` : promoNames;
          logText += `，${promoSummary} 从排队补位上场`;
        }
        this.eventBus.emit('state:changed', {
          snapshot: this.getSnapshot(),
          logText,
        });
      }

      if (this.lapBannerTimer > 0) {
        this.lapBannerTimer = Math.max(0, this.lapBannerTimer - dtSec);
        if (this.lapBannerTimer === 0) this.lapBannerText = '';
      }

      // 操场持续绕圈计时（仅视觉/氛围节奏，不重置跑道人员）
      const lapDur = this.config.gameplay.lapDurationSec || 15;
      this.lapProgressFloat += dtSec / lapDur;
      const newCompleted = Math.floor(this.lapProgressFloat);
      if (newCompleted > this.completedLaps) {
        this.completedLaps = newCompleted;
        this.lapBannerText = `🏁 累计跑完第 ${newCompleted} 圈！`;
        this.lapBannerTimer = 2.4;
        this.eventBus.emit('state:changed', {
          snapshot: this.getSnapshot(),
          logText: `操场累计跑完第 ${newCompleted} 圈！`,
        });
      }
    }

    // 调试用：快进指定秒数，方便验证单人到点下场与排队补位
    fastForward(sec) {
      const delta = Math.max(1, Number(sec) || 30);
      this.tick(delta);
    }

    reset() {
      this.lanes = this._createEmptyLanes();
      this.queue = [];
      this.leaderId = null;
      this.lapProgressFloat = 0;
      this.completedLaps = 0;
      this.lapBannerText = '';
      this.lapBannerTimer = 0;
      this.eventBus.emit('state:changed', {
        snapshot: this.getSnapshot(),
        logText: '已重置全场跑操',
      });
    }

    getSnapshot() {
      const runners = this.runners;
      const leader = runners.find((r) => r.id === this.leaderId) || null;
      let nextExitSec = null;
      for (const r of runners) {
        if (nextExitSec === null || r.remainingSec < nextExitSec) {
          nextExitSec = r.remainingSec;
        }
      }
      const lapFrac = this.lapProgressFloat % 1;
      return {
        lanes: this.lanes,
        runners,
        queue: this.queue,
        maxRunners: this.config.gameplay.maxRunners,
        nextExitSec: nextExitSec === null ? null : Math.max(0, Math.ceil(nextExitSec)),
        progressPct: Math.round(lapFrac * 100),
        currentLap: this.completedLaps + 1,
        lapProgressFloat: this.lapProgressFloat,
        lapBannerText: this.lapBannerText,
        lapBannerTimer: this.lapBannerTimer,
        leader,
      };
    }

    _createParticipant(user, initialScore, durationSec) {
      const avatarIndex = Math.floor(Math.random() * this.config.avatars.length);
      return {
        id: user.id,
        nickname: user.nickname,
        level: user.level,
        avatarIndex,
        gender: Math.random() > 0.5 ? 'female' : 'male',
        score: initialScore,
        remainingSec: durationSec || this.config.gameplay.runnerDurationSec,
        lastActiveAt: Date.now(),
        phaseOffset: Math.random() * Math.PI * 2,
        highlightTimer: 3.0,
        bubbleText: '',
        bubbleTimer: 0,
      };
    }

    _findRunnerPos(userId) {
      for (let laneIdx = 0; laneIdx < this.lanes.length; laneIdx++) {
        const pos = this.lanes[laneIdx].findIndex((r) => r.id === userId);
        if (pos >= 0) {
          return { laneIdx, pos, runner: this.lanes[laneIdx][pos] };
        }
      }
      return null;
    }

    _findRunner(userId) {
      const found = this._findRunnerPos(userId);
      return found ? found.runner : null;
    }

    _findInQueue(userId) {
      return this.queue.findIndex((q) => q.id === userId);
    }

    _ensureJoined(user, scoreDelta, bubbleText, durationSec) {
      const existing = this._findRunnerPos(user.id);
      if (existing) {
        const r = existing.runner;
        r.score += scoreDelta;
        r.lastActiveAt = Date.now();
        r.highlightTimer = 3.2;
        if (bubbleText) {
          r.bubbleText = bubbleText;
          r.bubbleTimer = 2.4;
        }
        return { participant: r, location: 'runner', laneIdx: existing.laneIdx };
      }

      const qIdx = this._findInQueue(user.id);
      if (qIdx >= 0) {
        this.queue[qIdx].score += scoreDelta;
        this.queue[qIdx].lastActiveAt = Date.now();
        this.queue[qIdx].highlightTimer = 3.2;
        return { participant: this.queue[qIdx], location: 'queue' };
      }

      const fresh = this._createParticipant(user, scoreDelta, durationSec);
      fresh.bubbleText = bubbleText || '加入跑操!';
      fresh.bubbleTimer = 2.4;
      fresh.highlightTimer = 3.2;

      if (this._runnerCount() < this.config.gameplay.maxRunners) {
        const laneIdx = this._pickShortestLane();
        this.lanes[laneIdx].push(fresh);
        return { participant: fresh, location: 'runner', laneIdx };
      }

      this.queue.push(fresh);
      return { participant: fresh, location: 'queue' };
    }

    _handleJoinOrCheer(user, count) {
      const score = this.config.gifts.heart.score * count;
      const addSec = this.config.gameplay.heartDurationSec * count;
      const already = this._findRunner(user.id);
      if (already) {
        already.score += score;
        already.remainingSec += addSec;
        already.lastActiveAt = Date.now();
        already.highlightTimer = 3.2;
        already.bubbleText = `+${addSec}秒!`;
        already.bubbleTimer = 2.4;
        return `${user.nickname} 送出小心心×${count}，续时 +${addSec}秒（剩余 ${Math.ceil(already.remainingSec)}秒）`;
      }
      const qIdx = this._findInQueue(user.id);
      if (qIdx >= 0) {
        const queued = this.queue[qIdx];
        queued.score += score;
        queued.remainingSec += addSec;
        queued.lastActiveAt = Date.now();
        queued.highlightTimer = 3.2;
        return `${user.nickname} 送出小心心×${count}（排队中），上场时长累计 ${Math.ceil(queued.remainingSec)}秒`;
      }
      const { location, laneIdx } = this._ensureJoined(user, score, `上场${addSec}秒!`, addSec);
      return location === 'runner'
        ? `${user.nickname} 送出小心心，加入第 ${laneIdx + 1} 队（${addSec}秒）`
        : `${user.nickname} 送出小心心，已加入排队（上场 ${addSec}秒）`;
    }

    _handleChangeGender(user, count) {
      const score = this.config.gifts.rose.score * count;
      const { participant, location } = this._ensureJoined(user, score, '');
      participant.gender = participant.gender === 'female' ? 'male' : 'female';
      const genderText = participant.gender === 'female' ? '女生装扮🎀' : '男生装扮🧢';
      participant.highlightTimer = 3.2;
      participant.bubbleText = genderText;
      participant.bubbleTimer = 2.6;
      const where = location === 'queue' ? '（排队中）' : '';
      return `${user.nickname} 送出玫瑰，切换为${genderText}${where}`;
    }

    _handleChangeAvatar(user, count) {
      const score = this.config.gifts.lollipop.score * count;
      const { participant, location } = this._ensureJoined(user, score, '');
      participant.avatarIndex = (participant.avatarIndex + 1) % this.config.avatars.length;
      const avatarName = this.config.avatars[participant.avatarIndex].name;
      participant.highlightTimer = 3.2;
      participant.bubbleText = `变身${avatarName}!`;
      participant.bubbleTimer = 2.6;
      const where = location === 'queue' ? '（排队中）' : '';
      return `${user.nickname} 送出棒棒糖，换形象为「${avatarName}」${where}`;
    }

    _handleCutInLine(user, count) {
      const score = this.config.gifts.firework.score * count;
      const found = this._findRunnerPos(user.id);

      // 已在跑道：只在本跑道内和紧挨着的前一个人互换，最多插到本队第 1 位
      if (found) {
        const { laneIdx, pos, runner } = found;
        const lane = this.lanes[laneIdx];
        runner.score += score;
        runner.lastActiveAt = Date.now();
        runner.highlightTimer = 3.2;

        if (pos === 0) {
          runner.bubbleText = '已经是本队排头啦!';
          runner.bubbleTimer = 2.4;
          return `${user.nickname} 送出礼花，稳坐第 ${laneIdx + 1} 队排头第 1 位`;
        }

        const prev = lane[pos - 1];
        lane[pos - 1] = runner;
        lane[pos] = prev;
        runner.bubbleText = `超车${prev.nickname}!`;
        runner.bubbleTimer = 2.6;
        return `${user.nickname} 送出礼花，在第 ${laneIdx + 1} 队插了 ${prev.nickname} 的队（第 ${pos} 位）`;
      }

      // 在「下一场排队」中：和排队前一人互换；已是第 1 名则顶替跑道末尾一人上场
      const qIdx = this._findInQueue(user.id);
      if (qIdx >= 0) {
        const queued = this.queue[qIdx];
        queued.score += score;
        queued.lastActiveAt = Date.now();
        queued.highlightTimer = 3.2;

        if (qIdx > 0) {
          const prev = this.queue[qIdx - 1];
          this.queue[qIdx - 1] = queued;
          this.queue[qIdx] = prev;
          return `${user.nickname} 送出礼花，排队插了 ${prev.nickname} 的队（第 ${qIdx} 名）`;
        }

        this.queue.shift();
        queued.bubbleText = '插队杀上跑道!';
        queued.bubbleTimer = 2.6;

        if (this._runnerCount() >= this.config.gameplay.maxRunners) {
          const laneIdx = this._pickLongestLane();
          const lastRunner = this.lanes[laneIdx].pop();
          this.queue.unshift(lastRunner);
          this.lanes[laneIdx].push(queued);
          return `${user.nickname} 送出礼花，顶替 ${lastRunner.nickname} 杀上第 ${laneIdx + 1} 队！`;
        }

        const laneIdx = this._pickShortestLane();
        this.lanes[laneIdx].push(queued);
        return `${user.nickname} 送出礼花，顺利上场第 ${laneIdx + 1} 队！`;
      }

      // 未在场的新观众直接送礼花：先加入最短跑道（或排队），若本队前面有人则立刻插前 1 人
      const { participant, location, laneIdx } = this._ensureJoined(user, score, '插队报到!');
      participant.highlightTimer = 3.2;
      if (location === 'runner') {
        const lane = this.lanes[laneIdx];
        if (lane.length >= 2) {
          const last = lane.length - 1;
          const prev = lane[last - 1];
          lane[last - 1] = participant;
          lane[last] = prev;
          return `${user.nickname} 送出礼花加入第 ${laneIdx + 1} 队，并插了 ${prev.nickname} 的队`;
        }
        return `${user.nickname} 送出礼花，加入第 ${laneIdx + 1} 队！`;
      }
      if (location === 'queue' && this.queue.length >= 2) {
        const last = this.queue.length - 1;
        const prev = this.queue[last - 1];
        this.queue[last - 1] = participant;
        this.queue[last] = prev;
        return `${user.nickname} 送出礼花排队，并插了 ${prev.nickname} 的队`;
      }
      return `${user.nickname} 送出礼花，加入跑操！`;
    }

    _recalcLeader() {
      const runners = this.runners;
      if (runners.length === 0) {
        this.leaderId = null;
        return;
      }
      // 同分时保持现任领队不变，只有总分严格超越才更换领队
      let best = runners.find((r) => r.id === this.leaderId) || runners[0];
      for (const r of runners) {
        if (r.score > best.score) {
          best = r;
        }
      }
      this.leaderId = best.id;
    }
  }

  LiveApp.GameState = GameState;
})(window);
