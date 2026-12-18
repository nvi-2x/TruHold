# Changelog

All notable changes to TruHold (formerly "Ballistic Calculator"), newest first. Each release bumps the service worker cache name so installed copies update.

## [0.4.3] - 2026-12-18

### Added
- **Reset to defaults** button at the bottom of the page: after a confirmation, clears everything TruHold saved on this device (guns, custom loads, chrono velocities, settings) and reopens it exactly as on first use. Export your guns first to keep them.

### Changed
- Changing the optic keeps the zoom you set instead of jumping to that optic's preset power; red dots stop at 6x.

## [0.4.2] - 2026-12-18

### Added
- **Rail / mount angle** (flat, 20, 30, 40 MOA or custom) and **scope elevation travel** in the Gun panel. TruHold works out how much dial is left after zeroing, shows "dial left" under the elevation, warns when a target needs more than the scope can dial ("dial the max, hold the rest"), and outlines those elevations in the DOPE table. A rail never changes your holds; the zero absorbs it.

### Changed
- New users start with the **Standard** colour profile (was Tan); the install splash and phone status bar match it. Anyone who already picked a profile keeps it.
- First-open defaults suit everyday shooters: MOA (matches the default red dot), no wind until you set it, 0 % humidity (same standard atmosphere as ammo box data: 59 °F, sea level), DOPE table every 50 yd to 600 yd and graphs to 600 yd, handgun preset zeroed at 20 yd. Existing settings are kept.
- Solver checked against an independent solver (py-ballisticcalc): drag tables identical; drop, elevation, velocity, time of flight and wind drift agree within 0.003 mil to 1500 yd for six loads, and within 0.06 mil on steep up/downhill shots. These cases are now in the tests.

### Fixed
- Hit probability: muzzle-velocity spread re-zeroed the rifle for every shot, which understated vertical spread (about 2–4 % at 1000 yd). The zero now stays fixed, matching a Monte Carlo check.

## [0.4.1] - 2026-12-18

### Added
- **Sight height reference** under the sight height field (Gun panel): typical heights for absolute and lower 1/3 co-witness, holographic, 1.5"/1.93"/2"+ scope mounts, bolt-gun rings and pistols, both above the rail and above the bore, plus how to measure your own. The field is now labelled "Sight height above bore".

### Changed
- First-open defaults: the 16" AR-15 preset uses M193 ball, the target range starts at 100 yd, and the USPSA target is shown. Existing users keep their settings.

### Fixed
- On wide phones (420-600 px, e.g. iPhone Pro Max) the zoom and wind speed boxes were squeezed so narrow their values were hidden. Those rows now stay full width on all phones.

## [0.4.0] - 2026-12-18

Every feature from the comparison with Shooter, Hornady 4DOF, Strelok and Applied Ballistics, except Bluetooth devices (that needs a store app).

### Added
- **Truing** (Truing panel): enter the distance and the elevation that actually centred your group, then **True MV** (mid distance, supersonic) and **True BC** (further out). The trued MV is saved as the gun's MV for that load; the trued BC overrides the published one (with a button to go back).
- **Zero conditions** (Gun panel): the weather on the day you zeroed. The zero is solved in those conditions, then today's are applied.
- **Powder temperature sensitivity** (Load panel): MV change per degree, applied at the air temperature or a separate powder temperature (Environment). The hold card shows today's MV.
- **Coriolis** (Environment): latitude and direction of fire; both horizontal and vertical (Eötvös) effects.
- **Aerodynamic jump** (Environment, on by default): Litz's formula; vertical shift from a crosswind at the muzzle.
- **Scope cant** (Environment): degrees of cant, moves impact sideways and low.
- **Moving-target lead and wind zones** (Wind zones & moving target panel): the lead is shown on the hold card and added to the reticle hold; near / middle / far wind each get their own speed and direction.
- **Wind brackets** on the hold card: full-value holds at 5/10/15/20 mph (2/4/6/8 m/s).
- **Range at each hash mark** (checkbox under the reticle): every hash below centre is labelled with the distance it holds for, with your load and today's conditions.
- **Range card & targets** panel: holds and wind brackets for any list of distances, and **Print range card**.
- **Tools** panel:
  - **Hit probability (WEZ)**: first-round hit chance on a USPSA A zone, USPSA body or custom size, from MV spread, wind-call error, range error, BC uncertainty and gun/shooter group size; a table by distance.
  - **Maximum point-blank range** for a vital-zone size.
  - **Range with the reticle** from a target's size and its reading.
- **Custom drag curves**: a custom load can use its own Mach/Cd table (e.g. Doppler radar data) instead of G1/G7.
- **Export / import guns and loads** as a file (Gun panel), to move them between devices without a server.
- **Phone sensors** (Environment): GPS for latitude and altitude, tilt for shot angle, compass for direction of fire.
- 8 new solver tests (33 in total).

## [0.3.0] - 2026-12-18

### Added
- **USPSA target on the reticle** (checkbox under the zoom row): the standard metric target (≈ 18" × 30", A zone ≈ 5.9" × 11") at true size for the range, A-zone centre on the hold point. Works with every optic, zoom and SFP power.
- **Preset guns** (Gun panel → Add a preset gun), each with platform, caliber, barrel, twist, sight height, zero, load, optic and turret:
  - Handgun · 4.5" 9mm · red dot (124 gr FMJ, 25 yd zero)
  - AR-15 · 16" 5.56 · red dot (M855, 50 yd zero)
  - AR-10 · 16" .308 · LPVO (M80, 100 yd zero)
  - 6.5 Creedmoor · 24" bolt · long range (140 gr ELD Match, 100 yd zero)
  - AR-15 SBR · 11.5" 5.56 · holographic (M193, 50 yd zero)
  - 300 BLK · 9" · subsonic (220 gr OTM, 50 yd zero)
  - 9mm PCC · 16" · red dot (115 gr FMJ, 25 yd zero)
  - .30-06 · 22" hunting rifle · SFP scope (178 gr ELD-X, 100 yd zero)
- **INSTRUCTIONS.md**: installing and using TruHold on Windows, Mac, iPhone/iPad and Android.

### Changed
- **New users start with all presets, the 16" AR-15 selected.** Existing saved guns are untouched; they live only in the browser, never in the app's files.
- **Repository layout:** the app moved into `app/` and the changelog into `docs/`. The top-level `index.html` launches `app/index.html`, so the link and saved data are unchanged.
- With the target shown, the hold point is a small dot, and a small (far) target gets a ring around it so it isn't hidden.
- **Fit** keeps the whole target in view when it is shown, and stops at 6x on red dots (a typical magnifier) instead of jumping to 40x when the hold is near zero.

### Fixed
- **Fit** right after changing the range could use the previous range's hold; it now finishes the pending calculation first.

## [0.2.3] - 2026-12-18

### Added
- MIT `LICENSE` and the public repo: https://github.com/nvi-2x/TruHold

### Changed
- Renamed the app to **TruHold** ("Tru" in the theme accent, "Hold" in the lighter text colour). Saved guns, loads and settings are kept.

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
