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
        runner, distanceM, likes: 0, cheerCooldown: 0,
        boostKind: null, boostMult: 1, boostVehicle: null, boostSec: 0,
      });
    }

    // 单一加速态，不顺延；高倍率加速期间不被低倍率覆盖。
    _applyBoost(entry, kind, mult, durationSec, vehicle = null, mode = 'add') {
      if (entry.boostSec > 0 && mult < entry.boostMult) return false;
      if (entry.boostSec > 0 && entry.boostKind === kind && entry.boostMult === mult) {
        entry.boostSec = mode === 'refresh'
          ? Math.max(entry.boostSec, durationSec)
          : entry.boostSec + durationSec;
        if (vehicle) entry.boostVehicle = vehicle;
      } else {
        entry.boostKind = kind;
        entry.boostMult = mult;
        entry.boostVehicle = vehicle;
        entry.boostSec = durationSec;
      }
      return true;
    }

    cheer(id) {
      const entry = this.entries.get(id);
      if (!entry || entry.cheerCooldown > 0 || entry.distanceM >= this.config.trackMeters) return false;
      entry.cheerCooldown = this.config.cheerCooldownSec;
      return this._applyBoost(entry, 'free', this.config.freeMultiplier, this.config.cheerDurationSec, null, 'refresh');
    }

    addLikes(id, count) {
      const entry = this.entries.get(id);
      if (!entry || entry.distanceM >= this.config.trackMeters) return 0;
      const { likesPerBoost, likeDurationSec, freeMultiplier } = this.config;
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
      for (const entry of this.entries.values()) {
        if (entry.distanceM >= this.config.trackMeters) continue;
        const active = Math.min(entry.boostSec, dtSec);
        const speed = baseSpeedMps * (entry.runner.speedScale || 1);
        entry.distanceM += speed * (dtSec + active * (entry.boostMult - 1));
        entry.boostSec -= active;
        if (entry.boostSec <= 0) {
          entry.boostSec = 0;
          entry.boostKind = null;
          entry.boostMult = 1;
          entry.boostVehicle = null;
        }
        entry.cheerCooldown = Math.max(0, entry.cheerCooldown - dtSec);
      }
    }
  }

  LiveApp.RaceRound = RaceRound;
})(window);
