// Scroll story: drives the pile and the map from the scroll position.
//
// Loaded after sketch.js and route.js and reuses their globals:
// ITEMS, mode, storyHighlight, btnMap, btnPile, closeInfoCard, clearRoute,
// streetLengthM.
//
// To add a chapter: add a <section class="step" data-step="my-step"> in
// index.html and a matching entry in STEPS below.

// Which street the "A story" chapter lights up (matched against "On Street, Borough").
// If it is missing or is the longest street, a random street is used instead.
const FEATURED_STREET = /^34 avenue, queens$/i;

const TYPE_FULL = 'Full Closure';
const TYPE_SCHOOLS = 'Full Closure: Schools';
const TYPE_LIMITED = 'Limited Local Access';


// ---------- fine grain texture ----------
// A small tile of per-pixel noise (at screen resolution, so it stays fine on
// Retina), repeated over the whole page by body::after in style.css.
(function makeGrain() {
  const css = 180;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const size = Math.round(css * dpr);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    // light-only noise: multiply blending can only darken, never lighten
    const v = 255 - Math.floor(Math.pow(Math.random(), 2.2) * 120);
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  document.documentElement.style.setProperty('--grain', `url(${c.toDataURL('image/png')})`);
})();


// ---------- sources tucked behind a small (i) button ----------
// Each card's source line moves into a popover that opens on hover (or keyboard
// focus) of an (i) button in the card's top-right corner.
document.querySelectorAll('.card .source').forEach(src => {
  const card = src.closest('.card');
  const wrap = document.createElement('span');
  wrap.className = 'src-wrap';
  const btn = document.createElement('button');
  btn.className = 'src-btn';
  btn.type = 'button';
  btn.setAttribute('aria-label', 'Sources');
  btn.textContent = 'i';
  const pop = document.createElement('div');
  pop.className = 'src-pop';
  pop.appendChild(src);
  wrap.append(btn, pop);
  const by = card.querySelector('.quote-by');
  if (by) {
    // quote cards have no box: put the (i) right after the attribution
    wrap.classList.add('src-inline');
    by.appendChild(wrap);
  } else {
    wrap.classList.add('src-corner');
    card.appendChild(wrap);
  }
});


// ---------- opening animation ----------
// The title unfolds from left to right, each letter coming out of a blur, while
// the streets drop (sketch.js adds "intro-go" when it spawns them); the line
// under the title and the color key follow. Skipped when the page is reloaded
// part-way down, or when the reader prefers reduced motion.
(function intro() {
  const root = document.documentElement;
  const h1 = document.querySelector('.hero h1');
  if (!root.classList.contains('intro') || !h1) return;
  const flushSpawn = () => {
    if (window._pendingSpawn && typeof spawnExactlyOnce === 'function') {
      window._pendingSpawn = false;
      spawnExactlyOnce();
    }
  };
  if (window.scrollY > 80) { root.classList.remove('intro'); flushSpawn(); return; }
  const card = document.createElement('div');
  card.id = 'intro-card';
  card.setAttribute('aria-hidden', 'true');
  const titleEl = document.createElement('div');
  titleEl.className = 'intro-title';
  titleEl.innerHTML = h1.innerHTML;
  card.appendChild(titleEl);
  document.body.appendChild(card);

  const frost = document.createElement('div');
  frost.id = 'intro-frost';
  frost.setAttribute('aria-hidden', 'true');
  document.body.appendChild(frost);

  const chars = [];
  const timers = [];
  let finished = false;
  const done = () => {
    if (finished) return;
    finished = true;
    timers.forEach(clearTimeout);
    window.removeEventListener('scroll', onScroll);
    if (card.parentNode) card.remove();
    if (frost.parentNode) frost.remove();
    root.classList.remove('intro', 'intro-split', 'intro-go', 'intro-exit', 'intro-drop');
    flushSpawn();
    if (typeof window.startAmbience === 'function') window.startAmbience();
  };
  const onScroll = () => { if (window.scrollY > 80) done(); };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.finishIntro = done;

  // Split the centered title card after fonts load, locking each glyph onto its
  // exact native kerned x-position so italic "for" stays optically crisp.
  const splitAndLock = () => {
    const targetLefts = [];
    const range = document.createRange();
    const walkMeasure = node => {
      [...node.childNodes].forEach(n => {
        if (n.nodeType === 1) { walkMeasure(n); return; }
        const text = n.nodeValue || '';
        for (let i = 0; i < text.length; i++) {
          if (/\s/.test(text[i])) continue;
          range.setStart(n, i);
          range.setEnd(n, i + 1);
          targetLefts.push(range.getBoundingClientRect().left);
        }
      });
    };
    walkMeasure(titleEl);

    const walkSplit = node => {
      [...node.childNodes].forEach(n => {
        if (n.nodeType === 1) { walkSplit(n); return; }
        const frag = document.createDocumentFragment();
        [...(n.nodeValue || '')].forEach(ch => {
          if (/\s/.test(ch)) { frag.append(ch); return; }
          const s = document.createElement('span');
          s.className = 'h-ch';
          s.style.setProperty('--i', chars.length);
          s.textContent = ch;
          chars.push(s);
          frag.append(s);
        });
        n.replaceWith(frag);
      });
    };
    walkSplit(titleEl);

    const spanLefts = chars.map(s => s.getBoundingClientRect().left);
    chars.forEach((s, i) => {
      const dx = targetLefts[i] - spanLefts[i];
      if (Math.abs(dx) > 0.05) s.style.left = `${dx.toFixed(2)}px`;
    });
  };

  let started = false;
  const start = () => {
    if (started || finished) return;
    started = true;
    if (window.scrollY > 80) { done(); return; }
    splitAndLock();
    root.classList.add('intro-split');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (finished) return;
      root.classList.add('intro-go');
      const revealMs = Math.max(0, chars.length - 1) * 75 + 1100;
      const exitAt = revealMs + 280;
      const dropAt = exitAt + 420;
      timers.push(setTimeout(() => { root.classList.add('intro-exit'); }, exitAt));
      timers.push(setTimeout(() => {
        root.classList.add('intro-drop');
        flushSpawn();
        if (typeof window.startAmbience === 'function') window.startAmbience();
      }, dropAt));
      timers.push(setTimeout(done, dropAt + 1700));
    }));
  };

  const ready = (document.fonts && document.fonts.ready)
    ? Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 900))])
    : Promise.resolve();
  ready.then(start);
})();

// ---------- no widows ----------
// Glue the last words of each headline / paragraph together with non-breaking
// spaces, so a block never ends on a line with one or two words: body text
// keeps its last three words together, headlines and short labels their last
// two. Safe to call again after live numbers are filled in.
const NO_WIDOW_SEL = '.card h2, .card p, .card blockquote, .hero-sub, .issues li, .takes li > span, .vs-in, .bg-cap span';
function preventWidows(root) {
  root.querySelectorAll(NO_WIDOW_SEL).forEach(el => {
    // text nodes in order (attributions sit on their own line, so skip them)
    const nodes = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.parentElement.closest('cite, .vs-inj-wrap')) nodes.push(n);
    }
    const text = nodes.map(n => n.nodeValue).join('');
    const words = (text.match(/[^ \t\n\r\u00a0]+/g) || []).length;
    const glue = el.matches('h2, blockquote, .hero-sub, .bg-cap span') || words < 7 ? 1 : 2;
    if (words < 4) return;
    // the gaps between words, last first
    const gaps = [];
    const re = /[ \t\n\r\u00a0]+/g;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      if (m.index > 0 && m.index + m[0].length < text.length) gaps.push([m.index, m.index + m[0].length]);
    }
    gaps.slice(-glue).reverse().forEach(([from, to]) => {
      // make this gap exactly one non-breaking space, wherever its characters sit
      let pos = 0, placed = false;
      nodes.forEach(n => {
        const v = n.nodeValue, s = Math.max(from, pos) - pos, e = Math.min(to, pos + v.length) - pos;
        if (e > s) {
          const fill = placed ? '' : '\u00a0';
          if (v.slice(s, e) !== fill) n.nodeValue = v.slice(0, s) + fill + v.slice(e);
          placed = true;
        }
        pos += v.length;
      });
    });
  });
}
preventWidows(document);

let stats = null;
let currentStep = null;

// ---------- live numbers for the story ----------
function computeStats() {
  const byType = {};
  const byBorough = {};
  const milesByBorough = {};
  let totalM = 0;
  let longest = null;
  ITEMS.forEach(item => {
    byType[item.type] = (byType[item.type] || 0) + 1;
    byBorough[item.borough] = (byBorough[item.borough] || 0) + 1;
    const len = item.lengthM || streetLengthM(item);
    totalM += len;
    milesByBorough[item.borough] = (milesByBorough[item.borough] || 0) + len / 1609.34;
    if (!longest || len > longest.len) longest = { item, len };
  });
  const boroughs = Object.entries(byBorough).sort((a, b) => b[1] - a[1]);
  // The featured street should differ from the longest one (34th Avenue is both
  // right now), otherwise the two chapters would show the same line.
  const others = ITEMS.filter(i => i !== longest.item);
  const featured = others.find(i => FEATURED_STREET.test(`${i.onStreet}, ${i.borough}`)) ||
    others[Math.floor(Math.random() * others.length)];
  return {
    count: ITEMS.length,
    partners: new Set(ITEMS.map(i => i.orgName.trim().toLowerCase())).size,
    miles: totalM / 1609.34,
    byType,
    boroughs,
    milesByBorough,
    longest,
    featured
  };
}

function fillStats(s) {
  const values = {
    'count': s.count,
    'partners': s.partners,
    'miles': s.miles.toFixed(0),
    'peak-share': `${Math.round(s.miles / 83 * 100)}%`,   // share of the 83-mile peak
    'type-full': s.byType[TYPE_FULL] || 0,
    'type-schools': s.byType[TYPE_SCHOOLS] || 0,
    'type-limited': s.byType[TYPE_LIMITED] || 0,
    'top-borough': s.boroughs.length ? s.boroughs[0][0] : '--',
    'top-mi-borough': Object.entries(s.milesByBorough).sort((x, y) => y[1] - x[1]).map(e => e[0])[0] || '--',
    'top-mi-share': (() => {
      const e = Object.values(s.milesByBorough);
      const tot = e.reduce((x, y) => x + y, 0);
      return tot ? Math.round(Math.max(...e) / tot * 100) : '--';
    })(),
    'grant-max-total': `$${(s.count * 20000 / 1e6).toFixed(1)}M`,
    'bronx-count-share': (() => { const n = ITEMS.filter(i => i.borough === 'Bronx').length; const v = ITEMS.length ? n / ITEMS.length * 100 : 0; return v < 10 ? v.toFixed(1) : Math.round(v); })(),
    'bronx-count': ITEMS.filter(i => i.borough === 'Bronx').length,
    // the borough with the fewest miles this season, and its 2021 miles (Transportation Alternatives audit)
    ...(() => {
      const TA2021 = { 'Manhattan': 8.06, 'Brooklyn': 7.7, 'Queens': 6.1, 'Staten Island': 1.5, 'Bronx': 0.53 };
      const byMi = Object.entries(s.milesByBorough).sort((x, y) => y[1] - x[1]);
      const top = byMi[0] || ['--', 0];
      const byCount = (s.boroughs || []).slice().sort((x, y) => y[1] - x[1]);
      const most = byCount[0] || ['--', 0];
      const topCount = (byCount.find(e => e[0] === top[0]) || [top[0], 0])[1];
      return {
        'top-mi': top[1].toFixed(1),
        'top-mi-2021': TA2021[top[0]] !== undefined ? String(TA2021[top[0]]) : '--',
        'most-count-borough': most[0],
        'most-count-n': most[1],
        'top-count-n': topCount
      };
    })(),
    ...(() => {
      const TA2021 = { 'Manhattan': 8.06, 'Brooklyn': 7.7, 'Queens': 6.1, 'Staten Island': 1.5, 'Bronx': 0.53 };
      const e = Object.entries(s.milesByBorough).sort((x, y) => x[1] - y[1])[0] || ['--', 0];
      const tot = Object.values(s.milesByBorough).reduce((a, b) => a + b, 0);
      const v = tot ? e[1] / tot * 100 : 0;
      return {
        'low-mi-borough': e[0],
        'low-mi': e[1].toFixed(1),
        'low-mi-share': v < 10 ? v.toFixed(1) : Math.round(v),
        'low-mi-2021': TA2021[e[0]] !== undefined ? String(TA2021[e[0]]) : '--'
      };
    })(),
    'bronx-mi': (() => { const m = (s.milesByBorough && s.milesByBorough['Bronx']) || 0; return m.toFixed(1); })(),
    'bronx-school': ITEMS.filter(i => i.borough === 'Bronx' && i.type === TYPE_SCHOOLS).length,
    'bronx-mi-share': (() => {
      const tot = Object.values(s.milesByBorough).reduce((a, b) => a + b, 0);
      const v = tot ? (s.milesByBorough['Bronx'] || 0) / tot * 100 : 0;
      return v < 10 ? v.toFixed(1) : Math.round(v);
    })(),
    'longest-name': `${s.longest.item.onStreet}, ${s.longest.item.borough}`,
    'longest-miles': (s.longest.len / 1609.34).toFixed(1),
    'longest-org': s.longest.item.orgName,
    'featured-name': `${s.featured.onStreet}, ${s.featured.borough}`
  };
  document.querySelectorAll('[data-stat]').forEach(el => {
    const v = values[el.dataset.stat];
    if (v !== undefined) el.textContent = String(v);
  });

  const bars = document.getElementById('borough-bars');
  if (!bars) return;
  bars.textContent = '';
  const max = s.boroughs.length ? s.boroughs[0][1] : 1;
  s.boroughs.forEach(([name, n]) => {
    const row = document.createElement('div');
    row.className = 'bar-row';
    const label = document.createElement('span');
    label.textContent = name;
    const track = document.createElement('div');
    track.className = 'bar-track';
    const fill = document.createElement('div');
    fill.className = 'bar-fill';
    fill.style.setProperty('--w', `${(100 * n / max).toFixed(1)}%`);
    track.appendChild(fill);
    const num = document.createElement('span');
    num.className = 'bar-num';
    num.textContent = String(n);
    row.append(label, track, num);
    bars.appendChild(row);
  });
}


// ---------- stable "fraction of the lines" highlight ----------
// Lights up the same share of lines every time (e.g. 46% for "only 46% were open").
let lineRank = null;
function fraction(share) {
  return item => {
    if (!lineRank) {
      lineRank = new Map();
      ITEMS.slice().sort((a, b) => seededRand(a.id * 7.13) - seededRand(b.id * 7.13))
        .forEach((it, i) => lineRank.set(it, i));
    }
    return lineRank.get(item) < share * ITEMS.length;
  };
}

// ---------- small charts from data attributes ----------
// <div class="mini-bars" data-unit=" mi" data-bars='[["Peak", 83], ["2022", 20]]'>
// A value of "count" is replaced by the live number of Open Streets.
function renderMiniBars() {
  document.querySelectorAll('.mini-bars').forEach(el => {
    const unit = el.dataset.unit || '';
    const rows = JSON.parse(el.dataset.bars).map(([label, v]) => [label, v === 'count' ? ITEMS.length : Number(v)]);
    const max = Math.max(...rows.map(r => r[1]));
    el.textContent = '';
    rows.forEach(([label, v]) => {
      const row = document.createElement('div');
      row.className = 'bar-row';
      const name = document.createElement('span');
      name.textContent = label;
      const track = document.createElement('div');
      track.className = 'bar-track';
      const fill = document.createElement('div');
      fill.className = 'bar-fill';
      fill.style.setProperty('--w', `${(100 * v / max).toFixed(1)}%`);
      track.appendChild(fill);
      const num = document.createElement('span');
      num.className = 'bar-num';
      num.textContent = `${v}${unit}`;
      row.append(name, track, num);
      el.appendChild(row);
    });
  });
}

// <div class="diverge" data-rows='[["Pedestrians", -38, -42], ...]'> : label, citywide %, open streets %
function renderDiverging() {
  document.querySelectorAll('.diverge').forEach(el => {
    const rows = JSON.parse(el.dataset.rows);
    const maxAbs = Math.max(...rows.flatMap(r => [Math.abs(r[1]), Math.abs(r[2])]));
    el.textContent = '';
    rows.forEach(([label, city, os]) => {
      const row = document.createElement('div');
      row.className = 'dv-row';
      const name = document.createElement('span');
      name.textContent = label;
      const bars = document.createElement('div');
      bars.className = 'dv-bars';
      const axis = document.createElement('div');
      axis.className = 'dv-axis';
      bars.appendChild(axis);
      [[city, 'c-city', 3], [os, 'c-os', 21]].forEach(([v, cls, top]) => {
        const w = 46 * Math.abs(v) / maxAbs; // percent of the track
        const bar = document.createElement('div');
        bar.className = `dv-bar ${cls}`;
        bar.style.setProperty('--w', `${w.toFixed(1)}%`);
        if (v < 0) bar.style.right = '50%'; else bar.style.left = '50%';
        const val = document.createElement('span');
        val.className = 'dv-val';
        val.textContent = `${v > 0 ? '+' : ''}${v}%`;
        val.style.top = `${top + 1}px`;
        bar.style.top = `${top}px`;
        if (v < 0) val.style.right = `calc(50% + ${w.toFixed(1)}% + 4px)`;
        else val.style.left = `calc(50% + ${w.toFixed(1)}% + 4px)`;
        bars.append(bar, val);
      });
      row.append(name, bars);
      el.appendChild(row);
    });
  });
}


// Light up specific streets by name, e.g. street('34 Avenue', 'Queens')
function street(...pairs) {
  return item => {
    for (let i = 0; i < pairs.length; i += 2) {
      if (item.onStreet.toLowerCase() === pairs[i].toLowerCase() &&
          item.borough.toLowerCase() === pairs[i + 1].toLowerCase()) return true;
    }
    return false;
  };
}


// Frame the whole city on the (still hidden) map so its tiles load before the
// lines fly in, and so every street lands on screen. Leaves room on the left
// for the map card.
let mapFramed = false;
function frameMap() {
  if (!ITEMS.length) return;
  const all = L.latLngBounds(ITEMS.flatMap(i => i.latlngs));
  map.invalidateSize();
  map.fitBounds(all, { paddingTopLeft: [Math.min(420, window.innerWidth * 0.3), 40], paddingBottomRight: [40, 40], animate: false });
  mapFramed = true;
}


// ---------- line charts across the years ----------
// <div class="line-chart" data-unit=" mi" data-points='[[2021.6, 24, "Summer 2021", "Source text"], ...]'>
// Each point: [year (fractional; sets the x position), value, label, source].
// A value of "miles" or "count" is replaced by the live figure, a year of "now"
// by today's date. Only the first and last values are printed on the chart;
// hover (or tap / focus) any point to see its value, label and source.
// When the chapter becomes active the line draws itself from left to right and
// the points pop in along it.
function renderLineCharts() {
  const now = new Date();
  const nowYear = now.getFullYear() + (now.getMonth() + now.getDate() / 31) / 12;
  const live = { miles: Math.round(stats.miles * 10) / 10, count: ITEMS.length };
  const NS = 'http://www.w3.org/2000/svg';
  const mk = (tag, attrs, text) => {
    const el = document.createElementNS(NS, tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    if (text !== undefined) el.textContent = text;
    return el;
  };
  const DRAW_MS = 1400;

  document.querySelectorAll('.line-chart').forEach(el => {
    const unit = el.dataset.unit || '';
    const pts = JSON.parse(el.dataset.points).map(([x, v, label, source, url]) => ({
      x: x === 'now' ? nowYear : Number(x),
      v: typeof v === 'string' ? live[v] : Number(v),
      label, source, url
    }));
    const fmt = v => `${Number.isInteger(v) ? v : v.toFixed(1)}${unit}`;
    const num = v => `${Number.isInteger(v) ? v : v.toFixed(1)}`;
    const W = 600, H = 270, L = 44, R = 14, T = 40, B = 30;
    const x0 = Math.floor(Math.min(...pts.map(p => p.x)));
    const x1 = Math.ceil(Math.max(...pts.map(p => p.x)));
    // vertical axis from 0 to a round number above the highest value
    const rawMax = Math.max(...pts.map(p => p.v));
    const mag = Math.pow(10, Math.floor(Math.log10(rawMax)));
    const step = [1, 2, 2.5, 5, 10].map(s => s * mag).find(s => rawMax / s <= 5);
    const vMax = Math.ceil(rawMax / step) * step;
    // data-zoom="<year>": the chart starts narrow (only x0..<year> is shown, at
    // the full chart's scale) and grows out to the full range as el._lcZoom(k)
    // goes 0 -> 1, staying centered; the line draws along with it
    const zoomEnd = el.dataset.zoom ? Number(el.dataset.zoom) : null;
    let dEnd = zoomEnd !== null ? zoomEnd : x1;
    // plot width: starts square (as wide as the plot is tall) and widens to full
    const fullW = W - L - R, squareW = H - T - B;
    let plotW = zoomEnd !== null ? squareW : fullW;
    const X = x => L + (x - x0) / (dEnd - x0) * plotW;
    const Y = v => T + (1 - v / vMax) * (H - T - B);
    const growEls = [];   // lines whose right end follows the visible range

    const svg = mk('svg', { viewBox: `0 0 ${W} ${H}`, class: 'lc-svg', role: 'img' });
    // y axis: gridlines, tick labels and a title
    for (let v = 0; v <= vMax + 1e-9; v += step) {
      if (v > 0) { const gl = mk('line', { x1: L, x2: W - R, y1: Y(v), y2: Y(v), class: 'lc-grid' }); svg.appendChild(gl); growEls.push(gl); }
      svg.appendChild(mk('line', { x1: L - 5, x2: L, y1: Y(v), y2: Y(v), class: 'lc-axis' }));
      svg.appendChild(mk('text', { x: L - 9, y: Y(v) + 3.5, class: 'lc-ytick' }, num(Math.round(v * 100) / 100)));
    }
    svg.appendChild(mk('line', { x1: L, x2: L, y1: T - 10, y2: H - B, class: 'lc-axis' }));
    if (el.dataset.ylabel) svg.appendChild(mk('text', { x: L - 9, y: T - 20, class: 'lc-ytitle' }, el.dataset.ylabel));
    const xAxis = mk('line', { x1: L, x2: W - R, y1: H - B, y2: H - B, class: 'lc-axis' });
    svg.appendChild(xAxis);
    growEls.push(xAxis);
    const yearEls = [];
    for (let y = x0; y <= x1; y++) {
      const tk = mk('line', { x1: X(y), x2: X(y), y1: H - B, y2: H - B + 5, class: 'lc-axis' });
      const tx = mk('text', { x: X(y), y: H - B + 19, class: 'lc-year' }, String(y));
      svg.append(tk, tx);
      yearEls.push({ y, tk, tx });
    }

    // one continuous line, drawn in with stroke-dashoffset
    const coords = pts.map(p => [X(p.x), Y(p.v)]);
    const cum = [0];
    for (let i = 1; i < coords.length; i++) {
      cum.push(cum[i - 1] + Math.hypot(coords[i][0] - coords[i - 1][0], coords[i][1] - coords[i - 1][1]));
    }
    const totalLen = cum[cum.length - 1] || 1;
    const d = coords.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    const path = mk('path', { d, class: 'lc-path', pathLength: 1000 });
    svg.appendChild(path);

    const ptEls = [];
    pts.forEach((p, i) => {
      const last = i === pts.length - 1;
      const frac = cum[i] / totalLen;
      // each point appears when the line reaches it
      const delay = Math.round(frac * DRAW_MS);
      const g = mk('g', { class: 'lc-pt', style: `--d:${delay}ms`, tabindex: 0 });
      g.dataset.frac = frac.toFixed(4);
      g.appendChild(mk('circle', { cx: X(p.x), cy: Y(p.v), r: 16, class: 'lc-hit' }));
      // the latest point is live data: a soft pulsing ring behind it
      if (last) g.appendChild(mk('circle', { cx: X(p.x), cy: Y(p.v), r: 4.5, class: 'lc-pulse' }));
      g.appendChild(mk('circle', { cx: X(p.x), cy: Y(p.v), r: 4.5, class: 'lc-dot' }));
      // every value sits centred above its dot (units are on the vertical axis)
      g.appendChild(mk('text', { x: X(p.x), y: Y(p.v) - 13, class: 'lc-val', 'text-anchor': 'middle' }, num(p.v)));
      g._px = p.x;
      const show = () => {
        tip.textContent = '';
        const v = document.createElement('div'); v.className = 'lc-tip-val'; v.textContent = fmt(p.v);
        const l = document.createElement('div'); l.className = 'lc-tip-label'; l.textContent = p.label;
        const s = document.createElement('div'); s.className = 'lc-tip-src'; s.textContent = p.source;
        tip.append(v, l, s);
        const scale = (el.offsetWidth || el.getBoundingClientRect().width) / W;
        tip.style.left = `${X(p.x) * scale}px`;
        tip.style.top = `${Y(p.v) * scale}px`;
        tip.classList.toggle('lc-tip-left', X(p.x) > W * 0.6);
        tip.classList.add('visible');
      };
      const hide = () => tip.classList.remove('visible');
      g.addEventListener('mouseenter', show);
      g.addEventListener('mouseleave', hide);
      g.addEventListener('focus', show);
      g.addEventListener('blur', hide);
      // click (or Enter) opens the source in a new tab
      const open = () => { if (p.url) window.open(p.url, '_blank', 'noopener'); };
      g.addEventListener('click', open);
      g.addEventListener('keydown', e => { if (e.key === 'Enter') open(); });
      svg.appendChild(g);
      ptEls.push(g);
    });

    const tip = document.createElement('div');
    tip.className = 'lc-tip';
    el.textContent = '';
    el.style.position = 'relative';
    el.append(svg, tip);
    el._lcPath = path;
    el._lcPts = ptEls;
    if (zoomEnd !== null) {
      path.style.strokeDasharray = 'none';
      path.style.strokeDashoffset = '0';
      const first = pts[0].x, lastX = pts[pts.length - 1].x;
      el._lcZoom = k => {
        dEnd = zoomEnd + (x1 - zoomEnd) * k;              // visible range grows
        const tipX = first + (lastX - first) * k;          // line drawn up to here
        plotW = squareW + (fullW - squareW) * k;
        const right = L + plotW;
        growEls.forEach(ln => ln.setAttribute('x2', right.toFixed(1)));
        // start zoomed in (1.3x) on the 2020-2021 square, then zoom out smoothly to 1x
        const sc = 1 + 0.3 * (1 - k);
        const tx = ((W - R) - right) / 2 / W * 100;
        el.style.transform = `scale(${sc.toFixed(4)}) translateX(${tx.toFixed(3)}%)`;
        yearEls.forEach(({ y, tk, tx }) => {
          const xx = X(y).toFixed(1);
          tk.setAttribute('x1', xx); tk.setAttribute('x2', xx); tx.setAttribute('x', xx);
          const a = String(Math.max(0, Math.min(1, 1 - (y - dEnd) * 4)));
          tk.style.opacity = a; tx.style.opacity = a;
        });
        const segs = [];
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i];
          if (p.x <= tipX + 1e-6) { segs.push([X(p.x), Y(p.v)]); continue; }
          const q = pts[i - 1];
          if (q) {
            const f = (tipX - q.x) / (p.x - q.x);
            segs.push([X(tipX), Y(q.v + (p.v - q.v) * f)]);
          }
          break;
        }
        path.setAttribute('d', segs.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' '));
        ptEls.forEach(g => {
          const px = X(g._px);
          g.querySelectorAll('circle').forEach(c => c.setAttribute('cx', px.toFixed(1)));
          const t = g.querySelector('text'); if (t) t.setAttribute('x', px.toFixed(1));
          g.classList.toggle('show', g._px <= tipX + 0.02);
        });
      };
      el._lcZoom(0);
    }
  });
}

// ---------- Trend stage sync (holds at 2020 peak, draws in sync with 2026 ruler glide) ----------
let trendRaf = 0;
let trendCur = 0;
function trendApply(k) {
  trendCur = Math.max(0, Math.min(1, k));
  const el = document.querySelector('.stage-panel[data-panel="trend"] .line-chart');
  if (!el || !el._lcPath) return;
  if (el._lcZoom) { el._lcZoom(trendCur); return; }
  el._lcPath.style.strokeDashoffset = String(((1 - trendCur) * 1000).toFixed(2));
  el._lcPts.forEach(g => {
    const f = Number(g.dataset.frac || 0);
    g.classList.toggle('show', f === 0 || trendCur >= f - 0.004);
  });
}
function trendSync(mode) {
  cancelAnimationFrame(trendRaf);
  const el = document.querySelector('.stage-panel[data-panel="trend"] .line-chart');
  if (!el || !el._lcPath) return;
  const target = mode === 'draw' ? 1 : 0;
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const from = trendCur;
  if (reduced || Math.abs(target - from) < 0.005) { trendApply(target); return; }
  const now = performance.now();
  const hasPan = typeof fPan === 'object' && fPan && fPan.dur > 100 && (fPan.t0 + fPan.dur) > now + 100;
  const start = hasPan ? Math.max(now, fPan.t0 - 150) : now + 200;
  const dur = hasPan ? Math.max(600, (fPan.t0 + fPan.dur) - start) : (mode === 'draw' ? 1400 : 600);
  const ease = x => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  trendApply(from);
  const tick = t => {
    const raw = Math.max(0, Math.min(1, (t - start) / dur));
    trendApply(from + (target - from) * ease(raw));
    if (raw < 1) trendRaf = requestAnimationFrame(tick);
  };
  trendRaf = requestAnimationFrame(tick);
}


// ---------- donut (share of a whole) ----------
// <div class="donut" data-highlight="Bronx" data-unit="%" data-slices='[["Manhattan", 33.7], ...]'>
// or data-live="boroughs" to use this season's live counts per borough.
// data-highlight can list several names ("Bronx,Staten Island"); highlighted
// slices are black and their combined share sits in the middle. Slices are
// outlined in black so they read clearly against the paper, and pop in one
// after another when the chapter becomes active.
function renderDonuts() {
  const NS = 'http://www.w3.org/2000/svg';
  const mk = (tag, attrs, text) => {
    const el = document.createElementNS(NS, tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    if (text !== undefined) el.textContent = text;
    return el;
  };
  // slices run clockwise from largest to smallest, shaded in order along a
  // light-to-dark ramp; the ramp runs whichever way puts the darkest shade on
  // the highlighted slice(s)
  const RAMP = ['#F2F1ED', '#C9C9C6', '#9D9D9A', '#6A6A68', '#1A1A1A'];
  const BORO_ORDER = ['Manhattan', 'Brooklyn', 'Queens', 'Bronx', 'Staten Island'];
  const arc = (cx, cy, r0, r1, a0, a1) => {
    const p = (r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const [x0, y0] = p(r1, a0), [x1, y1] = p(r1, a1), [x2, y2] = p(r0, a1), [x3, y3] = p(r0, a0);
    return `M${x0},${y0} A${r1},${r1} 0 ${large} 1 ${x1},${y1} L${x2},${y2} A${r0},${r0} 0 ${large} 0 ${x3},${y3} Z`;
  };
  document.querySelectorAll('.donut').forEach((el, di) => {
    let slices = el.dataset.live === 'boroughs'
      ? stats.boroughs.map(([n, v]) => [n, v])
      : JSON.parse(el.dataset.slices);
    const topName = slices.slice().sort((x, y) => y[1] - x[1])[0][0];
    // largest first; ties keep the usual borough order
    slices = slices.slice().sort((x, y) => (y[1] - x[1]) ||
      (BORO_ORDER.indexOf(x[0]) - BORO_ORDER.indexOf(y[0])));
    const unit = el.dataset.unit || '';
    const hiList = (el.dataset.highlight === 'top' ? [topName] : (el.dataset.highlight || '').split(','))
      .map(s => s.trim()).filter(Boolean);
    const isHi = n => hiList.includes(n);
    const total = slices.reduce((s, [, v]) => s + v, 0);
    const svg = mk('svg', { viewBox: '0 0 200 200', class: 'dn-svg', role: 'img' });
    let a = -Math.PI / 2;
    // ramp position follows slice order; flip it if the highlight sits at the big end
    const hiIdx = slices.map(([n], i) => (isHi(n) ? i : -1)).filter(i => i >= 0);
    const hiAtStart = hiIdx.length && hiIdx.reduce((s, i) => s + i, 0) / hiIdx.length < (slices.length - 1) / 2;
    const rampAt = i => {
      const k = slices.length > 1 ? i / (slices.length - 1) : 1;
      return RAMP[Math.round((hiAtStart ? 1 - k : k) * (RAMP.length - 1))];
    };
    const colors = slices.map((_, i) => rampAt(i));
    // the ring unfolds clockwise: a mask sweeps around it
    const mid = `dnm${di}`;
    const mask = mk('mask', { id: mid, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: 200, height: 200 });
    mask.appendChild(mk('circle', {
      cx: 100, cy: 100, r: 71, pathLength: 100, class: 'dn-sweep',
      transform: 'rotate(-90 100 100)'
    }));
    svg.appendChild(mk('defs', {})).appendChild(mask);
    const g = mk('g', { mask: `url(#${mid})` });
    slices.forEach(([name, v], i) => {
      const sweep = v / total * Math.PI * 2;
      g.appendChild(mk('path', {
        d: arc(100, 100, 50, 92, a, a + sweep),
        class: 'dn-slice', style: `fill:${colors[i]}`
      }));
      a += sweep;
    });
    svg.appendChild(g);
    // the headline share sits under the ring, never on it
    const fig = document.createElement('div');
    fig.className = 'dn-fig';
    fig.appendChild(svg);
    const hiSum = slices.filter(([n]) => isHi(n)).reduce((s, [, v]) => s + v, 0);
    if (hiList.length) {
      const pct = hiSum / total * 100;
      const cap = document.createElement('div');
      cap.className = 'dn-cap';
      const big = document.createElement('span');
      big.className = 'dn-cap-num';
      big.textContent = `${pct < 10 ? pct.toFixed(1) : Math.round(pct)}%`;
      const lab = document.createElement('span');
      lab.className = 'dn-cap-label';
      lab.textContent = hiList.join(' + ');
      cap.append(big, lab);
      fig.appendChild(cap);
    }
    const legend = document.createElement('ul');
    legend.className = 'dn-legend';
    slices.forEach(([name, v], i) => {
      const li = document.createElement('li');
      if (isHi(name)) li.className = 'dn-hi';
      const sw = document.createElement('i');
      sw.style.background = colors[i];
      const n = document.createElement('span'); n.textContent = name;
      const val = document.createElement('b'); val.textContent = `${v}${unit}`;
      li.append(sw, n, val);
      legend.appendChild(li);
    });
    el.textContent = '';
    el.append(fig, legend);
  });
}

// ---------- Who gets the streets: one donut, three years ----------
// The card plays 2021 -> 2022 -> today when it comes into view; the year tabs
// jump to any year. Every year is shown as each borough's share (percent), so
// the slices can morph from one year to the next. Borough order and shades stay
// fixed (light to dark), with the Bronx, the story's focus, darkest.
const BD_ORDER = ['Manhattan', 'Brooklyn', 'Queens', 'Staten Island', 'Bronx'];
const BD_RAMP = ['#F2F1ED', '#C9C9C6', '#9D9D9A', '#6A6A68', '#1A1A1A'];
const BD_BEAT_MS = 3600;
let bd = null;

function bdYears() {
  const pct = obj => {
    const tot = BD_ORDER.reduce((s, n) => s + (obj[n] || 0), 0) || 1;
    return BD_ORDER.map(n => (obj[n] || 0) / tot * 100);
  };
  const live = stats ? stats.milesByBorough : {};
  return [
    // TA 2021: active Open Street miles by borough (8.06 / 7.7 / 6.1 / 1.5 / 0.53 of ~24 mi)
    { label: '2021', total: 24, shares: pct({ 'Manhattan': 8.06, 'Brooklyn': 7.7, 'Queens': 6.1, 'Staten Island': 1.5, 'Bronx': 0.53 }) },
    // NYT 2022: miles; the Bronx and Staten Island are "less than a half-mile" each (drawn at 0.5)
    { label: '2022', total: 20, shares: pct({ 'Manhattan': 8.8, 'Brooklyn': 7.6, 'Queens': 3, 'Staten Island': 0.5, 'Bronx': 0.5 }),
      under: ['Staten Island', 'Bronx'] },
    // today: share of miles in the live DOT data
    { label: String(new Date().getFullYear()), total: stats ? stats.miles : 0, shares: pct(live) },
    // today: share of streets (count), the same measure as 2021
    { label: String(new Date().getFullYear()), total: stats ? stats.miles : 0, shares: pct(stats ? Object.fromEntries(stats.boroughs) : {}) }
  ];
}

function renderBoroDonut() {
  const host = document.getElementById('boro-donut');
  if (!host) return;
  const NS = 'http://www.w3.org/2000/svg';
  const mk = (tag, attrs) => {
    const el = document.createElementNS(NS, tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    return el;
  };
  const svg = mk('svg', { viewBox: '0 0 200 200', class: 'dn-svg', role: 'img' });
  const mask = mk('mask', { id: 'bdmask', maskUnits: 'userSpaceOnUse', x: -30, y: -30, width: 260, height: 260 });   // room for popped slices
  mask.appendChild(mk('circle', { cx: 100, cy: 100, r: 71, pathLength: 100, class: 'dn-sweep', transform: 'rotate(-90 100 100)' }));
  svg.appendChild(mk('defs', {})).appendChild(mask);
  const g = mk('g', { mask: 'url(#bdmask)', class: 'dn-ring' });
  const paths = BD_ORDER.map((n, i) => {
    const pth = mk('path', { class: 'dn-slice', style: `fill:${BD_RAMP[i]}` });
    g.appendChild(pth);
    return pth;
  });
  svg.appendChild(g);
  const yearEl = mk('text', { x: 100, y: 100, class: 'dn-year', 'dominant-baseline': 'central' });
  svg.appendChild(yearEl);
  const fig = document.createElement('div');
  fig.className = 'dn-fig';
  const cap = document.createElement('div');
  cap.className = 'dn-cap';
  cap.innerHTML = '<span class="dn-cap-num"></span><span class="dn-cap-label">Bronx</span>';
  fig.append(svg, cap);
  const legend = document.createElement('ul');
  legend.className = 'dn-legend';
  const vals = BD_ORDER.map((n, i) => {
    const li = document.createElement('li');
    const sw = document.createElement('i'); sw.style.background = BD_RAMP[i]; sw.className = 'dn-sw';
    const nm = document.createElement('span'); nm.textContent = n;
    const b = document.createElement('b');
    li.append(sw, nm, b);
    legend.appendChild(li);
    return b;
  });
  host.textContent = '';
  host.append(fig, legend);
  const card = host.closest('.stage-panel');
  bd = { years: bdYears(), paths, vals, card, capNum: cap.querySelector('.dn-cap-num'), yearEl, ring: g,
    cur: null, beat: -1, timers: [], raf: 0 };
  bdShow(0, true);
}

function bdArc(a0, a1) {
  const p = (r, a) => [100 + r * Math.cos(a), 100 + r * Math.sin(a)];
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const [x0, y0] = p(92, a0), [x1, y1] = p(92, a1), [x2, y2] = p(50, a1), [x3, y3] = p(50, a0);
  return `M${x0},${y0} A92,92 0 ${large} 1 ${x1},${y1} L${x2},${y2} A50,50 0 ${large} 0 ${x3},${y3} Z`;
}

// Slices run clockwise from the largest to the smallest, shaded light to dark
// in that order, so the shade always says the rank. `order` is the index list
// for the year being shown (kept fixed while the shares morph).
function bdDraw(shares, order) {
  let a = -Math.PI / 2;
  (order || bd.order || BD_ORDER.map((_, i) => i)).forEach((i, rank) => {
    const s = shares[i];
    const sweep = Math.max(0.0001, s / 100 * Math.PI * 2);
    bd.paths[i].setAttribute('d', bdArc(a, a + sweep));
    bd.paths[i].style.fill = BD_RAMP[rank];
    // direction a slice pops out in (from the center through its middle)
    const mid = a + sweep / 2;
    bd.paths[i].style.setProperty('--dx', `${(Math.cos(mid) * 11).toFixed(2)}px`);
    bd.paths[i].style.setProperty('--dy', `${(Math.sin(mid) * 11).toFixed(2)}px`);
    a += sweep;
  });
}

// Call out boroughs on the donut: their slices pop out, their legend rows grow,
// everything else steps back. cap = { num, label } replaces the number under the ring.
let bdFocusTimer = 0;
function bdFocus(names, cap) {
  if (!bd) return;
  const host = document.getElementById('boro-donut');
  // if the donut is still unfolding, let it finish as a plain ring first
  const panel = host.closest('.stage-panel');
  const since = performance.now() - Number(panel.dataset.shownAt || 0);
  const wait = Math.max(0, 1500 - since);
  clearTimeout(bdFocusTimer);
  if (wait > 0) {
    BD_ORDER.forEach((n, i) => {
      bd.paths[i].classList.remove('pop');
      bd.vals[i].parentElement.classList.remove('dn-focus', 'dn-hi');
    });
    host.querySelector('.dn-cap').classList.remove('show');   // the number waits for its callout
    bdFocusTimer = setTimeout(() => bdFocus(names, cap), wait);
    return;
  }
  host.classList.toggle('has-focus', names.length > 0);
  BD_ORDER.forEach((n, i) => {
    const on = names.includes(n);
    bd.paths[i].classList.toggle('pop', on);
    bd.vals[i].parentElement.classList.toggle('dn-focus', on);
    bd.vals[i].parentElement.classList.toggle('dn-hi', on);   // bold legend row = the called-out slice
  });
  // the number under the ring describes the one slice being called out, and
  // appears together with the callout (no callout, no number)
  const capEl = host.querySelector('.dn-cap');
  const lab = host.querySelector('.dn-cap-label');
  const name = names[0];
  capEl.classList.remove('show');
  if (!name) return;
  const i = BD_ORDER.indexOf(name);
  const year = bd.years[bd.beat] || bd.years[0];
  const under = year.under && year.under.includes(name);
  const num = cap ? cap.num : `${under ? '< ' : ''}${bdFmt(year.shares[i])}%`;
  const text = cap ? cap.label : name;
  const same = bd.capNum.textContent === num && lab.textContent === text;
  setTimeout(() => {
    bd.capNum.textContent = num;
    lab.textContent = text;
    capEl.classList.add('show');
  }, same ? 0 : 180);
}

// borough with the most Open Street miles in the live data
function bdTopMiles() {
  if (!stats) return 'Brooklyn';
  return Object.entries(stats.milesByBorough).sort((x, y) => y[1] - x[1])[0][0];
}
// the borough with the fewest Open Street miles this season
function bdLowMiles() {
  if (!stats) return 'Staten Island';
  return Object.entries(stats.milesByBorough).sort((x, y) => x[1] - y[1])[0][0];
}

function bdFmt(v) { return v < 10 ? v.toFixed(1) : String(Math.round(v)); }

function bdShow(beat, instant) {
  if (!bd) return;
  bd.years = bdYears();   // live miles may have arrived since the first render
  const year = bd.years[beat];
  bd.beat = beat;
  bd.card.querySelectorAll('.bd-year').forEach(b => b.classList.toggle('on', +b.dataset.beat === beat));
  bd.card.querySelectorAll('.bd-text').forEach(p => p.classList.toggle('on', +p.dataset.beat === beat));
  const bi = BD_ORDER.indexOf('Bronx');
  bd.capNum.textContent = `${year.under && year.under.includes('Bronx') ? '< ' : ''}${bdFmt(year.shares[bi])}%`;
  bd.yearEl.textContent = year.label;
  // ring area follows that year's total miles (largest year = full size)
  const maxTotal = Math.max(...bd.years.map(y => y.total || 0));
  bd.ring.style.transform = `scale(${(year.total && maxTotal ? Math.sqrt(year.total / maxTotal) : 1).toFixed(4)})`;
  // rank for this year: largest first; legend rows glide smoothly into new rank (FLIP)
  const order = BD_ORDER.map((_, i) => i).sort((x, y) => year.shares[y] - year.shares[x]);
  bd.order = order;
  const legend = bd.card.querySelector('.dn-legend');
  const prevTops = instant ? null : BD_ORDER.map((_, i) => bd.vals[i].parentElement.getBoundingClientRect().top);
  order.forEach((i, rank) => {
    const li = bd.vals[i].parentElement;
    li.style.setProperty('--rank', rank);
    li.querySelector('.dn-sw').style.background = BD_RAMP[rank];
    legend.appendChild(li);   // re-append in rank order
  });
  if (prevTops) {
    const moved = [];
    BD_ORDER.forEach((_, i) => {
      const li = bd.vals[i].parentElement;
      const dy = prevTops[i] - li.getBoundingClientRect().top;
      if (Math.abs(dy) > 0.5) {
        li.style.transition = 'none';
        li.style.transform = `translateY(${dy.toFixed(1)}px)`;
        moved.push(li);
      }
    });
    if (moved.length) {
      void legend.offsetHeight;
      moved.forEach(li => {
        li.style.transition = 'transform 0.75s cubic-bezier(0.22, 1, 0.36, 1), padding 0.4s ease, font-size 0.4s ease';
        li.style.transform = 'translateY(0)';
      });
      clearTimeout(bd.flipTimer);
      bd.flipTimer = setTimeout(() => {
        moved.forEach(li => { li.style.transition = ''; li.style.transform = ''; });
      }, 800);
    }
  }
  const from = bd.cur ? bd.cur.slice() : year.shares.slice();
  const to = year.shares.slice();
  cancelAnimationFrame(bd.raf);
  const setVals = vals => {
    BD_ORDER.forEach((n, i) => {
      const under = year.under && year.under.includes(n);
      bd.vals[i].textContent = `${under ? '< ' : ''}${bdFmt(vals[i])}%`;
    });
  };
  if (instant) { bd.cur = to; setVals(to); bdDraw(to, order); return; }
  const t0 = performance.now(), dur = 900;
  const ease = x => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const tick = () => {
    const k = ease(Math.min(1, (performance.now() - t0) / dur));
    bd.cur = from.map((f, i) => f + (to[i] - f) * k);
    setVals(bd.cur);
    bdDraw(bd.cur, order);
    if (k < 1) bd.raf = requestAnimationFrame(tick);
  };
  bd.raf = requestAnimationFrame(tick);
}

function bdStop() {
  if (!bd) return;
  bd.timers.forEach(clearTimeout);
  bd.timers = [];
}

// entering the chapter: start at 2021 and step through the years
function boroDonutPlay() {
  if (!bd) return;
  bd.years = bdYears();   // live miles may have arrived since the first render
  bdStop();
  bdShow(0, true);
  [1, 2].forEach((beat, k) => {
    bd.timers.push(setTimeout(() => { if (currentStep === 'boroughs') bdShow(beat); }, BD_BEAT_MS * (k + 1)));
  });
}

// ---------- The budget: $6.4M as 320 squares of $20,000 ----------
// s0) one big light square, "$20,000"   s1) it shrinks to its spot and the
// other 319 light squares fill in ($6.4M; possible streets)   s2) this
// season's streets turn bright orange.
const BG_TOTAL = 6400000, BG_UNIT = 20000;
let bgTimers = [];
(function buildBudget() {
  const grid = document.getElementById('bg-grid');
  if (!grid) return;
  const n = BG_TOTAL / BG_UNIT;
  for (let i = 0; i < n; i++) {
    const s = document.createElement('i');
    s.style.setProperty('--i', i);
    grid.appendChild(s);
  }
  // the first square, drawn on its own so it can shrink with a crisp 1px border
  const hero = document.createElement('b');
  hero.className = 'bg-hero';
  hero.innerHTML = '<span>$20,000</span>';
  grid.appendChild(hero);
})();
function budgetPlay() {
  const panel = document.querySelector('.stage-panel[data-panel="budget"]');
  const grid = document.getElementById('bg-grid');
  if (!panel || !grid) return;
  bgTimers.forEach(clearTimeout);
  bgTimers = [];
  // back to the empty state instantly
  panel.classList.add('bg-reset');
  panel.classList.remove('s0', 's1', 's2');
  const count = (stats && stats.count) || 193;
  grid.querySelectorAll('i').forEach((sq, i) => {
    sq.classList.toggle('today', i < count);
    sq.style.setProperty('--t', Math.max(0, i - 0));
  });
  void panel.offsetWidth;
  panel.classList.remove('bg-reset');
  void panel.offsetWidth;
  const step = (cls, ms) => bgTimers.push(setTimeout(() => {
    if (currentStep === 'p1-pays') panel.classList.add(cls);
  }, ms));
  step('s0', 60);
  step('s1', 1700);
  step('s2', 4900);
}

// ---------- Summary: Open Street feet per 1,000 residents, by borough ----------
// 2020 Census population by borough (NYC Planning)
const BORO_POP = { 'Manhattan': 1694251, 'Brooklyn': 2736074, 'Queens': 2405464, 'Bronx': 1472654, 'Staten Island': 495747 };
// Operators that are business groups (improvement districts, merchant
// associations, partnerships and the like), matched on the operator's name in
// the DOT data. This is a keyword match, not an official DOT field.
const BIZ_GROUP = /\bbid\b|business improvement|partnership|alliance|merchants|chamber|development corp|ldc\b|district management|management association/i;
// [borough, feet per 1,000 residents, share of its miles run by business groups],
// most feet per resident first; also fills in the numbers both cards quote
function ppRows() {
  const bizMi = {};
  ITEMS.forEach(i => {
    if (BIZ_GROUP.test(i.orgName)) bizMi[i.borough] = (bizMi[i.borough] || 0) + i.lengthM / 1609.34;
  });
  const rows = Object.keys(BORO_POP).map(n => {
    const mi = stats.milesByBorough[n] || 0;
    return [n, mi * 5280 / (BORO_POP[n] / 1000), mi ? Math.min(1, (bizMi[n] || 0) / mi) : 0];
  }).sort((a, b) => b[1] - a[1]);
  const top = rows[0], low = rows[rows.length - 1];
  const setPP = (k, val) => document.querySelectorAll(`[data-stat="${k}"]`).forEach(el => { el.textContent = val; });
  setPP('pp-top-boro', top[0]);
  setPP('pp-low-boro', low[0] === 'Bronx' ? 'the Bronx' : low[0]);
  setPP('pp-top-ft', top[1].toFixed(1));
  setPP('pp-low-ft', low[1].toFixed(1));
  setPP('pp-ratio', (top[1] / (low[1] || 1)).toFixed(1));
  setPP('pp-top-biz', Math.round(top[2] * 100));
  setPP('pp-low-biz', low[2] < 0.005
    ? 'none'
    : `${Math.round(low[2] * 100)}%`);
  preventWidows(document);
  return rows;
}

// One chart for two chapters, so the second builds on the first: bars are feet
// of Open Street per 1,000 residents; with `split` on, the part of each bar run
// by business groups stays dark, the rest turns grey, and its share appears.
function renderPerPerson(split) {
  // Streets to scale: each borough's Open Street space per 1,000 residents is
  // drawn as one street piece on a 0-30 ft ruler, in the budget chart's
  // oranges. In "split" mode the part run by business groups turns bright orange.
  const host = document.getElementById('pp-chart');
  if (!host || !stats) return;
  const rows = ppRows();
  const SCALE = 30;                           // ft across the track
  const pct = ft => `${(ft / SCALE * 100).toFixed(2)}%`;
  const key = rows.map(r => r.join(':')).join('|');
  if (host.dataset.key !== key) {          // first time, or the live data changed
    host.dataset.key = key;
    const ticks = [0, 5, 10, 15, 20, 25, 30].map(t =>
      `<span class="pp-tick" style="left:${pct(t)}">${t === 0 ? '0 ft' : t}</span>`).join('');
    host.innerHTML = '<div class="pp-head">Feet of Open Street per 1,000 residents</div>' +
      rows.map((r, i) =>
        `<div class="pp-row" style="--w:${pct(r[1])}; --b:${r[2].toFixed(3)}; --d:${i * 110}ms">` +
        `<span class="pp-name">${r[0]}</span>` +
        `<span class="pp-track"><span class="pp-st"><em${r[2] > 0 ? '' : ' class="zero"'}></em></span></span>` +
        `<b class="pp-val">${r[1].toFixed(1)} ft</b><b class="pp-share">${Math.round(r[2] * 100)}%</b></div>`).join('') +
      `<div class="pp-row pp-rulerrow"><span></span><span class="pp-ruler">${ticks}</span><span></span><span></span></div>` +
      '<div class="pp-foot"><span class="pp-key"><span><i class="pp-k-biz"></i>Run by business groups</span>' +
      '<span><i class="pp-k-oth"></i>Run by other operators</span></span></div>';
    host.classList.remove('in');
    void host.offsetWidth;
    host.classList.add('in');
  }
  host.classList.toggle('split', !!split);
}

// ---------- Part I photo mosaic (uniform 8x6 NYC Open Streets grid around p1-plan) ----------
(function buildP1Mosaic() {
  const host = document.getElementById('p1-mosaic');
  if (!host) return;
  const FILES = [
    'assets/longest.jpg',
    'assets/ms_washington_street_1.jpg',
    'assets/promise.jpg',
    'assets/ms_broadway_flatiron_nomad_1.jpg',
    'assets/type-full.jpg',
    'assets/ms_christopher_street_1.jpg',
    'assets/ms_broadway_flatiron_nomad_2.jpg',
    'assets/who-pays.jpg',
    'assets/ms_gansevoort_street_2.jpg',
    'assets/intro.jpg',
    'assets/ms_waverly_place_1.jpg',
    'assets/ms_clarkson_street_3.jpg',
    'assets/quote-davol.jpg',
    'assets/ms_broadway_flatiron_nomad_3.jpg',
    'assets/ms_washington_street_2.jpg',
    'assets/ms_christopher_street_4.jpg',
    'assets/ms_broadway_flatiron_nomad_4.jpg',
    'assets/ms_clarkson_street_2.jpg',
    'assets/ms_washington_place_1.jpg',
    'assets/ms_broadway_flatiron_nomad_6.jpg',
    'assets/ms_broadway_flatiron_nomad_5.jpg',
    'assets/ms_broadway_flatiron_nomad_7.jpg',
    'assets/ms_broadway_flatiron_nomad_8.jpg',
    'assets/ms_christopher_street_2.jpg',
    'assets/ms_christopher_street_3.jpg',
    'assets/ms_clarkson_street_1.jpg',
    'assets/ms_clarkson_street_4.jpg',
    'assets/ms_east_22_street_1.jpg',
    'assets/ms_east_22_street_2.jpg',
    'assets/ms_gansevoort_street_1.jpg',
    'assets/ms_little_west_12_street_1.jpg',
    'assets/ms_waverly_place_2.jpg',
    'assets/8610574f_st_marks_place.jpg',
    'assets/336d1fd3_amsterdam_avenue.jpg',
    'assets/598a8717_irving_place.jpg',
    'assets/848b6f9f_woodside_avenue.jpg',
    'assets/962d5b3d_austin_street.jpg',
    'assets/a99ed547_east_77_street.jpg',
    'assets/bd2ca6d9_east_100_street.jpg',
    'assets/cc6bbdfc_5_avenue.jpg',
    'assets/d1a486ae_72_street.jpg',
    'assets/deed814c_west_28_street.jpg',
    'assets/31ee0a5b_west_21_street.jpg',
    'assets/5a8a9703_east_92_street.jpg'
  ];
  // Uniform 8x6 grid skipping the exact center 2x2 hole (cols 4-5, rows 3-4)
  const SLOTS = [];
  for (let r = 1; r <= 6; r++) {
    for (let c = 1; c <= 8; c++) {
      if ((r === 3 || r === 4) && (c === 4 || c === 5)) continue;
      SLOTS.push([c, r]);
    }
  }
  const queue = [];
  SLOTS.forEach(([c, r], idx) => {
    const dc = c - 4.5, dr = r - 3.5;
    const tile = document.createElement('div');
    tile.className = 'm-tile';
    tile.style.gridColumn = String(c);
    tile.style.gridRow = String(r);
    tile.dataset.bucket = String(c <= 3 ? 0 : c <= 5 ? 1 : 2);
    tile.dataset.idx = String(idx);
    // Outward starting offset for the blurry entrance from off-screen
    tile.style.setProperty('--ox', `${(dc * 38).toFixed(0)}px`);
    tile.style.setProperty('--oy', `${(dr * 34).toFixed(0)}px`);
    // Deterministic organic stagger across the 44 tiles
    const order = (idx * 17 + 5) % SLOTS.length;
    tile.style.setProperty('--d', `${Math.round(order * 28)}ms`);
    const inner = document.createElement('div');
    inner.className = 'm-tile-in';
    const img = document.createElement('img');
    const url = FILES[idx % FILES.length];
    img.alt = '';
    img.decoding = 'async';
    let tries = 0;
    img.onerror = () => {
      if (++tries <= 3) setTimeout(() => {
        const sep = url.includes('?') ? '&' : '?';
        img.src = url.startsWith('http') ? url : `${url}${sep}r=${tries}`;
      }, 350 * tries);
    };
    queue.push([img, url]);
    inner.appendChild(img);
    tile.appendChild(inner);
    host.appendChild(tile);
  });
  // Load mosaic photos in gentle batches (4 at a time) so we never burst-drop
  // connections through the proxy, with automatic retry above if any fail.
  let qi = 0;
  const loadBatch = () => {
    const end = Math.min(queue.length, qi + 4);
    for (; qi < end; qi++) queue[qi][0].src = queue[qi][1];
    if (qi < queue.length) setTimeout(loadBatch, 35);
  };
  setTimeout(loadBatch, 80);

  // Lock every tile to the exact uniform size that makes the center 2x2 hole
  // match the p1-plan card with 24px equal margin on all 4 sides when static.
  const GAP = 24, MARGIN = 28;
  const syncSortTargets = () => {
    const targets = [...document.querySelectorAll('#types-grid .type-img')];
    if (targets.length < 3) return;
    // Measure against the exact centered #stage box (left: 3vw, right: 60px)
    // so targets align pixel-for-pixel even when measured before entering p1-types.
    const prevStage = document.body.dataset.stage;
    const needSwap = prevStage !== 'types';
    if (needSwap) document.body.dataset.stage = 'types';
    const hostRect = host.getBoundingClientRect();
    const tRects = targets.map(el => {
      const r = el.getBoundingClientRect();
      return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width, h: r.height };
    });
    if (needSwap) {
      if (prevStage) document.body.dataset.stage = prevStage;
      else delete document.body.dataset.stage;
    }
    host.querySelectorAll('.m-tile').forEach(tile => {
      const tw = tile.offsetWidth, th = tile.offsetHeight;
      if (!tw || !th) return;
      const b = Number(tile.dataset.bucket) || 0;
      const idx = Number(tile.dataset.idx) || 0;
      const t = tRects[b];
      const cx = hostRect.left + tile.offsetLeft + tw / 2;
      const cy = hostRect.top + tile.offsetTop + th / 2;
      const dx = t.cx - cx;
      const dy = t.cy - cy;
      const sc = Math.min(t.w / tw, t.h / th) * 0.95;
      const rot = (((idx * 7) % 11) - 5) * 0.55; // subtle -2.7deg..+2.7deg deck fan
      const dist = Math.hypot(dx, dy);
      const sd = Math.min(180, Math.round(dist * 0.2));
      tile.style.setProperty('--sx', `${dx.toFixed(1)}px`);
      tile.style.setProperty('--sy', `${dy.toFixed(1)}px`);
      tile.style.setProperty('--ss', sc.toFixed(3));
      tile.style.setProperty('--sr', `${rot.toFixed(1)}deg`);
      tile.style.setProperty('--sd', `${sd}ms`);
    });
  };
  window.syncMosaicSortTargets = syncSortTargets;
  const syncHole = () => {
    const card = document.querySelector('.step[data-step="p1-plan"] .card');
    if (!card) return;
    const cw = card.offsetWidth, ch = card.offsetHeight;
    if (!cw || !ch) return;
    const extra = Math.max(0, MARGIN - GAP) * 2;
    host.style.setProperty('--mcw', `${((cw + extra - GAP) / 2).toFixed(1)}px`);
    host.style.setProperty('--mrh', `${((ch + extra - GAP) / 2).toFixed(1)}px`);
    requestAnimationFrame(syncSortTargets);
  };
  syncHole();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(syncHole);
  window.addEventListener('resize', syncHole);
})();

// ---------- what each chapter does ----------
// highlight: which lines stay bright in the pile (null = all of them)
// map: true for the chapter where the pile turns into the map
// One spec object per formation, shared by the chapters that keep the same
// picture, so the graph stays still while only the text scrolls.
const F_PLAN = { miles: 83, ghost: 100 };
const F_TODAY = { live: true };
const typesWith = focus => ({ byType: true, focus });
const F_TYPES = typesWith(null);

const STEPS = {
  'hero':          { highlight: null },
  // Part I: the plan
  'p1-plan':       { highlight: null, panel: 'mosaic' },
  'p1-types':      { highlight: null, panel: 'types', onEnter: () => { clearTypeHover(); if (window.syncMosaicSortTargets) window.syncMosaicSortTargets(); } },
  'p1-trend':      { highlight: null, formation: F_PLAN, panel: 'trend', trend: 'peak' },
  'p1-today':      { highlight: null, formation: F_TODAY, panel: 'trend', trend: 'draw' },
  'p1-pays':       { highlight: null, panel: 'budget', onEnter: () => budgetPlay() },
  // Part II: who got the streets (the donut stays on the stage)
  'p2-intro':      { highlight: null },
  'p2-bronx':      { highlight: i => i.borough === 'Bronx', panel: 'donut', onEnter: () => { bdShow(0); bdFocus(['Bronx']); } },
  'p2-per-person': { highlight: i => i.borough === 'Manhattan', panel: 'donut',
                     onEnter: () => { bdShow(0); bdFocus(['Manhattan']); } },
  'p2-top':        { highlight: i => !!stats && i.borough === bdTopMiles(), panel: 'donut', onEnter: () => { bdShow(2); bdFocus([bdTopMiles()]); } },
  'p2-perperson':  { highlight: null, panel: 'perperson', onEnter: () => renderPerPerson(false) },
  'p2-why':        { highlight: null, panel: 'perperson', onEnter: () => renderPerPerson(true) },
  'p2-why-2':      { highlight: null, panel: 'takes', takesFix: false },
  'p2-fix':        { highlight: null, panel: 'takes', takesFix: true },
  'p2-today':      { highlight: i => !!stats && i.borough === bdLowMiles(), panel: 'donut', onEnter: () => { bdShow(2); bdFocus([bdLowMiles()]); } },
  // Part III: supporters vs. opponents (the board stays on the stage)
  'p3-intro':      { highlight: null },
  'p3-safety':     { highlight: null, panel: 'versus', vs: ['safety'] },
  'p3-space':      { highlight: null, panel: 'versus', vs: ['space'] },
  'p3-local':      { highlight: null, panel: 'versus', vs: ['local'] },
  'p3-close':      { highlight: null },
  'gather':        { highlight: null, onEnter: () => { frameMap(); showBridgeHint(); } },
  'map':           { highlight: null, map: true }
};

let mapToastTimer = 0;
let mapToastSeen = false;
let bridgeHintTimer = 0;
function showBridgeHint() {
  const el = document.querySelector('.bridge-hint');
  if (!el) return;
  clearTimeout(bridgeHintTimer);
  el.classList.add('show');
  bridgeHintTimer = setTimeout(() => el.classList.remove('show'), 2000);
}
function showMapToast() {
  const el = document.getElementById('map-toast');
  if (!el) return;
  clearTimeout(mapToastTimer);
  el.classList.add('on');
  mapToastTimer = setTimeout(() => el.classList.remove('on'), 3000);
}
function hideMapToast() {
  clearTimeout(mapToastTimer);
  const el = document.getElementById('map-toast');
  if (el) el.classList.remove('on');
}
const mapHelpBtn = document.getElementById('map-help-btn');
if (mapHelpBtn) mapHelpBtn.addEventListener('click', () => {
  const el = document.getElementById('map-toast');
  if (el && el.classList.contains('on')) hideMapToast();
  else showMapToast();
});

const typesGrid = document.getElementById('types-grid');
let typeSlideTimer = 0;
function stopTypeSlide() {
  clearTimeout(typeSlideTimer);
  clearInterval(typeSlideTimer);
  typeSlideTimer = 0;
}
function clearTypeHover() {
  stopTypeSlide();
  if (!typesGrid) return;
  typesGrid.classList.remove('has-hover');
  typesGrid.querySelectorAll('.type-card.active').forEach(c => c.classList.remove('active'));
  if (currentStep === 'p1-types') storyHighlight = null;
}
if (typesGrid) {
  typesGrid.querySelectorAll('.type-card').forEach(card => {
    const typeName = card.dataset.type;
    const wrap = card.querySelector('.type-img[data-slides]');
    let slides = [];
    if (wrap) {
      try { slides = JSON.parse(wrap.dataset.slides); } catch (_) {}
      // Preload extra slide photos so hover crossfade is instant
      slides.slice(1).forEach(s => { const im = new Image(); im.src = s.src; });
    }
    let idx = 0;
    let showingB = false;
    const imgA = wrap && wrap.querySelector('.type-img-a');
    const imgB = wrap && wrap.querySelector('.type-img-b');
    const cap = wrap && wrap.querySelector('.type-cap');
    const dots = wrap ? [...wrap.querySelectorAll('.type-dots i')] : [];
    const advance = () => {
      if (slides.length < 2 || !wrap) return;
      idx = (idx + 1) % slides.length;
      const s = slides[idx];
      const nextImg = showingB ? imgA : imgB;
      if (nextImg) {
        nextImg.src = s.src;
        nextImg.style.objectPosition = s.pos || 'center 50%';
      }
      showingB = !showingB;
      wrap.classList.toggle('show-b', showingB);
      if (cap) cap.textContent = s.cap || '';
      dots.forEach((d, di) => d.classList.toggle('on', di === idx));
    };
    const on = () => {
      if (currentStep !== 'p1-types') return;
      stopTypeSlide();
      typesGrid.classList.add('has-hover');
      typesGrid.querySelectorAll('.type-card').forEach(c => c.classList.toggle('active', c === card));
      storyHighlight = item => item.type === typeName;
      if (slides.length > 1) {
        typeSlideTimer = setTimeout(() => {
          advance();
          typeSlideTimer = setInterval(advance, 1650);
        }, 750);
      }
    };
    const off = () => clearTypeHover();
    card.addEventListener('mouseenter', on);
    card.addEventListener('mouseleave', off);
    card.addEventListener('focus', on);
    card.addEventListener('blur', off);
  });
}

function enterStep(name) {
  if (name === currentStep) return;
  if (name !== 'hero' && typeof window.finishIntro === 'function') window.finishIntro();
  currentStep = name;
  const step = STEPS[name] || { highlight: null };
  document.querySelectorAll('.step').forEach(el => el.classList.toggle('active', el.dataset.step === name));

  // Chapter label in the bottom bar: "03 / 18  Summer 2021 . a street-by-street audit"
  const all = [...document.querySelectorAll('.step')];
  const idx = all.findIndex(el => el.dataset.step === name);
  const kicker = all[idx] && all[idx].querySelector('.kicker');
  const chapterLabel = document.getElementById('chapter-label');
  if (chapterLabel) chapterLabel.textContent = idx <= 0
    ? 'Scroll to begin'
    : `${String(idx).padStart(2, '0')} / ${all.length - 1} \u00b7 ${kicker ? kicker.textContent.trim() : ''}`;

  storyHighlight = step.highlight;
  // the stage: which part's chart is showing, and what it emphasizes
  document.body.dataset.stage = step.panel || '';
  document.querySelectorAll('.stage-panel').forEach(p => {
    const on = p.dataset.panel === step.panel;
    if (on && !p.classList.contains('on')) p.dataset.shownAt = String(performance.now());   // just appeared
    p.classList.toggle('on', on);
  });
  document.getElementById('stage').classList.toggle('muted', !!step.muted);
  const takesPanel = document.querySelector('.stage-panel[data-panel="takes"]');
  if (takesPanel && step.panel === 'takes') {
    takesPanel.classList.toggle('with-fix', !!step.takesFix);
  }
  const p3Order = ['p3-safety', 'p3-local', 'p3-space'];
  const p3At = p3Order.indexOf(name);
  if (p3At >= 0) {
    const p3Seen = new Set(p3Order.slice(0, p3At + 1).flatMap(s => STEPS[s].vs || []));
    document.querySelectorAll('.vs-item').forEach(it => {
      it.classList.toggle('on', !!(step.vs && step.vs.includes(it.dataset.k)));
      it.classList.toggle('seen', p3Seen.has(it.dataset.k));
    });
  }
  // the rail: which part we're in
  const sec = document.querySelector(`.step[data-step="${name}"]`);
  const part = sec ? sec.dataset.part : '';
  document.querySelectorAll('.rail-part').forEach(b => b.classList.toggle('on', b.dataset.part === part));
  if (step.onEnter) step.onEnter();
  if (typeof formationTo === 'function') formationTo(step.formation || null);
  if (step.trend) trendSync(step.trend);
  // Part IV: lift and zoom the street being introduced, like clicking it
  if (typeof featureStreet === 'function') {
    if (step.feature) featureStreet(step.feature); else unfeatureStreet();
  }

  // Hide the jump button that would go where you already are
  document.body.classList.toggle('at-top', name === 'hero');
  document.body.classList.toggle('at-map', !!step.map);

  if (step.map) {
    // Pile -> map (the same morph the old map button did).
    // If the data hasn't loaded yet (e.g. the page was reloaded while scrolled
    // to the bottom), wait: waitForData() below runs the morph once it arrives.
    closeInfoCard();
    if (mode === 'pile' && ITEMS.length) {
      if (!mapFramed) frameMap();
      btnMap.click();
    }
    if (!mapToastSeen) {
      mapToastSeen = true;
      showMapToast();
    }
  } else if (mode === 'attached_to_map' || mode === 'flying_to_map') {
    // Scrolled back up: map -> pile (lines drop from where they sit on the map)
    hideMapToast();
    clearRoute();
    btnPile.click();
  } else {
    hideMapToast();
  }
}

// A chapter becomes active when it spans the vertical midpoint of the viewport.
// Uses getBoundingClientRect() on scroll instead of IntersectionObserver with
// rootMargin:'-50% 0px -50% 0px', because browsers strip rootMargin inside
// cross-origin iframes (such as the p5.js Web Editor preview).
const observer = { disconnect() { window.removeEventListener('scroll', onStepScroll); } };
const stepEls = [...document.querySelectorAll('.step')];
let stepScrollRaf = 0;
function syncActiveStep() {
  stepScrollRaf = 0;
  const mid = window.innerHeight * 0.5;
  let best = null;
  for (const el of stepEls) {
    const r = el.getBoundingClientRect();
    if (r.top <= mid && r.bottom >= mid) { best = el; break; }
  }
  if (!best) {
    let minD = Infinity;
    for (const el of stepEls) {
      const r = el.getBoundingClientRect();
      const d = Math.abs((r.top + r.bottom) * 0.5 - mid);
      if (d < minD) { minD = d; best = el; }
    }
  }
  if (best) enterStep(best.dataset.step);
}
function onStepScroll() {
  if (!stepScrollRaf) stepScrollRaf = requestAnimationFrame(syncActiveStep);
}
const startObserving = () => {
  window.addEventListener('scroll', onStepScroll, { passive: true });
  window.addEventListener('resize', onStepScroll, { passive: true });
  syncActiveStep();
};
if (document.readyState === 'complete') startObserving();
else window.addEventListener('load', startObserving, { once: true });

// Wait for the live data, then fill in the numbers
(function waitForData() {
  if (!ITEMS.length) {
    setTimeout(waitForData, 200);
    return;
  }
  const status = document.getElementById('data-status');
  const colophonStatus = document.getElementById('colophon-status');
  if (status && colophonStatus) colophonStatus.textContent = status.textContent;
  stats = computeStats();
  fillStats(stats);
  renderMiniBars();
  renderDiverging();
  renderDonuts();
  renderBoroDonut();
  // reloaded on a donut chapter: apply its callout now that the donut exists
  if (currentStep && STEPS[currentStep] && (STEPS[currentStep].panel === 'donut' || STEPS[currentStep].panel === 'perperson') && STEPS[currentStep].onEnter) STEPS[currentStep].onEnter();
  renderLineCharts();
  if (currentStep && STEPS[currentStep] && STEPS[currentStep].trend) trendSync(STEPS[currentStep].trend);
  // reloaded on a Part IV street: lift it once the pile has landed
  if (currentStep && STEPS[currentStep] && STEPS[currentStep].feature) {
    setTimeout(() => { const s = STEPS[currentStep]; if (s && s.feature) featureStreet(s.feature); }, 2500);
  }
  preventWidows(document);
  // Reloaded on a line-formation chapter: build the line now that streets exist
  if (currentStep && STEPS[currentStep] && STEPS[currentStep].formation && typeof formationTo === 'function') {
    setTimeout(() => formationTo(STEPS[currentStep].formation), 1500);
  }
  // Reloaded on the map chapter: the morph was skipped while there was no data
  if (currentStep && STEPS[currentStep] && STEPS[currentStep].map && mode === 'pile') {
    frameMap();
    btnMap.click();
  }
})();


// ---------- keep cards centered above the pile ----------
// Measures how tall the pile is (ignoring a few lines sticking up) and stores
// it as --pile-space, which style.css uses to center each card in the space
// between the top bar and the pile.
let lastPileSpace = null;
function measurePile() {
  if (mode === 'pile' && !selectedBody && bodies.length) {
    const tops = bodies
      .filter(b => b.position.y > H * 0.3)
      .map(b => {
        const m = b.streetMeta;
        return b.position.y - Math.abs(Math.sin(b.angle)) * m.halfSpan - m.pileStrokeW / 2;
      })
      .sort((a, b) => a - b);
    if (tops.length > bodies.length * 0.8) {
      const top = tops[Math.floor(tops.length * 0.05)]; // ignore the top 5% outliers
      const space = Math.max(H * 0.12, Math.min(H * 0.45, H - top + 16));
      if (lastPileSpace === null || Math.abs(space - lastPileSpace) > 12) {
        lastPileSpace = space;
        document.documentElement.style.setProperty('--pile-space', `${Math.round(space)}px`);
      }
    }
  }
  // Reveal the "Scroll" cue once most lines have come to rest, then fade it out after 2s
  const markPileSettled = () => {
    if (document.body.classList.contains('pile-settled')) return;
    document.body.classList.add('pile-settled');
    const cue = document.querySelector('.step-hero .scroll-cue');
    if (cue) setTimeout(() => cue.classList.add('gone'), 2000);
  };
  if (!document.body.classList.contains('pile-settled') && bodies.length &&
      bodies.filter(b => b.isSleeping).length >= bodies.length * 0.85 && lastPileSpace !== null) {
    markPileSettled();
  }
  setTimeout(measurePile, 400);
}
measurePile();
// Fallback: show the cue after 8 seconds even if a few lines keep wobbling
setTimeout(() => {
  if (document.body.classList.contains('pile-settled')) return;
  document.body.classList.add('pile-settled');
  const cue = document.querySelector('.step-hero .scroll-cue');
  if (cue) setTimeout(() => cue.classList.add('gone'), 2000);
}, 8000);


// ---------- map zoom without stealing the page scroll ----------
// A plain mouse wheel / two-finger swipe keeps scrolling the story (so you can
// scroll back up from the map). A trackpad pinch, or Ctrl/Cmd + scroll, zooms
// the map around the cursor. Double-click and the +/- buttons also zoom.
(function setupMapZoom() {
  map.options.zoomSnap = 0;          // allow smooth, fractional zoom
  const el = map.getContainer();
  let pending = 0;
  let anchor = null;
  let scheduled = false;
  el.addEventListener('wheel', e => {
    if (mode !== 'attached_to_map') return;
    if (!(e.ctrlKey || e.metaKey)) return;   // let normal scrolling through
    e.preventDefault();                      // stop page scroll / browser zoom
    // pinch sends small deltas, a mouse wheel sends ~100 per notch
    const step = e.deltaMode === 1 ? e.deltaY * 0.05 : e.deltaY * 0.01;
    pending -= Math.max(-0.6, Math.min(0.6, step));
    anchor = map.mouseEventToContainerPoint(e);
    if (!scheduled) {
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        const z = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom() || 20, map.getZoom() + pending));
        pending = 0;
        map.setZoomAround(anchor, z, { animate: false });
      });
    }
  }, { passive: false });
})();



// Safety net: when a scroll finishes (e.g. after a long smooth jump), make sure
// the chapter in the middle of the screen is the active one, in case the
// observer missed it while scrolling fast.
function syncStepToScroll() {
  const mid = window.innerHeight / 2;
  for (const el of document.querySelectorAll('.step')) {
    const r = el.getBoundingClientRect();
    if (r.top <= mid && r.bottom > mid) {
      enterStep(el.dataset.step);
      return;
    }
  }
}
let scrollSyncTimer = null;
window.addEventListener('scroll', () => {
  clearTimeout(scrollSyncTimer);
  scrollSyncTimer = setTimeout(syncStepToScroll, 160);
}, { passive: true });
window.addEventListener('scrollend', syncStepToScroll);

// ---------- jump to the top / to the map ----------
// Jump straight to one screen away from the target, then glide the last
// screen, so we don't flash through every chapter on the way.
function jumpTo(targetTop) {
  const from = window.scrollY;
  const near = targetTop > from ? targetTop - window.innerHeight : targetTop + window.innerHeight;
  if (Math.abs(targetTop - from) > window.innerHeight * 1.5) {
    window.scrollTo({ top: Math.max(0, near), behavior: 'instant' });
  }
  requestAnimationFrame(() => window.scrollTo({ top: targetTop, behavior: 'smooth' }));
}
document.getElementById('go-top').addEventListener('click', () => jumpTo(0));
document.getElementById('go-map').addEventListener('click', () => {
  const steps = document.querySelectorAll('.step');
  const last = steps[steps.length - 1];
  jumpTo(last.getBoundingClientRect().top + window.scrollY);
});

document.querySelectorAll('.rail-part').forEach(btn => {
  btn.style.setProperty('--n', document.querySelectorAll(`.step[data-part="${btn.dataset.part}"]`).length || 1);
});
document.querySelectorAll('.rail-part').forEach(btn => btn.addEventListener('click', () => {
  const first = document.querySelector(`.step[data-part="${btn.dataset.part}"]`);
  if (first) jumpTo(first.getBoundingClientRect().top + window.scrollY);
}));

// The color key: hovering a type lights up those streets in the pile
const KEY_TYPES = { full: TYPE_FULL, schools: TYPE_SCHOOLS, limited: TYPE_LIMITED };
document.querySelectorAll('.type-key li').forEach(li => {
  li.addEventListener('mouseenter', () => { storyHighlight = i => i.type === KEY_TYPES[li.dataset.type]; });
  li.addEventListener('mouseleave', () => { storyHighlight = (STEPS[currentStep] || {}).highlight || null; });
});

// The first chapter is active on load
enterStep('hero');
