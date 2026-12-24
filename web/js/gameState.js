(function (global) {
  'use strict';

  const LiveApp = (global.LiveApp = global.LiveApp || {});

  class GameState {
    constructor(config, eventBus) {
      this.config = config;
      this.eventBus = eventBus;
      this._clearState();

      // 礼物效果在此注册，分值与音效由 config.js 管理。
      this.giftHandlers = {
        heart: gift => this._handleJoinOrCheer(gift),
        rose: gift => this._handleChangeOutfit(gift),
        lollipop: gift => this._handleChangeAvatar(gift),
        pinwheel: gift => this._handleChangeVehicle(gift),
        firework: gift => this._handleCutInLine(gift),
        sunglasses: gift => this._handleTakeLead(gift),
      };

      this.eventBus.on('sim:fast-forward', () => this.fastForward(30));
      this.eventBus.on('sim:reset', () => this.reset());
      this.eventBus.on('interaction', (payload) => this.handleInteraction(payload));
    }

    // 外部事件入口边界：做必要校验，内部方法遵守契约直接执行
    handleInteraction(payload) {
      const id = payload?.user?.id;
      if (typeof id !== 'string' && !Number.isSafeInteger(id)) return;
      if (!String(id).trim()) return;
      const { nickname, level } = payload.user;
      const user = {
        id: String(id),
        nickname: typeof nickname === 'string' && nickname ? nickname.slice(0, 12) : '热心观众',
        level: Number.isSafeInteger(level) && level > 0 ? level : 1,
      };

      if (payload.type === 'like') {
        const count = payload.count;
        if (!Number.isSafeInteger(count) || count < 1) return;
        this.advanceClock();
        const logText = this._handleLike(user, count);
        if (logText) this._notifyChange(logText);
        return;
      }

      if (payload.type === 'comment') {
        if (typeof payload.content !== 'string') return;
        const content = payload.content.trim();
        if (!content) return;
        this.advanceClock();
        const logText = this._handleComment(user, content);
        if (logText) this._notifyChange(logText);
        return;
      }

      if (payload.type !== 'gift') return;
      const { giftId, count = 1 } = payload;
      if (typeof giftId !== 'string' || !Object.hasOwn(this.giftHandlers, giftId)) return;
      if (!Number.isSafeInteger(count) || count < 1) return;

      // 先结算送礼前的时间，避免恢复页面后把后台时长扣到新观众身上。
      this.advanceClock();
      const found = this._findRunnerPos(user.id);
      const qIdx = found ? -1 : this._findInQueue(user.id);
      const participant = found?.runner ?? this.queue[qIdx] ?? this._createParticipant(user);
      const addSec = this.config.gameplay.giftDurationSec * count;
      participant.remainingSec += addSec;
      participant.lastActiveAt = Date.now();

      if (this.phase === 'racing') {
        const logText = this._handleRaceGift({ user, participant, giftId, count, addSec, found, qIdx });
        this._runnerList = null;
        this.eventBus.emit('sfx', { kind: this.config.gifts[giftId].sfx });
        this._notifyChange(`${logText}（+${addSec}秒）`);
        return;
      }

      // 能力药丸直接接管领跑位，无需先排队。
      const joined = !found && qIdx < 0 && giftId !== 'sunglasses'
        ? this._joinNew(participant) : null;
      const logText = this.giftHandlers[giftId]({ user, participant, count, addSec, found, qIdx, joined });
      this._runnerList = null;
      this.eventBus.emit('sfx', { kind: this.config.gifts[giftId].sfx });
      this._notifyChange(`${logText}（+${addSec}秒）`);
    }

    _notifyChange(logText) {
      this.eventBus.emit('state:changed', { logText });
    }

    // 领跑在前，其余按行交错扁平化，供 HUD 与模拟面板复用
    get runners() {
      // 缓存排位顺序，计时通过角色引用实时更新。送礼、下场和重置时失效。
      if (this._runnerList) return this._runnerList;
      const list = this.leader ? [this.leader] : [];
      const maxLen = Math.max(0, ...this.lanes.map((l) => l.length));
      for (let pos = 0; pos < maxLen; pos++) {
        for (const lane of this.lanes) {
          if (lane[pos]) list.push(lane[pos]);
        }
      }
      this._runnerList = list;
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
      if (this.phase !== 'idle') {
        this._tickRacePhase(dtSec);
        return;
      }

      // 跨过下场时刻时，补位者只消耗上场后的时间。领跑到期也需按时接任。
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

      this.lapProgressFloat += dtSec / this.config.gameplay.lapDurationSec;
    }

    _tickParticipantEffects(r, dtSec) {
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

    _tickParticipant(r, dtSec) {
      r.remainingSec -= dtSec;
      this._tickParticipantEffects(r, dtSec);
    }

    _startRace() {
      // 只在发令时补位。机器人仅属于本局，数字 ID 与观众的字符串 ID 隔离。
      const empty = this.runners.length === 0;
      const runners = empty ? [1, 2].map(n => ({
        ...this._createParticipant({ id: -n, nickname: `机器人${n}号`, level: 1 }),
        avatarIndex: n - 1,
      })) : this.runners;
      this.phase = 'racing';
      this.raceRound = new LiveApp.RaceRound(this.config.race, runners);
      this.raceElapsed = 0;
      this.raceGraceTimer = null;
      this.raceFinishOrder = [];
      this.raceLaneMap = new Map();
      if (empty) runners.forEach((r, i) => this.raceLaneMap.set(r.id, i + 1));
      if (this.leader) this.raceLaneMap.set(this.leader.id, 0);
      for (let i = 0; i < this.lanes.length; i++) {
        for (const r of this.lanes[i]) this.raceLaneMap.set(r.id, i);
      }
      this.eventBus.emit('sfx', { kind: 'whistle', variant: 'round' });
      this._notifyChange(!empty
        ? `⚡ ${runners.length} 人竞速开跑！发「加油」或点赞、送礼加速冲线！`
        : '🏁 两名机器人开跑，送任意礼物加入竞速！');
    }

    _finishRace() {
      const finishedIds = new Set(this.raceFinishOrder.map(item => item.id));
      const pending = [];
      if (this.raceRound) {
        for (const entry of this.raceRound.entries.values()) {
          const r = entry.runner;
          if (finishedIds.has(r.id)) continue;
          pending.push({
            id: r.id,
            nickname: r.nickname,
            avatarIndex: r.avatarIndex,
            outfitIndex: r.outfitIndex,
            distanceM: entry.distanceM,
            finished: false,
            timeSec: null,
          });
        }
      }
      pending.sort((a, b) => b.distanceM - a.distanceM);
      this.raceFinishOrder = this.raceFinishOrder.concat(pending);
      this.raceRound = null;
      this.raceGraceTimer = null;
      this.phase = 'podium';
      this.phaseTimer = this.config.race.podiumSec;
      this.eventBus.emit('sfx', { kind: 'whistle', variant: 'round' });
      const top = this.raceFinishOrder.slice(0, 3).map((r, i) => `第${i + 1}名 ${r.nickname}`).join('、');
      this._notifyChange(`🏆 竞速结束！${top || '本局完成'}`);
    }

    _tickRacePhase(dtSec) {
      // 竞速相关阶段暂停个人跑操倒计时，但继续更新气泡、高亮与起跳表现。
      for (const r of this.runners) this._tickParticipantEffects(r, dtSec);

      if (this.phase === 'countdown') {
        this.phaseTimer = Math.max(0, this.phaseTimer - dtSec);
        if (this.phaseTimer === 0) this._startRace();
        return;
      }

      if (this.phase === 'racing') {
        const { trackMeters, baseSpeedMps, finishGraceSec } = this.config.race;
        this.raceElapsed += dtSec;
        this.raceRound.tick(dtSec, baseSpeedMps);

        const finishedIds = new Set(this.raceFinishOrder.map(item => item.id));
        const newlyFinished = [];
        for (const entry of this.raceRound.entries.values()) {
          const r = entry.runner;
          if (finishedIds.has(r.id) || entry.distanceM < trackMeters) continue;
          newlyFinished.push({ r, distanceM: entry.distanceM });
        }
        newlyFinished.sort((a, b) => b.distanceM - a.distanceM);
        for (const { r } of newlyFinished) {
          const rank = this.raceFinishOrder.length + 1;
          this.raceFinishOrder.push({
            id: r.id,
            nickname: r.nickname,
            avatarIndex: r.avatarIndex,
            outfitIndex: r.outfitIndex,
            distanceM: trackMeters,
            finished: true,
            timeSec: this.raceElapsed,
          });
          if (rank === 1) {
            this.raceGraceTimer = finishGraceSec;
            this._feedback(r, '第1名冲线!');
            this.eventBus.emit('sfx', { kind: 'leader' });
            this._notifyChange(`🥇 ${r.nickname} 率先冲线（${this.raceElapsed.toFixed(1)}s），${finishGraceSec} 秒后结算！`);
          }
        }

        if (this.raceFinishOrder.length >= this.raceRound.entries.size) {
          this._finishRace();
          return;
        }
        if (this.raceGraceTimer !== null) {
          this.raceGraceTimer = Math.max(0, this.raceGraceTimer - dtSec);
          if (this.raceGraceTimer === 0) this._finishRace();
        }
        return;
      }

      if (this.phase === 'podium') {
        this.phaseTimer = Math.max(0, this.phaseTimer - dtSec);
        if (this.phaseTimer === 0) {
          this.phase = 'idle';
          this.raceLikes = 0;
          this.raceFinishOrder = [];
          this.raceLaneMap = new Map();
          this._notifyChange('🐾 颁奖结束，恢复休闲跑操！');
        }
      }
    }

    _minRaceDistance() {
      if (!this.raceRound || this.raceRound.entries.size === 0) return 0;
      let min = Infinity;
      for (const entry of this.raceRound.entries.values()) {
        if (entry.distanceM < min) min = entry.distanceM;
      }
      return Number.isFinite(min) ? min : 0;
    }

    _handleLike(user, count) {
      if (this.phase === 'idle') {
        const { triggerLikes, countdownSec } = this.config.race;
        this.raceLikes = Math.min(triggerLikes, this.raceLikes + count);
        if (this.raceLikes < triggerLikes) {
          return `${user.nickname} 点赞 +${count}（开赛进度 ${this.raceLikes}/${triggerLikes}）`;
        }
        this.phase = 'countdown';
        this.phaseTimer = countdownSec;
        this.eventBus.emit('sfx', { kind: 'whistle', variant: 'sprint' });
        return `🏁 点赞满 ${triggerLikes}，竞速发令倒计时 ${countdownSec} 秒！`;
      }
      if (this.phase === 'racing' && this.raceRound) {
        const boosts = this.raceRound.addLikes(user.id, count);
        if (boosts > 0) {
          const runner = this._findRunner(user.id);
          if (runner) {
            runner.lastActiveAt = Date.now();
            this._feedback(runner, `点赞加速+${boosts * this.config.race.likeDurationSec}s!`);
          }
          return `${user.nickname} 累计点赞触发加速 +${boosts * this.config.race.likeDurationSec} 秒`;
        }
      }
      return '';
    }

    _handleRaceGift({ user, participant, giftId, count, found, qIdx }) {
      const gift = this.config.gifts[giftId];
      let joined = null;
      if (!found && qIdx < 0) {
        joined = this._joinNew(participant);
        if (joined.location === 'leader' || joined.location === 'runner') {
          this.raceRound.join(participant, this._minRaceDistance());
          this.raceLaneMap.set(participant.id, joined.location === 'leader' ? 0 : joined.laneIdx);
        }
      }
      const perSec = this.config.race.giftDurationSec[giftId] || 3;
      const boostSec = perSec * count;
      if (this.raceRound.entries.has(participant.id)) {
        this.raceRound.addGift(participant.id, giftId, boostSec);
        this._feedback(participant, `极速+${boostSec}s!`, giftId);
        return `${user.nickname} 送出${gift.name}×${count}，竞速加速 +${boostSec}秒`;
      }
      return `${user.nickname} 送出${gift.name}×${count}（候场中）`;
    }

    _buildRaceRankings() {
      if (this.phase === 'podium') return this.raceFinishOrder;
      if (this.phase !== 'racing' || !this.raceRound) return [];
      const finishedMap = new Map(this.raceFinishOrder.map((item, idx) => [item.id, { item, order: idx }]));
      const list = [];
      for (const entry of this.raceRound.entries.values()) {
        const r = entry.runner;
        const fin = finishedMap.get(r.id);
        list.push({
          runner: r,
          id: r.id,
          nickname: r.nickname,
          avatarIndex: r.avatarIndex,
          outfitIndex: r.outfitIndex,
          distanceM: fin ? this.config.race.trackMeters : entry.distanceM,
          finished: Boolean(fin),
          finishOrder: fin ? fin.order : Infinity,
          timeSec: fin ? fin.item.timeSec : null,
          boostKind: fin ? null : entry.giftSec > 0 ? 'gift' : entry.freeSec > 0 ? 'free' : null,
        });
      }
      list.sort((a, b) => (a.finishOrder - b.finishOrder) || (b.distanceM - a.distanceM));
      return list;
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

      if (!exited.length) return;
      this._runnerList = null;
      if (!this.leader) {
        this._promoteNextLeader();
      }

      // 有空位时，从排队头部依次补位上场
      const promoted = [];
      while (this.queue.length > 0 && this._runnerCount() < this.config.gameplay.maxRunners) {
        const next = this.queue.shift();
        // 候场期间计时暂停，补位时不重播之前的互动。
        next.highlightTimer = 0;
        next.bubbleTimer = 0;
        next.jumpTimer = 0;
        const laneIdx = this._pickShortestLane();
        this.lanes[laneIdx].push(next);
        promoted.push(next);
      }

      const exitNames = exited.slice(0, 3).map((r) => r.nickname).join('、');
      const exitSummary = exited.length > 3 ? `${exitNames} 等 ${exited.length} 人` : exitNames;
      let logText = `${exitSummary} 时限已到下场`;
      if (promoted.length > 0) {
        const promoNames = promoted.slice(0, 3).map((r) => r.nickname).join('、');
        const promoSummary = promoted.length > 3 ? `${promoNames} 等 ${promoted.length} 人` : promoNames;
        logText += `，${promoSummary} 从排队补位上场`;
      }
      this._notifyChange(logText);
    }

    // 调试用：快进指定秒数，方便验证单人到点下场与排队补位
    fastForward(sec) {
      this.advanceClock();
      const delta = Math.max(1, Number(sec) || 30);
      this.tick(delta);
    }

    _clearState() {
      this.lastTickMs = performance.now();
      this.leader = null;
      this._runnerList = null;
      this.lanes = Array.from({ length: this.config.gameplay.lanes }, () => []);
      this.queue = [];
      this.lapProgressFloat = 0;
      this.phase = 'idle';
      this.raceLikes = 0;
      this.phaseTimer = 0;
      this.raceRound = null;
      this.raceElapsed = 0;
      this.raceGraceTimer = null;
      this.raceFinishOrder = [];
      this.raceLaneMap = new Map();
    }

    reset() {
      this._clearState();
      this._notifyChange('已重置全场跑操');
    }

    getSnapshot() {
      const runners = this.runners;
      const rankings = this._buildRaceRankings();
      const leaderDist = rankings.length > 0 ? rankings[0].distanceM : 0;
      return {
        lanes: this.lanes,
        runners,
        queue: this.queue,
        maxRunners: this.config.gameplay.maxRunners,
        lapProgressFloat: this.lapProgressFloat,
        leader: this.leader,
        race: {
          phase: this.phase,
          likes: this.raceLikes,
          triggerLikes: this.config.race.triggerLikes,
          phaseTimer: this.phaseTimer,
          trackMeters: this.config.race.trackMeters,
          graceTimer: this.raceGraceTimer,
          elapsed: this.raceElapsed,
          entries: this.raceRound ? this.raceRound.entries : null,
          laneMap: this.raceLaneMap,
          rankings,
          leaderDist,
        },
      };
    }

    _createParticipant(user) {
      const avatarIndex = Math.floor(Math.random() * this.config.avatars.length);
      return {
        id: user.id,
        nickname: user.nickname,
        level: user.level,
        avatarIndex,
        outfitIndex: 0,
        vehicleIndex: 0,
        remainingSec: 0,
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
      r.finding = false;
      r.highlightTimer = 3.2;
      r.bubbleTimer = this.config.gameplay.bubbleDurationSec;
      r.bubbleText = text;
      r.bubbleGift = gift;
    }

    _joinNew(fresh) {
      // 首位入场者默认担任领跑
      if (!this.leader) {
        this.leader = fresh;
        return { location: 'leader', laneIdx: -1 };
      }

      if (this._runnerCount() < this.config.gameplay.maxRunners) {
        const laneIdx = this._pickShortestLane();
        this.lanes[laneIdx].push(fresh);
        return { location: 'runner', laneIdx };
      }

      this.queue.push(fresh);
      return { location: 'queue' };
    }

    _handleComment(user, content) {
      if (content.includes('找我')) {
        const runner = this._findRunner(user.id);
        if (runner) {
          runner.lastActiveAt = Date.now();
          this._feedback(runner, '我在这里!');
          runner.finding = true;
          runner.highlightTimer = 4.5;
          this.eventBus.emit('sfx', { kind: 'find' });
          return `${user.nickname} 发「找我」点亮了自己的小动物`;
        }
        const qIdx = this._findInQueue(user.id);
        if (qIdx >= 0) {
          return `${user.nickname} 发「找我」（当前排队第 ${qIdx + 1} 位）`;
        }
        return `${user.nickname} 发「找我」（尚未上场，送任意礼物即可加入）`;
      }

      const cheer = content.includes('加油');
      if (!cheer && !content.includes('跳')) return '';
      const self = this._findRunner(user.id);
      if (!self) return '';
      self.lastActiveAt = Date.now();

      if (cheer) {
        if (this.phase !== 'racing') {
          this._feedback(self, '一起冲呀!');
          return `${user.nickname} 发「加油」为自己助威`;
        }
        const boosted = this.raceRound.cheer(user.id);
        this._feedback(self, boosted ? '加油加速!' : '继续冲呀!');
        return boosted
          ? `${user.nickname} 发「加油」触发竞速加速 +${this.config.race.cheerDurationSec} 秒`
          : `${user.nickname} 发「加油」为自己助威（加速冷却中）`;
      }

      self.jumpTimer = 0.75;
      this._feedback(self, '跳起来咯!');
      this.eventBus.emit('sfx', { kind: 'jump' });
      return `${user.nickname} 发「${content}」开心跳了起来`;
    }

    _handleJoinOrCheer({ user, participant, count, addSec, found, qIdx, joined }) {
      if (found) {
        this._feedback(participant, `+${addSec}秒!`, 'heart');
        return `${user.nickname} 送出${this.config.gifts.heart.name}×${count}，剩余 ${Math.ceil(participant.remainingSec)}秒`;
      }
      if (qIdx >= 0) {
        return `${user.nickname} 送出${this.config.gifts.heart.name}×${count}（排队中），上场时长累计 ${Math.ceil(participant.remainingSec)}秒`;
      }
      const { location, laneIdx } = joined;
      if (location === 'leader') {
        return `${user.nickname} 送出${this.config.gifts.heart.name}×${count}，成为领跑`;
      }
      return location === 'runner'
        ? `${user.nickname} 送出${this.config.gifts.heart.name}×${count}，加入第 ${laneIdx + 1} 队`
        : `${user.nickname} 送出${this.config.gifts.heart.name}×${count}，已加入排队`;
    }

    _handleChangeOutfit({ user, participant, count, qIdx, joined }) {
      const { outfits } = this.config;
      participant.outfitIndex = (participant.outfitIndex + count % outfits.length) % outfits.length;
      const text = outfits[participant.outfitIndex].name;
      this._feedback(participant, text, 'rose');
      const where = qIdx >= 0 || joined?.location === 'queue' ? '（排队中）' : '';
      return `${user.nickname} 送出${this.config.gifts.rose.name}×${count}，${text}${where}`;
    }

    _handleChangeAvatar({ user, participant, count, qIdx, joined }) {
      const total = this.config.avatars.length;
      participant.avatarIndex = (participant.avatarIndex + count % total) % total;
      const avatarName = this.config.avatars[participant.avatarIndex].name;
      this._feedback(participant, total === 1 ? '收到礼物!' : `变身${avatarName}!`, 'lollipop');
      const where = qIdx >= 0 || joined?.location === 'queue' ? '（排队中）' : '';
      const change = total === 1 ? '' : `，换形象为「${avatarName}」`;
      return `${user.nickname} 送出${this.config.gifts.lollipop.name}×${count}${change}${where}`;
    }

    _handleChangeVehicle({ user, participant, count, qIdx, joined }) {
      const { vehicles } = this.config;
      participant.vehicleIndex = (participant.vehicleIndex + count % vehicles.length) % vehicles.length;
      const name = vehicles[participant.vehicleIndex].name;
      this._feedback(participant, name, 'pinwheel');
      const where = qIdx >= 0 || joined?.location === 'queue' ? '（排队中）' : '';
      return `${user.nickname} 送出${this.config.gifts.pinwheel.name}×${count}，切换为「${name}」${where}`;
    }

    _handleCutInLine({ user, participant, found, qIdx, joined }) {
      // 已在跑道或领跑位
      if (found) {
        const { laneIdx, pos, runner, isLeader } = found;

        if (isLeader) {
          this._feedback(runner, '我已经是领跑啦!');
          return `${user.nickname} 送出${this.config.gifts.firework.name}，稳居最前方领跑位`;
        }

        const lane = this.lanes[laneIdx];
        if (pos === 0) {
          this._feedback(runner, '已经是本队排头啦!');
          return `${user.nickname} 送出${this.config.gifts.firework.name}，稳坐第 ${laneIdx + 1} 队排头第 1 位`;
        }

        const prev = lane[pos - 1];
        lane[pos - 1] = runner;
        lane[pos] = prev;
        this._feedback(runner, `超车${prev.nickname}!`, 'firework');
        return `${user.nickname} 送出${this.config.gifts.firework.name}，在第 ${laneIdx + 1} 队插了 ${prev.nickname} 的队（第 ${pos} 位）`;
      }

      // 在「排队等候」中：和排队前一人互换；已是第 1 名则顶替跑道末尾一人上场
      if (qIdx >= 0) {
        const queued = participant;

        if (qIdx > 0) {
          const prev = this.queue[qIdx - 1];
          this.queue[qIdx - 1] = queued;
          this.queue[qIdx] = prev;
          return `${user.nickname} 送出${this.config.gifts.firework.name}，排队插了 ${prev.nickname} 的队（第 ${qIdx} 名）`;
        }

        this.queue.shift();
        this._feedback(queued, '插队上场!', 'firework');

        if (this._runnerCount() >= this.config.gameplay.maxRunners) {
          const laneIdx = this._pickLongestLane();
          const lastRunner = this.lanes[laneIdx].pop();
          this.queue.unshift(lastRunner);
          this.lanes[laneIdx].push(queued);
          return `${user.nickname} 送出${this.config.gifts.firework.name}，顶替 ${lastRunner.nickname} 杀上第 ${laneIdx + 1} 队！`;
        }

        const laneIdx = this._pickShortestLane();
        this.lanes[laneIdx].push(queued);
        return `${user.nickname} 送出${this.config.gifts.firework.name}，顺利上场第 ${laneIdx + 1} 队！`;
      }

      // 未在场的新观众直接送蓝色仙女棒：先加入最短跑道（或排队），若本队前面有人则立刻插前 1 人
      const { location, laneIdx } = joined;
      if (location === 'leader') {
        this._feedback(participant, '首任领跑!', 'firework');
        return `${user.nickname} 送出${this.config.gifts.firework.name}，成为领跑！`;
      }
      if (location === 'runner') {
        const lane = this.lanes[laneIdx];
        if (lane.length >= 2) {
          const last = lane.length - 1;
          const prev = lane[last - 1];
          lane[last - 1] = participant;
          lane[last] = prev;
          this._feedback(participant, '插队报到!', 'firework');
          return `${user.nickname} 送出${this.config.gifts.firework.name}加入第 ${laneIdx + 1} 队，并插了 ${prev.nickname} 的队`;
        }
        return `${user.nickname} 送出${this.config.gifts.firework.name}，加入第 ${laneIdx + 1} 队！`;
      }
      if (location === 'queue' && this.queue.length >= 2) {
        const last = this.queue.length - 1;
        const prev = this.queue[last - 1];
        this.queue[last - 1] = participant;
        this.queue[last] = prev;
        return `${user.nickname} 送出${this.config.gifts.firework.name}排队，并插了 ${prev.nickname} 的队`;
      }
      return `${user.nickname} 送出${this.config.gifts.firework.name}，已加入排队！`;
    }

    // 能力药丸：直接替换当前领跑站上最前方领跑位，原领跑退回跑道排头继续跑
    _handleTakeLead({ user, participant: challenger, found, qIdx }) {
      if (found?.isLeader) {
        this._feedback(challenger, '稳坐领跑位!', 'sunglasses');
        return `${user.nickname} 送出${this.config.gifts.sunglasses.name}，继续稳坐领跑位！`;
      }

      if (found) {
        this.lanes[found.laneIdx].splice(found.pos, 1);
        const oldLeader = this.leader;
        if (oldLeader) {
          this.lanes[found.laneIdx].unshift(oldLeader);
        }
        this.leader = challenger;
        this._feedback(challenger, '接管领跑!', 'sunglasses');
        return oldLeader
          ? `${user.nickname} 送出${this.config.gifts.sunglasses.name}，替换 ${oldLeader.nickname} 成为新领跑！`
          : `${user.nickname} 送出${this.config.gifts.sunglasses.name}，站上领跑位！`;
      }

      if (qIdx >= 0) this.queue.splice(qIdx, 1);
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
        ? `${user.nickname} 送出${this.config.gifts.sunglasses.name}，空降替换 ${oldLeader.nickname} 成为新领跑！`
        : `${user.nickname} 送出${this.config.gifts.sunglasses.name}，成为领跑！`;
    }
  }

  LiveApp.GameState = GameState;
})(window);
