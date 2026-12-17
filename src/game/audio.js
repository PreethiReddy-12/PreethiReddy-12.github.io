// Procedural ambience with WebAudio, so there are no audio files to download:
// soft wind, birdsong, the fountain when you're near it, café chatter-hum, footsteps and UI chimes.
export function createAudio() {
  let ctx = null, master = null, on = false, started = false;
  const nodes = {};

  function noiseBuffer(sec = 2) {
    const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate), d = b.getChannelData(0);
    let last = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = (last + .02 * w) / 1.02; d[i] = last * 3.5; } // brown-ish
    return b;
  }
  function whiteBuffer(sec = 1) { const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; }
  function loop(buf, filterType, freq, q, gain) {
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = gain;
    src.connect(f).connect(g).connect(master); src.start();
    return { src, f, g };
  }

  function init() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC(); master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    const brown = noiseBuffer(3), white = whiteBuffer(2);
    nodes.wind = loop(brown, 'lowpass', 500, .5, .22);
    nodes.fountain = loop(white, 'bandpass', 1400, .7, 0);
    nodes.cafe = loop(brown, 'bandpass', 380, 1.2, 0);
    nodes.white = white;
    started = true;
    birdTimer();
  }

  function chirp(t0, f0, f1, dur, vol) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine';
    o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + .01); g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
    o.connect(g).connect(master); o.start(t0); o.stop(t0 + dur + .02);
  }
  let birdT = null, birdVol = .05;
  function birdTimer() {
    clearTimeout(birdT);
    birdT = setTimeout(() => {
      if (on && ctx && birdVol > .005) {
        const t = ctx.currentTime, base = 2200 + Math.random() * 1800, n = 2 + (Math.random() * 4 | 0);
        for (let i = 0; i < n; i++) chirp(t + i * (.09 + Math.random() * .05), base * (1 + Math.random() * .2), base * (.7 + Math.random() * .6), .07 + Math.random() * .05, birdVol);
      }
      birdTimer();
    }, 1500 + Math.random() * 4000);
  }

  function step(run) {
    if (!on || !ctx) return;
    const s = ctx.createBufferSource(); s.buffer = nodes.white;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = run ? 900 : 650;
    const g = ctx.createGain(), t = ctx.currentTime; g.gain.setValueAtTime(run ? .07 : .045, t); g.gain.exponentialRampToValueAtTime(.0001, t + .09);
    s.connect(f).connect(g).connect(master); s.start(t, Math.random(), .1);
  }
  // little two-note chimes for UI events
  function chime(kind = 'open') {
    if (!on || !ctx) return;
    const t = ctx.currentTime, notes = { open: [660, 880], close: [700, 520], discover: [523, 659, 784, 1047], jump: [420, 560], photo: [1200, 1200], pick: [880, 1175], horn: [370, 466] }[kind] || [660];
    notes.forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = kind === 'photo' ? 'square' : kind === 'horn' ? 'sawtooth' : 'triangle'; o.frequency.value = f;
      const t0 = t + (kind === 'horn' ? 0 : i * (kind === 'discover' ? .11 : .07));
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(kind === 'photo' ? .03 : kind === 'horn' ? .035 : .08, t0 + .01); g.gain.exponentialRampToValueAtTime(.0001, t0 + (kind === 'discover' ? .5 : kind === 'horn' ? .38 : .22));
      o.connect(g).connect(master); o.start(t0); o.stop(t0 + .6);
    });
  }

  return {
    get on() { return on; },
    set(v) {
      on = v; if (v) init(); if (!ctx) return;
      if (v && ctx.state === 'suspended') ctx.resume();
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.linearRampToValueAtTime(v ? .9 : 0, ctx.currentTime + .4);
    },
    // distances in metres to the fountain and the cafés; how sheltered/open the spot is
    update(dFountain, dCafe, speed) {
      if (!started || !on) return;
      const t = ctx.currentTime;
      nodes.fountain.g.gain.setTargetAtTime(Math.max(0, 1 - dFountain / 22) * .3, t, .3);
      nodes.cafe.g.gain.setTargetAtTime(Math.max(0, 1 - dCafe / 26) * .12, t, .4);
      nodes.wind.g.gain.setTargetAtTime(.16 + Math.min(speed / 10, 1) * .08, t, .6);
      birdVol = .04 * Math.max(.2, 1 - Math.max(0, 1 - dCafe / 20));
    },
    step, chime,
    // two short, friendly woofs
    bark() {
      if (!on || !ctx) return;
      [0, .16].forEach((dt, i) => {
        const t = ctx.currentTime + dt, o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        o.type = 'sawtooth'; o.frequency.setValueAtTime(i ? 520 : 600, t); o.frequency.exponentialRampToValueAtTime(i ? 260 : 300, t + .12);
        f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 1.4;
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.12, t + .015); g.gain.exponentialRampToValueAtTime(.0001, t + .14);
        o.connect(f).connect(g).connect(master); o.start(t); o.stop(t + .16);
      });
    },
  };
}
