(function (global) {
  'use strict';

  const LiveApp = (global.LiveApp = global.LiveApp || {});

  class GameState {
    constructor(config, eventBus) {
      this.config = config;
      this.eventBus = eventBus;
      this.lastTickMs = performance.now();
      // 跑道结构归状态机统一维护：1 名独立领跑 + 4 条跑道，切镜头不变
      this.leader = null;
      this.lanes = this._createEmptyLanes();
      this.queue = [];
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
        sunglasses: (user, count) => this._handleTakeLead(user, count),
      };

      this.eventBus.on('interaction', (payload) => this.handleInteraction(payload));
    }

    // 外部事件入口边界：做必要校验，内部方法遵守契约直接执行
    handleInteraction(payload) {
      if (!payload || !payload.user || !payload.user.id) {
        return;
      }
      const user = {
        id: String(payload.user.id),
        nickname: String(payload.user.nickname || '热心观众').slice(0, 12),
        avatar: payload.user.avatar || '',
        level: Number(payload.user.level) || 1,
      };

      if (payload.type === 'comment') {
        const content = String(payload.content || '').trim();
        if (!content) return;
        this.advanceClock();
        const logText = this._handleComment(user, content);
        if (logText) {
          this.eventBus.emit('state:changed', {
            snapshot: this.getSnapshot(),
            logText,
          });
        }
        return;
      }

      if (payload.type !== 'gift') return;
      const giftMeta = this.config.gifts[payload.giftId];
      const handler = this.giftHandlers[payload.giftId];
      if (!giftMeta || !handler) return;

      const count = Math.max(1, Number(payload.count) || 1);

      // 先结算送礼前的时间，避免恢复页面后把后台时长扣到新观众身上。
      this.advanceClock();
      const logText = handler(user, count, giftMeta);
      const giftSfx = {
        heart: 'join',
        rose: 'transform',
        lollipop: 'transform',
        firework: 'firework',
        sunglasses: 'leader',
      };
      this.eventBus.emit('sfx', { kind: giftSfx[payload.giftId] || 'join' });

      this.eventBus.emit('state:changed', {
        snapshot: this.getSnapshot(),
        logText,
      });
    }

    _createEmptyLanes() {
      return Array.from({ length: this.config.gameplay.lanes }, () => []);
    }

    // 领跑在前，其余按行交错扁平化，供 HUD 与模拟面板复用
    get runners() {
      const list = this.leader ? [this.leader] : [];
      const maxLen = Math.max(0, ...this.lanes.map((l) => l.length));
      for (let pos = 0; pos < maxLen; pos++) {
        for (const lane of this.lanes) {
          if (lane[pos]) list.push(lane[pos]);
        }
      }
      return list;
    }

    _runnerCount() {
      let total = this.leader ? 1 : 0;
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

    advanceClock() {
      const now = performance.now();
      const elapsed = (now - this.lastTickMs) / 1000;
      this.lastTickMs = now;
      if (elapsed > 0) this.tick(elapsed);
    }

    tick(dtSec) {
      // 跨过下场时刻时，补位者只消耗上场后的时间。无排队时一次结算。
      let remaining = dtSec;
      while (remaining > 0) {
        let step = remaining;
        if (this.queue.length || this.leader) {
          if (this.leader) step = Math.min(step, this.leader.remainingSec);
          for (const lane of this.lanes) {
            for (const r of lane) step = Math.min(step, r.remainingSec);
          }
        }
        if (step <= 0) break;
        this._advanceRunners(step);
        remaining -= step;
      }

      const lapDur = this.config.gameplay.lapDurationSec;
      const lapsPerRound = this.config.gameplay.lapsPerRound || 5;
      this.lapProgressFloat += dtSec / lapDur;
      const newCompleted = Math.floor(this.lapProgressFloat);
      if (newCompleted > this.completedLaps) {
        this.completedLaps = newCompleted;
        this.lapBannerTimer = Math.max(0, 2.8 - (this.lapProgressFloat % 1) * lapDur);
        const mod = newCompleted % lapsPerRound;
        let logText = '';
        if (mod === 0) {
          this.lapBannerText = this.lapBannerTimer > 0 ? `🎉 完成本轮 ${lapsPerRound} 圈！下一轮继续冲！` : '';
          logText = `全员完成本轮 ${lapsPerRound} 圈（累计 ${newCompleted} 圈）！`;
          this.eventBus.emit('sfx', { kind: 'whistle', variant: 'round' });
        } else if (mod === lapsPerRound - 1) {
          this.lapBannerText = this.lapBannerTimer > 0 ? `🔥 第 ${lapsPerRound}/${lapsPerRound} 圈 · 最后一圈冲刺！` : '';
          logText = `进入本轮最后一圈（第 ${lapsPerRound}/${lapsPerRound} 圈），全员冲刺！`;
          this.eventBus.emit('sfx', { kind: 'whistle', variant: 'sprint' });
        } else {
          this.lapBannerText = this.lapBannerTimer > 0 ? `🏁 本轮第 ${mod}/${lapsPerRound} 圈完成！` : '';
          logText = `本轮第 ${mod}/${lapsPerRound} 圈完成（累计 ${newCompleted} 圈）`;
        }
        this.eventBus.emit('state:changed', {
          snapshot: this.getSnapshot(),
          logText,
        });
      } else if (this.lapBannerTimer > 0) {
        this.lapBannerTimer = Math.max(0, this.lapBannerTimer - dtSec);
        if (this.lapBannerTimer === 0) this.lapBannerText = '';
      }
    }

    _tickParticipant(r, dtSec) {
      r.remainingSec -= dtSec;
      if (r.bubbleTimer > 0) {
        r.bubbleTimer = Math.max(0, r.bubbleTimer - dtSec);
        if (r.bubbleTimer === 0) r.bubbleText = '';
      }
      if (r.highlightTimer > 0) {
        r.highlightTimer = Math.max(0, r.highlightTimer - dtSec);
      }
      if (r.jumpTimer > 0) {
        r.jumpTimer = Math.max(0, r.jumpTimer - dtSec);
      }
    }

    _promoteNextLeader() {
      // 领跑空缺时，优先从跑道排头顺位补上，再看排队
      for (const lane of this.lanes) {
        if (lane.length > 0) {
          this.leader = lane.shift();
          this._feedback(this.leader, '顺位接任领跑!');
          return this.leader;
        }
      }
      if (this.queue.length > 0) {
        this.leader = this.queue.shift();
        this._feedback(this.leader, '排队接任领跑!');
        return this.leader;
      }
      return null;
    }

    _advanceRunners(dtSec) {
      // 更新角色倒计时、气泡与高亮，清理到点下场的角色
      const exited = [];
      if (this.leader) {
        this._tickParticipant(this.leader, dtSec);
        if (this.leader.remainingSec <= 0) {
          exited.push(this.leader);
          this.leader = null;
        }
      }
      for (const lane of this.lanes) {
        for (let i = lane.length - 1; i >= 0; i--) {
          const r = lane[i];
          this._tickParticipant(r, dtSec);
          if (r.remainingSec <= 0) {
            lane.splice(i, 1);
            exited.push(r);
          }
        }
      }

      if (!this.leader) {
        this._promoteNextLeader();
      }

      // 有空位时，从排队头部依次补位上场
      const promoted = [];
      while (this.queue.length > 0 && this._runnerCount() < this.config.gameplay.maxRunners) {
        const next = this.queue.shift();
        this._feedback(next, '排队补位上场!');
        const laneIdx = this._pickShortestLane();
        this.lanes[laneIdx].push(next);
        promoted.push(next);
      }

      if (exited.length > 0 || promoted.length > 0) {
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
    }

    // 调试用：快进指定秒数，方便验证单人到点下场与排队补位
    fastForward(sec) {
      this.advanceClock();
      const delta = Math.max(1, Number(sec) || 30);
      this.tick(delta);
    }

    reset() {
      this.lastTickMs = performance.now();
      this.leader = null;
      this.lanes = this._createEmptyLanes();
      this.queue = [];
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
      let nextExitSec = null;
      for (const r of runners) {
        if (nextExitSec === null || r.remainingSec < nextExitSec) {
          nextExitSec = r.remainingSec;
        }
      }
      const lapFrac = this.lapProgressFloat % 1;
      const lapsPerRound = this.config.gameplay.lapsPerRound || 5;
      const lapInRound = (this.completedLaps % lapsPerRound) + 1;
      return {
        lanes: this.lanes,
        runners,
        queue: this.queue,
        maxRunners: this.config.gameplay.maxRunners,
        nextExitSec: nextExitSec === null ? null : Math.max(0, Math.ceil(nextExitSec)),
        progressPct: Math.round(lapFrac * 100),
        currentLap: this.completedLaps + 1,
        lapInRound,
        lapsPerRound,
        isFinalLap: lapInRound === lapsPerRound,
        lapProgressFloat: this.lapProgressFloat,
        lapBannerText: this.lapBannerText,
        lapBannerTimer: this.lapBannerTimer,
        leader: this.leader,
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
        highlightTimer: 0,
        jumpTimer: 0,
        bubbleGift: null,
        bubbleText: '',
        bubbleTimer: 0,
      };
    }

    _findRunnerPos(userId) {
      if (this.leader && this.leader.id === userId) {
        return { laneIdx: -1, pos: -1, runner: this.leader, isLeader: true };
      }
      for (let laneIdx = 0; laneIdx < this.lanes.length; laneIdx++) {
        const pos = this.lanes[laneIdx].findIndex((r) => r.id === userId);
        if (pos >= 0) {
          return { laneIdx, pos, runner: this.lanes[laneIdx][pos], isLeader: false };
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

    _feedback(r, text, gift = null) {
      r.highlightTimer = 3.2;
      r.bubbleTimer = this.config.gameplay.bubbleDurationSec;
      r.bubbleText = text;
      r.bubbleGift = gift;
    }

    _ensureJoined(user, scoreDelta, durationSec) {
      const existing = this._findRunnerPos(user.id);
      if (existing) {
        const r = existing.runner;
        r.score += scoreDelta;
        r.lastActiveAt = Date.now();
        return {
          participant: r,
          location: existing.isLeader ? 'leader' : 'runner',
          laneIdx: existing.laneIdx,
        };
      }

      const qIdx = this._findInQueue(user.id);
      if (qIdx >= 0) {
        this.queue[qIdx].score += scoreDelta;
        this.queue[qIdx].lastActiveAt = Date.now();
        return { participant: this.queue[qIdx], location: 'queue' };
      }

      const fresh = this._createParticipant(user, scoreDelta, durationSec);

      // 首位入场者默认担任领跑
      if (!this.leader) {
        this.leader = fresh;
        return { participant: fresh, location: 'leader', laneIdx: -1 };
      }

      if (this._runnerCount() < this.config.gameplay.maxRunners) {
        const laneIdx = this._pickShortestLane();
        this.lanes[laneIdx].push(fresh);
        return { participant: fresh, location: 'runner', laneIdx };
      }

      this.queue.push(fresh);
      return { participant: fresh, location: 'queue' };
    }

    _handleComment(user, content) {
      // 免费弹幕口令：「找我」定位高亮；「跳/加油」原地起跳（未上场观众也能随机触发一只小动物跳起来）
      if (content.includes('找我')) {
        const runner = this._findRunner(user.id);
        if (runner) {
          runner.lastActiveAt = Date.now();
          this._feedback(runner, '我在这里!');
          runner.highlightTimer = 4.5;
          runner.jumpTimer = 0.75;
          this.eventBus.emit('sfx', { kind: 'find' });
          return `${user.nickname} 发「找我」点亮了自己的小动物`;
        }
        const qIdx = this._findInQueue(user.id);
        if (qIdx >= 0) {
          return `${user.nickname} 发「找我」（当前排队第 ${qIdx + 1} 位）`;
        }
        return `${user.nickname} 发「找我」（尚未上场，送小心心即可加入）`;
      }

      if (content.includes('跳') || content.includes('加油')) {
        const self = this._findRunner(user.id);
        const target = self || (this.runners.length > 0
          ? this.runners[Math.floor(Math.random() * this.runners.length)]
          : null);
        if (!target) return '';
        target.lastActiveAt = Date.now();
        target.jumpTimer = 0.75;
        this._feedback(target, content.includes('加油') ? '一起冲呀!' : '跳起来咯!');
        this.eventBus.emit('sfx', { kind: 'jump' });
        return self
          ? `${user.nickname} 发「${content}」开心跳了起来`
          : `${user.nickname} 发「${content}」，${target.nickname} 响应跳了起来`;
      }

      return '';
    }

    _handleJoinOrCheer(user, count) {
      const score = this.config.gifts.heart.score * count;
      const addSec = this.config.gameplay.heartDurationSec * count;
      const already = this._findRunner(user.id);
      if (already) {
        already.score += score;
        already.remainingSec += addSec;
        already.lastActiveAt = Date.now();
        this._feedback(already, `+${addSec}秒!`, 'heart');
        return `${user.nickname} 送出小心心×${count}，续时 +${addSec}秒（剩余 ${Math.ceil(already.remainingSec)}秒）`;
      }
      const qIdx = this._findInQueue(user.id);
      if (qIdx >= 0) {
        const queued = this.queue[qIdx];
        queued.score += score;
        queued.remainingSec += addSec;
        queued.lastActiveAt = Date.now();
        return `${user.nickname} 送出小心心×${count}（排队中），上场时长累计 ${Math.ceil(queued.remainingSec)}秒`;
      }
      const { participant, location, laneIdx } = this._ensureJoined(user, score, addSec);
      this._feedback(participant, location === 'leader' ? `首任领跑${addSec}秒!` : `上场${addSec}秒!`, 'heart');
      if (location === 'leader') {
        return `${user.nickname} 送出小心心，成为领跑（${addSec}秒）`;
      }
      return location === 'runner'
        ? `${user.nickname} 送出小心心，加入第 ${laneIdx + 1} 队（${addSec}秒）`
        : `${user.nickname} 送出小心心，已加入排队（上场 ${addSec}秒）`;
    }

    _handleChangeGender(user, count) {
      const score = this.config.gifts.rose.score * count;
      const { participant, location } = this._ensureJoined(user, score);
      participant.gender = participant.gender === 'female' ? 'male' : 'female';
      const genderText = participant.gender === 'female' ? '女生装扮🎀' : '男生装扮🧢';
      this._feedback(participant, genderText, 'rose');
      const where = location === 'queue' ? '（排队中）' : '';
      return `${user.nickname} 送出玫瑰，切换为${genderText}${where}`;
    }

    _handleChangeAvatar(user, count) {
      const score = this.config.gifts.lollipop.score * count;
      const { participant, location } = this._ensureJoined(user, score);
      participant.avatarIndex = (participant.avatarIndex + 1) % this.config.avatars.length;
      const avatarName = this.config.avatars[participant.avatarIndex].name;
      this._feedback(participant, `变身${avatarName}!`, 'lollipop');
      const where = location === 'queue' ? '（排队中）' : '';
      return `${user.nickname} 送出棒棒糖，换形象为「${avatarName}」${where}`;
    }

    _handleCutInLine(user, count) {
      const score = this.config.gifts.firework.score * count;
      const found = this._findRunnerPos(user.id);

      // 已在跑道或领跑位
      if (found) {
        const { laneIdx, pos, runner, isLeader } = found;
        runner.score += score;
        runner.lastActiveAt = Date.now();

        if (isLeader) {
          this._feedback(runner, '我已经是领跑啦!');
          return `${user.nickname} 送出礼花，稳居最前方领跑位`;
        }

        const lane = this.lanes[laneIdx];
        if (pos === 0) {
          this._feedback(runner, '已经是本队排头啦!');
          return `${user.nickname} 送出礼花，稳坐第 ${laneIdx + 1} 队排头第 1 位`;
        }

        const prev = lane[pos - 1];
        lane[pos - 1] = runner;
        lane[pos] = prev;
        this._feedback(runner, `超车${prev.nickname}!`, 'firework');
        return `${user.nickname} 送出礼花，在第 ${laneIdx + 1} 队插了 ${prev.nickname} 的队（第 ${pos} 位）`;
      }

      // 在「排队等候」中：和排队前一人互换；已是第 1 名则顶替跑道末尾一人上场
      const qIdx = this._findInQueue(user.id);
      if (qIdx >= 0) {
        const queued = this.queue[qIdx];
        queued.score += score;
        queued.lastActiveAt = Date.now();

        if (qIdx > 0) {
          const prev = this.queue[qIdx - 1];
          this.queue[qIdx - 1] = queued;
          this.queue[qIdx] = prev;
          return `${user.nickname} 送出礼花，排队插了 ${prev.nickname} 的队（第 ${qIdx} 名）`;
        }

        this.queue.shift();
        this._feedback(queued, '插队上场!', 'firework');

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
      const { participant, location, laneIdx } = this._ensureJoined(user, score);
      if (location === 'leader') {
        this._feedback(participant, '首任领跑!', 'firework');
        return `${user.nickname} 送出礼花，成为领跑！`;
      }
      if (location === 'runner') {
        const lane = this.lanes[laneIdx];
        if (lane.length >= 2) {
          const last = lane.length - 1;
          const prev = lane[last - 1];
          lane[last - 1] = participant;
          lane[last] = prev;
          this._feedback(participant, '插队报到!', 'firework');
          return `${user.nickname} 送出礼花加入第 ${laneIdx + 1} 队，并插了 ${prev.nickname} 的队`;
        }
        this._feedback(participant, '加入跑操!');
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

    // 墨镜：直接替换当前领跑站上最前方领跑位，原领跑退回跑道排头继续跑
    _handleTakeLead(user, count) {
      const score = this.config.gifts.sunglasses.score * count;
      const found = this._findRunnerPos(user.id);

      if (found && found.isLeader) {
        found.runner.score += score;
        found.runner.lastActiveAt = Date.now();
        this._feedback(found.runner, '稳坐领跑位!', 'sunglasses');
        return `${user.nickname} 送出墨镜，继续稳坐领跑位！`;
      }

      if (found) {
        const challenger = this.lanes[found.laneIdx].splice(found.pos, 1)[0];
        challenger.score += score;
        challenger.lastActiveAt = Date.now();
        const oldLeader = this.leader;
        if (oldLeader) {
          this.lanes[found.laneIdx].unshift(oldLeader);
        }
        this.leader = challenger;
        this._feedback(challenger, '接管领跑!', 'sunglasses');
        return oldLeader
          ? `${user.nickname} 送出墨镜，替换 ${oldLeader.nickname} 成为新领跑！`
          : `${user.nickname} 送出墨镜，站上领跑位！`;
      }

      let challenger;
      const qIdx = this._findInQueue(user.id);
      if (qIdx >= 0) {
        challenger = this.queue.splice(qIdx, 1)[0];
        challenger.score += score;
        challenger.lastActiveAt = Date.now();
      } else {
        challenger = this._createParticipant(user, score);
      }

      const oldLeader = this.leader;
      this.leader = challenger;
      if (oldLeader) {
        const laneIdx = this._pickShortestLane();
        this.lanes[laneIdx].unshift(oldLeader);
        // 若超过满员上限，把最长跑道末尾一人退回排队首位
        if (this._runnerCount() > this.config.gameplay.maxRunners) {
          const dropLane = this._pickLongestLane();
          const dropped = this.lanes[dropLane].pop();
          if (dropped) this.queue.unshift(dropped);
        }
      }
      this._feedback(challenger, '空降领跑!', 'sunglasses');
      return oldLeader
        ? `${user.nickname} 送出墨镜，空降替换 ${oldLeader.nickname} 成为新领跑！`
        : `${user.nickname} 送出墨镜，成为领跑！`;
    }
  }

  LiveApp.GameState = GameState;
})(window);
