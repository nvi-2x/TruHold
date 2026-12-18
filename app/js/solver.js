/*
 * solver.js — point-mass ballistic solver (physics only, no DOM).
 *
 * Everything in here is SI: metres, m/s, kg, Pa, °C, radians.
 * Unit conversion happens in the UI (units.js / app.js), never here.
 *
 * Coordinate frame (line-of-sight frame):
 *   x = downrange along the line of sight, y = up (perpendicular to LOS), z = right.
 *
 * Loaded two ways:
 *   - Browser: a classic <script>, which creates the global `Ballistics`.
 *   - Node (tests): `const Ballistics = require('../js/solver.js')`.
 */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------------------
  // Constants
  // ---------------------------------------------------------------------------
  const G = 9.80665;                 // standard gravity, m/s²
  const LB_PER_IN2_TO_KG_PER_M2 = 703.0696;
  const R_DRY = 287.058;             // specific gas constant, dry air, J/(kg·K)
  const R_VAPOR = 461.495;           // specific gas constant, water vapour
  const DT = 0.0005;                 // RK4 time step, s (0.5 ms)
  const MAX_TIME = 30;               // safety stop for a single trajectory, s
  const MIN_SPEED = 30;              // stop integrating below this speed, m/s
  const EARTH_OMEGA = 7.292115e-5;   // Earth's rotation rate, rad/s

  // ---------------------------------------------------------------------------
  // Standard drag tables: [Mach, Cd] pairs, as published.
  // ---------------------------------------------------------------------------
  const G1 = [
    [0.00, 0.2629], [0.05, 0.2558], [0.10, 0.2487], [0.15, 0.2413], [0.20, 0.2344],
    [0.25, 0.2278], [0.30, 0.2214], [0.35, 0.2155], [0.40, 0.2104], [0.45, 0.2061],
    [0.50, 0.2032], [0.55, 0.2020], [0.60, 0.2034], [0.70, 0.2165], [0.725, 0.2230],
    [0.75, 0.2313], [0.775, 0.2417], [0.80, 0.2546], [0.825, 0.2706], [0.85, 0.2901],
    [0.875, 0.3136], [0.90, 0.3415], [0.925, 0.3734], [0.95, 0.4084], [0.975, 0.4448],
    [1.00, 0.4805], [1.025, 0.5136], [1.05, 0.5427], [1.075, 0.5677], [1.10, 0.5883],
    [1.125, 0.6053], [1.15, 0.6191], [1.20, 0.6393], [1.25, 0.6518], [1.30, 0.6589],
    [1.35, 0.6621], [1.40, 0.6625], [1.45, 0.6607], [1.50, 0.6573], [1.55, 0.6528],
    [1.60, 0.6474], [1.65, 0.6413], [1.70, 0.6347], [1.75, 0.6280], [1.80, 0.6210],
    [1.85, 0.6141], [1.90, 0.6072], [1.95, 0.6003], [2.00, 0.5934], [2.05, 0.5867],
    [2.10, 0.5804], [2.15, 0.5743], [2.20, 0.5685], [2.25, 0.5630], [2.30, 0.5577],
    [2.35, 0.5527], [2.40, 0.5481], [2.45, 0.5438], [2.50, 0.5397], [2.60, 0.5325],
    [2.70, 0.5264], [2.80, 0.5211], [2.90, 0.5168], [3.00, 0.5133], [3.10, 0.5105],
    [3.20, 0.5084], [3.30, 0.5067], [3.40, 0.5054], [3.50, 0.5040], [3.60, 0.5030],
    [3.70, 0.5022], [3.80, 0.5016], [3.90, 0.5010], [4.00, 0.5006], [4.20, 0.4998],
    [4.40, 0.4995], [4.60, 0.4992], [4.80, 0.4990], [5.00, 0.4988]
  ];

  const G7 = [
    [0.00, 0.1198], [0.05, 0.1197], [0.10, 0.1196], [0.15, 0.1194], [0.20, 0.1193],
    [0.25, 0.1194], [0.30, 0.1194], [0.35, 0.1194], [0.40, 0.1193], [0.45, 0.1193],
    [0.50, 0.1194], [0.55, 0.1193], [0.60, 0.1194], [0.65, 0.1197], [0.70, 0.1202],
    [0.725, 0.1207], [0.75, 0.1215], [0.775, 0.1226], [0.80, 0.1242], [0.825, 0.1266],
    [0.85, 0.1306], [0.875, 0.1368], [0.90, 0.1464], [0.925, 0.1660], [0.95, 0.2054],
    [0.975, 0.2993], [1.00, 0.3803], [1.025, 0.4015], [1.05, 0.4043], [1.075, 0.4034],
    [1.10, 0.4014], [1.125, 0.3987], [1.15, 0.3955], [1.20, 0.3884], [1.25, 0.3810],
    [1.30, 0.3732], [1.35, 0.3657], [1.40, 0.3580], [1.50, 0.3440], [1.55, 0.3376],
    [1.60, 0.3315], [1.65, 0.3260], [1.70, 0.3209], [1.75, 0.3160], [1.80, 0.3117],
    [1.85, 0.3078], [1.90, 0.3042], [1.95, 0.3010], [2.00, 0.2980], [2.05, 0.2951],
    [2.10, 0.2922], [2.15, 0.2892], [2.20, 0.2864], [2.25, 0.2835], [2.30, 0.2807],
    [2.35, 0.2779], [2.40, 0.2752], [2.45, 0.2725], [2.50, 0.2697], [2.55, 0.2670],
    [2.60, 0.2643], [2.65, 0.2615], [2.70, 0.2588], [2.75, 0.2561], [2.80, 0.2533],
    [2.85, 0.2506], [2.90, 0.2479], [2.95, 0.2451], [3.00, 0.2424], [3.10, 0.2368],
    [3.20, 0.2313], [3.30, 0.2258], [3.40, 0.2205], [3.50, 0.2154], [3.60, 0.2106],
    [3.70, 0.2060], [3.80, 0.2017], [3.90, 0.1975], [4.00, 0.1935], [4.20, 0.1861],
    [4.40, 0.1793], [4.60, 0.1730], [4.80, 0.1672], [5.00, 0.1618]
  ];

  const DRAG_TABLES = { G1: G1, G7: G7 };

  /** Drag coefficient at a Mach number, linearly interpolated (clamped at the ends). */
  /**
   * Drag coefficient at a Mach number, linearly interpolated.
   * model 'G1' | 'G7', or 'CUSTOM' with `custom` = [[mach, cd], ...] sorted by
   * Mach (a measured drag curve). With CUSTOM the "BC" passed to the solver is
   * the bullet's sectional density (lb/in²), because the curve is the bullet's
   * own Cd rather than a reference projectile's.
   */
  function dragCoefficient(model, mach, custom) {
    const table = model === 'CUSTOM' ? custom : DRAG_TABLES[model];
    if (!table || !table.length) throw new Error('Unknown drag model: ' + model);
    if (mach <= table[0][0]) return table[0][1];
    const last = table[table.length - 1];
    if (mach >= last[0]) return last[1];
    // Binary search for the segment that contains `mach`.
    let lo = 0;
    let hi = table.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (table[mid][0] <= mach) lo = mid; else hi = mid;
    }
    const [m0, c0] = table[lo];
    const [m1, c1] = table[hi];
    return c0 + (c1 - c0) * (mach - m0) / (m1 - m0);
  }

  // ---------------------------------------------------------------------------
  // Atmosphere
  // ---------------------------------------------------------------------------

  /** Station pressure (Pa) at an altitude (m), ICAO standard atmosphere. */
  function pressureFromAltitude(altitudeM) {
    return 101325 * Math.pow(1 - 2.25577e-5 * altitudeM, 5.25588);
  }

  /** Saturation vapour pressure (Pa), Magnus formula. */
  function saturationVaporPressure(tempC) {
    return 610.78 * Math.pow(10, (7.5 * tempC) / (tempC + 237.3));
  }

  /**
   * Air density and speed of sound.
   * @param {number} tempC       air temperature, °C
   * @param {number} pressurePa  station (absolute, not sea-level-corrected) pressure, Pa
   * @param {number} humidity    relative humidity, 0..1
   */
  function atmosphere(tempC, pressurePa, humidity) {
    const tK = tempC + 273.15;
    const pVapor = Math.max(0, Math.min(1, humidity)) * saturationVaporPressure(tempC);
    const pDry = pressurePa - pVapor;
    const density = pDry / (R_DRY * tK) + pVapor / (R_VAPOR * tK);
    const speedOfSound = 331.3 * Math.sqrt(1 + tempC / 273.15);
    return { density: density, speedOfSound: speedOfSound };
  }

  // ---------------------------------------------------------------------------
  // Stability and spin drift
  // ---------------------------------------------------------------------------

  /**
   * Miller twist rule gyroscopic stability factor (Sg), with velocity and
   * air-density corrections. Returns NaN if any dimension is missing.
   * @param {object} p  { massKg, diameterM, lengthM, twistM, velocity, tempC, pressurePa }
   */
  function millerStability(p) {
    if (!(p.massKg > 0 && p.diameterM > 0 && p.lengthM > 0 && p.twistM > 0)) return NaN;
    const grains = p.massKg / 0.00006479891;
    const dIn = p.diameterM / 0.0254;
    const twistCal = (p.twistM / 0.0254) / dIn;    // twist in calibers per turn
    const lengthCal = (p.lengthM / 0.0254) / dIn;  // bullet length in calibers
    const sg = (30 * grains) /
      (twistCal * twistCal * dIn * dIn * dIn * lengthCal * (1 + lengthCal * lengthCal));
    const fps = p.velocity / 0.3048;
    const velocityFactor = Math.cbrt(fps / 2800);
    const tempF = p.tempC * 9 / 5 + 32;
    const inHg = p.pressurePa / 3386.389;
    const densityFactor = ((tempF + 460) / (59 + 460)) * (29.92 / inHg);
    return sg * velocityFactor * densityFactor;
  }

  /** Litz spin-drift approximation, metres. Positive = right (right-hand twist). */
  function spinDrift(sg, timeS, rightHandTwist) {
    if (!(sg > 0) || !(timeS > 0)) return 0;
    const inches = 1.25 * (sg + 1.2) * Math.pow(timeS, 1.83);
    return (rightHandTwist ? 1 : -1) * inches * 0.0254;
  }

  // ---------------------------------------------------------------------------
  // Barrel length → muzzle velocity
  // ---------------------------------------------------------------------------

  /** One grain of water fills this many cubic metres (case capacity unit). */
  const GRAIN_H2O_M3 = 6.479891e-8;

  /**
   * Estimate the muzzle velocity from a different barrel length, starting
   * from a known (factory) velocity at a reference barrel length.
   *
   * Model: the powder gas expands roughly adiabatically. The work it does on
   * the bullet grows like 1 − (V0 / V)^(γ − 1), where V0 is the case volume
   * and V = V0 + bore area × bullet travel; γ − 1 ≈ 0.25 for propellant gas.
   * Kinetic energy = work, so velocity ∝ √work. Writing V0 as an equivalent
   * length a = caseVolume / boreArea gives
   *     v(L) ∝ √(1 − (a / (a + L))^0.25)
   * It captures the big effect (small cases like 9mm stop gaining early,
   * big cases keep gaining) but ignores friction, gas ports, revolver gaps and
   * powder burn rate. Treat it as about ±5 %: a chronograph wins.
   *
   * @param {number} refVelocity     m/s at the reference barrel
   * @param {number} refBarrelM      reference barrel length, m
   * @param {number} barrelM         your barrel length, m
   * @param {number} caseCapacityGr  case capacity, grains of water
   * @param {number} boreDiameterM   bullet diameter, m
   */
  function barrelVelocity(refVelocity, refBarrelM, barrelM, caseCapacityGr, boreDiameterM) {
    if (!(refVelocity > 0) || !(refBarrelM > 0) || !(barrelM > 0)) return refVelocity;
    if (!(caseCapacityGr > 0) || !(boreDiameterM > 0)) return refVelocity;
    const boreArea = Math.PI / 4 * boreDiameterM * boreDiameterM;
    const a = caseCapacityGr * GRAIN_H2O_M3 / boreArea;
    const shape = function (L) { return Math.sqrt(1 - Math.pow(a / (a + L), 0.25)); };
    return refVelocity * shape(barrelM) / shape(refBarrelM);
  }

  // ---------------------------------------------------------------------------
  // Trajectory integration
  // ---------------------------------------------------------------------------

  /**
   * Integrate one trajectory with fixed-step RK4.
   * @param {object} env
   *   dragModel, bc (lb/in²), mv (m/s), sightHeight (m), boreAngle (rad),
   *   density (kg/m³), speedOfSound (m/s),
   *   gx, gy (gravity in LOS frame, m/s²), wx, wz (wind, m/s),
   *   ranges (sorted metres to record at), maxRange (m),
 *   stopMach (optional: stop once below this Mach and all ranges are recorded)
   * @returns {{points: object[], transonicRange: number, subsonicRange: number}}
   *   transonic = Mach 1.2 crossing, subsonic = Mach 1.0 crossing (NaN if not reached).
   */
  function integrate(env) {
    const bcSI = env.bc * LB_PER_IN2_TO_KG_PER_M2;
    const k = (Math.PI / 8) * env.density / bcSI;
    const c = env.speedOfSound;
    const zones = env.windZones || null; // [{ toM, wx, wz }] sorted by toM; last applies beyond
    const om = env.omega || null;        // Earth rotation in the LOS frame [x, y, z], rad/s

    function windAt(x) {
      if (!zones) return [env.wx, env.wz];
      for (let i = 0; i < zones.length - 1; i++) {
        if (x < zones[i].toM) return [zones[i].wx, zones[i].wz];
      }
      const last = zones[zones.length - 1];
      return [last.wx, last.wz];
    }

    // Acceleration for a state vector s = [x, y, z, vx, vy, vz].
    function deriv(s) {
      const w = windAt(s[0]);
      const rvx = s[3] - w[0];
      const rvy = s[4];
      const rvz = s[5] - w[1];
      const speed = Math.sqrt(rvx * rvx + rvy * rvy + rvz * rvz);
      const drag = k * dragCoefficient(env.dragModel, speed / c, env.dragTable) * speed;
      let ax = -drag * rvx + env.gx;
      let ay = -drag * rvy + env.gy;
      let az = -drag * rvz;
      if (om) {
        // Coriolis: a = −2 Ω × v (ground velocity).
        ax += -2 * (om[1] * s[5] - om[2] * s[4]);
        ay += -2 * (om[2] * s[3] - om[0] * s[5]);
        az += -2 * (om[0] * s[4] - om[1] * s[3]);
      }
      return [s[3], s[4], s[5], ax, ay, az];
    }

    function add(s, d, h) {
      return [s[0] + d[0] * h, s[1] + d[1] * h, s[2] + d[2] * h,
              s[3] + d[3] * h, s[4] + d[4] * h, s[5] + d[5] * h];
    }

    function machOf(s) {
      const w = windAt(s[0]);
      const rvx = s[3] - w[0];
      const rvz = s[5] - w[1];
      return Math.sqrt(rvx * rvx + s[4] * s[4] + rvz * rvz) / c;
    }

    function speedOf(s) {
      return Math.sqrt(s[3] * s[3] + s[4] * s[4] + s[5] * s[5]);
    }

    let s = [
      0, -env.sightHeight, 0,
      env.mv * Math.cos(env.boreAngle), env.mv * Math.sin(env.boreAngle), 0
    ];
    let t = 0;
    const points = [];
    const ranges = env.ranges;
    let next = 0;
    let transonicRange = NaN;
    let subsonicRange = NaN;

    function record(state, time, range) {
      points.push({ range: range, y: state[1], z: state[2], v: speedOf(state),
        mach: machOf(state), t: time });
    }

    // A range of 0 is the muzzle itself.
    while (next < ranges.length && ranges[next] <= 0) {
      record(s, 0, ranges[next]);
      next++;
    }

    while (t < MAX_TIME) {
      const k1 = deriv(s);
      const k2 = deriv(add(s, k1, DT / 2));
      const k3 = deriv(add(s, k2, DT / 2));
      const k4 = deriv(add(s, k3, DT));
      const n = new Array(6);
      for (let i = 0; i < 6; i++) {
        n[i] = s[i] + (DT / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
      }
      const tn = t + DT;

      // Linear interpolation inside this step for anything crossed.
      const x0 = s[0];
      const x1 = n[0];
      while (next < ranges.length && ranges[next] <= x1) {
        const f = (ranges[next] - x0) / (x1 - x0);
        const mid = s.map(function (v, i) { return v + (n[i] - v) * f; });
        record(mid, t + DT * f, ranges[next]);
        next++;
      }
      const m0 = machOf(s);
      const m1 = machOf(n);
      if (isNaN(transonicRange) && m0 >= 1.2 && m1 < 1.2) {
        transonicRange = x0 + (x1 - x0) * (m0 - 1.2) / (m0 - m1);
      }
      if (isNaN(subsonicRange) && m0 >= 1.0 && m1 < 1.0) {
        subsonicRange = x0 + (x1 - x0) * (m0 - 1.0) / (m0 - m1);
      }

      s = n;
      t = tn;
      if (next >= ranges.length && s[0] >= env.maxRange) break;
      if (speedOf(s) < MIN_SPEED || s[0] < 0) break;
      if (env.stopMach && next >= ranges.length && m1 < env.stopMach) break;
    }
    return { points: points, transonicRange: transonicRange, subsonicRange: subsonicRange };
  }

  /**
   * Find the bore angle (rad, relative to the line of sight) that zeroes the
   * rifle at `zeroRange`: level shot, no wind. Secant method.
   * `base` may carry zeroDensity / zeroSpeedOfSound / zeroMv: the conditions
   * on the day the rifle was zeroed (default: today's).
   */
  function solveZeroAngle(base) {
    const zb = Object.assign({}, base, {
      density: base.zeroDensity || base.density,
      speedOfSound: base.zeroSpeedOfSound || base.speedOfSound,
      mv: base.zeroMv || base.mv
    });
    function yAtZero(angle) {
      const r = integrate(Object.assign({}, zb, {
        boreAngle: angle, gx: 0, gy: -G, wx: 0, wz: 0,
        ranges: [base.zeroRange], maxRange: base.zeroRange
      }));
      // If the bullet never reaches the zero range, treat it as far low.
      return r.points.length ? r.points[0].y : -1e3;
    }
    let a0 = 0;
    let a1 = Math.atan(base.sightHeight / base.zeroRange) + 0.001;
    let y0 = yAtZero(a0);
    let y1 = yAtZero(a1);
    for (let i = 0; i < 30 && Math.abs(y1) > 1e-7; i++) {
      if (y1 === y0) break;
      const a2 = a1 - y1 * (a1 - a0) / (y1 - y0);
      a0 = a1; y0 = y1;
      a1 = a2; y1 = yAtZero(a1);
    }
    return a1;
  }

  /**
   * Full solution for a set of ranges.
   *
   * @param {object} input (all SI)
   *   dragModel 'G1'|'G7', bc (lb/in²), mv (m/s), massKg, sightHeight (m),
   *   zeroRange (m), tempC, pressurePa, humidity (0..1), shotAngle (rad, + uphill),
   *   windSpeed (m/s), windClock (1..12, 12 = headwind, 3 = from the right),
   *   spin: null or { twistM, rightHand, diameterM, lengthM },
   *   ranges: array of metres (any order; returned sorted)
   * Optional:
   *   zero: { tempC, pressurePa, humidity, mv } conditions when zeroed (default: today's)
   *   windZones: [{ toM, speed, clock }] wind by distance (replaces windSpeed/windClock);
   *              each zone applies up to toM, the last one beyond
   *   coriolis: { latitude (rad, + north), azimuth (rad, 0 = north, + clockwise) }
   *   aeroJump: true to add Litz aerodynamic jump (needs spin data)
   *   cant: rad, + = rifle rotated clockwise (top to the right); assumes you dial elevation
   *   dragTable: [[mach, cd], ...] when dragModel is 'CUSTOM' (bc = sectional density)
   *   skipLongRun: true to skip the transonic/subsonic run (faster; used by truing etc.)
   * @returns {object}
   *   { points, zeroAngle, density, speedOfSound, sg, transonicRange, subsonicRange }
   *   each point: { range, y, z, spinDrift, v, mach, t, energy, elev, wind }
   *     y      = path vs line of sight (m, + = above)
   *     z      = drift incl. spin (m, + = right)
   *     elev   = correction angle (rad, + = dial up)
   *     wind   = correction angle (rad, + = dial right)
   */
  function solve(input) {
    const atm = atmosphere(input.tempC, input.pressurePa, input.humidity);
    const base = {
      dragModel: input.dragModel,
      dragTable: input.dragTable || null,
      bc: input.bc,
      mv: input.mv,
      sightHeight: input.sightHeight,
      zeroRange: input.zeroRange,
      density: atm.density,
      speedOfSound: atm.speedOfSound
    };
    if (input.zero) {
      const z = input.zero;
      const zatm = atmosphere(
        z.tempC !== undefined ? z.tempC : input.tempC,
        z.pressurePa !== undefined ? z.pressurePa : input.pressurePa,
        z.humidity !== undefined ? z.humidity : input.humidity);
      base.zeroDensity = zatm.density;
      base.zeroSpeedOfSound = zatm.speedOfSound;
      base.zeroMv = z.mv || input.mv;
    }
    const zeroAngle = solveZeroAngle(base);

    // Wind vector from speed and clock (30° per hour; 12 = headwind).
    function windVec(speed, clock) {
      const th = (clock % 12) * Math.PI / 6;
      return [-speed * Math.cos(th), -speed * Math.sin(th)];
    }
    const w0 = windVec(input.windSpeed || 0, input.windClock || 12);
    let zones = null;
    if (input.windZones && input.windZones.length) {
      zones = input.windZones.slice().sort(function (a, b) { return a.toM - b.toM; })
        .map(function (zn) { const v = windVec(zn.speed, zn.clock); return { toM: zn.toM, wx: v[0], wz: v[1] }; });
    }
    let omega = null;
    if (input.coriolis && isFinite(input.coriolis.latitude) && isFinite(input.coriolis.azimuth)) {
      const lat = input.coriolis.latitude;
      const az = input.coriolis.azimuth;
      omega = [EARTH_OMEGA * Math.cos(lat) * Math.cos(az), EARTH_OMEGA * Math.sin(lat),
        -EARTH_OMEGA * Math.cos(lat) * Math.sin(az)];
    }

    const ranges = input.ranges.slice().sort(function (a, b) { return a - b; });
    const maxRange = ranges.length ? ranges[ranges.length - 1] : 0;

    const run = integrate(Object.assign({}, base, {
      boreAngle: zeroAngle,
      gx: -G * Math.sin(input.shotAngle || 0),
      gy: -G * Math.cos(input.shotAngle || 0),
      wx: w0[0],
      wz: w0[1],
      windZones: zones,
      omega: omega,
      ranges: ranges,
      maxRange: maxRange
    }));

    let sg = NaN;
    if (input.spin) {
      sg = millerStability({
        massKg: input.massKg, diameterM: input.spin.diameterM, lengthM: input.spin.lengthM,
        twistM: input.spin.twistM, velocity: input.mv,
        tempC: input.tempC, pressurePa: input.pressurePa
      });
    }

    // Aerodynamic jump (Litz): a crosswind at the muzzle shifts impact
    // vertically by a fixed angle. MOA per mph of crosswind:
    //   0.01·Sg − 0.0024·L + 0.032   (L = bullet length in calibers)
    // Right-hand twist: wind from the right → impact low (from the left → high).
    let jumpRad = 0;
    if (input.aeroJump && input.spin && sg > 0) {
      const lCal = input.spin.lengthM / input.spin.diameterM;
      const moaPerMph = Math.max(0, 0.01 * sg - 0.0024 * lCal + 0.032);
      const firstZone = zones ? zones[0] : { wz: w0[1] };
      const fromRightMph = -firstZone.wz / 0.44704; // wz < 0 when the wind blows from the right
      jumpRad = -(input.spin.rightHand ? 1 : -1) * moaPerMph * fromRightMph * Math.PI / 10800;
    }
    const cant = input.cant || 0;

    const points = run.points.map(function (p) {
      const spin = input.spin ? spinDrift(sg, p.t, input.spin.rightHand) : 0;
      let y = p.y + jumpRad * p.range;
      let z = p.z + spin;
      if (cant) {
        // Canting rotates the bore's rise above the gravity curve (h) about
        // the line of sight: part of it goes sideways, and some height is lost.
        const h = p.range * Math.tan(zeroAngle) - input.sightHeight - p.y;
        z += h * Math.sin(cant);
        y -= h * (1 - Math.cos(cant));
      }
      return {
        range: p.range,
        y: y,
        z: z,
        spinDrift: spin,
        aeroJump: jumpRad * p.range,
        v: p.v,
        mach: p.mach,
        t: p.t,
        energy: 0.5 * input.massKg * p.v * p.v,
        elev: p.range > 0 ? Math.atan2(-y, p.range) : 0,
        wind: p.range > 0 ? Math.atan2(-z, p.range) : 0
      };
    });

    // Transonic / subsonic distances: a separate long, level, no-wind run.
    const longRun = input.skipLongRun ? { transonicRange: NaN, subsonicRange: NaN } :
      integrate(Object.assign({}, base, {
        boreAngle: zeroAngle, gx: 0, gy: -G, wx: 0, wz: 0, ranges: [], maxRange: 4000,
        stopMach: 0.95
      }));

    return {
      points: points,
      zeroAngle: zeroAngle,
      aeroJumpRad: jumpRad,
      density: atm.density,
      speedOfSound: atm.speedOfSound,
      sg: sg,
      transonicRange: longRun.transonicRange,
      subsonicRange: longRun.subsonicRange
    };
  }

  // ---------------------------------------------------------------------------
  // Truing, point-blank range, hit probability
  // ---------------------------------------------------------------------------

  /** Elevation correction (rad) at one range for `input` (no long run). */
  function elevAt(input, rangeM) {
    const r = solve(Object.assign({}, input, { ranges: [rangeM], skipLongRun: true }));
    return r.points.length ? r.points[0].elev : NaN;
  }

  /**
   * Bisection on one input value so the elevation at `rangeM` matches the
   * observed correction `elevRad` (the dial/hold that actually hit centre).
   * Elevation falls as `key` (mv or bc) rises.
   */
  function trueValue(input, key, lo, hi, rangeM, elevRad) {
    const f = function (v) {
      const o = Object.assign({}, input);
      o[key] = v;
      if (key === 'mv' && o.zero) o.zero = Object.assign({}, o.zero, { mv: o.zero.mv ? o.zero.mv * v / input.mv : v });
      return elevAt(o, rangeM) - elevRad;
    };
    let flo = f(lo);
    let fhi = f(hi);
    if (!(flo > 0 && fhi < 0)) return NaN; // observed value is outside the search window
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      const fm = f(mid);
      if (fm > 0) { lo = mid; flo = fm; } else { hi = mid; fhi = fm; }
      if (hi - lo < 1e-4 * mid) break;
    }
    return (lo + hi) / 2;
  }

  /** Muzzle velocity (m/s) that matches an observed elevation at a range. */
  function trueMv(input, rangeM, elevRad) {
    return trueValue(input, 'mv', input.mv * 0.6, input.mv * 1.5, rangeM, elevRad);
  }

  /** BC that matches an observed elevation at a (longer) range. */
  function trueBc(input, rangeM, elevRad) {
    return trueValue(input, 'bc', input.bc * 0.4, input.bc * 2.5, rangeM, elevRad);
  }

  /**
   * Maximum point-blank range: the zero that keeps the bullet within ±radius
   * of the line of sight for as far as possible (level, no wind).
   * @returns {{zeroRange, near, far, apex, apexRange}} metres
   */
  function pointBlank(input, radiusM, maxRangeM) {
    const step = 1;
    const maxR = maxRangeM || 1000;
    const ranges = [];
    for (let r = step; r <= maxR; r += step) ranges.push(r);
    const calm = Object.assign({}, input, { windSpeed: 0, windZones: null, shotAngle: 0, cant: 0,
      coriolis: null, aeroJump: false, skipLongRun: true, ranges: ranges });
    function shape(zero) {
      const pts = solve(Object.assign({}, calm, { zeroRange: zero })).points;
      let apex = -Infinity, apexRange = 0;
      pts.forEach(function (p) { if (p.y > apex) { apex = p.y; apexRange = p.range; } });
      return { pts: pts, apex: apex, apexRange: apexRange };
    }
    // The apex rises with the zero distance: find the zero where apex = radius.
    let lo = 5, hi = Math.min(maxR, 800);
    if (shape(hi).apex < radiusM) hi = maxR;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (shape(mid).apex > radiusM) hi = mid; else lo = mid;
      if (hi - lo < 0.2) break;
    }
    const best = shape(lo);
    let near = 0;
    let far = NaN;
    for (let i = 0; i < best.pts.length; i++) {
      const p = best.pts[i];
      if (p.y >= -radiusM && near === 0) near = p.range;
      if (p.range > best.apexRange && p.y < -radiusM) { far = best.pts[Math.max(0, i - 1)].range; break; }
    }
    return { zeroRange: lo, near: near, far: far, apex: best.apex, apexRange: best.apexRange };
  }

  /** Error function (Abramowitz & Stegun 7.1.26, |error| < 1.5e-7). */
  function erf(x) {
    const sgn = x < 0 ? -1 : 1;
    const ax = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * ax);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t * Math.exp(-ax * ax);
    return sgn * y;
  }

  /**
   * Hit probability on a rectangle centred on the aim point, from the main
   * error sources (normal, independent). Sensitivities come from small
   * changes to the inputs (finite differences), so this is fast.
   * @param {object} input  solver input (ranges are taken from opts.ranges)
   * @param {object} o  { ranges, widthM, heightM, mvSd (m/s), windSd (m/s crosswind),
   *                      rangeSd (m), bcSdFrac (e.g. 0.02), precisionSd (rad, per axis) }
   * @returns {Array<{range, p, sy, sz}>}  p = 0..1; sy/sz = 1-SD miss at the target (m)
   */
  function hitProbability(input, o) {
    const ranges = o.ranges.slice().sort(function (a, b) { return a - b; });
    const extra = ranges.map(function (r) { return r + 5; });
    const run = function (patch) {
      return solve(Object.assign({}, input, patch, { ranges: ranges.concat(extra), skipLongRun: true })).points;
    };
    const base = run({});
    // Shot-to-shot MV spread: the rifle's zero stays where it is, so the
    // zeroing MV is held at its nominal value while this shot's MV changes.
    const dMv = run({ mv: input.mv + 1, zero: Object.assign({}, input.zero || {}, { mv: (input.zero && input.zero.mv) || input.mv }) });
    const dBc = run({ bc: input.bc * 1.01 });
    const calm = run({ windSpeed: 0, windZones: null });
    const cross = run({ windSpeed: 1, windClock: 3, windZones: null });
    const byRange = function (pts, r) { return pts.find(function (p) { return Math.abs(p.range - r) < 1e-6; }); };
    return ranges.map(function (r) {
      const b = byRange(base, r);
      const b5 = byRange(base, r + 5);
      if (!b || !b5) return { range: r, p: NaN, sy: NaN, sz: NaN };
      const yMv = (byRange(dMv, r).y - b.y);                  // m per (m/s)
      const yBc = (byRange(dBc, r).y - b.y) / 0.01;           // m per 100 % BC
      const zW = (byRange(cross, r).z - byRange(calm, r).z);  // m per (m/s) crosswind
      // Range error: the hold is set for r but the target is at r ± δ.
      const yR = (b5.elev - b.elev) / 5 * r;                  // m per m of range error
      const prec = (o.precisionSd || 0) * r;
      const sy = Math.sqrt(Math.pow(yMv * (o.mvSd || 0), 2) + Math.pow(yBc * (o.bcSdFrac || 0), 2) +
        Math.pow(yR * (o.rangeSd || 0), 2) + prec * prec);
      const sz = Math.sqrt(Math.pow(zW * (o.windSd || 0), 2) + prec * prec);
      const px = sz > 0 ? erf(o.widthM / 2 / (Math.SQRT2 * sz)) : 1;
      const py = sy > 0 ? erf(o.heightM / 2 / (Math.SQRT2 * sy)) : 1;
      return { range: r, p: px * py, sy: sy, sz: sz };
    });
  }

  const Ballistics = {
    G: G,
    DRAG_TABLES: DRAG_TABLES,
    dragCoefficient: dragCoefficient,
    pressureFromAltitude: pressureFromAltitude,
    saturationVaporPressure: saturationVaporPressure,
    atmosphere: atmosphere,
    millerStability: millerStability,
    spinDrift: spinDrift,
    barrelVelocity: barrelVelocity,
    solve: solve,
    trueMv: trueMv,
    trueBc: trueBc,
    pointBlank: pointBlank,
    hitProbability: hitProbability,
    erf: erf
  };

  // `module.exports` exists only in Node; in the browser we attach a global.
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Ballistics;
  } else {
    root.Ballistics = Ballistics;
  }
})(this);
