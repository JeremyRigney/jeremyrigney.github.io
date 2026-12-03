/*
 * jeremy.ie/aurora — NOAA's numbered active regions, for the Sun view.
 *
 * NOAA SWPC and the USAF issue the Solar Region Summary (SRS_URL) once a day at 00:30
 * UT: each numbered region with sunspots (Section I: its place, area in millionths of
 * the hemisphere, McIntosh class and magnetic class), each with plage but no spots
 * (Section IA: its place alone), and those due back round the east limb (Section II,
 * left out here). The places are heliographic (Stonyhurst: latitude, and longitude
 * from the central meridian, west positive), valid at the "DD/2400Z" of Section I's
 * header, which is 00:00 UT the next day. The epoch is taken only from there, with
 * its month and year from the issue line; never from the issue date alone.
 *
 * aurora-sun-view.js marks them on the disc at the time shown. Each is turned by the
 * Sun's differential rotation from the epoch (Howard et al. 1990, sidereal, the rate
 * sunpy's propagate_with_solar_surface uses by default), in a frame fixed to the
 * stars, and seen again from where the Earth is then. A summary more than STALE before
 * the time shown is not used.
 *
 * NOAA's solar_regions.json (PROB_URL) carries each region's flare chances, joined
 * here by number. Its places are a day on from the SRS's and east-positive: they are
 * not read.
 *
 * Nothing is fetched until want() is first called, which aurora-sun-view.js does as
 * the camera heads up from the system view; then both are read again every hour. A
 * failure is only logged: the marks go, or stay as last loaded. No DOM until then, so
 * the parsing and the geometry can be tested alone (tests/aurora/regions.test.js).
 */
(function () {
  'use strict';

  var Geo = window.AuroraGeo;
  if (!Geo) { return; }

  var DEG = Geo.DEG;
  var MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
  var SRS_URL = 'https://services.swpc.noaa.gov/text/srs.txt';
  var PROB_URL = 'https://services.swpc.noaa.gov/json/solar_regions.json';
  var REFRESH = HOUR;
  var STALE = 48 * HOUR; // the epoch this long before the time shown: no marks
  var M_ACCENT = 20; // percent: an M-class flare chance at least this is marked
  // Howard et al. (1990), sidereal: A + B sin^2(lat) + C sin^4(lat), microradians a second.
  var HOWARD = [2.894, -0.428, -0.370];
  // The solar equator against the ecliptic of date: its inclination, and its ascending
  // node at J2000 and how fast it moves, degrees and degrees a year (Meeus, ch. 29).
  var INCLINATION = 7.25, NODE = 75.76, NODE_RATE = 0.01397;
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var GREEK = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ' };
  var ROW = /^\d{4}\s+[NS]\d{2}[EW]\d{2}\b/;

  /* ---------- The summary ---------- */

  // "N10W34" as { lat: 10, lonW: 34 }: south and east negative.
  function location(s) {
    var m = /^([NS])(\d{2})([EW])(\d{2})$/.exec(s || '');
    if (!m) { return null; }
    return { lat: (m[1] === 'S' ? -1 : 1) * +m[2], lonW: (m[3] === 'E' ? -1 : 1) * +m[4] };
  }

  // "Beta-Gamma-Delta" as "βγδ".
  function greek(mag) {
    return String(mag || '').split('-').map(function (w) { return GREEK[w.toLowerCase()] || ''; }).join('');
  }

  // 00:00 UT the day after "DD/2400Z", in the issue's month, or the one before it if DD
  // is later in the month than the issue (the 30th or 31st, issued on the 1st).
  function epochFrom(year, month0, issueDay, validDay) {
    return Date.UTC(year, month0 - (validDay > issueDay ? 1 : 0), validDay + 1);
  }

  function int(s) {
    var v = parseInt(s, 10);
    return isFinite(v) ? v : null;
  }

  /*
   * The summary's text as { issued, epoch, regions, plages } (times in ms, epoch null
   * if Section I gives no valid day). Rows are read by whitespace, not by column, and
   * any that isn't a region's ("None", headers, the malformed) is passed over.
   */
  function parse(text) {
    var out = { issued: null, epoch: null, regions: [], plages: [] };
    var issue = null, validDay = null, section = '';
    String(text || '').split(/\r?\n/).forEach(function (raw) {
      var line = raw.trim();
      var m = /^:Issued:\s+(\d{4})\s+([A-Za-z]{3})\s+(\d{1,2})\s+(\d{2})(\d{2})\s+UTC/i.exec(line);
      if (m) {
        var mon = MONTHS.indexOf(m[2].charAt(0).toUpperCase() + m[2].slice(1).toLowerCase());
        if (mon >= 0) { issue = { y: +m[1], m0: mon, d: +m[3], h: +m[4], min: +m[5] }; }
        return;
      }
      if (/^II\./.test(line)) { section = 'II'; return; }
      if (/^IA\./.test(line)) { section = 'IA'; return; }
      if (/^I\./.test(line)) {
        section = 'I';
        var v = /Valid at\s+(\d{1,2})\/2400Z/i.exec(line);
        validDay = v && +v[1] >= 1 && +v[1] <= 31 ? +v[1] : null;
        return;
      }
      if ((section !== 'I' && section !== 'IA') || !ROW.test(line)) { return; }
      var f = line.split(/\s+/), at = location(f[1]);
      if (!at) { return; }
      if (section === 'I') {
        out.regions.push({ num: +f[0], lat: at.lat, lonW: at.lonW, lo: int(f[2]), area: int(f[3]), z: f[4] || '',
          extent: int(f[5]), spots: int(f[6]), mag: f[7] || '', cls: greek(f[7]), delta: /delta/i.test(f[7] || ''), plage: false });
      } else {
        out.plages.push({ num: +f[0], lat: at.lat, lonW: at.lonW, lo: int(f[2]), plage: true });
      }
    });
    if (issue) {
      out.issued = Date.UTC(issue.y, issue.m0, issue.d, issue.h, issue.min);
      if (validDay !== null) {
        out.epoch = epochFrom(issue.y, issue.m0, issue.d, validDay);
        // A day that can't be this issue's: none, rather than a guess.
        if (out.epoch > out.issued + DAY || out.epoch < out.issued - 4 * DAY) { out.epoch = null; }
      }
    }
    return out;
  }

  // "00:00 UT 30 Nov": the epoch as NOAA states it, in UT.
  function epochText(ms) {
    var d = new Date(ms);
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    return pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ' UT ' + d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()];
  }

  /* ---------- Flare chances ---------- */

  function pct(v) {
    return typeof v === 'number' && isFinite(v) ? v : null;
  }

  // NOAA's JSON as { number: { c, m, x } } (percent), from each region's latest day.
  function joinProbabilities(body) {
    var out = {}, day = {};
    (Array.isArray(body) ? body : []).forEach(function (e) {
      if (!e || typeof e.region !== 'number') { return; }
      var d = String(e.observed_date || '');
      if (day[e.region] !== undefined && d < day[e.region]) { return; }
      day[e.region] = d;
      out[e.region] = { c: pct(e.c_flare_probability), m: pct(e.m_flare_probability), x: pct(e.x_flare_probability) };
    });
    return out;
  }

  // Marked in the accent: a delta group, or an M-class flare chance of M_ACCENT or more.
  function accent(r, probs) {
    var p = probs && probs[r.num];
    return !!(r.delta || (p && p.m !== null && p.m >= M_ACCENT));
  }

  /* ---------- Where they are ---------- */

  // Days from the epoch to t; negative before it.
  function days(epoch, t) {
    return (t - epoch) / DAY;
  }

  // The sidereal rotation rate at a latitude, degrees a day.
  function rate(latDeg) {
    var s = Math.sin(latDeg * DEG);
    s *= s;
    return (HOWARD[0] + HOWARD[1] * s + HOWARD[2] * s * s) * 0.0864 / DEG;
  }

  // The Sun's ecliptic longitude, degrees: the Astronomical Almanac's low-precision
  // formula, to a hundredth of a degree this century.
  function sunLongitude(t) {
    var n = Geo.j2000(new Date(t));
    var g = (357.528 + 0.9856003 * n) * DEG;
    return 280.460 + 0.9856474 * n + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g);
  }

  /*
   * The Sun's heliographic axes at t, in the ecliptic of date (x to the vernal equinox,
   * z north), with the Earth's direction from the Sun: k the rotation axis, x toward
   * the Earth's central meridian, y west (the way the Sun turns, to the right of its
   * disc from the Earth), e toward the Earth.
   */
  function axes(t) {
    var years = Geo.j2000(new Date(t)) / 365.25;
    var inc = INCLINATION * DEG, node = (NODE + NODE_RATE * years) * DEG;
    var k = [Math.sin(inc) * Math.sin(node), -Math.sin(inc) * Math.cos(node), Math.cos(inc)];
    var le = (sunLongitude(t) + 180) * DEG;
    var e = [Math.cos(le), Math.sin(le), 0];
    var y = Geo.normalize(Geo.cross(k, e));
    return { k: k, x: Geo.cross(y, k), y: y, e: e };
  }

  // The Earth's heliographic latitude, degrees: how far the Sun's north is tipped toward us.
  function b0(t) {
    var a = axes(t);
    return Math.asin(Geo.dot(a.e, a.k)) / DEG;
  }

  // v turned by angle (radians) about the unit axis k.
  function turn(v, k, angle) {
    var c = Math.cos(angle), s = Math.sin(angle), kv = Geo.cross(k, v), d = Geo.dot(k, v) * (1 - c);
    return [v[0] * c + kv[0] * s + k[0] * d, v[1] * c + kv[1] * s + k[1] * d, v[2] * c + kv[2] * s + k[2] * d];
  }

  // A place at the epoch (axes a) dt days on (axes b): see place().
  // A place at the epoch (axes a), turned dt days on: a unit vector in the ecliptic.
  function turned(a, lat, lonW, dt) {
    var la = lat * DEG, lo = lonW * DEG, cl = Math.cos(la);
    var cx = cl * Math.cos(lo), cy = cl * Math.sin(lo), cz = Math.sin(la);
    var v = [0, 1, 2].map(function (i) { return cx * a.x[i] + cy * a.y[i] + cz * a.k[i]; });
    return turn(v, a.k, rate(lat) * dt * DEG);
  }

  // That vector as seen from the Earth at the time of axes b: see place().
  function seen(v, b) {
    var north = Geo.cross(b.e, b.y);
    return [Geo.dot(v, b.e), Geo.dot(v, b.y), Geo.dot(v, north)];
  }

  // Its Stonyhurst longitude then, degrees west of the central meridian.
  function lonWOf(v, b) {
    return Math.atan2(Geo.dot(v, b.y), Geo.dot(v, b.x)) / DEG;
  }

  function placeWith(a, b, lat, lonW, dt) {
    return seen(turned(a, lat, lonW, dt), b);
  }

  /*
   * Where a region at (lat, lonW) at the epoch is at t, seen from the Earth: a unit
   * vector, x toward the Earth, y solar west, z solar north as projected on the sky.
   * Times the Sun's radius in arcsec, y and z are helioprojective Tx and Ty (seen
   * from far off, which the Earth is to within half a percent); x > 0 on the near side.
   */
  function place(lat, lonW, epoch, t) {
    return placeWith(axes(epoch), axes(t), lat, lonW, days(epoch, t));
  }

  // Whether a summary with this epoch is to be marked at t.
  function shown(epoch, t) {
    return epoch !== null && epoch !== undefined && t - epoch <= STALE;
  }

  // A summary's regions and plages at t, each { region, p, now, accent }, now being its
  // Stonyhurst place then ({ lat, lonW }); none if it is not to be shown then.
  function positions(srs, probs, t) {
    if (!srs || !shown(srs.epoch, t)) { return []; }
    var a = axes(srs.epoch), b = axes(t), dt = days(srs.epoch, t);
    return srs.regions.concat(srs.plages).map(function (r) {
      var v = turned(a, r.lat, r.lonW, dt);
      return { region: r, p: seen(v, b), now: { lat: r.lat, lonW: lonWOf(v, b) }, accent: accent(r, probs) };
    });
  }

  /* ---------- What a hover says ---------- */

  var EARTH_RATE = 0.9856; // degrees a day: the Earth round the Sun, which the Sun's turn is seen less
  var MSH_EARTHS = 0.005962; // a millionth of the Sun's hemisphere (3.04 million km2), in Earth's surfaces

  // Days until a place turns off the west limb, as seen from the Earth.
  function limbDays(lat, lonW) {
    return (90 - lonW) / (rate(lat) - EARTH_RATE);
  }

  // An area in millionths of the hemisphere against the Earth's surface, roughly; none
  // for the small.
  function earthShare(area) {
    var f = (area || 0) * MSH_EARTHS;
    if (f >= 1.5) { return ' (≈ ' + Math.round(f) + '× Earth’s surface)'; }
    if (f >= 0.75) { return ' (≈ Earth’s surface)'; }
    if (f >= 0.375) { return ' (≈ half Earth’s surface)'; }
    if (f >= 0.18) { return ' (≈ a quarter of Earth’s surface)'; }
    return '';
  }

  // "N06 W47", as NOAA writes a place, with a space.
  function placeText(lat, lonW) {
    var la = Math.round(lat), lo = Math.round(lonW);
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    return (la < 0 ? 'S' : 'N') + pad(Math.abs(la)) + ' ' + (lo < 0 ? 'E' : 'W') + pad(Math.abs(lo));
  }

  /*
   * A region's lines under its name while hovered: its flare chances (if NOAA's JSON has
   * it), its spots and size, and where it is at the time shown (now, from positions())
   * and how soon it turns out of view.
   */
  function lines(r, probs, now) {
    var out = [], p = probs && probs[r.num];
    if (p && (p.c !== null || p.m !== null || p.x !== null)) {
      var pc = function (v) { return v === null ? '–' : v + '%'; };
      out.push('Flare chance  C ' + pc(p.c) + ' · M ' + pc(p.m) + ' · X ' + pc(p.x));
    }
    if (r.plage) {
      out.push('Plage, no spots');
    } else {
      var parts = [];
      if (r.spots !== null && r.spots !== undefined) { parts.push(r.spots + (r.spots === 1 ? ' spot' : ' spots')); }
      if (r.area) { parts.push(r.area + ' millionths' + earthShare(r.area)); }
      if (parts.length) { out.push(parts.join(' · ')); }
    }
    if (now) {
      var d = limbDays(now.lat, now.lonW);
      out.push(placeText(now.lat, now.lonW) + ' now · off the west limb '
        + (d < 1 ? 'within a day' : 'in ~' + Math.round(d) + (Math.round(d) === 1 ? ' day' : ' days')));
    }
    return out;
  }

  /* ---------- Loading ---------- */

  var state = {
    srs: null, // the last summary read, as parse() gives it
    probs: null, // the last flare chances, as joinProbabilities() gives them
    wanted: false,
    failed: false, // the summary's last read failed
    version: 0 // moves on each new read
  };

  function emit() {
    try { document.dispatchEvent(new CustomEvent('aurora:regions')); } catch (e) { /* old browsers */ }
  }

  function get(url, as, take, failed) {
    fetch(url, { cache: 'no-cache' })
      .then(function (r) {
        if (!r.ok) { throw new Error(url + ' ' + r.status); }
        return r[as]();
      })
      .then(function (body) {
        take(body);
        state.version++;
        emit();
      })
      .catch(function (err) {
        if (failed) { failed(); }
        if (window.console) { console.warn('aurora-regions:', err.message || err); }
      });
  }

  function load() {
    get(SRS_URL, 'text', function (text) {
      var srs = parse(text);
      if (srs.epoch === null) { throw new Error('no epoch in the summary'); }
      state.srs = srs;
      state.failed = false;
    }, function () { state.failed = true; });
    get(PROB_URL, 'json', function (body) { state.probs = joinProbabilities(body); });
  }

  // Called each frame the camera heads for the Sun: the first loads, then every hour.
  function want() {
    if (state.wanted) { return; }
    state.wanted = true;
    load();
    setInterval(function () {
      if (!document.hidden) { load(); }
    }, REFRESH);
  }

  window.AuroraRegions = {
    STALE: STALE,
    M_ACCENT: M_ACCENT,
    state: state,
    parse: parse,
    location: location,
    greek: greek,
    epochFrom: epochFrom,
    epochText: epochText,
    joinProbabilities: joinProbabilities,
    accent: accent,
    days: days,
    rate: rate,
    b0: b0,
    place: place,
    shown: shown,
    positionsOf: positions,
    limbDays: limbDays,
    earthShare: earthShare,
    placeText: placeText,
    lines: lines,
    positions: function (t) { return positions(state.srs, state.probs, t); },
    want: want
  };
})();
