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
    units: { system: 'imperial', angle: 'mil' },
    theme: 'auto',         // auto | dark | light
    palette: 'tan',        // standard | tan | olive
    rifleId: null,
    target: { rangeM: 500 * YD },
    wind: { speedMs: 10 * 0.44704, clock: 3 },
    env: {
      tempC: 15, humidity: 0.5, pressureMode: 'altitude',
      altitudeM: 0, pressurePa: 101325, angleDeg: 0
    },
    spinEnabled: true,
    showTarget: false,     // draw a USPSA target on the reticle
    dope: { intervalM: 100 * YD, maxM: 1000 * YD },
    chart: { intervalM: 25 * YD, maxM: 1000 * YD, kind: 'path' },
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
    return {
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
    };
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
    return spec;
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
    const d = Units.decimals(kind, sys()) + 2;
    return String(parseFloat(Units.fromSI(kind, v, sys()).toFixed(d)));
  }

  /** Input box text → SI value (NaN if not a number). */
  function parseInput(kind, text) {
    const n = parseFloat(text);
    if (!isFinite(n)) return NaN;
    if (kind === 'number') return n;
    if (kind === 'percent') return Math.max(0, Math.min(100, n)) / 100;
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
      rifle.optic = opticFor(v);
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

    const problem = !spec ? 'Pick a load.' :
      !(spec.bc > 0) ? 'Enter a BC.' :
      !(spec.mv > 0) ? 'Enter a muzzle velocity.' :
      !(spec.weightKg > 0) ? 'Enter a bullet weight.' :
      !(rifle.zeroRangeM > 0) ? 'Enter a zero range.' :
      !(rifle.sightHeightM >= 0) ? 'Enter a sight height.' : '';
    if (problem) { showProblem(problem); return; }

    const dopeRanges = rangeList(state.dope.intervalM, state.dope.maxM);
    const chartRanges = rangeList(state.chart.intervalM, state.chart.maxM);
    const target = Math.max(0, state.target.rangeM || 0);

    const useSpin = state.spinEnabled && spec.diameterM > 0 && spec.lengthM > 0 && rifle.twistM > 0;
    const input = {
      dragModel: spec.model,
      bc: spec.bc,
      mv: spec.mv,
      massKg: spec.weightKg,
      sightHeight: rifle.sightHeightM,
      zeroRange: rifle.zeroRangeM,
      tempC: state.env.tempC,
      pressurePa: currentPressure(),
      humidity: state.env.humidity,
      shotAngle: (state.env.angleDeg || 0) * Math.PI / 180,
      windSpeed: state.wind.speedMs || 0,
      windClock: state.wind.clock,
      spin: useSpin ? {
        twistM: rifle.twistM, rightHand: rifle.twistDir !== 'left',
        diameterM: spec.diameterM, lengthM: spec.lengthM
      } : null,
      ranges: [target].concat(dopeRanges, chartRanges)
    };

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

    renderHold(byRange.get(key(target)), spec, rifle);
    renderTable(pick(dopeRanges), rifle, target, result.subsonicRange);
    renderChart(pick(chartRanges), target);
    renderReadouts(result, spec, rifle);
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
    $('hold-load').textContent = spec.name + ' · ' + spec.model + ' ' + spec.bc.toFixed(3) + ' · ' +
      Units.format('barrel', rifle.barrelM, s) + ' ' + Units.label('barrel', s) + ' barrel · ' + zero + ' zero';
    $('hold-mv').textContent = Units.format('velocity', spec.mv, s) + ' ' + Units.label('velocity', s) +
      (spec.chrono ? ' (yours)' : ' (est.)');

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
    const r = Reticles.render(def, {
      unit: ang(), elev: elev, wind: wind, zoom: optic.mag, calMag: optic.calMag,
      targetRangeM: state.showTarget ? state.target.rangeM : 0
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

  function renderTable(points, rifle, target, subsonicRange) {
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
    html.setAttribute('data-palette', state.palette || 'tan');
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

    $('theme-btn').addEventListener('click', function () {
      state.theme = THEMES[(THEMES.indexOf(state.theme) + 1) % THEMES.length];
      save(); applyTheme();
    });

    // Remember which panels are open between visits.
    document.querySelectorAll('details.panel').forEach(function (d) {
      if (state.panels[d.id] !== undefined) d.open = state.panels[d.id];
      d.addEventListener('toggle', function () {
        state.panels[d.id] = d.open;
        save();
        if (d.id === 'chart-panel' && d.open) schedule(); // redraw at the real width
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
