// Pure Web Audio API procedural chiptune SFX and dark-dungeon synth loop

const BPM = 118;
const STEP_DURATION = 60 / BPM / 4; // 16th note duration in seconds (~0.1271s)
const TOTAL_STEPS = 64; // 4 bars of 16th notes
const LOOKAHEAD_MS = 38;
const SCHEDULE_AHEAD_SEC = 0.16;

// Frequencies (Hz) in D minor / harmonic minor
const NOTE = {
  A1: 55.0,
  Bb1: 58.27,
  C2: 65.41,
  Cs2: 69.3,
  D2: 73.42,
  E2: 82.41,
  F2: 87.31,
  G2: 98.0,
  A2: 110.0,
  Bb2: 116.54,
  C3: 130.81,
  Cs3: 138.59,
  D3: 146.83,
  E3: 164.81,
  F3: 174.61,
  G3: 196.0,
  A3: 220.0,
  Bb3: 233.08,
  C4: 261.63,
  Cs4: 277.18,
  D4: 293.66,
  E4: 329.63,
  F4: 349.23,
  Fs4: 369.99,
  G4: 392.0,
  A4: 440.0,
  Bb4: 466.16,
  B4: 493.88,
  C5: 523.25,
  Cs5: 554.37,
  D5: 587.33,
  E5: 659.25,
  F5: 698.46,
  Fs5: 739.99,
  G5: 783.99,
  A5: 880.0,
  Bb5: 932.33,
  B5: 987.77,
  C6: 1046.5,
  Cs6: 1108.73,
  D6: 1174.66,
  E6: 1318.51,
  F6: 1396.91,
  Fs6: 1479.98,
  A6: 1760.0
};

// 4-bar progression: Dm -> Bb -> Gm -> A7 (harmonic minor tension)
const BAR_BASS = [
  // Bar 0: Dm
  [NOTE.D2, 0, NOTE.D2, 0, NOTE.D3, 0, NOTE.A2, 0, NOTE.D2, 0, NOTE.F2, 0, NOTE.A2, 0, NOTE.G2, 0],
  // Bar 1: Bb
  [NOTE.Bb1, 0, NOTE.Bb1, 0, NOTE.Bb2, 0, NOTE.F2, 0, NOTE.Bb1, 0, NOTE.D2, 0, NOTE.F2, 0, NOTE.E2, 0],
  // Bar 2: Gm
  [NOTE.G2, 0, NOTE.G2, 0, NOTE.G3, 0, NOTE.D3, 0, NOTE.G2, 0, NOTE.Bb2, 0, NOTE.D3, 0, NOTE.C3, 0],
  // Bar 3: A7
  [NOTE.A1, 0, NOTE.A1, 0, NOTE.A2, 0, NOTE.E2, 0, NOTE.A1, 0, NOTE.Cs2, 0, NOTE.E2, 0, NOTE.G2, 0]
];

const BAR_ARP = [
  // Bar 0: Dm
  [NOTE.D4, NOTE.F4, NOTE.A4, NOTE.D5, NOTE.A4, NOTE.F4, NOTE.D4, NOTE.A4, NOTE.D4, NOTE.F4, NOTE.A4, NOTE.E5, NOTE.D5, NOTE.A4, NOTE.F4, NOTE.E4],
  // Bar 1: Bb
  [NOTE.Bb3, NOTE.D4, NOTE.F4, NOTE.Bb4, NOTE.F4, NOTE.D4, NOTE.Bb3, NOTE.F4, NOTE.D4, NOTE.F4, NOTE.Bb4, NOTE.D5, NOTE.Bb4, NOTE.F4, NOTE.D4, NOTE.F4],
  // Bar 2: Gm
  [NOTE.G3, NOTE.Bb3, NOTE.D4, NOTE.G4, NOTE.D4, NOTE.Bb3, NOTE.G3, NOTE.D4, NOTE.Bb3, NOTE.D4, NOTE.G4, NOTE.Bb4, NOTE.A4, NOTE.G4, NOTE.D4, NOTE.Bb3],
  // Bar 3: A7
  [NOTE.A3, NOTE.Cs4, NOTE.E4, NOTE.A4, NOTE.E4, NOTE.Cs4, NOTE.A3, NOTE.E4, NOTE.A3, NOTE.E4, NOTE.G4, NOTE.Cs5, NOTE.Bb4, NOTE.A4, NOTE.G4, NOTE.E4]
];

// Subtle haunting lead motif (sparse)
const LEAD_MOTIF = new Map([
  [0, [NOTE.A4, 3]],
  [4, [NOTE.F4, 2]],
  [8, [NOTE.D4, 4]],
  [14, [NOTE.E4, 2]],
  [16, [NOTE.F4, 3]],
  [20, [NOTE.D4, 2]],
  [24, [NOTE.Bb3, 4]],
  [30, [NOTE.C4, 2]],
  [32, [NOTE.D4, 3]],
  [36, [NOTE.G4, 2]],
  [40, [NOTE.Bb4, 3]],
  [44, [NOTE.A4, 2]],
  [48, [NOTE.G4, 2]],
  [52, [NOTE.E4, 2]],
  [56, [NOTE.Cs4, 4]],
  [62, [NOTE.E4, 2]]
]);

const XP_SCALE = [NOTE.D5, NOTE.F5, NOTE.G5, NOTE.A5, NOTE.C6, NOTE.D6];

function getNowMs() {
  return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
}

export function createAudio(initialMuted = false) {
  let muted = Boolean(initialMuted);
  let ctx = null;
  let masterGain = null;
  let sfxGain = null;
  let musicGain = null;
  let compressor = null;
  let noiseBuffer = null;

  let musicTimer = null;
  let musicWanted = false;
  let musicStep = 0;
  let nextNoteTime = 0;

  let xpStreak = 0;
  let lastXpTime = 0;
  let goldStreak = 0;
  let lastGoldTime = 0;

  const lastPlayed = new Map();

  function getAudioContextClass() {
    if (typeof globalThis === 'undefined') return null;
    return globalThis.AudioContext || globalThis.webkitAudioContext || null;
  }

  function buildNoiseBuffer(audioCtx) {
    const length = Math.floor(audioCtx.sampleRate * 1.0);
    const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  function ensureContext() {
    if (ctx) return ctx;
    const AudioCtx = getAudioContextClass();
    if (!AudioCtx) return null;

    try {
      ctx = new AudioCtx();
    } catch {
      return null;
    }

    compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 16;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.12;

    masterGain = ctx.createGain();
    masterGain.gain.value = muted ? 0 : 0.72;

    sfxGain = ctx.createGain();
    sfxGain.gain.value = 0.9;

    musicGain = ctx.createGain();
    musicGain.gain.value = 0.22;

    sfxGain.connect(compressor);
    musicGain.connect(compressor);
    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);

    noiseBuffer = buildNoiseBuffer(ctx);
    return ctx;
  }

  function canPlay(key, minGapMs) {
    const now = getNowMs();
    const prev = lastPlayed.get(key) || 0;
    if (now - prev < minGapMs) return false;
    lastPlayed.set(key, now);
    return true;
  }

  function readyForSfx() {
    if (muted) return null;
    const c = ensureContext();
    if (!c) return null;
    if (c.state === 'suspended') {
      // Silently attempt resume in case user already interacted earlier
      c.resume().catch(() => {});
      if (c.state === 'suspended') return null;
    }
    return c;
  }

  function safeStop(node, time) {
    try {
      node.stop(time);
    } catch {
      // Ignore already-stopped nodes.
    }
  }

  function playTone(c, dest, {
    type = 'square',
    freq = 440,
    endFreq = null,
    startTime = null,
    duration = 0.1,
    volume = 0.2,
    attack = 0.004,
    hold = 0,
    detune = 0,
    filterType = null,
    filterFreq = 2000,
    filterEndFreq = null,
    filterQ = 1
  }) {
    const t0 = startTime !== null ? startTime : c.currentTime;
    const tEnd = t0 + Math.max(0.015, duration);
    const peak = Math.max(0.001, volume);

    const osc = c.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), tEnd);
    }
    if (detune) {
      osc.detune.setValueAtTime(detune, t0);
    }

    const gain = c.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(peak, t0 + Math.min(attack, duration * 0.4));
    if (hold > 0 && t0 + attack + hold < tEnd) {
      gain.gain.setValueAtTime(peak, t0 + attack + hold);
    }
    gain.gain.exponentialRampToValueAtTime(0.0001, tEnd);

    let tail = osc;
    if (filterType) {
      const filter = c.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(Math.max(40, filterFreq), t0);
      if (filterEndFreq !== null) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(40, filterEndFreq), tEnd);
      }
      filter.Q.value = filterQ;
      osc.connect(filter);
      tail = filter;
    }

    tail.connect(gain);
    gain.connect(dest);

    osc.start(t0);
    safeStop(osc, tEnd + 0.02);
  }

  function playNoise(c, dest, {
    startTime = null,
    duration = 0.08,
    volume = 0.2,
    attack = 0.003,
    filterType = 'bandpass',
    filterFreq = 1200,
    filterEndFreq = null,
    filterQ = 1.2,
    playbackRate = 1
  }) {
    if (!noiseBuffer) return;
    const t0 = startTime !== null ? startTime : c.currentTime;
    const tEnd = t0 + Math.max(0.015, duration);
    const peak = Math.max(0.001, volume);

    const src = c.createBufferSource();
    src.buffer = noiseBuffer;
    src.playbackRate.value = playbackRate;

    const filter = c.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(40, filterFreq), t0);
    if (filterEndFreq !== null) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, filterEndFreq), tEnd);
    }
    filter.Q.value = filterQ;

    const gain = c.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(peak, t0 + Math.min(attack, duration * 0.35));
    gain.gain.exponentialRampToValueAtTime(0.0001, tEnd);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    src.start(t0);
    safeStop(src, tEnd + 0.02);
  }

  function scheduleMusicStep(c, step, time) {
    const bar = Math.floor(step / 16) % 4;
    const beatInBar = step % 16;

    // 1. Driving dungeon bass (lowpassed sawtooth)
    const bassFreq = BAR_BASS[bar][beatInBar];
    if (bassFreq > 0) {
      playTone(c, musicGain, {
        type: 'sawtooth',
        freq: bassFreq,
        startTime: time,
        duration: STEP_DURATION * 1.45,
        volume: beatInBar % 4 === 0 ? 0.3 : 0.22,
        attack: 0.006,
        filterType: 'lowpass',
        filterFreq: beatInBar % 4 === 0 ? 520 : 380,
        filterEndFreq: 160,
        filterQ: 2.2
      });
    }

    // 2. Pulsing dark-dungeon arpeggio
    const arpFreq = BAR_ARP[bar][beatInBar];
    if (arpFreq > 0) {
      playTone(c, musicGain, {
        type: 'triangle',
        freq: arpFreq,
        startTime: time,
        duration: STEP_DURATION * 0.85,
        volume: beatInBar % 4 === 0 ? 0.14 : 0.095,
        attack: 0.004,
        filterType: 'lowpass',
        filterFreq: 1450,
        filterEndFreq: 750
      });
    }

    // 3. Sparse haunting square melody motif
    const lead = LEAD_MOTIF.get(step);
    if (lead) {
      const [freq, lenSteps] = lead;
      playTone(c, musicGain, {
        type: 'square',
        freq,
        startTime: time,
        duration: STEP_DURATION * lenSteps * 0.92,
        volume: 0.075,
        attack: 0.014,
        hold: STEP_DURATION * lenSteps * 0.35,
        filterType: 'lowpass',
        filterFreq: 1100,
        filterEndFreq: 540,
        filterQ: 1.5
      });
    }

    // 4. Subtle retro dungeon kick & hi-hat pulse
    if (beatInBar % 4 === 0) {
      playTone(c, musicGain, {
        type: 'sine',
        freq: beatInBar === 0 ? 112 : 96,
        endFreq: 36,
        startTime: time,
        duration: 0.11,
        volume: beatInBar === 0 ? 0.34 : 0.24,
        attack: 0.002
      });
    } else if (beatInBar % 4 === 2) {
      playNoise(c, musicGain, {
        startTime: time,
        duration: 0.032,
        volume: 0.075,
        filterType: 'highpass',
        filterFreq: 4200,
        filterQ: 0.9
      });
    }
    if (beatInBar === 12 || beatInBar === 4) {
      playNoise(c, musicGain, {
        startTime: time,
        duration: 0.055,
        volume: 0.11,
        filterType: 'bandpass',
        filterFreq: 1650,
        filterEndFreq: 700,
        filterQ: 1.4
      });
    }
  }

  function musicTick() {
    if (!musicWanted || muted || !ctx || ctx.state !== 'running') return;
    if (nextNoteTime < ctx.currentTime - 0.15) {
      nextNoteTime = ctx.currentTime + 0.03;
    }
    while (nextNoteTime < ctx.currentTime + SCHEDULE_AHEAD_SEC) {
      scheduleMusicStep(ctx, musicStep, nextNoteTime);
      musicStep = (musicStep + 1) % TOTAL_STEPS;
      nextNoteTime += STEP_DURATION;
    }
  }

  function startScheduler() {
    if (musicTimer !== null) return;
    if (!ctx) return;
    nextNoteTime = ctx.currentTime + 0.04;
    musicTimer = setInterval(musicTick, LOOKAHEAD_MS);
  }

  function stopScheduler() {
    if (musicTimer !== null) {
      clearInterval(musicTimer);
      musicTimer = null;
    }
  }

  function applyMasterMute() {
    if (!masterGain || !ctx) return;
    const now = ctx.currentTime;
    try {
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, now, 0.02);
    } catch {
      masterGain.gain.value = muted ? 0 : 0.72;
    }
  }

  return {
    unlock() {
      const c = ensureContext();
      if (!c) return;
      if (c.state === 'suspended') {
        c.resume().then(() => {
          applyMasterMute();
          if (musicWanted && !muted) startScheduler();
        }).catch(() => {});
      } else {
        applyMasterMute();
        if (musicWanted && !muted) startScheduler();
      }
    },

    setMuted(nextMuted) {
      muted = Boolean(nextMuted);
      applyMasterMute();
      if (muted) {
        stopScheduler();
      } else if (musicWanted && ctx && ctx.state === 'running') {
        startScheduler();
      }
    },

    isMuted() {
      return muted;
    },

    toggleMute() {
      this.setMuted(!muted);
      return muted;
    },

    startMusic() {
      musicWanted = true;
      if (muted) return;
      const c = ensureContext();
      if (!c) return;
      if (c.state === 'running') {
        startScheduler();
      } else {
        c.resume().then(() => {
          if (musicWanted && !muted) startScheduler();
        }).catch(() => {});
      }
    },

    stopMusic() {
      musicWanted = false;
      stopScheduler();
      musicStep = 0;
    },

    playBonk(heavy = false) {
      const c = readyForSfx();
      if (!c || !canPlay(heavy ? 'bonk_heavy' : 'bonk', heavy ? 48 : 55)) return;
      const now = c.currentTime;
      const jitter = 0.94 + Math.random() * 0.12;

      // Woody hollow pitch-drop body
      playTone(c, sfxGain, {
        type: 'triangle',
        freq: (heavy ? 245 : 345) * jitter,
        endFreq: (heavy ? 54 : 88) * jitter,
        startTime: now,
        duration: heavy ? 0.145 : 0.095,
        volume: heavy ? 0.48 : 0.36,
        attack: 0.002
      });

      // Comic slap knock ping
      playTone(c, sfxGain, {
        type: 'square',
        freq: (heavy ? 720 : 590) * jitter,
        endFreq: (heavy ? 185 : 225) * jitter,
        startTime: now,
        duration: heavy ? 0.055 : 0.036,
        volume: heavy ? 0.2 : 0.14,
        attack: 0.001,
        filterType: 'bandpass',
        filterFreq: heavy ? 1100 : 1250,
        filterQ: 2.0
      });

      // Crisp slap transient
      playNoise(c, sfxGain, {
        startTime: now,
        duration: heavy ? 0.068 : 0.042,
        volume: heavy ? 0.3 : 0.21,
        filterType: 'bandpass',
        filterFreq: heavy ? 1650 : 1900,
        filterEndFreq: 620,
        filterQ: 1.5
      });

      if (heavy) {
        // Extra sub-thump for Mega Bonk Bat / chain slam
        playTone(c, sfxGain, {
          type: 'sine',
          freq: 132,
          endFreq: 38,
          startTime: now,
          duration: 0.2,
          volume: 0.42,
          attack: 0.003
        });
      }
    },

    playSlash(crit = false) {
      const c = readyForSfx();
      if (!c || !canPlay(crit ? 'slash_crit' : 'slash', 50)) return;
      const now = c.currentTime;
      const jitter = 0.95 + Math.random() * 0.1;

      // Crisp metallic air swoosh
      playNoise(c, sfxGain, {
        startTime: now,
        duration: crit ? 0.13 : 0.105,
        volume: crit ? 0.28 : 0.21,
        filterType: 'highpass',
        filterFreq: 2800 * jitter,
        filterEndFreq: 750,
        filterQ: 1.6
      });

      // Blade ring
      playTone(c, sfxGain, {
        type: 'sawtooth',
        freq: (crit ? 920 : 680) * jitter,
        endFreq: (crit ? 260 : 210) * jitter,
        startTime: now,
        duration: 0.095,
        volume: crit ? 0.14 : 0.1,
        attack: 0.003,
        filterType: 'bandpass',
        filterFreq: crit ? 2200 : 1600,
        filterEndFreq: 600,
        filterQ: 2.2
      });

      if (crit) {
        playTone(c, sfxGain, {
          type: 'triangle',
          freq: 1318.5 * jitter,
          endFreq: 1760 * jitter,
          startTime: now + 0.012,
          duration: 0.12,
          volume: 0.16,
          attack: 0.003
        });
      }
    },

    playHammer() {
      const c = readyForSfx();
      if (!c || !canPlay('hammer', 65)) return;
      const now = c.currentTime;

      // Deep booming sub slam
      playTone(c, sfxGain, {
        type: 'sine',
        freq: 165,
        endFreq: 32,
        startTime: now,
        duration: 0.34,
        volume: 0.56,
        attack: 0.003
      });

      // Gritty anvil crunch
      playTone(c, sfxGain, {
        type: 'square',
        freq: 140,
        endFreq: 42,
        startTime: now,
        duration: 0.2,
        volume: 0.22,
        attack: 0.002,
        filterType: 'lowpass',
        filterFreq: 540,
        filterEndFreq: 120
      });

      // Heavy stone thud + crack
      playNoise(c, sfxGain, {
        startTime: now,
        duration: 0.26,
        volume: 0.34,
        filterType: 'lowpass',
        filterFreq: 820,
        filterEndFreq: 110,
        filterQ: 1.0
      });
      playNoise(c, sfxGain, {
        startTime: now,
        duration: 0.06,
        volume: 0.18,
        filterType: 'highpass',
        filterFreq: 2100
      });
    },

    playFireball() {
      const c = readyForSfx();
      if (!c || !canPlay('fireball', 65)) return;
      const now = c.currentTime;
      const jitter = 0.92 + Math.random() * 0.16;

      playNoise(c, sfxGain, {
        startTime: now,
        duration: 0.16,
        volume: 0.22,
        filterType: 'bandpass',
        filterFreq: 520 * jitter,
        filterEndFreq: 1550 * jitter,
        filterQ: 1.8
      });
      playTone(c, sfxGain, {
        type: 'triangle',
        freq: 520 * jitter,
        endFreq: 210 * jitter,
        startTime: now,
        duration: 0.12,
        volume: 0.14,
        attack: 0.004
      });
    },

    playExplosion() {
      const c = readyForSfx();
      if (!c || !canPlay('explosion', 75)) return;
      const now = c.currentTime;
      const jitter = 0.9 + Math.random() * 0.2;

      playTone(c, sfxGain, {
        type: 'sine',
        freq: 128 * jitter,
        endFreq: 28,
        startTime: now,
        duration: 0.34,
        volume: 0.42,
        attack: 0.003
      });
      playNoise(c, sfxGain, {
        startTime: now,
        duration: 0.38,
        volume: 0.36,
        filterType: 'lowpass',
        filterFreq: 1250 * jitter,
        filterEndFreq: 95,
        filterQ: 0.9
      });
      playTone(c, sfxGain, {
        type: 'sawtooth',
        freq: 92 * jitter,
        endFreq: 30,
        startTime: now + 0.015,
        duration: 0.22,
        volume: 0.16,
        filterType: 'lowpass',
        filterFreq: 340,
        filterEndFreq: 90
      });
    },

    playSlam() {
      const c = readyForSfx();
      if (!c || !canPlay('slam', 90)) return;
      const now = c.currentTime;

      // Rapid descending stomp
      playTone(c, sfxGain, {
        type: 'triangle',
        freq: 330,
        endFreq: 85,
        startTime: now,
        duration: 0.065,
        volume: 0.24,
        attack: 0.002
      });

      const impact = now + 0.03;
      // Twin seismic sub boom
      playTone(c, sfxGain, {
        type: 'sine',
        freq: 150,
        endFreq: 28,
        startTime: impact,
        duration: 0.42,
        volume: 0.58,
        attack: 0.003
      });
      playTone(c, sfxGain, {
        type: 'triangle',
        freq: 96,
        endFreq: 24,
        startTime: impact,
        duration: 0.36,
        volume: 0.36,
        attack: 0.002
      });

      // Rolling shockwave rubble
      playNoise(c, sfxGain, {
        startTime: impact,
        duration: 0.42,
        volume: 0.38,
        filterType: 'lowpass',
        filterFreq: 960,
        filterEndFreq: 85,
        filterQ: 1.2
      });
      playTone(c, sfxGain, {
        type: 'square',
        freq: 185,
        endFreq: 55,
        startTime: impact,
        duration: 0.12,
        volume: 0.14,
        filterType: 'lowpass',
        filterFreq: 420
      });
    },

    playDash() {
      const c = readyForSfx();
      if (!c || !canPlay('dash', 70)) return;
      const now = c.currentTime;

      playNoise(c, sfxGain, {
        startTime: now,
        duration: 0.14,
        volume: 0.22,
        filterType: 'bandpass',
        filterFreq: 900,
        filterEndFreq: 2400,
        filterQ: 1.6
      });
      playTone(c, sfxGain, {
        type: 'sine',
        freq: 270,
        endFreq: 540,
        startTime: now,
        duration: 0.11,
        volume: 0.12,
        attack: 0.005
      });
    },

    playJump() {
      const c = readyForSfx();
      if (!c || !canPlay('jump', 70)) return;
      const now = c.currentTime;

      playTone(c, sfxGain, {
        type: 'square',
        freq: 190,
        endFreq: 510,
        startTime: now,
        duration: 0.13,
        volume: 0.13,
        attack: 0.004,
        filterType: 'lowpass',
        filterFreq: 1800
      });
      playTone(c, sfxGain, {
        type: 'triangle',
        freq: 240,
        endFreq: 580,
        startTime: now + 0.015,
        duration: 0.12,
        volume: 0.16,
        attack: 0.004
      });
    },

    playEnemyHit(crit = false) {
      const c = readyForSfx();
      if (!c || !canPlay('enemyHit', 38)) return;
      const now = c.currentTime;
      const jitter = 0.9 + Math.random() * 0.22;

      playTone(c, sfxGain, {
        type: crit ? 'square' : 'triangle',
        freq: (crit ? 360 : 215) * jitter,
        endFreq: (crit ? 115 : 95) * jitter,
        startTime: now,
        duration: crit ? 0.075 : 0.055,
        volume: crit ? 0.22 : 0.16,
        attack: 0.002,
        filterType: 'lowpass',
        filterFreq: crit ? 2200 : 1100
      });

      if (crit) {
        playTone(c, sfxGain, {
          type: 'triangle',
          freq: 1046 * jitter,
          endFreq: 1480 * jitter,
          startTime: now,
          duration: 0.09,
          volume: 0.15,
          attack: 0.002
        });
      }
    },

    playEnemyDeath(boss = false) {
      const c = readyForSfx();
      if (!c || !canPlay(boss ? 'bossDeath' : 'enemyDeath', boss ? 150 : 48)) return;
      const now = c.currentTime;

      if (boss) {
        // Multi-burst dramatic boss defeat
        for (let i = 0; i < 3; i++) {
          const t = now + i * 0.11;
          playNoise(c, sfxGain, {
            startTime: t,
            duration: 0.34,
            volume: 0.34 - i * 0.05,
            filterType: 'lowpass',
            filterFreq: 1400 - i * 250,
            filterEndFreq: 90
          });
          playTone(c, sfxGain, {
            type: 'sine',
            freq: 140 - i * 18,
            endFreq: 26,
            startTime: t,
            duration: 0.32,
            volume: 0.42
          });
        }
        playTone(c, sfxGain, {
          type: 'sawtooth',
          freq: NOTE.D3,
          endFreq: NOTE.D2,
          startTime: now,
          duration: 0.55,
          volume: 0.2,
          filterType: 'lowpass',
          filterFreq: 900,
          filterEndFreq: 180
        });
        [NOTE.D5, NOTE.F5, NOTE.A5, NOTE.D6].forEach((f, idx) => {
          playTone(c, sfxGain, {
            type: 'triangle',
            freq: f,
            startTime: now + 0.28 + idx * 0.06,
            duration: 0.28,
            volume: 0.18
          });
        });
        return;
      }

      const jitter = 0.9 + Math.random() * 0.2;
      playTone(c, sfxGain, {
        type: 'square',
        freq: 280 * jitter,
        endFreq: 72 * jitter,
        startTime: now,
        duration: 0.095,
        volume: 0.15,
        filterType: 'lowpass',
        filterFreq: 1100,
        filterEndFreq: 260
      });
      playNoise(c, sfxGain, {
        startTime: now,
        duration: 0.085,
        volume: 0.16,
        filterType: 'bandpass',
        filterFreq: 850 * jitter,
        filterEndFreq: 280
      });
    },

    playPlayerHit() {
      const c = readyForSfx();
      if (!c || !canPlay('playerHit', 110)) return;
      const now = c.currentTime;

      playTone(c, sfxGain, {
        type: 'sawtooth',
        freq: 235,
        endFreq: 68,
        startTime: now,
        duration: 0.18,
        volume: 0.3,
        attack: 0.002,
        filterType: 'lowpass',
        filterFreq: 980,
        filterEndFreq: 180
      });
      playNoise(c, sfxGain, {
        startTime: now,
        duration: 0.1,
        volume: 0.24,
        filterType: 'bandpass',
        filterFreq: 680,
        filterEndFreq: 220
      });
    },

    playWitchZap() {
      const c = readyForSfx();
      if (!c || !canPlay('witchZap', 70)) return;
      const now = c.currentTime;
      const dur = 0.18;

      const osc = c.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.exponentialRampToValueAtTime(300, now + dur);

      const lfo = c.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(34, now);
      const lfoGain = c.createGain();
      lfoGain.gain.setValueAtTime(110, now);
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      const filter = c.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1600, now);
      filter.frequency.exponentialRampToValueAtTime(620, now + dur);
      filter.Q.value = 3.2;

      const gain = c.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.18, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(sfxGain);

      osc.start(now);
      lfo.start(now);
      safeStop(osc, now + dur + 0.02);
      safeStop(lfo, now + dur + 0.02);
    },

    playCrateBreak() {
      const c = readyForSfx();
      if (!c || !canPlay('crateBreak', 60)) return;
      const now = c.currentTime;

      playTone(c, sfxGain, {
        type: 'triangle',
        freq: 210,
        endFreq: 68,
        startTime: now,
        duration: 0.09,
        volume: 0.25
      });
      playNoise(c, sfxGain, {
        startTime: now,
        duration: 0.065,
        volume: 0.24,
        filterType: 'bandpass',
        filterFreq: 1350,
        filterEndFreq: 480,
        filterQ: 1.6
      });
      playNoise(c, sfxGain, {
        startTime: now + 0.032,
        duration: 0.07,
        volume: 0.18,
        filterType: 'bandpass',
        filterFreq: 1850,
        filterEndFreq: 750,
        filterQ: 1.8
      });
    },

    playPickup(kind = 'xp') {
      const c = readyForSfx();
      if (!c) return;
      const now = c.currentTime;
      const nowMs = getNowMs();

      if (kind === 'xp') {
        if (!canPlay('pickup_xp', 42)) return;
        xpStreak = nowMs - lastXpTime < 450 ? Math.min(xpStreak + 1, XP_SCALE.length - 1) : 0;
        lastXpTime = nowMs;
        const freq = XP_SCALE[xpStreak];
        playTone(c, sfxGain, {
          type: 'triangle',
          freq,
          endFreq: freq * 1.12,
          startTime: now,
          duration: 0.085,
          volume: 0.17,
          attack: 0.002
        });
        playTone(c, sfxGain, {
          type: 'sine',
          freq: freq * 2,
          startTime: now + 0.018,
          duration: 0.06,
          volume: 0.08,
          attack: 0.002
        });
        return;
      }

      if (kind === 'gold') {
        if (!canPlay('pickup_gold', 55)) return;
        goldStreak = nowMs - lastGoldTime < 650 ? Math.min(goldStreak + 1, 4) : 0;
        lastGoldTime = nowMs;
        const mult = Math.pow(1.06, goldStreak);
        playTone(c, sfxGain, {
          type: 'square',
          freq: NOTE.B5 * mult,
          startTime: now,
          duration: 0.055,
          volume: 0.12,
          attack: 0.002,
          filterType: 'lowpass',
          filterFreq: 3200
        });
        playTone(c, sfxGain, {
          type: 'square',
          freq: NOTE.E6 * mult,
          startTime: now + 0.048,
          duration: 0.13,
          volume: 0.13,
          attack: 0.002,
          filterType: 'lowpass',
          filterFreq: 3600
        });
        return;
      }

      if (kind === 'heal') {
        if (!canPlay('pickup_heal', 90)) return;
        [NOTE.D5, NOTE.Fs5, NOTE.A5, NOTE.D6].forEach((f, idx) => {
          playTone(c, sfxGain, {
            type: 'triangle',
            freq: f,
            startTime: now + idx * 0.055,
            duration: 0.18,
            volume: 0.19,
            attack: 0.006
          });
        });
        return;
      }

      if (kind === 'magnet') {
        if (!canPlay('pickup_magnet', 110)) return;
        playTone(c, sfxGain, {
          type: 'sine',
          freq: NOTE.D4,
          endFreq: NOTE.D6,
          startTime: now,
          duration: 0.28,
          volume: 0.2,
          attack: 0.008
        });
        [NOTE.A4, NOTE.D5, NOTE.F5, NOTE.A5].forEach((f, idx) => {
          playTone(c, sfxGain, {
            type: 'triangle',
            freq: f,
            startTime: now + idx * 0.05,
            duration: 0.18,
            volume: 0.14,
            attack: 0.005
          });
        });
        return;
      }

      if (kind === 'chest') {
        if (!canPlay('pickup_chest', 140)) return;
        [NOTE.D5, NOTE.F5, NOTE.A5, NOTE.D6, NOTE.F6].forEach((f, idx) => {
          playTone(c, sfxGain, {
            type: idx === 4 ? 'square' : 'triangle',
            freq: f,
            startTime: now + idx * 0.06,
            duration: idx === 4 ? 0.36 : 0.16,
            volume: idx === 4 ? 0.16 : 0.2,
            attack: 0.004,
            filterType: 'lowpass',
            filterFreq: 3800
          });
        });
      }
    },

    playLevelUp() {
      const c = readyForSfx();
      if (!c || !canPlay('levelUp', 150)) return;
      const now = c.currentTime;
      const seq = [NOTE.D5, NOTE.F5, NOTE.A5, NOTE.D6, NOTE.E6, NOTE.F6];
      seq.forEach((f, idx) => {
        const t = now + idx * 0.062;
        playTone(c, sfxGain, {
          type: 'square',
          freq: f,
          startTime: t,
          duration: idx === seq.length - 1 ? 0.34 : 0.12,
          volume: 0.13,
          attack: 0.004,
          filterType: 'lowpass',
          filterFreq: 2800
        });
        playTone(c, sfxGain, {
          type: 'triangle',
          freq: f / 2,
          startTime: t,
          duration: idx === seq.length - 1 ? 0.36 : 0.14,
          volume: 0.16,
          attack: 0.004
        });
      });
    },

    playEvolve() {
      const c = readyForSfx();
      if (!c || !canPlay('evolve', 200)) return;
      const now = c.currentTime;

      // Rising heroic bass pedal
      playTone(c, sfxGain, {
        type: 'sawtooth',
        freq: NOTE.D3,
        endFreq: NOTE.A3,
        startTime: now,
        duration: 0.52,
        volume: 0.15,
        filterType: 'lowpass',
        filterFreq: 900,
        filterEndFreq: 2200
      });

      const arp = [NOTE.D4, NOTE.Fs4, NOTE.A4, NOTE.D5, NOTE.Fs5, NOTE.A5, NOTE.D6];
      arp.forEach((f, idx) => {
        playTone(c, sfxGain, {
          type: 'triangle',
          freq: f,
          startTime: now + idx * 0.055,
          duration: 0.24,
          volume: 0.2,
          attack: 0.005
        });
      });

      // Shimmering final chord
      const chordTime = now + arp.length * 0.055;
      [NOTE.D5, NOTE.Fs5, NOTE.A5, NOTE.D6].forEach(f => {
        playTone(c, sfxGain, {
          type: 'square',
          freq: f,
          startTime: chordTime,
          duration: 0.52,
          volume: 0.09,
          attack: 0.01,
          filterType: 'lowpass',
          filterFreq: 3200,
          filterEndFreq: 1200
        });
      });
    },

    playShrineComplete() {
      const c = readyForSfx();
      if (!c || !canPlay('shrine', 200)) return;
      const now = c.currentTime;
      const bell = [NOTE.D4, NOTE.A4, NOTE.D5, NOTE.F5, NOTE.A5];
      bell.forEach((f, idx) => {
        playTone(c, sfxGain, {
          type: 'sine',
          freq: f,
          startTime: now + idx * 0.065,
          duration: 0.55 - idx * 0.04,
          volume: 0.18,
          attack: 0.008
        });
        playTone(c, sfxGain, {
          type: 'triangle',
          freq: f * 2,
          startTime: now + idx * 0.065,
          duration: 0.28,
          volume: 0.07,
          attack: 0.005
        });
      });
    },

    playBossSpawn() {
      const c = readyForSfx();
      if (!c || !canPlay('bossSpawn', 300)) return;
      const now = c.currentTime;

      // Deep ominous dungeon horn
      const hornNotes = [
        [NOTE.D2, 0, 0.34],
        [NOTE.Cs2, 0.32, 0.32],
        [NOTE.A1, 0.62, 0.62]
      ];
      hornNotes.forEach(([f, offset, dur]) => {
        playTone(c, sfxGain, {
          type: 'sawtooth',
          freq: f,
          startTime: now + offset,
          duration: dur,
          volume: 0.28,
          attack: 0.03,
          hold: dur * 0.45,
          filterType: 'lowpass',
          filterFreq: 680,
          filterEndFreq: 210,
          filterQ: 2.0
        });
        playTone(c, sfxGain, {
          type: 'sawtooth',
          freq: f * 1.006,
          startTime: now + offset,
          duration: dur,
          volume: 0.2,
          attack: 0.03,
          hold: dur * 0.45,
          filterType: 'lowpass',
          filterFreq: 600,
          filterEndFreq: 190
        });
      });

      // Timpani rumble
      playNoise(c, sfxGain, {
        startTime: now,
        duration: 0.36,
        volume: 0.28,
        filterType: 'lowpass',
        filterFreq: 420,
        filterEndFreq: 95
      });
      playTone(c, sfxGain, {
        type: 'square',
        freq: NOTE.F4,
        endFreq: NOTE.B4,
        startTime: now + 0.06,
        duration: 0.22,
        volume: 0.11,
        filterType: 'bandpass',
        filterFreq: 1200
      });
    },

    playVictory() {
      const c = readyForSfx();
      if (!c || !canPlay('victory', 300)) return;
      const now = c.currentTime;
      const notes = [
        [NOTE.D4, 0, 0.12],
        [NOTE.Fs4, 0.11, 0.12],
        [NOTE.A4, 0.22, 0.12],
        [NOTE.D5, 0.33, 0.22],
        [NOTE.E5, 0.56, 0.12],
        [NOTE.Fs5, 0.67, 0.12],
        [NOTE.A5, 0.78, 0.16],
        [NOTE.D6, 0.94, 0.62]
      ];
      notes.forEach(([f, offset, dur]) => {
        playTone(c, sfxGain, {
          type: 'square',
          freq: f,
          startTime: now + offset,
          duration: dur,
          volume: 0.13,
          attack: 0.005,
          filterType: 'lowpass',
          filterFreq: 3000
        });
        playTone(c, sfxGain, {
          type: 'triangle',
          freq: f / 2,
          startTime: now + offset,
          duration: dur + 0.04,
          volume: 0.17,
          attack: 0.006
        });
      });
      // Sparkle tail
      [NOTE.Fs6, NOTE.A6].forEach((f, idx) => {
        playTone(c, sfxGain, {
          type: 'sine',
          freq: f,
          startTime: now + 1.02 + idx * 0.08,
          duration: 0.42,
          volume: 0.09
        });
      });
    },

    playGameOver() {
      const c = readyForSfx();
      if (!c || !canPlay('gameOver', 300)) return;
      const now = c.currentTime;
      const cadence = [
        [NOTE.D4, 0, 0.28],
        [NOTE.C4, 0.26, 0.28],
        [NOTE.Bb3, 0.52, 0.28],
        [NOTE.A3, 0.78, 0.4],
        [NOTE.D3, 1.15, 0.68]
      ];
      cadence.forEach(([f, offset, dur], idx) => {
        playTone(c, sfxGain, {
          type: 'sawtooth',
          freq: f,
          endFreq: idx === cadence.length - 1 ? f * 0.96 : f,
          startTime: now + offset,
          duration: dur,
          volume: 0.17,
          attack: 0.012,
          filterType: 'lowpass',
          filterFreq: 1100,
          filterEndFreq: 260
        });
        playTone(c, sfxGain, {
          type: 'triangle',
          freq: f / 2,
          startTime: now + offset,
          duration: dur,
          volume: 0.16,
          attack: 0.012
        });
      });
    }
  };
}
