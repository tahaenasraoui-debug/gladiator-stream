/**
 * GLADIATOR STREAM - Procedural Web Audio SFX Engine
 * Zero external assets; OBS-safe (muted by default unless ?sound=true or toggled).
 */
(function initGladiatorAudio(globalScope) {
  'use strict';

  const AudioCtx = globalScope.AudioContext || globalScope.webkitAudioContext;
  let audioCtx = null;
  let masterGain = null;
  let compressor = null;
  let noiseBuffer = null;

  let enabled = false;
  try {
    if (globalScope.location && typeof globalScope.location.search === 'string') {
      const params = new URLSearchParams(globalScope.location.search);
      enabled = params.get('sound') === 'true';
    }
  } catch {
    enabled = false;
  }

  const lastPlayed = new Map();

  function canPlay(key, cooldownMs) {
    if (!enabled || !AudioCtx) return false;
    const now = performance.now();
    const prev = lastPlayed.get(key) || 0;
    if (now - prev < cooldownMs) return false;
    lastPlayed.set(key, now);
    return true;
  }

  function ensureContext() {
    if (!AudioCtx) return null;
    if (!audioCtx) {
      audioCtx = new AudioCtx();
      compressor = audioCtx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-16, audioCtx.currentTime);
      compressor.knee.setValueAtTime(18, audioCtx.currentTime);
      compressor.ratio.setValueAtTime(6, audioCtx.currentTime);
      compressor.attack.setValueAtTime(0.005, audioCtx.currentTime);
      compressor.release.setValueAtTime(0.15, audioCtx.currentTime);

      masterGain = audioCtx.createGain();
      masterGain.gain.setValueAtTime(0.28, audioCtx.currentTime);

      compressor.connect(masterGain);
      masterGain.connect(audioCtx.destination);
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function getNoiseBuffer(ctx) {
    if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
      return noiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 0.8);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    noiseBuffer = buffer;
    return noiseBuffer;
  }

  function playTone(opts) {
    const ctx = ensureContext();
    if (!ctx || !compressor) return;

    const startTime = ctx.currentTime + (opts.delay || 0);
    const duration = opts.duration || 0.15;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = opts.type || 'sine';
    osc.frequency.setValueAtTime(opts.freq || 440, startTime);
    if (opts.endFreq) {
      if (opts.exp) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), startTime + duration);
      } else {
        osc.frequency.linearRampToValueAtTime(opts.endFreq, startTime + duration);
      }
    }

    const peak = opts.gain ?? 0.3;
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peak, startTime + Math.min(0.015, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    if (opts.filterFreq) {
      const filter = ctx.createBiquadFilter();
      filter.type = opts.filterType || 'lowpass';
      filter.frequency.setValueAtTime(opts.filterFreq, startTime);
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(compressor);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  function playNoise(opts) {
    const ctx = ensureContext();
    if (!ctx || !compressor) return;

    const startTime = ctx.currentTime + (opts.delay || 0);
    const duration = opts.duration || 0.14;
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType || 'bandpass';
    filter.frequency.setValueAtTime(opts.freq || 1200, startTime);
    if (opts.endFreq) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, opts.endFreq), startTime + duration);
    }
    filter.Q.setValueAtTime(opts.q || 1.2, startTime);

    const gain = ctx.createGain();
    const peak = opts.gain ?? 0.25;
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peak, startTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(compressor);
    src.start(startTime);
    src.stop(startTime + duration + 0.02);
  }

  const GladiatorAudio = {
    unlock() {
      if (!enabled) return;
      ensureContext();
    },

    setEnabled(next) {
      enabled = Boolean(next);
      if (enabled) {
        ensureContext();
      }
      return enabled;
    },

    isEnabled() {
      return enabled;
    },

    playSpawn() {
      if (!canPlay('spawn', 80)) return;
      playTone({ type: 'triangle', freq: 392, endFreq: 587, duration: 0.14, gain: 0.22 });
      playTone({ type: 'sine', freq: 587, endFreq: 784, duration: 0.18, delay: 0.06, gain: 0.2 });
      playNoise({ filterType: 'highpass', freq: 1400, duration: 0.12, gain: 0.12 });
    },

    playAttack(role, isCrit) {
      if (!canPlay(`atk_${role}`, 45)) return;
      if (role === 'warrior') {
        playNoise({ filterType: 'bandpass', freq: 1800, endFreq: 520, duration: 0.11, q: 1.5, gain: 0.28 });
        playTone({ type: 'triangle', freq: 150, endFreq: 55, exp: true, duration: 0.1, gain: 0.32 });
      } else if (role === 'archer') {
        playTone({ type: 'triangle', freq: 620, endFreq: 210, exp: true, duration: 0.09, gain: 0.22 });
        playNoise({ filterType: 'bandpass', freq: 2600, endFreq: 1400, duration: 0.08, q: 2.4, gain: 0.16 });
      } else if (role === 'mage') {
        playTone({ type: 'sine', freq: 660, endFreq: 990, duration: 0.14, gain: 0.2 });
        playTone({ type: 'triangle', freq: 440, endFreq: 880, duration: 0.16, delay: 0.02, gain: 0.14 });
      } else {
        playNoise({ filterType: 'highpass', freq: 2400, endFreq: 900, duration: 0.07, gain: 0.22 });
        playTone({ type: 'sawtooth', freq: 520, endFreq: 240, exp: true, duration: 0.06, filterFreq: 1600, gain: 0.16 });
        playNoise({ filterType: 'highpass', freq: 2800, endFreq: 1100, duration: 0.07, delay: 0.055, gain: 0.2 });
      }

      if (isCrit && canPlay('crit', 55)) {
        playTone({ type: 'sine', freq: 880, endFreq: 1480, duration: 0.14, gain: 0.22 });
      }
    },

    playHeal() {
      if (!canPlay('heal', 80)) return;
      const notes = [523.25, 659.25, 783.99, 987.77];
      notes.forEach((freq, idx) => {
        playTone({ type: 'sine', freq, duration: 0.24, delay: idx * 0.045, gain: 0.16 });
      });
    },

    playTaunt() {
      if (!canPlay('taunt', 80)) return;
      playTone({ type: 'sawtooth', freq: 196, endFreq: 261.6, duration: 0.26, filterFreq: 720, gain: 0.24 });
      playTone({ type: 'triangle', freq: 293.66, endFreq: 392, duration: 0.22, delay: 0.06, gain: 0.18 });
      playNoise({ filterType: 'bandpass', freq: 950, duration: 0.09, q: 2.2, gain: 0.2 });
    },

    playDodge(isPerfect) {
      const key = isPerfect ? 'perfect_dodge' : 'dodge';
      if (!canPlay(key, 60)) return;
      playNoise({ filterType: 'bandpass', freq: 1600, endFreq: 550, duration: 0.14, q: 1.4, gain: 0.24 });
      if (isPerfect) {
        playTone({ type: 'sine', freq: 1046.5, endFreq: 1567.98, duration: 0.26, gain: 0.28 });
        playTone({ type: 'triangle', freq: 523.25, endFreq: 783.99, duration: 0.22, delay: 0.04, gain: 0.22 });
      }
    },

    playUltimate(role) {
      if (!canPlay('ult', 75)) return;
      if (role === 'warrior') {
        playTone({ type: 'sawtooth', freq: 140, endFreq: 36, exp: true, duration: 0.45, filterFreq: 540, gain: 0.42 });
        playNoise({ filterType: 'lowpass', freq: 650, endFreq: 140, duration: 0.42, gain: 0.36 });
        playTone({ type: 'triangle', freq: 220, endFreq: 440, duration: 0.28, delay: 0.06, gain: 0.24 });
      } else if (role === 'archer') {
        for (let i = 0; i < 5; i++) {
          playTone({ type: 'triangle', freq: 920 - i * 45, endFreq: 320, exp: true, duration: 0.12, delay: i * 0.055, gain: 0.2 });
          playNoise({ filterType: 'bandpass', freq: 2800, duration: 0.08, delay: i * 0.055, q: 2.0, gain: 0.14 });
        }
      } else if (role === 'mage') {
        playTone({ type: 'sine', freq: 980, endFreq: 180, exp: true, duration: 0.32, gain: 0.28 });
        playTone({ type: 'sawtooth', freq: 120, endFreq: 42, exp: true, duration: 0.42, delay: 0.18, filterFreq: 680, gain: 0.36 });
        playNoise({ filterType: 'lowpass', freq: 900, endFreq: 160, duration: 0.38, delay: 0.18, gain: 0.3 });
      } else {
        for (let i = 0; i < 4; i++) {
          playNoise({ filterType: 'highpass', freq: 2400, duration: 0.07, delay: i * 0.055, gain: 0.24 });
          playTone({ type: 'sawtooth', freq: 680 + i * 90, endFreq: 280, exp: true, duration: 0.08, delay: i * 0.055, filterFreq: 1900, gain: 0.2 });
        }
      }
    },

    playBossWindup() {
      if (!canPlay('windup', 80)) return;
      playTone({ type: 'sawtooth', freq: 85, endFreq: 195, duration: 0.48, filterFreq: 480, gain: 0.24 });
      playTone({ type: 'sine', freq: 170, endFreq: 310, duration: 0.45, delay: 0.04, gain: 0.16 });
    },

    playBossImpact(attackType) {
      if (!canPlay('boss_impact', 75)) return;
      const heavy = attackType === 'AOE_SLAM' || attackType === 'METEOR_RAIN' || attackType === 'BULL_CHARGE';
      playTone({ type: 'sine', freq: heavy ? 115 : 135, endFreq: 30, exp: true, duration: heavy ? 0.42 : 0.3, gain: heavy ? 0.46 : 0.36 });
      playNoise({ filterType: 'lowpass', freq: heavy ? 560 : 720, endFreq: 110, duration: heavy ? 0.38 : 0.26, gain: heavy ? 0.36 : 0.28 });
    },

    playBossStagger() {
      if (!canPlay('stagger', 80)) return;
      playNoise({ filterType: 'bandpass', freq: 1400, endFreq: 300, duration: 0.25, gain: 0.32 });
      playTone({ type: 'sawtooth', freq: 340, endFreq: 95, exp: true, duration: 0.35, filterFreq: 850, gain: 0.26 });
    },

    playPhaseShift() {
      if (!canPlay('phase', 80)) return;
      playTone({ type: 'sawtooth', freq: 146.83, endFreq: 146.83, duration: 0.55, filterFreq: 750, gain: 0.28 });
      playTone({ type: 'sawtooth', freq: 220, endFreq: 220, duration: 0.55, delay: 0.05, filterFreq: 950, gain: 0.24 });
      playTone({ type: 'triangle', freq: 440, endFreq: 587.33, duration: 0.45, delay: 0.1, gain: 0.22 });
    },

    playVictory() {
      if (!canPlay('victory', 80)) return;
      const fanfare = [
        { freq: 523.25, delay: 0, duration: 0.18 },
        { freq: 659.25, delay: 0.11, duration: 0.18 },
        { freq: 783.99, delay: 0.22, duration: 0.2 },
        { freq: 1046.5, delay: 0.34, duration: 0.52 }
      ];
      fanfare.forEach((n) => {
        playTone({ type: 'triangle', freq: n.freq, duration: n.duration, delay: n.delay, gain: 0.26 });
        playTone({ type: 'sine', freq: n.freq * 0.5, duration: n.duration, delay: n.delay, gain: 0.18 });
      });
    }
  };

  globalScope.GladiatorAudio = GladiatorAudio;
})(typeof window !== 'undefined' ? window : globalThis);
