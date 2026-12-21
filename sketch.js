
// Cache for Wikimedia Commons street-specific photo lookups & preloaded Images
const streetPhotoCache = new Map();
const preloadedStreetImages = new Map();

function preloadStreetPhotoUrl(url) {
  if (!url || preloadedStreetImages.has(url)) return;
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  if (typeof img.decode === 'function') img.decode().catch(() => {});
  preloadedStreetImages.set(url, img);
}

// Preload all local/known street photos in gentle batches so clicking any street
// displays its photo immediately without waiting on network or decode.
function preloadAllStreetPhotos() {
  const map = window.STREET_PHOTOS;
  if (!map) return;
  const all = [];
  Object.values(map).forEach(p => {
    if (!p) return;
    if (Array.isArray(p.urls)) all.push(...p.urls);
    else if (p.url) all.push(p.url);
  });
  const urls = [...new Set(all.filter(Boolean))];
  let idx = 0;
  const BATCH = 6;
  const step = () => {
    const end = Math.min(urls.length, idx + BATCH);
    for (; idx < end; idx++) preloadStreetPhotoUrl(urls[idx]);
    if (idx < urls.length) setTimeout(step, 40);
  };
  if (document.readyState === 'complete') setTimeout(step, 150);
  else window.addEventListener('load', () => setTimeout(step, 150), { once: true });
}
preloadAllStreetPhotos();

// Set by story.js: a function (item) => true for lines to keep bright, or null for all
let storyHighlight = null;

// Only public-domain or free licenses that allow reuse (with credit for CC BY / CC BY-SA)
const FREE_LICENSE_RE = /^(public domain|pd\b|pd-|cc0|cc[ -]by(-sa)?([ -]\d(\.\d)?)?\b)/i;

function stripHtml(html) {
  const div = document.createElement('div');
  div.innerHTML = html || '';
  return (div.textContent || '').replace(/\s+/g, ' ').trim();
}

// Build a test that checks whether a photo title names this street.
// Numbered streets ("3 Avenue") must appear as "3rd Av", "3 Avenue", etc.;
// named streets must contain their distinctive word ("Benson" for "Benson Avenue").
function streetTitleMatcher(onStreet) {
  const STOP = ['street', 'avenue', 'road', 'place', 'boulevard', 'parkway', 'lane', 'drive',
    'west', 'east', 'north', 'south', 'the', 'and'];
  const words = onStreet.toLowerCase().split(/\s+/);
  const num = words.find(w => /^\d+$/.test(w));
  if (num) {
    const re = new RegExp(`(^|[^0-9])${num}(st|nd|rd|th)?[ _-]+(av|ave|avenue|st|street|pl|place|rd|road|dr|drive)\\b`);
    return title => re.test(title);
  }
  const word = words.find(w => w.length >= 3 && !STOP.includes(w));
  if (!word) return () => false;
  const re = new RegExp(`\\b${word.replace(/[^a-z0-9]/g, '')}\\b`);
  return title => re.test(title);
}

// Returns { url, author, license, licenseUrl, sourceUrl, credit } or null
async function fetchStreetPhotoIfAvailable(item) {
  const cacheKey = String(item.appID || `${item.onStreet}|${item.borough}`);
  const nameKey = `${item.onStreet}|${item.borough}`;
  if (window.STREET_PHOTOS) {
    const pre = window.STREET_PHOTOS[cacheKey] || window.STREET_PHOTOS[nameKey];
    if (pre) return pre;
    if (window.STREET_PHOTOS_CHECKED && window.STREET_PHOTOS_CHECKED.has(cacheKey)) {
      return null;
    }
  }
  if (streetPhotoCache.has(cacheKey)) {
    return streetPhotoCache.get(cacheKey);
  }
  let found = null;
  try {
    // Search Wikimedia Commons within 150m of this Open Street for a freely licensed photo
    // whose title mentions the street name
    const params = new URLSearchParams({
      action: 'query',
      generator: 'geosearch',
      ggsnamespace: '6',
      ggsradius: '150',
      ggscoord: `${item.lat}|${item.lng}`,
      ggslimit: '20',
      prop: 'imageinfo',
      iiprop: 'url|extmetadata',
      iiextmetadatafilter: 'Artist|Credit|LicenseShortName|LicenseUrl|UsageTerms',
      iiurlwidth: '760',
      format: 'json',
      origin: '*'
    });
    const res = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`);
    const data = await res.json();
    const pages = data && data.query && data.query.pages ? Object.values(data.query.pages) : [];
    const titleMatchesStreet = streetTitleMatcher(item.onStreet);
    for (const p of pages) {
      const title = (p.title || '').toLowerCase();
      if (!/\.(jpe?g|png|webp)$/.test(title)) continue;
      if (!titleMatchesStreet(title)) continue;
      const ii = p.imageinfo && p.imageinfo[0];
      if (!ii || !(ii.thumburl || ii.url)) continue;
      const meta = ii.extmetadata || {};
      const license = stripHtml(meta.LicenseShortName && meta.LicenseShortName.value);
      if (!FREE_LICENSE_RE.test(license)) continue;
      found = {
        url: ii.thumburl || ii.url,
        author: stripHtml(meta.Artist && meta.Artist.value) || 'Unknown author',
        license: license,
        licenseUrl: (meta.LicenseUrl && meta.LicenseUrl.value) || '',
        sourceUrl: ii.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(p.title)}`
      };
      break;
    }
  } catch (e) {}
  streetPhotoCache.set(cacheKey, found);
  return found;
}

// Smooth Leaflet map setup matching nyc-public-art-map/index.html
const map = L.map("map", {
  center: [40.722, -73.955],
  zoom: 12,
  zoomControl: false,
  // The page scrolls, so the mouse wheel must scroll the story, not zoom the map
  scrollWheelZoom: false,
  attributionControl: false
});
L.control.zoom({ position: "bottomright" }).addTo(map);


function isPointInNyc(lat, lng) {
  if (!NYC_BOUNDARY_RINGS || NYC_BOUNDARY_RINGS.length === 0) return true;
  for (let r = 0; r < NYC_BOUNDARY_RINGS.length; r++) {
    const poly = NYC_BOUNDARY_RINGS[r];
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1];
      const xj = poly[j][0], yj = poly[j][1];
      const intersect = ((yi > lng) !== (yj > lng)) &&
        (lat < ((xj - xi) * (lng - yi)) / (yj - yi + 1e-12) + xi);
      if (intersect) inside = !inside;
    }
    if (inside) return true;
  }
  return false;
}

function classifyTileNyc(coords) {
  const z = coords.z;
  let inCount = 0;
  const total = 25;
  for (let gx = 0; gx < 5; gx++) {
    for (let gy = 0; gy < 5; gy++) {
      const ll = map.unproject([(coords.x + gx / 4) * 256, (coords.y + gy / 4) * 256], z);
      if (isPointInNyc(ll.lat, ll.lng)) inCount++;
    }
  }
  if (inCount === 0) return "OUTSIDE";
  if (inCount === total) return "INSIDE";
  return "BORDER";
}

// Water is recolored to a light gray that the black-and-white filter turns
// into the page's paper tone, so rivers and the harbor fade into the background.
const WATER_STYLE = ",s.t:6%7Cs.e:g%7Cp.c:%23ffe9e9e9";
const NO_LABELS_STYLE = "s.e:l%7Cp.v:off,s.t:1%7Cs.e:g.s%7Cp.v:off,s.t:2%7Cs.e:l%7Cp.v:off,s.t:4%7Cp.v:off,s.t:49%7Cp.v:off,s.t:3%7Cs.e:l.i%7Cp.v:off,s.t:3%7Cs.e:g.s%7Cp.v:off" + WATER_STYLE;
const NYC_LABELS_STYLE = "s.t:6%7Cs.e:l%7Cp.v:off,s.t:17%7Cs.e:l%7Cp.v:off,s.t:18%7Cs.e:l%7Cp.v:off,s.t:1%7Cs.e:g.s%7Cp.v:off,s.t:2%7Cs.e:l%7Cp.v:off,s.t:4%7Cp.v:off,s.t:49%7Cp.v:off,s.t:3%7Cs.e:l.i%7Cp.v:off,s.t:3%7Cs.e:g.s%7Cp.v:off" + WATER_STYLE;

// Opacity of the map outside the five boroughs
const OUTSIDE_NYC_OPACITY = 0.3;
// Use high-resolution (2x) map tiles on Retina screens so labels stay sharp
const TILE_SCALE = (window.devicePixelRatio || 1) > 1 ? 2 : 1;

const NycSmartTileLayer = L.GridLayer.extend({
  createTile: function(coords, done) {
    const sub = ["mt0", "mt1", "mt2", "mt3"][Math.abs(coords.x + coords.y) % 4];
    const status = classifyTileNyc(coords);

    if (status === "OUTSIDE" || status === "INSIDE") {
      const img = document.createElement("img");
      img.alt = "";
      img.setAttribute("role", "presentation");
      // base map has no labels; labels come from a separate layer (see below)
      const style = NO_LABELS_STYLE;
      img.src = `https://${sub}.google.com/vt/lyrs=m&x=${coords.x}&y=${coords.y}&z=${coords.z}&scale=${TILE_SCALE}&apistyle=${style}`;
      if (status === "INSIDE") {
        img.className = "leaflet-tile riso-map-tiles";
        img.onload = () => done(null, img);
        img.onerror = e => done(e, img);
        return img;
      }
      // Outside the five boroughs: fade the tile. The fade sits on an inner
      // image because Leaflet resets the tile element's own opacity.
      const wrap = document.createElement("div");
      wrap.className = "leaflet-tile riso-map-tiles";
      img.className = "outside-nyc";
      img.onload = () => done(null, wrap);
      img.onerror = e => done(e, wrap);
      wrap.appendChild(img);
      return wrap;
    }

    const tileCanvas = document.createElement("canvas");
    tileCanvas.width = 256 * TILE_SCALE;
    tileCanvas.height = 256 * TILE_SCALE;
    tileCanvas.className = "leaflet-tile riso-map-tiles";
    const tCtx = tileCanvas.getContext("2d");

    const imgNo = new Image();
    const imgYes = new Image();
    imgNo.crossOrigin = "anonymous";
    imgYes.crossOrigin = "anonymous";
    let loaded = 0;

    function tryRender() {
      loaded++;
      if (loaded < 2) return;
      tCtx.setTransform(TILE_SCALE, 0, 0, TILE_SCALE, 0, 0);
      tCtx.clearRect(0, 0, 256, 256);
      if (imgNo.complete && imgNo.naturalWidth > 0) {
        // Part of the tile outside NYC: faded
        tCtx.globalAlpha = OUTSIDE_NYC_OPACITY;
        tCtx.drawImage(imgNo, 0, 0, 256, 256);
        tCtx.globalAlpha = 1;
      }
      if (imgYes.complete && imgYes.naturalWidth > 0 && NYC_BOUNDARY_RINGS.length > 0) {
        tCtx.save();
        tCtx.beginPath();
        const originX = coords.x * 256;
        const originY = coords.y * 256;
        NYC_BOUNDARY_RINGS.forEach(ring => {
          ring.forEach((pt, idx) => {
            const p = map.project(pt, coords.z);
            const lx = p.x - originX;
            const ly = p.y - originY;
            if (idx === 0) tCtx.moveTo(lx, ly);
            else tCtx.lineTo(lx, ly);
          });
          tCtx.closePath();
        });
        tCtx.clip();
        tCtx.drawImage(imgYes, 0, 0, 256, 256);
        tCtx.restore();
      }
      done(null, tileCanvas);
    }

    imgNo.onload = tryRender;
    imgNo.onerror = tryRender;
    imgYes.onload = tryRender;
    imgYes.onerror = tryRender;

    imgNo.src = `https://${sub}.google.com/vt/lyrs=m&x=${coords.x}&y=${coords.y}&z=${coords.z}&scale=${TILE_SCALE}&apistyle=${NO_LABELS_STYLE}`;
    imgYes.src = `https://${sub}.google.com/vt/lyrs=m&x=${coords.x}&y=${coords.y}&z=${coords.z}&scale=${TILE_SCALE}&apistyle=${NO_LABELS_STYLE}`;
    return tileCanvas;
  }
});

new NycSmartTileLayer({ maxZoom: 20 }).addTo(map);

// Labels on their own layer, drawn whole on every tile. (When labels were part of
// the base tiles, they were cut off wherever the inside-NYC and outside-NYC tiles
// met, e.g. "ew York".) Google returns these label-only tiles with a transparent
// background. They sit above the map AND the Open Streets lines, so no line
// ever covers a place name; clicks pass through them to the lines.
map.createPane('labels');
map.getPane('labels').style.zIndex = 450;   // above the Open Streets lines (overlay pane = 400)
map.getPane('labels').style.pointerEvents = 'none';
// City/town names (Hoboken, Jersey City, Fort Lee...) are hidden everywhere
// (s.t:19 = locality labels); borough and neighborhood names stay. Tiles that
// lie completely outside NYC get no labels at all.
// ...and the white outline (halo) around the names is 60% opaque (#99 = 153/255)
const LABELS_STYLE = `${NYC_LABELS_STYLE},s.t:19%7Cs.e:l%7Cp.v:off,s.e:g%7Cp.v:off,s.e:l.t.s%7Cp.c:%2399ffffff`;
const NycLabelsLayer = L.GridLayer.extend({
  createTile: function(coords, done) {
    if (classifyTileNyc(coords) === 'OUTSIDE') {
      const empty = document.createElement('div');
      setTimeout(() => done(null, empty), 0);   // no labels outside NYC
      return empty;
    }
    const img = document.createElement('img');
    img.alt = '';
    img.setAttribute('role', 'presentation');
    const sub = ['mt0', 'mt1', 'mt2', 'mt3'][Math.abs(coords.x + coords.y) % 4];
    img.onload = () => done(null, img);
    img.onerror = e => done(e, img);
    img.src = `https://${sub}.google.com/vt/lyrs=m&x=${coords.x}&y=${coords.y}&z=${coords.z}&scale=${TILE_SCALE}&apistyle=${LABELS_STYLE}`;
    return img;
  }
});
new NycLabelsLayer({ maxZoom: 20, pane: 'labels', className: 'riso-map-tiles' }).addTo(map);

function getMapStrokeWidth(z) {
  return Math.max(2.0, 4.6 * Math.pow(1.38, z - 13.0));
}

const svgRenderer = L.svg({ padding: 1.0 });
const streetsLayerGroup = L.layerGroup().addTo(map);
let leafletPolylines = [];

function buildLeafletPolylines(visible) {
  streetsLayerGroup.clearLayers();
  leafletPolylines = [];
  const w = getMapStrokeWidth(map.getZoom());
  ITEMS.forEach((item, idx) => {
    const poly = L.polyline(item.latlngs, {
      renderer: svgRenderer,
      color: item.hex,
      weight: w,
      opacity: visible ? 1.0 : 0.0,
      lineCap: 'round',
      lineJoin: 'round',
      className: 'open-street-line',
      interactive: true
    });
    poly.on('mouseover', (e) => {
      if (selectedBody) return;
      if (bodies[idx]) showHoverTooltip(bodies[idx], e.originalEvent.clientX, e.originalEvent.clientY - 12);
    });
    poly.on('mouseout', () => {
      hideHoverTooltip();
    });
    poly.on('click', (e) => {
      L.DomEvent.stopPropagation(e);
      if (bodies[idx]) openInfoCard(bodies[idx]);
    });
    leafletPolylines.push(poly);
    streetsLayerGroup.addLayer(poly);
  });
}
function setLeafletPolylinesVisible(visible) {
  const op = visible ? 1.0 : 0.0;
  const w = getMapStrokeWidth(map.getZoom());
  leafletPolylines.forEach(p => p.setStyle({ opacity: op, weight: w }));
}

map.on('zoomanim', (e) => {
  const w = getMapStrokeWidth(e.zoom);
  leafletPolylines.forEach(p => p.setStyle({ weight: w }));
});
map.on('zoomend', () => {
  const w = getMapStrokeWidth(map.getZoom());
  leafletPolylines.forEach(p => p.setStyle({ weight: w }));
});
map.on('click', () => {
  closeInfoCard();
});
map.on('dragstart', () => {
  if (cardEl.classList.contains('visible')) closeInfoCard();
});

// Matter.js Physics Setup - Compound Capsule Bodies so lines NEVER overlap!
const { Engine, Runner, Bodies, Body, World, Mouse, MouseConstraint, Sleeping, Events } = Matter;

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');

let W = window.innerWidth;
let H = window.innerHeight;
let dpr = Math.min(2, window.devicePixelRatio || 1);

function resize() {
  W = window.innerWidth;
  H = window.innerHeight;
  dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
}
resize();

const engine = Engine.create({
  enableSleeping: true,
  gravity: { x: 0, y: 2.0 },
  positionIterations: 16,
  velocityIterations: 12
});
const world = engine.world;

const wallOpts = { isStatic: true, restitution: 0.02, friction: 0.85, frictionStatic: 1.0 };
// The pile rests on top of the fixed footer bar (see .colophon in style.css)
const PILE_FLOOR_INSET = 0; // no bottom bar any more
const floor = Bodies.rectangle(W / 2, H - PILE_FLOOR_INSET + 40, W * 4, 80, wallOpts);
const wallL = Bodies.rectangle(-40, H / 2, 80, H * 4, wallOpts);
const wallR = Bodies.rectangle(W + 40, H / 2, 80, H * 4, wallOpts);
World.add(world, [floor, wallL, wallR]);

let bodies = [];
let mode = 'pile'; // 'pile' | 'flying_to_map' | 'attached_to_map'
let flyStartTime = 0;
const FLY_DURATION = 1100;  // ms each street takes to fly onto the map
const FLY_STAGGER = 800;    // ms between the first and the last street taking off

// Whole-canvas camera zoom + pan state when clicked
let selectedBody = null;
let hoveredBody = null;
let camScale = 1.0, targetCamScale = 1.0;
let panX = 0, panY = 0;
let targetPanX = 0, targetPanY = 0;
let anchorWorldX = 0;
let dimAlpha = 0;
const CLICK_ZOOM = 1.68;

// DOM Elements for Tooltip (P1) and Info Card (P2)
const tooltipEl = document.getElementById('hover-tooltip');
const ttOrg = document.getElementById('tt-org');
const ttLoc = document.getElementById('tt-loc');

const cardEl = document.getElementById('info-card');
const photoWrap = document.getElementById('card-photo-wrap');
const cardImg = document.getElementById('card-img');
const cardOrg = document.getElementById('card-org');
const cardLoc = document.getElementById('card-loc');
const cardTime = document.getElementById('card-time');
const cardDesc = document.getElementById('card-desc');
const cardLink = document.getElementById('card-link');
const photoCredit = document.getElementById('card-photo-credit');
const cardSv = document.getElementById('card-sv');
const photoPrevBtn = document.getElementById('photo-prev');
const photoNextBtn = document.getElementById('photo-next');
const photoCountEl = document.getElementById('photo-count');
let activePhotoList = [];
let activePhotoIdx = 0;

function streetViewEmbedUrl(item) {
  const key = (window.GOOGLE_MAPS_EMBED_KEY || '').trim();
  if (!key || !item) return '';
  // Pick a point directly on the roadway polyline (mid-segment) rather than the
  // bounding-box center, which can land inside an adjacent building on curved corridors.
  let lat = item.lat, lng = item.lng, heading = 0;
  if (Array.isArray(item.latlngs) && item.latlngs.length >= 2) {
    const mid = Math.floor(item.latlngs.length / 2);
    const a = item.latlngs[Math.max(0, mid - 1)];
    const b = item.latlngs[Math.min(item.latlngs.length - 1, mid)];
    lat = (a[0] + b[0]) / 2;
    lng = (a[1] + b[1]) / 2;
    const dx = (b[1] - a[1]) * Math.cos(lat * Math.PI / 180);
    const dy = b[0] - a[0];
    heading = Math.round(((Math.atan2(dx, dy) * 180 / Math.PI) + 360) % 360);
  } else if (typeof item.angle === 'number') {
    heading = Math.round(((item.angle * 180 / Math.PI) + 90 + 360) % 360);
  }
  if (typeof lat !== 'number' || typeof lng !== 'number') return '';
  const params = new URLSearchParams({
    key,
    location: `${lat.toFixed(6)},${lng.toFixed(6)}`,
    heading: String(heading),
    pitch: '0',
    fov: '85'
  });
  return `https://www.google.com/maps/embed/v1/streetview?${params}`;
}

function showActivePhoto(idx) {
  if (!activePhotoList.length) return;
  activePhotoIdx = (idx + activePhotoList.length) % activePhotoList.length;
  const slide = activePhotoList[activePhotoIdx];
  const multi = activePhotoList.length > 1;
  if (slide.type === 'sv') {
    photoWrap.classList.add('has-photo', 'is-sv');
    if (cardSv && cardSv.dataset.svUrl !== slide.url) {
      cardSv.dataset.svUrl = slide.url;
      cardSv.src = slide.url;
    }
    if (photoCountEl) photoCountEl.textContent = multi
      ? `Street View \u00b7 ${activePhotoIdx + 1} / ${activePhotoList.length}`
      : 'Street View';
  } else {
    photoWrap.classList.remove('is-sv');
    if (cardSv && cardSv.dataset.svUrl) {
      cardSv.dataset.svUrl = '';
      cardSv.removeAttribute('src');
    }
    cardImg.src = slide.url;
    if (photoCountEl) photoCountEl.textContent = multi
      ? `${activePhotoIdx + 1} / ${activePhotoList.length}`
      : '';
  }
}
if (photoPrevBtn) photoPrevBtn.addEventListener('click', (e) => { e.stopPropagation(); showActivePhoto(activePhotoIdx - 1); });
if (photoNextBtn) photoNextBtn.addEventListener('click', (e) => { e.stopPropagation(); showActivePhoto(activePhotoIdx + 1); });
const dataStatus = document.getElementById('data-status');

function getBasePileScale() {
  return Math.max(1.55, Math.min(2.25, W / 600));
}

// Deterministic pseudo-random helper so each street has a consistent organic imperfection
function seededRand(seed) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function buildOrganicPaths(halfSpan, strokeW, seed, rawPts, scale) {
  // Build a slightly imperfect, organic hand-inked Path2D in local body space (-halfSpan .. +halfSpan)
  const mainPath = new Path2D();
  const bleedPath = new Path2D();

  const numSegs = Math.max(3, Math.min(7, Math.round((halfSpan * 2) / 14) + 2));
  const bow = (seededRand(seed + 1) - 0.5) * strokeW * 0.16; // gentle organic arc
  const pts = [];

  for (let i = 0; i <= numSegs; i++) {
    const t = i / numSegs; // 0 .. 1
    const u = -halfSpan + t * (halfSpan * 2);
    // Parabolic bow + slight per-vertex organic wobble
    const arc = Math.sin(t * Math.PI) * bow;
    const jitterU = (i > 0 && i < numSegs) ? (seededRand(seed + i * 7) - 0.5) * 1.8 : 0;
    const jitterV = (seededRand(seed + i * 13 + 5) - 0.5) * strokeW * 0.085;
    pts.push([u + jitterU, arc + jitterV]);
  }

  // Smooth quadratic curve through organic spine points
  mainPath.moveTo(pts[0][0], pts[0][1]);
  for (let i = 0; i < pts.length - 1; i++) {
    const xc = (pts[i][0] + pts[i + 1][0]) * 0.5;
    const yc = (pts[i][1] + pts[i + 1][1]) * 0.5;
    if (i === 0) {
      mainPath.lineTo(xc, yc);
    } else {
      mainPath.quadraticCurveTo(pts[i][0], pts[i][1], xc, yc);
    }
  }
  mainPath.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);

  // Subtle Risograph misregistration / uneven ink-edge pass
  const offX = (seededRand(seed + 19) - 0.5) * 2.2;
  const offY = (seededRand(seed + 29) - 0.5) * 2.2;
  bleedPath.moveTo(pts[0][0] + offX, pts[0][1] + offY);
  for (let i = 0; i < pts.length - 1; i++) {
    const xc = (pts[i][0] + pts[i + 1][0]) * 0.5 + offX;
    const yc = (pts[i][1] + pts[i + 1][1]) * 0.5 + offY;
    bleedPath.quadraticCurveTo(pts[i][0] + offX, pts[i][1] + offY, xc, yc);
  }
  bleedPath.lineTo(pts[pts.length - 1][0] + offX, pts[pts.length - 1][1] + offY);

  return { mainPath, bleedPath };
}

function createTrueCapsuleBody(x, y, halfSpan, radius, angle) {
  const physR = radius + 1.2;
  const parts = [];
  if (halfSpan > 1.0) {
    parts.push(Bodies.rectangle(0, 0, halfSpan * 2.0, physR * 2.0));
  }
  const steps = Math.max(2, Math.ceil((halfSpan * 2.0) / (physR * 0.95)) + 1);
  for (let s = 0; s < steps; s++) {
    const t = steps === 1 ? 0 : -halfSpan + (s / (steps - 1)) * (halfSpan * 2.0);
    parts.push(Bodies.circle(t, 0, physR));
  }
  const comp = Body.create({
    parts: parts,
    restitution: 0.0,
    friction: 0.85,
    frictionStatic: 1.0,
    frictionAir: 0.028,
    slop: 0.01,
    sleepThreshold: 15
  });
  Body.setPosition(comp, { x, y });
  Body.setAngle(comp, angle);
  return comp;
}

function wakeNearbyBodies(cx, cy, radius) {
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (Math.hypot(b.position.x - cx, b.position.y - cy) < radius) {
      Sleeping.set(b, false);
      b.streetMeta.stillFrames = 0;
    }
  }
}

function spawnExactlyOnce() {
  closeInfoCard();
  hideHoverTooltip();
  for (let i = 0; i < bodies.length; i++) {
    World.remove(world, bodies[i]);
  }
  bodies = [];

  const scale = getBasePileScale();
  const strokeW = 9.2 * scale;
  const radius = strokeW * 0.5;

  ITEMS.forEach((item, i) => {
    const halfSpan = (item.pileSpan * scale) * 0.5;
    // Slight organic thickness variation per street (+/-6%)
    const itemStrokeW = strokeW * (0.94 + seededRand(item.id * 17) * 0.12);

    const cols = 14;
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = 90 + ((col + 0.5) / cols) * (W - 180) + (Math.random() - 0.5) * 35;
    const y = -40 - row * (strokeW * 2.4) - Math.random() * 15;
    const ang = item.angle + (Math.random() - 0.5) * 0.5;

    const b = createTrueCapsuleBody(x, y, halfSpan, itemStrokeW * 0.5, ang);
    Body.setVelocity(b, { x: (Math.random() - 0.5) * 1.2, y: 4 + Math.random() * 2 });

    const { mainPath, bleedPath } = buildOrganicPaths(halfSpan, itemStrokeW, item.id, item.pts, scale);

    b.streetMeta = {
      item: item,
      halfSpan: halfSpan,
      pileStrokeW: itemStrokeW,
      curStrokeW: itemStrokeW,
      mainPath: mainPath,
      bleedPath: bleedPath,
      startPts: [],
      startStrokeW: itemStrokeW,
      // Smoothed visual pose so micro-collisions never cause visual trembling
      smoothX: x,
      smoothY: y,
      smoothAngle: ang,
      stillFrames: 0
    };

    World.add(world, b);
    bodies.push(b);
  });
}

// Load the live Open Streets data, then build the map lines and drop the pile
async function boot() {
  dataStatus.textContent = 'Loading live Open Streets data\u2026';
  try {
    ITEMS = await loadOpenStreets();
    buildLeafletPolylines(false);
    // Hold the street drop until the opening title glides to top-left (unless intro is skipped/done)
    const d = document.documentElement;
    if (d.classList.contains('intro') && !d.classList.contains('intro-drop')) {
      window._pendingSpawn = true;
    } else {
      spawnExactlyOnce();
    }
    const stamp = new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
    dataStatus.textContent = '';
    dataStatus.append(`${ITEMS.length} Open Streets \u00b7 live from `);
    const a = document.createElement('a');
    a.href = OPEN_STREETS_PAGE;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = 'NYC DOT';
    dataStatus.append(a, ` \u00b7 ${stamp}`);
  } catch (e) {
    console.error(e);
    dataStatus.textContent = `Could not load live Open Streets data: ${e.message}`;
  }
}
boot();

function showHoverTooltip(body, screenX, screenY) {
  if (selectedBody) return;
  hoveredBody = body;
  const m = body.streetMeta;
  const item = m.item;
  ttOrg.textContent = item.orgName;
  ttLoc.textContent = item.locShort;
  const cx = screenX !== undefined ? screenX : (m.smoothX * camScale + panX);
  const cy = screenY !== undefined ? screenY : (m.smoothY * camScale + panY - m.pileStrokeW * camScale * 0.75);
  tooltipEl.style.left = Math.max(120, Math.min(W - 120, cx)) + 'px';
  tooltipEl.style.top = Math.max(70, cy) + 'px';
  tooltipEl.classList.add('visible');
}

function hideHoverTooltip() {
  hoveredBody = null;
  tooltipEl.classList.remove('visible');
}

async function openInfoCard(body) {
  hideHoverTooltip();
  storyFeature = false;   // a real click takes over from a story callout
  if (selectedBody && selectedBody !== body) {
    startReturnHome(selectedBody);
  }
  // Remember where the street sat in the pile so it can fly back there later.
  // (The pile is left as is, so its spot stays open while it is lifted.)
  if (!body.streetMeta.returning) {
    body.streetMeta.home = { x: body.position.x, y: body.position.y, angle: body.angle };
  }
  body.streetMeta.returning = false;
  selectedBody = body;
  anchorWorldX = body.position.x;

  // Disable collisions on the popped-up street itself while lifted so it never trembles against the top of the pile
  body.collisionFilter.mask = 0;
  Sleeping.set(body, false);

  const item = body.streetMeta.item;

  cardOrg.textContent = item.orgName;
  cardLoc.textContent = item.locShort;
  cardTime.textContent = item.schedule;
  cardDesc.textContent = item.desc;
  const q = encodeURIComponent(`${item.onStreet} & ${item.fromStreet}, ${item.borough}, NY`);
  cardLink.href = `https://www.google.com/maps/search/?api=1&query=${q}`;
  cardLink.textContent = 'Open in Google Maps';

  photoWrap.classList.remove('has-photo', 'has-multi', 'is-sv');
  activePhotoList = [];
  activePhotoIdx = 0;
  cardImg.src = '';
  photoCredit.textContent = '';

  cardEl.classList.add('visible');
  document.body.classList.add('line-selected'); // fades out the story text (style.css)

  if (mode === 'pile') {
    targetCamScale = CLICK_ZOOM;
    const rawX = (W / 2) - anchorWorldX * targetCamScale;
    const rawY = H * (1 - targetCamScale);
    targetPanX = Math.max(W * (1 - targetCamScale), Math.min(0, rawX));
    targetPanY = Math.max(H * (1 - targetCamScale), Math.min(0, rawY));
  } else if (mode === 'attached_to_map') {
    map.setView([item.lat, item.lng], Math.max(map.getZoom(), 15), { animate: true });
  }

  const photo = await fetchStreetPhotoIfAvailable(item);
  if (selectedBody !== body) return;
  const slides = [];
  if (photo) {
    const imgUrls = (Array.isArray(photo.urls) && photo.urls.length) ? photo.urls : [photo.url];
    imgUrls.filter(Boolean).forEach(url => slides.push({ type: 'img', url }));
  }
  const svUrl = streetViewEmbedUrl(item);
  if (svUrl) slides.push({ type: 'sv', url: svUrl });
  if (!slides.length) return;

  activePhotoList = slides;
  activePhotoIdx = 0;
  photoWrap.classList.toggle('has-multi', slides.length > 1);
  if (slides[0].type === 'sv') {
    showActivePhoto(0);
  } else {
    cardImg.alt = `${item.onStreet}, ${item.borough}`;
    const pre = preloadedStreetImages.get(slides[0].url);
    const ready = !!(pre && pre.complete && pre.naturalWidth > 0);
    cardImg.onload = () => {
      if (selectedBody === body && !photoWrap.classList.contains('is-sv')) {
        photoWrap.classList.add('has-photo');
      }
    };
    cardImg.onerror = () => {
      if (!photoWrap.classList.contains('is-sv')) photoWrap.classList.remove('has-photo');
    };
    showActivePhoto(0);
    if (ready || (cardImg.complete && cardImg.naturalWidth > 0)) {
      photoWrap.classList.add('has-photo');
    }
    if (photo) renderPhotoCredit(photo);
  }
}

// "Photo: Author / CC BY-SA 4.0 / Wikimedia Commons" (or custom credit for user photos)
function renderPhotoCredit(photo) {
  photoCredit.textContent = '';
  if (photo.credit !== undefined) {
    photoCredit.textContent = photo.credit;
    return;
  }
  const link = (text, href) => {
    if (!href) return document.createTextNode(text);
    const a = document.createElement('a');
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = text;
    return a;
  };
  photoCredit.append('Photo: ', photo.author, ' / ', link(photo.license, photo.licenseUrl), ' / ',
    link('Wikimedia Commons', photo.sourceUrl));
}

// How deep body b would sink into any other street if it sat at (x, y, angle).
// Small depths are just neighbors touching; a large one means its old spot
// in the pile has been taken while it was lifted.
function maxOverlapAt(b, x, y, angle) {
  const save = { x: b.position.x, y: b.position.y, a: b.angle };
  Body.setPosition(b, { x, y });
  Body.setAngle(b, angle);
  const partsOf = o => (o.parts.length > 1 ? o.parts.slice(1) : [o]);
  const overlapBounds = (p, q) => !(p.max.x < q.min.x || p.min.x > q.max.x || p.max.y < q.min.y || p.min.y > q.max.y);
  let worst = 0;
  for (const o of bodies) {
    if (o === b || o === selectedBody || o.streetMeta.returning) continue;
    if (!overlapBounds(b.bounds, o.bounds)) continue;
    for (const pa of partsOf(b)) for (const pb of partsOf(o)) {
      if (!overlapBounds(pa.bounds, pb.bounds)) continue;
      const c = Matter.Collision.collides(pa, pb);
      if (c && c.collided) worst = Math.max(worst, c.depth || 0);
    }
  }
  Body.setPosition(b, { x: save.x, y: save.y });
  Body.setAngle(b, save.a);
  return worst;
}

// Send a lifted street back to the exact spot it came from in the pile.
// It flies there with collisions off, then settles back in (see beforeUpdate).
// If that spot has been filled in the meantime, it lands on top of the pile
// at the same x instead (and settles with physics), so it never lies on
// top of other streets.
// ---------- Story callout: lift + zoom a street like a click, but no info card ----------
// story.js calls featureStreet(predicate) on chapters that introduce one street
// (the longest matching segment is lifted), and unfeatureStreet() elsewhere.
let storyFeature = false;
function featureStreet(pred) {
  if (mode !== 'pile' || !bodies.length) return;
  const matches = bodies.filter(b => pred(b.streetMeta.item));
  if (!matches.length) { unfeatureStreet(); return; }
  const b = matches.reduce((a, c) =>
    ((c.streetMeta.item.lengthM || 0) > (a.streetMeta.item.lengthM || 0) ? c : a));
  if (selectedBody === b && storyFeature) return;
  hideHoverTooltip();
  if (selectedBody && !storyFeature) closeInfoCard();      // a clicked street goes back first
  if (selectedBody && selectedBody !== b) startReturnHome(selectedBody);
  if (!b.streetMeta.returning) {
    b.streetMeta.home = { x: b.position.x, y: b.position.y, angle: b.angle };
  }
  b.streetMeta.returning = false;
  selectedBody = b;
  storyFeature = true;
  anchorWorldX = b.position.x;
  b.collisionFilter.mask = 0;
  Sleeping.set(b, false);
}
function unfeatureStreet() {
  if (!storyFeature) return;
  closeInfoCard();
}

function startReturnHome(b) {
  const m = b.streetMeta;
  if (m.home) {
    m.returning = true;
    m.homeFree = true;
    if (maxOverlapAt(b, m.home.x, m.home.y, m.home.angle) > 3) {
      // spot taken: aim just above the highest street under its footprint
      const hs = m.halfSpan, r = (m.pileStrokeW || 10) / 2;
      const half = Math.abs(Math.cos(m.home.angle)) * hs + r;     // footprint at its pile angle
      const halfH = Math.abs(Math.sin(m.home.angle)) * hs + r;
      let top = H - PILE_FLOOR_INSET;
      for (const o of bodies) {
        if (o === b || o.streetMeta.returning) continue;
        if (o.bounds.max.x < m.home.x - half || o.bounds.min.x > m.home.x + half) continue;
        top = Math.min(top, o.bounds.min.y);
      }
      m.home = { x: m.home.x, y: top - halfH - 4, angle: m.home.angle };
      m.homeFree = false;
    }
    // Trajectory of the drop: falls with gravity (accelerating), drifts
    // sideways at a steady pace and turns back to its original angle.
    const fall = Math.abs(m.home.y - b.position.y);
    m.ret = {
      x0: b.position.x, y0: b.position.y, a0: b.angle,
      t0: performance.now(),
      // fall time for a constant acceleration of ~3200 px/s^2, kept between 0.32 and 0.7 s
      T: Math.max(320, Math.min(700, Math.sqrt(fall / 0.0016)))
    };
    Sleeping.set(b, false);
  } else {
    b.collisionFilter.mask = 0xFFFFFFFF;
  }
}

function closeInfoCard() {
  storyFeature = false;
  if (selectedBody) {
    startReturnHome(selectedBody);
  }
  selectedBody = null;
  targetCamScale = 1.0;
  targetPanX = 0;
  targetPanY = 0;
  cardEl.classList.remove('visible');
  if (cardSv) { cardSv.dataset.svUrl = ''; cardSv.removeAttribute('src'); }
  document.body.classList.remove('line-selected');
}

function distToSeg(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function getCapsuleEndpoints(b) {
  const m = b.streetMeta;
  const hs = m.halfSpan;
  const cosA = Math.cos(m.smoothAngle);
  const sinA = Math.sin(m.smoothAngle);
  return [
    [m.smoothX - hs * cosA, m.smoothY - hs * sinA],
    [m.smoothX + hs * cosA, m.smoothY + hs * sinA]
  ];
}

function hitTestPile(screenX, screenY) {
  if (typeof formationActive === 'function' && formationActive()) return null;  // no clicking lines mid-formation
  const wx = (screenX - panX) / camScale;
  const wy = (screenY - panY) / camScale;
  const checkOrder = selectedBody ? [selectedBody, ...bodies.filter(b => b !== selectedBody)] : bodies.slice().reverse();
  for (const b of checkOrder) {
    const m = b.streetMeta;
    const [[x1, y1], [x2, y2]] = getCapsuleEndpoints(b);
    if (distToSeg(wx, wy, x1, y1, x2, y2) <= m.curStrokeW * 0.58) {
      return b;
    }
  }
  return null;
}

function getMapScreenVerts(item) {
  return item.latlngs.map(ll => {
    const pt = map.latLngToContainerPoint(ll);
    return [pt.x, pt.y];
  });
}

// Physics-driven mouse dragging
let isDraggingBody = false;
let dragBody = null;
let dragTargetWorld = { x: 0, y: 0 };
let dragOffset = { x: 0, y: 0 };
let downScreenPos = null;
let downHitBody = null;

canvas.addEventListener('mousedown', (e) => {
  if (mode !== 'pile') return;
  const sx = e.clientX;
  const sy = e.clientY;
  downScreenPos = { x: sx, y: sy };
  const hit = hitTestPile(sx, sy);
  downHitBody = hit;
  if (!hit && cardEl.classList.contains('visible')) {
    closeInfoCard();
  }
  if (hit) {
    dragBody = hit;
    const wx = (sx - panX) / camScale;
    const wy = (sy - panY) / camScale;
    dragOffset = { x: hit.position.x - wx, y: hit.position.y - wy };
    dragTargetWorld = { x: hit.position.x, y: hit.position.y };
    Sleeping.set(hit, false);
    hit.streetMeta.stillFrames = 0;
  }
});

// Close the open street card when pressing/clicking anywhere outside it (except
// on the pile canvas or a map street line, which handle switching streets).
document.addEventListener('pointerdown', (e) => {
  if (!cardEl.classList.contains('visible')) return;
  if (cardEl.contains(e.target)) return;
  if (e.target === canvas) return;
  if (e.target && e.target.closest && e.target.closest('path.open-street-line')) return;
  closeInfoCard();
}, true);

window.addEventListener('mousemove', (e) => {
  if (mode !== 'pile') return;
  const sx = e.clientX;
  const sy = e.clientY;

  if (downScreenPos && dragBody) {
    const moved = Math.hypot(sx - downScreenPos.x, sy - downScreenPos.y);
    if (moved > 5) {
      isDraggingBody = true;
      hideHoverTooltip();
      if (cardEl.classList.contains('visible')) {
        closeInfoCard();
      }
      const wx = (sx - panX) / camScale;
      const wy = (sy - panY) / camScale;
      dragTargetWorld = { x: wx + dragOffset.x, y: wy + dragOffset.y };
      wakeNearbyBodies(dragBody.position.x, dragBody.position.y, 180);
    }
    return;
  }

  const hit = hitTestPile(sx, sy);
  canvas.style.cursor = hit ? 'pointer' : (selectedBody ? 'default' : 'grab');
  if (hit && !selectedBody) {
    showHoverTooltip(hit);
  } else {
    hideHoverTooltip();
  }
});

window.addEventListener('mouseup', (e) => {
  if (mode !== 'pile' || !downScreenPos) return;
  const moved = Math.hypot(e.clientX - downScreenPos.x, e.clientY - downScreenPos.y);
  if (!isDraggingBody && moved < 7) {
    const hit = hitTestPile(e.clientX, e.clientY) || downHitBody;
    if (hit) {
      if (selectedBody === hit) {
        closeInfoCard();
      } else {
        openInfoCard(hit);
      }
    } else if (selectedBody) {
      closeInfoCard();
    }
  }
  isDraggingBody = false;
  dragBody = null;
  downScreenPos = null;
  downHitBody = null;
});

// Physics step control: smooth velocity springs + strong micro-jitter damping so nothing ever trembles!
Events.on(engine, 'beforeUpdate', () => {
  if (mode !== 'pile') return;

  if (isDraggingBody && dragBody) {
    Sleeping.set(dragBody, false);
    dragBody.streetMeta.stillFrames = 0;
    const dx = dragTargetWorld.x - dragBody.position.x;
    const dy = dragTargetWorld.y - dragBody.position.y;
    Body.setVelocity(dragBody, {
      x: Math.max(-22, Math.min(22, dx * 0.32)),
      y: Math.max(-22, Math.min(22, dy * 0.32))
    });
    Body.setAngularVelocity(dragBody, dragBody.angularVelocity * 0.8);
  } else if (selectedBody) {
    Sleeping.set(selectedBody, false);
    // lift the street to just below the info card (wherever the card sits);
    // for a story callout, just below the active story card instead
    const storyCard = storyFeature ? document.querySelector('.step.active .card') : null;
    const cardBottom = (storyCard || cardEl).getBoundingClientRect().bottom || (H * 0.5 + 145);
    const targetScreenX = W * 0.5;
    const targetScreenY = Math.min(H - 55, cardBottom + 38);
    const targetWorldX = (targetScreenX - panX) / camScale;
    const targetWorldY = (targetScreenY - panY) / camScale;
    const dx = targetWorldX - selectedBody.position.x;
    const dy = targetWorldY - selectedBody.position.y;
    Body.setVelocity(selectedBody, {
      x: dx * 0.22,
      y: dy * 0.22
    });
    Body.setAngularVelocity(selectedBody, selectedBody.angularVelocity * 0.7);
  }

  // Streets dropping back into their spot in the pile after their card closed
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    const m = b.streetMeta;
    if (!m.returning || b === selectedBody) continue;
    const r = m.ret;
    const p = Math.min(1, (performance.now() - r.t0) / r.T);
    let da = (m.home.angle - r.a0) % (Math.PI * 2);
    if (da > Math.PI) da -= Math.PI * 2;
    if (da < -Math.PI) da += Math.PI * 2;
    const x = r.x0 + (m.home.x - r.x0) * p;              // steady sideways drift
    const y = r.y0 + (m.home.y - r.y0) * p * p;          // accelerating fall (gravity)
    const ang = r.a0 + da * (1 - Math.pow(1 - p, 2));    // eases back to its angle
    Sleeping.set(b, false);
    Body.setPosition(b, { x, y });
    Body.setAngle(b, ang);
    Body.setVelocity(b, { x: 0, y: 0 });
    Body.setAngularVelocity(b, 0);
    if (p >= 1) {
      Body.setPosition(b, { x: m.home.x, y: m.home.y });
      Body.setAngle(b, m.home.angle);
      b.collisionFilter.mask = 0xFFFFFFFF;
      m.returning = false;
      m.stillFrames = 0;
      if (m.homeFree !== false) Sleeping.set(b, true);   // back in its own spot
      // otherwise it stays awake and settles onto the pile with physics
    }
  }

  // Hard boundary safety clamp + aggressive anti-tremble damping on all bodies in the pile
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    const padX = b.streetMeta.halfSpan * 0.5 + 24;
    if (b.position.x < padX) {
      Body.setPosition(b, { x: padX, y: b.position.y });
      if (b.velocity.x < 0) Body.setVelocity(b, { x: 0, y: b.velocity.y });
    } else if (b.position.x > W - padX) {
      Body.setPosition(b, { x: W - padX, y: b.position.y });
      if (b.velocity.x > 0) Body.setVelocity(b, { x: 0, y: b.velocity.y });
    }
    if (b.position.y > H - PILE_FLOOR_INSET - 10) {
      Body.setPosition(b, { x: b.position.x, y: H - PILE_FLOOR_INSET - 12 });
      if (b.velocity.y > 0) Body.setVelocity(b, { x: b.velocity.x, y: 0 });
    }

    if (b === dragBody || b === selectedBody || b.streetMeta.returning || b.isSleeping) continue;
    const speed = Math.hypot(b.velocity.x, b.velocity.y);
    const angSpeed = Math.abs(b.angularVelocity);

    // Only allow sleeping once inside the lower half of the screen
    if (b.position.y > H * 0.45 && speed < 0.28 && angSpeed < 0.02) {
      b.streetMeta.stillFrames++;
      Body.setVelocity(b, { x: b.velocity.x * 0.65, y: b.velocity.y * 0.65 });
      Body.setAngularVelocity(b, b.angularVelocity * 0.65);
      if (b.streetMeta.stillFrames > 14) {
        Body.setVelocity(b, { x: 0, y: 0 });
        Body.setAngularVelocity(b, 0);
        Sleeping.set(b, true);
      }
    } else {
      b.streetMeta.stillFrames = 0;
    }
  }
});

const runner = Runner.create();
Runner.run(runner, engine);

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function drawOrganicCapsuleBody(b) {
  const m = b.streetMeta;
  // Deadband + low-pass filter on visual coordinates to eliminate any sub-pixel physics micro-tremble
  const dx = b.position.x - m.smoothX;
  const dy = b.position.y - m.smoothY;
  if (b === dragBody || b === selectedBody || Math.hypot(dx, dy) > 0.25) {
    m.smoothX += dx * 0.42;
    m.smoothY += dy * 0.42;
  }
  let da = (b.angle - m.smoothAngle) % (Math.PI * 2);
  if (da > Math.PI) da -= Math.PI * 2;
  if (da < -Math.PI) da += Math.PI * 2;
  if (b === dragBody || b === selectedBody || Math.abs(da) > 0.004) {
    m.smoothAngle += da * 0.42;
  }

  ctx.save();
  ctx.translate(m.smoothX, m.smoothY);
  ctx.rotate(m.smoothAngle);

  // Story highlight: lines that don't match the current story step fade out
  const hlTarget = storyHighlight && !storyHighlight(m.item) ? 0.12 : 1;
  m.hlAlpha = m.hlAlpha === undefined ? 1 : m.hlAlpha + (hlTarget - m.hlAlpha) * 0.12;
  ctx.globalAlpha = m.hlAlpha;

  ctx.strokeStyle = m.item.hex;
  ctx.lineWidth = m.curStrokeW;
  ctx.stroke(m.mainPath);

  ctx.restore();
}

function animate(now) {
  requestAnimationFrame(animate);

  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, W, H);

  if (mode === 'attached_to_map') {
    ctx.restore();
    return;
  }

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Smooth whole-canvas camera zoom + pan (clamped so we never pan outside the pile!)
  if (selectedBody && mode === 'pile') {
    targetCamScale = CLICK_ZOOM;
    const rawX = (W / 2) - anchorWorldX * targetCamScale;
    const rawY = H * (1 - targetCamScale);
    targetPanX = Math.max(W * (1 - targetCamScale), Math.min(0, rawX));
    targetPanY = Math.max(H * (1 - targetCamScale), Math.min(0, rawY));
  }
  camScale += (targetCamScale - camScale) * 0.15;
  panX += (targetPanX - panX) * 0.15;
  panY += (targetPanY - panY) * 0.15;

  const targetDim = selectedBody ? 1.0 : 0.0;
  dimAlpha += (targetDim - dimAlpha) * 0.18;

  if (mode === 'flying_to_map') {
    // Each street flies onto the map on its own schedule (staggered), along a
    // gentle arc, easing in and out, and thins to its map stroke width.
    const elapsed = now - flyStartTime;
    const targetStrokeW = getMapStrokeWidth(map.getZoom());
    const ease = x => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
    let allDone = true;

    for (let i = 0; i < bodies.length; i++) {
      const m = bodies[i].streetMeta;
      const item = m.item;
      const targetVerts = getMapScreenVerts(item);
      const startVerts = m.startPts;
      const raw = Math.max(0, Math.min(1, (elapsed - (m.flyDelay || 0)) / FLY_DURATION));
      if (raw < 1) allDone = false;
      const t = ease(raw);

      // arc: lift the path's midpoint, more for longer trips
      const sc = startVerts[0], tc = targetVerts[0];
      const dist = Math.hypot(tc[0] - sc[0], tc[1] - sc[1]);
      const lift = -Math.min(180, dist * 0.35);

      ctx.strokeStyle = item.hex;
      ctx.lineWidth = m.startStrokeW + (targetStrokeW - m.startStrokeW) * t;
      ctx.beginPath();
      for (let k = 0; k < targetVerts.length; k++) {
        const s = startVerts[k], e = targetVerts[k];
        const cx = (s[0] + e[0]) / 2, cy = (s[1] + e[1]) / 2 + lift;
        const u = 1 - t;
        const sx = u * u * s[0] + 2 * u * t * cx + t * t * e[0];
        const sy = u * u * s[1] + 2 * u * t * cy + t * t * e[1];
        if (k === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    }

    if (allDone) {
      mode = 'attached_to_map';
      setLeafletPolylinesVisible(true);
    }
  } else {
    // Pile mode: apply whole-canvas pan & zoom (panX, panY, camScale)
    ctx.save();
    ctx.translate(panX, panY);
    ctx.scale(camScale, camScale);

    // formation.js: in some chapters the streets line up instead of piling
    const inFormation = typeof formationDraw === 'function' && formationDraw(now);
    for (let i = 0; i < bodies.length && !inFormation; i++) {
      const b = bodies[i];
      const m = b.streetMeta;
      m.curStrokeW += (m.pileStrokeW - m.curStrokeW) * 0.16;
      if (b === selectedBody) continue;
      drawOrganicCapsuleBody(b);
    }
    ctx.restore();

    // Group-fade veil over non-selected lines so touching lines NEVER have dark double-alpha overlap!
    if (dimAlpha > 0.005) {
      ctx.fillStyle = `rgba(211, 211, 209, ${dimAlpha * 0.58})`;
      ctx.fillRect(0, 0, W, H);
    }

    // Draw selectedBody on top
    if (selectedBody) {
      ctx.save();
      ctx.translate(panX, panY);
      ctx.scale(camScale, camScale);
      drawOrganicCapsuleBody(selectedBody);
      ctx.restore();
    }

    if (hoveredBody && !selectedBody) {
      showHoverTooltip(hoveredBody);
    }
  }

  ctx.restore();
}
requestAnimationFrame(animate);

const btnPile = document.getElementById('btn-pile');
const btnMap = document.getElementById('btn-map');

btnPile.addEventListener('click', () => {
  closeInfoCard();
  hideHoverTooltip();
  if (mode === 'flying_to_map' || mode === 'attached_to_map') {
    setLeafletPolylinesVisible(false);
    const curMapStroke = getMapStrokeWidth(map.getZoom());
    const placed = [];
    let offScreenIdx = 0;
    const cols = 14;

    bodies.forEach((b) => {
      const m = b.streetMeta;
      const pt = map.latLngToContainerPoint([m.item.lat, m.item.lng]);
      const inBounds = pt.x >= 90 && pt.x <= W - 90 && pt.y >= 20 && pt.y <= H - 90;
      const minSep = m.pileStrokeW * 1.45;
      const tooClose = placed.some(p => Math.hypot(p.x - pt.x, p.y - pt.y) < minSep + p.r);

      let sx, sy;
      if (inBounds && !tooClose) {
        sx = pt.x;
        sy = pt.y;
        placed.push({ x: sx, y: sy, r: m.halfSpan * 0.35 });
      } else {
        // Off-screen or overlapping streets on the map rain down cleanly from above the top of the screen so 0 streets are ever lost!
        const col = offScreenIdx % cols;
        const row = Math.floor(offScreenIdx / cols);
        offScreenIdx++;
        sx = 90 + ((col + 0.5) / cols) * (W - 180) + (Math.random() - 0.5) * 30;
        sy = -35 - row * (m.pileStrokeW * 2.2) - Math.random() * 15;
      }

      m.curStrokeW = curMapStroke;
      m.smoothX = sx;
      m.smoothY = sy;
      m.smoothAngle = m.item.angle;
      m.stillFrames = 0;
      m.returning = false; // forget any half-finished trip back to the pile
      m.home = null;
      b.collisionFilter.mask = 0xFFFFFFFF;
      Body.setPosition(b, { x: sx, y: sy });
      Body.setAngle(b, m.item.angle);
      Sleeping.set(b, false);
      Body.setVelocity(b, { x: (Math.random() - 0.5) * 1.2, y: 3 + Math.random() * 2 });
      Body.setAngularVelocity(b, (Math.random() - 0.5) * 0.04);
    });

    mode = 'pile';
    document.body.classList.remove('map-mode');
    btnPile.classList.add('active');
    btnMap.classList.remove('active');
  } else {
    spawnExactlyOnce();
  }
});

btnMap.addEventListener('click', () => {
  closeInfoCard();
  hideHoverTooltip();
  if (mode === 'flying_to_map' || mode === 'attached_to_map') return;
  document.body.classList.add('map-mode');
  btnMap.classList.add('active');
  btnPile.classList.remove('active');
  map.invalidateSize();

  bodies.forEach(b => {
    Sleeping.set(b, true);
    const m = b.streetMeta;
    const [[x1, y1], [x2, y2]] = getCapsuleEndpoints(b);
    const n = m.item.latlngs.length;
    const sPts = [];
    for (let k = 0; k < n; k++) {
      const frac = n === 1 ? 0.5 : k / (n - 1);
      sPts.push([
        (x1 + (x2 - x1) * frac) * camScale + panX,
        (y1 + (y2 - y1) * frac) * camScale + panY
      ]);
    }
    m.startPts = sPts;
    m.startStrokeW = m.curStrokeW * camScale;
  });

  // Take off from the top of the pile first, like the pile unravelling
  const byHeight = bodies.slice().sort((a, b) => a.position.y - b.position.y);
  byHeight.forEach((b, i) => {
    b.streetMeta.flyDelay = (i / Math.max(1, byHeight.length - 1)) * FLY_STAGGER + Math.random() * 90;
  });

  camScale = 1.0; targetCamScale = 1.0;
  panX = 0; panY = 0; targetPanX = 0; targetPanY = 0;
  flyStartTime = performance.now();
  mode = 'flying_to_map';
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeInfoCard();
  if (cardEl.classList.contains('visible') && activePhotoList.length > 1) {
    if (e.key === 'ArrowLeft') { e.preventDefault(); showActivePhoto(activePhotoIdx - 1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); showActivePhoto(activePhotoIdx + 1); }
  }
});

window.addEventListener('resize', () => {
  resize();
  Body.setPosition(floor, { x: W / 2, y: H - PILE_FLOOR_INSET + 40 });
  Body.setPosition(wallL, { x: -40, y: H / 2 });
  Body.setPosition(wallR, { x: W + 40, y: H / 2 });
  if (mode === 'pile') {
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (b === selectedBody) continue;
      if (b.position.x > W - 24) {
        Body.setPosition(b, { x: W - 24 - Math.random() * 40, y: Math.min(b.position.y, H - 40) });
      }
      if (b.position.y > H - 14) {
        Body.setPosition(b, { x: b.position.x, y: H - 24 });
      }
      Sleeping.set(b, false);
      b.streetMeta.stillFrames = 0;
    }
  }
  map.invalidateSize();
});
