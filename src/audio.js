// Small synthesised sounds, made on the fly with Web Audio (no sound files).
(function (root) {
  'use strict';
  const ns = (root.Crumble = root.Crumble || {});

  let ctx = null;
  let master = null;
  let muted = false;
  try {
    muted = localStorage.getItem('crumblecrag.muted') === '1';
  } catch (e) {
    /* storage may be blocked */
  }

  function ensure() {
    if (ctx) return ctx;
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    return ctx;
  }

  function resume() {
    const c = ensure();
    if (c && c.state === 'suspended') c.resume();
  }

  function setMuted(m) {
    muted = !!m;
    try {
      localStorage.setItem('crumblecrag.muted', muted ? '1' : '0');
    } catch (e) {
      /* ignore */
    }
    if (master) master.gain.value = muted ? 0 : 0.5;
  }

  function noiseBuffer(c, seconds) {
    const len = Math.floor(c.sampleRate * seconds);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  function noise(seconds, freqFrom, freqTo, volume) {
    const c = ensure();
    if (!c || muted) return;
    const src = c.createBufferSource();
    src.buffer = noiseBuffer(c, seconds);
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freqFrom, c.currentTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqTo), c.currentTime + seconds);
    const gain = c.createGain();
    gain.gain.setValueAtTime(volume, c.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + seconds);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start();
  }

  function tone(freqFrom, freqTo, seconds, type, volume, delay) {
    const c = ensure();
    if (!c || muted) return;
    const t0 = c.currentTime + (delay || 0);
    const osc = c.createOscillator();
    osc.type = type || 'square';
    osc.frequency.setValueAtTime(freqFrom, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqTo), t0 + seconds);
    const gain = c.createGain();
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.02);
  }

  const sounds = {
    fire() {
      noise(0.25, 2400, 300, 0.5);
      tone(220, 90, 0.18, 'triangle', 0.25);
    },
    boom(e) {
      const big = Math.min(1, (e && e.radius ? e.radius : 25) / 60);
      noise(0.45 + big * 0.6, 1400 - big * 600, 60, 0.6 + big * 0.4);
      tone(120, 35, 0.4 + big * 0.4, 'sine', 0.5);
    },
    bounce() {
      tone(520, 260, 0.12, 'square', 0.12);
    },
    split() {
      tone(900, 1400, 0.1, 'triangle', 0.15);
      tone(1100, 1700, 0.1, 'triangle', 0.12, 0.05);
    },
    thud() {
      noise(0.3, 500, 80, 0.5);
    },
    dig() {
      noise(0.5, 900, 120, 0.35);
    },
    roll() {
      tone(160, 120, 0.25, 'sawtooth', 0.08);
    },
    death() {
      tone(440, 60, 0.7, 'sawtooth', 0.22);
    },
    chute() {
      tone(700, 1200, 0.25, 'sine', 0.15);
    },
    shieldHit() {
      tone(1300, 700, 0.15, 'sine', 0.15);
    },
    turn() {
      tone(660, 660, 0.06, 'square', 0.06);
      tone(880, 880, 0.06, 'square', 0.06, 0.07);
    },
    buy() {
      tone(988, 988, 0.08, 'square', 0.08);
      tone(1319, 1319, 0.12, 'square', 0.08, 0.08);
    },
    roundOver() {
      [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.18, 'triangle', 0.15, i * 0.12));
    },
    move() {},
    fizzle() {
      tone(300, 120, 0.2, 'triangle', 0.06);
    },
  };

  function play(name, data) {
    const fn = sounds[name];
    if (fn) {
      try {
        fn(data);
      } catch (e) {
        /* audio is optional */
      }
    }
  }

  ns.audio = {
    resume,
    play,
    setMuted,
    isMuted: () => muted,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
