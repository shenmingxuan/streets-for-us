// ---------- Line formations: the pile acts out the numbers ----------
// In some chapters the streets leave the pile and join end to end into one
// long straight line on a mile ruler. The scale is the same in every formation
// (the promised 100 miles span about three screens), so 83, 24 and 20 miles
// compare directly; each piece's length is its real mileage and the pieces stay
// apart. Once a line is connected the view glides slowly along it to its end.
//   - this season's 193 streets add up to about 26 miles;
//   - the 83-mile peak needs more streets than exist today, so the miles that
//     have since disappeared are filled with more street pieces, sized and
//     colored like the real ones;
//   - as the story goes on the line breaks down: lost pieces fall off the
//     bottom of the screen and the rest close ranks (24 miles in 2021, 20 in
//     2022). The next pile chapter sends every street back to its spot.
//
// Loaded after sketch.js and story.js. story.js calls formationTo(spec) on
// each chapter: spec = { miles, ghost } or null for the pile.
//   miles: length of the line, in miles
//   ghost: draw a dotted "promised" extension up to this many miles

const F_GAP = 3;               // px between pieces in the pile-scale bookkeeping
const F_LINE_W = 8;
const F_LINE_COLOR = '#EA663F';  // once joined, the whole line is one color            // thickness of the pieces in the line
const F_SCREENS = 3;           // the 0-100 mile ruler spans this many screens
const F_GLIDE_MS = 1050;       // glide time per screen width
let fPPM = 300;                // pixels per mile at pile scale (set in fSetup)
let formation = null;
let formationLive = false;
let fTweens = new Map();       // piece -> { from, to, t0, dur, ease }
let fPieces = null;            // bodies + gray filler pieces, in line order
let fFill = [];                // gray filler pieces (miles that no longer exist)
let fRank = null;              // body -> stable rank (which streets stay longest)
let fPan = { from: 0, to: 0, t0: 0, dur: 1 };
let fLabel = { text: '', alpha: 0, target: 0, mi: 0 };
let fRulerAlpha = 0;
let fRowAlpha = 0;
const F_TYPE_ORDER = { 'Full Closure': 0, 'Full Closure: Schools': 1, 'Limited Local Access': 2 };

function formationActive() { return formationLive; }

const fEaseInOut = x => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const fEaseIn = x => x * x;    // gravity: speeds up as it falls

function fGeometry() {
  const pileSpace = (typeof lastPileSpace === 'number' && lastPileSpace) ? lastPileSpace : H * 0.3;
  const y = Math.max(H * 0.62, H - pileSpace * 0.55);   // where the pile used to sit
  const x0 = W * 0.08, viewRight = W * 0.92;
  return { y, x0, ppm: F_SCREENS * (viewRight - x0) / 100, viewRight };
}

function fMiles(p) {
  return p.fill ? p.miles : (p.streetMeta.item.lengthM || 160) / 1609.34;
}
// length and thickness of a piece in the line = its size in the pile
function fLen(p) { return p.fill ? p.len : p.streetMeta.halfSpan * 2; }
function fWidth(p) { return p.fill ? p.w : p.streetMeta.pileStrokeW; }
function fColor(p) { return p.fill ? p.hex : p.streetMeta.item.hex; }

function fPanNow(now) {
  const raw = Math.max(0, Math.min(1, (now - fPan.t0) / fPan.dur));
  return fPan.from + (fPan.to - fPan.from) * fEaseInOut(raw);
}

function fPilePose(b) {
  const [[x1, y1], [x2, y2]] = getCapsuleEndpoints(b);
  const m = b.streetMeta;
  return {
    x1: x1 * camScale + panX, y1: y1 * camScale + panY,
    x2: x2 * camScale + panX, y2: y2 * camScale + panY,
    w: (m.curStrokeW || m.pileStrokeW) * camScale, a: 1
  };
}

// Off-screen resting pose for a gray filler piece that isn't in the line
function fHiddenPose(p) {
  return { x1: p.homeX, y1: -60, x2: p.homeX + p.len, y2: -60, w: p.w, a: 0 };
}

function fMixHex(a, b, k) {
  if (k <= 0) return a;
  if (k >= 1) return b;
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = s => Math.round(((pa >> s) & 255) + (((pb >> s) & 255) - ((pa >> s) & 255)) * k);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

function fPoseNow(p, now) {
  const tw = fTweens.get(p);
  if (!tw) return p.fill ? fHiddenPose(p) : fPilePose(p);
  const raw = Math.max(0, Math.min(1, (now - tw.t0) / tw.dur));
  const e = tw.ease(raw);
  const f = tw.from, t = tw.to;
  const lerp = k => f[k] + (t[k] - f[k]) * e;
  // mix: 0 = the street's own color and round ends (pile), 1 = the line's color
  // and flat joints. It fades with the motion, so nothing flips mid-way.
  const m0 = f.mix !== undefined ? f.mix : (f.butt ? 1 : 0);
  const m1 = t.mix !== undefined ? t.mix : (t.butt ? 1 : 0);
  const mix = m0 + (m1 - m0) * e;
  return { x1: lerp('x1'), y1: lerp('y1'), x2: lerp('x2'), y2: lerp('y2'), w: lerp('w'), a: lerp('a'),
    mix, butt: mix > 0.5, capL: !!t.capL && mix > 0.5, capR: !!t.capR && mix > 0.5 };
}

function fSetup() {
  if (fPieces && fPieces.filter(p => !p.fill).length === bodies.length) return;
  // which streets stay longest: the same stable shuffle story.js uses for highlights
  const ranked = bodies.slice().sort((a, b) =>
    seededRand(a.streetMeta.item.id * 7.13) - seededRand(b.streetMeta.item.id * 7.13));
  fRank = new Map(ranked.map((b, i) => [b, i]));

  // gray filler up to the largest mileage any chapter shows, with piece lengths
  // drawn from the real streets so they look alike
  const realMiles = bodies.reduce((s, b) => s + fMiles(b), 0);
  // pixels per mile at pile scale: the real streets' pile lengths over their real miles
  // (each piece takes its length + its round caps + the gap)
  fPPM = bodies.reduce((s, b) => s + fLen(b) + fWidth(b) + F_GAP, 0) / realMiles;
  const maxMiles = Math.max(0, ...Object.values(STEPS).map(s => (s.formation && s.formation.miles) || 0));
  fFill = [];
  let sum = 0, i = 0;
  while (sum < maxMiles - realMiles - 0.01) {
    const src = bodies[Math.floor(seededRand(i * 3.7 + 1) * bodies.length)];
    const mi = Math.min(fMiles(src), maxMiles - realMiles - sum);
    fFill.push({
      fill: true, miles: mi,
      len: Math.max(2, mi * fGeometry().ppm),
      w: F_LINE_W,
      hex: src.streetMeta.item.hex,
      type: src.streetMeta.item.type,
      homeX: seededRand(i * 5.3 + 2) * W, rank: i
    });
    sum += mi; i++;
  }

  // line order: one solid run per color (type); within a run, today's streets
  // first, then the miles that have since disappeared
  const typeOf = p => F_TYPE_ORDER[p.fill ? p.type : p.streetMeta.item.type] ?? 3;
  fPieces = bodies.slice().concat(fFill).sort((a, b) =>
    typeOf(a) - typeOf(b) || (a.fill ? 1 : 0) - (b.fill ? 1 : 0) ||
    (a.fill ? a.rank - b.rank : fRank.get(a) - fRank.get(b)));
}

// Which pieces are in a line of `miles`: all real streets first (in rank order,
// as long as they fit), then gray filler for whatever is left.
function fMembers(miles) {
  const set = new Set();
  let total = 0;
  bodies.slice().sort((a, b) => fRank.get(a) - fRank.get(b)).forEach(b => {
    if (total + fMiles(b) <= miles + 0.05) { set.add(b); total += fMiles(b); }
  });
  for (const f of fFill) {
    if (total >= miles - 0.02) break;
    set.add(f); total += f.miles;
  }
  return { set, total };
}

// Slots at the fitted scale: each piece spans its own mileage on the ruler
function fSlots(spec) {
  const g = fGeometry();
  if (spec.byType) return fTypeSlots(spec, g);
  if (spec.byBoro) return fBoroSlots(spec, g);
  const { set } = fMembers(spec.miles);
  const slots = new Map();
  let x = g.x0;
  const members = fPieces.filter(p => set.has(p));
  const r = F_LINE_W / 2, gap = 1.5;
  members.forEach((p, i) => {
    const len = fMiles(p) * g.ppm;
    // butt ends, no gaps: pieces of one color join into one solid run
    // (a hair of overlap hides antialiasing seams). Each run gets fully rounded
    // ends, drawn inside its own miles so the line still ends at the right mark.
    const capL = i === 0;
    const capR = i === members.length - 1;
    let x1 = x, x2 = x + len + (capR ? 0 : 0.6);
    if (capL) x1 = Math.min(x + r + gap, x + len / 2);
    if (capR) x2 = Math.max(x1, x + len - r - gap);
    slots.set(p, { x1, y1: g.y, x2, y2: g.y, w: F_LINE_W, a: 1, butt: true, capL, capR });
    x += len;
  });
  return { slots, endX: x, g };
}

// Part IV: today's streets line up in three rows, one per type, at the same
// miles-to-pixels scale as the long line. Each row is one solid run in its
// type's color; featured streets are picked out by dimming the rest.
const F_ROW_GAP = 46;
let fRows = [];
function fTypeSlots(spec, g) {
  const slots = new Map();
  const types = Object.keys(F_TYPE_ORDER).sort((a, b) => F_TYPE_ORDER[a] - F_TYPE_ORDER[b]);
  const r = F_LINE_W / 2;
  fRows = [];
  types.forEach((type, ri) => {
    const y = g.y - F_ROW_GAP * (types.length - 1) + ri * F_ROW_GAP;
    const members = fPieces.filter(p => !p.fill && p.streetMeta.item.type === type);
    let x = g.x0, miles = 0;
    members.forEach((p, i) => {
      const len = fMiles(p) * g.ppm;
      const capL = i === 0, capR = i === members.length - 1;
      let x1 = x, x2 = x + len + (capR ? 0 : 0.6);
      if (capL) x1 = Math.min(x + r + 1.5, x + len / 2);
      if (capR) x2 = Math.max(x1, x + len - r - 1.5);
      slots.set(p, { x1, y1: y, x2, y2: y, w: F_LINE_W, a: 1, butt: true, own: true, capL, capR });
      x += len; miles += fMiles(p);
    });
    if (members.length) fRows.push({ type, y, count: members.length, miles, color: members[0].streetMeta.item.hex });
  });
  return { slots, endX: g.x0, g };
}

// Part II: the pile sorts itself into five borough rows. Row length = that
// borough's Open Street miles (2021 audit, or this season's live data), at one
// shared scale so the two years compare directly. Switching years, streets
// flow between rows; 2021 rows are topped up with filler pieces where today's
// streets fall short, and trimmed where today has more.
const F_BORO_ORDER = ['Manhattan', 'Brooklyn', 'Queens', 'Staten Island', 'Bronx'];
const F_BORO_2021 = { 'Manhattan': 8.06, 'Brooklyn': 7.7, 'Queens': 6.1, 'Staten Island': 1.5, 'Bronx': 0.53 };
let fBoroRows = new Map();   // borough -> { y, ty, endX, tEndX, mi, tMi }
let fBoroOf = new Map();     // piece -> borough row it sits in
let fBoroYear = '';
let fBoroWasLive = false;
let fBoroAlpha = 0;
function fBoroGeom() {
  const x0 = Math.max(W * 0.47, 560), x1 = W - 150;
  const gap = Math.max(50, Math.min(68, H * 0.074));
  const yTop = Math.max(H * 0.22, H * 0.36 - gap * 2);
  return { x0, x1, gap, yTop };
}
function fBoroSlots(spec, g) {
  const bg = fBoroGeom();
  const live = {};
  bodies.forEach(b => { const n = b.streetMeta.item.borough; live[n] = (live[n] || 0) + fMiles(b); });
  const is21 = spec.year === '2021';
  const target = is21 ? F_BORO_2021 : live;
  const maxMi = Math.max(0.1, ...F_BORO_ORDER.map(n => Math.max(F_BORO_2021[n] || 0, live[n] || 0)));
  const ppm = (bg.x1 - bg.x0) / maxMi;
  const order = F_BORO_ORDER.slice().sort((a, b) => (target[b] || 0) - (target[a] || 0));
  const ranked = bodies.slice().sort((a, b) => fRank.get(a) - fRank.get(b));
  const slots = new Map();
  const r = F_LINE_W / 2;
  let fi = 0;
  if (!fBoroWasLive) fBoroRows.clear();
  fBoroOf = new Map();
  order.forEach((name, ri) => {
    const y = bg.yTop + ri * bg.gap;
    const goal = target[name] || 0;
    const members = [];
    let tot = 0;
    ranked.forEach(b => {
      if (b.streetMeta.item.borough !== name) return;
      if (is21 && tot + fMiles(b) > goal + 0.03) return;
      members.push(b); tot += fMiles(b);
    });
    while (is21 && tot < goal - 0.03 && fi < fFill.length) { const f = fFill[fi++]; members.push(f); tot += f.miles; }
    let x = bg.x0;
    members.forEach((p, i) => {
      const len = fMiles(p) * ppm;
      const capL = i === 0, capR = i === members.length - 1;
      let x1 = x, x2 = x + len + (capR ? 0 : 0.6);
      if (capL) x1 = Math.min(x + r + 1.5, x + len / 2);
      if (capR) x2 = Math.max(x1, x + len - r - 1.5);
      slots.set(p, { x1, y1: y, x2, y2: y, w: F_LINE_W, a: 1, butt: true, own: true, capL, capR, row: ri });
      fBoroOf.set(p, name);
      x += len;
    });
    const endX = members.length ? x : bg.x0;
    const row = fBoroRows.get(name) || { y, endX: bg.x0, mi: 0 };
    row.ty = y; row.tEndX = endX; row.tMi = goal;
    fBoroRows.set(name, row);
  });
  fBoroYear = is21 ? '2021' : String(new Date().getFullYear());
  return { slots, endX: g.x0, g };
}

const F_TYPE_LABEL = { 'Full Closure': 'Full closure', 'Full Closure: Schools': 'School streets', 'Limited Local Access': 'Limited local access' };

function formationTo(spec) {
  if (!bodies.length) return;
  const now = performance.now();
  fSetup();
  const wasLive = formationLive;
  const panNow = fPanNow(now);

  if (!spec) {
    if (!formationLive) { formation = null; return; }
    // back to the pile: glide the view home, streets to their exact spots,
    // fallen streets drop back in from above, gray pieces fall away
    formation = null;
    fLabel.target = 0;
    fPan = { from: panNow, to: 0, t0: now, dur: 600 };
    let maxEnd = 0;
    fPieces.forEach(p => {
      // poses are in line coordinates; the view glides back to 0 at the same time,
      // so the pile poses (screen coordinates) line up when it gets there
      let from = fPoseNow(p, now);
      let to, ease = fEaseInOut, dur = 900;
      const delay = Math.random() * 250;
      if (p.fill) {
        if (from.y1 > H + 20 || from.a < 0.05) { fTweens.delete(p); return; }
        to = { ...from, y1: H + 90, y2: H + 110, a: 1 };
        ease = fEaseIn; dur = 700;
      } else {
        to = fPilePose(p);
        if (from.y1 > H + 20) {           // was off-screen: fade back in at its own spot
          from = { ...to, a: 0 };
          dur = 600;
        }
      }
      fTweens.set(p, { from, to, t0: now + delay, dur, ease });
      maxEnd = Math.max(maxEnd, delay + dur);
    });
    clearTimeout(formationTo._off);
    formationTo._off = setTimeout(() => { if (!formation) { formationLive = false; fTweens.clear(); } }, maxEnd + 60);
    return;
  }

  // same picture as now (several chapters share one spec): keep still
  if (formation === spec && formationLive) return;
  if (spec.live) {
    const total = (typeof stats !== 'undefined' && stats) ? stats.miles
      : bodies.reduce((s, b) => s + fMiles(b), 0);
    spec.miles = total;   // exact, so no real street is left out of the line (the label rounds)
  }

  fBoroWasLive = !!(formation && formation.byBoro && formationLive);
  formation = spec;
  formationLive = true;
  closeInfoCard();
  hideHoverTooltip();

  if (spec.toss) {
    // Newtown Creek: a handful of streets are thrown out of the pile; the rest stay put
    fLabel.target = 0;
    fPan = { from: panNow, to: 0, t0: now, dur: 400 };
    const ranked = bodies.slice().sort((a, b) => fRank.get(a) - fRank.get(b));
    const tossed = new Set(ranked.slice(0, spec.toss));
    fPieces.forEach(p => {
      if (p.fill || !tossed.has(p)) { fTweens.delete(p); return; }
      const from = fPoseNow(p, now);
      const dx = 260 + Math.random() * 380, spin = (Math.random() - 0.5) * 120;
      const to = { x1: from.x1 + dx, y1: H + 120, x2: from.x2 + dx + spin, y2: H + 160 + spin, w: from.w, a: 1 };
      fTweens.set(p, { from, to, t0: now + Math.random() * 500, dur: 900 + Math.random() * 300, ease: fEaseIn });
    });
    return;
  }

  const { slots, endX, g } = fSlots(spec);

  // when did the last piece arrive? (to start gliding along the line after that)
  let assembled = 0;
  fPieces.forEach(p => {
    const from = fPoseNow(p, now);
    const slot = slots.get(p);
    if (slot && spec.byBoro) {
      // borough rows: streets fly out of the pile (or between rows) into their borough
      const offscreen = from.y1 > H + 20 || from.a < 0.05;
      const delay = (wasLive && fBoroWasLive) ? Math.random() * 380 : 100 + (slot.row || 0) * 120 + Math.random() * 520;
      if (offscreen) {
        const f0 = p.fill ? { ...slot, y1: slot.y1 - 34, y2: slot.y2 - 34, a: 0 } : { ...slot, y1: H + 60, y2: H + 60, a: 1 };
        fTweens.set(p, { from: f0, to: slot, t0: now + delay, dur: 850, ease: fEaseInOut });
      } else {
        fTweens.set(p, { from, to: slot, t0: now + delay, dur: 1050, ease: fEaseInOut });
      }
      return;
    }
    if (slot) {
      let delay, dur = 900;
      if (!wasLive) {
        // assembling: pieces join one after another along the line
        delay = Math.min(1, (slot.x1 - g.x0) / (endX - g.x0 || 1)) * 1100 + Math.random() * 80;
        if (p.fill && from.a < 0.05) {
          // gray pieces appear in place, dropping in from just above
          const f0 = { ...slot, y1: slot.y1 - 40, y2: slot.y2 - 40, a: 0 };
          fTweens.set(p, { from: f0, to: slot, t0: now + delay, dur: 600, ease: fEaseInOut });
          assembled = Math.max(assembled, delay + 600);
          return;
        }
      } else {
        // already a line: wait for the lost pieces to fall, then close ranks
        delay = 650 + Math.random() * 60;
        dur = 800;
        if (from.y1 > H + 20 || from.a < 0.05) {
          // coming back (scrolled up): rise back into place
          const f0 = { ...slot, y1: H + 60, y2: H + 60, a: p.fill ? 0 : 1 };
          fTweens.set(p, { from: f0, to: slot, t0: now + 200 + Math.random() * 300, dur: 800, ease: fEaseInOut });
          assembled = Math.max(assembled, 1300);
          return;
        }
      }
      fTweens.set(p, { from, to: slot, t0: now + delay, dur, ease: fEaseInOut });
      assembled = Math.max(assembled, delay + dur);
    } else {
      // not in this line
      if (from.y1 > H + 20 || from.a < 0.05) {
        fTweens.set(p, { from, to: from, t0: now, dur: 1, ease: fEaseIn });
        return;
      }
      // lost: falls off the bottom of the screen, tipping as it goes
      const drift = (Math.random() - 0.5) * 120;
      const tilt = (Math.random() - 0.5) * 60;
      const to = {
        x1: from.x1 + drift, y1: H + 80 + Math.random() * 60,
        x2: from.x2 + drift, y2: H + 80 + Math.random() * 60 + tilt,
        w: from.w, a: from.a
      };
      fTweens.set(p, { from, to, t0: now + Math.random() * 300, dur: 750, ease: fEaseIn });
    }
  });

  // glide along the line to show its length, then rest where its end is visible
  // stream along the line to its end (and on to the promised mileage)
  const ghostX = spec.ghost ? endX + (spec.ghost - spec.miles) * g.ppm : endX;
  const restPan = Math.max(0, ghostX - g.viewRight + 10);
  if (Math.abs(restPan - panNow) > 1) {
    const start = now + (wasLive ? 450 : Math.min(assembled, 750));
    fPan = { from: panNow, to: restPan, t0: start, dur: Math.max(900, Math.abs(restPan - panNow) / W * F_GLIDE_MS) };
  } else {
    // already in place: cancel any glide still scheduled from the previous line
    fPan = { from: panNow, to: restPan, t0: now, dur: 1 };
  }

  if (spec.byType || spec.byBoro) { fLabel.target = 0; fLabel.y = g.y; return; }
  fLabel.text = `${Math.round(spec.miles * 10) / 10} mi`;
  fLabel.mi = spec.miles;
  fLabel.endX = endX;
  fLabel.y = g.y;   // the line's height when it formed; labels and ruler stay on it
  fLabel.ghostX = ghostX;
  fLabel.target = 1;
}

// Draw the current frame. Returns true while a formation (or the trip back to
// the pile) is on screen, so sketch.js skips its normal pile drawing.
function formationDraw() {
  if (!formationLive) return false;
  const now = performance.now();
  const g = fGeometry();
  if (typeof fLabel.y === 'number') g.y = fLabel.y;
  const pan = fPanNow(now);

  const lineMode = formation && !formation.byType && !formation.byBoro && !formation.toss;
  fRulerAlpha += ((lineMode ? 1 : 0) - fRulerAlpha) * 0.08;
  fRowAlpha += (((formation && formation.byType) ? 1 : 0) - fRowAlpha) * 0.08;
  fBoroAlpha += (((formation && formation.byBoro) ? 1 : 0) - fBoroAlpha) * 0.08;
  const boroFocus = formation && formation.byBoro && formation.focus
    ? (typeof formation.focus === 'function' ? formation.focus() : formation.focus) : null;
  fLabel.alpha += (fLabel.target - fLabel.alpha) * 0.08;

  ctx.save();
  ctx.translate(-pan, 0);
  fDrawRuler(g, fRulerAlpha, pan);

  ctx.lineCap = 'round';
  fPieces.forEach(p => {
    const q = fPoseNow(p, now);
    if (q.a < 0.01) return;
    if (q.y1 > H + 40 && q.y2 > H + 40) return;
    if (Math.max(q.x1, q.x2) < pan - 20 || Math.min(q.x1, q.x2) > pan + W + 20) return;
    let alpha = q.a;
    // keep the pile's story highlight running (same easing as sketch.js), so
    // nothing snaps when the pile takes over drawing again
    if (!p.fill) {
      const m = p.streetMeta;
      const lineMode = formation && !formation.toss;
      const target = !lineMode && storyHighlight && !storyHighlight(m.item) ? 0.12 : 1;
      m.hlAlpha = m.hlAlpha === undefined ? 1 : m.hlAlpha + (target - m.hlAlpha) * 0.12;
      alpha *= m.hlAlpha;
    }
    if (formation && formation.byType && formation.focus && !p.fill && !formation.focus(p.streetMeta.item)) alpha *= 0.18;
    if (boroFocus && fBoroOf.get(p) !== boroFocus) alpha *= 0.22;
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    const own = formation && (formation.byType || formation.byBoro);
    const col = own ? fColor(p) : fMixHex(fColor(p), F_LINE_COLOR, q.mix || 0);   // fades into the line's one color
    ctx.strokeStyle = col;
    ctx.lineWidth = q.w;
    ctx.beginPath();
    ctx.moveTo(q.x1, q.y1);
    ctx.lineTo(q.x2, q.y2);
    ctx.stroke();
  });
  ctx.globalAlpha = 1;

  if (fRowAlpha > 0.01) {
    ctx.globalAlpha = fRowAlpha;
    ctx.textAlign = 'left';
    fRows.forEach(row => {
      ctx.fillStyle = '#0B0B0B';
      ctx.font = '600 11px "Hanken Grotesk", sans-serif';
      const label = `${(F_TYPE_LABEL[row.type] || row.type).toUpperCase()}   ${row.count} streets \u00b7 ${row.miles.toFixed(1)} mi`;
      ctx.fillText(label, g.x0, row.y - 14);
    });
    ctx.globalAlpha = 1;
  }

  if (fBoroAlpha > 0.01 && fBoroRows.size) {
    const bg = fBoroGeom();
    ctx.textAlign = 'left';
    ctx.globalAlpha = fBoroAlpha;
    ctx.fillStyle = '#3A3A38';
    ctx.font = '600 11px "Hanken Grotesk", sans-serif';
    ctx.fillText(`OPEN STREET MILES BY BOROUGH \u00b7 ${fBoroYear}`, bg.x0, bg.yTop - 48);
    fBoroRows.forEach((row, name) => {
      row.y += (row.ty - row.y) * 0.1;
      row.endX += (row.tEndX - row.endX) * 0.1;
      row.mi += (row.tMi - row.mi) * 0.1;
      const dim = boroFocus && boroFocus !== name ? 0.3 : 1;
      ctx.globalAlpha = fBoroAlpha * dim;
      ctx.fillStyle = '#0B0B0B';
      ctx.font = `${boroFocus === name ? 700 : 600} 11px "Hanken Grotesk", sans-serif`;
      ctx.fillText(name.toUpperCase(), bg.x0, row.y - 15);
      ctx.font = '400 24px "Instrument Serif", Georgia, serif';
      ctx.fillText(`${row.mi.toFixed(1)} mi`, row.endX + 14, row.y + 7);
    });
    ctx.globalAlpha = 1;
  }

  if (fLabel.alpha > 0.01) {
    ctx.globalAlpha = fLabel.alpha;
    const endX = fLabel.endX;
    if (formation && formation.ghost) {
      // the promised miles that never came: dotted on to the promise
      const gx = fLabel.ghostX;
      ctx.setLineDash([2, 6]);
      ctx.strokeStyle = '#0B0B0B';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(endX + 6, g.y);
      ctx.lineTo(gx, g.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#3A3A38';
      ctx.font = '600 10px "Hanken Grotesk", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`PROMISED ${formation.ghost} MI`, gx, g.y - 14);
    }
    // the running mileage rides along with the end of the line
    ctx.fillStyle = '#0B0B0B';
    ctx.font = '400 40px "Instrument Serif", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(fLabel.text, Math.min(pan + g.viewRight - 40, Math.max(pan + 60, endX)), g.y - 28);   // stays clear of the rail
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  return true;
}

function fDrawRuler(g, a, pan) {
  if (a < 0.01) return;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.strokeStyle = '#0B0B0B';
  ctx.fillStyle = '#6B6B68';
  ctx.lineWidth = 1;
  const ry = g.y + 20;
  ctx.beginPath();
  ctx.moveTo(g.x0, ry);
  ctx.lineTo(g.x0 + 100 * g.ppm, ry);
  ctx.stroke();
  ctx.font = '10px "Hanken Grotesk", sans-serif';
  for (let m = 0; m <= 100; m++) {
    const x = g.x0 + m * g.ppm;
    if (x < pan - 40 || x > pan + W + 40) continue;
    const major = m % 5 === 0;
    ctx.beginPath();
    ctx.moveTo(x, ry);
    ctx.lineTo(x, ry + (major ? 8 : 4));
    ctx.stroke();
    if (major) {
      ctx.textAlign = m === 0 ? 'left' : 'center';
      ctx.fillText(m === 0 ? '0 MILES' : String(m), x, ry + 21);
    }
  }
  ctx.restore();
}

window.addEventListener('resize', () => {
  if (formation) { fTweens.clear(); formationLive = false; fPan = { from: 0, to: 0, t0: 0, dur: 1 }; formationTo(formation); }
});
