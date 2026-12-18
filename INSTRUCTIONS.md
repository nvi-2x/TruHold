# How to install and use TruHold

**App link:** https://nvi-2x.github.io/TruHold/

TruHold is a Progressive Web App: your browser installs it with its own icon and window, and it then works **with no signal**. There's no .exe and no app store; the same link works on Windows, Mac, iPhone and Android, and updates arrive automatically.

Open the link **once with internet** so it can save itself to your device.

## Install

### Windows (Edge or Chrome)
1. Open the app link.
2. **Edge:** click the **Install** icon at the right end of the address bar, or **⋯ → Apps → Install this site as an app**.
   **Chrome:** click the install icon (monitor with a down arrow) in the address bar, or **⋮ → Cast, save and share → Install page as app**.
3. Click **Install**. TruHold appears in the Start menu and can be pinned to the taskbar.

Remove it from the app's **⋯ / ⋮ menu → Uninstall**, or from **Settings → Apps**.

### Mac
- **Safari** (macOS 14 Sonoma or newer): **File → Add to Dock**.
- **Chrome / Edge:** the install icon in the address bar, as on Windows.

Remove it by dragging it out of the Dock or deleting it from your user **Applications** folder.

### iPhone / iPad
1. Open the link in **Safari** (on iOS 16.4+, Chrome and Edge also work).
2. Tap **Share** (square with an up arrow) → **Add to Home Screen** → **Add**.
3. Always open TruHold from the home-screen icon: Safari may clear a website's data after a few weeks unused, but a home-screen app keeps it.

Remove it by pressing and holding the icon → **Remove App** (this deletes its saved guns).

### Android
1. Open the link in **Chrome**.
2. Tap **⋮ → Add to Home screen** (or **Install app**) → **Install**. On Samsung Internet: **menu → Add page to → Home screen**.

Remove it by pressing and holding the icon → **Uninstall**.

## Updates

With signal, new versions download in the background. **Close TruHold completely and reopen it** to start the new version.

## Your saved data

- Guns, custom loads, chrono velocities and settings are stored **only in that browser on that device**. Nothing is uploaded or published.
- To move guns to another device: **Gun → Export guns & loads**, send the file over, then **Import file** there.
- Uninstalling or clearing the browser's site data deletes them, so export a copy first.
- New users start with 8 preset guns (the 16" AR-15 selected). Edit them to match yours, or add more under **Gun → Add a preset gun**.

## Quick start

1. **Gun:** pick a gun at the top; the **Gun** panel holds platform, caliber, barrel, twist, sight height, zero, turret and optic.
2. **Load:** pick the ammunition in **Load**. MV is estimated for your barrel; type your chrono MV to override it.
3. **Conditions:** set temperature, altitude (or station pressure), humidity and shot angle in **Environment**.
4. **Range and wind:** set distance, wind speed and direction (clock: 12 = headwind, 3 = from the right).
5. **Read the hold:** dial the big **UP/DOWN** and **LEFT/RIGHT** numbers, or hold the reticle point on the target. **Zoom** and **Fit** match your scope's power.

Use the buttons at the top for **Imperial / Metric**, **MIL / MOA**, colour profile and light/dark mode.

### Where to find the rest

| Feature | Where |
|---|---|
| DOPE table, graphs | **DOPE table**, **Graphs** |
| USPSA target, range at each hash mark | Checkboxes under the reticle |
| 20/30/40 MOA rail, how much elevation your scope can still dial | **Gun** (rail / mount angle, scope elevation travel) |
| Truing (MV at 400-600 yd, then BC further out) | **Truing** |
| Moving-target lead, wind zones | **Wind zones & moving target** |
| Multi-target card, printable range card | **Range card & targets** |
| Hit chance, point-blank range, ranging with the reticle | **Tools** |
| Coriolis, cant, aerodynamic jump, powder temperature | **Environment** (sensitivity in **Load**) |
| Weather on the day you zeroed | **Gun → Zero conditions** |
| GPS, phone tilt and compass | **Environment → Phone sensors** |

## Running it from the files (optional)

Download the repository (green **Code** button → **Download ZIP**) and extract it.
- **Quickest:** double-click `index.html` (Chrome or Edge). It works, but can't be installed for offline use, and its saved guns are separate from the installed app.
- **Full app:** in a terminal inside the folder run `python -m http.server`, then open http://localhost:8000.
