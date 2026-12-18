# TruHold

An offline point-mass ballistic calculator for phone and desktop, built as a Progressive Web App (PWA). Plain HTML, CSS and JavaScript: no build step and no dependencies.

**Results are estimates. Always confirm with live fire.**

**Open the app:** https://nvi-2x.github.io/TruHold/ · **How to install it on Windows, Mac, iPhone and Android:** [INSTRUCTIONS.md](INSTRUCTIONS.md)

## Features

- G1 / G7 point-mass solver (RK4), with humid-air density, shot angle, wind by clock direction and spin drift (Litz).
- Quick hold card: elevation and wind in MIL or MOA, turret clicks, and your optic's reticle with the hold point. Covers red dots, holographic sights, LPVOs and SFP/FFP scopes, with SFP magnification correction.
- DOPE table at any interval, which can be copied as CSV.
- Graphs of path, elevation, drift, velocity and energy, with a tap/hover readout.
- Saved guns: platform, barrel length, twist, sight height, zero, turret and optic. Eight preset guns to start from (handgun, AR-15, SBR, 300 BLK, PCC, AR-10, 6.5 CM, .30-06).
- Optional USPSA target drawn at true size on the reticle, held centre mass.
- Built-in factory loads for common calibers, with the MV adjusted for your barrel length. You can also add custom loads, and a chronographed MV overrides the estimate.
- Imperial/metric, MIL/MOA, and Standard/Tan/Olive colour profiles in light or dark. Works offline once loaded.

Current version: **0.3.0**. See [docs/CHANGELOG.md](docs/CHANGELOG.md).

## Project layout

```
index.html      launcher: opens app/index.html
INSTRUCTIONS.md install and use guide
app/            the app itself (page, styles, scripts, icons, offline service worker)
docs/           changelog
tests/          solver tests
```

Your saved guns and settings live only in your browser's local storage, never in these files.

## Run it locally

Open the folder in VS Code, right-click `index.html`, and choose **Open with Live Server**. Any static server works, e.g. `python -m http.server`.

## Tests

```
node tests/solver.test.js
```

## Install

See [INSTRUCTIONS.md](INSTRUCTIONS.md). In short: open https://nvi-2x.github.io/TruHold/ and choose **Install** (Windows/Mac browsers) or **Add to Home Screen** (iPhone/Android). No installer or app store needed; it then works without signal.

## License

[MIT](LICENSE). Free to use, copy, change and share, for any purpose.

Honest note: TruHold was vibe coded, built by describing what I wanted to an AI coding assistant. It's a personal project, free for anyone to use however they want; I'm not trying to turn it into a billion dollar business.
Optional: Credit me as the vibecoder using a village's worth of water and definitely credit Claude.

Ballistic results are estimates. Confirm every hold with live fire before you rely on it. The license's "no warranty" clause applies.
