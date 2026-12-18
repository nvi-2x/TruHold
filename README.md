# TruHold

An offline ballistic calculator for phone and desktop. It installs from the browser (a Progressive Web App) and works with no signal.

**Open the app:** https://nvi-2x.github.io/TruHold/ · **Install guide (Windows, Mac, iPhone, Android):** [INSTRUCTIONS.md](INSTRUCTIONS.md)

**Results are estimates. Confirm every hold with live fire before relying on it.**

## Features

- **Solver:** point-mass (RK4) with G1, G7 or a custom drag curve; humid-air density, shot angle, clock-direction wind and wind zones, spin drift, aerodynamic jump, Coriolis and scope cant.
- **Hold card:** elevation and wind in MIL or MOA with turret clicks, wind brackets, moving-target lead, and your optic's reticle with the hold point (red dots, holographic, LPVO, SFP/FFP scopes). Optional USPSA target at true size and range labels on each hash mark.
- **Guns and loads:** 8 preset guns; 30 calibers and 95 factory loads with MV adjusted for barrel length; custom loads; chrono MV, powder temperature sensitivity and zero-day conditions; truing of MV and BC.
- **Tables and tools:** DOPE table (copy as CSV), graphs, printable multi-target range card, hit probability, maximum point-blank range and reticle ranging.
- **Everyday use:** imperial/metric, MIL/MOA, Standard/Tan/Olive colour profiles in light or dark, phone GPS/tilt/compass input, and export/import of guns as a file.

Current version: **0.4.2** ([changelog](docs/CHANGELOG.md)). Built-in load data is not yet verified against manufacturer sheets.

## For developers

Plain HTML, CSS and JavaScript: no build step and no dependencies.

```
index.html      launcher: opens app/index.html
app/            the app (page, styles, scripts, icons, offline service worker)
docs/           changelog
tests/          solver tests: node tests/solver.test.js
```

Run it with any static server from the repo folder (e.g. VS Code Live Server, or `python -m http.server`). Saved guns and settings live only in the browser's local storage, never in these files.

## License

[MIT](LICENSE): free to use, copy, change and share, for any purpose, with no warranty.

Honest note: TruHold was vibe coded, built by describing what I wanted to an AI coding assistant. It's a personal project, free for anyone to use however they want; I'm not trying to turn it into a billion dollar business.
Optional: Credit me as the vibecoder using a village's worth of water and definitely credit Claude.
