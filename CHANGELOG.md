# Changelog

All notable changes to TruHold (formerly "Ballistic Calculator"). Versions follow [Semantic Versioning](https://semver.org/). The service worker cache name (`sw.js`) is bumped with every release so installed copies update.

## [0.2.3] - 2026-12-18

### Added
- MIT `LICENSE` (free for anyone to use) and a License section in the README.
- Public repo: https://github.com/nvi-2x/TruHold

### Changed
- Renamed the app to **TruHold**: page title, home-screen name, header ("Tru" in the theme accent, "Hold" in the lighter text colour), manifest and README.
- Service worker cache renamed to `truhold-v0.2.3`. Old caches are cleared automatically. Saved guns, loads and settings are kept: the storage keys are unchanged.

## [0.2.2] - 2026-12-18

### Added
- **Optic / reticle per gun** (Gun panel), drawn on the hold card with the hold point. 19 reticles in 7 groups:
  - **Pistol red dot:** 3 MOA dot, 6 MOA dot, 32 MOA circle-dot.
  - **AR red dot:** 2 MOA dot and 65 MOA circle-dot, each with a 22 mm or 26 mm window.
  - **Holographic / BDC dot:** EOTech-style 68 MOA ring, Vortex AMG UH-1 EBR-CQB (65 MOA ring, 1 MOA dot, 12 MOA triangle), Holosun SPR (65 MOA circle, 1.5 MOA dot, M193 holdover dots).
  - **LPVO (SFP and FFP):** 5.56 BDC horseshoe, hash and Christmas-tree reticles. Scopes are listed by type and reticle, with no fixed power range.
  - **Hunting scope (SFP):** duplex, BDC duplex and hash.
  - **Long range (FFP):** standard hash and Christmas tree.
- Scope reticles follow the MIL/MOA switch. Red-dot sizes are converted to the chosen unit.
- **Zoom (1x-40x) for every optic** on the hold card: −/+ buttons, a typed value, and **Fit**, which picks the zoom that keeps your hold in view. FFP reticles and red dots scale with zoom like the real optic. An arrow at the edge points to a hold outside the view.
- **SFP correction:** an SFP reticle stays the same size while the hold point moves with zoom. Subtensions are true at the calibrated power, set per gun in "SFP reticle true at" in the Gun panel. At half that power, subtensions double.
- Each platform picks a suggested optic.
- **Colour profiles:** Standard (white / light grey; graphite in dark mode), Tan (flat dark earth) and Olive drab, each in light and dark. Chosen from a dropdown next to MIL/MOA.
- Tests for the reticle library.
- **DOPE table: subsonic marker.** The first row past Mach 1.0 has its Range cell (always visible while scrolling) and velocity cell (tagged SUBSONIC) filled with the colour profile's lighter accent and matching text colour, so it stands out without clashing. A note under the table gives the exact distance.

### Fixed
- On phones, the DOPE table made its panel wider than the screen instead of scrolling inside it. This had been broken since 0.2.0.

### Changed
- The theme is applied before the page draws, so it no longer flashes the default colours.
- Hold numbers shrink slightly on narrow phones so long MOA values fit.
- The hold card says "Gun" instead of "Rifle".

### Notes
- Holosun does not publish the SPR holdover-dot positions. They are computed here for M193 @ 3050 fps with a 50 yd zero. The generic LPVO and hunting BDC marks are illustrations, not a specific maker's reticle.

## [0.2.1] - 2026-12-18

### Changed
- Split the "Rifle & load" panel into separate **Gun** and **Load** panels.
- Each closed panel header shows a one-line summary: caliber and barrel for Gun, load name and MV for Load.
- Labels say "gun" instead of "rifle", since pistols are now supported.
- **Edit MV** on the hold card opens the Load panel. **New gun** and **New custom load** open their panel before focusing the name field.

## [0.2.0] - 2026-12-18

### Added
- Library expanded to 30 calibers and 95 factory loads, grouped by type (Ball/FMJ, Match, Hunting, Defensive, Varmint, Subsonic).
  - New calibers: .22 WMR, 5.7x28, .380 ACP, 9mm, .38 Special, .357 Mag, .40 S&W, 10mm, .45 ACP, .44 Mag, 7.62x39, .30-30.
  - Standard military and ball loads: M193, M855, M855A1, Mk 262, M80, M118LR, M2 Ball, M882, plus +P loads.
- Pressure class and maximum average pressure (SAAMI, CIP or NATO) shown for each load.
- Muzzle velocity box, filled in automatically from your barrel length. Typing a chrono value overrides it (saved per gun and load). **Use estimate** goes back to the estimate.
- "Estimated MV by barrel length" reference table, where tapping **use** sets your barrel length.
- MV and an **Edit MV** button on the hold card.
- Platforms: pistol-caliber carbine, pistol (red dot), revolver.
- Tests for the barrel-length model and the library data.

### Changed
- Barrel-length MV estimate now uses a gas-expansion model based on each caliber's case capacity, replacing the fixed fps-per-inch rule. The new model handles short barrels and pistol cartridges in carbines properly.
- Changing caliber sets that caliber's standard twist rate.

### Fixed
- Large empty gaps between panels on wide screens. Panels now stack in their own column.

## [0.1.0] - 2026-12-18

### Added
- First working build: an offline PWA (manifest, service worker, icons).
- Point-mass solver with G1/G7 drag (RK4, 0.5 ms step), humid-air density, shot angle, clock-direction wind, and Litz spin drift with Miller stability.
- Quick hold card: elevation and wind in MIL/MOA, turret clicks, and a reticle showing the hold point.
- DOPE table at any interval, which can be copied as CSV.
- Graphs (path, elevation, drift, velocity, energy) with a tap/hover readout.
- Saved rifles and custom loads in localStorage.
- Readouts: air density, speed of sound, station pressure, Miller stability, transonic and subsonic distance.
- Imperial/metric, MIL/MOA, and auto/dark/light theme in flat dark earth.
- Solver tests (`node tests/solver.test.js`).

### Known limitations
- Built-in load data is not yet verified against manufacturer sheets.
- Not modelled: Coriolis, aerodynamic jump, custom drag curves, separate zero atmosphere.
