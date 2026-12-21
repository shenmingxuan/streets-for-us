<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Streets for Us</title>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/matter-js/0.19.0/matter.min.js"></script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400;500;600;700&family=Instrument+Serif:ital@0;1&display=swap" rel="stylesheet">
<link href="https://fonts.googleapis.com/css2?family=Google+Symbols+2:opsz,wght,FILL@24,300,0&icon_names=volume_off,volume_up&display=block" rel="stylesheet">
<link rel="stylesheet" href="style.css" />
<style>.step{min-height:100vh}</style>
<!-- Opening animation: hide the title before first paint; story.js and sketch.js
     run it. If they never do, the timer below shows everything anyway. -->
<script>(function () {
  var d = document.documentElement;
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  d.classList.add('intro');
  setTimeout(function () {
    d.classList.add('intro-go', 'intro-exit', 'intro-drop');
    if (window._pendingSpawn && typeof window.spawnExactlyOnce === 'function') {
      window._pendingSpawn = false;
      window.spawnExactlyOnce();
    }
  }, 7200);
})();</script>
</head>
<body>
  <svg width="0" height="0" style="position:absolute;pointer-events:none">
    <defs>
      <filter id="riso-3color-map" color-interpolation-filters="sRGB">
        <!-- High-contrast black and white map. Google's light map colors all sit
             between ~0.8 (water) and 1.0 (roads) brightness, so this curve spreads
             that narrow band out (gently): water mid gray, blocks and parks light
             gray, land near white, roads white, labels dark. -->
        <feColorMatrix type="saturate" values="0"/>
        <feComponentTransfer>
          <feFuncR type="table" tableValues="0 0.01 0.019 0.029 0.039 0.049 0.058 0.068 0.078 0.088 0.097 0.107 0.117 0.127 0.136 0.146 0.156 0.166 0.175 0.185 0.195 0.205 0.214 0.224 0.234 0.244 0.253 0.263 0.273 0.283 0.292 0.302 0.312 0.322 0.331 0.341 0.351 0.361 0.37 0.38 0.45 0.52 0.6 0.68 0.74 0.79 0.84 0.89 0.95 0.98 1"/>
          <feFuncG type="table" tableValues="0 0.01 0.019 0.029 0.039 0.049 0.058 0.068 0.078 0.088 0.097 0.107 0.117 0.127 0.136 0.146 0.156 0.166 0.175 0.185 0.195 0.205 0.214 0.224 0.234 0.244 0.253 0.263 0.273 0.283 0.292 0.302 0.312 0.322 0.331 0.341 0.351 0.361 0.37 0.38 0.45 0.52 0.6 0.68 0.74 0.79 0.84 0.89 0.95 0.98 1"/>
          <feFuncB type="table" tableValues="0 0.01 0.019 0.029 0.039 0.049 0.058 0.068 0.078 0.088 0.097 0.107 0.117 0.127 0.136 0.146 0.156 0.166 0.175 0.185 0.195 0.205 0.214 0.224 0.234 0.244 0.253 0.263 0.273 0.283 0.292 0.302 0.312 0.322 0.331 0.341 0.351 0.361 0.37 0.38 0.45 0.52 0.6 0.68 0.74 0.79 0.84 0.89 0.95 0.98 1"/>
        </feComponentTransfer>
      </filter>
      <filter id="paper-noise" x="0%" y="0%" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.82" numOctaves="3" stitchTiles="stitch"/>
        <feColorMatrix type="matrix" values="0 0 0 0 0.10   0 0 0 0 0.08   0 0 0 0 0.05  0 0 0 0.30 0"/>
      </filter>
      <filter id="riso-ink-stipple" x="0%" y="0%" width="100%" height="100%">
        <feTurbulence type="turbulence" baseFrequency="1.05" numOctaves="3" seed="23" stitchTiles="stitch" result="inkPores"/>
        <feComponentTransfer in="inkPores" result="stippleMask">
          <feFuncA type="linear" slope="0.55" intercept="-0.12"/>
        </feComponentTransfer>
        <feColorMatrix in="stippleMask" result="ink" type="matrix" values="
          0 0 0 0 0.08
          0 0 0 0 0.12
          0 0 0 0 0.24
          0 0 0 0.42 0
        "/>
      </filter>
    </defs>
  </svg>

  <!-- Global Organic Risograph Paper & Ink Grain Overlay (applies to both Pile page and Map page) -->
  <svg id="pile-riso-grain" aria-hidden="true">
    <rect width="100%" height="100%" filter="url(#paper-noise)"></rect>
  </svg>
  <svg id="pile-riso-stipple" aria-hidden="true">
    <rect width="100%" height="100%" filter="url(#riso-ink-stipple)"></rect>
  </svg>

  <div id="map-view">
    <div id="map"></div>
    <svg id="map-halftone" aria-hidden="true">
      <rect width="100%" height="100%" filter="url(#riso-ink-stipple)"></rect>
    </svg>
  </div>

  <!-- The pile and map transitions are still driven by these two buttons in
       sketch.js; the story clicks them for you, so they stay hidden. -->
  <div class="hidden-controls" hidden>
    <button id="btn-pile">Drop Pile</button>
    <button id="btn-map">Map</button>
  </div>

  <!-- ===================== SCROLL STORY =====================
       Each <section class="step"> is one screen of the story. When a step
       reaches the middle of the screen, story.js runs the action named in
       data-step (highlight some lines, morph into the map, ...).
       [Bracketed text] is placeholder copy to replace.
       <span data-stat="..."> values are filled in from the live data. -->
  <!-- Jump buttons: map (top right) and back to the top (bottom right) -->
  <!-- Right-side navigation: top, the three parts, map -->
  <nav id="rail" aria-label="Chapters">
    <button class="rail-btn" id="go-top" title="Back to the beginning">&#x1F51D;</button>
    <button class="rail-part" data-part="1"><span class="rail-num">I</span><span class="rail-name">The Project</span></button>
    <button class="rail-part" data-part="2"><span class="rail-num">II</span><span class="rail-name">The Distribution</span></button>
    <button class="rail-part" data-part="3"><span class="rail-num">III</span><span class="rail-name">The Opinions</span></button>
    <button class="rail-btn" id="go-map" title="Skip to the map">&#x1F5FA;&#xFE0F;</button>
    <button class="rail-btn" id="snd-btn" type="button" title="Turn street sound on" aria-pressed="false"><span class="google-symbols-2" aria-hidden="true">volume_off</span></button>
  </nav>

  <!-- The stage: the main chart of a part stays here while the text scrolls -->
  <div id="p1-mosaic-wrap" aria-hidden="true"><div id="p1-mosaic"></div></div>
  <div id="stage" aria-live="polite">
    <div class="stage-panel" data-panel="types">
      <div class="types-wrap">
        <div class="types-grid" id="types-grid">
          <article class="type-card" data-type="Full Closure" tabindex="0">
            <div class="type-img" data-slides='[{"src":"assets/intro.jpg","cap":"Columbus Ave, Manhattan","pos":"center 50%"},{"src":"assets/full_vanderbilt_1.jpg","cap":"Vanderbilt Ave, Brooklyn","pos":"center 55%"},{"src":"assets/full_vanderbilt_2.jpg","cap":"Vanderbilt Ave, Brooklyn","pos":"center 55%"},{"src":"assets/type-full.jpg","cap":"E 100th St, East Harlem","pos":"center 55%"},{"src":"assets/ms_broadway_flatiron_nomad_2.jpg","cap":"Broadway, Flatiron","pos":"center 78%"}]'>
              <img class="type-img-a" src="assets/intro.jpg" alt="Columbus Avenue Open Street filled with pedestrians and a community barricade" loading="eager" decoding="async" />
              <img class="type-img-b" src="" alt="" aria-hidden="true" decoding="async" />
              <span class="type-cap">Columbus Ave, Manhattan</span>
            </div>
            <div class="type-body">
              <div class="type-top">
                <h3><i style="background:#EA663F"></i>Full closure</h3>
                <span class="type-cnt"><b data-stat="type-full">--</b> streets</span>
              </div>
              <p>No cars at all&mdash;blocks become car&#8209;free neighborhood plazas.</p>
              <div class="type-events">
                <span class="type-ev-lab">On the street</span>
                <ul>
                  <li><span class="type-ev-ic" aria-hidden="true">&#x1F3B7;</span><span><b>Vanderbilt Ave</b> &middot; live jazz, yoga &amp; dining</span></li>
                  <li><span class="type-ev-ic" aria-hidden="true">&#x1F3A4;</span><span><b>31st Ave</b> &middot; artisan markets &amp; pop&#8209;up comedy</span></li>
                  <li><span class="type-ev-ic" aria-hidden="true">&#x1F30D;</span><span><b>Columbus Ave</b> &middot; concerts &amp; Car&#8209;Free Earth Day</span></li>
                </ul>
              </div>
            </div>
          </article>
          <article class="type-card" data-type="Full Closure: Schools" tabindex="0">
            <div class="type-img" data-slides='[{"src":"assets/school_chalk_turtle.jpg","cap":"Open Streets for Schools, NYC","pos":"center 55%"},{"src":"assets/school_outdoor_class.jpg","cap":"Outdoor class, NYC","pos":"center 50%"},{"src":"assets/school_trick_or_streets.jpg","cap":"Trick-or-Streets, NYC","pos":"center 45%"},{"src":"assets/school_halloween.jpg","cap":"Trick-or-Streets, NYC","pos":"center 45%"},{"src":"assets/ms_clarkson_street_3.jpg","cap":"Clarkson St, West Village","pos":"center 50%"}]'>
              <img class="type-img-a" src="assets/school_chalk_turtle.jpg" alt="Children playing on a colorful chalk mural on a NYC School Open Street" style="object-position:center 55%" loading="eager" decoding="async" />
              <img class="type-img-b" src="" alt="" aria-hidden="true" decoding="async" />
              <span class="type-cap">Open Streets for Schools, NYC</span>
            </div>
            <div class="type-body">
              <div class="type-top">
                <h3><i style="background:#269913"></i>School streets</h3>
                <span class="type-cnt"><b data-stat="type-schools">--</b> streets</span>
              </div>
              <p>Car&#8209;free outside schools for arrival, recess, and dismissal.</p>
              <div class="type-events">
                <span class="type-ev-lab">On the street</span>
                <ul>
                  <li><span class="type-ev-ic" aria-hidden="true">&#x1F3C3;</span><span><b>Daily recess</b> &middot; outdoor classes &amp; safe play</span></li>
                  <li><span class="type-ev-ic" aria-hidden="true">&#x1F383;</span><span><b>Trick&#8209;or&#8209;Streets</b> &middot; Halloween parades &amp; pumpkins</span></li>
                  <li><span class="type-ev-ic" aria-hidden="true">&#x1F3A8;</span><span><b>Street Lab</b> &middot; chalk murals &amp; reading nooks</span></li>
                </ul>
              </div>
            </div>
          </article>
          <article class="type-card" data-type="Limited Local Access" tabindex="0">
            <div class="type-img" data-slides='[{"src":"assets/limited_34th_barricade.jpg","cap":"34th Ave, Jackson Heights","pos":"center 55%"},{"src":"assets/limited_34th_golden.jpg","cap":"34th Ave, Jackson Heights","pos":"center 55%"},{"src":"assets/limited_34th_paseo.jpg","cap":"34th Ave Paseo Park, Queens","pos":"center 50%"},{"src":"assets/limited_berry_st.jpg","cap":"Berry St, Williamsburg","pos":"center 55%"},{"src":"assets/longest.jpg","cap":"34th Ave, Jackson Heights","pos":"center 55%"}]'>
              <img class="type-img-a" src="assets/limited_34th_barricade.jpg" alt="34th Avenue Open Street barricade reading Road Closed to Thru Traffic Yield to Peds and Bikes 5MPH" style="object-position:center 55%" loading="eager" decoding="async" />
              <img class="type-img-b" src="" alt="" aria-hidden="true" decoding="async" />
              <span class="type-cap">34th Ave, Jackson Heights</span>
            </div>
            <div class="type-body">
              <div class="type-top">
                <h3><i style="background:#01AEF0"></i>Limited local access</h3>
                <span class="type-cnt"><b data-stat="type-limited">--</b> streets</span>
              </div>
              <p>Through&#8209;traffic kept out; local cars &amp; deliveries at 5&nbsp;mph.</p>
              <div class="type-events">
                <span class="type-ev-lab">On the street</span>
                <ul>
                  <li><span class="type-ev-ic" aria-hidden="true">&#x1F331;</span><span><b>34th Ave</b> &middot; gardening, fitness &amp; kids&rsquo; crafts</span></li>
                  <li><span class="type-ev-ic" aria-hidden="true">&#x1F6B2;</span><span><b>Berry St</b> &middot; bike rides, stoop sales &amp; strollers</span></li>
                  <li><span class="type-ev-ic" aria-hidden="true">&#x1F3EE;</span><span><b>Block nights</b> &middot; seasonal fests &amp; food shares</span></li>
                </ul>
              </div>
            </div>
          </article>
        </div>
      </div>
    </div>
    <div class="stage-panel" data-panel="trend">
      <div class="trend"><div class="line-chart" data-unit=" mi" data-ylabel="Miles" data-zoom="2021" data-points='[[2020.6, 83, "Peak, 2020&ndash;21", "City figure, cited by The New York Times (Aug 2022)", "https://www.nytimes.com/2022/08/11/nyregion/open-streets-nyc.html"], [2021.6, 24, "Summer 2021", "Transportation Alternatives volunteer audit (Oct 2021)", "https://transalt.org/open-streets-forever-nyc"], [2022.6, 20, "2022", "The New York Times analysis (Aug 2022)", "https://www.nytimes.com/2022/08/11/nyregion/open-streets-nyc.html"], [2023.5, 23.6, "2023 season", "NYC DOT Open Streets map, 2023", "https://services.arcgis.com/wmZOI9vyUBq1zTZx/arcgis/rest/services/Open_Streets_Program_2023_View/FeatureServer/0"], [2024.5, 25.0, "2024 season", "NYC DOT Open Streets map, 2024", "https://services.arcgis.com/wmZOI9vyUBq1zTZx/arcgis/rest/services/Open_Streets_Program_2024_View/FeatureServer/0"], [2025.5, 25.6, "2025 season", "NYC DOT Open Streets map, 2025", "https://services.arcgis.com/wmZOI9vyUBq1zTZx/arcgis/rest/services/Open_Streets_Program_2025_View/FeatureServer/0"], [2026.5, "miles", "2026 season", "NYC DOT Open Streets map, 2026 (live)", "https://www.nyc.gov/html/dot/html/pedestrians/openstreets.shtml"]]'></div></div>
    </div>
    <div class="stage-panel" data-panel="budget">
      <div class="budget">
        <div class="bg-head"><span class="bg-num">$6.4M</span><span class="bg-lab">a year for Open Streets, citywide</span></div>
        <div class="bg-grid" id="bg-grid" aria-hidden="true"></div>
        <div class="bg-caps">
          <p class="bg-cap bg-cap-possible"><i></i><b class="bg-n">320</b><span>streets the budget allows at $20K each</span></p>
          <p class="bg-cap bg-cap-today"><i></i><b class="bg-n" data-stat="count">--</b><span>Open Streets this season</span></p>
        </div>
      </div>
    </div>
    <div class="stage-panel" data-panel="perperson">
      <div class="pp" id="pp-chart"></div>
    </div>
    <div class="stage-panel" data-panel="takes">
      <div class="card card-takes takes-card">
        <div class="part-tag">II &middot; The Distribution</div>
        <h2>&hellip; and why it&rsquo;s slow to close</h2>
        <ul class="takes">
          <li style="--td:0ms">
            <b>Staying power</b>
            <span><b>Only 62 of 510 Open Streets ran every year</b> from 2020 to 2024, mostly in Manhattan and Brooklyn.</span>
            <div class="take-note"><span class="take-line"></span><div class="take-note-body"><em>Permanent redesigns</em>Capital rebuilds&mdash;like Queens&rsquo; $89M 34th Ave Paseo Park&mdash;replace daily volunteer barricades with real curbs and plazas.</div></div>
          </li>
          <li style="--td:130ms">
            <b>Income</b>
            <span>Open Streets tend to sit in more <b>affluent areas</b>, while the most economically distressed tracts have few or none.</span>
            <div class="take-note"><span class="take-line"></span><div class="take-note-body"><em>Targeted outer&#8209;borough support</em>City&#8209;funded DOT crews now assist low&#8209;income corridors, and the State Comptroller urged focusing support on outer&#8209;borough sites.</div></div>
          </li>
          <li style="--td:260ms">
            <b>Help is recent</b>
            <span>DOT&rsquo;s Public Space Equity Program has supported partners in low-income neighborhoods since 2023&mdash;helping participation rebound in 2024&mdash;but <b>operators&rsquo; costs still outpace reimbursements</b>.</span>
            <div class="take-note"><span class="take-line"></span><div class="take-note-body"><em>Upfront grants &amp; steady budgets</em>In 2026 the city began paying 40% of grants up front; organizers are pressing for multi&#8209;year funding above the $20K cap.</div></div>
          </li>
        </ul>
        <div class="source">Sources: <a href="https://www.osc.ny.gov/press/releases/2026/01/dinapoli-nycs-open-streets-program-supported-retail-and-restaurant-job-recovery-manhattan-brooklyn" target="_blank" rel="noopener">NY State Comptroller, Jan 29, 2026</a> (staying power; equity program; outer&#8209;borough recommendations; costs vs. reimbursement); <a href="https://www.publichealth.columbia.edu/news/new-york-citys-open-streets-program-during-covid-has-unintended-consequences-noise-complaints" target="_blank" rel="noopener">Columbia Mailman School of Public Health, Feb 2023</a> (income); <a href="https://nyc.streetsblog.org/2025/11/26/gold-standard-open-street-has-two-paths-forward-to-become-true-paseo-park" target="_blank" rel="noopener">Streetsblog NYC, Nov 26, 2025</a> (34th Ave Paseo Park); <a href="https://nyc.streetsblog.org/2026/03/31/non-profit-throws-financial-lifeline-to-open-street-programs-department-of-transportation-new-york-mamdani" target="_blank" rel="noopener">Streetsblog NYC, Mar 31, 2026</a> (40% upfront grants)</div>
      </div>
    </div>
    <div class="stage-panel" data-panel="donut">
      <div class="boro-donut" id="boro-donut"></div>
    </div>
    <div class="stage-panel" data-panel="versus">
      <div class="vs">
        <div class="vs-heads">
          <div class="vs-head">For</div>
          <div class="vs-head">Against</div>
        </div>
        <div class="vs-rows">
          <div class="vs-item vs-row" data-k="safety">
            <div class="vs-row-in">
              <div class="vs-cell"><div class="vs-in">
                <div><b>Fewer injuries:</b> In year one, cyclist injuries fell 17% on Open Streets (vs. +20% citywide); motorist injuries fell 50% (vs. &minus;25%) and pedestrian injuries fell 42% (vs. &minus;38%).</div>
                <div class="vs-inj-wrap" aria-label="Year-one injury change: Open Streets versus citywide">
                  <div class="vs-inj">
                    <div class="vs-inj-key">
                      <span><i class="os"></i>Open Streets</span>
                      <span><i class="cw"></i>Citywide</span>
                    </div>
                    <div class="vs-inj-g">
                      <div class="vs-inj-lab">Cyclists</div>
                      <div class="vs-inj-bars">
                        <div class="vs-inj-line"><span class="vs-inj-b os neg" style="--w:24.29%"><em>&minus;17%</em></span></div>
                        <div class="vs-inj-line"><span class="vs-inj-b cw pos" style="--w:28.57%"><em>+20%</em></span></div>
                      </div>
                    </div>
                    <div class="vs-inj-g">
                      <div class="vs-inj-lab">Motorists</div>
                      <div class="vs-inj-bars">
                        <div class="vs-inj-line"><span class="vs-inj-b os neg" style="--w:71.43%"><em>&minus;50%</em></span></div>
                        <div class="vs-inj-line"><span class="vs-inj-b cw neg" style="--w:35.71%"><em>&minus;25%</em></span></div>
                      </div>
                    </div>
                    <div class="vs-inj-g">
                      <div class="vs-inj-lab">Pedestrians</div>
                      <div class="vs-inj-bars">
                        <div class="vs-inj-line"><span class="vs-inj-b os neg" style="--w:60%"><em>&minus;42%</em></span></div>
                        <div class="vs-inj-line"><span class="vs-inj-b cw neg" style="--w:54.29%"><em>&minus;38%</em></span></div>
                      </div>
                    </div>
                  </div>
                </div>
              </div></div>
              <div class="vs-cell"><div class="vs-in"><b>Disability &amp; emergency access:</b> Some residents said barricades deterred ambulettes, deliveries and emergency vehicles. <q>You can&rsquo;t just shut off the avenue to people that need access to deliveries, who aren&rsquo;t able to move.</q> <cite>&mdash; Kenny Weiss, Jackson Heights resident</cite></div></div>
            </div>
          </div>
          <div class="vs-item vs-row" data-k="local">
            <div class="vs-row-in">
              <div class="vs-cell"><div class="vs-in">
                <div><b>Boost to local business:</b> Restaurant and bar sales on five corridors averaged 19% above pre&#8209;pandemic levels (nearby streets fell 29%), and Open Streets helped recover 67,000+ retail and restaurant jobs, about 79% in Manhattan.</div>
                <div class="vs-inj-wrap" aria-label="Taxable restaurant and bar sales versus pre-pandemic">
                  <div class="vs-inj">
                    <div class="vs-inj-key"><span>Sales before and after COVID</span></div>
                    <div class="vs-inj-g">
                      <div class="vs-inj-lab">Open Streets</div>
                      <div class="vs-inj-bars vs-z60">
                        <div class="vs-inj-line"><span class="vs-inj-b os pos60" style="--w:38%"><em>+19%</em></span></div>
                      </div>
                    </div>
                    <div class="vs-inj-g">
                      <div class="vs-inj-lab">Nearby</div>
                      <div class="vs-inj-bars vs-z60">
                        <div class="vs-inj-line"><span class="vs-inj-b cw neg60" style="--w:58%"><em>&minus;29%</em></span></div>
                      </div>
                    </div>
                  </div>
                </div>
              </div></div>
              <div class="vs-cell"><div class="vs-in"><b>More neighborhood complaints:</b> A Columbia University study linked Open Streets to more 311 street and sidewalk noise complaints; in 2024, complaints about outdoor dining, missing signs and public urination also stood out on Open Streets.</div></div>
            </div>
          </div>
          <div class="vs-item vs-row" data-k="space">
            <div class="vs-row-in">
              <div class="vs-cell"><div class="vs-in"><b>Space for people:</b> Open Streets cover less than 1% of NYC&rsquo;s 6,300 street miles and run on set days and hours, adding nearby room to walk, play and gather.</div></div>
              <div class="vs-cell"><div class="vs-in"><b>Car reliance &amp; parking:</b> In less dense outer&#8209;borough neighborhoods, residents rely more on cars and say closures cut scarce parking and push traffic onto nearby streets.</div></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <main id="story">

    <!-- Chapters are in three parts: the story in chronological order, then the
         numbers and charts, then the controversies. Sources sit behind the (i)
         button on each card. -->

    <section class="step step-hero" data-step="hero">
      <div class="hero">
        <h1>Streets <em>for</em> Us</h1>
        <p class="hero-sub">A close look at NYC&rsquo;s Open Streets.</p>
        <ul class="type-key hero-key" aria-label="What the colors mean">
          <li data-type="full"><i style="background:#EA663F"></i><span><b>Full closure</b>No cars at all</span></li>
          <li data-type="schools"><i style="background:#269913"></i><span><b>School street</b>Closed for kids during school</span></li>
          <li data-type="limited"><i style="background:#01AEF0"></i><span><b>Limited local access</b>Local traffic only, at a crawl</span></li>
        </ul>
        <div class="data-status" id="data-status"></div>
      </div>
      <div class="scroll-cue">Scroll &#x2193;</div>
    </section>

    <!-- ========== Part I: the plan (what the program is) ========== -->

    <section class="step step-left step-center step-text" data-step="p1-plan" data-part="1">
      <div class="card">
        <div class="part-tag">I &middot; The Project</div>
        <h2>What are NYC&rsquo;s Open Streets?</h2>
        <p>Open Streets are streets <b>closed to cars</b>, or <b>limited to local traffic</b>. New York City started the
          program in April 2020, during the COVID-19 pandemic, to give people more room outdoors while social
          distancing. Each one is run by a local partner such as a school, a business district or a community group.</p>
        <div class="source">Sources: <a href="https://www.nyc.gov/html/dot/html/pedestrians/openstreets.shtml" target="_blank" rel="noopener">NYC DOT, Open Streets</a>; <a href="https://www.nyc.gov/html/dot/html/pedestrians/openstreets.shtml" target="_blank" rel="noopener">NYC DOT Open Streets map, 2026 season</a> (<a href="https://services.arcgis.com/wmZOI9vyUBq1zTZx/arcgis/rest/services/Open_Streets_Program/FeatureServer/0" target="_blank" rel="noopener">data layer</a>; miles calculated from segment lengths). Photos: Mingxuan Shen and Wikimedia Commons.</div>
      </div>
    </section>

    <section class="step step-spacer" data-step="p1-types" data-part="1"></section>

    <section class="step step-left step-text" data-step="p1-trend" data-part="1">
      <div class="card">
        <div class="part-tag">I &middot; The Project</div>
        <h2>Miles of Open Streets, by year</h2>
        <p>In April 2020, Mayor Bill de Blasio announced a plan for 100 miles of Open Streets as an
          emergency pandemic measure. At its peak the city listed about <b>83 miles</b>.</p>
        <div class="source">Sources: <a href="https://www.nytimes.com/2022/08/11/nyregion/open-streets-nyc.html" target="_blank" rel="noopener">Winnie Hu, The New York Times, Aug 11, 2022</a>; <a href="https://www.6sqft.com/nycs-open-streets-program-falls-short-of-100-mile-promise-report-says/" target="_blank" rel="noopener">6sqft, &ldquo;NYC&rsquo;s Open Streets program falls short of 100-mile promise&rdquo;</a>. Click a point on the chart to open its source.</div>
      </div>
    </section>

    <section class="step step-left step-text" data-step="p1-today" data-part="1">
      <div class="card">
        <div class="part-tag">I &middot; The Project</div>
        <h2>Here to stay</h2>
        <p>Open Streets began as a temporary pandemic measure, but in May 2021 New York City <b>made the program
          permanent</b>&mdash;a lasting answer to crowded sidewalks, a boost for neighborhood businesses, and a way
          to give street space back to people.</p>
        <p>It runs at a smaller scale than its 2020 peak, but it has <b>grown every year since 2022</b>, from about
          20 miles to <b><span data-stat="miles">--</span> miles</b> this season.</p>
        <p>If you want to bring Open Streets to your neighborhood, you can apply through the
          <a class="inline-link" href="https://www.nyc.gov/html/dot/html/pedestrians/openstreets.shtml" target="_blank" rel="noopener"><b>NYC DOT Open Streets portal</b></a>.</p>
        <div class="source">Sources: <a href="https://abc7ny.com/post/open-streets-boulevards-streets-restaurants-nyc-dining/10620018/" target="_blank" rel="noopener">ABC7 New York, May 12, 2021</a> (made permanent; crowded sidewalks); <a href="https://www.osc.ny.gov/press/releases/2026/01/dinapoli-nycs-open-streets-program-supported-retail-and-restaurant-job-recovery-manhattan-brooklyn" target="_blank" rel="noopener">NY State Comptroller, Jan 29, 2026</a> (business recovery); <a href="https://transalt.org/open-streets-forever-nyc" target="_blank" rel="noopener">Transportation Alternatives, &ldquo;Open Streets Forever,&rdquo; 2021</a> (reclaiming streets; 2021 audit); <a href="https://nyc.streetsblog.org/2025/04/27/open-streets-are-shrinking-thanks-to-lukewarm-city-support-lander" target="_blank" rel="noopener">Streetsblog NYC, Apr 27, 2025</a> (funding, volunteers); <a href="https://www.nyc.gov/html/dot/html/pedestrians/openstreets.shtml" target="_blank" rel="noopener">NYC DOT Open Streets map, 2026 season</a> (<a href="https://services.arcgis.com/wmZOI9vyUBq1zTZx/arcgis/rest/services/Open_Streets_Program/FeatureServer/0" target="_blank" rel="noopener">data layer</a>; miles calculated from segment lengths)</div>
      </div>
    </section>

    <section class="step step-left step-text" data-step="p1-pays" data-part="1">
      <div class="card">
        <div class="part-tag">I &middot; The Project</div>
        <h2>Funding the Future of Open Streets</h2>
        <p>Mayor Mamdani&rsquo;s budget sets aside <b>$6.4 million a year</b> for Open Streets through fiscal year 2030.
          Each street is run by a local partner, and city grants to partners are capped at <b>$20,000</b> a year per street.</p>
        <div class="source">Sources: <a href="https://nyc.streetsblog.org/2026/06/15/mamdani-adds-funding-for-open-streets-as-organizers-press-for-more" target="_blank" rel="noopener">Streetsblog NYC, Jun 15, 2026</a>; <a href="https://nyc.streetsblog.org/2026/03/31/non-profit-throws-financial-lifeline-to-open-street-programs-department-of-transportation-new-york-mamdani" target="_blank" rel="noopener">Streetsblog NYC, Mar 31, 2026</a></div>
      </div>
    </section>

    <!-- ========== Part II: who got the streets (donut stays on stage) ========== -->

    <section class="step step-left step-center step-text" data-step="p2-intro" data-part="2">
      <div class="card">
        <div class="part-tag">II &middot; The Distribution</div>
        <h2>Who got the streets</h2>
        <p>Reliance on local partners and capped grants has also shaped where Open Streets take root. Looking at
          <b>total mileage</b> across the five boroughs shows which parts of the city are getting the most pedestrian
          space&mdash;and which are being left behind.</p>
      </div>
    </section>

    <section class="step step-left step-text" data-step="p2-bronx" data-part="2">
      <div class="card">
        <div class="part-tag">II &middot; The Distribution</div>
        <h2>In 2021, the Bronx had the fewest Open Street miles</h2>
        <p>Early in the program, the Bronx accounted for just 2.2% of New York City&rsquo;s active Open
          Streets mileage, despite making up 16.7% of the city&rsquo;s population and 14% of its land area. Even among
          the Bronx streets on the city&rsquo;s 2021 list, 84% were not actually operating when volunteer
          surveyors checked them.</p>
        <div class="source">Sources: <a href="https://transalt.org/open-streets-forever-nyc" target="_blank" rel="noopener">Transportation Alternatives, &ldquo;Open Streets Forever,&rdquo; 2021</a>; population: <a href="https://www.nyc.gov/site/planning/planning-level/nyc-population/2020-census.page" target="_blank" rel="noopener">2020 U.S. Census, via NYC Planning</a>; land area: U.S. Census figures via <a href="https://en.wikipedia.org/wiki/The_Bronx" target="_blank" rel="noopener">Wikipedia: The Bronx</a> (42.2 sq mi) and <a href="https://en.wikipedia.org/wiki/New_York_City" target="_blank" rel="noopener">New York City</a> (300.5 sq mi)</div>
      </div>
    </section>

    <section class="step step-left step-text" data-step="p2-per-person" data-part="2">
      <div class="card">
        <div class="part-tag">II &middot; The Distribution</div>
        <h2>and Manhattan had the most</h2>
        <p>Manhattan sat at the opposite end of the spectrum. In Transportation Alternatives&rsquo; 2021 audit, it
          accounted for 33.7% of all active Open Street mileage&mdash;more than 13 times as many active miles
          per resident as the Bronx.</p>
        <div class="source">Sources: <a href="https://transalt.org/open-streets-forever-nyc" target="_blank" rel="noopener">Transportation Alternatives, &ldquo;Open Streets Forever,&rdquo; 2021</a> (active miles: Manhattan 8.06, Bronx 0.53); population: <a href="https://www.nyc.gov/site/planning/planning-level/nyc-population/2020-census.page" target="_blank" rel="noopener">2020 U.S. Census, via NYC Planning</a> (Manhattan 1,694,251; Bronx 1,472,654). Per resident: 0.48 vs. 0.036 miles per 100,000 residents, about 13.2&times;.</div>
      </div>
    </section>

    <section class="step step-left step-text" data-step="p2-top" data-part="2">
      <div class="card">
        <div class="part-tag">II &middot; The Distribution</div>
        <h2>This year, <span data-stat="top-mi-borough">--</span> has the most miles</h2>
        <p><span data-stat="top-mi-borough">--</span> grew from <span data-stat="top-mi-2021">--</span> miles in 2021 to
          <span data-stat="top-mi">--</span> this season.</p>
        <div class="source">Sources: <a href="https://transalt.org/open-streets-forever-nyc" target="_blank" rel="noopener">Transportation Alternatives, &ldquo;Open Streets Forever,&rdquo; 2021</a> (2021 miles); <a href="https://www.nyc.gov/html/dot/html/pedestrians/openstreets.shtml" target="_blank" rel="noopener">NYC DOT Open Streets map, 2026 season</a> (<a href="https://services.arcgis.com/wmZOI9vyUBq1zTZx/arcgis/rest/services/Open_Streets_Program/FeatureServer/0" target="_blank" rel="noopener">data layer</a>; miles calculated from segment lengths)</div>
      </div>
    </section>

    <section class="step step-left step-text" data-step="p2-today" data-part="2">
      <div class="card">
        <div class="part-tag">II &middot; The Distribution</div>
        <h2>while <span data-stat="low-mi-borough">--</span> has the least</h2>
        <p>This season <span data-stat="low-mi-borough">--</span> has the fewest: <span data-stat="low-mi">--</span> of
          <span data-stat="miles">--</span> miles (<span data-stat="low-mi-share">--</span>%).</p>
        <div class="source">Sources: <a href="https://transalt.org/open-streets-forever-nyc" target="_blank" rel="noopener">Transportation Alternatives, &ldquo;Open Streets Forever,&rdquo; 2021</a> (2021 active miles by borough); <a href="https://www.nyc.gov/html/dot/html/pedestrians/openstreets.shtml" target="_blank" rel="noopener">NYC DOT Open Streets map, 2026 season</a> (<a href="https://services.arcgis.com/wmZOI9vyUBq1zTZx/arcgis/rest/services/Open_Streets_Program/FeatureServer/0" target="_blank" rel="noopener">data layer</a>; miles calculated from segment lengths)</div>
      </div>
    </section>

    <section class="step step-left step-text" data-step="p2-perperson" data-part="2">
      <div class="card">
        <div class="part-tag">II &middot; The Distribution</div>
        <h2>Open Street space per resident</h2>
        <p>This season <span data-stat="pp-top-boro">Manhattan</span> has
          <span data-stat="pp-ratio">--</span>&times; as much <b>Open Street space per person</b> as
          <span data-stat="pp-low-boro">the Bronx</span> (<span data-stat="pp-top-ft">--</span> vs.
          <span data-stat="pp-low-ft">--</span> ft per 1,000 residents).</p>
        <div class="source">Sources: <a href="https://www.nyc.gov/html/dot/html/pedestrians/openstreets.shtml" target="_blank" rel="noopener">NYC DOT Open Streets map, 2026 season</a> (<a href="https://services.arcgis.com/wmZOI9vyUBq1zTZx/arcgis/rest/services/Open_Streets_Program/FeatureServer/0" target="_blank" rel="noopener">data layer</a>; miles calculated from segment lengths); population: <a href="https://www.nyc.gov/site/planning/planning-level/nyc-population/2020-census.page" target="_blank" rel="noopener">2020 U.S. Census, via NYC Planning</a></div>
      </div>
    </section>

    <section class="step step-left step-text" data-step="p2-why" data-part="2">
      <div class="card">
        <div class="part-tag">II &middot; The Distribution</div>
        <h2>Why the gap persists</h2>
        <p>Business groups run <b><span data-stat="pp-top-biz">--</span>%</b> of <span data-stat="pp-top-boro">Manhattan</span>&rsquo;s
          Open Street space; in <span data-stat="pp-low-boro">the Bronx</span>, they run <b><span data-stat="pp-low-biz">none</span></b>.
          City funding sits at $6.4M a year against a $48M three-year ask. With grants capped at $20,000 and costs
          outpacing DOT reimbursements, the streets that last tend to be run by groups that can raise the rest.</p>
        <p>Business improvement districts (BIDs) and merchant groups have paid staff and dedicated budgets, while
          grassroots sites depend on volunteers. As organizer Alex Morano put it, volunteer work&mdash;not city
          money&mdash;keeps the streets running.</p>
        <div class="source">Sources: <a href="https://www.nyc.gov/html/dot/html/pedestrians/openstreets.shtml" target="_blank" rel="noopener">NYC DOT Open Streets map, 2026 season</a> (<a href="https://services.arcgis.com/wmZOI9vyUBq1zTZx/arcgis/rest/services/Open_Streets_Program/FeatureServer/0" target="_blank" rel="noopener">data layer</a>; miles calculated from segment lengths); population: <a href="https://www.nyc.gov/site/planning/planning-level/nyc-population/2020-census.page" target="_blank" rel="noopener">2020 U.S. Census, via NYC Planning</a>. Business groups are identified from operator names in the DOT data (improvement districts, merchant associations, partnerships and similar). <a href="https://nyc.streetsblog.org/2026/06/15/mamdani-adds-funding-for-open-streets-as-organizers-press-for-more" target="_blank" rel="noopener">Streetsblog NYC, Jun 15, 2026</a> (budget, organizers&rsquo; request, quote); <a href="https://nyc.streetsblog.org/2021/11/29/analysis-business-improvement-districts-not-the-city-lead-on-people-centered-streets" target="_blank" rel="noopener">Streetsblog NYC, Nov 29, 2021</a> (business district staffing); <a href="https://nyc.streetsblog.org/2025/04/27/open-streets-are-shrinking-thanks-to-lukewarm-city-support-lander" target="_blank" rel="noopener">Streetsblog NYC, Apr 27, 2025</a> (largely volunteer-run); <a href="https://www.osc.ny.gov/press/releases/2026/01/dinapoli-nycs-open-streets-program-supported-retail-and-restaurant-job-recovery-manhattan-brooklyn" target="_blank" rel="noopener">NY State Comptroller, Jan 29, 2026</a> (costs vs. reimbursement)</div>
      </div>
    </section>

    <section class="step step-spacer" data-step="p2-why-2" data-part="2"></section>
    <section class="step step-spacer" data-step="p2-fix" data-part="2"></section>

    <!-- ========== Part III: supporters vs. opponents (versus board stays on stage) ========== -->

    <section class="step step-left step-center step-text" data-step="p3-intro" data-part="3">
      <div class="card">
        <div class="part-tag">III &middot; The Opinions</div>
        <h2>Where New Yorkers disagree</h2>
        <p>Permanent designs and upfront funding are starting to narrow the gap&mdash;but even where Open Streets
          thrive, neighbors still weigh the daily trade&#8209;offs: <b>safety</b>, <b>local business</b> and
          <b>public space</b> against <b>access</b>, <b>noise</b> and <b>car reliance</b>.</p>
      </div>
    </section>

    <section class="step step-left step-text" data-step="p3-safety" data-part="3">
      <div class="card">
        <div class="part-tag">III &middot; The Opinions</div>
        <h2>Safer streets vs. harder access</h2>
        <p>Closing blocks to cars can reduce crashes, but barricades also change how people reach their front door.
          On corridors like 34th Avenue in Queens, some older adults and residents with disabilities said barriers
          complicated paratransit and delivery access.</p>
        <div class="source">Sources: <a href="https://transalt.org/open-streets-forever-nyc" target="_blank" rel="noopener">Transportation Alternatives, &ldquo;Open Streets Forever,&rdquo; 2021</a>; <a href="https://queenseagle.com/all/2021/10/26/critics-say-34th-ave-open-street-blocks-off-disabled-and-elderly" target="_blank" rel="noopener">Queens Eagle, Oct 26, 2021</a></div>
      </div>
    </section>

    <section class="step step-left step-text" data-step="p3-local" data-part="3">
      <div class="card">
        <div class="part-tag">III &middot; The Opinions</div>
        <h2>More customers vs. more noise</h2>
        <p>Foot traffic and outdoor dining have helped restaurants and storefronts bounce back, but busier blocks
          also bring noise and street&#8209;management complaints.</p>
        <div class="source">Sources: <a href="https://www.nyc.gov/html/dot/downloads/pdf/streets-for-recovery.pdf" target="_blank" rel="noopener">NYC DOT, &ldquo;Streets for Recovery,&rdquo; Oct 2022</a> (<a href="https://www.citylandnyc.org/streets-for-recovery-report-details-success-of-outdoor-dining-on-open-streets/" target="_blank" rel="noopener">CityLand</a>, <a href="https://www.restaurantdive.com/news/nyc-restaurants-with-outdoor-dining-recovered-sales-faster-open-streets/634925/" target="_blank" rel="noopener">Restaurant Dive</a>); <a href="https://www.publichealth.columbia.edu/news/new-york-citys-open-streets-program-during-covid-has-unintended-consequences-noise-complaints" target="_blank" rel="noopener">Columbia Mailman School of Public Health, Feb 2023</a>; <a href="https://www.osc.ny.gov/press/releases/2026/01/dinapoli-nycs-open-streets-program-supported-retail-and-restaurant-job-recovery-manhattan-brooklyn" target="_blank" rel="noopener">NY State Comptroller, Jan 29, 2026</a> (jobs, 311 complaints)</div>
      </div>
    </section>

    <section class="step step-left step-text" data-step="p3-space" data-part="3">
      <div class="card">
        <div class="part-tag">III &middot; The Opinions</div>
        <h2>Public space vs. car reliance</h2>
        <p>Advocates see Open Streets as a small slice of roadway repurposed into neighborhood space. In
          car&#8209;dependent outer&#8209;borough areas, neighbors worry about scarce parking and spillover traffic.</p>
        <div class="source">Sources: <a href="https://transalt.org/open-streets-forever-nyc" target="_blank" rel="noopener">Transportation Alternatives, &ldquo;Open Streets Forever,&rdquo; 2021</a>; <a href="https://www.vitalcitynyc.org/why-walkability-matters/" target="_blank" rel="noopener">Vital City, &ldquo;Why Walkability Matters,&rdquo; Mar 2023</a></div>
      </div>
    </section>

    <section class="step step-left step-center step-text" data-step="p3-close" data-part="3">
      <div class="card">
        <div class="part-tag">III &middot; The Opinions</div>
        <h2>Still, more New Yorkers want them</h2>
        <p>Even with real trade&#8209;offs&mdash;and a program still working out permanent designs and steadier
          funding&mdash;a Siena College poll found <b>63% of NYC voters</b> support turning streets over to people.
          What keeps them going isn&rsquo;t consensus on paper, but neighbors who show up week after week.</p>
        <div class="source">Sources: <a href="https://transalt.org/open-streets-forever-nyc" target="_blank" rel="noopener">Siena College poll, cited in Transportation Alternatives, &ldquo;Open Streets Forever,&rdquo; 2021</a></div>
      </div>
    </section>

    <!-- ========== Finale ========== -->

    <!-- Bridge into the map: the pile is framed, the map loads quietly behind it -->
    <section class="step step-left step-center step-text" data-step="gather">
      <div class="card">
        <h2><span data-stat="count">--</span> streets,<br>each one kept open<br>by somebody.</h2>
      </div>
      <div class="bridge-hint">Scroll to put them back where they belong &#x2193;</div>
    </section>

    <section class="step step-map" data-step="map">
      <div class="card card-map">
        <div class="kicker">Find one near you</div>
        <h2>Every line, back where it belongs</h2>
        <div class="legend">
          <span><i style="background:#EA663F"></i>Full Closure</span>
          <span><i style="background:#269913"></i>Schools</span>
          <span><i style="background:#01AEF0"></i>Limited Local Access</span>
        </div>
        <button class="btn" id="btn-dice" title="Random 30-minute Open Streets walk">&#x1F3B2; Roll a walk</button>
        <p class="cta-lead">None near you? Organizations can apply to NYC DOT to run one.</p>
        <a class="cta" href="https://www.nyc.gov/html/dot/html/pedestrians/openstreets.shtml" target="_blank" rel="noopener">Apply to run an Open Street<span aria-hidden="true">&rarr;</span></a>
        <div class="source">Streets: <a href="https://www.nyc.gov/html/dot/html/pedestrians/openstreets.shtml" target="_blank" rel="noopener">NYC DOT Open Streets map</a> (live) &middot; Base map: Google Maps &middot; Walking routes: OpenStreetMap routing (routing.openstreetmap.de) &middot; Photos: Mingxuan Shen and Wikimedia Commons</div>
      </div>
    </section>

  </main>

  <!-- Map navigation toast (auto-fades out like fullscreen hint) -->
  <div id="map-toast" role="status" aria-live="polite">
    <div class="mt-row"><span class="mt-keys"><kbd>Drag</kbd></span><span>Pan the map</span></div>
    <div class="mt-row"><span class="mt-keys"><kbd>Pinch</kbd> <em>or</em> <kbd>&#x2318;</kbd><kbd>Ctrl</kbd> + <kbd>Scroll</kbd></span><span>Zoom in &amp; out</span></div>
    <div class="mt-row"><span class="mt-keys"><kbd>Click</kbd></span><span>Inspect a street</span></div>
    <div class="mt-row"><span class="mt-keys"><kbd>Scroll &#x2191;</kbd></span><span>Return to story</span></div>
  </div>
  <button id="map-help-btn" type="button" title="Map controls" aria-label="Map controls">?</button>

  <!-- P1 Hover Tooltip -->
  <div id="hover-tooltip">
    <div class="tt-org" id="tt-org"></div>
    <div class="tt-loc"><span>&#x1F4CD;</span><span id="tt-loc"></span></div>
  </div>

  <!-- P2 Single-Click Frosted Glass Info Card -->
  <div id="info-card">
    <div class="card-photo-wrap" id="card-photo-wrap">
      <div class="card-photo-frame">
        <img id="card-img" src="" alt="" />
        <iframe id="card-sv" title="Google Street View" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe>
        <div class="card-photo-credit" id="card-photo-credit"></div>
      </div>
      <div class="photo-bar" id="photo-bar">
        <button class="photo-nav photo-prev" id="photo-prev" type="button" aria-label="Previous photo">&lsaquo;</button>
        <span class="photo-count" id="photo-count"></span>
        <button class="photo-nav photo-next" id="photo-next" type="button" aria-label="Next photo">&rsaquo;</button>
      </div>
    </div>
    <div class="card-org" id="card-org"></div>
    <div class="card-row">
      <span>&#x1F4CD;</span>
      <span id="card-loc"></span>
    </div>
    <div class="card-row">
      <span>&#x1F570;&#xFE0F;</span>
      <span id="card-time"></span>
    </div>
    <div class="card-desc" id="card-desc"></div>
    <div class="card-link-row">
      <span>&#x1F517;</span>
      <a id="card-link" href="https://www.nyc.gov/html/dot/html/pedestrians/openstreets.shtml" target="_blank" rel="noopener noreferrer"></a>
    </div>
  </div>

  <div id="route-panel" aria-live="polite">
    <div class="route-head">
      <div class="route-title">&#x1F3B2; Random 30-min walk</div>
      <button class="route-close" id="route-close" title="Close">&times;</button>
    </div>
    <div class="route-summary" id="route-summary"></div>
    <ol class="route-stops" id="route-stops"></ol>
    <a class="cta route-gmaps" id="route-gmaps" href="#" target="_blank" rel="noopener noreferrer">Open in Google Maps<span aria-hidden="true">&rarr;</span></a>
    <div class="route-foot" id="route-foot"></div>
  </div>

  <canvas id="canvas"></canvas>
  <script src="data.js"></script>
  <script src="street_photos.js"></script>
  <script src="sketch.js"></script>
  <script src="route.js"></script>
  <script src="story.js"></script>
  <!-- photos hidden for now (2026-12-15); restore by uncommenting:
 -->
  <script src="formation.js"></script>
  <script src="ambience.js"></script>
</body>
</html>
