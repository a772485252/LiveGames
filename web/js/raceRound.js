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
        runner, distanceM, likes: 0, cheerCooldown: 0, freeSec: 0, giftSec: 0,
      });
    }

    cheer(id) {
      const entry = this.entries.get(id);
      if (!entry || entry.cheerCooldown > 0) return false;
      entry.cheerCooldown = this.config.cheerCooldownSec;
      entry.freeSec = Math.max(entry.freeSec, this.config.cheerDurationSec);
      return true;
    }

    addLikes(id, count) {
      const entry = this.entries.get(id);
      if (!entry || entry.distanceM >= this.config.trackMeters) return 0;
      const { likesPerBoost, likeDurationSec } = this.config;
      const total = entry.likes + count;
      const boosts = Math.floor(total / likesPerBoost);
      entry.likes = total % likesPerBoost;
      entry.freeSec += boosts * likeDurationSec;
      return boosts;
    }

    addGift(id, durationSec) {
      const entry = this.entries.get(id);
      if (!entry) return;
      entry.giftSec += durationSec;
    }

    tick(dtSec, baseSpeedMps) {
      const { freeMultiplier, giftMultiplier } = this.config;
      for (const entry of this.entries.values()) {
        if (entry.distanceM >= this.config.trackMeters) continue;
        // 分段结算跨越道具到期的帧，礼物优先，免费时间留到道具结束后用。
        const gift = Math.min(entry.giftSec, dtSec);
        const free = Math.min(entry.freeSec, dtSec - gift);
        entry.distanceM += baseSpeedMps *
          (dtSec + gift * (giftMultiplier - 1) + free * (freeMultiplier - 1));
        entry.giftSec -= gift;
        entry.freeSec -= free;
        entry.cheerCooldown = Math.max(0, entry.cheerCooldown - dtSec);
      }
    }
  }

  LiveApp.RaceRound = RaceRound;
})(window);
