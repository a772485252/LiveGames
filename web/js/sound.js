(function (global) {
  'use strict';

  const LiveApp = (global.LiveApp = global.LiveApp || {});

  // 按剩余米数从近到远匹配，快进时只关注当前区段。
  const raceCalls = [
    { left: 30, name: 'close' },
    { left: 100, name: 'sprint' },
    { left: 200, name: 'hold' },
    { left: 400, name: 'lap' },
  ];

  class SoundEngine {
    constructor(config, eventBus) {
      this.cfg = config.audio;
      this.eventBus = eventBus;
      this.enabled = Boolean(this.cfg.enabledByDefault);
      this.bgmEnabled = Boolean(this.cfg.bgmEnabledByDefault);
      this.ctx = null;
      this.lastPlayed = new Map();
      this.bgmTimer = null;
      this.beatStep = 0;
      this.externalBgm = null;
      this.voiceEnabled = this.cfg.voiceEnabledByDefault;
      this.voice = new Audio();
      this.voice.volume = 0.8;
      this.voice.onended = this.voice.onerror = () => this._endVoice();
      this.nextGuide = 0;
      this.nextGiftGuide = 0;
      this.voiceGapUntil = 0;
      this.guideIndex = 0;
      this.idleGiftIndex = 0;
      this.raceGiftIndex = 0;
      this.raceNumber = 0;
      this.eventBus.on('gift:notice', ({ user, count }) => {
        if (!this.voiceEnabled || document.hidden || this.ctx?.state !== 'running') return;
        const now = performance.now();
        const gift = this.voiceGift;
        if (!gift || now > gift.expires) {
          this.voiceGift = { id: user.id, count, due: now + 2000, expires: now + 8000 };
        } else {
          gift.count += count;
          if (gift.id !== user.id) gift.crowd = true;
        }
      });
      this.eventBus.on('sim:reset', () => {
        this.stopVoice();
        this.voicePhase = null;
        this.guideIndex = 0;
        this.nextGiftGuide = 0;
      });

      this._bindUnlock();
      if (this.bgmEnabled && !document.hidden) this._startBgm();
      this.eventBus.on('sfx', (payload) => {
        if (!payload || !payload.kind) return;
        this.play(payload.kind, payload.variant);
      });

      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          this.stopVoice();
          this._pauseBgm();
        } else if (this.bgmEnabled) {
          this._startBgm();
        }
      });
    }

    _bindUnlock() {
      const unlock = (event) => {
        // 点击标签还会触发复选框点击，只在开关切到开启时解锁声音。
        if (event.target.closest('.audio-switches') &&
            (event.type !== 'click' || !event.target.matches('input:checked'))) return;
        this._ensureContext();
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        if (this.bgmEnabled && !this.bgmTimer) {
          this._startBgm();
        }
      };
      document.addEventListener('click', unlock, true);
      document.addEventListener('keydown', unlock, { passive: true });
    }

    _ensureContext() {
      if (this.ctx) return this.ctx;
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      return this.ctx;
    }

    _endVoice() {
      this.speaking = null;
      this.voiceGapUntil = performance.now() + 1500;
      this._adjustMusic();
    }

    _adjustMusic() {
      const bgm = this.externalBgm;
      if (!bgm) return;
      cancelAnimationFrame(this.volumeFrame);
      const target = this._musicVolume();
      const initial = bgm.volume;
      const start = performance.now();
      const fade = now => {
        const t = Math.min(1, Math.max(0, (now - start) / 250));
        bgm.volume = initial + (target - initial) * t;
        if (t < 1) this.volumeFrame = requestAnimationFrame(fade);
      };
      this.volumeFrame = requestAnimationFrame(fade);
    }

    _musicVolume() {
      return this.cfg.masterVolume * 0.55 * (this.speaking ? 0.4 : 1);
    }

    stopVoice() {
      this.voice.pause();
      this.voiceGift = null;
      this._endVoice();
    }

    _say(name, priority) {
      if (this.speaking && this.voicePriority < priority) return;
      this.speaking = name;
      this.voicePriority = priority;
      this.voice.src = this.cfg.voices[name];
      this._adjustMusic();
      this.voice.play().catch(error => {
        if (error.name !== 'AbortError' && this.speaking === name) this._endVoice();
      });
    }

    _enterVoicePhase(race, now) {
      const previous = this.voicePhase;
      this.voicePhase = race.phase;
      if (this.speaking) {
        this.voice.pause();
        this._endVoice();
      }
      if (race.phase === 'idle') {
        this.almost = false;
        this.waiting = false;
        this.nextGuide = now + 1500;
        this.nextGiftGuide = Math.max(this.nextGiftGuide, now + this._guideDelay(this.cfg.giftGuideIntervalSec));
        this.intro = previous === 'podium' ? 'next' : 'welcome';
      } else if (race.phase === 'countdown') {
        if (race.phaseTimer > 1.8) this._say('ready', 0);
      } else if (race.phase === 'racing') {
        this.raceNumber++;
        this.raceGuideIndex = 0;
        this.raceCue = null;
        this.nextGiftGuide = Math.max(this.nextGiftGuide, now + 25000);
        if (race.elapsed < 1) this._say('go', 0);
        this.nextGuide = now + Math.max(0, 6 - race.elapsed) * 1000;
      } else if (race.phase === 'podium') {
        if (race.phaseTimer > 3) this._say(race.isNewRecord ? 'record' : 'winner', 0);
        this.nextGuide = now + 3500;
      }
    }

    updateVoice({ race, runners, maxRunners }, now) {
      if (!this.voiceEnabled || document.hidden || this.ctx?.state !== 'running') return;
      const phase = race.phase;
      const racing = phase === 'racing';
      const left = race.trackMeters - race.leaderDist;
      if (phase !== this.voicePhase) this._enterVoicePhase(race, now);
      if (phase === 'countdown' || (racing && race.graceTimer !== null)) return;

      if (racing) {
        const cue = raceCalls.find(call => left <= call.left);
        if (cue && cue !== this.raceCue) {
          this.raceCue = cue;
          const optional = cue.name === 'hold';
          // 快进或后台恢复时，跳过已经跑远的整百米提示。
          if (cue.left - left < 12 && (!optional || (!this.speaking && now >= this.voiceGapUntil))) {
            this._say(cue.name, optional ? 2 : 0);
            this.nextGuide = Math.max(this.nextGuide, now + 7000);
          }
        }
        if (left <= 100) return;
      }

      if (this.speaking || now < this.voiceGapUntil) return;
      // 留足合并时间，期间不抢先开始日常引导。颁奖最多追加一句。
      if (phase === 'podium' && (this.nextGuide === Infinity || race.phaseTimer < 3.5)) return;
      const gift = this.voiceGift;
      if (gift) {
        if (now < gift.due) return;
        this.voiceGift = null;
        if (now <= gift.expires) {
          this._say(gift.crowd ? 'crowd' : gift.count > 1 ? 'combo' : 'thanks', 1);
          if (phase === 'podium') this.nextGuide = Infinity;
          return;
        }
      }
      if (phase === 'podium') {
        if (now >= this.nextGuide) {
          this._say(race.rankings.length > 1 ? 'applause' : 'encourage', 2);
          this.nextGuide = Infinity;
        }
        return;
      }
      const waiting = phase === 'idle' && race.likes >= race.triggerLikes;
      if (waiting && !this.waiting) {
        this.waiting = true;
        this.nextGuide = now;
      }
      if (phase === 'idle' && !waiting && !this.almost && race.likes >= race.triggerLikes * 0.8) {
        this.almost = true;
        this._say('almost', 2);
        this.nextGuide = now + 8000;
        return;
      }
      if (now < this.nextGuide) return;
      const full = runners.length >= maxRunners;
      let line;
      if (waiting) {
        line = 'waiting';
      } else if (!racing && this.intro) {
        line = this.intro;
        this.intro = null;
        this.nextGuide = now + 8000;
        this._say(line, 3);
        return;
      } else if (now >= this.nextGiftGuide && runners.length && (!racing || this.raceGuideIndex > 0)) {
        const gifts = racing ? ['wand', 'ride'] : ['vehicles', 'leader'];
        line = gifts[(racing ? this.raceGiftIndex++ : this.idleGiftIndex++) % 2];
        this.nextGiftGuide = now + this._guideDelay(this.cfg.giftGuideIntervalSec);
      } else {
        const lines = racing
          ? ['boost', this.raceNumber % 2 ? 'likes' : 'chase', this.raceNumber % 2 ? 'late' : 'rank', 'cheer', 'rank']
          : runners.length
            ? [full ? 'full' : 'join', 'role', 'meter', 'outfit', 'find', 'animal', 'jump', 'walk', 'likeRace', 'likeJoin']
            : ['first', 'invite', 'likeJoin', 'join', 'meter'];
        const index = racing ? this.raceGuideIndex++ : this.guideIndex++;
        line = lines[index % lines.length];
        if (line === 'walk' && !runners.some(r => r.vehicleIndex)) line = 'find';
        if (line === 'chase' && runners.length < 2) line = 'likes';
        if (line === 'late' && (full || left <= 200)) line = 'cheer';
      }
      this._say(line, 3);
      this.nextGuide = now + this._guideDelay(this.cfg.voiceIntervalSec);
    }

    _guideDelay([min, max]) {
      return (min + Math.random() * (max - min)) * 1000;
    }

    setEnabled(next) {
      this.enabled = Boolean(next);
      if (this.enabled && this.ctx) {
        this.ctx.resume().then(() => this.play('join')).catch(() => {});
      }
      return this.enabled;
    }

    setBgmEnabled(next) {
      this.bgmEnabled = Boolean(next);
      if (this.bgmEnabled) {
        this._ensureContext();
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        this._startBgm();
      } else {
        this._pauseBgm();
        this.eventBus.emit('bgm:notice', '');
      }
      return this.bgmEnabled;
    }

    play(kind, variant) {
      if (!this.enabled || document.hidden) return;
      const nowMs = performance.now();
      const throttle = this.cfg.throttleMs || 120;
      const prev = this.lastPlayed.get(kind) || 0;
      if (nowMs - prev < throttle) return;
      this.lastPlayed.set(kind, nowMs);

      const url = this.cfg.urls && this.cfg.urls[kind];
      if (url) {
        this._playExternal(url);
        return;
      }

      const ctx = this._ensureContext();
      if (!ctx || ctx.state !== 'running') return;
      const t = ctx.currentTime + 0.005;
      const vol = this.cfg.masterVolume;

      switch (kind) {
        case 'boost':
          this._noiseBurst(ctx, t, 0.2, vol * 0.22, 1500);
          this._glide(ctx, 'triangle', 270, 960, t, 0.22, vol * 0.35);
          break;
        case 'finish':
          [587, 740, 880, 1175].forEach((hz, i) =>
            this._tone(ctx, 'triangle', hz, t + i * 0.11, i === 3 ? 0.65 : 0.23, vol * 0.46));
          break;
        case 'join':
          this._tone(ctx, 'triangle', 523.25, t, 0.09, vol * 0.42);
          this._tone(ctx, 'triangle', 659.25, t + 0.07, 0.14, vol * 0.48);
          break;
        case 'find':
          this._tone(ctx, 'sine', 659.25, t, 0.08, vol * 0.4);
          this._tone(ctx, 'sine', 880, t + 0.06, 0.16, vol * 0.46);
          break;
        case 'jump':
          this._glide(ctx, 'sine', 360, 680, t, 0.14, vol * 0.44);
          break;
        case 'transform':
          this._tone(ctx, 'triangle', 523.25, t, 0.07, vol * 0.36);
          this._tone(ctx, 'triangle', 659.25, t + 0.06, 0.07, vol * 0.38);
          this._tone(ctx, 'sine', 783.99, t + 0.12, 0.16, vol * 0.44);
          break;
        case 'firework':
          this._glide(ctx, 'triangle', 420, 920, t, 0.12, vol * 0.34);
          this._noiseBurst(ctx, t + 0.1, 0.14, vol * 0.32, 1800);
          break;
        case 'leader':
          this._tone(ctx, 'triangle', 523.25, t, 0.08, vol * 0.44);
          this._tone(ctx, 'triangle', 659.25, t + 0.08, 0.08, vol * 0.46);
          this._tone(ctx, 'triangle', 783.99, t + 0.16, 0.09, vol * 0.48);
          this._tone(ctx, 'triangle', 1046.5, t + 0.25, 0.26, vol * 0.56);
          break;
        case 'whistle':
          if (variant === 'round') {
            this._whistleBlast(ctx, t, 0.14, vol * 0.38);
            this._whistleBlast(ctx, t + 0.19, 0.32, vol * 0.42);
          } else {
            this._whistleBlast(ctx, t, 0.13, vol * 0.35);
            this._whistleBlast(ctx, t + 0.18, 0.13, vol * 0.35);
          }
          break;
        default:
          break;
      }
    }

    _playExternal(url) {
      const audio = new Audio(url);
      audio.volume = this.cfg.masterVolume;
      audio.play().catch(() => {});
    }

    _tone(ctx, type, freq, start, duration, gainPeak) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.001, gainPeak), start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    }

    _glide(ctx, type, fromFreq, toFreq, start, duration, gainPeak) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(fromFreq, start);
      osc.frequency.exponentialRampToValueAtTime(toFreq, start + duration);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.001, gainPeak), start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    }

    // 柔和体育哨声：带轻微高频颤音（模拟哨球振动），控制在舒适频段避免刺耳
    _whistleBlast(ctx, start, duration, gainPeak) {
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1950, start);
      osc.frequency.linearRampToValueAtTime(2150, start + 0.03);

      lfo.frequency.setValueAtTime(34, start);
      lfoGain.gain.setValueAtTime(55, start);
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.001, gainPeak), start + 0.02);
      gain.gain.setValueAtTime(Math.max(0.001, gainPeak), start + Math.max(0.03, duration - 0.04));
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      lfo.start(start);
      osc.stop(start + duration + 0.02);
      lfo.stop(start + duration + 0.02);
    }

    _noiseBurst(ctx, start, duration, gainPeak, filterFreq) {
      const len = Math.max(1, Math.floor(ctx.sampleRate * duration));
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(filterFreq, start);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(Math.max(0.001, gainPeak), start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(start);
      src.stop(start + duration + 0.02);
    }

    _startBgm() {
      if (this.bgmTimer || !this.bgmEnabled) return;
      const bgmUrl = this.cfg.urls && this.cfg.urls.bgm;
      if (bgmUrl) {
        if (!this.externalBgm) {
          this.externalBgm = new Audio(bgmUrl);
          this.externalBgm.loop = true;
          this.externalBgm.volume = this._musicVolume();
        }
        if (!this.externalBgm.paused) return;
        this.externalBgm.play().then(() => {
          this.eventBus.emit('bgm:notice', '');
        }).catch(error => {
          if (!this.bgmEnabled || document.hidden || error.name === 'AbortError') return;
          this.eventBus.emit('bgm:notice', error.name === 'NotAllowedError'
            ? '点击页面开启音乐' : '音乐播放失败，点击重试');
        });
        return;
      }

      // 125 BPM，八小节循环，旋律与低音沿用同一个节拍时钟。
      const bass = [146.83, 110, 123.47, 98, 146.83, 123.47, 98, 110];
      const tune = [66, 69, 71, 0, 64, 61, 64, 69, 71, 66, 62, 64, 67, 0, 66, 64,
                    62, 66, 69, 74, 73, 71, 66, 0, 67, 71, 69, 64, 61, 64, 62, 0];
      const stepMs = 480;
      const tickBeat = () => {
        if (!this.bgmEnabled || document.hidden) return;
        const ctx = this._ensureContext();
        if (!ctx || ctx.state !== 'running') return;
        const t = ctx.currentTime + 0.01;
        const vol = this.cfg.masterVolume;
        const beat = this.beatStep % tune.length;
        const root = bass[Math.floor(beat / 4)];
        this._tone(ctx, 'sine', beat % 4 === 2 ? root * 1.5 : root, t, 0.44, vol * 0.19);
        if (tune[beat]) {
          const hz = 440 * 2 ** ((tune[beat] - 69) / 12);
          this._tone(ctx, 'triangle', hz, t, 0.4, vol * 0.14);
          if (beat % 4 === 1) this._tone(ctx, 'sine', hz * 1.5, t + 0.24, 0.19, vol * 0.08);
        }

        if (beat % 2 === 0) {
          // 柔和低频脚步/小军鼓
          this._glide(ctx, 'sine', 150, 62, t, 0.09, vol * 0.34);
        } else {
          // 轻快木鱼反拍
          this._tone(ctx, 'triangle', beat === 3 || beat === 7 ? 740 : 620, t, 0.045, vol * 0.16);
        }
        this.beatStep++;
      };

      tickBeat();
      this.bgmTimer = setInterval(tickBeat, stepMs);
    }

    _pauseBgm() {
      if (this.bgmTimer) {
        clearInterval(this.bgmTimer);
        this.bgmTimer = null;
      }
      if (this.externalBgm) {
        this.externalBgm.pause();
      }
    }
  }

  LiveApp.SoundEngine = SoundEngine;
})(window);
