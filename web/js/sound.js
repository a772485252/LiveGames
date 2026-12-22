(function (global) {
  'use strict';

  const LiveApp = (global.LiveApp = global.LiveApp || {});

  // 原生 Web Audio 治愈卡通音效 + 柔和跑操节拍器（零版权风险，config.audio.urls 填入授权音频即可无缝替换）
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

      this._bindUnlock();
      this.eventBus.on('sfx', (payload) => {
        if (!payload || !payload.kind) return;
        this.play(payload.kind, payload.variant);
      });

      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          this._pauseBgm();
        } else if (this.enabled && this.bgmEnabled) {
          this._startBgm();
        }
      });
    }

    _bindUnlock() {
      const unlock = () => {
        this._ensureContext();
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        if (this.enabled && this.bgmEnabled && !this.bgmTimer) {
          this._startBgm();
        }
      };
      document.addEventListener('pointerdown', unlock, { passive: true });
      document.addEventListener('keydown', unlock, { passive: true });
    }

    _ensureContext() {
      if (this.ctx) return this.ctx;
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      return this.ctx;
    }

    setEnabled(next) {
      this.enabled = Boolean(next);
      if (!this.enabled) {
        this._pauseBgm();
      } else {
        this._ensureContext();
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        if (this.bgmEnabled) this._startBgm();
      }
      return this.enabled;
    }

    setBgmEnabled(next) {
      this.bgmEnabled = Boolean(next);
      if (this.bgmEnabled) {
        this.enabled = true;
        this._ensureContext();
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        this._startBgm();
      } else {
        this._pauseBgm();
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
      if (this.bgmTimer || !this.enabled || !this.bgmEnabled) return;
      const bgmUrl = this.cfg.urls && this.cfg.urls.bgm;
      if (bgmUrl) {
        if (!this.externalBgm) {
          this.externalBgm = new Audio(bgmUrl);
          this.externalBgm.loop = true;
        }
        this.externalBgm.volume = this.cfg.masterVolume * 0.55;
        this.externalBgm.play().catch(() => {});
        return;
      }

      // 约 125 BPM 轻快跑操 4/4 拍：柔和底鼓 + 轻木鱼节拍，久听不累
      const stepMs = 480;
      const tickBeat = () => {
        if (!this.enabled || !this.bgmEnabled || document.hidden) return;
        const ctx = this._ensureContext();
        if (!ctx || ctx.state !== 'running') return;
        const t = ctx.currentTime + 0.01;
        const vol = this.cfg.masterVolume;
        const beat = this.beatStep % 8;

        if (beat % 2 === 0) {
          // 柔和低频脚步/小军鼓
          this._glide(ctx, 'sine', 150, 62, t, 0.09, vol * 0.34);
        } else {
          // 轻快木鱼反拍
          this._tone(ctx, 'triangle', beat === 3 || beat === 7 ? 740 : 620, t, 0.045, vol * 0.16);
        }
        if (beat === 0) {
          // 每 8 拍起音轻点一下，形成“一二三四、二二三四”律动
          this._tone(ctx, 'sine', 523.25, t, 0.06, vol * 0.12);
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
