/*
 * Solver tests. Run:  node tests/solver.test.js
 * No test framework: plain Node `assert`. Exits non-zero on the first failure.
 *
 * Baselines marked "this solver" are regression values: they only protect
 * against accidental changes. Add JBM / Hornady 4DOF comparison cases as they
 * are collected (tolerance target: 0.1 mil to 1000 yd).
 */
'use strict';
const assert = require('assert');
const Ballistics = require('../app/js/solver.js');
const Units = require('../app/js/units.js');
const Library = require('../app/js/library.js');

const IN = 0.0254;
const YD = 0.9144;
const FPS = 0.3048;
const GRAIN = 0.00006479891;

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ok   ' + name);
  } catch (err) {
    console.error('  FAIL ' + name);
    console.error(err.message);
    process.exit(1);
  }
}
function near(actual, expected, tol, what) {
  assert.ok(Math.abs(actual - expected) <= tol,
    (what || 'value') + ': expected ' + expected + ' ± ' + tol + ', got ' + actual);
}

// Standard atmosphere (ICAO: 15 °C, 101325 Pa, dry), 100 yd zero.
function baseInput(overrides) {
  return Object.assign({
    dragModel: 'G7', bc: 0.326, mv: 2710 * FPS, massKg: 140 * GRAIN,
    sightHeight: 1.5 * IN, zeroRange: 100 * YD,
    tempC: 15, pressurePa: 101325, humidity: 0, shotAngle: 0,
    windSpeed: 0, windClock: 12, spin: null,
    ranges: [100 * YD, 500 * YD, 1000 * YD]
  }, overrides || {});
}
function at(result, rangeYd) {
  return result.points.find(function (p) { return Math.abs(p.range - rangeYd * YD) < 1e-6; });
}
const mil = function (rad) { return rad * 1000; };

console.log('solver');

test('drag tables: exact points and interpolation', function () {
  near(Ballistics.dragCoefficient('G7', 1.0), 0.3803, 1e-9, 'G7 @ M1.0');
  near(Ballistics.dragCoefficient('G1', 1.0), 0.4805, 1e-9, 'G1 @ M1.0');
  near(Ballistics.dragCoefficient('G7', 0.9625), (0.2054 + 0.2993) / 2, 1e-9, 'G7 midpoint');
  near(Ballistics.dragCoefficient('G1', 9), 0.4988, 1e-9, 'G1 clamp high');
});

test('atmosphere: ICAO sea level', function () {
  const a = Ballistics.atmosphere(15, 101325, 0);
  near(a.density, 1.2250, 0.0005, 'density');
  near(a.speedOfSound, 340.3, 0.2, 'speed of sound');
  near(Ballistics.pressureFromAltitude(0), 101325, 1e-6, 'pressure @ 0 m');
  near(Ballistics.pressureFromAltitude(1000), 89875, 10, 'pressure @ 1000 m');
  assert.ok(Ballistics.atmosphere(30, 101325, 1).density < Ballistics.atmosphere(30, 101325, 0).density,
    'humid air is lighter than dry air');
});

test('zero: path crosses the line of sight at the zero range', function () {
  const r = Ballistics.solve(baseInput());
  near(at(r, 100).y, 0, 0.001, 'y at 100 yd (m)');
});

test('6.5 CM 140 gr G7 .326 @ 2710 fps: 1000 yd (this solver; Hornady ≈ 8.8 mil / -317")', function () {
  const r = Ballistics.solve(baseInput());
  const p = at(r, 1000);
  near(mil(p.elev), 8.87, 0.05, 'elevation (mil)');
  near(p.y / IN, -319.4, 1.5, 'drop (in)');
  near(p.v / FPS, 1485, 10, 'velocity (fps)');
  near(p.t, 1.496, 0.01, 'time of flight (s)');
});

test('.308 175 gr G1 .505 @ 2600 fps: 1000 yd (this solver)', function () {
  const r = Ballistics.solve(baseInput({ dragModel: 'G1', bc: 0.505, mv: 2600 * FPS, massKg: 175 * GRAIN }));
  const p = at(r, 1000);
  near(mil(p.elev), 11.44, 0.05, 'elevation (mil)');
  near(p.y / IN, -412.0, 2, 'drop (in)');
});

test('wind from 3 o\'clock pushes left; dial right', function () {
  const r = Ballistics.solve(baseInput({ windSpeed: 10 * 0.44704, windClock: 3 }));
  const p = at(r, 1000);
  assert.ok(p.z < 0, 'drift should be left (negative)');
  assert.ok(p.wind > 0, 'correction should be right (positive)');
  near(mil(p.wind), 1.6, 0.4, '10 mph full value at 1000 yd (mil)');
});

test('wind from 9 o\'clock mirrors 3 o\'clock', function () {
  const r3 = at(Ballistics.solve(baseInput({ windSpeed: 4.4704, windClock: 3 })), 1000);
  const r9 = at(Ballistics.solve(baseInput({ windSpeed: 4.4704, windClock: 9 })), 1000);
  near(r9.z, -r3.z, 1e-6, 'mirror drift');
});

test('head wind (12) gives no drift and more drop than tail wind (6)', function () {
  const head = at(Ballistics.solve(baseInput({ windSpeed: 4.4704, windClock: 12 })), 1000);
  const tail = at(Ballistics.solve(baseInput({ windSpeed: 4.4704, windClock: 6 })), 1000);
  near(head.z, 0, 1e-9, 'head wind drift');
  assert.ok(head.y < tail.y, 'head wind should drop more');
});

test('spin drift: right twist drifts right, left twist left', function () {
  const spin = { twistM: 8 * IN, rightHand: true, diameterM: 0.264 * IN, lengthM: 1.37 * IN };
  const right = at(Ballistics.solve(baseInput({ spin: spin })), 1000);
  const left = at(Ballistics.solve(baseInput({ spin: Object.assign({}, spin, { rightHand: false }) })), 1000);
  assert.ok(right.z > 0 && left.z < 0, 'signs');
  near(right.spinDrift / IN, 1.25 * (2.0 + 1.2) * Math.pow(right.t, 1.83), 8, 'Litz magnitude (in)');
});

test('uphill and downhill need less elevation than level', function () {
  const level = at(Ballistics.solve(baseInput({ ranges: [600 * YD] })), 600);
  const up = at(Ballistics.solve(baseInput({ ranges: [600 * YD], shotAngle: 20 * Math.PI / 180 })), 600);
  const down = at(Ballistics.solve(baseInput({ ranges: [600 * YD], shotAngle: -20 * Math.PI / 180 })), 600);
  assert.ok(up.elev < level.elev && down.elev < level.elev, 'angled shots hold less');
});

test('transonic distance is found and comes before subsonic', function () {
  const r = Ballistics.solve(baseInput());
  assert.ok(isFinite(r.transonicRange) && isFinite(r.subsonicRange), 'both found');
  assert.ok(r.transonicRange < r.subsonicRange, 'order');
  near(r.subsonicRange / YD, 1400, 250, 'subsonic around 1400 yd');
});

test('Miller stability: .308 175 gr, 1.24", 1:10 @ 2600 fps ≈ 2.4', function () {
  const sg = Ballistics.millerStability({
    massKg: 175 * GRAIN, diameterM: 0.308 * IN, lengthM: 1.24 * IN, twistM: 10 * IN,
    velocity: 2600 * FPS, tempC: 15, pressurePa: 101325
  });
  near(sg, 2.40, 0.05, 'Sg');
});

test('barrel velocity: same barrel returns the reference MV', function () {
  near(Ballistics.barrelVelocity(900, 0.5, 0.5, 28.5, 0.224 * IN), 900, 1e-9, 'identity');
});

test('barrel velocity: 5.56 M193 20" → 14.5" and 11.5" (published ≈ 3000-3050 / 2850-2950 fps)', function () {
  const v = function (inches) {
    return Ballistics.barrelVelocity(3240 * FPS, 20 * IN, inches * IN, 28.5, 0.224 * IN) / FPS;
  };
  near(v(14.5), 3060, 60, '14.5" (fps)');
  near(v(11.5), 2930, 70, '11.5" (fps)');
  assert.ok(v(10.3) < v(11.5) && v(11.5) < v(16) && v(16) < v(20), 'longer barrel is faster');
});

test('barrel velocity: 9mm 115 gr 4" → 16" carbine gains ≈ 150-250 fps', function () {
  const gain = Ballistics.barrelVelocity(1180 * FPS, 4 * IN, 16 * IN, 10, 0.355 * IN) / FPS - 1180;
  assert.ok(gain > 120 && gain < 260, 'gain ' + gain.toFixed(0) + ' fps');
});

console.log('units');

test('round trips and angle units', function () {
  ['imperial', 'metric'].forEach(function (s) {
    ['range', 'drop', 'velocity', 'energy', 'temp', 'pressure', 'altitude', 'weight', 'twist'].forEach(function (k) {
      near(Units.toSI(k, Units.fromSI(k, 12.345, s), s), 12.345, 1e-9, k + ' ' + s);
    });
  });
  near(Units.fromSI('temp', 15, 'imperial'), 59, 1e-9, '15 °C = 59 °F');
  near(Units.angleFromRad(0.001, 'mil'), 1, 1e-12, 'mil');
  near(Units.angleFromRad(1 * IN / (100 * YD), 'moa'), 0.9549, 0.0005, '1" @ 100 yd in MOA');
  near(Units.clicks(0.001, 0.1, 'mil'), 10, 1e-9, 'clicks');
});

console.log('library');

test('every load has a known caliber and sane numbers', function () {
  const ids = new Set();
  Library.LOADS.forEach(function (l) {
    const c = Library.CALIBERS.find(function (x) { return x.id === l.caliber; });
    assert.ok(c, l.id + ' caliber');
    assert.ok(!ids.has(l.id), 'duplicate id ' + l.id);
    ids.add(l.id);
    assert.ok(Library.LOAD_TYPES.indexOf(l.type) >= 0, l.id + ' type');
    assert.ok(l.g1 > 0.05 && l.g1 < 1.2, l.id + ' G1');
    assert.ok(l.g7 === null || (l.g7 > 0.05 && l.g7 < 0.6), l.id + ' G7');
    assert.ok(l.mv > 600 && l.mv < 4000, l.id + ' MV');
    assert.ok(l.refBarrel > 2 && l.refBarrel < 30, l.id + ' test barrel');
    assert.ok(l.length > 0.3 && l.length < 2, l.id + ' bullet length');
    assert.ok(!l.pressure || c.pressures[l.pressure] > 0, l.id + ' pressure standard');
  });
  Library.CALIBERS.forEach(function (c) {
    assert.ok(c.caseCap > 0 && c.diameter > 0 && c.twist > 0, c.id + ' dimensions');
    assert.ok(Object.keys(c.pressures).length > 0, c.id + ' pressures');
    assert.ok(Library.BARREL_TABLE[c.kind], c.id + ' kind');
    assert.ok(Library.LOADS.some(function (l) { return l.caliber === c.id; }), c.id + ' has loads');
  });
});

console.log('reticles');
const Reticles = require('../app/js/reticles.js');

test('every reticle draws in MIL and MOA at any zoom with no NaN', function () {
  const ids = new Set();
  Reticles.RETICLES.forEach(function (def) {
    assert.ok(!ids.has(def.id), 'duplicate reticle ' + def.id);
    ids.add(def.id);
    assert.ok(Reticles.GROUPS.indexOf(def.group) >= 0, def.id + ' group');
    assert.ok(!/\d+-\d+x/.test(def.name), def.id + ' name has no fixed power range');
    ['mil', 'moa'].forEach(function (unit) {
      [1, 2.5, 6, 15, 40].forEach(function (zoom) {
        [[0, 0], [3, -0.5], [40, 12]].forEach(function (h) {
          const r = Reticles.render(def, { unit: unit, elev: h[0], wind: h[1], zoom: zoom });
          assert.ok(r.svg.indexOf('NaN') < 0 && r.svg.indexOf('Infinity') < 0,
            def.id + ' ' + unit + ' ' + zoom + 'x');
        });
      });
    });
  });
});

test('hold point: below centre for drop, left for a dial-right wind correction', function () {
  const r = Reticles.render(Reticles.find('lr-ffp-hash'), { unit: 'mil', elev: 5, wind: 1, zoom: 4 });
  assert.ok(r.reading.y === 5 && r.reading.x === -1, 'reading ' + JSON.stringify(r.reading));
  assert.ok(!r.offView, '5 mil fits at 4x');
});

test('zoom: FFP is true at any power; SFP reading scales with zoom / calibrated power', function () {
  const ffp = Reticles.render(Reticles.find('lr-ffp-tree'), { unit: 'moa', elev: 10, wind: 0, zoom: 25 });
  near(ffp.factor, 1, 1e-9, 'FFP factor');
  const sfp = Reticles.render(Reticles.find('hunt-duplex'), { unit: 'moa', elev: 10, wind: 0, zoom: 4.5, calMag: 9 });
  near(sfp.factor, 0.5, 1e-9, 'SFP factor at half power');
  near(sfp.reading.y, 5, 1e-9, 'SFP reading');
  const user = Reticles.render(Reticles.find('hunt-duplex'), { unit: 'moa', elev: 10, wind: 0, zoom: 10, calMag: 10 });
  near(user.factor, 1, 1e-9, 'user-set calibrated power is honoured');
});

test('zoom past the hold shows the off-view arrow; Fit brings it back', function () {
  const def = Reticles.find('lpvo-ffp-tree');
  assert.ok(Reticles.render(def, { unit: 'mil', elev: 8, wind: 1, zoom: 30 }).offView, 'off view at 30x');
  const z = Reticles.fitZoom(8, 1, 'mil');
  assert.ok(z >= 1 && !Reticles.render(def, { unit: 'mil', elev: 8, wind: 1, zoom: z }).offView, 'fits at ' + z + 'x');
});

test('MOA ↔ MIL conversion for red-dot sizes', function () {
  near(Reticles.fromMoa(65, 'mil'), 18.9, 0.05, '65 MOA ring in mil');
  near(Reticles.fromMoa(65, 'moa'), 65, 1e-12, 'identity');
});

test('every platform has a default optic that exists', function () {
  Library.PLATFORMS.forEach(function (p) {
    assert.ok(Reticles.find(Reticles.DEFAULT_FOR_PLATFORM[p.id]), p.id);
  });
});

test('USPSA target: true angular size, centre mass on the hold point', function () {
  // 45 cm (the target's width) at 100 m subtends 4.5 mil.
  near(Reticles.angleOf(45, 100, 'mil'), 4.5, 1e-9, '45 cm @ 100 m');
  const def = Reticles.find('lr-ffp-hash');
  const r = Reticles.render(def, { unit: 'mil', elev: 2, wind: 0, zoom: 10, targetRangeM: 300 });
  near(r.targetWidth, 1.5, 1e-9, '45 cm @ 300 m = 1.5 mil');
  assert.ok(r.svg.indexOf('ret-target-fill') > 0, 'target drawn');
  assert.ok(Reticles.render(def, { unit: 'mil', elev: 2, wind: 0, zoom: 10 }).svg.indexOf('ret-target') < 0,
    'no target unless asked');
  // SFP off calibrated power: target scales like the hold.
  const sfp = Reticles.find('hunt-hash');
  const s = Reticles.render(sfp, { unit: 'mil', elev: 2, wind: 0, zoom: 7.5, calMag: 15, targetRangeM: 300 });
  near(s.targetWidth, 0.75, 1e-9, 'SFP at half power reads half size');
});

test('every preset gun uses a caliber, platform, load and optic that exist', function () {
  assert.ok(Library.PRESETS.length >= 4);
  Library.PRESETS.forEach(function (p) {
    assert.ok(Library.CALIBERS.some(function (c) { return c.id === p.caliber; }), p.id + ' caliber');
    assert.ok(Library.PLATFORMS.some(function (x) { return x.id === p.platform; }), p.id + ' platform');
    const id = Library.loadId(p.caliber, p.load);
    assert.ok(Library.LOADS.some(function (l) { return l.id === id; }), p.id + ' load ' + p.load);
    assert.ok(Reticles.find(p.optic), p.id + ' optic');
  });
});

// ---------------------------------------------------------------------------
// v0.4.0 physics and tools
// ---------------------------------------------------------------------------
const T_IN = 0.0254, T_YD = 0.9144, T_FPS = 0.3048;
const T_BASE = { dragModel: 'G7', bc: 0.326, mv: 2710 * T_FPS, massKg: 140 * 0.06479891e-3,
  sightHeight: 1.75 * T_IN, zeroRange: 100 * T_YD, tempC: 15, pressurePa: 101325, humidity: 0.5,
  shotAngle: 0, windSpeed: 0, windClock: 3,
  spin: { twistM: 8 * T_IN, rightHand: true, diameterM: 0.264 * T_IN, lengthM: 1.37 * T_IN },
  ranges: [1000 * T_YD], skipLongRun: true };
function tp(o) { return Ballistics.solve(Object.assign({}, T_BASE, o)).points[0]; }

test('Coriolis at 45° N, 1000 yd: ~2.5" right firing north, ~2.5" high firing east', function () {
  const ref = tp({ spin: null });
  const n = tp({ spin: null, coriolis: { latitude: Math.PI / 4, azimuth: 0 } });
  const e = tp({ spin: null, coriolis: { latitude: Math.PI / 4, azimuth: Math.PI / 2 } });
  near((n.z - ref.z) / T_IN, 2.5, 0.3, 'north: right');
  near((e.y - ref.y) / T_IN, 2.5, 0.3, 'east: high');
});

test('aerodynamic jump: 10 mph from the right, right twist → ~0.37 MOA low', function () {
  const w = tp({ windSpeed: 10 * 0.44704 });
  const j = tp({ windSpeed: 10 * 0.44704, aeroJump: true });
  near((j.elev - w.elev) * 10800 / Math.PI, 0.37, 0.08, 'extra dial up (MOA)');
});

test('scope cant 5° right at 1000 yd moves impact right ~28-31" and slightly low', function () {
  const ref = tp({ spin: null });
  const c = tp({ spin: null, cant: 5 * Math.PI / 180 });
  near((c.z - ref.z) / T_IN, 30, 3, 'right');
  assert.ok(c.y < ref.y, 'low');
});

test('wind zones with equal wind match a single wind', function () {
  const one = tp({ windSpeed: 4.47 });
  const zones = tp({ windZones: [{ toM: 300, speed: 4.47, clock: 3 }, { toM: 2000, speed: 4.47, clock: 3 }] });
  near(zones.z, one.z, 1e-9, 'same drift');
});

test('truing recovers MV and BC from an observed elevation', function () {
  const obsMv = tp({ mv: 2650 * T_FPS }).elev;
  near(Ballistics.trueMv(T_BASE, 1000 * T_YD, obsMv) / T_FPS, 2650, 1, 'MV');
  const obsBc = tp({ bc: 0.300 }).elev;
  near(Ballistics.trueBc(T_BASE, 1000 * T_YD, obsBc), 0.300, 0.001, 'BC');
});

test('custom drag curve equal to G7 (bc = form factor) reproduces the G7 result', function () {
  // CUSTOM uses the bullet's own Cd with bc = sectional density. Feeding the
  // G7 table scaled by the form factor i = SD / BC must give the same path.
  const sd = (140 / 7000) / (0.264 * 0.264);
  const i = sd / 0.326;
  const table = Ballistics.DRAG_TABLES.G7.map(function (r) { return [r[0], r[1] * i]; });
  const custom = tp({ dragModel: 'CUSTOM', dragTable: table, bc: sd, spin: null });
  near(custom.y, tp({ spin: null }).y, 1e-6, 'same drop');
});

test('maximum point-blank range: .308 168 gr, 8" vital zone', function () {
  const pb = Ballistics.pointBlank(Object.assign({}, T_BASE, { dragModel: 'G1', bc: 0.462, mv: 2650 * T_FPS,
    sightHeight: 1.5 * T_IN, spin: null }), 4 * T_IN, 600);
  near(pb.zeroRange / T_YD, 250, 15, 'zero');
  near(pb.far / T_YD, 295, 15, 'MPBR');
  near(pb.apex / T_IN, 4, 0.1, 'apex = radius');
});

test('hit probability falls with range and stays within 0..1', function () {
  const hp = Ballistics.hitProbability(T_BASE, { ranges: [300 * T_YD, 1000 * T_YD], widthM: 18 * T_IN, heightM: 30 * T_IN,
    mvSd: 10 * T_FPS, windSd: 2 * 0.44704, rangeSd: 5 * T_YD, bcSdFrac: 0.02, precisionSd: 0.3 * Math.PI / 10800 });
  assert.ok(hp[0].p > 0.95 && hp[0].p <= 1, 'near: ~100 %');
  assert.ok(hp[1].p < hp[0].p && hp[1].p > 0, 'far: lower');
  near(Ballistics.erf(1), 0.8427, 1e-4, 'erf');
});

test('hit probability: MV spread keeps the rifle zero fixed', function () {
  const r = 1000 * T_YD;
  const plain = Object.assign({}, T_BASE, { spin: null, aeroJump: false, humidity: 0 });
  const hp = Ballistics.hitProbability(plain, { ranges: [r], widthM: 1, heightM: 1, mvSd: 10 * T_FPS });
  const y = function (o) { return Ballistics.solve(Object.assign({}, plain, o, { ranges: [r], skipLongRun: true })).points[0].y; };
  const expected = Math.abs(y({ mv: plain.mv + 10 * T_FPS, zero: { mv: plain.mv } }) - y({}));
  near(hp[0].sy / expected, 1, 0.02, 'sy matches a fixed-zero MV change');
});

// Reference values from an independent solver (py-ballisticcalc 3.1.1, same
// G1/G7 tables), 0 % humidity, no spin, standard atmosphere unless noted.
// Elevation must agree within 0.02 mil.
test('matches the py-ballisticcalc reference solver', function () {
  const cases = [
    // [name, model, bc, gr, fps, sight in, zero yd, range yd, ref drop in, ref vel fps, extra]
    ['6.5 CM 140 ELD-M', 'G7', 0.326, 140, 2710, 1.5, 100, 1000, -319.47, 1485],
    ['5.56 M193', 'G1', 0.243, 55, 3240, 2.6, 50, 800, -233.43, 1003],
    ['.308 175 SMK', 'G1', 0.505, 175, 2600, 1.5, 100, 1000, -412.02, 1204],
    ['.338 LM 300', 'G7', 0.383, 300, 2650, 1.75, 100, 1500, -916.51, 1170],
    ['9mm 124', 'G1', 0.150, 124, 1150, 1.0, 25, 150, -25.47, 917],
    ['300 BLK 220 sub', 'G1', 0.629, 220, 1000, 2.6, 50, 300, -127.27, 916],
    ['6.5 CM hot/high (95 °F, 24.50 inHg, 50 %)', 'G7', 0.326, 140, 2710, 1.5, 100, 1000, null, 1737,
      { tempC: 35, pressurePa: 24.50 * 3386.389, humidity: 0.5, refElevMil: 7.852 }]
  ];
  cases.forEach(function (c) {
    const extra = c[10] || {};
    const input = { dragModel: c[1], bc: c[2], massKg: c[3] * 0.06479891e-3, mv: c[4] * T_FPS,
      sightHeight: c[5] * T_IN, zeroRange: c[6] * T_YD, tempC: extra.tempC !== undefined ? extra.tempC : 15,
      pressurePa: extra.pressurePa || 101325, humidity: extra.humidity || 0, shotAngle: 0, windSpeed: 0,
      windClock: 3, spin: null, ranges: [c[7] * T_YD], skipLongRun: true };
    const p = Ballistics.solve(input).points[0];
    const range = c[7] * 36;
    const refElev = extra.refElevMil !== undefined ? extra.refElevMil : Math.atan2(-c[8], range) * 1000;
    near(p.elev * 1000, refElev, 0.02, c[0] + ' elevation (mil)');
    near(p.v / T_FPS, c[9], 3, c[0] + ' velocity (fps)');
  });
});

console.log('\n' + passed + ' tests passed');
