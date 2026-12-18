/*
 * units.js — unit definitions and conversions to/from SI.
 *
 * The app keeps every value in SI internally. Each input on the page has a
 * "kind" (range, drop, velocity, ...). For the current unit system, a kind maps
 * to one display unit, and these helpers convert between that unit and SI.
 */
(function (root) {
  'use strict';

  // factor: multiply a display value by this to get SI. (Temperature is special.)
  const UNITS = {
    yd:   { label: 'yd',     factor: 0.9144 },
    m:    { label: 'm',      factor: 1 },
    in:   { label: 'in',     factor: 0.0254 },
    cm:   { label: 'cm',     factor: 0.01 },
    mm:   { label: 'mm',     factor: 0.001 },
    ft:   { label: 'ft',     factor: 0.3048 },
    fps:  { label: 'fps',    factor: 0.3048 },
    mps:  { label: 'm/s',    factor: 1 },
    mph:  { label: 'mph',    factor: 0.44704 },
    kmh:  { label: 'km/h',   factor: 1 / 3.6 },
    gr:   { label: 'gr',     factor: 0.00006479891 },
    g:    { label: 'g',      factor: 0.001 },
    ftlb: { label: 'ft·lbf', factor: 1.3558179 },
    J:    { label: 'J',      factor: 1 },
    inHg: { label: 'inHg',   factor: 3386.389 },
    hPa:  { label: 'hPa',    factor: 100 },
    // Powder temperature sensitivity: 1 fps per °F = 0.3048 m/s per 5/9 °C.
    fpsF: { label: 'fps/°F', factor: 0.3048 * 9 / 5 },
    mpsC: { label: 'm/s/°C', factor: 1 },
    F:    { label: '°F' },
    C:    { label: '°C' }
  };

  // Which unit each kind of value uses in each system.
  const SYSTEMS = {
    imperial: {
      range: 'yd', drop: 'in', sight: 'in', velocity: 'fps', wind: 'mph',
      energy: 'ftlb', temp: 'F', pressure: 'inHg', altitude: 'ft',
      weight: 'gr', bulletLength: 'in', twist: 'in', barrel: 'in', sens: 'fpsF'
    },
    metric: {
      range: 'm', drop: 'cm', sight: 'cm', velocity: 'mps', wind: 'mps',
      energy: 'J', temp: 'C', pressure: 'hPa', altitude: 'm',
      weight: 'g', bulletLength: 'mm', twist: 'mm', barrel: 'cm', sens: 'mpsC'
    }
  };

  // Sensible number of decimals to show for each display unit.
  const DECIMALS = {
    yd: 0, m: 0, in: 1, cm: 1, mm: 1, ft: 0, fps: 0, mps: 0, mph: 1, kmh: 1,
    gr: 1, g: 2, ftlb: 0, J: 0, inHg: 2, hPa: 0, F: 0, C: 1, fpsF: 1, mpsC: 2
  };

  function unitFor(kind, system) {
    const u = SYSTEMS[system] && SYSTEMS[system][kind];
    if (!u) throw new Error('No unit for ' + kind + ' in ' + system);
    return u;
  }

  /** Convert a display value of `kind` in `system` to SI. */
  function toSI(kind, value, system) {
    const u = unitFor(kind, system);
    if (u === 'F') return (value - 32) * 5 / 9;   // °F → °C
    if (u === 'C') return value;                   // °C is our "SI" temperature
    return value * UNITS[u].factor;
  }

  /** Convert an SI value of `kind` to the display unit of `system`. */
  function fromSI(kind, value, system) {
    const u = unitFor(kind, system);
    if (u === 'F') return value * 9 / 5 + 32;
    if (u === 'C') return value;
    return value / UNITS[u].factor;
  }

  function label(kind, system) {
    return UNITS[unitFor(kind, system)].label;
  }

  function decimals(kind, system) {
    return DECIMALS[unitFor(kind, system)];
  }

  /** Format an SI value for display: number only, rounded for its unit. */
  function format(kind, value, system, extraDecimals) {
    if (!isFinite(value)) return '—';
    const d = decimals(kind, system) + (extraDecimals || 0);
    const text = fromSI(kind, value, system).toFixed(Math.max(0, d));
    return Number(text) === 0 ? text.replace('-', '') : text; // no "-0.0"
  }

  // --- Angles -----------------------------------------------------------------
  // MIL = milliradian. MOA = true minute of angle (1.047" at 100 yd).
  const ANGLE = {
    mil: { label: 'MIL', perRad: 1000, decimals: 1 },
    moa: { label: 'MOA', perRad: 10800 / Math.PI, decimals: 2 }
  };

  function angleFromRad(rad, unit) { return rad * ANGLE[unit].perRad; }
  function angleToRad(value, unit) { return value / ANGLE[unit].perRad; }

  /** Turret clicks for a correction angle (rad), given a click value in its own unit. */
  function clicks(rad, clickValue, clickUnit) {
    if (!(clickValue > 0)) return NaN;
    return angleFromRad(rad, clickUnit) / clickValue;
  }

  const Units = {
    UNITS: UNITS,
    SYSTEMS: SYSTEMS,
    ANGLE: ANGLE,
    toSI: toSI,
    fromSI: fromSI,
    label: label,
    decimals: decimals,
    format: format,
    angleFromRad: angleFromRad,
    angleToRad: angleToRad,
    clicks: clicks
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Units;
  } else {
    root.Units = Units;
  }
})(this);
