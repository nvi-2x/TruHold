/*
 * app.js — the user interface. Reads inputs, calls Ballistics.solve, draws
 * the hold card, reticle, DOPE table and graphs, and saves profiles.
 *
 * How inputs work: every input has data-bind="root.path.to.value" and
 * data-kind="range|drop|velocity|...". The app keeps values in SI; when an
 * input changes we convert from display units to SI and store it. When the
 * unit system changes we simply re-render every input from the SI values.
 *
 * Roots used in data-bind:
 *   state.*  app settings (target, wind, environment, table/graph options)
 *   rifle.*  the selected rifle profile
 *   load.*   the selected custom load (only when a custom load is selected)
 */
(function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // Storage (localStorage can throw: private mode, disabled, full)
  // ---------------------------------------------------------------------------
  const KEYS = {
    state: 'ballistics.state.v1',
    rifles: 'ballistics.rifles.v1',
    loads: 'ballistics.loads.v1'
  };

  let resetting = false; // set by "Reset to defaults": stop saving until the reload

  const Store = {
    get: function (key, fallback) {
      try {
        const raw = window.localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
      } catch (e) {
        return fallback;
      }
    },
    set: function (key, value) {
      if (resetting) return;
      try {
        window.localStorage.setItem(key, JSON.stringify(value));
      } catch (e) {
        // Storage unavailable: the app keeps working, just without saving.
      }
    }
  };

  // ---------------------------------------------------------------------------
  // Constants and helpers
  // ---------------------------------------------------------------------------
  const IN = 0.0254;
  const YD = 0.9144;
  const FPS = 0.3048;
  const GRAIN = 0.00006479891;
  const MPH = 0.44704;
  const MAX_ROWS = 400;

  function $(id) { return document.getElementById(id); }

  function uid(prefix) {
    return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

  /** Fill in anything missing in `saved` from `defaults` (nested objects too). */
  function withDefaults(defaults, saved) {
    const out = clone(defaults);
    if (!saved || typeof saved !== 'object') return out;
    Object.keys(saved).forEach(function (k) {
      const d = defaults[k];
      if (d && typeof d === 'object' && !Array.isArray(d)) out[k] = withDefaults(d, saved[k]);
      else if (saved[k] !== undefined) out[k] = saved[k];
    });
    return out;
  }

  function findCaliber(id) {
    return Library.CALIBERS.find(function (c) { return c.id === id; }) || Library.CALIBERS[0];
  }

  function findPlatform(id) {
    return Library.PLATFORMS.find(function (p) { return p.id === id; }) || Library.PLATFORMS[0];
  }

  // ---------------------------------------------------------------------------
  // Data: state, rifles, custom loads
  // ---------------------------------------------------------------------------
  const DEFAULT_STATE = {
    units: { system: 'imperial', angle: 'moa' },   // MOA: matches the default red dot
    theme: 'auto',         // auto | dark | light
    palette: 'standard',   // standard | tan | olive
    rifleId: null,
    target: { rangeM: 100 * YD },
    wind: { speedMs: 0, clock: 3 },                // calm until the user sets the wind
    env: {
      tempC: 15, humidity: 0, pressureMode: 'altitude', // ICAO standard, same as ammo box data
      altitudeM: 0, pressurePa: 101325, angleDeg: 0,
      cantDeg: 0,                               // scope cant, + = rotated right
      powderFollowsAir: true, powderTempC: 15,  // powder temperature for MV
      coriolis: false, latitudeDeg: 40, azimuthDeg: 0
    },
    spinEnabled: true,
    aeroJump: true,
    showTarget: true,      // draw a USPSA target on the reticle
    showRangeLabels: false, // label reticle hash marks with the range they hold for
    moving: { speedMs: 0, dir: 'right' },
    windZones: {
      enabled: false,
      zones: [
        { toM: 300 * YD, speedMs: 10 * MPH, clock: 3 },
        { toM: 600 * YD, speedMs: 10 * MPH, clock: 3 },
        { toM: 0, speedMs: 10 * MPH, clock: 3 }   // far zone: beyond the middle one
      ]
    },
    targets: { list: '200, 300, 400, 500, 600' },   // display units
    truing: { rangeM: 600 * YD, elev: 0 },          // elev in rad
    hit: { target: 'uspsa-a', widthM: 6 * IN, heightM: 11 * IN, mvSdMs: 10 * FPS,
      windSdMs: 2 * MPH, rangeSdM: 5 * YD, bcSdPct: 2, groupMoa: 1 },
    mpbr: { diameterM: 8 * IN },
    ranging: { sizeM: 18 * IN, reading: 0.001 },    // reading in rad
    dope: { intervalM: 50 * YD, maxM: 600 * YD },
    chart: { intervalM: 25 * YD, maxM: 600 * YD, kind: 'path' },
    panels: {}
  };

  /**
   * Optic settings for a reticle: { id, mag, calMag }.
   *   mag    = zoom the reticle is viewed at (any power, like the scope's ring)
   *   calMag = SFP only: the power at which the reticle subtensions are true
   */
  function opticFor(id) {
    const def = Reticles.find(id);
    return { id: id, mag: def.zoom || 1, calMag: def.cal || null };
  }

  function defaultOptic(platformId) {
    return opticFor(Reticles.DEFAULT_FOR_PLATFORM[platformId] || 'lr-ffp-hash');
  }

  /**
   * A new rifle. Only caliber and platform are needed; anything else left out
   * gets the caliber's / platform's defaults (inches and yards in `opts`).
   */
  function makeRifle(opts) {
    const cal = findCaliber(opts.caliber);
    const plat = findPlatform(opts.platform);
    const first = Library.LOADS.find(function (l) { return l.caliber === cal.id; });
    const optic = opts.optic ? opticFor(opts.optic) : defaultOptic(plat.id);
    if (opts.mag) optic.mag = opts.mag;
    return upgradeRifle({
      id: uid('rifle-'),
      name: opts.name || 'New rifle',
      platform: plat.id,
      caliber: cal.id,
      barrelM: (opts.barrelIn || 24) * IN,
      twistM: (opts.twistIn || cal.twist) * IN,
      twistDir: 'right',
      sightHeightM: (opts.sightHeightIn || plat.sightHeight) * IN,
      zeroRangeM: (opts.zeroYd || 100) * YD,
      clickValue: opts.clickValue || 0.1,
      clickUnit: opts.clickUnit || 'mil',
      loadId: opts.loadId || (first ? first.id : null),
      chronoMv: {},          // loadId → measured MV (m/s) in this rifle
      optic: optic
    });
  }

  /**
   * Add any settings newer versions expect to a rifle (saved or imported).
   *   zeroEnv: weather on the day it was zeroed
   *   powder:  MV change per degree of powder temperature, and the powder
   *            temperature the MV (estimate or chrono) applies at
   *   trueBc:  loadId → BC found by truing (overrides the published BC)
   */
  function upgradeRifle(r) {
    r.zeroEnv = Object.assign({ enabled: false, tempC: 15, altitudeM: 0, humidity: 0 }, r.zeroEnv || {});
    r.powder = Object.assign({ sensMs: 0, refTempC: 15 }, r.powder || {});
    r.trueBc = r.trueBc && typeof r.trueBc === 'object' ? r.trueBc : {};
    r.chronoMv = r.chronoMv && typeof r.chronoMv === 'object' ? r.chronoMv : {};
    // Scope mount: rail angle ('0' | '20' | '30' | '40' MOA or 'custom') and the
    // scope's total elevation travel (rad, 0 = not entered).
    r.mount = Object.assign({ rail: '0', customRad: 0, travelRad: 0 }, r.mount || {});
    return r;
  }

  /** A new rifle from one of Library.PRESETS. */
  function rifleFromPreset(p) {
    const id = Library.loadId(p.caliber, p.load);
    return makeRifle(Object.assign({}, p, { loadId: findLoad(id) ? id : null }));
  }

  const state = withDefaults(DEFAULT_STATE, Store.get(KEYS.state, null));
  let customLoads = Store.get(KEYS.loads, []);
  if (!Array.isArray(customLoads)) customLoads = [];
  let rifles = Store.get(KEYS.rifles, null);
  if (!Array.isArray(rifles) || rifles.length === 0) {
    // First run (nothing saved in this browser): start with every preset gun,
    // the standard 16" AR-15 selected. Saved guns live only in this browser's
    // localStorage, never in the app's files, so they are never published.
    rifles = Library.PRESETS.map(rifleFromPreset);
    const start = Library.PRESETS.findIndex(function (p) { return p.id === 'ar15-16-rds'; });
    state.rifleId = rifles[Math.max(0, start)].id;
  }
  rifles.forEach(upgradeRifle);
  if (!rifles.some(function (r) { return r.id === state.rifleId; })) state.rifleId = rifles[0].id;

  function save() {
    Store.set(KEYS.state, state);
    Store.set(KEYS.rifles, rifles);
    Store.set(KEYS.loads, customLoads);
  }

  function currentRifle() {
    return rifles.find(function (r) { return r.id === state.rifleId; }) || rifles[0];
  }

  function findLoad(id) {
    return Library.LOADS.find(function (l) { return l.id === id; }) ||
      customLoads.find(function (l) { return l.id === id; }) || null;
  }

  function isCustom(load) { return !!load && load.id.indexOf('custom:') === 0; }

  function currentCustomLoad() {
    const l = findLoad(currentRifle().loadId);
    return isCustom(l) ? l : null;
  }

  /** Make sure the rifle's selected load exists and matches its caliber. */
  function ensureLoad(rifle) {
    const l = findLoad(rifle.loadId);
    if (l && l.caliber === rifle.caliber) return;
    const lib = Library.LOADS.find(function (x) { return x.caliber === rifle.caliber; });
    const own = customLoads.find(function (x) { return x.caliber === rifle.caliber; });
    rifle.loadId = lib ? lib.id : (own ? own.id : null);
  }

  /**
   * The load's reference velocity (m/s) and the barrel it was measured in (m).
   * Library loads: factory MV and test barrel. Custom loads: what the user
   * entered (the reference barrel defaults to the rifle's own barrel).
   */
  function loadReference(load, rifle) {
    if (isCustom(load)) {
      return { mv: load.mvMs, barrelM: load.refBarrelM > 0 ? load.refBarrelM : rifle.barrelM };
    }
    return { mv: load.mv * FPS, barrelM: load.refBarrel * IN };
  }

  /** Estimated MV (m/s) of `load` from a barrel of `barrelM`, for this rifle's caliber. */
  function estimateMv(load, rifle, barrelM) {
    const cal = findCaliber(rifle.caliber);
    const ref = loadReference(load, rifle);
    return Ballistics.barrelVelocity(ref.mv, ref.barrelM, barrelM, cal.caseCap, cal.diameter * IN);
  }

  /** Everything the solver needs about the bullet and its velocity, in SI. */
  function loadSpec(rifle) {
    const load = findLoad(rifle.loadId);
    if (!load) return null;
    const cal = findCaliber(rifle.caliber);
    let spec;
    if (isCustom(load)) {
      spec = {
        name: load.name, model: load.model, bc: load.bc, weightKg: load.weightKg,
        diameterM: load.diameterM || cal.diameter * IN, lengthM: load.lengthM, library: null
      };
      if (load.model === 'CUSTOM') {
        // A measured drag curve is the bullet's own Cd, so the solver's "BC"
        // becomes its sectional density (lb/in²).
        spec.dragTable = parseDragCurve(load.dragText).table;
        const dIn = spec.diameterM / IN;
        spec.bc = spec.weightKg > 0 && dIn > 0 ? (spec.weightKg / 0.45359237) / (dIn * dIn) : NaN;
      }
    } else {
      spec = {
        name: load.name, model: load.model, bc: load.model === 'G7' ? load.g7 : load.g1,
        weightKg: load.weight * GRAIN, diameterM: cal.diameter * IN, lengthM: load.length * IN,
        library: load
      };
    }
    spec.load = load;
    spec.mvEstimate = estimateMv(load, rifle, rifle.barrelM);
    // A velocity the user typed in (chronograph or known) beats the estimate.
    const own = rifle.chronoMv && rifle.chronoMv[load.id];
    spec.chrono = own > 0;
    spec.mv = spec.chrono ? own : spec.mvEstimate;
    // Truing can replace the BC for this rifle and load.
    const trued = rifle.trueBc && rifle.trueBc[load.id];
    if (trued > 0) { spec.publishedBc = spec.bc; spec.bc = trued; spec.trued = true; }
    // Powder temperature: today's MV = MV at its reference temp + sensitivity × ΔT.
    spec.mvToday = mvAtPowderTemp(spec.mv, rifle, powderTemp());
    return spec;
  }

  function powderTemp() {
    return state.env.powderFollowsAir ? state.env.tempC : state.env.powderTempC;
  }

  function mvAtPowderTemp(mv, rifle, tempC) {
    const p = rifle.powder || {};
    return mv + (p.sensMs || 0) * (tempC - (isFinite(p.refTempC) ? p.refTempC : 15));
  }

  /** "Mach, Cd" lines → sorted table. Returns { table|null, error, count }. */
  function parseDragCurve(text) {
    const rows = [];
    String(text || '').split(/\r?\n/).forEach(function (line) {
      const nums = line.split(/[\s,;\t]+/).map(parseFloat).filter(isFinite);
      if (nums.length >= 2 && nums[0] >= 0 && nums[1] > 0) rows.push([nums[0], nums[1]]);
    });
    rows.sort(function (a, b) { return a[0] - b[0]; });
    if (rows.length < 2) return { table: null, count: rows.length, error: 'Enter at least 2 lines of "Mach, Cd".' };
    return { table: rows, count: rows.length, error: '' };
  }

  /** Pressure standard and max average pressure (psi) for a load. */
  function loadPressure(load, rifle) {
    const pressures = findCaliber(rifle.caliber).pressures || {};
    const keyName = (load && load.pressure) || Object.keys(pressures)[0];
    return { name: keyName, psi: pressures[keyName] };
  }

  // ---------------------------------------------------------------------------
  // Binding inputs ↔ SI values
  // ---------------------------------------------------------------------------
  function resolve(path) {
    const parts = path.split('.');
    const roots = { state: state, rifle: currentRifle(), load: currentCustomLoad() };
    let obj = roots[parts[0]];
    for (let i = 1; i < parts.length - 1 && obj; i++) obj = obj[parts[i]];
    return { obj: obj, key: parts[parts.length - 1] };
  }

  const sys = function () { return state.units.system; };
  const ang = function () { return state.units.angle; };

  /** SI value → text for an input box (a bit more precision than display). */
  function inputText(kind, v) {
    if (v === null || v === undefined || !isFinite(v)) return '';
    if (kind === 'number') return String(parseFloat(Number(v).toFixed(4)));
    if (kind === 'percent') return String(Math.round(v * 100));
    if (kind === 'angle') return String(parseFloat((v * Units.ANGLE[ang()].perRad).toFixed(3)));
    const d = Units.decimals(kind, sys()) + 2;
    return String(parseFloat(Units.fromSI(kind, v, sys()).toFixed(d)));
  }

  /** Input box text → SI value (NaN if not a number). */
  function parseInput(kind, text) {
    const n = parseFloat(text);
    if (!isFinite(n)) return NaN;
    if (kind === 'number') return n;
    if (kind === 'percent') return Math.max(0, Math.min(100, n)) / 100;
    if (kind === 'angle') return n / Units.ANGLE[ang()].perRad;
    return Units.toSI(kind, n, sys());
  }

  function renderInputs() {
    opticOf(currentRifle());
    document.querySelectorAll('[data-bind]').forEach(function (el) {
      const r = resolve(el.dataset.bind);
      if (!r.obj) return;
      const v = r.obj[r.key];
      const kind = el.dataset.kind;
      if (kind === 'bool') el.checked = !!v;
      else if (kind === 'text') el.value = v == null ? '' : v;
      else el.value = inputText(kind, v);
    });
    document.querySelectorAll('[data-unit]').forEach(function (el) {
      el.textContent = Units.label(el.dataset.unit, sys());
    });
    const station = state.env.pressureMode === 'station';
    $('alt-field').hidden = station;
    $('pressure-field').hidden = !station;
    renderVisibility();

    document.querySelectorAll('[data-units]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.units === sys()));
    });
    document.querySelectorAll('[data-angle]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.angle === ang()));
    });
    document.querySelectorAll('[data-chart]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.chart === state.chart.kind));
    });
    $('clock-value').textContent = state.wind.clock + " o'clock";
    drawClock();
  }

  function onInput(e) {
    const el = e.target;
    if (!el.dataset || !el.dataset.bind) return;
    const path = el.dataset.bind;
    const kind = el.dataset.kind;
    const r = resolve(path);
    if (!r.obj) return;

    let v;
    if (kind === 'bool') v = el.checked;
    else if (kind === 'text') v = el.value;
    else {
      v = parseInput(kind, el.value);
      if (isNaN(v)) return; // half-typed number: wait for more input
    }
    if (r.obj[r.key] === v) return;
    r.obj[r.key] = v;

    // Side effects of a few specific fields.
    const rifle = currentRifle();
    if (path === 'rifle.caliber') {
      rifle.twistM = findCaliber(v).twist * IN;
      ensureLoad(rifle);
      renderLoadSelect(); // also re-renders the inputs (twist)
      toast('Twist set to the common 1:' + findCaliber(v).twist + '" for this caliber. Adjust it to your barrel.');
    } else if (path === 'rifle.platform') {
      rifle.sightHeightM = findPlatform(v).sightHeight * IN;
      rifle.optic = defaultOptic(v);
      renderInputs();
      toast('Sight height and optic set to the platform defaults. Adjust them to your setup.');
    } else if (path === 'rifle.optic.id') {
      // Keep the zoom the user set (like turning the power ring stays put);
      // red dots stop at 6x, about the most a magnifier gives.
      const keepMag = rifle.optic && rifle.optic.mag > 0 ? rifle.optic.mag : null;
      rifle.optic = opticFor(v);
      if (keepMag) {
        rifle.optic.mag = Reticles.find(v).style === 'dot' ? Math.min(keepMag, 6) : keepMag;
      }
      renderInputs();
    } else if (path === 'state.palette') {
      applyTheme();
    } else if (path === 'rifle.name') {
      renderRifleSelects();
    } else if (path === 'load.name') {
      renderLoadSelect();
    } else if (path === 'state.env.pressureMode') {
      renderInputs();
    }
    save();
    schedule();
  }

  // ---------------------------------------------------------------------------
  // Selects: rifles, platforms, calibers, loads
  // ---------------------------------------------------------------------------
  function fillSelect(select, items, selected) {
    select.textContent = '';
    items.forEach(function (it) {
      const opt = new Option(it.label, it.value); // Option() escapes text safely
      select.add(opt);
    });
    select.value = selected;
  }

  function renderRifleSelects() {
    const items = rifles.map(function (r) { return { label: r.name || '(unnamed)', value: r.id }; });
    fillSelect($('quick-rifle'), items, state.rifleId);
    fillSelect($('rifle-select'), items, state.rifleId);
  }

  function renderStaticSelects() {
    fillSelect($('preset-select'), [{ label: 'Choose a preset…', value: '' }].concat(
      Library.PRESETS.map(function (p) { return { label: p.name, value: p.id }; })), '');
    fillSelect($('platform-select'),
      Library.PLATFORMS.map(function (p) { return { label: p.name, value: p.id }; }), '');
    fillSelect($('caliber-select'),
      Library.CALIBERS.map(function (c) { return { label: c.name, value: c.id }; }), '');
    // Optics, grouped (pistol red dot, AR red dot, LPVO, ...).
    const optic = $('optic-select');
    optic.textContent = '';
    Reticles.GROUPS.forEach(function (group) {
      const g = document.createElement('optgroup');
      g.label = group;
      Reticles.RETICLES.filter(function (r) { return r.group === group; })
        .forEach(function (r) { g.appendChild(new Option(r.name, r.id)); });
      optic.appendChild(g);
    });
  }

  function renderLoadSelect() {
    const rifle = currentRifle();
    const select = $('load-select');
    select.textContent = '';
    const lib = Library.LOADS.filter(function (l) { return l.caliber === rifle.caliber; });
    const own = customLoads.filter(function (l) { return l.caliber === rifle.caliber; });
    // One group per load type (Ball / FMJ, Match, Hunting, ...).
    Library.LOAD_TYPES.forEach(function (type) {
      const ofType = lib.filter(function (l) { return l.type === type; });
      if (!ofType.length) return;
      const g = document.createElement('optgroup');
      g.label = type;
      ofType.forEach(function (l) {
        g.appendChild(new Option(l.name + (l.pressure ? ' · ' + l.pressure : ''), l.id));
      });
      select.appendChild(g);
    });
    if (own.length) {
      const g = document.createElement('optgroup');
      g.label = 'My loads';
      own.forEach(function (l) { g.appendChild(new Option(l.name || '(unnamed load)', l.id)); });
      select.appendChild(g);
    }
    if (!lib.length && !own.length) select.add(new Option('No loads — add a custom load', ''));
    select.value = rifle.loadId || '';

    const custom = currentCustomLoad();
    $('custom-load-fields').hidden = !custom;
    $('load-del').hidden = !custom;
    renderInputs();
  }

  function renderLoadInfo(spec, rifle) {
    const el = $('load-info');
    if (!spec) { el.textContent = 'Pick a load or add a custom one.'; return; }
    const v = function (x) { return Units.format('velocity', x, sys()) + ' ' + Units.label('velocity', sys()); };
    const len = function (m) { return Units.format('barrel', m, sys()) + ' ' + Units.label('barrel', sys()); };
    const p = loadPressure(spec.load, rifle);
    const pressure = p.psi
      ? 'Pressure: ' + p.name + ', max avg ' + p.psi.toLocaleString('en-US') + ' psi' +
        ' (' + Math.round(p.psi * 0.0689476).toLocaleString('en-US') + ' bar).'
      : '';
    const parts = [];
    if (spec.library) {
      const l = spec.library;
      parts.push(l.type + ' · ' + l.weight + ' gr · ' + (l.g7 ? 'G7 ' + l.g7.toFixed(3) + ' / ' : '') +
        'G1 ' + l.g1.toFixed(3) + '.');
      parts.push('Factory ' + v(l.mv * FPS) + ' from a ' + len(l.refBarrel * IN) + ' test barrel.');
      parts.push(pressure);
      parts.push('Built-in data is not yet verified: check the box and chrono your rifle.');
    } else {
      parts.push('Custom load: ' + v(spec.load.mvMs) + ' from a ' +
        len(loadReference(spec.load, rifle).barrelM) + ' barrel.');
      parts.push(pressure);
    }
    el.textContent = parts.filter(Boolean).join(' ');
  }

  /**
   * The muzzle velocity box: shows your own value if you typed one, otherwise
   * the estimate for your barrel. Plus the "MV by barrel length" table.
   */
  function renderMvPanel(spec, rifle) {
    const input = $('mv-input');
    const status = $('mv-status');
    const table = $('mv-table');
    if (!spec) {
      input.value = '';
      status.textContent = '';
      table.innerHTML = '';
      $('mv-reset').hidden = true;
      return;
    }
    const s = sys();
    const len = function (m) { return Units.format('barrel', m, s) + ' ' + Units.label('barrel', s); };
    if (document.activeElement !== input) {
      // Your own value exactly as typed; the estimate rounded like a chrono reading.
      input.value = spec.chrono ? inputText('velocity', spec.mv) : Units.format('velocity', spec.mv, s);
    }
    $('mv-reset').hidden = !spec.chrono;
    status.textContent = spec.chrono
      ? 'Your value. Estimate for your ' + len(rifle.barrelM) + ' barrel: ' +
        Units.format('velocity', spec.mvEstimate, s) + ' ' + Units.label('velocity', s) + '.'
      : 'Auto: estimated for your ' + len(rifle.barrelM) + ' barrel. Type your chrono value to override.';
    input.classList.toggle('is-estimate', !spec.chrono);

    // Reference table: common barrel lengths for this kind of cartridge,
    // plus the rifle's own barrel, highlighted.
    const kind = findCaliber(rifle.caliber).kind;
    const lengths = (Library.BARREL_TABLE[kind] || Library.BARREL_TABLE.rifle).map(function (x) { return x * IN; });
    if (!lengths.some(function (L) { return Math.abs(L - rifle.barrelM) < 0.001; })) lengths.push(rifle.barrelM);
    lengths.sort(function (a, b) { return a - b; });
    const html = ['<thead><tr><th scope="col">Barrel (' + Units.label('barrel', s) + ')</th><th scope="col">Est. MV (' +
      Units.label('velocity', s) + ')</th><th scope="col"></th></tr></thead><tbody>'];
    lengths.forEach(function (L) {
      const mine = Math.abs(L - rifle.barrelM) < 0.001;
      html.push('<tr' + (mine ? ' class="is-target"' : '') + '><th scope="row">' +
        Units.format('barrel', L, s) + '</th><td>' +
        Units.format('velocity', estimateMv(spec.load, rifle, L), s) + '</td><td>' +
        (mine ? 'your barrel' : '<button type="button" class="link-btn" data-barrel="' + L + '">use</button>') +
        '</td></tr>');
    });
    html.push('</tbody>');
    table.innerHTML = html.join('');
  }

  // ---------------------------------------------------------------------------
  // Solving
  // ---------------------------------------------------------------------------
  let pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    // requestAnimationFrame: run once before the next screen repaint, so many
    // quick keystrokes only trigger one calculation.
    window.requestAnimationFrame(function () { pending = false; compute(); });
  }

  function rangeList(interval, max) {
    const out = [];
    if (!(interval > 0) || !(max > 0)) return out;
    const n = Math.min(MAX_ROWS, Math.floor(max / interval + 1e-9));
    for (let i = 0; i <= n; i++) out.push(i * interval);
    return out;
  }

  const key = function (r) { return r.toFixed(4); };

  function currentPressure() {
    return state.env.pressureMode === 'station'
      ? state.env.pressurePa
      : Ballistics.pressureFromAltitude(state.env.altitudeM || 0);
  }

  function compute() {
    const rifle = currentRifle();
    const spec = loadSpec(rifle);
    renderLoadInfo(spec, rifle);
    renderMvPanel(spec, rifle);
    renderEnvHint();
    renderPanelHints(spec, rifle);
    renderVisibility();

    const problem = !spec ? 'Pick a load.' :
      !(spec.bc > 0) ? 'Enter a BC.' :
      !(spec.mv > 0) ? 'Enter a muzzle velocity.' :
      !(spec.weightKg > 0) ? 'Enter a bullet weight.' :
      !(rifle.zeroRangeM > 0) ? 'Enter a zero range.' :
      !(rifle.sightHeightM >= 0) ? 'Enter a sight height.' : '';
    const curveProblem = spec && spec.model === 'CUSTOM' && !spec.dragTable ? 'Enter a drag curve (Mach, Cd lines).' : '';
    if (problem || curveProblem) { showProblem(problem || curveProblem); return; }

    const dopeRanges = rangeList(state.dope.intervalM, state.dope.maxM);
    const chartRanges = rangeList(state.chart.intervalM, state.chart.maxM);
    const target = Math.max(0, state.target.rangeM || 0);

    const input = buildInput(rifle, spec, [target].concat(dopeRanges, chartRanges));

    let result;
    try {
      result = Ballistics.solve(input);
    } catch (err) {
      showProblem('Could not solve: ' + err.message);
      return;
    }
    const byRange = new Map(result.points.map(function (p) { return [key(p.range), p]; }));
    const pick = function (list) {
      return list.map(function (r) { return byRange.get(key(r)); }).filter(Boolean);
    };

    const tp = byRange.get(key(target));
    const travel = dialTravel(rifle, result.zeroAngle);
    prepareHoldExtras(input, tp);
    renderHold(tp, spec, rifle);
    renderTravel(travel, tp, pick(dopeRanges), rifle);
    renderBrackets(input, tp, rifle);
    renderOpenPanels(input, spec, rifle);
    renderTable(pick(dopeRanges), rifle, target, result.subsonicRange, travel);
    renderChart(pick(chartRanges), target);
    renderReadouts(result, spec, rifle);
  }

  /** Rail / mount angle (rad): the scope tilted nose-down relative to the bore. */
  function railRad(rifle) {
    const m = rifle.mount || {};
    if (m.rail === 'custom') return Math.max(0, m.customRad || 0);
    return (parseFloat(m.rail) || 0) * Math.PI / 10800;
  }

  /**
   * How far the turret can still dial once zeroed (rad), or null if the
   * scope's travel isn't entered. Assumes the scope's adjustment is centred
   * when it sits parallel to the bore (real rings and receivers vary by a
   * few MOA). The bore must point up `zeroAngle` relative to the line of
   * sight; a rail already tilts it up by `rail`, so zeroing uses
   * (rail − zeroAngle) of DOWN adjustment, which adds that much to UP travel.
   * A rail doesn't change any holds: the zero absorbs it.
   */
  function dialTravel(rifle, zeroAngle) {
    const total = rifle.mount && rifle.mount.travelRad;
    if (!(total > 0) || !isFinite(zeroAngle)) return null;
    const half = total / 2;
    const downAtZero = railRad(rifle) - zeroAngle; // + = dialled down to zero
    return {
      up: half + downAtZero,
      down: half - downAtZero,
      downAtZero: downAtZero,
      canZero: Math.abs(downAtZero) <= half
    };
  }

  function renderTravel(travel, p, dopePoints, rifle) {
    const line = $('travel-line');
    const note = $('travel-note');
    line.hidden = true;
    const a = ang();
    const d = Units.ANGLE[a].decimals;
    const fmtA = function (rad) { return Units.angleFromRad(rad, a).toFixed(d) + ' ' + Units.ANGLE[a].label; };
    if (!travel) {
      note.textContent = railRad(rifle) > 0
        ? 'A canted rail doesn\'t change your holds (the zero absorbs it). Enter the scope\'s total elevation travel to see how far you can dial.'
        : 'Enter the scope\'s total elevation travel (spec sheet, 0 = off) to see how far you can dial before holding over.';
      return;
    }
    if (!travel.canZero) {
      const msg = travel.downAtZero > 0
        ? 'This rail needs about ' + fmtA(travel.downAtZero) + ' of down adjustment to zero, more than half the scope\'s travel. You may not be able to zero: try a flatter rail.'
        : 'Zeroing needs about ' + fmtA(-travel.downAtZero) + ' of up adjustment, more than half the scope\'s travel. A canted rail would help.';
      note.textContent = msg;
      line.textContent = msg;
      line.hidden = false;
      return;
    }
    const s = sys();
    const runsOut = dopePoints.find(function (q) { return q.elev > travel.up; });
    note.textContent = 'After zeroing: about ' + fmtA(travel.up) + ' up and ' + fmtA(travel.down) + ' down left on the turret' +
      (runsOut ? '; dialing runs out before ' + Units.format('range', runsOut.range, s) + ' ' + Units.label('range', s) : '') +
      '. Estimate: rings and receivers vary by a few MOA. Your holds are not affected by the rail.';
    if (p && p.elev <= travel.up && $('elev-sub').textContent) {
      $('elev-sub').textContent += ' · ' + fmtA(travel.up - p.elev) + ' dial left';
    }
    if (p && p.elev > travel.up) {
      line.textContent = 'PAST DIAL TRAVEL: dial UP ' + fmtA(travel.up) + ' (' + clickCount(travel.up, rifle) +
        ' clicks, max), then hold ' + fmtA(p.elev - travel.up) + ' more on the reticle.';
      line.hidden = false;
    }
  }

  /**
   * Solver input for the current rifle, load and conditions (all SI).
   * One place, so the hold card, tools, truing and range card agree.
   */
  function buildInput(rifle, spec, ranges) {
    const useSpin = state.spinEnabled && spec.diameterM > 0 && spec.lengthM > 0 && rifle.twistM > 0;
    const env = state.env;
    const input = {
      dragModel: spec.model,
      dragTable: spec.dragTable || null,
      bc: spec.bc,
      mv: spec.mvToday,
      massKg: spec.weightKg,
      sightHeight: rifle.sightHeightM,
      zeroRange: rifle.zeroRangeM,
      tempC: env.tempC,
      pressurePa: currentPressure(),
      humidity: env.humidity,
      shotAngle: (env.angleDeg || 0) * Math.PI / 180,
      windSpeed: state.wind.speedMs || 0,
      windClock: state.wind.clock,
      spin: useSpin ? {
        twistM: rifle.twistM, rightHand: rifle.twistDir !== 'left',
        diameterM: spec.diameterM, lengthM: spec.lengthM
      } : null,
      aeroJump: !!state.aeroJump,
      cant: (env.cantDeg || 0) * Math.PI / 180,
      ranges: ranges
    };
    const z = rifle.zeroEnv;
    if (z && z.enabled) {
      input.zero = {
        tempC: z.tempC, humidity: z.humidity,
        pressurePa: Ballistics.pressureFromAltitude(z.altitudeM || 0),
        mv: mvAtPowderTemp(spec.mv, rifle, z.tempC)
      };
    }
    if (state.windZones.enabled) {
      const zs = state.windZones.zones;
      input.windZones = [
        { toM: zs[0].toM, speed: zs[0].speedMs, clock: zs[0].clock },
        { toM: Math.max(zs[0].toM, zs[1].toM), speed: zs[1].speedMs, clock: zs[1].clock },
        { toM: 1e9, speed: zs[2].speedMs, clock: zs[2].clock }
      ];
    }
    if (env.coriolis && isFinite(env.latitudeDeg) && isFinite(env.azimuthDeg)) {
      input.coriolis = { latitude: env.latitudeDeg * Math.PI / 180, azimuth: env.azimuthDeg * Math.PI / 180 };
    }
    return input;
  }

  // Extras for the reticle: moving-target lead and the hold-vs-range curve.
  let holdExtras = { leadRad: 0, holdCurve: null };

  function prepareHoldExtras(input, p) {
    holdExtras = { leadRad: 0, holdCurve: null };
    if (p && state.moving.speedMs > 0 && p.range > 0) {
      // Aim ahead by the distance the target moves during the flight.
      holdExtras.leadRad = Math.atan2(state.moving.speedMs * p.t, p.range) * (state.moving.dir === 'left' ? -1 : 1);
    }
    if (state.showRangeLabels) {
      const s = sys();
      const step = Units.toSI('range', 5, s);
      const ranges = [];
      for (let r = step; r <= Units.toSI('range', 2000, s); r += step) ranges.push(r);
      try {
        const pts = Ballistics.solve(Object.assign({}, input, { ranges: ranges, skipLongRun: true })).points;
        holdExtras.holdCurve = pts.map(function (q) {
          return { r: Units.fromSI('range', q.range, s), e: Units.angleFromRad(q.elev, ang()) };
        });
      } catch (err) { holdExtras.holdCurve = null; }
    }
  }

  /** Full-value wind holds (3 o'clock) at each range, from a calm and a 1-unit run. */
  function bracketSpeeds() {
    return sys() === 'imperial' ? [5, 10, 15, 20].map(function (v) { return v * MPH; }) : [2, 4, 6, 8];
  }

  function windPerSpeed(input, ranges) {
    const opts = { ranges: ranges, skipLongRun: true, windZones: null, spin: null, aeroJump: false, cant: 0, coriolis: null };
    const calm = Ballistics.solve(Object.assign({}, input, opts, { windSpeed: 0 })).points;
    const ref = Ballistics.solve(Object.assign({}, input, opts, { windSpeed: 1, windClock: 3 })).points;
    const out = new Map();
    calm.forEach(function (c, i) {
      // Drift is close to linear in crosswind speed: rad of hold per m/s.
      if (ref[i] && c.range > 0) out.set(key(c.range), Math.abs(Math.atan2(c.z - ref[i].z, c.range)));
    });
    return out;
  }

  function renderBrackets(input, p, rifle) {
    const el = $('wind-brackets');
    const lead = $('lead-line');
    lead.hidden = true;
    if (!p || !(p.range > 0)) { el.textContent = ''; return; }
    const s = sys();
    const d = Units.ANGLE[ang()].decimals;
    let per;
    try { per = windPerSpeed(input, [p.range]).get(key(p.range)); } catch (err) { per = NaN; }
    if (isFinite(per)) {
      el.textContent = 'Wind brackets, full value: ' + bracketSpeeds().map(function (v) {
        return Units.format('wind', v, s) + ' ' + Units.label('wind', s) + ' ' +
          Units.angleFromRad(per * v, ang()).toFixed(d);
      }).join(' · ') + ' ' + Units.ANGLE[ang()].label + (state.windZones.enabled ? ' (wind zones on)' : '');
    } else {
      el.textContent = '';
    }
    if (holdExtras.leadRad) {
      const a = Units.angleFromRad(Math.abs(holdExtras.leadRad), ang()).toFixed(d);
      lead.textContent = 'LEAD ' + a + ' ' + Units.ANGLE[ang()].label + ' ' + (holdExtras.leadRad > 0 ? 'RIGHT' : 'LEFT') +
        ' (' + clickCount(holdExtras.leadRad, rifle) + ' clicks) · target ' +
        Units.format('wind', state.moving.speedMs, s) + ' ' + Units.label('wind', s) + ' ' +
        (state.moving.dir === 'left' ? 'right → left' : 'left → right') + '. Included in the reticle hold.';
      lead.hidden = false;
    }
  }

  /** Show/hide fields that only apply in some modes. */
  function renderVisibility() {
    const rifle = currentRifle();
    $('zero-env-fields').hidden = !(rifle.zeroEnv && rifle.zeroEnv.enabled);
    $('powder-temp-field').hidden = !!state.env.powderFollowsAir;
    $('rail-custom-field').hidden = !(rifle.mount && rifle.mount.rail === 'custom');
    const load = currentCustomLoad();
    const curve = !!load && load.model === 'CUSTOM';
    $('drag-curve-field').hidden = !curve;
    $('drag-curve-status').hidden = !curve;
    if (curve) {
      const c = parseDragCurve(load.dragText);
      $('drag-curve-status').textContent = c.error || (c.count + ' points, Mach ' + c.table[0][0] + ' to ' +
        c.table[c.table.length - 1][0] + '. The BC box is not used with a custom curve.');
    }
    document.querySelectorAll('[data-show="hit-custom"]').forEach(function (el) {
      el.hidden = state.hit.target !== 'custom';
    });
    document.querySelectorAll('.angle-label').forEach(function (el) {
      el.textContent = Units.ANGLE[ang()].label;
    });
    const zonesOn = state.windZones.enabled;
    const parts = [];
    if (state.moving.speedMs > 0) parts.push('moving target');
    if (zonesOn) parts.push('3 wind zones');
    $('wind-hint').textContent = parts.join(' · ');
    const trued = [];
    const spec = loadSpec(rifle);
    if (spec && spec.chrono) trued.push('MV set');
    if (spec && spec.trued) trued.push('BC trued');
    $('truing-hint').textContent = trued.join(' · ');
  }

  /** Small table helper: headers + rows of text (textContent only). */
  function fillTable(table, headers, rows) {
    table.textContent = '';
    const thead = table.createTHead();
    const hr = thead.insertRow();
    headers.forEach(function (h) { const th = document.createElement('th'); th.textContent = h; hr.appendChild(th); });
    const body = table.createTBody();
    rows.forEach(function (r) {
      const tr = body.insertRow();
      r.forEach(function (v, i) {
        const cell = i === 0 ? document.createElement('th') : document.createElement('td');
        cell.textContent = v;
        tr.appendChild(cell);
      });
    });
  }

  /** Distances typed as "200, 300, 450" (display units) → sorted metres. */
  function targetRanges() {
    const s = sys();
    const out = [];
    String(state.targets.list || '').split(/[\s,;]+/).forEach(function (t) {
      const n = parseFloat(t);
      if (n > 0 && out.length < 30) out.push(Units.toSI('range', n, s));
    });
    return out.sort(function (a, b) { return a - b; });
  }

  function hitTargetSize() {
    if (state.hit.target === 'uspsa-a') return { w: 0.15, h: 0.28, name: 'USPSA A zone' };
    if (state.hit.target === 'uspsa') return { w: 0.45, h: 0.58, name: 'USPSA body' };
    return { w: state.hit.widthM, h: state.hit.heightM, name: 'target' };
  }

  /** Work for panels that are open (closed panels cost nothing). */
  function renderOpenPanels(input, spec, rifle) {
    const s = sys();
    const unit = Units.ANGLE[ang()].label;
    const d = Units.ANGLE[ang()].decimals;
    const rl = function (m) { return Units.format('range', m, s) + ' ' + Units.label('range', s); };
    try {
      if ($('card-panel').open) {
        const ranges = targetRanges();
        if (ranges.length) {
          const pts = Ballistics.solve(Object.assign({}, input, { ranges: ranges, skipLongRun: true })).points;
          const per = windPerSpeed(input, ranges);
          const speeds = bracketSpeeds().slice(0, 3);
          fillTable($('targets-table'),
            ['Range', 'Elev ' + unit, 'Clicks', 'Wind ' + unit].concat(speeds.map(function (v) {
              return Units.format('wind', v, s) + ' ' + Units.label('wind', s);
            }), ['Vel', 'TOF s']),
            pts.map(function (p) {
              const e = angleText(p.elev);
              const w = angleText(p.wind);
              const c = clickCount(p.elev, rifle);
              return [Units.format('range', p.range, s),
                (e.zero ? '' : (e.value > 0 ? 'U ' : 'D ')) + e.text,
                c === null ? '—' : String(c),
                (w.zero ? '' : (w.value > 0 ? 'R ' : 'L ')) + w.text]
                .concat(speeds.map(function (v) { return Units.angleFromRad((per.get(key(p.range)) || 0) * v, ang()).toFixed(d); }))
                .concat([Units.format('velocity', p.v, s), p.t.toFixed(2)]);
            }));
        } else {
          fillTable($('targets-table'), ['Range'], [['Type distances above']]);
        }
      }
      if ($('truing-panel').open && state.truing.rangeM > 0) {
        const p = Ballistics.solve(Object.assign({}, input, { ranges: [state.truing.rangeM], skipLongRun: true })).points[0];
        $('truing-predicted').textContent = p ? 'TruHold currently predicts ' + angleText(p.elev).text + ' ' + unit +
          ' up at ' + rl(state.truing.rangeM) + ' (MV ' + Units.format('velocity', input.mv, s) + ' ' + Units.label('velocity', s) +
          ', BC ' + (spec.model === 'CUSTOM' ? 'custom curve' : spec.bc.toFixed(3)) + ', Mach ' + p.mach.toFixed(2) + ' there).' : '';
        $('true-bc-reset').hidden = !spec.trued;
      }
      if ($('tools-panel').open) {
        const size = hitTargetSize();
        const ranges = [state.target.rangeM].concat(rangeList(state.dope.intervalM, state.dope.maxM)
          .filter(function (r) { return r > 0; }).slice(0, 20));
        const uniq = Array.from(new Set(ranges.map(key))).map(Number).filter(function (r) { return r > 0; });
        const hp = Ballistics.hitProbability(input, {
          ranges: uniq, widthM: size.w, heightM: size.h,
          mvSd: state.hit.mvSdMs, windSd: state.hit.windSdMs, rangeSd: state.hit.rangeSdM,
          bcSdFrac: (state.hit.bcSdPct || 0) / 100,
          precisionSd: (state.hit.groupMoa || 0) / 3.08 * Math.PI / 10800  // 5-shot ES ≈ 3.08 SD
        });
        const now = hp.find(function (h) { return Math.abs(h.range - state.target.rangeM) < 1e-6; });
        $('hit-now').textContent = now && isFinite(now.p) ? Math.round(now.p * 100) + ' % first-round hit chance on a ' +
          size.name + ' at ' + rl(now.range) : '';
        fillTable($('hit-table'), ['Range', 'Hit %', '± vertical', '± horizontal'],
          hp.slice().sort(function (a, b) { return a.range - b.range; })
            .map(function (h) {
              return [Units.format('range', h.range, s), isFinite(h.p) ? Math.round(h.p * 100) + ' %' : '—',
                Units.format('drop', h.sy, s) + ' ' + Units.label('drop', s),
                Units.format('drop', h.sz, s) + ' ' + Units.label('drop', s)];
            }));
        const rad = state.ranging.reading;
        $('ranging-result').textContent = rad > 0 && state.ranging.sizeM > 0
          ? 'Range ≈ ' + rl(state.ranging.sizeM / rad) : 'Enter the target size and its reading.';
      }
    } catch (err) {
      // A tool failing must never break the hold card.
    }
  }

  function showProblem(text) {
    $('elev-big').textContent = '—';
    $('wind-big').textContent = '—';
    $('elev-sub').textContent = text;
    $('wind-sub').textContent = '';
    $('hold-stats').textContent = '';
    $('reticle').innerHTML = '';
  }

  // ---------------------------------------------------------------------------
  // Hold card
  // ---------------------------------------------------------------------------
  function angleText(rad) {
    const a = Units.angleFromRad(rad, ang());
    const d = Units.ANGLE[ang()].decimals;
    return { value: a, text: Math.abs(a).toFixed(d), zero: Math.abs(a) < 0.5 * Math.pow(10, -d) };
  }

  function clickCount(rad, rifle) {
    const c = Units.clicks(Math.abs(rad), rifle.clickValue, rifle.clickUnit);
    return isFinite(c) ? Math.round(c) : null;
  }

  function renderHold(p, spec, rifle) {
    const s = sys();
    const zero = Units.format('range', rifle.zeroRangeM, s) + ' ' + Units.label('range', s);
    $('hold-load').textContent = spec.name + ' · ' +
      (spec.model === 'CUSTOM' ? 'custom drag curve' : spec.model + ' ' + spec.bc.toFixed(3) + (spec.trued ? ' (trued)' : '')) + ' · ' +
      Units.format('barrel', rifle.barrelM, s) + ' ' + Units.label('barrel', s) + ' barrel · ' + zero + ' zero';
    const tempNote = Math.abs(spec.mvToday - spec.mv) > 0.05
      ? ', ' + Units.format('temp', powderTemp(), s) + ' ' + Units.label('temp', s) + ' powder' : '';
    $('hold-mv').textContent = Units.format('velocity', spec.mvToday, s) + ' ' + Units.label('velocity', s) +
      (spec.chrono ? ' (yours' : ' (est.') + tempNote + ')';

    if (!p) {
      showProblem('The bullet does not reach this range.');
      return;
    }
    const unitLabel = Units.ANGLE[ang()].label;
    const turret = rifle.clickValue + ' ' + Units.ANGLE[rifle.clickUnit].label;

    const e = angleText(p.elev);
    const eDir = e.zero ? '' : (e.value > 0 ? 'UP ' : 'DOWN ');
    $('elev-big').innerHTML = '<span class="dir">' + eDir + '</span>' + e.text + '<small> ' + unitLabel + '</small>';
    const ec = clickCount(p.elev, rifle);
    $('elev-sub').textContent = ec === null ? '' : ec + ' clicks ' + (eDir ? eDir.trim().toLowerCase() + ' ' : '') + '@ ' + turret;

    const w = angleText(p.wind);
    const wDir = w.zero ? '' : (w.value > 0 ? 'RIGHT ' : 'LEFT ');
    $('wind-big').innerHTML = '<span class="dir">' + wDir + '</span>' + w.text + '<small> ' + unitLabel + '</small>';
    const wc = clickCount(p.wind, rifle);
    $('wind-sub').textContent = wc === null ? '' : wc + ' clicks ' + (wDir ? wDir.trim().toLowerCase() + ' ' : '') + '@ ' + turret;

    const lr = function (z) { return Math.abs(z) < 0.0005 ? '' : (z > 0 ? ' R' : ' L'); };
    const stats = [
      ['Drop', Units.format('drop', p.y, s) + ' ' + Units.label('drop', s)],
      ['Drift', Units.format('drop', Math.abs(p.z), s) + ' ' + Units.label('drop', s) + lr(p.z)],
      ['Velocity', Units.format('velocity', p.v, s) + ' ' + Units.label('velocity', s)],
      ['Energy', Units.format('energy', p.energy, s) + ' ' + Units.label('energy', s)],
      ['Time of flight', p.t.toFixed(3) + ' s'],
      ['Mach', p.mach.toFixed(2)]
    ];
    if (p.spinDrift) {
      stats.splice(2, 0, ['Spin drift', Units.format('drop', Math.abs(p.spinDrift), s) + ' ' +
        Units.label('drop', s) + lr(p.spinDrift)]);
    }
    const dl = $('hold-stats');
    dl.textContent = '';
    stats.forEach(function (row) {
      const div = document.createElement('div');
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = row[0];
      dd.textContent = row[1];
      div.append(dt, dd);
      dl.appendChild(div);
    });

    drawReticle(Units.angleFromRad(p.elev, ang()), Units.angleFromRad(p.wind, ang()), rifle);
  }

  /** The gun's optic settings, filled in for guns saved before optics existed. */
  function opticOf(rifle) {
    if (!rifle.optic || !Reticles.find(rifle.optic.id)) rifle.optic = defaultOptic(rifle.platform);
    const def = Reticles.find(rifle.optic.id);
    if (!(rifle.optic.mag > 0)) rifle.optic.mag = def.zoom || 1;
    if (def.focal === 'SFP' && !(rifle.optic.calMag > 0)) rifle.optic.calMag = def.cal;
    return rifle.optic;
  }

  /**
   * Draw the gun's reticle with the hold point where the bullet lands on it:
   * below centre for drop, on the side the wind pushes the bullet. Put that
   * point on the target. For SFP scopes the point moves with magnification.
   */
  let lastHold = { elev: 0, wind: 0 }; // for the Fit button

  function drawReticle(elev, wind, rifle) {
    const optic = opticOf(rifle);
    const def = Reticles.find(optic.id);
    // Moving target: the lead adds to the horizontal hold (like dialling right).
    wind += Units.angleFromRad(holdExtras.leadRad || 0, ang());
    const r = Reticles.render(def, {
      unit: ang(), elev: elev, wind: wind, zoom: optic.mag, calMag: optic.calMag,
      targetRangeM: state.showTarget ? state.target.rangeM : 0,
      holdCurve: state.showRangeLabels ? holdExtras.holdCurve : null
    });
    $('reticle').innerHTML = r.svg;
    lastHold = { elev: elev, wind: wind };

    const sfp = def.focal === 'SFP';
    $('sfp-cal-field').hidden = !sfp;
    const caption = [def.name + '.'];
    if (sfp && Math.abs(r.factor - 1) > 1e-6) {
      const d = Units.ANGLE[ang()].decimals;
      caption.push('SFP at ' + r.zoom + 'x: hold ' + Math.abs(r.reading.y).toFixed(d) + ' ' +
        (r.reading.y >= 0 ? 'down' : 'up') + ', ' + Math.abs(r.reading.x).toFixed(d) + ' ' +
        (r.reading.x < 0 ? 'left' : 'right') + ' on the reticle (subtensions ×' +
        (1 / r.factor).toFixed(2) + ' vs ' + r.cal + 'x).');
    }
    if (r.targetWidth !== null) {
      const d = Units.ANGLE[ang()].decimals;
      caption.push('USPSA target at ' + Units.format('range', state.target.rangeM, sys()) + ' ' + Units.label('range', sys()) +
        ' (' + (r.targetWidth / r.factor).toFixed(d) + ' ' + Units.ANGLE[ang()].label +
        ' wide), hold point on the A-zone centre.');
    }
    if (state.showRangeLabels && r.labelled) caption.push('Numbers left of the vertical line: the distance (' + Units.label('range', sys()) + ') each hash holds for, no wind.');
    if (holdExtras.leadRad) caption.push('Hold includes the moving-target lead.');
    if (r.offView) caption.push('The hold is outside the view (arrow): zoom out or tap Fit.');
    if (def.note) caption.push(def.note);
    $('reticle-caption').textContent = caption.join(' ');
  }

  function drawClock() {
    const c = state.wind.clock;
    const a = (c % 12) * Math.PI / 6;
    const x = Math.sin(a) * 15;
    const y = -Math.cos(a) * 15;
    const parts = ['<circle class="clock-face" r="20"/>'];
    for (let h = 0; h < 12; h++) {
      const t = h * Math.PI / 6;
      parts.push('<line class="clock-tick" x1="' + Math.sin(t) * 17 + '" y1="' + -Math.cos(t) * 17 +
        '" x2="' + Math.sin(t) * 20 + '" y2="' + -Math.cos(t) * 20 + '"/>');
    }
    // Arrow: wind blowing from the clock position toward the shooter (centre).
    parts.push('<line class="clock-arrow" x1="' + x + '" y1="' + y + '" x2="' + x * 0.25 + '" y2="' + y * 0.25 + '"/>');
    const tipA = Math.atan2(-y, -x);
    const tx = x * 0.25;
    const ty = y * 0.25;
    parts.push('<path class="clock-head" d="M' + tx + ' ' + ty +
      ' L' + (tx - 6 * Math.cos(tipA - 0.5)) + ' ' + (ty - 6 * Math.sin(tipA - 0.5)) +
      ' L' + (tx - 6 * Math.cos(tipA + 0.5)) + ' ' + (ty - 6 * Math.sin(tipA + 0.5)) + ' Z"/>');
    parts.push('<circle class="clock-dot" r="2"/>');
    $('clock-svg').innerHTML = parts.join('');
  }

  // ---------------------------------------------------------------------------
  // DOPE table and CSV
  // ---------------------------------------------------------------------------
  function tableRows(points, rifle) {
    const s = sys();
    const d = Units.ANGLE[ang()].decimals;
    const signed = function (rad, pos, neg) {
      const a = Units.angleFromRad(rad, ang());
      if (Math.abs(a) < 0.5 * Math.pow(10, -d)) return '0';
      return (a > 0 ? pos : neg) + ' ' + Math.abs(a).toFixed(d);
    };
    const clicks = function (rad, pos, neg) {
      const c = clickCount(rad, rifle);
      if (c === null) return '—';
      return c === 0 ? '0' : (rad > 0 ? pos : neg) + ' ' + c;
    };
    return points.map(function (p) {
      return [
        Units.format('range', p.range, s),
        Units.format('drop', p.y, s),
        signed(p.elev, 'U', 'D'),
        clicks(p.elev, 'U', 'D'),
        Units.format('drop', p.z, s),
        signed(p.wind, 'R', 'L'),
        clicks(p.wind, 'R', 'L'),
        Units.format('velocity', p.v, s),
        Units.format('energy', p.energy, s),
        p.t.toFixed(3)
      ];
    });
  }

  function tableHeader() {
    const s = sys();
    const a = Units.ANGLE[ang()].label;
    return [
      'Range (' + Units.label('range', s) + ')', 'Drop (' + Units.label('drop', s) + ')',
      'Elev (' + a + ')', 'Clicks', 'Drift (' + Units.label('drop', s) + ')',
      'Wind (' + a + ')', 'Clicks', 'Vel (' + Units.label('velocity', s) + ')',
      'Energy (' + Units.label('energy', s) + ')', 'TOF (s)'
    ];
  }

  let lastTable = { header: [], rows: [] };

  const VELOCITY_COL = 7; // column index of velocity in tableRows()

  const ELEV_COL = 2; // column index of elevation in tableRows()

  function renderTable(points, rifle, target, subsonicRange, travel) {
    const header = tableHeader();
    const rows = tableRows(points, rifle);
    lastTable = { header: header, rows: rows };

    // Highlight the row closest to the target range.
    let closest = -1;
    let best = Infinity;
    points.forEach(function (p, i) {
      const dd = Math.abs(p.range - target);
      if (dd < best) { best = dd; closest = i; }
    });

    // The first row where the bullet has dropped below Mach 1.0 (left supersonic).
    const subRow = points.findIndex(function (p) { return p.range > 0 && p.mach < 1; });

    const html = ['<thead><tr>'];
    header.forEach(function (h) { html.push('<th scope="col">' + h + '</th>'); });
    html.push('</tr></thead><tbody>');
    rows.forEach(function (r, i) {
      html.push('<tr' + (i === closest ? ' class="is-target"' : '') + '>');
      r.forEach(function (cell, j) {
        if (j === 0) {
          // The Range column stays pinned while scrolling, so mark it here too.
          html.push(i === subRow
            ? '<th scope="row" class="is-subsonic" title="Subsonic from here">' + cell + '</th>'
            : '<th scope="row">' + cell + '</th>');
        }
        else if (j === ELEV_COL && travel && travel.canZero && points[i].elev > travel.up + 1e-9) {
          html.push('<td class="is-overtravel" title="More than the scope can dial: dial the max, hold the rest">' + cell + '</td>');
        }
        else if (i === subRow && j === VELOCITY_COL) {
          html.push('<td class="is-subsonic" title="Subsonic from here (below Mach 1.0)">' + cell +
            '<span class="sub-tag">SUBSONIC</span></td>');
        } else html.push('<td>' + cell + '</td>');
      });
      html.push('</tr>');
    });
    html.push('</tbody>');
    $('dope-table').innerHTML = html.join('');

    // Note under the table: the exact distance (it usually falls between rows).
    const s = sys();
    const note = $('dope-sub-note');
    if (subRow >= 0 && isFinite(subsonicRange)) {
      note.hidden = false;
      note.textContent = 'Highlighted: goes subsonic (Mach 1.0) at ' +
        Units.format('range', subsonicRange, s) + ' ' + Units.label('range', s) +
        '. Expect less predictable drop and wind past this point.';
    } else if (points.length && points[0].mach < 1) {
      note.hidden = false;
      note.textContent = 'Subsonic from the muzzle.';
    } else {
      note.hidden = true;
    }
    const over = travel && travel.canZero && points.some(function (p) { return p.elev > travel.up + 1e-9; });
    if (over) {
      const extra = 'Outlined elevation: more than the scope can dial (' +
        Units.angleFromRad(travel.up, ang()).toFixed(Units.ANGLE[ang()].decimals) + ' ' + Units.ANGLE[ang()].label +
        ' up). Dial the max and hold the rest.';
      note.textContent = note.hidden ? extra : note.textContent + ' ' + extra;
      note.hidden = false;
    }
  }

  function csvText() {
    const esc = function (v) { return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    return [lastTable.header].concat(lastTable.rows)
      .map(function (r) { return r.map(esc).join(','); }).join('\n');
  }

  function copyText(text) {
    // The Clipboard API needs HTTPS or localhost; fall back to a hidden textarea.
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolveP, reject) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      if (ok) resolveP(); else reject(new Error('copy failed'));
    });
  }

  // ---------------------------------------------------------------------------
  // Graphs (hand-drawn SVG)
  // ---------------------------------------------------------------------------
  const CHART = { w: 640, h: 320, l: 58, r: 16, t: 14, b: 38 };
  let chartData = null;

  function chartSeries(points) {
    const s = sys();
    const a = ang();
    const kinds = {
      path:     { label: 'Path vs line of sight', unit: Units.label('drop', s),
                  get: function (p) { return Units.fromSI('drop', p.y, s); }, dec: 1 },
      elev:     { label: 'Elevation hold', unit: Units.ANGLE[a].label,
                  get: function (p) { return Units.angleFromRad(p.elev, a); }, dec: Units.ANGLE[a].decimals },
      drift:    { label: 'Drift (+ right)', unit: Units.label('drop', s),
                  get: function (p) { return Units.fromSI('drop', p.z, s); }, dec: 1 },
      velocity: { label: 'Velocity', unit: Units.label('velocity', s),
                  get: function (p) { return Units.fromSI('velocity', p.v, s); }, dec: 0 },
      energy:   { label: 'Energy', unit: Units.label('energy', s),
                  get: function (p) { return Units.fromSI('energy', p.energy, s); }, dec: 0 }
    };
    const k = kinds[state.chart.kind] || kinds.path;
    return {
      meta: k,
      xs: points.map(function (p) { return Units.fromSI('range', p.range, s); }),
      ys: points.map(k.get)
    };
  }

  /** "Nice" axis ticks (1, 2, 5 × 10^n) covering [min, max]. */
  function niceTicks(min, max, count) {
    if (min === max) { min -= 1; max += 1; }
    const raw = (max - min) / count;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag;
    const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
    const lo = Math.floor(min / step) * step;
    const hi = Math.ceil(max / step) * step;
    const ticks = [];
    for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.abs(v) < step / 1e6 ? 0 : v);
    return ticks;
  }

  function renderChart(points, target) {
    const svg = $('chart');
    if (points.length < 2) { svg.innerHTML = ''; chartData = null; return; }
    const series = chartSeries(points);
    const C = CHART;
    // Draw at the on-screen size (1 SVG unit = 1 CSS pixel) so text stays
    // readable on a phone. A closed panel has width 0: keep the last size.
    const shown = svg.clientWidth;
    if (shown > 0) {
      C.w = Math.round(shown);
      C.h = Math.round(Math.max(220, Math.min(340, C.w * 0.6)));
    }
    svg.setAttribute('viewBox', '0 0 ' + C.w + ' ' + C.h);
    const xMax = series.xs[series.xs.length - 1];
    const xTicks = niceTicks(0, xMax, C.w < 480 ? 4 : 6).filter(function (v) { return v <= xMax + 1e-9; });
    const yTicks = niceTicks(Math.min.apply(null, series.ys), Math.max.apply(null, series.ys), 5);
    const yMin = yTicks[0];
    const yMax = yTicks[yTicks.length - 1];
    const px = function (x) { return C.l + (x / xMax) * (C.w - C.l - C.r); };
    const py = function (y) { return C.t + (1 - (y - yMin) / (yMax - yMin)) * (C.h - C.t - C.b); };

    const parts = [];
    parts.push('<defs><linearGradient id="line-grad" x1="0" x2="1" y1="0" y2="0">' +
      '<stop offset="0" class="grad-a"/><stop offset="1" class="grad-b"/></linearGradient></defs>');
    yTicks.forEach(function (v) {
      parts.push('<line class="gridline" x1="' + C.l + '" x2="' + (C.w - C.r) + '" y1="' + py(v) + '" y2="' + py(v) + '"/>');
      parts.push('<text class="axis" x="' + (C.l - 8) + '" y="' + (py(v) + 4) + '" text-anchor="end">' +
        parseFloat(v.toFixed(4)) + '</text>');
    });
    xTicks.forEach(function (v) {
      parts.push('<line class="gridline" y1="' + C.t + '" y2="' + (C.h - C.b) + '" x1="' + px(v) + '" x2="' + px(v) + '"/>');
      parts.push('<text class="axis" y="' + (C.h - C.b + 18) + '" x="' + px(v) + '" text-anchor="middle">' + parseFloat(v.toFixed(4)) + '</text>');
    });
    if (yMin < 0 && yMax > 0) {
      parts.push('<line class="zero" x1="' + C.l + '" x2="' + (C.w - C.r) + '" y1="' + py(0) + '" y2="' + py(0) + '"/>');
    }
    const tx = Units.fromSI('range', target, sys());
    if (tx > 0 && tx <= xMax) {
      parts.push('<line class="target" y1="' + C.t + '" y2="' + (C.h - C.b) + '" x1="' + px(tx) + '" x2="' + px(tx) + '"/>');
    }
    const pts = series.xs.map(function (x, i) { return px(x).toFixed(1) + ',' + py(series.ys[i]).toFixed(1); });
    parts.push('<polyline class="series" points="' + pts.join(' ') + '"/>');
    parts.push('<text class="axis-title" x="' + C.l + '" y="' + (C.h - 4) + '">Range (' + Units.label('range', sys()) + ')</text>');
    parts.push('<text class="axis-title" x="' + (C.w - C.r) + '" y="' + (C.h - 4) + '" text-anchor="end">' +
      series.meta.label + ' (' + series.meta.unit + ')</text>');
    parts.push('<g id="crosshair" class="crosshair" hidden><line id="ch-x" y1="' + C.t + '" y2="' + (C.h - C.b) +
      '"/><circle id="ch-dot" r="5"/></g>');
    svg.innerHTML = parts.join('');
    chartData = { series: series, px: px, py: py };
    $('chart-readout').textContent = series.meta.label + ': hover or tap the graph for values.';
  }

  function onChartPointer(e) {
    if (!chartData) return;
    const svg = $('chart');
    const rect = svg.getBoundingClientRect();
    const vx = (e.clientX - rect.left) / rect.width * CHART.w;
    const xs = chartData.series.xs;
    let best = 0;
    for (let i = 1; i < xs.length; i++) {
      if (Math.abs(chartData.px(xs[i]) - vx) < Math.abs(chartData.px(xs[best]) - vx)) best = i;
    }
    const x = chartData.px(xs[best]);
    const y = chartData.py(chartData.series.ys[best]);
    $('crosshair').removeAttribute('hidden');
    $('ch-x').setAttribute('x1', x);
    $('ch-x').setAttribute('x2', x);
    $('ch-dot').setAttribute('cx', x);
    $('ch-dot').setAttribute('cy', y);
    const m = chartData.series.meta;
    $('chart-readout').textContent = Math.round(xs[best]) + ' ' + Units.label('range', sys()) + ': ' +
      chartData.series.ys[best].toFixed(m.dec) + ' ' + m.unit + ' (' + m.label.toLowerCase() + ')';
  }

  // ---------------------------------------------------------------------------
  // Readouts
  // ---------------------------------------------------------------------------
  function renderReadouts(result, spec, rifle) {
    const s = sys();
    const density = s === 'imperial'
      ? (result.density * 0.06242796).toFixed(4) + ' lb/ft³'
      : result.density.toFixed(3) + ' kg/m³';
    const sg = Ballistics.millerStability({
      massKg: spec.weightKg, diameterM: spec.diameterM, lengthM: spec.lengthM,
      twistM: rifle.twistM, velocity: spec.mv, tempC: state.env.tempC, pressurePa: currentPressure()
    });
    const sgText = !isFinite(sg) ? '— (needs bullet length + twist)' :
      sg.toFixed(2) + (sg < 1 ? ' — unstable' : sg < 1.4 ? ' — marginal' : ' — stable');
    const rangeOrDash = function (r) {
      if (isFinite(r)) return Units.format('range', r, s) + ' ' + Units.label('range', s);
      return spec.mv / result.speedOfSound < 1.2 ? 'at the muzzle' : 'beyond 4000 m';
    };
    const rows = [
      ['Air density', density],
      ['Speed of sound', Units.format('velocity', result.speedOfSound, s) + ' ' + Units.label('velocity', s)],
      ['Station pressure', Units.format('pressure', currentPressure(), s) + ' ' + Units.label('pressure', s)],
      ['Stability (Miller Sg)', sgText],
      ['MV today', Units.format('velocity', spec.mvToday, s) + ' ' + Units.label('velocity', s) + ' (powder ' +
        Units.format('temp', powderTemp(), s) + ' ' + Units.label('temp', s) + ')'],
      ['Aerodynamic jump', result.aeroJumpRad ? Units.angleFromRad(Math.abs(result.aeroJumpRad), ang())
        .toFixed(Units.ANGLE[ang()].decimals + 1) + ' ' + Units.ANGLE[ang()].label + (result.aeroJumpRad < 0 ? ' low' : ' high') : 'none'],
      ['Transonic (Mach 1.2)', rangeOrDash(result.transonicRange)],
      ['Subsonic (Mach 1.0)', rangeOrDash(result.subsonicRange)]
    ];
    const dl = $('readouts');
    dl.textContent = '';
    rows.forEach(function (r) {
      const div = document.createElement('div');
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = r[0];
      dd.textContent = r[1];
      div.append(dt, dd);
      dl.appendChild(div);
    });
  }

  /** One-line summaries shown on the Gun and Load panel headers when closed. */
  function renderPanelHints(spec, rifle) {
    const s = sys();
    $('gun-hint').textContent = findCaliber(rifle.caliber).name + ' · ' +
      Units.format('barrel', rifle.barrelM, s) + ' ' + Units.label('barrel', s);
    $('load-hint').textContent = spec
      ? spec.name + ' · ' + Units.format('velocity', spec.mv, s) + ' ' + Units.label('velocity', s)
      : 'none selected';
  }

  function renderEnvHint() {
    const s = sys();
    const e = state.env;
    const alt = e.pressureMode === 'station'
      ? Units.format('pressure', e.pressurePa, s) + ' ' + Units.label('pressure', s)
      : Units.format('altitude', e.altitudeM, s) + ' ' + Units.label('altitude', s);
    $('env-hint').textContent = Units.format('temp', e.tempC, s) + Units.label('temp', s) + ' · ' + alt +
      (e.angleDeg ? ' · ' + e.angleDeg + '°' : '');
  }

  // ---------------------------------------------------------------------------
  // Theme, toast, panels
  // ---------------------------------------------------------------------------
  const THEMES = ['auto', 'dark', 'light'];
  const darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  /**
   * Colours come from two attributes on <html>:
   *   data-palette = standard | tan | olive   (the colour profile)
   *   data-mode    = light | dark             ("auto" follows the phone/PC setting)
   * The CSS has one block of colour variables per palette × mode.
   */
  function applyTheme() {
    const t = state.theme;
    const mode = t === 'auto' ? (darkQuery && darkQuery.matches ? 'dark' : 'light') : t;
    const html = document.documentElement;
    html.setAttribute('data-mode', mode);
    html.setAttribute('data-palette', state.palette || 'standard');
    // Match the phone's status bar to the page background.
    const bg = getComputedStyle(html).getPropertyValue('--bg').trim();
    document.querySelectorAll('meta[name="theme-color"]').forEach(function (m) {
      m.removeAttribute('media');
      if (bg) m.setAttribute('content', bg);
    });
    const btn = $('theme-btn');
    btn.textContent = t === 'dark' ? '☾' : t === 'light' ? '☀' : '◐';
    btn.setAttribute('aria-label', 'Theme: ' + t + ' (tap to change)');
    btn.title = 'Theme: ' + t;
  }

  let toastTimer = null;
  function toast(text) {
    const el = $('toast');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

  // ---------------------------------------------------------------------------
  // Tools: truing, point-blank range, ranging, export/import, sensors, print
  // ---------------------------------------------------------------------------
  /** Current rifle, load spec and solver input, or null (with a message). */
  function currentSolveSetup() {
    const rifle = currentRifle();
    const spec = loadSpec(rifle);
    if (!spec || !(spec.bc > 0) || !(spec.mv > 0) || !(spec.weightKg > 0) ||
        (spec.model === 'CUSTOM' && !spec.dragTable)) {
      toast('Finish the gun and load first.');
      return null;
    }
    return { rifle: rifle, spec: spec, input: buildInput(rifle, spec, []) };
  }

  function wireTools() {
    const s = function () { return sys(); };
    const vel = function (v) { return Units.format('velocity', v, s()) + ' ' + Units.label('velocity', s()); };

    // Truing: find the MV (or BC) that reproduces the elevation that hit.
    function runTruing(kind) {
      const setup = currentSolveSetup();
      if (!setup) return;
      const R = state.truing.rangeM;
      const elev = state.truing.elev;
      if (!(R > 0) || !(elev > 0)) { toast('Enter the distance and the elevation that hit.'); return; }
      const rifle = setup.rifle;
      const spec = setup.spec;
      const out = $('truing-result');
      if (kind === 'mv') {
        const mvToday = Ballistics.trueMv(setup.input, R, elev);
        if (!isFinite(mvToday)) { out.textContent = 'No MV between −40 % and +50 % matches that. Check the distance and elevation.'; return; }
        // Store the MV at the load's reference powder temperature.
        const base = mvToday - (spec.mvToday - spec.mv);
        rifle.chronoMv[spec.load.id] = base;
        out.textContent = 'Trued MV: ' + vel(mvToday) + ' today (was ' + vel(spec.mvToday) + '). Saved as this gun\'s MV for this load; "Use estimate" in the Load panel undoes it.';
      } else {
        if (spec.model === 'CUSTOM') { out.textContent = 'BC truing scales the custom curve: applied as a factor on its sectional density.'; }
        const bc = Ballistics.trueBc(setup.input, R, elev);
        if (!isFinite(bc)) { out.textContent = 'No BC between −60 % and +150 % matches that. True the MV first, or check the numbers.'; return; }
        rifle.trueBc[spec.load.id] = bc;
        out.textContent = 'Trued BC: ' + bc.toFixed(3) + ' (' + (spec.publishedBc || spec.bc).toFixed(3) + ' published). Used for this gun and load.';
      }
      save(); renderAll();
    }
    $('true-mv-btn').addEventListener('click', function () { runTruing('mv'); });
    $('true-bc-btn').addEventListener('click', function () { runTruing('bc'); });
    $('true-bc-reset').addEventListener('click', function () {
      const rifle = currentRifle();
      delete rifle.trueBc[rifle.loadId];
      $('truing-result').textContent = 'Back to the published BC.';
      save(); renderAll();
    });

    // Maximum point-blank range.
    let mpbrZero = null;
    $('mpbr-btn').addEventListener('click', function () {
      const setup = currentSolveSetup();
      if (!setup) return;
      const radius = state.mpbr.diameterM / 2;
      if (!(radius > 0)) { toast('Enter the vital zone size.'); return; }
      const sy = s();
      const rl = function (m) { return Units.format('range', m, sy) + ' ' + Units.label('range', sy); };
      const pb = Ballistics.pointBlank(setup.input, radius, 1400);
      if (!isFinite(pb.far)) { $('mpbr-result').textContent = 'Could not find a point-blank range for that size.'; return; }
      mpbrZero = pb.zeroRange;
      $('mpbr-result').textContent = 'Zero at ' + rl(pb.zeroRange) + ': the bullet stays within ±' +
        Units.format('drop', radius, sy) + ' ' + Units.label('drop', sy) + ' of your aim from ' + rl(pb.near) + ' to ' +
        rl(pb.far) + ' (highest ' + Units.format('drop', pb.apex, sy) + ' ' + Units.label('drop', sy) + ' at ' + rl(pb.apexRange) +
        '). Hold dead on to ' + rl(pb.far) + '.';
      $('mpbr-apply').hidden = false;
    });
    $('mpbr-apply').addEventListener('click', function () {
      if (!(mpbrZero > 0)) return;
      currentRifle().zeroRangeM = mpbrZero;
      save(); renderAll();
      toast('Zero set. Re-zero the gun at this distance to match.');
    });

    // Ranging with the reticle.
    $('ranging-apply').addEventListener('click', function () {
      const rad = state.ranging.reading;
      if (!(rad > 0 && state.ranging.sizeM > 0)) { toast('Enter the target size and its reading.'); return; }
      state.target.rangeM = state.ranging.sizeM / rad;
      save(); renderInputs(); schedule();
      toast('Target range set.');
    });

    // Export / import guns and custom loads as a file.
    $('export-btn').addEventListener('click', function () {
      const data = { app: 'TruHold', kind: 'guns-and-loads', version: 1,
        exported: new Date().toISOString(), rifles: rifles, customLoads: customLoads };
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'truhold-guns-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
      toast('Exported ' + rifles.length + ' guns and ' + customLoads.length + ' custom loads.');
    });
    $('import-btn').addEventListener('click', function () { $('import-file').click(); });
    $('import-file').addEventListener('change', function (e) {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function () {
        let data;
        try { data = JSON.parse(reader.result); } catch (err) { data = null; }
        if (!data || data.app !== 'TruHold' || !Array.isArray(data.rifles)) {
          toast('That file is not a TruHold export.');
          return;
        }
        let added = 0, updated = 0;
        (Array.isArray(data.customLoads) ? data.customLoads : []).forEach(function (l) {
          if (!l || typeof l.id !== 'string' || l.id.indexOf('custom:') !== 0) return;
          const i = customLoads.findIndex(function (x) { return x.id === l.id; });
          if (i >= 0) customLoads[i] = l; else customLoads.push(l);
        });
        data.rifles.forEach(function (r) {
          if (!r || typeof r.id !== 'string' || typeof r.caliber !== 'string') return;
          upgradeRifle(r);
          const i = rifles.findIndex(function (x) { return x.id === r.id; });
          if (i >= 0) { rifles[i] = r; updated++; } else { rifles.push(r); added++; }
        });
        save(); renderAll();
        toast('Imported: ' + added + ' new gun' + (added === 1 ? '' : 's') + ', ' + updated + ' updated.');
      };
      reader.readAsText(file);
    });

    // GPS: latitude (for Coriolis) and altitude. Works offline on phones.
    $('gps-btn').addEventListener('click', function () {
      if (!('geolocation' in navigator)) { toast('No GPS on this device.'); return; }
      toast('Getting location…');
      navigator.geolocation.getCurrentPosition(function (pos) {
        const c = pos.coords;
        state.env.latitudeDeg = Math.round(c.latitude * 10) / 10;
        let msg = 'Latitude ' + state.env.latitudeDeg + '°';
        if (c.altitude !== null && isFinite(c.altitude)) {
          state.env.pressureMode = 'altitude';
          state.env.altitudeM = c.altitude;
          msg += ', altitude ' + Units.format('altitude', c.altitude, s()) + ' ' + Units.label('altitude', s());
        } else {
          msg += ' (no altitude from this device)';
        }
        save(); renderInputs(); schedule();
        toast(msg + '.');
      }, function (err) {
        toast(err && err.code === 1 ? 'Location access was not allowed.' : 'Could not get a location.');
      }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
    });

    // Phone tilt (shot angle) and compass (direction of fire).
    $('tilt-btn').addEventListener('click', function () {
      function start() {
        let n = 0, sum = 0, heading = null, done = false;
        function onOri(e) {
          if (e.webkitCompassHeading !== undefined && e.webkitCompassHeading !== null) heading = e.webkitCompassHeading;
          if (e.beta === null || e.beta === undefined) return;
          n++; sum += e.beta;
          if (n >= 15) finish();
        }
        function onAbs(e) { if (e.alpha !== null && e.alpha !== undefined) heading = (360 - e.alpha) % 360; }
        function finish() {
          if (done) return;
          done = true;
          clearTimeout(timer);
          window.removeEventListener('deviceorientation', onOri);
          window.removeEventListener('deviceorientationabsolute', onAbs);
          if (!n) { toast('No tilt sensor found on this device.'); return; }
          const angle = sum / n;
          if (Math.abs(angle) > 75) { toast('Hold the phone flat along the rifle, top edge to the target.'); return; }
          state.env.angleDeg = Math.round(angle * 2) / 2;
          let msg = 'Shot angle ' + state.env.angleDeg + '°';
          if (heading !== null && isFinite(heading)) {
            state.env.azimuthDeg = Math.round(heading);
            msg += ', direction ' + state.env.azimuthDeg + '°';
          }
          save(); renderInputs(); schedule();
          toast(msg + '.');
        }
        window.addEventListener('deviceorientation', onOri);
        window.addEventListener('deviceorientationabsolute', onAbs);
        const timer = setTimeout(finish, 3000);
      }
      if (typeof DeviceOrientationEvent === 'undefined') { toast('No tilt sensor found on this device.'); return; }
      if (typeof DeviceOrientationEvent.requestPermission === 'function') {
        // iPhone: motion sensors need permission, asked from a tap.
        DeviceOrientationEvent.requestPermission().then(function (r) {
          if (r === 'granted') start(); else toast('Motion access was not allowed.');
        }).catch(function () { toast('Motion access was not allowed.'); });
      } else {
        start();
      }
    });

    $('print-card').addEventListener('click', printRangeCard);
  }

  /** Escape text for the printable card's HTML. */
  function esc(t) {
    return String(t).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function printRangeCard() {
    const setup = currentSolveSetup();
    if (!setup) return;
    const rifle = setup.rifle, spec = setup.spec;
    const sy = sys();
    const unit = Units.ANGLE[ang()].label;
    const d = Units.ANGLE[ang()].decimals;
    const list = targetRanges();
    const ranges = list.length ? list : rangeList(state.dope.intervalM, state.dope.maxM).filter(function (r) { return r > 0; });
    const pts = Ballistics.solve(Object.assign({}, setup.input, { ranges: ranges, skipLongRun: true })).points;
    const per = windPerSpeed(setup.input, ranges);
    const speeds = bracketSpeeds().slice(0, 3);
    const u = function (kind, v) { return Units.format(kind, v, sy) + ' ' + Units.label(kind, sy); };
    const env = state.env;
    const rows = pts.map(function (p) {
      const e = angleText(p.elev), w = angleText(p.wind), c = clickCount(p.elev, rifle);
      return '<tr><th>' + esc(Units.format('range', p.range, sy)) + '</th><td>' + esc((e.zero ? '' : (e.value > 0 ? 'U ' : 'D ')) + e.text) +
        '</td><td>' + (c === null ? '—' : c) + '</td><td>' + esc((w.zero ? '' : (w.value > 0 ? 'R ' : 'L ')) + w.text) + '</td>' +
        speeds.map(function (v) { return '<td>' + Units.angleFromRad((per.get(key(p.range)) || 0) * v, ang()).toFixed(d) + '</td>'; }).join('') +
        '<td>' + esc(Units.format('velocity', p.v, sy)) + '</td><td>' + p.t.toFixed(2) + '</td></tr>';
    }).join('');
    $('range-card').innerHTML =
      '<h1>TruHold range card</h1>' +
      '<p><b>' + esc(rifle.name) + '</b> · ' + esc(spec.name) + ' · ' + esc(spec.model === 'CUSTOM' ? 'custom curve' : spec.model + ' ' + spec.bc.toFixed(3)) +
      ' · MV ' + esc(u('velocity', spec.mvToday)) + ' · zero ' + esc(u('range', rifle.zeroRangeM)) +
      ' · turret ' + esc(rifle.clickValue + ' ' + Units.ANGLE[rifle.clickUnit].label) + '</p>' +
      '<p>' + esc(u('temp', env.tempC)) + ' · ' + esc(env.pressureMode === 'station' ? u('pressure', env.pressurePa) : u('altitude', env.altitudeM)) +
      ' · ' + Math.round(env.humidity * 100) + ' % RH · angle ' + (env.angleDeg || 0) + '° · wind ' + esc(u('wind', state.wind.speedMs)) +
      ' from ' + state.wind.clock + " o'clock · " + esc(new Date().toLocaleDateString()) + '</p>' +
      '<table><thead><tr><th>' + esc(Units.label('range', sy)) + '</th><th>Elev ' + unit + '</th><th>Clicks</th><th>Wind ' + unit + '</th>' +
      speeds.map(function (v) { return '<th>' + esc(u('wind', v)) + '</th>'; }).join('') +
      '<th>' + esc(Units.label('velocity', sy)) + '</th><th>TOF s</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<p class="small">Wind columns: full-value (3/9 o\'clock) holds. Estimates only: confirm with live fire.</p>';
    document.body.classList.add('printing-card');
    const done = function () { document.body.classList.remove('printing-card'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
  }

  function renderAll() {
    ensureLoad(currentRifle());
    renderRifleSelects();
    renderLoadSelect(); // also renders inputs
    schedule();
  }

  // ---------------------------------------------------------------------------
  // Events
  // ---------------------------------------------------------------------------
  function wire() {
    document.addEventListener('input', onInput);
    document.addEventListener('change', onInput);

    document.querySelectorAll('[data-units]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.units.system = b.dataset.units; save(); renderInputs(); schedule();
      });
    });
    document.querySelectorAll('[data-angle]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.units.angle = b.dataset.angle; save(); renderInputs(); schedule();
      });
    });
    document.querySelectorAll('[data-chart]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.chart.kind = b.dataset.chart; save(); renderInputs(); schedule();
      });
    });

    // +/− steppers: snap to the step size in display units, then move one step.
    document.querySelectorAll('[data-step]').forEach(function (b) {
      b.addEventListener('click', function () {
        const input = document.querySelector('[data-bind="' + b.dataset.step + '"]');
        const kind = input.dataset.kind;
        const size = parseFloat(input.dataset.stepsize) || 1;
        const r = resolve(b.dataset.step);
        const cur = Units.fromSI(kind, r.obj[r.key] || 0, sys());
        const dir = Number(b.dataset.dir);
        let next = Math.round(cur / size) * size;
        if (Math.abs(next - cur) < 1e-9 || Math.sign(next - cur) !== dir) next += dir * size;
        r.obj[r.key] = Units.toSI(kind, Math.max(0, next), sys());
        save(); renderInputs(); schedule();
      });
    });

    $('clock-up').addEventListener('click', function () {
      state.wind.clock = (state.wind.clock % 12) + 1; save(); renderInputs(); schedule();
    });
    $('clock-down').addEventListener('click', function () {
      state.wind.clock = ((state.wind.clock + 10) % 12) + 1; save(); renderInputs(); schedule();
    });

    function selectRifle(id) {
      state.rifleId = id; save(); renderAll();
    }
    $('quick-rifle').addEventListener('change', function (e) { selectRifle(e.target.value); });
    $('rifle-select').addEventListener('change', function (e) { selectRifle(e.target.value); });

    $('rifle-new').addEventListener('click', function () {
      const cur = currentRifle();
      const r = makeRifle({ name: 'New rifle', caliber: cur.caliber, platform: cur.platform, barrelIn: cur.barrelM / IN });
      rifles.push(r);
      selectRifle(r.id);
      $('gun-panel').open = true;
      const nameInput = document.querySelector('[data-bind="rifle.name"]');
      nameInput.focus();
      nameInput.select();
    });
    $('preset-select').addEventListener('change', function (e) {
      const p = Library.PRESETS.find(function (x) { return x.id === e.target.value; });
      e.target.value = '';
      if (!p) return;
      const r = rifleFromPreset(p);
      rifles.push(r);
      selectRifle(r.id);
      toast('Added "' + p.name + '". Edit it to match your gun.');
    });
    $('rifle-dup').addEventListener('click', function () {
      const r = clone(currentRifle());
      r.id = uid('rifle-');
      r.name = r.name + ' (copy)';
      rifles.push(r);
      selectRifle(r.id);
      toast('Rifle duplicated.');
    });
    $('rifle-del').addEventListener('click', function () {
      if (rifles.length === 1) { toast('Keep at least one rifle.'); return; }
      const r = currentRifle();
      if (!window.confirm('Delete "' + r.name + '"?')) return;
      rifles = rifles.filter(function (x) { return x.id !== r.id; });
      selectRifle(rifles[0].id);
    });

    $('load-select').addEventListener('change', function (e) {
      currentRifle().loadId = e.target.value || null; save(); renderAll();
    });

    // Muzzle velocity: typing a value makes it "yours" (stored per rifle and
    // load); clearing the box or "Use estimate" goes back to the estimate.
    $('mv-input').addEventListener('input', function (e) {
      const rifle = currentRifle();
      if (!rifle.loadId) return;
      rifle.chronoMv = rifle.chronoMv || {};
      const v = parseInput('velocity', e.target.value);
      if (e.target.value.trim() === '') delete rifle.chronoMv[rifle.loadId];
      else if (v > 0) rifle.chronoMv[rifle.loadId] = v;
      else return;
      save(); schedule();
    });
    $('mv-input').addEventListener('blur', schedule); // show the estimate again if left empty
    $('mv-reset').addEventListener('click', function () {
      const rifle = currentRifle();
      if (rifle.chronoMv) delete rifle.chronoMv[rifle.loadId];
      save(); schedule();
      toast('Muzzle velocity set back to the barrel-length estimate.');
    });
    // "use" buttons in the MV table set the rifle's barrel length.
    $('mv-table').addEventListener('click', function (e) {
      const b = e.target.closest('[data-barrel]');
      if (!b) return;
      currentRifle().barrelM = parseFloat(b.dataset.barrel);
      save(); renderInputs(); schedule();
    });
    // "Edit MV" on the hold card: open the rifle panel and jump to the MV box.
    $('hold-mv-edit').addEventListener('click', function () {
      $('load-panel').open = true;
      const input = $('mv-input');
      input.scrollIntoView({ block: 'center', behavior: 'smooth' });
      input.focus({ preventScroll: true });
    });

    $('load-new').addEventListener('click', function () {
      const rifle = currentRifle();
      const spec = loadSpec(rifle);
      const cal = findCaliber(rifle.caliber);
      const l = {
        id: uid('custom:'),
        caliber: rifle.caliber,
        name: spec ? spec.name + ' (custom)' : 'My load',
        model: spec ? spec.model : 'G7',
        bc: spec ? spec.bc : 0.3,
        weightKg: spec ? spec.weightKg : 150 * GRAIN,
        mvMs: spec ? spec.mv : 2700 * FPS,
        refBarrelM: rifle.barrelM,          // the MV above is for this barrel
        diameterM: cal.diameter * IN,
        lengthM: spec ? spec.lengthM : 1.2 * IN
      };
      customLoads.push(l);
      rifle.loadId = l.id;
      save(); renderAll();
      $('load-panel').open = true;
      const nameInput = document.querySelector('[data-bind="load.name"]');
      nameInput.focus();
      nameInput.select();
      toast('Custom load created. Edit its values below.');
    });
    $('load-del').addEventListener('click', function () {
      const l = currentCustomLoad();
      if (!l || !window.confirm('Delete load "' + l.name + '"?')) return;
      customLoads = customLoads.filter(function (x) { return x.id !== l.id; });
      rifles.forEach(function (r) {
        if (r.chronoMv) delete r.chronoMv[l.id];
        ensureLoad(r);
      });
      save(); renderAll();
    });

    $('copy-csv').addEventListener('click', function () {
      copyText(csvText()).then(function () { toast('DOPE table copied as CSV.'); },
        function () { toast('Could not copy. Your browser blocked clipboard access.'); });
    });

    const chart = $('chart');
    chart.addEventListener('pointermove', onChartPointer);
    chart.addEventListener('pointerdown', onChartPointer);
    chart.addEventListener('pointerleave', function () {
      const ch = $('crosshair');
      if (ch) ch.setAttribute('hidden', '');
    });

    if (darkQuery && darkQuery.addEventListener) {
      darkQuery.addEventListener('change', function () { if (state.theme === 'auto') applyTheme(); });
    }

    // Zoom: whole steps (1x, 2x, ...), any value can also be typed.
    function stepZoom(dir) {
      const optic = opticOf(currentRifle());
      const cur = optic.mag || 1;
      const next = dir > 0 ? Math.floor(cur + 1e-9) + 1 : Math.ceil(cur - 1e-9) - 1;
      optic.mag = Reticles.clampZoom(next);
      save(); renderInputs(); schedule();
    }
    $('mag-down').addEventListener('click', function () { stepZoom(-1); });
    $('mag-up').addEventListener('click', function () { stepZoom(1); });
    $('mag-fit').addEventListener('click', function () {
      // Finish any calculation still waiting for the next frame, so Fit uses
      // the hold for the current inputs (e.g. a range typed a moment ago).
      if (pending) { pending = false; compute(); }
      const optic = opticOf(currentRifle());
      // With the target shown, keep all of it in view (hold + ¾ of its height).
      const minExtent = state.showTarget
        ? Math.max(Math.abs(lastHold.elev), Math.abs(lastHold.wind)) + Reticles.angleOf(56, state.target.rangeM, ang())
        : 0;
      let z = Reticles.fitZoom(lastHold.elev, lastHold.wind, ang(), minExtent);
      // Red dots: Fit stops at 6x, about the most a magnifier gives.
      if (Reticles.find(optic.id).style === 'dot') z = Math.min(z, 6);
      optic.mag = z;
      save(); renderInputs(); compute();
    });

    // Reset to defaults: forget everything this browser saved for TruHold and
    // reload, so the app opens exactly as it does the first time.
    $('reset-btn').addEventListener('click', function () {
      const ok = window.confirm('Reset TruHold to how it looks when first opened?\n\n' +
        'This deletes your saved guns, custom loads, chrono velocities and settings on this device. ' +
        'Use "Export guns & loads" in the Gun panel first if you want to keep them.');
      if (!ok) return;
      resetting = true;
      try {
        Object.keys(KEYS).forEach(function (k) { window.localStorage.removeItem(KEYS[k]); });
      } catch (e) { /* storage unavailable: nothing saved to clear */ }
      window.location.reload();
    });

    $('theme-btn').addEventListener('click', function () {
      state.theme = THEMES[(THEMES.indexOf(state.theme) + 1) % THEMES.length];
      save(); applyTheme();
    });

    wireTools();

    // Remember which panels are open between visits.
    document.querySelectorAll('details.panel').forEach(function (d) {
      if (state.panels[d.id] !== undefined) d.open = state.panels[d.id];
      d.addEventListener('toggle', function () {
        state.panels[d.id] = d.open;
        save();
        if (d.open) schedule(); // redraw at the real width / fill tools that only run when open
      });
    });

    let resizeTimer = null;
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(schedule, 150);
    });
  }

  // ---------------------------------------------------------------------------
  // Start
  // ---------------------------------------------------------------------------
  applyTheme();
  renderStaticSelects();
  wire();
  renderAll();

  // Service worker: caches the app so it works offline. Only on http(s).
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* offline install unavailable */ });
    });
  }
})();
