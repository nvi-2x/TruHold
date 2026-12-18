# How to install and use TruHold

TruHold is a web app that installs like a normal app and then works **with no signal**. There is nothing to download from an app store and no installer to run: you open one link and add it to your device.

**App link:** https://nvi-2x.github.io/TruHold/

> **Do I need an .exe or an app-store download?** No. TruHold is a *Progressive Web App*: your browser installs it, gives it its own icon and window, and stores it for offline use. The same link works on Windows, Mac, iPhone and Android, and updates arrive automatically.

---

## Install it

Open the link **once with internet**. The app then saves itself to your device. After that it opens and works offline.

### Windows (Edge or Chrome)
1. Open the app link in **Microsoft Edge** or **Google Chrome**.
2. Install it:
   - **Edge:** click the **App available / Install** icon at the right end of the address bar, or **⋯ menu → Apps → Install this site as an app**.
   - **Chrome:** click the **install** icon (a monitor with a down arrow) at the right end of the address bar, or **⋮ menu → Cast, save and share → Install page as app**.
3. Click **Install**. TruHold opens in its own window and appears in the Start menu. You can pin it to the taskbar.

To remove it: open TruHold, then **⋯ / ⋮ menu → Uninstall**, or remove it from **Settings → Apps** like any other app.

### Mac (Safari, Chrome or Edge)
- **Safari** (macOS Sonoma 14 or newer): open the link, then **File → Add to Dock**.
- **Chrome / Edge:** use the install icon in the address bar, as on Windows above.

TruHold then opens from the Dock or Launchpad in its own window. To remove it, drag it out of the Dock or delete it from your user **Applications** folder.

### iPhone / iPad
1. Open the link in **Safari**. On iOS 16.4 or newer, Chrome and Edge also work.
2. Tap the **Share** button (the square with an up arrow).
3. Scroll down and tap **Add to Home Screen**, then **Add**.
4. Open TruHold from the new home-screen icon, not from the browser tab.

Use the home-screen icon. Safari can clear a website's saved data if you don't visit it for a few weeks; an app added to the Home Screen keeps its data.

To remove it: press and hold the icon → **Remove App**. This deletes its saved guns too.

### Android
1. Open the link in **Chrome**.
2. Tap **⋮ menu → Add to Home screen** (or **Install app**), then **Install**.
3. TruHold appears in your app drawer and home screen like any other app.

On **Samsung Internet**, use **menu → Add page to → Home screen**.

To remove it: press and hold the icon → **Uninstall** (or **Remove**).

---

## Updates

When there's a new version and you have signal, the app downloads it in the background. **Close TruHold completely and open it again** to start the new version.

## Your saved guns and settings

- Everything you save (guns, custom loads, chronographed velocities, settings) is stored **only in that browser on that device**. It is never uploaded anywhere and is never part of the published app.
- Each device and each browser has its own separate copy. A gun saved on your PC won't appear on your phone. Moving guns between devices with an export file is planned.
- Uninstalling the app, or clearing the browser's site data, deletes your saved guns.
- New users start with a set of **preset guns** (a 16" AR-15 is selected first). Change any of them to match your own gun, or add more under **Gun → Add a preset gun**.

---

## Quick start

1. **Gun:** choose a gun at the top, or open the **Gun** panel to set platform, caliber, barrel length, twist, sight height, zero distance, turret click value and optic.
2. **Load:** in the **Load** panel, pick the ammunition. The muzzle velocity is estimated for your barrel length. If you've chronographed it, type your own velocity; it then overrides the estimate.
3. **Conditions:** in **Environment**, set temperature, altitude (or station pressure), humidity and shot angle.
4. **Range and wind:** set the target distance, wind speed and wind direction (clock: 12 = headwind, 3 = from the right).
5. **Read the hold:** the big numbers show how far to dial **UP/DOWN** and **LEFT/RIGHT**, in MIL or MOA, and how many clicks. The reticle shows where to hold instead of dialling. Use **Zoom** and **Fit** to match your scope's power. Tick **Show USPSA target** to see the sight picture on a full-size target.
6. **DOPE table and graphs:** further down, for a whole range of distances. **Copy as CSV** pastes into a spreadsheet.

Use the buttons at the top to switch **Imperial / Metric**, **MIL / MOA**, the colour profile, and light or dark mode.

> **Results are estimates.** Always confirm your holds with live fire before relying on them.

---

## Running it from the files (optional)

If you've downloaded the repository (green **Code** button → **Download ZIP**, then extract it):

- **Quickest:** double-click **`index.html`**. The calculator works in Chrome or Edge, but offline install isn't available this way, and guns saved this way are kept separately from the installed app.
- **Full app, including install:** serve the folder with a small local web server, e.g. in a terminal inside the folder run `python -m http.server`, then open http://localhost:8000.
