// Live NYC Open Streets data.
//
// Source: the same ArcGIS feature layer that powers the official map on
// https://www.nyc.gov/html/dot/html/pedestrians/openstreets.shtml
// (NYC DOT "Open_Streets_Program" FeatureServer). It is fetched every time the
// page loads, so the pile always matches what the website currently shows.
// Like the website, segments that share an application ID ("appID") are
// treated as one Open Street.

const OPEN_STREETS_URL =
  'https://services.arcgis.com/wmZOI9vyUBq1zTZx/arcgis/rest/services/' +
  'Open_Streets_Program/FeatureServer/0/query';

const OPEN_STREETS_PAGE = 'https://www.nyc.gov/html/dot/html/pedestrians/openstreets.shtml';

// Same colors as the legend on the official map.
const TYPE_COLORS = {
  'Full Closure': '#EA663F',
  'Full Closure: Schools': '#269913',
  'Limited Local Access': '#01AEF0'
};


// NYC outline used to style the map tiles (labels only inside the city)
const NYC_BOUNDARY_RINGS = [
  [[40.49887, -74.25884], [40.48666, -74.25304], [40.47658, -74.22533], [40.5191, -73.97787], [40.49212, -73.90214], [40.50409, -73.89461], [40.50502, -73.89346], [40.50571, -73.89083], [40.50666, -73.88037], [40.51272, -73.85945], [40.52998, -73.81256], [40.53635, -73.78365], [40.53288, -73.76867], [40.53122, -73.75715], [40.58617, -73.75653], [40.59234, -73.74867], [40.59379, -73.74477], [40.59351, -73.73759], [40.59621, -73.73855], [40.60263, -73.73812], [40.60406, -73.73916], [40.60765, -73.74375], [40.608, -73.74306], [40.6119, -73.74549], [40.61145, -73.74668], [40.61237, -73.74793], [40.61018, -73.75525], [40.61073, -73.75516], [40.61141, -73.75979], [40.61487, -73.76535], [40.61487, -73.76645], [40.62037, -73.76729], [40.62404, -73.76708], [40.62797, -73.7637], [40.63497, -73.7455], [40.6372, -73.74439], [40.63796, -73.74334], [40.63756, -73.74116], [40.635, -73.74249], [40.63529, -73.73944], [40.63794, -73.74045], [40.64067, -73.74272], [40.64119, -73.74188], [40.64181, -73.74218], [40.64726, -73.74114], [40.64979, -73.73503], [40.65036, -73.73033], [40.65233, -73.7248], [40.65437, -73.7249], [40.66313, -73.72828], [40.66313, -73.72777], [40.66503, -73.72771], [40.66597, -73.72843], [40.674, -73.72758], [40.6797, -73.72563], [40.71105, -73.72726], [40.72216, -73.73029], [40.72394, -73.72587], [40.72623, -73.71757], [40.72777, -73.70795], [40.7393, -73.70023], [40.75247, -73.70158], [40.78251, -73.7503], [40.81213, -73.77966], [40.82641, -73.78042], [40.84531, -73.75837], [40.87183, -73.74837], [40.8912, -73.82319], [40.89003, -73.82334], [40.88948, -73.82238], [40.88983, -73.82357], [40.88913, -73.82432], [40.8929, -73.8339], [40.89499, -73.83543], [40.89567, -73.8391], [40.89761, -73.83977], [40.89928, -73.83922], [40.90172, -73.84086], [40.90417, -73.84144], [40.90421, -73.84481], [40.90557, -73.84487], [40.90748, -73.85008], [40.90653, -73.85093], [40.90741, -73.85328], [40.91011, -73.85112], [40.9097, -73.85212], [40.91019, -73.85284], [40.90877, -73.85451], [40.90791, -73.85468], [40.90745, -73.85366], [40.90615, -73.8556], [40.90598, -73.85677], [40.90519, -73.85587], [40.90495, -73.85738], [40.90342, -73.85706], [40.90263, -73.85752], [40.90216, -73.8583], [40.90257, -73.8596], [40.90158, -73.85899], [40.90138, -73.85954], [40.90045, -73.85926], [40.91763, -73.91835], [40.88872, -73.92979], [40.85111, -73.95283], [40.82664, -73.96358], [40.75755, -74.01403], [40.71807, -74.02364], [40.7001, -74.02639], [40.65147, -74.05577], [40.65151, -74.08699], [40.64806, -74.09344], [40.64806, -74.10985], [40.64215, -74.12602], [40.64368, -74.13292], [40.64199, -74.14311], [40.64653, -74.18165], [40.64604, -74.18564], [40.64202, -74.19143], [40.63769, -74.19625], [40.63479, -74.19816], [40.63159, -74.2024], [40.62878, -74.20228], [40.62437, -74.20392], [40.61677, -74.20243], [40.61428, -74.20389], [40.60606, -74.20483], [40.60038, -74.19959], [40.59785, -74.19959], [40.58792, -74.20724], [40.57372, -74.21014], [40.56053, -74.21458], [40.55706, -74.218], [40.55918, -74.23141], [40.54938, -74.24748], [40.5423, -74.25029], [40.52096, -74.24602], [40.51566, -74.2541], [40.50872, -74.25813], [40.49887, -74.25884]],
];

// Filled in by loadOpenStreets() before the pile is built.
let ITEMS = [];

const EN_DASH = '\u2013';
const DAYS = [
  ['Mon', 'Mon'], ['Tue', 'Tue'], ['Wed', 'Wed'], ['Thu', 'Thu'],
  ['Fri', 'Fri'], ['Sat', 'Sat'], ['Sun', 'Sun']
];

function properCase(s) {
  return String(s || '').toLowerCase().replace(/(^|[\s\-\/(])([a-z])/g,
    (m, sep, ch) => sep + ch.toUpperCase());
}

function hasVal(v) {
  return v !== null && v !== undefined && String(v).trim() !== '';
}

// "07:30" -> "7:30am", "21:00" -> "9pm"
function to12Hour(t) {
  if (!hasVal(t)) return '';
  const [hStr, mStr = '00'] = String(t).trim().split(':');
  let h = Number(hStr);
  if (Number.isNaN(h)) return String(t);
  const ampm = h >= 12 && h < 24 ? 'pm' : 'am';
  h = h % 12;
  if (h === 0) h = 12;
  return mStr === '00' ? `${h}${ampm}` : `${h}:${mStr}${ampm}`;
}

function hoursText(open, close) {
  return `${to12Hour(open)}${EN_DASH}${to12Hour(close)}`;
}

// Group days that share the same hours: "Fri, Sun 12pm-9pm; Sat 9am-9pm".
function formatWeeklySchedule(p) {
  const groups = new Map();
  DAYS.forEach(([abbr, label]) => {
    const open = p[`appr${abbr}Open`];
    const close = p[`appr${abbr}Close`];
    if (!hasVal(open) || !hasVal(close)) return;
    const key = hoursText(open, close);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(label);
  });
  const parts = [];
  groups.forEach((days, hours) => {
    const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
    let dayText = days.join(', ');
    if (days.length === 7) dayText = 'Daily';
    else if (days.length === 5 && weekdays.every(d => days.includes(d))) dayText = 'Mon' + EN_DASH + 'Fri';
    parts.push(`${dayText} ${hours}`);
  });
  return parts.join('; ');
}

function formatSchoolSchedule(p) {
  const parts = [];
  [['Arrival', 'apprArrival'], ['Midday', 'apprMidday'], ['Dismissal', 'apprDismissal']]
    .forEach(([label, prefix]) => {
      const open = p[`${prefix}Open`];
      const close = p[`${prefix}Close`];
      if (hasVal(open) && hasVal(close)) parts.push(`${label} ${hoursText(open, close)}`);
    });
  return parts.length ? 'School days: ' + parts.join(', ') : '';
}

function formatSchedule(p) {
  const text = [formatWeeklySchedule(p), formatSchoolSchedule(p)].filter(Boolean).join(' | ');
  return text || 'No schedule available';
}

function formatDate(ms) {
  if (!ms) return '';
  return new Date(ms).toLocaleDateString('en-US', {
    timeZone: 'America/New_York', month: 'long', day: 'numeric', year: 'numeric'
  });
}

// GeoJSON geometry -> list of [lat, lng] lines
function geometryLines(geom) {
  if (!geom) return [];
  const toLatLng = c => [Number(c[1].toFixed(6)), Number(c[0].toFixed(6))];
  if (geom.type === 'LineString') return [geom.coordinates.map(toLatLng)];
  if (geom.type === 'MultiLineString') return geom.coordinates.map(line => line.map(toLatLng));
  return [];
}

function sqDist(a, b) {
  const dy = a[0] - b[0];
  const dx = (a[1] - b[1]) * Math.cos(a[0] * Math.PI / 180);
  return dx * dx + dy * dy;
}

// The pile/morph animation needs one continuous list of points per street,
// so join the street's segments end to end (closest ends first).
function chainLines(lines) {
  const rest = lines.filter(l => l.length > 0).map(l => l.slice());
  if (rest.length === 0) return [];
  rest.sort((a, b) => b.length - a.length);
  let chain = rest.shift();
  while (rest.length) {
    let best = null;
    rest.forEach((line, idx) => {
      const head = chain[0], tail = chain[chain.length - 1];
      const first = line[0], last = line[line.length - 1];
      const options = [
        { d: sqDist(tail, first), atEnd: true, reverse: false },
        { d: sqDist(tail, last), atEnd: true, reverse: true },
        { d: sqDist(head, last), atEnd: false, reverse: false },
        { d: sqDist(head, first), atEnd: false, reverse: true }
      ];
      options.forEach(o => {
        if (!best || o.d < best.d) best = Object.assign({ idx }, o);
      });
    });
    let line = rest.splice(best.idx, 1)[0];
    if (best.reverse) line = line.slice().reverse();
    chain = best.atEnd ? chain.concat(line) : line.concat(chain);
  }
  // Drop consecutive duplicate points
  return chain.filter((pt, i) => i === 0 || pt[0] !== chain[i - 1][0] || pt[1] !== chain[i - 1][1]);
}

function buildItem(appID, features, index) {
  const p = features[0].properties;
  const latlngs = chainLines(features.flatMap(f => geometryLines(f.geometry)));
  if (latlngs.length === 0) return null;
  if (latlngs.length === 1) latlngs.push(latlngs[0].slice());

  const lats = latlngs.map(ll => ll[0]);
  const lngs = latlngs.map(ll => ll[1]);
  const lat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const lng = (Math.min(...lngs) + Math.max(...lngs)) / 2;

  const first = latlngs[0], last = latlngs[latlngs.length - 1];
  const dx = (last[1] - first[1]) * Math.cos(lat * Math.PI / 180);
  const dy = last[0] - first[0];
  const angle = Math.atan2(-dy, dx);

  const totalLength = features.reduce((sum, f) => sum + (f.properties.Shape__Length || 0), 0);
  const pileSpan = Math.max(7, Math.min(105, totalLength * 0.05234));
  // Shape__Length is in Web Mercator meters; scale by cos(latitude) for real meters
  const lengthM = totalLength * Math.cos(lat * Math.PI / 180);

  const onStreet = properCase(p.apprOnStreet);
  const fromStreet = properCase(p.apprFromStreet);
  const toStreet = properCase(p.apprToStreet);
  const borough = p.boroughName || '';
  const type = p.apprOSPType || '';
  const dates = [formatDate(p.apprStartDate), formatDate(p.apprEndDate)].filter(Boolean).join(' to ');

  return {
    id: index + 1,
    appID: appID,
    orgName: p.apprOrgName || 'Open Street',
    onStreet: onStreet,
    fromStreet: fromStreet,
    toStreet: toStreet,
    borough: borough,
    locShort: `${onStreet} from ${fromStreet} to ${toStreet}, ${borough}`,
    schedule: formatSchedule(p),
    type: type,
    desc: [type, dates].filter(Boolean).join(' \u00b7 '),
    hex: TYPE_COLORS[type] || '#7A7A7A',
    lat: lat,
    lng: lng,
    angle: angle,
    pileSpan: pileSpan,
    lengthM: lengthM,
    startMs: p.apprStartDate || null,
    endMs: p.apprEndDate || null,
    latlngs: latlngs
  };
}

async function fetchAllFeatures() {
  const features = [];
  let offset = 0;
  for (let page = 0; page < 20; page++) {
    const params = new URLSearchParams({
      where: '1=1',
      outFields: '*',
      outSR: '4326',
      orderByFields: 'OBJECTID',
      resultOffset: String(offset),
      resultRecordCount: '2000',
      f: 'geojson'
    });
    const res = await fetch(`${OPEN_STREETS_URL}?${params}`);
    if (!res.ok) throw new Error(`Open Streets request failed (${res.status})`);
    const data = await res.json();
    if (data.error) throw new Error(data.error.message || 'Open Streets request failed');
    const batch = data.features || [];
    features.push(...batch);
    const more = data.exceededTransferLimit ||
      (data.properties && data.properties.exceededTransferLimit);
    if (!more || batch.length === 0) break;
    offset += batch.length;
  }
  return features;
}

async function loadOpenStreets() {
  const features = await fetchAllFeatures();
  const byApp = new Map();
  features.forEach(f => {
    const key = (f.properties && f.properties.appID) || `object-${f.properties.OBJECTID}`;
    if (!byApp.has(key)) byApp.set(key, []);
    byApp.get(key).push(f);
  });
  const items = [];
  byApp.forEach((fs, appID) => {
    const item = buildItem(appID, fs, items.length);
    if (item) items.push(item);
  });
  return items;
}
