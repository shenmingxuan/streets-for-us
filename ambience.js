// Soft street ambience. It tries to start when the page opens; browsers block
// sound until the reader interacts, so it may begin on the first click or key
// press. The speaker button in the rail turns it off and on.
// Layers: a looped recording of people murmuring (audio/street.*, public
// domain: "1 minute at the alexa mall in Berlin" by thore, PDSounds record
// 407, via Wikimedia Commons; filtered and cross-faded into a loop), plus
// three generated ones: a far-off traffic hum, an occasional distant car, and
// a bike now and then (freewheel ticking only; the double bell sounded like a
// tram, which NYC streets don't have, so it was removed).
(function () {
  const btn = document.getElementById('snd-btn');
  if (!btn) return;
  const icon = btn.querySelector('.google-symbols-2');
  const ICON_OFF = 'volume_off', ICON_ON = 'volume_up';   // Google Symbols 2 icon names
  const CLIP = new Audio().canPlayType('audio/ogg; codecs="vorbis"') ? 'assets/street.ogg' : 'assets/street.mp3';
  const LEVEL = 0.25;         // overall volume when on
  let ctx = null, master = null, on = false, timers = [];
  icon.textContent = ICON_OFF;
  // Pre-fetch the ambience recording right away so it is ready the moment streets drop
  const clipDataPromise = fetch(CLIP).then(r => r.arrayBuffer()).catch(() => null);

  const rand = (a, b) => a + Math.random() * (b - a);

  function noiseBuffer(seconds, brown) {
    const n = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    return buf;
  }

  function panned(pan) {
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    if (p.pan) p.pan.value = pan;
    p.connect(master);
    return p;
  }

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);

    // far traffic: brown noise, low-passed, slowly swelling
    const hum = ctx.createBufferSource();
    hum.buffer = noiseBuffer(8, true);
    hum.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 220;
    const humGain = ctx.createGain();
    humGain.gain.value = 0.3;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.05;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.1;
    lfo.connect(lfoGain).connect(humGain.gain);
    lfo.start();
    hum.connect(lp).connect(humGain).connect(master);
    hum.start();

    // the recording (people murmuring, footsteps), decoded into memory so it
    // loops without a gap; skipped quietly if the file is missing
    clipDataPromise.then(b => b ? ctx.decodeAudioData(b.slice(0)) : null).then(buf => {
      if (!buf) return;
      const clip = ctx.createBufferSource();
      clip.buffer = buf;
      clip.loop = true;
      const clipGain = ctx.createGain();
      clipGain.gain.value = 2.2;
      clip.connect(clipGain).connect(master);
      clip.start();
    }).catch(() => {});
  }

  // a car a few blocks away: a low whoosh that rises and falls
  function car() {
    const t = ctx.currentTime, dur = rand(6, 9);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(dur, true);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = rand(260, 380);
    bp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.22, t + dur * 0.5);
    g.gain.linearRampToValueAtTime(0, t + dur);
    const dir = Math.random() < 0.5 ? -1 : 1;
    const p = panned(-0.6 * dir);
    if (p.pan) p.pan.linearRampToValueAtTime(0.6 * dir, t + dur);
    src.connect(bp).connect(g).connect(p);
    src.start(t);
    src.stop(t + dur);
  }

  // a bike rolling past: freewheel ticks drifting across
  function bike() {
    const t = ctx.currentTime, dur = rand(2.5, 4);
    const dir = Math.random() < 0.5 ? -1 : 1;
    const tick = noiseBuffer(0.004, false);
    const rate = rand(11, 16);
    for (let k = 0; k < dur * rate; k++) {
      const at = t + k / rate, x = k / (dur * rate);
      const src = ctx.createBufferSource();
      src.buffer = tick;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 3600;
      bp.Q.value = 2;
      const g = ctx.createGain();
      g.gain.value = 0.05 * Math.sin(Math.PI * x);   // approaches, then fades
      src.connect(bp).connect(g).connect(panned(dir * (x * 1.6 - 0.8)));
      src.start(at);
    }
  }

  function loop(fn, lo, hi) {
    const again = () => {
      if (!on) return;
      if (!document.hidden) fn();
      timers.push(setTimeout(again, rand(lo, hi) * 1000));
    };
    timers.push(setTimeout(again, rand(lo * 0.3, hi * 0.5) * 1000));
  }

  function turnOn() {
    if (!ctx) build();
    on = true;
    ctx.resume();
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setValueAtTime(master.gain.value, ctx.currentTime);
    master.gain.linearRampToValueAtTime(LEVEL, ctx.currentTime + 2.5);
    loop(car, 25, 60);
    loop(bike, 18, 45);
  }

  function turnOff() {
    on = false;
    timers.forEach(clearTimeout);
    timers = [];
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setValueAtTime(master.gain.value, ctx.currentTime);
    master.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.8);
    setTimeout(() => { if (!on) ctx.suspend(); }, 900);
  }

  function show() {
    icon.textContent = on ? ICON_ON : ICON_OFF;
    btn.setAttribute('aria-pressed', String(on));
    btn.title = on ? 'Turn street sound off' : 'Turn street sound on';
  }

  let userOff = false;        // the reader switched it off: never start it again by itself
  btn.addEventListener('click', () => {
    if (on) { turnOff(); userOff = true; } else turnOn();
    show();
  });

  // Start when the streets drop (called by story.js on intro-drop), or right
  // away if the opening intro is skipped. Uses ctx.resume().then() + statechange
  // instead of a fixed timeout so slower audio thread startups still autoplay;
  // if Chrome blocks autoplay before interaction, falls back to first click/key.
  let armed = false;
  function autoStart() {
    if (armed || on || userOff) return;
    armed = true;
    if (!ctx) build();
    const cleanup = () => {
      document.removeEventListener('pointerdown', first, true);
      document.removeEventListener('keydown', first, true);
    };
    const activate = () => {
      if (on || userOff) { cleanup(); return; }
      if (ctx.state === 'running') { cleanup(); turnOn(); show(); }
    };
    const first = e => {
      if (btn.contains(e.target)) return;      // the button does its own thing
      cleanup();
      if (!on && !userOff) { turnOn(); show(); }
    };
    ctx.addEventListener('statechange', activate);
    if (ctx.state === 'running') {
      activate();
    } else {
      document.addEventListener('pointerdown', first, true);
      document.addEventListener('keydown', first, true);
      ctx.resume().then(activate).catch(() => {});
    }
  }
  window.startAmbience = autoStart;
  const root = document.documentElement;
  if (!root.classList.contains('intro') || root.classList.contains('intro-drop')) {
    autoStart();
  }

  // silent while the tab is in the background
  document.addEventListener('visibilitychange', () => {
    if (!ctx || !on) return;
    if (document.hidden) ctx.suspend(); else ctx.resume();
  });
})();
