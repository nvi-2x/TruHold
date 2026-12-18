# TruHold

An offline point-mass ballistic calculator for phone and desktop, built as a Progressive Web App (PWA). Plain HTML, CSS and JavaScript: no build step and no dependencies.

**Results are estimates. Always confirm with live fire.**

## Features

- G1 / G7 point-mass solver (RK4), with humid-air density, shot angle, wind by clock direction and spin drift (Litz).
- Quick hold card: elevation and wind in MIL or MOA, turret clicks, and your optic's reticle with the hold point. Covers red dots, holographic sights, LPVOs and SFP/FFP scopes, with SFP magnification correction.
- DOPE table at any interval, which can be copied as CSV.
- Graphs of path, elevation, drift, velocity and energy, with a tap/hover readout.
- Saved guns: platform, barrel length, twist, sight height, zero, turret and optic.
- Built-in factory loads for common calibers, with the MV adjusted for your barrel length. You can also add custom loads, and a chronographed MV overrides the estimate.
- Imperial/metric, MIL/MOA, and Standard/Tan/Olive colour profiles in light or dark. Works offline once loaded.

Current version: **0.2.3**. See [CHANGELOG.md](CHANGELOG.md).

## Run it locally

Open the folder in VS Code, right-click `index.html`, and choose **Open with Live Server**. Any static server works, e.g. `python -m http.server`.

## Tests

```
node tests/solver.test.js
```

## Install on a phone

Open https://nvi-2x.github.io/TruHold/, then choose **Add to Home Screen** (iOS Safari) or **Install app** (Android Chrome). The app then works without signal.

## License

[MIT](LICENSE). Free to use, copy, change and share, for any purpose.

Honest note: TruHold was vibe coded, built by describing what I wanted to an AI coding assistant. It's a personal project, free for anyone to use however they want; I'm not trying to turn it into a business.

Ballistic results are estimates. Confirm every hold with live fire before you rely on it. The license's "no warranty" clause applies.
