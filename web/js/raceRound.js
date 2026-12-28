(function (global) {
  'use strict';

  const LiveApp = (global.LiveApp = global.LiveApp || {});

  // 每场比赛独立创建，沿用 GameState 的用户 ID，不复制休闲队列和装扮。
  class RaceRound {
    constructor(config, runners) {
      this.config = config;
      this.entries = new Map();
      for (const runner of runners) this.join(runner, 0);
    }

    join(runner, distanceM) {
      if (this.entries.has(runner.id)) return;
      this.entries.set(runner.id, {
        runner, distanceM, startRow: 0, likes: 0, cheerCooldown: 0,
        boosts: [],
      });
    }

    // 队首立即生效，低档礼物按倍率降序等待，每档最多一段。
    _applyBoost(entry, kind, mult, durationSec, vehicle = null, mode = 'add') {
      const boosts = entry.boosts;
      const active = boosts[0];
      if (active && mult < active.mult && kind === 'free') return false;
      const same = boosts.find(b => b.mult === mult);
      if (same) {
        same.seconds = mode === 'refresh'
          ? Math.max(same.seconds, durationSec)
          : same.seconds + durationSec;
      } else {
        // 礼物只打断免费加速，已付费的剩余时长留在队列中接续。
        if (active?.kind === 'free' && mult > active.mult) boosts.shift();
        boosts.push({ kind, mult, seconds: durationSec, vehicle });
        boosts.sort((a, b) => b.mult - a.mult);
      }
      return true;
    }

    cheer(id) {
      const entry = this.entries.get(id);
      if (!entry || entry.cheerCooldown > 0 || entry.distanceM >= this.config.trackMeters) return false;
      const applied = this._applyBoost(entry, 'free', this.config.freeMultiplier, this.config.cheerDurationSec, null, 'refresh');
      if (applied) entry.cheerCooldown = this.config.cheerCooldownSec;
      return applied;
    }

    addLikes(id, count, elapsed) {
      const entry = this.entries.get(id);
      if (!entry || entry.distanceM >= this.config.trackMeters) return 0;
      const { likesPerBoost, likeDurationSec, freeMultiplier, likeGapSec } = this.config;
      // 推送按批到达，只能用相邻批次的比赛时间判断连续性。
      if (entry.likes && elapsed - entry.lastLikeSec > likeGapSec) entry.likes = 0;
      entry.lastLikeSec = elapsed;
      const total = entry.likes + count;
      const boosts = Math.floor(total / likesPerBoost);
      entry.likes = total % likesPerBoost;
      if (boosts <= 0) return 0;
      return this._applyBoost(entry, 'free', freeMultiplier, boosts * likeDurationSec, null, 'add') ? boosts : 0;
    }

    addGift(id, durationSec, mult = this.config.giftMultiplier, vehicle = null) {
      const entry = this.entries.get(id);
      if (!entry || entry.distanceM >= this.config.trackMeters) return false;
      return this._applyBoost(entry, 'gift', mult, durationSec, vehicle, 'add');
    }

    tick(dtSec, baseSpeedMps) {
      const { trackMeters } = this.config;
      const finishes = [];
      let leader = null;
      for (const entry of this.entries.values()) {
        if (entry.distanceM >= trackMeters) continue;
        let elapsed = 0;
        while (elapsed < dtSec) {
          const boost = entry.boosts[0];
          const segment = Math.min(dtSec - elapsed, boost?.seconds ?? Infinity);
          const velocity = baseSpeedMps * (boost?.mult ?? 1);
          const toLine = (trackMeters - entry.distanceM) / velocity;
          const nextDistance = entry.distanceM + velocity * segment;
          if (nextDistance >= trackMeters) {
            entry.distanceM = trackMeters;
            entry.boosts.length = 0;
            finishes.push({ entry, offset: elapsed + Math.min(toLine, segment) });
            break;
          }
          entry.distanceM = nextDistance;
          elapsed += segment;
          if (boost) {
            boost.seconds -= segment;
            if (boost.seconds <= 0) entry.boosts.shift();
          }
        }
        entry.cheerCooldown = Math.max(0, entry.cheerCooldown - dtSec);
        if (!leader || entry.distanceM > leader.distanceM) leader = entry;
      }
      finishes.sort((a, b) => a.offset - b.offset);
      return { finishes, leaderId: leader?.runner.id };
    }
  }

  LiveApp.RaceRound = RaceRound;
})(window);
