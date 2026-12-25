(function (global) {
  'use strict';

  const LiveApp = (global.LiveApp = global.LiveApp || {});

  class GameState {
    constructor(config, eventBus) {
      this.config = config;
      this.eventBus = eventBus;
      this._clearState();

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
      const cleanName = typeof nickname === 'string'
        ? nickname.replace(/[\r\n\t\x00-\x1f\x7f]+/g, ' ').trim().slice(0, 12)
        : '';
      const user = {
        id: String(id),
        nickname: cleanName || '热心观众',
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
      if (typeof giftId !== 'string' || !Object.hasOwn(this.config.gifts, giftId)) return;
      if (!Number.isSafeInteger(count) || count < 1) return;

      this.advanceClock();
      const gift = this.config.gifts[giftId];
      const found = this._findRunnerPos(user.id);
      const qIdx = found ? -1 : this._findInQueue(user.id);
      let participant = found?.runner ?? this.queue[qIdx];
      const seconds = gift.boostSec;
      let effect = '';
      let boost = 0;
      if (this.phase === 'idle' && gift.actionLabel) {
        participant ??= this._createParticipant(user);
        if (giftId === 'sunglasses') {
          this._handleTakeLead({ participant, found, qIdx });
          if (found?.isLeader) participant.jumpTimer = 0.75;
          effect = found?.isLeader ? '连任领队！' : '成为新领队';
        } else {
          if (!found) this._joinWithPriority(participant, qIdx);
          const index = this.config.vehicles.findIndex(v => v.id === gift.vehicle);
          const stunt = participant.vehicleIndex === index || count > 1;
          participant.vehicleIndex = index;
          if (stunt) participant.jumpTimer = 0.75;
          effect = gift.actionLabel + (stunt ? '特技！' : '出发！');
        }
        this._runnerList = null;
      } else {
        // 休闲阶段送礼支持直接插队上场；竞速阶段有空位从末位距离加入，满员候场。
        if (this.phase === 'idle' && !found) {
          participant ??= this._createParticipant(user);
          this._joinWithPriority(participant, qIdx);
          this._runnerList = null;
          effect = '插队加入跑操';
        } else if (!participant) {
          const joined = this._ensureJoined(user, false);
          participant = joined.participant;
          if (joined.joined) effect = this.phase === 'racing' ? '加入竞速' : '加入跑操';
          else if (joined.queued) effect = `候场第${joined.qIdx + 1}位`;
        }
        if (this.phase === 'racing' && seconds) {
          const entry = this.raceRound.entries.get(user.id);
          if (entry && entry.distanceM < this.config.race.trackMeters) {
            const mult = gift.boostMult || this.config.race.giftMultiplier;
            const applied = this.raceRound.addGift(user.id, seconds * count, mult, gift.boostVehicle || null);
            if (applied) {
              boost = seconds * count;
              effect = gift.boostLabel ? `${gift.boostLabel}×${mult}` : `×${mult}加速`;
            }
          }
        }
      }
      if (participant) participant.lastActiveAt = this.idleTime;
      if (effect) {
        this._feedback(participant, boost ? `${effect}+${boost}秒` : effect, giftId);
        this.eventBus.emit('sfx', { kind: gift.sfx });
      }
      this.eventBus.emit('gift:notice', { user, giftId, count, effect, boost, phase: this.phase });
      this._notifyChange(`${user.nickname} 送出${gift.name}×${count} · ${effect || '感谢支持'}${boost ? '+' + boost + '秒' : ''}`);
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

      // 竞赛期间冻结休闲时钟，互动仍可刷新活跃时间。
      this.idleTime += dtSec;
      for (const r of this.runners) this._tickParticipantEffects(r, dtSec);
      if (this.queue.length) this._fillFromQueue();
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

    _startRace() {
      // 只在发令时补位。机器人仅属于本局，数字 ID 与观众的字符串 ID 隔离，约 0.8x 陪跑速度。
      const empty = this.runners.length === 0;
      const botBase = this.config.race.botSpeedScale || 0.8;
      const runners = empty ? [1, 2].map(n => ({
        ...this._createParticipant({ id: -n, nickname: `机器人${n}号`, level: 1 }),
        avatarIndex: n - 1,
        isBot: true,
        speedScale: botBase + (n - 1) * 0.02,
      })) : this.runners;
      this.phase = 'racing';
      this.championId = null;
      this.isNewRecord = false;
      this.raceLeaderId = null;
      this.leadChangeTimer = 0;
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
        : '🏁 两名机器人开跑，发「加入」、点赞或送礼加入竞速！');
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
            isBot: Boolean(r.isBot),
            distanceM: entry.distanceM,
            finished: false,
            timeSec: null,
          });
        }
      }
      pending.sort((a, b) => b.distanceM - a.distanceM);
      this.raceFinishOrder = this.raceFinishOrder.concat(pending);
      const winner = this.raceFinishOrder[0];
      this.championId = winner && !winner.isBot ? winner.id : null;
      this.isNewRecord = false;
      if (winner && !winner.isBot && winner.finished && winner.timeSec !== null) {
        if (!this.bestRaceTime || winner.timeSec < this.bestRaceTime.timeSec) {
          this.bestRaceTime = { timeSec: winner.timeSec, nickname: winner.nickname };
          this.isNewRecord = true;
        }
      }
      // 记录本局完赛成绩到历史最快榜（不含机器人，每人保留个人最好成绩，取前 5 名）。
      for (const item of this.raceFinishOrder) {
        if (item.isBot || !item.finished || item.timeSec === null) continue;
        const prev = this.raceHistory.find(h => h.id === item.id);
        if (!prev) {
          this.raceHistory.push({ id: item.id, nickname: item.nickname, timeSec: item.timeSec });
        } else if (item.timeSec < prev.timeSec) {
          prev.timeSec = item.timeSec;
          prev.nickname = item.nickname;
        }
      }
      this.raceHistory.sort((a, b) => a.timeSec - b.timeSec);
      if (this.raceHistory.length > 5) this.raceHistory.length = 5;
      this.raceRound = null;
      this.raceGraceTimer = null;
      this.phase = 'podium';
      this.phaseTimer = this.config.race.podiumSec;
      this.eventBus.emit('sfx', { kind: 'whistle', variant: 'round' });
      const top = this.raceFinishOrder.slice(0, 3).map((r, i) => `第${i + 1}名 ${r.nickname}`).join('、');
      this._notifyChange(`🏆 竞速结束！${top || '本局完成'}`);
    }

    _tickRacePhase(dtSec) {
      // 竞速相关阶段暂停休闲活跃计时，但继续更新气泡、高亮与起跳表现。
      for (const r of this.runners) this._tickParticipantEffects(r, dtSec);

      if (this.phase === 'countdown') {
        this.phaseTimer = Math.max(0, this.phaseTimer - dtSec);
        if (this.phaseTimer === 0) this._startRace();
        return;
      }

      if (this.phase === 'racing') {
        const { trackMeters, baseSpeedMps, finishGraceSec } = this.config.race;
        const alreadyFinishing = this.raceGraceTimer !== null;
        if (alreadyFinishing) dtSec = Math.min(dtSec, this.raceGraceTimer);
        this.raceElapsed += dtSec;
        if (this.leadChangeTimer > 0) this.leadChangeTimer = Math.max(0, this.leadChangeTimer - dtSec);
        this.raceRound.tick(dtSec, baseSpeedMps);

        // 实时检测第一名易主，供顶部排名条高亮反馈（起跑前 1.5 秒内忽略并列抖动）。
        let topId = null;
        let topDist = -1;
        for (const entry of this.raceRound.entries.values()) {
          if (entry.distanceM > topDist) {
            topDist = entry.distanceM;
            topId = entry.runner.id;
          }
        }
        if (topId !== null && topId !== this.raceLeaderId) {
          if (this.raceLeaderId !== null && this.raceElapsed > 1.5 && this.raceFinishOrder.length === 0) {
            this.leadChangeTimer = 1.8;
          }
          this.raceLeaderId = topId;
        }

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
            isBot: Boolean(r.isBot),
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
        if (alreadyFinishing) {
          this.raceGraceTimer = Math.max(0, this.raceGraceTimer - dtSec);
          if (this.raceGraceTimer === 0) this._finishRace();
        }
        return;
      }

      if (this.phase === 'podium') {
        this.phaseTimer = Math.max(0, this.phaseTimer - dtSec);
        if (this.phaseTimer === 0) {
          // 竞赛颁奖结束后全部清退，保留本场历史最快榜与上局冠军标记，开启新一轮跑操。
          this.leader = null;
          this._runnerList = null;
          this.lanes = Array.from({ length: this.config.gameplay.lanes }, () => []);
          this.queue = [];
          this.joinLikes = new Map();
          this.idleTime = 0;
          this.phase = 'idle';
          this.raceLikes = 0;
          this.raceFinishOrder = [];
          this.raceLaneMap = new Map();
          this._notifyChange('🐾 颁奖结束，清场开启新一轮跑操！发「加入」或点赞上场！');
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
      let active = this._findRunner(user.id);
      let joinNotice = '';
      if (active) {
        active.lastActiveAt = this.idleTime;
      } else if (this._findInQueue(user.id) < 0) {
        const total = (this.joinLikes.get(user.id) || 0) + count;
        if (total >= this.config.gameplay.likesToJoin) {
          this.joinLikes.delete(user.id);
          const res = this._ensureJoined(user, true);
          if (res.joined) {
            active = res.participant;
            this._feedback(active, '点赞加入!');
            joinNotice = `${user.nickname} 点赞满 ${this.config.gameplay.likesToJoin} 下加入${this.phase === 'racing' ? '竞速' : '跑操'}`;
          } else if (res.queued) {
            joinNotice = `${user.nickname} 点赞满 ${this.config.gameplay.likesToJoin} 下，排队第 ${res.qIdx + 1} 位`;
          }
        } else {
          this.joinLikes.set(user.id, total);
        }
      }

      if (this.phase === 'idle') {
        const { triggerLikes, countdownSec } = this.config.race;
        this.raceLikes = Math.min(triggerLikes, this.raceLikes + count);
        if (this.raceLikes < triggerLikes) {
          return joinNotice || `${user.nickname} 点赞 +${count}（开赛进度 ${this.raceLikes}/${triggerLikes}）`;
        }
        this.phase = 'countdown';
        this.phaseTimer = countdownSec;
        this.eventBus.emit('sfx', { kind: 'whistle', variant: 'sprint' });
        return `🏁 点赞满 ${triggerLikes}，竞速发令倒计时 ${countdownSec} 秒！`;
      }
      if (this.phase === 'racing' && this.raceRound) {
        if (joinNotice) return joinNotice;
        const boosts = this.raceRound.addLikes(user.id, count);
        if (boosts > 0) {
          if (active) this._feedback(active, `点赞加速+${boosts * this.config.race.likeDurationSec}s!`);
          return `${user.nickname} 累计点赞触发加速 +${boosts * this.config.race.likeDurationSec} 秒`;
        }
      }
      return joinNotice;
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
          distanceM: fin ? this.config.race.trackMeters : entry.distanceM,
          finished: Boolean(fin),
          finishOrder: fin ? fin.order : Infinity,
          timeSec: fin ? fin.item.timeSec : null,
          boostKind: fin ? null : (entry.boostSec > 0 ? entry.boostKind : null),
          boostMult: fin ? 1 : (entry.boostSec > 0 ? entry.boostMult : 1),
          boostVehicle: fin ? null : (entry.boostSec > 0 ? entry.boostVehicle : null),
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
      return null;
    }

    _fillFromQueue() {
      while (this.queue.length && this.runners.length === this.config.gameplay.maxRunners) {
        let oldest = null;
        for (const r of this.runners) {
          if (!oldest || r.lastActiveAt < oldest.lastActiveAt) oldest = r;
        }
        if (!oldest || this.idleTime - oldest.lastActiveAt < this.config.gameplay.inactiveSec) break;
        const slot = this._findRunnerPos(oldest.id);
        if (slot.isLeader) {
          this.leader = null;
          this._promoteNextLeader();
        } else {
          this.lanes[slot.laneIdx].splice(slot.pos, 1);
        }
        const next = this.queue.shift();
        next.lastActiveAt = this.idleTime;
        this._joinNew(next);
        this._runnerList = null;
        this._feedback(next, '补位上场！');
        this._notifyChange(`${oldest.nickname} 暂离，${next.nickname} 补位上场`);
      }
    }

    fastForward(sec) {
      this.advanceClock();
      const delta = Math.max(1, Number(sec) || 30);
      this.tick(delta);
    }

    _clearState() {
      this.lastTickMs = performance.now();
      this.leader = null;
      this._runnerList = null;
      this.avatarSeq = 0;
      this.lanes = Array.from({ length: this.config.gameplay.lanes }, () => []);
      this.queue = [];
      this.joinLikes = new Map();
      this.idleTime = 0;
      this.lapProgressFloat = 0;
      this.phase = 'idle';
      this.raceLikes = 0;
      this.phaseTimer = 0;
      this.raceRound = null;
      this.raceElapsed = 0;
      this.raceGraceTimer = null;
      this.raceFinishOrder = [];
      this.raceLaneMap = new Map();
      this.championId = null;
      this.bestRaceTime = null;
      this.raceHistory = [];
      this.isNewRecord = false;
      this.raceLeaderId = null;
      this.leadChangeTimer = 0;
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
          championId: this.championId,
          bestRaceTime: this.bestRaceTime,
          history: this.raceHistory,
          isNewRecord: this.isNewRecord,
          leadChangeTimer: this.leadChangeTimer,
        },
      };
    }

    _createParticipant(user) {
      const avatarIndex = this.avatarSeq++ % this.config.avatars.length;
      return {
        id: user.id,
        nickname: user.nickname,
        level: user.level,
        avatarIndex,
        outfitIndex: 0,
        vehicleIndex: 0,
        lastActiveAt: this.idleTime,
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

    // 休闲送礼插队上场：已在候场先移出，满员时将最长道末位退回候场首位。
    _joinWithPriority(participant, qIdx = -1) {
      if (qIdx >= 0) this.queue.splice(qIdx, 1);
      this.joinLikes.delete(participant.id);
      if (!this.leader) {
        this.leader = participant;
        return;
      }
      if (this._runnerCount() >= this.config.gameplay.maxRunners) {
        const dropLane = this._pickLongestLane();
        const dropped = this.lanes[dropLane].pop();
        if (dropped) this.queue.unshift(dropped);
      }
      const laneIdx = this._pickShortestLane();
      this.lanes[laneIdx].push(participant);
    }

    _ensureJoined(user, playSfx = true) {
      const current = this._findRunner(user.id);
      if (current) return { participant: current, joined: false, queued: false, qIdx: -1 };
      const existingQ = this._findInQueue(user.id);
      if (existingQ >= 0) return { participant: this.queue[existingQ], joined: false, queued: true, qIdx: existingQ };
      const fresh = this._createParticipant(user);
      const slot = this._joinNew(fresh);
      this._runnerList = null;
      this.joinLikes.delete(user.id);
      if (slot.location === 'queue') {
        return { participant: fresh, joined: false, queued: true, qIdx: this.queue.length - 1 };
      }
      if (this.phase === 'racing' && this.raceRound) {
        this.raceRound.join(fresh, this._minRaceDistance());
        this.raceLaneMap.set(user.id, slot.location === 'leader' ? 0 : slot.laneIdx);
      }
      if (playSfx) this.eventBus.emit('sfx', { kind: 'join' });
      return { participant: fresh, joined: true, queued: false, qIdx: -1 };
    }

    _handleComment(user, content) {
      if (content === '加入') {
        const res = this._ensureJoined(user, true);
        if (!res.joined && !res.queued) {
          res.participant.lastActiveAt = this.idleTime;
          return `${user.nickname} 已在跑道上`;
        }
        if (res.queued) return `${user.nickname} 正在排队第 ${res.qIdx + 1} 位`;
        this._feedback(res.participant, this.phase === 'racing' ? '加入竞速!' : '加入跑操!');
        return `${user.nickname} 加入${this.phase === 'racing' ? '竞速' : '跑操'}`;
      }
      if (this.phase === 'idle') {
        const current = this._findRunner(user.id);
        if (current) {
          if (content === '换角色') {
            current.avatarIndex = (current.avatarIndex + 1) % this.config.avatars.length;
            const label = this.config.avatars[current.avatarIndex].name;
            current.lastActiveAt = this.idleTime;
            this._feedback(current, label);
            return `${user.nickname} 切换为${label}`;
          }
          if (content === '换装扮' || content === '换服饰') {
            current.outfitIndex = (current.outfitIndex + 1) % this.config.outfits.length;
            const label = this.config.outfits[current.outfitIndex].name;
            current.lastActiveAt = this.idleTime;
            this._feedback(current, label);
            return `${user.nickname} 切换为${label}`;
          }
          const animal = this.config.avatars.findIndex(a => a.command === content || a.name === content);
          const outfit = this.config.outfits.findIndex(o => o.name === content);
          if (animal >= 0 || outfit >= 0 || content === '跑步') {
            if (animal >= 0) current.avatarIndex = animal;
            else if (outfit >= 0) current.outfitIndex = outfit;
            else current.vehicleIndex = 0;
            current.lastActiveAt = this.idleTime;
            this._feedback(current, content);
            return `${user.nickname} 切换为${content}`;
          }
        }
      }
      if (content.includes('找我')) {
        const runner = this._findRunner(user.id);
        if (runner) {
          runner.lastActiveAt = this.idleTime;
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
        return `${user.nickname} 发「找我」（尚未上场，发「加入」即可跑操）`;
      }

      const cheer = content.includes('加油');
      if (!cheer && !content.includes('跳')) return '';
      const self = this._findRunner(user.id);
      if (!self) return '';
      self.lastActiveAt = this.idleTime;

      if (cheer) {
        if (this.phase !== 'racing') {
          this._feedback(self, '一起冲呀!');
          return `${user.nickname} 发「加油」为自己助威`;
        }
        if (this.raceRound.entries.get(user.id).distanceM >= this.config.race.trackMeters) {
          this._feedback(self, '已冲线！');
          return `${user.nickname} 已冲线，为大家助威`;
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

    _handleTakeLead({ participant: challenger, found, qIdx }) {
      if (found?.isLeader) return;
      if (found) {
        this.lanes[found.laneIdx].splice(found.pos, 1);
        const oldLeader = this.leader;
        if (oldLeader) {
          this.lanes[found.laneIdx].unshift(oldLeader);
        }
        this.leader = challenger;
        return;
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
    }
  }

  LiveApp.GameState = GameState;
})(window);
