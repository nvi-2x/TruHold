/*
 * library.js — built-in data: calibers, factory loads and rifle platforms.
 * Data only. No physics, no DOM.
 *
 * Values are in the units manufacturers publish (grains, inches, fps, psi,
 * lb/in²) and are converted to SI by app.js when used.
 *
 * MV is the factory figure at the manufacturer's test barrel (refBarrel).
 * The app estimates MV for your barrel with Ballistics.barrelVelocity, which
 * needs each caliber's case capacity. A chronographed MV always wins.
 *
 * TODO before public release: check every entry against the current
 * manufacturer data sheet / SAAMI / CIP and set verified: true. These were
 * entered from published specs but have not been re-checked against sources.
 * Pistol and rimfire BCs in particular vary a lot between sources.
 */
(function (root) {
  'use strict';

  // diameter: bullet diameter (in). twist: common factory twist (in/turn).
  // caseCap: case capacity (grains of water), used for the barrel-length model.
  // pressures: maximum average pressure (psi) by standard. The first entry is
  //   the default; a load can name another (e.g. '+P', 'NATO').
  //   NATO values are EPVAT figures converted to psi; CIP where no SAAMI spec.
  // kind: 'rimfire' | 'pistol' | 'rifle' (picks barrel lengths for the MV table)
  function cal(id, name, kind, diameter, twist, caseCap, pressures) {
    return { id: id, name: name, kind: kind, diameter: diameter, twist: twist,
      caseCap: caseCap, pressures: pressures };
  }

  const CALIBERS = [
    // Rimfire
    cal('22lr',      '.22 LR',                'rimfire', 0.223, 16,    3.1,  { SAAMI: 24000 }),
    cal('22wmr',     '.22 WMR',               'rimfire', 0.224, 16,    6.2,  { SAAMI: 24000 }),
    // Pistol
    cal('57x28',     '5.7x28mm',              'pistol',  0.224, 9,     12.5, { SAAMI: 50000 }),
    cal('380',       '.380 ACP',              'pistol',  0.355, 16,    7.5,  { SAAMI: 21500 }),
    cal('9mm',       '9mm Luger',             'pistol',  0.355, 10,    10,   { SAAMI: 35000, '+P': 38500, NATO: 36500 }),
    cal('38spl',     '.38 Special',           'pistol',  0.357, 18.75, 23,   { SAAMI: 17000, '+P': 20000 }),
    cal('357',       '.357 Magnum',           'pistol',  0.357, 18.75, 26,   { SAAMI: 35000 }),
    cal('40sw',      '.40 S&W',               'pistol',  0.400, 16,    15,   { SAAMI: 35000 }),
    cal('10mm',      '10mm Auto',             'pistol',  0.400, 16,    18,   { SAAMI: 37500 }),
    cal('45acp',     '.45 ACP',               'pistol',  0.451, 16,    26,   { SAAMI: 21000, '+P': 23000 }),
    cal('44mag',     '.44 Magnum',            'pistol',  0.429, 20,    38,   { SAAMI: 36000 }),
    // Rifle
    cal('223',       '.223 Rem / 5.56 NATO',  'rifle',   0.224, 8,     28.5, { SAAMI: 55000, NATO: 62366 }),
    cal('224valk',   '.224 Valkyrie',         'rifle',   0.224, 7,     33,   { SAAMI: 55000 }),
    cal('300blk',    '.300 Blackout',         'rifle',   0.308, 8,     21,   { SAAMI: 55000 }),
    cal('762x39',    '7.62x39mm',             'rifle',   0.311, 9.45,  35.6, { SAAMI: 45000 }),
    cal('3030',      '.30-30 Win',            'rifle',   0.308, 12,    45,   { SAAMI: 42000 }),
    cal('243',       '.243 Win',              'rifle',   0.243, 10,    54,   { SAAMI: 60000 }),
    cal('6arc',      '6mm ARC',               'rifle',   0.243, 7.5,   34,   { SAAMI: 52000 }),
    cal('6cm',       '6mm Creedmoor',         'rifle',   0.243, 7.5,   52,   { SAAMI: 62000 }),
    cal('65grendel', '6.5 Grendel',           'rifle',   0.264, 8,     35,   { SAAMI: 52000 }),
    cal('65cm',      '6.5 Creedmoor',         'rifle',   0.264, 8,     52.5, { SAAMI: 62000 }),
    cal('65prc',     '6.5 PRC',               'rifle',   0.264, 8,     63,   { SAAMI: 65000 }),
    cal('270',       '.270 Win',              'rifle',   0.277, 10,    67,   { SAAMI: 65000 }),
    cal('7rm',       '7mm Rem Mag',           'rifle',   0.284, 9,     84,   { SAAMI: 61000 }),
    cal('7prc',      '7mm PRC',               'rifle',   0.284, 8,     85,   { SAAMI: 65000 }),
    cal('308',       '.308 Win / 7.62 NATO',  'rifle',   0.308, 10,    56,   { SAAMI: 62000, NATO: 60191 }),
    cal('3006',      '.30-06 Springfield',    'rifle',   0.308, 10,    68,   { SAAMI: 60000 }),
    cal('300wm',     '.300 Win Mag',          'rifle',   0.308, 10,    90,   { SAAMI: 64000 }),
    cal('300prc',    '.300 PRC',              'rifle',   0.308, 8.5,   98,   { SAAMI: 65000 }),
    cal('338lm',     '.338 Lapua Mag',        'rifle',   0.338, 10,    114,  { CIP: 60916 })
  ];

  // Load types, in the order they appear in the ammunition list.
  const LOAD_TYPES = ['Ball / FMJ', 'Match', 'Hunting', 'Defensive', 'Varmint', 'Subsonic'];

  // weight gr, length in (bullet), g1/g7 lb/in², mv fps @ refBarrel in.
  // pressure: key into the caliber's pressures (omit for the default).
  // model: the BC the app uses by default (G7 when one is published).
  /** The id of a built-in load, from its caliber id and name. */
  function loadId(caliber, name) {
    return 'lib:' + caliber + ':' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  }

  function load(caliber, type, name, weight, length, g1, g7, mv, refBarrel, pressure) {
    return {
      id: loadId(caliber, name),
      caliber: caliber, type: type, name: name, weight: weight, length: length,
      g1: g1, g7: g7, model: g7 ? 'G7' : 'G1',
      mv: mv, refBarrel: refBarrel, pressure: pressure || null,
      verified: false
    };
  }

  const B = 'Ball / FMJ', M = 'Match', H = 'Hunting', D = 'Defensive', V = 'Varmint', S = 'Subsonic';

  const LOADS = [
    // .22 LR
    load('22lr', H, '36 gr CPHP high velocity',     36,  0.43,  0.110, null,  1260, 24),
    load('22lr', B, '40 gr LRN high velocity',      40,  0.45,  0.130, null,  1235, 24),
    load('22lr', M, '40 gr LRN standard velocity',  40,  0.45,  0.125, null,  1070, 24),
    // .22 WMR
    load('22wmr', H, '40 gr JHP',                   40,  0.53,  0.110, null,  1875, 24),
    load('22wmr', V, '30 gr V-MAX',                 30,  0.50,  0.095, null,  2200, 24),
    // 5.7x28
    load('57x28', B, '40 gr V-MAX (SS197SR)',       40,  0.81,  0.169, null,  1650, 4.8),
    load('57x28', B, '40 gr FMJ',                   40,  0.81,  0.160, null,  1655, 4.8),
    // .380 ACP
    load('380', B, '95 gr FMJ',                     95,  0.54,  0.075, null,  955,  3.75),
    load('380', D, '90 gr JHP',                     90,  0.50,  0.099, null,  1000, 3.75),
    // 9mm
    load('9mm', B, '115 gr FMJ',                    115, 0.58,  0.140, null,  1180, 4),
    load('9mm', B, '124 gr FMJ',                    124, 0.61,  0.150, null,  1150, 4),
    load('9mm', B, '147 gr FMJ',                    147, 0.66,  0.165, null,  990,  4),
    load('9mm', B, '124 gr FMJ NATO (M882)',        124, 0.61,  0.150, null,  1250, 4.9, 'NATO'),
    load('9mm', D, '115 gr JHP',                    115, 0.55,  0.110, null,  1160, 4),
    load('9mm', D, '124 gr JHP +P',                 124, 0.60,  0.146, null,  1200, 4, '+P'),
    load('9mm', D, '147 gr JHP',                    147, 0.65,  0.155, null,  1000, 4),
    // .38 Special
    load('38spl', B, '130 gr FMJ',                  130, 0.60,  0.130, null,  890,  4),
    load('38spl', B, '158 gr LRN',                  158, 0.69,  0.146, null,  755,  4),
    load('38spl', D, '125 gr JHP +P',               125, 0.56,  0.120, null,  950,  4, '+P'),
    // .357 Magnum
    load('357', D, '125 gr JHP',                    125, 0.56,  0.150, null,  1450, 4),
    load('357', H, '158 gr JSP',                    158, 0.69,  0.206, null,  1240, 4),
    // .40 S&W
    load('40sw', B, '165 gr FMJ',                   165, 0.56,  0.130, null,  1130, 4),
    load('40sw', B, '180 gr FMJ',                   180, 0.60,  0.165, null,  1000, 4),
    load('40sw', D, '180 gr JHP',                   180, 0.58,  0.164, null,  1010, 4),
    // 10mm
    load('10mm', B, '180 gr FMJ',                   180, 0.60,  0.165, null,  1030, 5),
    load('10mm', H, '180 gr XTP (full power)',      180, 0.58,  0.165, null,  1275, 5),
    // .45 ACP
    load('45acp', B, '230 gr FMJ',                  230, 0.68,  0.170, null,  850,  5),
    load('45acp', D, '185 gr JHP',                  185, 0.58,  0.140, null,  1000, 5),
    load('45acp', D, '230 gr JHP +P',               230, 0.66,  0.170, null,  950,  5, '+P'),
    // .44 Magnum
    load('44mag', H, '240 gr XTP',                  240, 0.70,  0.190, null,  1350, 6.5),
    load('44mag', H, '240 gr JSP',                  240, 0.70,  0.175, null,  1180, 4),

    // .223 / 5.56
    load('223', B, '55 gr FMJ M193 (5.56)',         55,  0.74,  0.243, 0.122, 3240, 20, 'NATO'),
    load('223', B, '55 gr FMJ (.223 Rem)',          55,  0.74,  0.243, 0.122, 3240, 24),
    load('223', B, '62 gr M855 green tip (5.56)',   62,  0.906, 0.304, 0.151, 3020, 20, 'NATO'),
    load('223', B, '62 gr M855A1 EPR (5.56)',       62,  0.99,  0.307, 0.152, 3150, 20, 'NATO'),
    load('223', M, '77 gr OTM Mk 262 (5.56)',       77,  0.99,  0.372, 0.186, 2750, 18, 'NATO'),
    load('223', M, '69 gr Sierra MatchKing',        69,  0.90,  0.301, 0.155, 2950, 24),
    load('223', M, '73 gr ELD Match',               73,  0.985, 0.398, 0.200, 2790, 24),
    load('223', M, '75 gr BTHP Match',              75,  0.98,  0.395, 0.199, 2790, 24),
    load('223', M, '77 gr Sierra MatchKing',        77,  0.99,  0.372, 0.186, 2720, 24),
    load('223', V, '40 gr V-MAX',                   40,  0.60,  0.200, null,  3800, 24),
    // .224 Valkyrie
    load('224valk', V, '60 gr V-MAX',               60,  0.78,  0.265, null,  3300, 24),
    load('224valk', M, '88 gr ELD Match',           88,  1.195, 0.545, 0.274, 2700, 24),
    load('224valk', M, '90 gr Sierra MatchKing',    90,  1.16,  0.563, 0.281, 2700, 24),
    // .300 Blackout
    load('300blk', B, '147 gr FMJ',                 147, 1.13,  0.398, 0.200, 2000, 16),
    load('300blk', H, '110 gr V-MAX',               110, 1.06,  0.290, null,  2375, 16),
    load('300blk', M, '125 gr Sierra MatchKing',    125, 1.13,  0.348, 0.170, 2215, 16),
    load('300blk', S, '208 gr A-MAX subsonic',      208, 1.50,  0.648, 0.325, 1020, 16),
    load('300blk', S, '220 gr OTM subsonic',        220, 1.51,  0.629, null,  1000, 16),
    // 7.62x39
    load('762x39', B, '123 gr FMJ',                 123, 0.88,  0.275, null,  2350, 16),
    load('762x39', H, '123 gr SST',                 123, 0.95,  0.295, null,  2350, 20),
    // .30-30
    load('3030', H, '150 gr flat point',            150, 0.90,  0.193, null,  2390, 24),
    load('3030', H, '160 gr FTX',                   160, 1.10,  0.330, null,  2400, 24),
    load('3030', H, '170 gr flat point',            170, 1.00,  0.255, null,  2200, 24),
    // .243 Win
    load('243', V, '58 gr V-MAX',                   58,  0.80,  0.250, null,  3750, 24),
    load('243', H, '90 gr ELD-X',                   90,  1.09,  0.409, 0.205, 3150, 24),
    load('243', H, '100 gr soft point',             100, 1.08,  0.356, null,  2960, 24),
    // 6mm ARC
    load('6arc', M, '108 gr ELD Match',             108, 1.215, 0.536, 0.270, 2750, 24),
    load('6arc', H, '103 gr ELD-X',                 103, 1.16,  0.512, 0.258, 2800, 24),
    // 6mm Creedmoor
    load('6cm', V, '87 gr V-MAX',                   87,  0.96,  0.400, null,  3300, 24),
    load('6cm', H, '103 gr ELD-X',                  103, 1.16,  0.512, 0.258, 3050, 24),
    load('6cm', M, '108 gr ELD Match',              108, 1.215, 0.536, 0.270, 2960, 24),
    // 6.5 Grendel
    load('65grendel', M, '123 gr ELD Match',        123, 1.274, 0.510, 0.254, 2580, 24),
    // 6.5 Creedmoor
    load('65cm', B, '140 gr BTHP (American Gunner)',140, 1.37,  0.580, 0.292, 2710, 24),
    load('65cm', M, '130 gr Berger Hybrid OTM',     130, 1.32,  0.560, 0.283, 2875, 24),
    load('65cm', M, '140 gr ELD Match',             140, 1.37,  0.646, 0.326, 2710, 24),
    load('65cm', M, '147 gr ELD Match',             147, 1.43,  0.697, 0.351, 2695, 24),
    load('65cm', H, '143 gr ELD-X',                 143, 1.394, 0.625, 0.315, 2700, 24),
    // 6.5 PRC
    load('65prc', M, '147 gr ELD Match',            147, 1.43,  0.697, 0.351, 2910, 24),
    load('65prc', H, '143 gr ELD-X',                143, 1.394, 0.625, 0.315, 2960, 24),
    // .270 Win
    load('270', H, '130 gr soft point',             130, 1.22,  0.336, null,  3060, 24),
    load('270', H, '145 gr ELD-X',                  145, 1.33,  0.536, 0.270, 2970, 24),
    // 7mm Rem Mag
    load('7rm', H, '150 gr soft point',             150, 1.18,  0.346, null,  3110, 24),
    load('7rm', H, '162 gr ELD-X',                  162, 1.385, 0.631, 0.318, 2940, 24),
    // 7mm PRC
    load('7prc', H, '175 gr ELD-X',                 175, 1.535, 0.689, 0.347, 3000, 24),
    load('7prc', M, '180 gr ELD Match',             180, 1.56,  0.796, 0.401, 2975, 24),
    // .308 / 7.62 NATO
    load('308', B, '147 gr FMJ M80 (7.62)',         147, 1.12,  0.400, 0.200, 2750, 22, 'NATO'),
    load('308', M, '175 gr OTM M118LR (7.62)',      175, 1.24,  0.505, 0.243, 2580, 22, 'NATO'),
    load('308', M, '168 gr Sierra MatchKing',       168, 1.215, 0.462, 0.218, 2650, 24),
    load('308', M, '168 gr ELD Match',              168, 1.30,  0.523, 0.263, 2700, 24),
    load('308', M, '175 gr Sierra MatchKing',       175, 1.24,  0.505, 0.243, 2600, 24),
    load('308', M, '178 gr ELD Match',              178, 1.375, 0.547, 0.275, 2600, 24),
    load('308', H, '150 gr soft point',             150, 1.10,  0.314, null,  2820, 24),
    // .30-06
    load('3006', B, '150 gr FMJ M2 Ball',           150, 1.10,  0.360, null,  2740, 24),
    load('3006', H, '150 gr soft point',            150, 1.10,  0.314, null,  2910, 24),
    load('3006', H, '180 gr soft point',            180, 1.27,  0.383, null,  2700, 24),
    load('3006', H, '178 gr ELD-X',                 178, 1.40,  0.552, 0.278, 2750, 24),
    // .300 Win Mag
    load('300wm', M, '190 gr Sierra MatchKing',     190, 1.37,  0.533, 0.268, 2900, 24),
    load('300wm', H, '180 gr soft point',           180, 1.27,  0.383, null,  2960, 24),
    load('300wm', H, '200 gr ELD-X',                200, 1.50,  0.597, 0.301, 2850, 24),
    // .300 PRC
    load('300prc', M, '225 gr ELD Match',           225, 1.645, 0.777, 0.391, 2810, 24),
    load('300prc', H, '212 gr ELD-X',               212, 1.60,  0.663, 0.334, 2860, 24),
    // .338 Lapua Mag
    load('338lm', M, '250 gr Scenar',               250, 1.57,  0.648, 0.322, 2970, 27),
    load('338lm', M, '285 gr ELD Match',            285, 1.745, 0.789, 0.399, 2745, 26),
    load('338lm', M, '300 gr Sierra MatchKing',     300, 1.70,  0.768, 0.383, 2650, 27)
  ];

  // Default sight height (in) by platform; the user can change it per rifle.
  const PLATFORMS = [
    { id: 'bolt',     name: 'Bolt action',            sightHeight: 1.75 },
    { id: 'ar15',     name: 'AR-15 / AR pistol',      sightHeight: 2.6 },
    { id: 'ar10',     name: 'AR-10 / SR-25',          sightHeight: 2.6 },
    { id: 'pcc',      name: 'Pistol-caliber carbine', sightHeight: 2.6 },
    { id: 'semi',     name: 'Other semi-auto rifle',  sightHeight: 2.0 },
    { id: 'lever',    name: 'Lever action',           sightHeight: 1.5 },
    { id: 'single',   name: 'Single shot / break',    sightHeight: 1.5 },
    { id: 'rimfire',  name: 'Rimfire rifle',          sightHeight: 1.5 },
    { id: 'pistol',   name: 'Pistol (red dot)',       sightHeight: 1.0 },
    { id: 'revolver', name: 'Revolver (irons)',       sightHeight: 0.7 }
  ];

  // Preset guns: a starting point the user can edit. Inches / yards here;
  // the app converts to SI. `load` is the built-in load's name for that caliber.
  // optic: a reticle id from reticles.js; mag: the zoom it opens at.
  // clickValue/clickUnit: typical adjustment for that kind of optic.
  function preset(id, name, o) { return Object.assign({ id: id, name: name }, o); }
  const PRESETS = [
    preset('handgun-9mm-rds', 'Handgun · 4.5" 9mm · red dot', {
      platform: 'pistol', caliber: '9mm', barrelIn: 4.5, twistIn: 10, sightHeightIn: 1.0,
      zeroYd: 25, load: '124 gr FMJ', optic: 'pistol-dot-3', mag: 1,
      clickValue: 1, clickUnit: 'moa' }),
    preset('ar15-16-rds', 'AR-15 · 16" 5.56 · red dot', {
      platform: 'ar15', caliber: '223', barrelIn: 16, twistIn: 7, sightHeightIn: 2.6,
      zeroYd: 50, load: '62 gr M855 green tip (5.56)', optic: 'ar-circle-65-26', mag: 1,
      clickValue: 0.5, clickUnit: 'moa' }),
    preset('ar10-16-lpvo', 'AR-10 · 16" .308 · LPVO', {
      platform: 'ar10', caliber: '308', barrelIn: 16, twistIn: 10, sightHeightIn: 2.6,
      zeroYd: 100, load: '147 gr FMJ M80 (7.62)', optic: 'lpvo-ffp-hash', mag: 6,
      clickValue: 0.1, clickUnit: 'mil' }),
    preset('65cm-24-bolt', '6.5 Creedmoor · 24" bolt · long range', {
      platform: 'bolt', caliber: '65cm', barrelIn: 24, twistIn: 8, sightHeightIn: 1.75,
      zeroYd: 100, load: '140 gr ELD Match', optic: 'lr-ffp-hash', mag: 15,
      clickValue: 0.1, clickUnit: 'mil' }),
    preset('sbr-115-holo', 'AR-15 SBR · 11.5" 5.56 · holographic', {
      platform: 'ar15', caliber: '223', barrelIn: 11.5, twistIn: 7, sightHeightIn: 2.6,
      zeroYd: 50, load: '55 gr FMJ M193 (5.56)', optic: 'holo-68', mag: 1,
      clickValue: 0.5, clickUnit: 'moa' }),
    preset('300blk-9-sub', '300 BLK · 9" · subsonic', {
      platform: 'ar15', caliber: '300blk', barrelIn: 9, twistIn: 8, sightHeightIn: 2.6,
      zeroYd: 50, load: '220 gr OTM subsonic', optic: 'holo-uh1', mag: 1,
      clickValue: 0.5, clickUnit: 'moa' }),
    preset('pcc-9mm-16', '9mm PCC · 16" · red dot', {
      platform: 'pcc', caliber: '9mm', barrelIn: 16, twistIn: 10, sightHeightIn: 2.6,
      zeroYd: 25, load: '115 gr FMJ', optic: 'ar-dot-2-22', mag: 1,
      clickValue: 0.5, clickUnit: 'moa' }),
    preset('3006-22-hunt', '.30-06 · 22" hunting rifle · SFP scope', {
      platform: 'bolt', caliber: '3006', barrelIn: 22, twistIn: 10, sightHeightIn: 1.6,
      zeroYd: 100, load: '178 gr ELD-X', optic: 'hunt-duplex', mag: 9,
      clickValue: 0.25, clickUnit: 'moa' })
  ];

  // Barrel lengths (in) for the "MV by barrel length" reference table.
  const BARREL_TABLE = {
    rimfire: [4, 6, 10, 16, 18, 20, 24],
    pistol:  [3, 3.5, 4, 4.5, 5, 6, 8, 16],
    rifle:   [7.5, 10.3, 11.5, 12.5, 14.5, 16, 18, 20, 22, 24, 26]
  };

  const Library = {
    CALIBERS: CALIBERS, LOADS: LOADS, LOAD_TYPES: LOAD_TYPES,
    PLATFORMS: PLATFORMS, BARREL_TABLE: BARREL_TABLE, PRESETS: PRESETS, loadId: loadId
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Library;
  } else {
    root.Library = Library;
  }
})(this);
