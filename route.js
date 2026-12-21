// Random ~30-minute Open Streets walk (dice button).
//
// Loaded after sketch.js and reuses its globals: map, ITEMS, bodies, mode,
// btnMap, btnPile, leafletPolylines, openInfoCard, closeInfoCard.
//
// How a route is planned:
// 1. Pick a random Open Street that is in season today as the first stop.
// 2. Keep adding one of the closest unvisited Open Streets while the
//    estimated total (walking between streets + walking along each street)
//    stays within 30 minutes.
// 3. Ask OpenStreetMap foot routing (routing.openstreetmap.de) for the real
//    walking path and times; drop the last stop if it runs long. If the
//    routing service is unavailable, fall back to straight-line estimates.

const WALK_BUDGET_MIN = 30;     // target length of the walk
const WALK_MAX_MIN = 36;        // accept real routes up to this long
const WALK_M_PER_MIN = 75;      // ~4.5 km/h walking pace
const DETOUR_FACTOR = 1.3;      // straight line -> street grid estimate
const MAX_STOPS = 6;
const OSRM_FOOT_URL = 'https://routing.openstreetmap.de/routed-foot/route/v1/foot/';

const btnDice = document.getElementById('btn-dice');
const routePanel = document.getElementById('route-panel');
const routeSummary = document.getElementById('route-summary');
const routeStops = document.getElementById('route-stops');
const routeGmaps = document.getElementById('route-gmaps');
const routeFoot = document.getElementById('route-foot');
const routeClose = document.getElementById('route-close');

const routeLayer = L.layerGroup().addTo(map);
let routeActive = false;
let rolling = false;

// ---------- geometry helpers ----------
function haversineM(a, b) {
  const R = 6371000;
  const toRad = d => d * Math.PI / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function streetLengthM(item) {
  let len = 0;
  for (let i = 1; i < item.latlngs.length; i++) len += haversineM(item.latlngs[i - 1], item.latlngs[i]);
  return len;
}

function estWalkMin(a, b) {
  return haversineM(a, b) * DETOUR_FACTOR / WALK_M_PER_MIN;
}

function inSeason(item, now) {
  if (!item.startMs || !item.endMs) return true;
  return item.startMs <= now && now <= item.endMs;
}

// ---------- planning ----------
function planStops() {
  const now = Date.now();
  let pool = ITEMS.map((item, idx) => ({ item, idx })).filter(s => inSeason(s.item, now));
  const seasonOnly = pool.length >= 10;
  if (!seasonOnly) pool = ITEMS.map((item, idx) => ({ item, idx }));
  pool.forEach(s => {
    s.alongMin = streetLengthM(s.item) / WALK_M_PER_MIN;
    s.ends = [s.item.latlngs[0], s.item.latlngs[s.item.latlngs.length - 1]];
  });
  const starts = pool.filter(s => s.alongMin <= WALK_BUDGET_MIN * 0.6);

  let best = null;
  for (let attempt = 0; attempt < 60 && starts.length; attempt++) {
    const first = starts[Math.floor(Math.random() * starts.length)];
    const flip = Math.random() < 0.5;
    const stops = [{ s: first, entry: first.ends[flip ? 1 : 0], exit: first.ends[flip ? 0 : 1] }];
    let used = first.alongMin;

    while (stops.length < MAX_STOPS) {
      const cur = stops[stops.length - 1].exit;
      const visited = new Set(stops.map(st => st.s.idx));
      const options = [];
      pool.forEach(s => {
        if (visited.has(s.idx)) return;
        const d0 = estWalkMin(cur, s.ends[0]);
        const d1 = estWalkMin(cur, s.ends[1]);
        const leg = Math.min(d0, d1);
        if (used + leg + s.alongMin > WALK_BUDGET_MIN) return;
        options.push({ s, leg, entry: d0 <= d1 ? s.ends[0] : s.ends[1], exit: d0 <= d1 ? s.ends[1] : s.ends[0] });
      });
      if (!options.length) break;
      options.sort((a, b) => a.leg - b.leg);
      const pick = options[Math.floor(Math.random() * Math.min(4, options.length))];
      stops.push({ s: pick.s, entry: pick.entry, exit: pick.exit });
      used += pick.leg + pick.s.alongMin;
    }

    if (!best || stops.length > best.stops.length) best = { stops, estMin: used };
    if (stops.length >= 3 || (stops.length >= 2 && attempt > 20)) break;
  }
  if (best) best.seasonOnly = seasonOnly;
  return best;
}

async function fetchWalkingRoute(stops) {
  const pts = [];
  stops.forEach(st => { pts.push(st.entry, st.exit); });
  const coords = pts.map(p => `${p[1].toFixed(6)},${p[0].toFixed(6)}`).join(';');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9000);
  try {
    const res = await fetch(`${OSRM_FOOT_URL}${coords}?overview=full&geometries=geojson&steps=false`,
      { signal: ctrl.signal });
    const data = await res.json();
    if (data.code !== 'Ok' || !data.routes || !data.routes.length) throw new Error(data.code || 'no route');
    const r = data.routes[0];
    return {
      path: r.geometry.coordinates.map(c => [c[1], c[0]]),
      totalMin: r.duration / 60,
      totalM: r.distance,
      legMin: r.legs.map(l => l.duration / 60),
      routed: true
    };
  } finally {
    clearTimeout(timer);
  }
}

function estimatedRoute(stops) {
  const path = [];
  const legMin = [];
  let totalM = 0;
  stops.forEach((st, i) => {
    const along = streetLengthM(st.s.item);
    path.push(...st.s.item.latlngs.slice());
    if (st.entry !== st.s.item.latlngs[0]) {
      path.splice(path.length - st.s.item.latlngs.length, st.s.item.latlngs.length,
        ...st.s.item.latlngs.slice().reverse());
    }
    legMin.push(along / WALK_M_PER_MIN);
    totalM += along;
    if (i < stops.length - 1) {
      const m = haversineM(st.exit, stops[i + 1].entry) * DETOUR_FACTOR;
      legMin.push(m / WALK_M_PER_MIN);
      totalM += m;
    }
  });
  const totalMin = legMin.reduce((a, b) => a + b, 0);
  return { path, totalMin, totalM, legMin, routed: false };
}

async function planRoute() {
  const plan = planStops();
  if (!plan) return null;
  let stops = plan.stops.slice();
  let route = null;
  try {
    route = await fetchWalkingRoute(stops);
    while (route.totalMin > WALK_MAX_MIN && stops.length > 2) {
      stops = stops.slice(0, -1);
      route = await fetchWalkingRoute(stops);
    }
  } catch (e) {
    console.warn('Walking route service unavailable, using estimates:', e);
    route = estimatedRoute(stops);
  }
  return { stops, route, seasonOnly: plan.seasonOnly };
}

// ---------- map + panel ----------
function waitForMapMode() {
  return new Promise(resolve => {
    if (mode === 'attached_to_map') return resolve();
    if (mode === 'pile') btnMap.click();
    const t0 = performance.now();
    const tick = () => {
      if (mode === 'attached_to_map' || performance.now() - t0 > 4000) resolve();
      else setTimeout(tick, 40);
    };
    tick();
  });
}

function clearRoute() {
  routeLayer.clearLayers();
  routePanel.classList.remove('visible');
  if (routeActive && mode === 'attached_to_map') {
    leafletPolylines.forEach(p => p.setStyle({ opacity: 1.0 }));
  }
  routeActive = false;
}

function fmtMin(m) {
  return `${Math.max(1, Math.round(m))} min`;
}

function drawRoute(result) {
  const { stops, route } = result;
  routeLayer.clearLayers();
  routeActive = true;

  const onRoute = new Set(stops.map(st => st.s.idx));
  leafletPolylines.forEach((p, i) => {
    p.setStyle({ opacity: onRoute.has(i) ? 1.0 : 0.16 });
    if (onRoute.has(i)) p.bringToFront();
  });

  L.polyline(route.path, {
    color: '#18181B', weight: 3.5, opacity: 0.85, dashArray: '1 9', lineCap: 'round', interactive: false
  }).addTo(routeLayer);

  stops.forEach((st, n) => {
    const item = st.s.item;
    const mid = item.latlngs[Math.floor(item.latlngs.length / 2)];
    const icon = L.divIcon({
      className: '',
      html: `<div class="route-pin" style="background:${item.hex}">${n + 1}</div>`,
      iconSize: [24, 24],
      iconAnchor: [12, 12]
    });
    L.marker(mid, { icon, keyboard: false })
      .on('click', () => { if (bodies[st.s.idx]) openInfoCard(bodies[st.s.idx]); })
      .addTo(routeLayer);
  });

  const bounds = L.latLngBounds(route.path.concat(stops.flatMap(st => st.s.item.latlngs)));
  map.fitBounds(bounds, { paddingTopLeft: [400, 140], paddingBottomRight: [60, 60], maxZoom: 16 });

  renderPanel(result);
}

function buildGoogleMapsUrl(stops) {
  const fmt = p => `${p[0].toFixed(6)},${p[1].toFixed(6)}`;
  const raw = [];
  stops.forEach(st => { raw.push(st.entry, st.exit); });
  const pts = raw.filter((p, i) => i === 0 || haversineM(raw[i - 1], p) > 15);
  if (pts.length < 2) return 'https://www.google.com/maps';
  const origin = fmt(pts[0]);
  const destination = fmt(pts[pts.length - 1]);
  let mids = pts.slice(1, -1);
  if (mids.length > 9) {
    // Keep one midpoint per intermediate stop to stay within mobile Maps' 9-waypoint limit
    mids = stops.slice(1, -1).map(st => {
      const ll = st.s.item.latlngs;
      return ll[Math.floor(ll.length / 2)];
    });
  }
  const params = new URLSearchParams({
    api: '1',
    travelmode: 'walking',
    origin,
    destination
  });
  if (mids.length) params.set('waypoints', mids.map(fmt).join('|'));
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

function renderPanel(result) {
  const { stops, route, seasonOnly } = result;
  const km = (route.totalM / 1000).toFixed(1);
  routeSummary.textContent =
    `${fmtMin(route.totalMin)} \u00b7 ${km} km \u00b7 ${stops.length} Open Street${stops.length > 1 ? 's' : ''}`;

  routeStops.textContent = '';
  stops.forEach((st, n) => {
    const item = st.s.item;
    const li = document.createElement('li');
    li.className = 'route-stop';
    const num = document.createElement('div');
    num.className = 'route-num';
    num.style.background = item.hex;
    num.textContent = String(n + 1);
    const name = document.createElement('div');
    name.className = 'route-street';
    name.textContent = `${item.onStreet}, ${item.borough}`;
    const meta = document.createElement('div');
    meta.className = 'route-meta';
    meta.textContent = `${item.fromStreet} to ${item.toStreet} \u00b7 walk it in ${fmtMin(route.legMin[n * 2])}` +
      `\n${item.schedule}`;
    meta.style.whiteSpace = 'pre-line';
    li.append(num, name, meta);
    li.addEventListener('click', () => { if (bodies[st.s.idx]) openInfoCard(bodies[st.s.idx]); });
    routeStops.appendChild(li);

    if (n < stops.length - 1) {
      const leg = document.createElement('li');
      leg.className = 'route-leg';
      leg.textContent = `${fmtMin(route.legMin[n * 2 + 1])} walk`;
      routeStops.appendChild(leg);
    }
  });

  if (routeGmaps) routeGmaps.href = buildGoogleMapsUrl(stops);

  routeFoot.textContent = '';
  routeFoot.append(
    route.routed ? 'Walking times from OpenStreetMap routing. ' : 'Estimated walking times (routing service unavailable). ',
    seasonOnly ? 'Only Open Streets in season today. ' : '',
    'Check the hours before you go. Roll again for a new walk.'
  );
  routePanel.classList.add('visible');
}

// ---------- dice roll animation ----------
// A 3D CSS cube flies out of the dice button, tumbles in the middle of the
// screen while the route is being planned, then lands showing the number of
// stops in the walk and shrinks back into the button.

const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
// face number -> [class, cube rotation (x, y) that brings it to the front]
const FACES = {
  1: ['front', 0, 0], 2: ['top', -90, 0], 3: ['right', 0, -90],
  4: ['left', 0, 90], 5: ['bottom', 90, 0], 6: ['back', 0, 180]
};
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const diceStage = document.createElement('div');
diceStage.id = 'dice-stage';
diceStage.innerHTML = '<div class="dice-shadow"></div><div class="dice-hop"><div class="dice-cube"></div></div>';
document.body.appendChild(diceStage);
const diceShadow = diceStage.querySelector('.dice-shadow');
const diceHop = diceStage.querySelector('.dice-hop');
const diceCube = diceStage.querySelector('.dice-cube');
Object.keys(FACES).forEach(n => {
  const face = document.createElement('div');
  face.className = `dice-face dice-${FACES[n][0]}`;
  for (let cell = 1; cell <= 9; cell++) {
    const pip = document.createElement('span');
    if (PIPS[n].includes(cell)) pip.className = n === '1' ? 'pip pip-one' : 'pip';
    face.appendChild(pip);
  }
  diceCube.appendChild(face);
});
// Fill the inside of the cube so the rounded corners look solid instead of hollow:
// an inner box just under the faces, plus three planes through the center.
['front', 'back', 'right', 'left', 'top', 'bottom'].forEach(side => {
  const inner = document.createElement('div');
  inner.className = `dice-inner dice-inner-${side}`;
  diceCube.appendChild(inner);
});
['core-x', 'core-y', 'core-z'].forEach(axis => {
  const core = document.createElement('div');
  core.className = `dice-core dice-${axis}`;
  diceCube.appendChild(core);
});

const sleep = ms => new Promise(r => setTimeout(r, ms));
// requestAnimationFrame with a timer fallback, so the animation always
// finishes even if the browser stops producing frames (e.g. hidden tab).
function nextFrame(cb) {
  let fired = false;
  const run = () => { if (!fired) { fired = true; cb(); } };
  requestAnimationFrame(run);
  setTimeout(run, 60);
}
const easeOutBack = t => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);
const easeOutCubicD = t => 1 - Math.pow(1 - t, 3);

function setCube(ax, ay, az) {
  diceCube.style.transform =
    `rotateX(-18deg) rotateY(24deg) rotateX(${ax}deg) rotateY(${ay}deg) rotateZ(${az}deg)`;
}

function setStagePos(x, y, scale) {
  diceStage.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
}

function buttonCenter() {
  const r = btnDice.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

// Runs the whole animation. `resultPromise` resolves to the planned route
// (or null); the dice keeps tumbling until it is ready.
async function animateDice(resultPromise) {
  if (reduceMotion) return resultPromise;

  let done = false;
  let result = null;
  resultPromise.then(r => { result = r; done = true; }, () => { done = true; });

  const from = buttonCenter();
  const to = { x: window.innerWidth / 2, y: window.innerHeight / 2 - 20 };
  let ax = Math.random() * 360, ay = Math.random() * 360, az = Math.random() * 360;
  // degrees per second (slow enough to see the faces go by)
  const spin = { x: 230 + Math.random() * 110, y: 190 + Math.random() * 110, z: 70 + Math.random() * 60 };

  diceStage.classList.add('visible');
  const t0 = performance.now();
  let last = t0;
  const MIN_TUMBLE = 1300;
  const FLY_IN = 420;

  // Tumble: fly from the button to the center, then keep bouncing and spinning
  await new Promise(resolve => {
    const frame = () => {
      const now = performance.now();
      const dt = (now - last) / 1000;
      last = now;
      const t = now - t0;
      ax += spin.x * dt; ay += spin.y * dt; az += spin.z * dt;
      setCube(ax, ay, az);

      const k = Math.min(1, t / FLY_IN);
      const e = easeOutCubicD(k);
      const arc = Math.sin(k * Math.PI) * -80;
      setStagePos(from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e + arc, 0.3 + 0.7 * e);

      const hop = Math.abs(Math.sin(t / 230)) * (k < 1 ? 0 : 40);
      diceHop.style.transform = `translateY(${-hop}px)`;
      diceShadow.style.transform = `scale(${1 - hop / 120})`;
      diceShadow.style.opacity = String(0.35 - hop / 300);

      if (t >= MIN_TUMBLE && done) resolve();
      else nextFrame(frame);
    };
    nextFrame(frame);
  });

  // Settle: land on the face that matches the number of stops
  const n = result ? Math.max(1, Math.min(6, result.stops.length)) : 1 + Math.floor(Math.random() * 6);
  const [, fx, fy] = FACES[n];
  const nextTurn = (cur, target, extra) => {
    let t = target;
    while (t < cur + 360 * extra) t += 360;
    return t;
  };
  const sx = ax, sy = ay, sz = az;
  const tx = nextTurn(sx, fx, 0.4), ty = nextTurn(sy, fy, 0.4), tz = nextTurn(sz, 0, 0.15);
  const SETTLE = 1000;
  const s0 = performance.now();
  await new Promise(resolve => {
    const frame = () => {
      const now = performance.now();
      const k = Math.min(1, (now - s0) / SETTLE);
      const e = easeOutBack(k);
      setCube(sx + (tx - sx) * e, sy + (ty - sy) * e, sz + (tz - sz) * e);
      // two decaying bounces
      const hop = Math.abs(Math.sin(k * Math.PI * 2.5)) * 40 * Math.pow(1 - k, 1.6);
      diceHop.style.transform = `translateY(${-hop}px)`;
      diceShadow.style.transform = `scale(${1 - hop / 120})`;
      diceShadow.style.opacity = String(0.35 - hop / 300);
      if (k < 1) nextFrame(frame);
      else resolve();
    };
    nextFrame(frame);
  });

  diceStage.classList.add('landed');
  await sleep(520);

  // Shrink back into the dice button
  const back = buttonCenter();
  const B0 = performance.now();
  const BACK = 380;
  await new Promise(resolve => {
    const frame = () => {
      const now = performance.now();
      const k = Math.min(1, (now - B0) / BACK);
      const e = k * k;
      setStagePos(to.x + (back.x - to.x) * e, to.y + (back.y - to.y) * e, 1 - 0.8 * e);
      diceStage.style.opacity = String(1 - e * 0.9);
      if (k < 1) nextFrame(frame);
      else resolve();
    };
    nextFrame(frame);
  });
  diceStage.classList.remove('visible', 'landed');
  diceStage.style.opacity = '';
  return result;
}

async function rollDice() {
  if (rolling || !ITEMS.length) return;
  rolling = true;
  btnDice.classList.add('rolling');
  try {
    closeInfoCard();
    clearRoute();
    const planned = Promise.all([planRoute(), waitForMapMode()]).then(([r]) => r);
    const result = await animateDice(planned);
    await waitForMapMode();
    if (result) drawRoute(result);
  } catch (e) {
    console.error(e);
  } finally {
    rolling = false;
    btnDice.classList.remove('rolling');
  }
}

btnDice.addEventListener('click', rollDice);
routeClose.addEventListener('click', clearRoute);
btnPile.addEventListener('click', clearRoute);
