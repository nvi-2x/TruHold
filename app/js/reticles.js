/*
 * reticles.js — optic / reticle catalog and an SVG drawing function.
 * No DOM access: render() returns an SVG string, so it can be tested in Node.
 *
 * Units
 *   Red dots and holographic sights are specified in MOA (that is how they
 *   are sold) and converted for display. Scope reticles (hash, tree, duplex)
 *   are drawn in whichever angle unit the app is set to, so every scope
 *   reticle is available in both MIL and MOA.
 *
 * Zoom and focal plane
 *   Every optic can be viewed at any zoom (1x-40x), like turning the power
 *   ring. At 1x the view shows ZOOM_1X_MIL mil from centre to edge.
 *   FFP and red dots: the reticle grows with the image, so the view simply
 *   covers ZOOM_1X / zoom of true angle; subtensions are true at any zoom.
 *   SFP: the reticle stays the same size in the eyepiece. Its subtensions are
 *   true only at the calibrated power (cal). At another power:
 *       reticle reading = true angle × (zoom / cal)
 *   so zooming in moves the hold point outward on a fixed-size reticle.
 *
 * Geometry notes
 *   - Vortex AMG UH-1 Gen II EBR-CQB: 1 MOA dot, 65 MOA ring with marks at
 *     12/3/9 o'clock, 12 MOA triangle at 6 o'clock (published retail specs).
 *   - Holosun SPR: 1.5 MOA dot, 65 MOA circle, three 1 MOA holdover dots for
 *     M193 @ 3050 fps. Holosun does not publish the dot positions; the values
 *     below were computed with this app's solver (M193, 2.6" sight height,
 *     50 yd zero, standard atmosphere).
 *   - Generic LPVO / hunting BDC marks: computed the same way for M193 with a
 *     100 yd zero. They are illustrations, not any one maker's reticle.
 */
(function (root) {
  'use strict';

  const MOA_PER_MIL = 10800 / Math.PI / 1000; // ≈ 3.4377

  /** Convert an MOA value to the display unit ('mil' or 'moa'). */
  function fromMoa(v, unit) { return unit === 'mil' ? v / MOA_PER_MIL : v; }

  const GROUPS = [
    'Pistol red dot', 'AR red dot', 'Holographic / BDC dot',
    'LPVO (SFP)', 'LPVO (FFP)', 'Hunting scope (SFP)', 'Long range scope (FFP)'
  ];

  // style 'dot': red dots / holographic (1x). Sizes in MOA.
  function dot(id, group, name, o) {
    return Object.assign({ id: id, group: group, name: name, style: 'dot', focal: '1x', zoom: 1 }, o);
  }
  // style 'scope': pattern = 'hash' | 'tree' | 'duplex' | 'bdc'.
  // zoom: default viewing power. cal: SFP calibrated power (user can change).
  // span: how far the reticle markings extend from centre (MIL; ×3.44 for MOA).
  function scope(id, group, name, focal, zoom, pattern, o) {
    return Object.assign({ id: id, group: group, name: name, style: 'scope', focal: focal,
      zoom: zoom, pattern: pattern, span: 10 }, o || {});
  }

  // M193 holds (MOA) for the illustrative BDC reticles — see notes above.
  const SPR_HOLDS = [{ moa: 2.1, label: '300' }, { moa: 5.6, label: '400' }, { moa: 10.1, label: '500' }];
  const BDC_556 = [{ moa: 1.1, label: '2' }, { moa: 3.6, label: '3' }, { moa: 7.0, label: '4' },
    { moa: 11.5, label: '5' }];

  const RETICLES = [
    dot('pistol-dot-3', 'Pistol red dot', '3 MOA dot', { dot: 3 }),
    dot('pistol-dot-6', 'Pistol red dot', '6 MOA dot', { dot: 6 }),
    dot('pistol-circle-32', 'Pistol red dot', '32 MOA circle + 2 MOA dot', { dot: 2, ring: 32 }),

    dot('ar-dot-2-22', 'AR red dot', '2 MOA dot · 22 mm window', { dot: 2, window: '22 mm' }),
    dot('ar-dot-2-26', 'AR red dot', '2 MOA dot · 26 mm window', { dot: 2, window: '26 mm' }),
    dot('ar-circle-65-22', 'AR red dot', '65 MOA circle + 2 MOA dot · 22 mm', { dot: 2, ring: 65, window: '22 mm' }),
    dot('ar-circle-65-26', 'AR red dot', '65 MOA circle + 2 MOA dot · 26 mm', { dot: 2, ring: 65, window: '26 mm' }),

    dot('holo-68', 'Holographic / BDC dot', 'EOTech-style 68 MOA ring + 1 MOA dot',
      { dot: 1, ring: 68, ticks: ['n', 'e', 's', 'w'] }),
    dot('holo-uh1', 'Holographic / BDC dot', 'Vortex AMG UH-1 EBR-CQB (65 MOA ring, 1 MOA dot)',
      { dot: 1, ring: 65, ticks: ['n', 'e', 'w'], triangle: 12 }),
    dot('holo-spr', 'Holographic / BDC dot', 'Holosun SPR (65 MOA circle, 1.5 MOA dot, M193 holds)',
      { dot: 1.5, ring: 65, bdc: SPR_HOLDS, window: '26 mm',
        note: 'Holdover dots placed for M193 @ 3050 fps with a 50 yd zero (computed by this app).' }),

    scope('lpvo-sfp-bdc', 'LPVO (SFP)', 'LPVO · SFP · 5.56 BDC horseshoe', 'SFP', 6, 'bdc',
      { cal: 6, ring: 10, bdc: BDC_556,
        note: 'Generic 5.56 BDC: marks for M193 at 200-500 yd with a 100 yd zero (labels = hundreds of yards).' }),
    scope('lpvo-sfp-hash', 'LPVO (SFP)', 'LPVO · SFP · hash marks', 'SFP', 8, 'hash', { cal: 8 }),
    scope('lpvo-ffp-hash', 'LPVO (FFP)', 'LPVO · FFP · hash marks', 'FFP', 6, 'hash'),
    scope('lpvo-ffp-tree', 'LPVO (FFP)', 'LPVO · FFP · Christmas tree', 'FFP', 8, 'tree'),

    scope('hunt-duplex', 'Hunting scope (SFP)', 'Hunting · SFP · duplex', 'SFP', 9, 'duplex', { cal: 9, post: 14 }),
    scope('hunt-bdc', 'Hunting scope (SFP)', 'Hunting · SFP · BDC duplex', 'SFP', 12, 'duplex',
      { cal: 12, post: 18, bdc: BDC_556.map(function (b) { return { moa: b.moa, label: b.moa.toFixed(1) }; }),
        note: 'Generic BDC: marks labelled in MOA at the calibrated power.' }),
    scope('hunt-hash', 'Hunting scope (SFP)', 'Hunting · SFP · hash marks', 'SFP', 15, 'hash', { cal: 15 }),

    scope('lr-ffp-hash', 'Long range scope (FFP)', 'Long range · FFP · standard hash', 'FFP', 15, 'hash', { fine: true }),
    scope('lr-ffp-tree', 'Long range scope (FFP)', 'Long range · FFP · Christmas tree', 'FFP', 15, 'tree', { fine: true })
  ];

  // Suggested reticle for each platform (used for new guns / platform changes).
  const DEFAULT_FOR_PLATFORM = {
    bolt: 'lr-ffp-hash', ar15: 'ar-circle-65-26', ar10: 'lpvo-ffp-tree', pcc: 'ar-circle-65-22',
    semi: 'lpvo-sfp-hash', lever: 'hunt-duplex', single: 'hunt-duplex', rimfire: 'hunt-hash',
    pistol: 'pistol-dot-3', revolver: 'pistol-dot-6'
  };

  const ZOOM_1X_MIL = 30;            // view radius at 1x (mil); ≈ 103 MOA
  const ZOOM_MIN = 1;
  const ZOOM_MAX = 40;

  function clampZoom(z) {
    return Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z > 0 ? z : 1));
  }

  /**
   * The zoom that keeps a hold (true angles in `unit`) comfortably in view.
   * minExtent (optional, `unit`): show at least this much from centre to edge,
   * e.g. so a whole target fits.
   */
  function fitZoom(elev, wind, unit, minExtent) {
    const need = Math.max(Math.max(Math.abs(elev), Math.abs(wind)) * 1.3, minExtent || 0);
    const base = unit === 'mil' ? ZOOM_1X_MIL : ZOOM_1X_MIL * MOA_PER_MIL;
    if (!(need > 0)) return 4;
    // Same answer for FFP and SFP: the hold reaches the edge when zoom = base / need.
    return clampZoom(Math.floor(base / need * 2) / 2);
  }

  // USPSA / IPSC metric target, in cm. x right, y down from the top of the
  // body. Overall 45 × 75 cm (≈ 18" × 30" with the head); A zone 15 × 28 cm
  // (≈ 5.9" × 11"). Zone outlines follow the standard metric target; the
  // exact chamfers are approximate. The aim point is the centre of the body
  // A zone ("centre mass").
  const USPSA = {
    widthCm: 45,
    aim: [0, 24],
    head: [[-7.5, -15], [7.5, -15], [7.5, 0], [-7.5, 0]],
    body: [[-13.5, 0], [13.5, 0], [22.5, 9], [22.5, 49], [13.5, 58], [-13.5, 58], [-22.5, 49], [-22.5, 9]],
    c: [[-9, 5], [9, 5], [15, 11], [15, 47], [9, 53], [-9, 53], [-15, 47], [-15, 11]],
    a: [[-7.5, 10], [7.5, 10], [7.5, 38], [-7.5, 38]],
    headA: [[-5, -11], [5, -11], [5, -4], [-5, -4]]
  };

  /** Angle subtended by `cm` at `rangeM`, in `unit` ('mil' | 'moa'). */
  function angleOf(cm, rangeM, unit) {
    const rad = (cm / 100) / rangeM;
    return unit === 'mil' ? rad * 1000 : rad * 10800 / Math.PI;
  }

  function find(id) {
    return RETICLES.find(function (r) { return r.id === id; }) || null;
  }

  // ---------------------------------------------------------------------------
  // Drawing
  // ---------------------------------------------------------------------------
  function fmt(n) { return (Math.round(n * 100) / 100).toString(); }
  function line(x1, y1, x2, y2, cls) {
    return '<line class="' + cls + '" x1="' + fmt(x1) + '" y1="' + fmt(y1) + '" x2="' + fmt(x2) + '" y2="' + fmt(y2) + '"/>';
  }
  function circle(cx, cy, r, cls) {
    return '<circle class="' + cls + '" cx="' + fmt(cx) + '" cy="' + fmt(cy) + '" r="' + fmt(r) + '"/>';
  }
  function text(x, y, s, cls, anchor) {
    return '<text class="' + cls + '" x="' + fmt(x) + '" y="' + fmt(y) + '"' +
      (anchor ? ' text-anchor="' + anchor + '"' : '') + '>' + s + '</text>';
  }

  /** Smallest "nice" step ≥ minStep. */
  function niceStep(minStep) {
    const steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100];
    for (let i = 0; i < steps.length; i++) if (steps[i] >= minStep - 1e-9) return steps[i];
    return 100;
  }

  /**
   * Draw a reticle with the hold point.
   * @param {object} def  an entry of RETICLES
   * @param {object} o    { unit: 'mil'|'moa', elev, wind (true holds in `unit`,
   *                        elev + = up, wind + = dial right), zoom, calMag (SFP),
   *                        targetRangeM: draw a USPSA target at this range with
   *                        its centre mass on the hold point (omit for none),
   *                        holdCurve: [{ r, e }] range (display units) and true
   *                        elevation hold (`unit`) for labelling each hash mark
   *                        below centre with the distance it holds for }
   * @returns {{svg, factor, zoom, cal, offView, reading: {x, y}}}
   *   factor: reticle units per true unit (≠ 1 only for SFP off calibrated power)
   *   reading: where the hold sits on the reticle, in reticle units
   *   offView: the hold is outside the visible field (an edge arrow points to it)
   */
  function render(def, o) {
    const unit = o.unit;
    const sfp = def.focal === 'SFP';
    const zoom = clampZoom(o.zoom || def.zoom || 1);
    const cal = sfp ? clampZoom(o.calMag || def.cal || zoom) : null;
    const factor = sfp ? zoom / cal : 1;

    // Hold point in reticle units. SVG y grows downward, so "hold low" is +y.
    // The point sits where the bullet lands: below centre for drop and on the
    // side the wind pushes the bullet (opposite the dial-right correction).
    const hx = -(o.wind || 0) * factor;
    const hy = (o.elev || 0) * factor;

    // How much reticle (in reticle units) fits from centre to edge.
    const base = unit === 'mil' ? ZOOM_1X_MIL : ZOOM_1X_MIL * MOA_PER_MIL;
    const extent = sfp ? base / cal : base / zoom;
    const k = 100 / extent; // px per reticle unit (view radius = 100 px)
    const span = def.span ? (unit === 'mil' ? def.span : def.span * MOA_PER_MIL * 1.05) : extent;
    const markTo = Math.min(extent, span);

    const major = unit === 'mil' ? 1 : 2;
    let minor = unit === 'mil' ? (def.fine ? 0.2 : 0.5) : 1;
    if (minor * k < 3) minor = Math.max(major, niceStep(6 / k)); // too dense: thin out
    const labelStep = Math.max(major, niceStep(24 / k));

    const out = [];
    out.push('<defs><clipPath id="ret-clip"><circle r="100"/></clipPath></defs>');
    out.push(circle(0, 0, 100, 'ret-ring'));
    out.push('<g clip-path="url(#ret-clip)">');

    // USPSA target behind the reticle. The shooter puts the hold point on
    // centre mass, so the A-zone centre sits on the hold point. Its size is
    // its true angular size at the target range (scaled like the hold for SFP).
    let targetWidth = null;
    let targetHalfPx = 0;
    if (o.targetRangeM > 0) {
      const s = angleOf(1, o.targetRangeM, unit) * factor * k; // px per cm
      const ox = -(o.wind || 0) * factor * k - USPSA.aim[0] * s;
      const oy = (o.elev || 0) * factor * k - USPSA.aim[1] * s;
      const poly = function (pts, cls) {
        return '<path class="' + cls + '" d="' + pts.map(function (p, i) {
          return (i ? 'L' : 'M') + fmt(ox + p[0] * s) + ' ' + fmt(oy + p[1] * s);
        }).join(' ') + ' Z"/>';
      };
      out.push('<g class="ret-target">', poly(USPSA.head, 'ret-target-fill'), poly(USPSA.body, 'ret-target-fill'),
        poly(USPSA.c, 'ret-target-zone'), poly(USPSA.a, 'ret-target-zone'), poly(USPSA.headA, 'ret-target-zone'), '</g>');
      targetWidth = angleOf(USPSA.widthCm, o.targetRangeM, unit) * factor;
      targetHalfPx = 37.5 * s; // half the target's 75 cm height
    }

    // Ticks along both axes with labels; `cls` picks faint (red dot) or ink.
    function axisTicks(cls, longLen, shortLen, upperVertical, limit) {
      for (let v = minor; v <= (limit || extent) + 1e-9; v += minor) {
        const isMajor = Math.abs(v / major - Math.round(v / major)) < 1e-6;
        const len = isMajor ? longLen : shortLen;
        const d = v * k;
        out.push(line(d, -len, d, len, cls), line(-d, -len, -d, len, cls));
        out.push(line(-len, d, len, d, cls));
        if (upperVertical) out.push(line(-len, -d, len, -d, cls));
        const isLabel = Math.abs(v / labelStep - Math.round(v / labelStep)) < 1e-6;
        if (isLabel && d < 92) {
          out.push(text(d, -len - 3, fmt(v), 'ret-num', 'middle'));
          out.push(text(len + 2.5, d + 3, fmt(v), 'ret-num'));
        }
      }
    }

    if (def.style === 'dot') {
      // Faint scale so holds can be read (not part of the real reticle).
      out.push(line(-100, 0, 100, 0, 'ret-scale'), line(0, -100, 0, 100, 'ret-scale'));
      axisTicks('ret-scale', 3, 0, true);
      if (def.ring) {
        const R = fromMoa(def.ring, unit) / 2 * k;
        out.push(circle(0, 0, R, 'ret-red-ring'));
        (def.ticks || []).forEach(function (t) {
          const dir = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[t];
          out.push(line(dir[0] * R, dir[1] * R, dir[0] * (R + 7), dir[1] * (R + 7), 'ret-red-line'));
        });
        if (def.triangle) {
          const h = fromMoa(def.triangle, unit) * k;
          out.push('<path class="ret-red-fill" d="M0 ' + fmt(R - h) + ' L' + fmt(h * 0.58) + ' ' + fmt(R) +
            ' L' + fmt(-h * 0.58) + ' ' + fmt(R) + ' Z"/>');
        }
      }
      (def.bdc || []).forEach(function (b) {
        const y = fromMoa(b.moa, unit) * k;
        out.push(circle(0, y, Math.max(1.3, fromMoa(0.5, unit) * k), 'ret-red-fill'));
        out.push(text(5, y + 3, b.label, 'ret-red-num'));
      });
      out.push(circle(0, 0, Math.max(1.6, fromMoa(def.dot, unit) / 2 * k), 'ret-red-fill'));
    } else {
      // Scope reticles
      if (def.pattern === 'duplex') {
        const p = fromMoa(def.post, unit) * k; // where the heavy posts start
        out.push(line(-p, 0, p, 0, 'ret-line'), line(0, -p, 0, p, 'ret-line'));
        out.push(line(p, 0, 100, 0, 'ret-post'), line(-p, 0, -100, 0, 'ret-post'));
        out.push(line(0, p, 0, 100, 'ret-post'), line(0, -p, 0, -100, 'ret-post'));
      } else {
        out.push(line(-100, 0, 100, 0, 'ret-line'), line(0, -100, 0, 100, 'ret-line'));
      }
      if (def.pattern === 'hash') axisTicks('ret-tick', 5, 2.5, true, markTo);
      if (def.pattern === 'tree') {
        axisTicks('ret-tick', 5, 2.5, true, markTo);
        // Rows of windage dots below centre, widening with distance.
        for (let i = 1; i * major * k <= 96 && i * major <= markTo + 1e-9; i++) {
          const y = i * major * k;
          const width = Math.min(i + 1, 8);
          for (let j = 1; j <= width; j++) {
            const x = j * major * k;
            if (x > 96) break;
            out.push(circle(x, y, 1.1, 'ret-ink-fill'), circle(-x, y, 1.1, 'ret-ink-fill'));
          }
        }
      }
      if (def.ring && def.pattern === 'bdc') {
        out.push(circle(0, 0, fromMoa(def.ring, unit) / 2 * k, 'ret-ink-ring'));
        out.push(circle(0, 0, Math.max(1.4, fromMoa(1, unit) / 2 * k), 'ret-ink-fill'));
      }
      (def.bdc || []).forEach(function (b) {
        const y = fromMoa(b.moa, unit) * k;
        const w = Math.max(4, Math.min(12, 3 + y * 0.12));
        out.push(line(-w, y, w, y, 'ret-bdc'));
        out.push(text(w + 3, y + 3, b.label, 'ret-num'));
      });
    }

    // Range labels: the distance each hash mark below centre holds for.
    let labelled = 0;
    if (o.holdCurve && o.holdCurve.length > 2) {
      const cv = o.holdCurve;
      // Elevation dips (bullet above the line of sight) before the far zero,
      // so search from the lowest point onward.
      let start = 0;
      for (let i = 1; i < cv.length; i++) if (cv[i].e < cv[start].e) start = i;
      const rangeFor = function (e) {
        for (let i = start; i < cv.length - 1; i++) {
          if (cv[i].e <= e && cv[i + 1].e >= e) {
            return cv[i].r + (cv[i + 1].r - cv[i].r) * (e - cv[i].e) / (cv[i + 1].e - cv[i].e);
          }
        }
        return NaN;
      };
      const step = Math.max(minor, niceStep(11 / k)); // every hash, if labels stay ≥ 11 px apart
      for (let v = step; v * k <= 94; v += step) {
        const r = rangeFor(v / factor);
        if (!isFinite(r)) continue;
        out.push(text(-6, v * k + 2.5, String(Math.round(r)), 'ret-range', 'end'));
        labelled++;
      }
    }

    // Hold point and guides. If it is outside the view, point at it from the edge.
    const px = hx * k;
    const py = hy * k;
    const dist = Math.sqrt(px * px + py * py);
    const offView = dist > 94;
    out.push(line(0, py, px, py, 'ret-guide'), line(px, 0, px, py, 'ret-guide'));
    if (!offView) {
      // With a target, keep the dot small so the target shows; if the target
      // is smaller than the usual ring, ring the whole target instead.
      const ringR = targetHalfPx > 0 && targetHalfPx < 20 ? targetHalfPx + 4 : 7;
      out.push(circle(px, py, ringR, 'ret-hold-ring'), circle(px, py, targetHalfPx > 0 ? 1.6 : 3.2, 'ret-hold'));
    }
    out.push('</g>');
    if (offView) {
      const ux = px / dist;
      const uy = py / dist;
      const tipX = ux * 97, tipY = uy * 97;
      const bx = ux * 84, by = uy * 84;
      out.push('<path class="ret-hold" d="M' + fmt(tipX) + ' ' + fmt(tipY) +
        ' L' + fmt(bx - uy * 6) + ' ' + fmt(by + ux * 6) + ' L' + fmt(bx + uy * 6) + ' ' + fmt(by - ux * 6) + ' Z"/>');
    }

    const unitLabel = unit === 'mil' ? 'MIL' : 'MOA';
    out.push(text(96, 106, unitLabel, 'ret-unit', 'end'));
    out.push(text(-96, 106, fmt(zoom) + 'x' + (sfp ? ' · SFP true at ' + fmt(cal) + 'x' :
      def.focal === 'FFP' ? ' · FFP' : ''), 'ret-unit'));
    if (def.window) out.push(text(-96, -98, def.window, 'ret-unit'));

    return { svg: out.join(''), factor: factor, zoom: zoom, cal: cal, offView: offView,
      reading: { x: hx, y: hy }, targetWidth: targetWidth, labelled: labelled };
  }

  const Reticles = {
    GROUPS: GROUPS, RETICLES: RETICLES, DEFAULT_FOR_PLATFORM: DEFAULT_FOR_PLATFORM,
    ZOOM_MIN: ZOOM_MIN, ZOOM_MAX: ZOOM_MAX,
    USPSA: USPSA, angleOf: angleOf,
    find: find, render: render, fitZoom: fitZoom, clampZoom: clampZoom, fromMoa: fromMoa
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Reticles;
  } else {
    root.Reticles = Reticles;
  }
})(this);
