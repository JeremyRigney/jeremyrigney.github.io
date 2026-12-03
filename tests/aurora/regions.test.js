/*
 * aurora-regions.js: NOAA's Solar Region Summary read into regions and an epoch, the
 * regions turned with the Sun to a later time, and their flare chances joined.
 */
var R = window.AuroraRegions;

// The suites share one scope: these names are this file's alone.
function regionsAt(s) { return Date.parse(s); }

// Trimmed from the issue of 30 Nov 2026.
var REGIONS_SRS = [
  ':Product: Solar Region Summary',
  ':Issued: 2026 Nov 30 0030 UTC',
  '# Prepared jointly by the U.S. Dept. of Commerce, NOAA,',
  '# Space Weather Prediction Center and the U.S. Air Force.',
  '#',
  'Joint USAF/NOAA Solar Region Summary',
  'SRS Number 334 Issued at 0030Z on 30 Nov 2026',
  'Report compiled from data received at SWO on 29 Nov',
  'I.  Regions with Sunspots.  Locations Valid at 29/2400Z ',
  'Nmbr Location  Lo  Area  Z   LL   NN Mag Type',
  '4583 N05E05   218  0040 Dro  05   06 Beta',
  '4584 S10E42   181  0090 Cso  08   08 Beta',
  '4585 N10W34   257  0100 Dao  06   08 Beta',
  'IA. H-alpha Plages without Spots.  Locations Valid at 29/2400Z Nov',
  'Nmbr  Location  Lo',
  '4582  N18W20   243',
  'II. Regions Due to Return 30 Nov to 02 Dec',
  'Nmbr Lat    Lo',
  '4580 N15    125',
  ''
].join('\n');

// A summary with its header lines as given, and no rows.
function regionsHeader(issued, valid) {
  return [':Issued: ' + issued, 'I.  Regions with Sunspots.  Locations Valid at ' + valid, 'Nmbr Location  Lo  Area  Z   LL   NN Mag Type', 'None'].join('\n');
}

function regionsByNum(list, n) {
  return list.filter(function (r) { return r.num === n; })[0];
}

test('the 30 Nov issue: its epoch, three regions with spots, one plage, none due back', function () {
  var s = R.parse(REGIONS_SRS);
  eq(s.epoch, regionsAt('2026-11-30T00:00:00Z'), 'epoch');
  eq(s.issued, regionsAt('2026-11-30T00:30:00Z'), 'issued');
  eq(s.regions.length, 3, 'regions with spots');
  eq(s.plages.length, 1, 'plages');
  ok(!regionsByNum(s.regions, 4580) && !regionsByNum(s.plages, 4580), 'section II left out');
});

test('a row is read by whitespace: place, area, classes', function () {
  var s = R.parse(REGIONS_SRS);
  var r = regionsByNum(s.regions, 4585);
  eq([r.lat, r.lonW, r.lo, r.area, r.z, r.extent, r.spots, r.mag], [10, 34, 257, 100, 'Dao', 6, 8, 'Beta']);
  eq(r.cls, 'β');
  ok(!r.delta && !r.plage);
  var e = regionsByNum(s.regions, 4584);
  eq([e.lat, e.lonW], [-10, -42], 'south and east negative');
  var p = s.plages[0];
  eq([p.num, p.lat, p.lonW, p.lo, p.plage], [4582, 18, 20, 243, true], 'the plage');
  eq(p.area, undefined, 'no size');
  eq(p.cls, undefined, 'no class');
});

test('locations, and magnetic classes in Greek', function () {
  eq(R.location('N10W34'), { lat: 10, lonW: 34 });
  eq(R.location('S07E61'), { lat: -7, lonW: -61 });
  eq(R.location('N1OW34'), null);
  eq(R.greek('Beta-Gamma-Delta'), 'βγδ');
  eq(R.greek('Alpha'), 'α');
  eq(R.greek(''), '');
});

test('the epoch rolls over a month and a year', function () {
  eq(R.parse(regionsHeader('2026 Dec 01 0030 UTC', '30/2400Z')).epoch, regionsAt('2026-12-01T00:00:00Z'), '30/2400Z issued 1 Dec');
  eq(R.parse(regionsHeader('2027 Jan 01 0030 UTC', '31/2400Z')).epoch, regionsAt('2027-01-01T00:00:00Z'), '31/2400Z issued 1 Jan');
  eq(R.parse(regionsHeader('2026 Mar 01 0030 UTC', '28/2400Z')).epoch, regionsAt('2026-03-01T00:00:00Z'), '28 Feb, not a leap year');
  eq(R.epochFrom(2026, 10, 30, 29), regionsAt('2026-11-30T00:00:00Z'));
});

test('the epoch is never the issue date alone', function () {
  var s = R.parse([':Issued: 2026 Nov 30 0030 UTC', 'I.  Regions with Sunspots.', '4585 N10W34   257  0100 Dao  06   08 Beta'].join('\n'));
  eq(s.epoch, null, 'no valid day in section I');
  eq(s.regions.length, 1, 'the rows still read');
  eq(R.parse(regionsHeader('2026 Nov 30 0030 UTC', '10/2400Z')).epoch, null, 'a valid day weeks from the issue');
  eq(R.parse('I.  Regions with Sunspots.  Locations Valid at 29/2400Z').epoch, null, 'no issue line');
  eq(R.positionsOf(R.parse(regionsHeader('2026 Nov 30 0030 UTC', '')), null, regionsAt('2026-11-30T12:00:00Z')), [], 'nothing marked');
});

test('"None" sections and a malformed row parse without error', function () {
  var s = R.parse([
    ':Issued: 2026 Nov 30 0030 UTC',
    'I.  Regions with Sunspots.  Locations Valid at 29/2400Z',
    'Nmbr Location  Lo  Area  Z   LL   NN Mag Type',
    'None',
    '45x9 N1OW34   257  0100 Dao  06   08 Beta',
    '4590 N10W3    257  0100 Dao  06   08 Beta',
    '4591 S12W05',
    'IA. H-alpha Plages without Spots.  Locations Valid at 29/2400Z Nov',
    'Nmbr  Location  Lo',
    'None',
    'II. Regions Due to Return 30 Nov to 02 Dec',
    'None'
  ].join('\n'));
  eq(s.epoch, regionsAt('2026-11-30T00:00:00Z'));
  eq(s.regions.map(function (r) { return r.num; }), [4591], 'only the well-formed row, short as it is');
  eq(s.regions[0].area, null);
  eq(s.plages.length, 0);
  eq(R.parse('').regions.length, 0, 'empty');
  eq(R.parse(null).epoch, null, 'nothing');
});

/* Rotated to 21:00 UT on 3 Dec, against sunpy 8.0.1 (propagate_with_solar_surface, then
   Helioprojective from the Earth): (Tx, Ty) in arcsec, the Sun's radius 973.1 arcsec. */
var REGIONS_THEN = regionsAt('2026-12-03T21:00:00Z');
var REGIONS_RSUN = 973.1, REGIONS_TOL = 6;
var REGIONS_SUNPY = [
  [4583, 706.1, 78.6],
  [4584, 156.6, -179.0],
  [4585, 955.5, 168.3],
  [4582, 875.1, 298.2]
];

test('turned with the Sun to 3 Dec 21:00, each within 6 arcsec of sunpy', function () {
  var s = R.parse(REGIONS_SRS);
  REGIONS_SUNPY.forEach(function (want) {
    var r = regionsByNum(s.regions, want[0]) || regionsByNum(s.plages, want[0]);
    var p = R.place(r.lat, r.lonW, s.epoch, REGIONS_THEN);
    near(p[1] * REGIONS_RSUN, want[1], REGIONS_TOL, want[0] + ' Tx');
    near(p[2] * REGIONS_RSUN, want[2], REGIONS_TOL, want[0] + ' Ty');
    near(Math.hypot(p[0], p[1], p[2]), 1, 1e-9, want[0] + ' on the sphere');
  });
});

test('4585 is still on the near side, by the west limb', function () {
  var s = R.parse(REGIONS_SRS), r = regionsByNum(s.regions, 4585);
  var p = R.place(r.lat, r.lonW, s.epoch, REGIONS_THEN);
  ok(p[0] > 0 && p[0] < 0.2, 'near the limb: ' + p[0]);
  ok(p[1] > 0.95, 'west');
});

test('at the epoch a region is where NOAA put it, and it runs west', function () {
  var s = R.parse(REGIONS_SRS), r = regionsByNum(s.regions, 4584);
  var p = R.place(r.lat, r.lonW, s.epoch, s.epoch);
  var b = R.b0(s.epoch) * Math.PI / 180;
  near(p[1], Math.cos(-10 * Math.PI / 180) * Math.sin(-42 * Math.PI / 180), 1e-9, 'Tx at the epoch');
  near(p[2], Math.sin(-10 * Math.PI / 180) * Math.cos(b) - Math.cos(-10 * Math.PI / 180) * Math.cos(-42 * Math.PI / 180) * Math.sin(b), 1e-9, 'Ty at the epoch');
  var before = R.place(r.lat, r.lonW, s.epoch, s.epoch - 86400000);
  ok(before[1] < p[1], 'a day before the epoch it was further east');
});

test('the rotation is slower toward the poles, about 13.2 degrees a day synodic at the equator', function () {
  near(R.rate(0), 14.33, 0.01, 'sidereal at the equator');
  ok(R.rate(30) < R.rate(0) && R.rate(60) < R.rate(30));
  var s = R.parse(REGIONS_SRS);
  var p = R.place(0, 0, s.epoch, s.epoch + 86400000);
  near(Math.atan2(p[1], p[0]) * 180 / Math.PI, 13.3, 0.15, 'a day on, from the central meridian');
});

test('the Sun\'s north tips toward the Earth by up to 7.25 degrees', function () {
  near(R.b0(regionsAt('2026-12-03T21:00:00Z')), 0.56, 0.1, 'early December, near zero');
  near(R.b0(regionsAt('2026-09-07T12:00:00Z')), 7.25, 0.05, 'September, most');
  near(R.b0(regionsAt('2026-03-06T12:00:00Z')), -7.25, 0.05, 'March, least');
});

test('marked up to 48 hours after the epoch, and before it', function () {
  var e = regionsAt('2026-11-30T00:00:00Z'), H = 3600000;
  ok(R.shown(e, e + 47 * H), '+47 h');
  ok(!R.shown(e, e + 49 * H), '+49 h');
  ok(R.shown(e, e - 20 * H), '-20 h');
  ok(!R.shown(null, e), 'no epoch');
  var s = R.parse(REGIONS_SRS);
  eq(R.positionsOf(s, null, e + 47 * H).length, 4, 'regions and plage');
  eq(R.positionsOf(s, null, e + 49 * H).length, 0, 'none');
});

test('the epoch as NOAA states it, in UT', function () {
  eq(R.epochText(regionsAt('2026-11-30T00:00:00Z')), '00:00 UT 30 Nov');
  eq(R.epochText(regionsAt('2027-01-01T00:00:00Z')), '00:00 UT 1 Jan');
});

test('flare chances are joined by number, from each region\'s latest day', function () {
  var probs = R.joinProbabilities([
    { observed_date: '2026-12-02', region: 4583, latitude: 5, longitude: -37, m_flare_probability: 10, c_flare_probability: 50, x_flare_probability: 1 },
    { observed_date: '2026-12-03', region: 4583, latitude: 5, longitude: -50, m_flare_probability: 25, c_flare_probability: 60, x_flare_probability: 5 },
    { observed_date: '2026-12-01', region: 4583, m_flare_probability: 40 },
    { observed_date: '2026-12-03', region: 4584, m_flare_probability: 15, c_flare_probability: null },
    { region: 'x' },
    null
  ]);
  eq(probs[4583], { c: 60, m: 25, x: 5 }, 'the latest day');
  eq(probs[4584], { c: null, m: 15, x: null });
  eq(Object.keys(probs).length, 2);
  eq(R.joinProbabilities(null), {});
});

test('the accent: a delta group, or an M-class chance of 20% or more', function () {
  var probs = { 4583: { c: 60, m: 25, x: 5 }, 4584: { c: 40, m: 15, x: 1 } };
  ok(R.accent({ num: 4590, delta: true }, null), 'delta, no chances');
  ok(R.accent({ num: 4583, delta: false }, probs), 'M 25%');
  ok(!R.accent({ num: 4584, delta: false }, probs), 'Beta, M 15%');
  ok(!R.accent({ num: 4585, delta: false }, probs), 'not in the JSON');
  ok(R.accent({ num: 4584, delta: false }, { 4584: { m: 20 } }), 'M 20% exactly');
  var s = R.parse(REGIONS_SRS.replace('4585 N10W34   257  0100 Dao  06   08 Beta', '4585 N10W34   257  0100 Dao  06   08 Beta-Gamma-Delta'));
  ok(regionsByNum(s.regions, 4585).delta, 'parsed as a delta');
  eq(regionsByNum(s.regions, 4585).cls, 'βγδ');
});

/* What a hover says (aurora-sun-view.js draws it on the desktop). */
var REGIONS_DAY = 86400000;

test('each mark knows its longitude at the time shown, NOAA\'s at the epoch', function () {
  var s = R.parse(REGIONS_SRS);
  var at = R.positionsOf(s, null, s.epoch);
  eq(at.map(function (m) { return Math.round(m.now.lonW * 100) / 100; }), [-5, -42, 34, 20], 'at the epoch');
  var next = R.positionsOf(s, null, s.epoch + REGIONS_DAY);
  near(next[0].now.lonW - at[0].now.lonW, 13.3, 0.15, 'a day on, west');
  eq(next[0].now.lat, 5, 'latitude kept');
});

test('days until a region turns off the west limb', function () {
  near(R.limbDays(6, 47), 3.2, 0.1, 'W47');
  ok(R.limbDays(9, 88) < 1, 'W88, under a day');
  ok(R.limbDays(60, 0) > R.limbDays(0, 0), 'slower toward the poles');
});

test('an area against the Earth\'s surface, roughly', function () {
  eq(R.earthShare(80), ' (≈ half Earth’s surface)');
  eq(R.earthShare(40), ' (≈ a quarter of Earth’s surface)');
  eq(R.earthShare(250), ' (≈ Earth’s surface)');
  eq(R.earthShare(1000), ' (≈ 6× Earth’s surface)');
  eq(R.earthShare(10), '');
  eq(R.earthShare(null), '');
});

test('a hovered region: its flare chances, spots and size, and where it is', function () {
  var s = R.parse(REGIONS_SRS), probs = { 4585: { c: 60, m: 15, x: 5 } };
  var m = R.positionsOf(s, probs, s.epoch + REGIONS_DAY).filter(function (q) { return q.region.num === 4585; })[0];
  eq(R.lines(m.region, probs, m.now), [
    'Flare chance  C 60% · M 15% · X 5%',
    '8 spots · 100 millionths (≈ half Earth’s surface)',
    'N10 W47 now · off the west limb in ~3 days'
  ]);
  eq(R.lines(m.region, null, m.now).length, 2, 'no flare line without NOAA\'s chances');
  eq(R.lines({ num: 1, spots: 1, area: 10, plage: false }, { 1: { c: 5, m: null, x: null } }, { lat: -3, lonW: 88 }),
    ['Flare chance  C 5% · M – · X –', '1 spot · 10 millionths', 'S03 W88 now · off the west limb within a day']);
});

test('a hovered plage has no spots to tell', function () {
  var s = R.parse(REGIONS_SRS);
  var m = R.positionsOf(s, null, s.epoch).filter(function (q) { return q.region.plage; })[0];
  eq(R.lines(m.region, null, m.now), ['Plage, no spots', 'N18 W20 now · off the west limb in ~5 days']);
  eq(R.placeText(-0.4, -0.4), 'N00 W00', 'rounds to the place');
});
