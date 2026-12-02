<div align="center">

<img src="assets/icon.png" alt="Loopback" width="96" height="96">

# Loopback

**A private chat with yourself.** Notes, files, voice messages, screenshots and
screen recordings, local-first, in a desktop window that looks like a chat app.

[![Latest release](https://img.shields.io/github/v/release/Annguyen0410/Loopback?label=download&sort=semver&color=2f6fed&logo=windows)](https://github.com/Annguyen0410/Loopback/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%20%2F%2011-0078d4)](https://github.com/Annguyen0410/Loopback/releases/latest)
[![No account](https://img.shields.io/badge/account-none%20%C2%B7%20no%20sync-2ea44f)](#where-data-lives)
[![CI](https://github.com/Annguyen0410/Loopback/actions/workflows/ci.yml/badge.svg)](https://github.com/Annguyen0410/Loopback/actions/workflows/ci.yml)
[![Website](https://github.com/Annguyen0410/Loopback/actions/workflows/pages.yml/badge.svg)](https://github.com/Annguyen0410/Loopback/actions/workflows/pages.yml)

[**Download for Windows**](https://github.com/Annguyen0410/Loopback/releases/latest) &nbsp;&middot;&nbsp; [**Website**](https://annguyen0410.github.io/Loopback/) &nbsp;&middot;&nbsp; [Features](#features) &nbsp;&middot;&nbsp; [Where data lives](#where-data-lives)

<a href="https://annguyen0410.github.io/Loopback/"><img src="website/assets/shots/chat-dark.jpg" alt="The Loopback chat window in dark mode: a conversation with yourself, a screenshot attachment and the media library beside it." width="900"></a>

</div>

**Your notes never leave this machine.** Loopback has no account, no sync and no
Loopback server: the chat, attachments, voice notes and captures are written to
`%APPDATA%\messenger-self-chat` and nowhere else. The hidden workspace described
under *Network* below contacts public news/API services when you deliberately
open it; it never sends your messages, files or settings to them. Local storage
is not encryption: anyone with access to your Windows account can read the
files.

Type a message, it goes to disk. Drop a file, it copies to a local `files/`
folder. Close the app, reopen it, everything is still there.

<sub>Renamed from **Messenger Self-Chat** in **v1.3.9** (the old name collided
with Meta's "Messenger" and read like a half-finished feature).</sub>

---

---

## Contents

1. [Quick start](#quick-start)
2. [Features](#features)
3. [Website](#website)
4. [Automation workspace](#automation-workspace)
5. [Build & update the desktop app](#build--update-the-desktop-app)
6. [Network and the hidden workspace](#network-and-the-hidden-workspace)
7. [Where data lives](#where-data-lives)
8. [Project layout](#project-layout)
9. [Tests](#tests)
10. [Notes](#notes)
11. [License](#license)

---

## Quick start

```bash
# from the project folder
npm install        # first time only — pulls Electron (~90MB)
npm start          # launch the desktop app
```

That opens the Loopback window. Type into the bottom input and hit
**Enter** to drop a note.

## Features

- **Messenger-style UI**: dark rail, conversation sidebar, blue bubbles, day dividers
- **16 chat themes** — Blue, Purple, Pink, Green, Orange, Red, Teal, Gradient,
  Sunset, Ocean, Forest, Candy, Mono, Galaxy, Aurora (animated wallpaper), Coffee
- **Rich markdown** in messages — tables, task lists `- [x]`, ordered lists,
  blockquotes, headings, `hr`, images, code blocks, bold/italic/strike/links
- **Floating chat bubble (PiP)** — a tiny always-on-top bubble, expands into a
  full mini-chat, toggles **vertical** (bookmark tab) / **horizontal** (pill),
  and has an adjustable size (Settings → S/M/L). Dragging it only moves it —
  the chat opens on a click (a drag never expands it). The vertical tab is
  **five round buttons in one straight column** — open chat, screenshot,
  record, media library, recording settings — each with a tooltip, sized so
  they fit the 56px-wide window (and the 42px one at 0.75 scale) exactly
- **It behaves like a real app window** — the ⤢ button in the chat header (or a
  double-click on the header) fills the whole work area and, while maximized,
  stops being always-on-top and takes a taskbar slot like any other window;
  press it again to shrink back to the size you had. The corner grip still
  free-resizes, and **minimizing collapses straight to the floating bar in the
  same tick** — no intermediate half-sized window, no second click
- **The bar can be waiting for you** — with *Show the bar when the app starts*
  on, the floating bar is already on screen (docked to the left or right edge,
  *Dock to*) when the app opens, and **minimizing the app brings it straight up**
  (*Minimizing shows the bar*)
- **It lives in the tray** — the Loopback icon next to the clock opens the chat,
  toggles the bubble, flips *Start with Windows* / *Keep running in the tray* and
  quits the app (a fresh tray icon may sit in the hidden-icons overflow at ⌄ —
  pin it out there once). Closing every window no longer kills it: the process
  stays in the tray (turn that off with *Keep running in the tray*). *Start with Windows*
  registers the login item — **on by default** — and a boot start comes up
  **hidden**: tray + floating bar, no window to dismiss and no chat renderer
  loaded until you ask for one, which is also the cheapest way to keep it
  always-running on a laptop
- **Drag & drop files onto the bubble** to attach them instantly
- **Realtime sync between windows** — messages, chats and theme changes made
  in one window appear in the other immediately
- **Multiple self-chats** — seeded with Notes to Self / Ideas / Tasks;
  create, rename, delete or pin each one from the ⋯ menu
- **Attach any file type** — images, PDFs, docs, audio, video, archives, code
- Inline previews: images thumbnails, audio/video players, styled cards for everything else
- **Voice messages** (mic recording) and **whiteboard** drawing → sent as files
- **Message actions menu** (right-click a message, or its ⋯ hover button):
  React, Reply, Copy, Copy Markdown, Save File, Pin, Edit, Delete — placed
  from the real element size so it flips and clamps instead of running off
  the window edge, follows the message while you scroll, and is keyboard
  driven (`↑`/`↓`, `Enter`, `Esc`)
- **Message reactions** with flying-emoji animation, edit, delete, pin, reply
- **Accurate copy** — "Copy" gives clean plain text, "Copy Markdown" keeps the
  raw syntax; bubble text is selectable
- Keyboard: `Enter` send, `Shift+Enter` newline, `Esc` dismiss, `Ctrl/Cmd+F` in-chat search, `Ctrl/Cmd+Shift+F` global (all chats) search, `Ctrl/Cmd+Alt+N` quick note; in the sidebar search `↑`/`↓` pick a result and `Enter` opens it
- **Global search across every chat** — the sidebar box (or `Ctrl+Shift+F`) searches
  all messages and attachment names, shows snippets with the match highlighted,
  and jumps straight to the message (which pulses briefly) in its own chat.
  Matching ignores Vietnamese accents, so `gio` finds `giờ` and `cafe` finds `café`.
- **Quick note popup** — a global `Ctrl+Alt+N` hotkey anywhere in the OS opens a
  small always-on-top capture box: type, `Enter`, done (Esc / click-away closes).
  Notes land in the chat you were last in and appear live in the main window.
  Also on the ⚡ rail button.
- **Screenshot + screen recorder** on the rail (and in the bubble header):
  drag-select a region, or record the screen with mic + camera and a floating
  HUD (Mic / Cam / Pause / Discard / Stop). Everything lands in the **media
  library** with inline playback. Taking a screenshot **parks the floating
  bubble and the camera bubble just off every display** for the grab and puts
  them straight back, so a selection that crosses the pill captures what is
  behind it, never the pill itself.
- **A screenshot ends in a review card, not in a hunt** — the moment the region
  is selected a small always-on-top card opens with the picture, its dimensions
  and its size, and buttons that do the obvious thing: **Download** (one click,
  straight into your Downloads folder — no dialog, no trip through the bubble
  into the media library), **Copy** to the clipboard, **Save as…**, **Show in
  folder**, **Delete**. It is draggable by its header, closes on `Esc`, and a
  new shot replaces it (an earlier card is dismissed *before* the next grab, so
  it can never be baked into the new screenshot).
- **The review card writes a note INTO the picture, and gets out of the way** —
  type in the note line and the text is printed under the shot as a caption
  strip (baked with a canvas, so it is in the stored capture and in everything
  Download / Copy / Save as… hand out; clear the note and the pristine shot
  comes back byte for byte). The **−** button beside the close button is a real
  minimize: the card **drops down to the taskbar** like any other window (it
  keeps a taskbar button for exactly that) and the taskbar button brings it back
  at the same size and place. **Copy** leaves the picture on the clipboard as
  `image/png`, which is what a web page, a document or a chat box pastes with
  `Ctrl+V`.
- **Screenshot names read like a diary** — `14-10-2026_18-05-09-shot.png`:
  day-month-year, hour-minute-second, then the word *shot*.
- **Mini recording panel in the floating menu** (⚙ on the pill or in the bubble
  header): quality **SD / HD / FHD**, **30 / 60 fps**, show-or-hide the mouse
  cursor, and pick exactly which **camera** and **microphone** to use — no trip
  through the full Settings panel. Choices are saved and apply to the next
  recording; device names appear once the app has had mic/camera access once.
- **Smooth recordings**: the frame pump runs on a fixed interval rather than
  `requestAnimationFrame`, the recording window is kept unthrottled and the
  display awake while it runs, the encoder gets a `motion` content hint, and the
  bitrate follows the preset (60 fps gets double the 30 fps budget). Screen
  capture no longer stalls just because you switched to another app.
- **Camera bubble in the recording** — viewers see your camera burned into the
  video. Drag the live preview to move it, double-click (or the S/M/L badge) to
  resize; the position is remembered. Turning the camera off in the HUD really
  releases the device, so the camera light goes out (and the bubble disappears
  from the video), then back on mid-recording when you want it.
- **Floating camera bubble when you record from the bubble** — hit record on the
  floating bar (collapsed tab or expanded mini-chat) and a small always-on-top
  camera window appears on the desktop: drag it anywhere, click its S/M/L badge
  to resize. Wherever you park it is exactly where the camera lands in the
  video, and it is excluded from capture itself (the collapsed bar has no room
  for the in-app preview, so this is the control instead).
- **Pause / resume** a recording without stopping it — the timer holds while paused.
- **The app keeps itself out of recordings** (default on, toggle in Settings)
  so viewers see your screen plus the camera bubble, never the floating bar,
  HUD or live preview. The floating bubble is deliberately **not**
  content-protected while it is idle: on Windows builds that cannot exclude a
  window from capture, `setContentProtection` paints it as an opaque **black
  rectangle** instead of hiding it (electron#45990 / #46180 / #47834), which
  turned the floating pill into a black box with no visible buttons. Protection
  is applied only for the duration of a recording and always released after it.
- **Minimize into the floating bar** — the ⬛ rail button puts the app away:
  the chat window is hidden (taskbar entry included, so only the bubble is
  left), and the bar sits docked and collapsed on the side. The bubble shows a
  one-line tip with the way back; tapping it opens the chat popup, launching the
  app again restores the window, and closing the bar brings the chat window
  back automatically (so the app is never left with nothing on screen). Every
  one of those paths ends in the same place: the bar is rebuilt if it was
  closed, collapsed if it was the chat, **pulled back onto a display** if it
  was left off-screen (a monitor that was unplugged, a screenshot that parked
  it, a resolution change), and shown again if it was hidden — minimize can no
  longer leave an empty desktop behind
- **Subdued palette** — every theme keeps its hue (`--accent-key`) but the
  colour the UI actually paints with is mixed toward a neutral slate
  (`--accent: color-mix(in srgb, var(--accent-key) 64–68%, #6f7681)`, with
  hover/pressed derived from that), so all 16 themes are noticeably calmer:
  measured saturation drops from 1.00 → 0.68 (blue), 0.91 → 0.52 (purple),
  0.67 → 0.41 (forest). Surfaces, borders and shadows are softer too, and the
  floating bar uses a soft gradient instead of a flat neon fill
- **Readable in every theme** — text on an accent fill uses a per-theme pair of
  tokens (`--on-accent`, `--accent-solid`, plus `--pill-shift` for the direction
  the bar's gradient fades in), so a mid-tone hue like green/teal takes dark ink
  and a dark one like mono/coffee keeps white. Message bubbles were darkened
  until the white text clears WCAG AA at *both* ends of the gradient (worst
  theme went from **2.5:1 to 4.6:1**). `audittest.js` measures this on the
  rendered styles for all 16 themes × light/dark
- **Panels stay aligned and readable at any width** — Settings, the recording
  panel and the media library share one shell: a two-column grid (label left,
  control right) whose control column never shrinks, so toggles and segment
  pickers all end on the same edge, segment labels are never clipped, and hints
  stay 12px with AA contrast (7.5:1 hints, 13.7:1 labels). Below 440px they go
  full-bleed and tighten their padding instead of jumbling
- Search sidebar, export JSON backup, open data folder, single-instance lock

---

## Website

The public product site lives in `website/` and is a **separate static product**:
its own `package.json`, no runtime dependencies and no shared code with the
Electron app. `build.files` is an explicit allowlist, so nothing under
`website/` is ever packaged into the installer.

```bash
cd website
npm run dev        # http://127.0.0.1:4173
npm run build      # dist/ + sitemap.xml, then the integrity check
npm run preview    # serve dist/
```

The product screenshots on the site are captured from the real running app, not
drawn by hand. Re-run `npx electron scripts/website-shots.cjs` (from the project
root, throwaway profile) after changing the UI. Details, deployment notes and
the design/technology decisions are in [website/README.md](website/README.md).

## Automation workspace

Loopback now includes the TaskOrbit automation suite in the same app: dashboard,
daily routine, credential vault, providers/OpenCode, auto click & key presser,
tab auto click, PromptForge, auto post, notifications/watchers, scheduler and
phone control. Open it from the **Automation** button in the chat rail or from
**Tray → Automation → Open Automation**.

It uses its own window and its own SQLite database under
`%APPDATA%\messenger-self-chat\automation`, so the chat history, attachments,
voice notes and captures are untouched. Closing that window does not quit
Loopback; the tray menu keeps the scheduler and phone server available.

```bash
npm run build:automation   # rebuild the workspace UI + main bundle
npx electron tests/automation-app-smoke.cjs   # real window/IPC/DB smoke test
```

If an old TaskOrbit installation is found, its vault is copied on first launch
(source left untouched). Browser profiles are not copied automatically.

---

The app also has a **hidden workspace** for the person who knows how to open it.
It is deliberately not listed in the rail, the tray, the settings or the bubble,
and this README does not describe the way in. It is an experience secret, not a
security boundary: the source is public, so it keeps the workspace out of the
way rather than protecting it.

---

## Build & update the desktop app

The project is already an Electron app — `npm start` runs it directly. When
you change code, **rebuild + reinstall** to update the installed copy:

```bash
npm run build      # electron-builder → creates the installer in dist/
```

A build also creates a `dist/win-unpacked/` folder (a few hundred MB). It is
only needed for debugging — delete it after building to save space.

Outputs in `dist/`:

| File | Purpose |
| --- | --- |
| `Loopback Setup <ver>.exe` | NSIS installer — installs with Start-menu + desktop shortcuts |

The Windows build target is **NSIS only** now. The old portable wrapper
self-extracted into `%TEMP%\loopback-portable`, so launching it while the app
was already running could overwrite the live app files. Use the installed build
for daily use; it is also the target that `npm run build` produces.

**Update an existing install:**

```powershell
# from PowerShell, inside the project folder:
& ".\dist\Loopback Setup <ver>.exe"

# silently (no UI) — e.g. from a script:
Start-Process ".\dist\Loopback Setup <ver>.exe" -ArgumentList "/S" -Wait
```

From **Git Bash** the `/S` switch is path-mangled, so pass it as `//S` (or run
with `MSYS2_ARG_CONV_EXCL='*'`). Only one setup instance can run at a time: if an
earlier one is still alive the next launch exits with code `2`, so close the app
and any leftover *Loopback Setup* process first — then check
`(Get-Item "$env:LOCALAPPDATA\Programs\Loopback\Loopback.exe").VersionInfo.ProductVersion`
to confirm, and delete `dist\Loopback*<old version>*` afterwards.

For the **same** `appId` the installer **overwrites the old version in place**
(same shortcut, same folder). v1.3.9 changed the `appId` for the rename, so that
one jump needs the old *Messenger Self-Chat* install uninstalled first —
electron-builder treats a different `appId` as a different app and would install
side by side. Your data is **never touched** by install/uninstall: notes live in
`%APPDATA%\messenger-self-chat`, outside the app folder. The data folder keeps
that legacy name on purpose — it follows the `name` field in `package.json`, not
`productName`; renaming `name` would make the app look like it lost every note.

**Check which version is installed:**

```powershell
(Get-Item "$env:LOCALAPPDATA\Programs\Loopback\Loopback.exe").VersionInfo.ProductVersion
```

Do not add a portable target back for this app: the self-extracting wrapper is
the path that caused the renderer/chat black-screen regression. A future
portable distribution must use a launcher that unpacks to a versioned folder
and refuses to overwrite a running copy.

First build downloads the code-signing + NSIS toolchain (~100MB); later
builds are quick. If a build fails because `assets/` is missing, create an
empty folder: `mkdir assets`.

---

---

## Network and the hidden workspace

**The chat itself never touches the network.** No account, no telemetry, no update check, no sync. The only
feature that uses the internet is the hidden workspace, and only while its window is open.

- It reads **public, key-less sources**: USGS (quakes), GDACS (disasters), GDELT (conflict reports), IODA
  (outages), NOAA SWPC (space weather), Open-Meteo (weather/air quality), SatNOGS, EONET, World Bank,
  Polymarket, Yahoo Finance quotes, The Space Devs **Launch Library 2** (scheduled launches from its
  rate-limited free tier), **CISA** cyber advisories, and the RSS/Atom feeds of newsrooms listed in
  `src/monitor/news-sources.json`.
- **Live ADS-B aircraft are paused.** OpenSky's terms require a written licence for REST API use in “any
  operational capacity — including integration into a live product, service, or automated system”. The old
  automatic poll was also far outside its anonymous allowance (a global request costs 4 of 400 daily credits;
  every 45 s would be 7,680/day), so the layer spent much of its time rate-limited. The map layer remains and
  says it is paused; no aircraft are fabricated, and the drawing path is ready for a licensed feed.
- Requests that need CORS help go through the main process behind an exact hostname allowlist: **HTTPS only**,
  no credentials in the URL, redirects followed only to another allowlisted host, a **12 s deadline**, an
  **8 MB** body cap, at most **6** requests in flight, and a per-host cooldown after `429`/`5xx` that honours
  `Retry-After` (see `src/main/monitor-proxy.js`). CORS-friendly sources may also be fetched directly by the
  page, but only from the hosts named in its CSP `connect-src` — there is no open origin.
- **One owner per feed.** The main process owns news, quakes and indices; the page owns weather, air quality,
  space weather, GDACS, GDELT, IODA, finance, ISS and EONET. The old build fetched the same news, quakes and
  indices from both sides *and* re-fetched the page's feeds on a 30–60 s signal. Measured with
  `tests/bench-monitor-requests.js` over 130 s with the monitor open, the current tree makes **113 requests
  (78 main + 35 renderer)** versus **155 (120 + 35)** before this pass — **−27% overall, −35% in the main
  process**; the earlier duplicate-owner fix had already cut a 65 s run from 256 to 116. The remaining reductions are
  cadence, not disabled data: Yahoo indices moved from 2 to 5 minutes, ISS from 10 s to 60 s, and
  OpenSky's unlicensed feed is gone.
- Closing or hiding the window stops main's scheduler (timers cleared, in-flight requests aborted) and pauses
  the page's timers; showing it again resumes once, without starting a second owner.
- **Nothing from your chat, files, voice notes, captures or settings is sent to any of these services.**
- FEED STATUS shows **LIVE / STALE / OFFLINE** with the age of the last successful update, the polling
  cadence, and where the fetch happened; curated material (country risk, chokepoints, the scenario model) is
  labelled **STATIC** with its edit date, never presented as live intelligence. The header badge is painted
  from the same statuses — it can say **STARTING, LIVE, DEGRADED, CACHED or OFFLINE**, and never claims LIVE
  while every feed is down. A failed feed renders as unreachable/stale — it is never turned into "no events".
- **The last session is visible before the network answers.** Headlines restored from the bounded local event
  store appear in TOP SIGNALS and the ticker with a **CACHED** label and the age of the newest record; the
  first live push replaces the label. Opening the workspace offline therefore shows real, dated reporting
  instead of an empty ticker or a fake "live" state.

### Inside the hidden workspace

Everything below is rendered in the separate monitor window only; none of it appears in the chat, rail, tray
or bubble.

- **One event stream.** Quakes, GDACS disasters, GDELT conflict reports, internet outages and severe weather
  are normalized into a single bounded store (a fixed memory/history cap, deterministic IDs, per-poll dedupe).
  The timeline filters that stream by time window, category, severity and source; an event opens its own detail
  card with the original source link, and only events that actually carry coordinates move the map. Events
  with no location stay searchable and readable. Air-quality and space-weather readings stay in their own
  panels because a measurement is not an event.
- **Search that reaches the data.** The existing `Ctrl/Cmd+K` palette now also searches cached headlines,
  normalized events, country names/codes and every map layer/widget — not just the static tabs. It matches
  on tokens, shows source/severity/time metadata and never performs a network request per keystroke.
- **Country intelligence brief.** Clicking a country keeps the static risk baseline but adds matching recent
  headlines and events (with source links), nearby infrastructure where a location is known, a coverage-gap
  note and a "last updated" line. Baseline scores are labelled separately from live evidence.
- **Watchlist with real rules.** Add keyword, country, category and minimum-severity rules; enable/disable and
  delete them; the engine dedupes by event, enforces a per-rule cooldown, records trigger history with links
  and can raise a native notification. No rule fires without a matching event from a real feed.
- **Source health and trending topics.** Each feed reports its last success, latency, consecutive failures,
  error category and LIVE/STALE/OFFLINE state; a compact trending panel compares the last 24 hours of
  headlines with the prior week, requires several distinct sources and lists sample stories instead of
  presenting frequency as danger.
- **Launch schedule.** Upcoming orbital launches with provider, pad and a countdown that rolls from T-minus
  into T-plus for the first day after the window, plus the launch time in UTC and a direct source link. It is a
  schedule, not a guarantee: a failed request shows Launch Library 2 as unreachable instead of inventing a
  launch, and an upstream status change remains visible.
- **Cyber advisories.** The public CISA advisory feed lists published alerts with a direct link to each
  advisory. WARN marks a title that mentions known/active exploitation or an emergency directive — a stated
  keyword rule, not a CVSS score. An unreachable feed says OFFLINE; it never turns into an all-clear.
- **Situation brief.** A deterministic 24-hour summary built from the cached event store: operational counts,
  critical/warning totals, top categories and countries, the highest-signal records with their sources, and the
  current feed health. **Copy brief** puts that text on the clipboard. No model, key or extra request is used;
  the panel says so.
- **Saved events.** Save a record from its detail card to keep a local snapshot after it leaves the 72-hour live
  window. Saved records stay searchable in the palette, open with the same source fields and can be removed
  from the detail card. They live in this profile's `localStorage`, not on a server.
- **Event density.** A map layer groups geolocated records from the last 24 hours into coarse cells and sizes
  each circle by the number of cached records in it. The popup reports the category mix and says explicitly
  that it is a count, not a risk score; events without coordinates are not plotted.
- **Panel isolation.** A dead feed leaves its own card in an OFFLINE state and cannot blank the rest of the
  workspace; the close path still tears down the scheduler and page timers.

## Where data lives

```
%APPDATA%\messenger-self-chat\
├── messages.json    # chats + messages (each message has a chatId) + .bak
├── meta.json        # data schema version written by the migration
├── backups\         # verified copies made before a migration (never deleted)
├── settings.json    # dark mode + theme + bubble size + floating-bar options
│                    #   (pipOnStartup, pipOnMinimize, pipDock, startAtLogin,
│                    #    runInBackground)
├── pip.json         # bubble orientation (vertical/horizontal) + position
├── quick.json       # quick-note target chat
├── error.log        # last main-process errors (see "Notes")
├── files\           # attached file contents (UUID-named)
├── voice\           # recorded voice messages (UUID-named)
└── captures\        # screenshots + screen recordings
```

`messages.json`, `settings.json` and `pip.json` are written atomically (temporary
file → `rename`), and the previous version is kept as `.bak`. The first launch after
this schema existed also copies the data files into `backups\<date-time>\`
and verifies the copies before rewriting anything; that backup is never removed
by the app. **The folder name stays `messenger-self-chat` on purpose** — it
follows `name` in `package.json`, so renaming it would look like every note had
been lost.

## Project layout

| Path                    | Purpose                                                        |
| ----------------------- | -------------------------------------------------------------- |
| `main.js`               | Electron main — windows, PiP, IPC, JSON I/O, file storage, realtime broadcast |
| `preload.js`            | contextBridge — exposes a safe `window.api` + `window.monitorApi` |
| `index.html`            | Messenger UI markup                                            |
| `styles.css`            | 16 themes, animations, markdown styles, PiP bubble             |
| `src/renderer/`         | Renderer logic, split into ES modules by feature (see below)   |
| `src/shared/`           | Pure text/format helpers shared by renderer and Node tests     |
| `src/automation/`       | TaskOrbit source (main, preload, React renderer, shared types)  |
| `tests/`                | Pure Node tests + Electron E2E suites and their runner docs     |
| `scripts/run-e2e.mjs`   | Isolated-profile runner for all real-window suites              |
| `monitor.html/js/css`   | Hidden fullscreen workspace (not listed anywhere in the UI)     |
| `monitor-preload.js`    | Preload for the monitor window                                  |
| `quick.html/js`         | Quick-note capture popup (global `Ctrl+Alt+N`)                  |
| `cam.html/js/preload`   | Floating camera bubble (while recording from the floating bar)   |
| `quick-preload.js`      | Preload for the quick-note popup (chats + save only)            |
| `package.json`          | `electron` devDependency, `npm start` runs it                   |

`src/renderer/` is organized as plain ES modules (no bundler needed):

| Module           | Responsibility                                          |
| ---------------- | ------------------------------------------------------- |
| `main.js`        | Entry point — loads persisted data, wires all modules, PiP mode |
| `state.js`       | Shared `state` / `settings` / ephemeral UI registries   |
| `dom.js`         | `$` selector, `onReady`, floating popup placement (`placePopup`) |
| `utils.js`       | Pure helpers (uid, escape, bytes, dates, plainText)     |
| `toast.js`       | Toast notifications                                     |
| `dialog.js`      | In-app prompt/confirm modals (Electron has no window.prompt) |
| `settings.js`    | Dark mode / 16 themes / settings panel / bubble size, dock & startup |
| `messages.js`    | Message rendering, add/edit/delete, pinning, read state, realtime save |
| `search.js`      | Global cross-chat search, `markRow`/`flashMessage` shared with the in-chat search |
| `interactions.js`| Context menu, reactions + fly-emoji, edit modal, search  |
| `composer.js`    | Text input, send, attach, typing indicator              |
| `dragdrop.js`    | Drag-and-drop file handling (via `webUtils`)             |
| `voice.js`       | Voice message recording (MediaRecorder)                  |
| `canvas.js`      | Whiteboard: pen/eraser, send as image                    |
| `sidebar.js`     | Conversation list preview                               |
| `capture.js`     | Screenshots + screen recorder (HUD, pause, preview drag, quality presets) |
| `recprefs.js`    | Mini recording panel (⚙ in the floating menu) + device pickers |
| `pip.js`         | Floating-bubble helpers (grow the bubble before a panel covers it) |
| `camera.js`      | Camera device lifecycle + camera-bubble geometry         |
| `gallery.js`     | Media library (screenshots + recordings)                |
| `emoji.js`       | Emoji picker                                            |
| `markdown.js`    | Full markdown renderer (tables, tasks, quotes, images)  |

## Tests

What each suite proves is documented in [tests/README.md](tests/README.md); the manual
Windows and installer checks live in [QA-CHECKLIST.md](QA-CHECKLIST.md) and are never claimed
as automated coverage.

- `npm test` — pure-logic unit suites (`node --test`, no display, no network): **2025/2025
  passing**. Atomic writes, the IPC role/channel/permission matrix, external-URL boundaries,
  the floating bar's geometry and visibility rules (every position x every monitor layout),
  the feed scheduler and the monitor proxy, the chat store and data migrations, and the
  monitor's pure models (event normalization, watch rules, alerts, weather, lunar cycles,
  cyclones, markets, news rounds).
- `npm run test:e2e` — every real-window suite on a throwaway profile
  (`npm run test:e2e -- --list` shows the keys). `npm run test:all` is the release gate.
- `npx electron audittest.js` — the "is the app healthy and ready to use?" sweep: opens and
  closes every window (side panels, the floating bar in all its states, the monitor, the
  quick note, the screenshot picker), fails on any renderer console error, checks that every
  `api.*` path the renderer calls exists on the live bridge and that every DOM id it looks up
  exists in the document (a renamed id is a dead control), and that the theme picker and the
  stylesheet agree. Set `AUDITTEST_USERDATA=<dir>` to run it against a throwaway profile.
- `npm run typecheck:automation` and `npm run build:automation` — the workspace's TypeScript
  surface; `npx electron tests/automation-app-smoke.cjs` boots the workspace against a forked
  local server.
- `npx electron tests/bench-monitor-requests.js 60` — the request counter behind the
  before/after numbers in *Network and the hidden workspace*.

## Notes

- Every window uses `contextIsolation: true` and `nodeIntegration: false`. The chat windows need
  `webUtils.getPathForFile` for drag-and-drop and therefore stay unsandboxed; the monitor, quick note,
  screenshot picker, review card and camera bubble run with Electron's **sandbox enabled**. All disk I/O
  happens in the main process via IPC.
- Electron's session permissions are **per window role**, not "yes to everything": only the chat windows may
  use the microphone/camera/display capture, the monitor may use fullscreen + clipboard, the review card only
  the clipboard, and the picker/quick-note/camera bubble none. `setDisplayMediaRequestHandler` refuses capture
  from any other page and from a request without a user gesture.
- Every IPC channel has a role policy in `src/main/ipc-policy.js`, checked against the page that **actually
  loaded** (a `file://` page directly in the app folder, main frame only). The monitor cannot read the store or
  files; the chat cannot use the monitor proxy or system-metrics channels; the picker cannot save captures.
- External links are parsed and validated before anything reaches the OS browser: **https only**, no
  credentials, no local/private hosts. `setWindowOpenHandler` denies every child window; `will-navigate`
  refuses navigation away from the app's own files and opens a safe link externally instead.
- Leaflet is **bundled** at `assets/vendor/leaflet/` (BSD-2-Clause, hashes in that folder's README) instead
  of being loaded from `unpkg.com`; the monitor's CSP no longer allows any third-party script origin.
- Renderer HTML is built from live feed data with escaping (`esc`/`escAttr`) and `safeHref`; the threat log no
  longer inserts a raw earthquake place, and feed-supplied `href`s cannot become `javascript:` links.
- A custom `local-file://` protocol serves file bytes back to the renderer so
  images can render inline without exposing the filesystem. It resolves names
  across `files/`, `voice/` **and** `captures/` (whichever actually holds the
  file) and answers byte ranges with `206 + accept-ranges`, which is what lets
  a screen recording seek/play in the media library.
- The region-screenshot overlay is re-sized to the **display bounds** right
  after it is created: Windows clamps a fresh window to the *work area*, which
  left the picker 48px short of the screen it had just grabbed (the taskbar
  strip could not be selected, and the overlay no longer matched the captured
  pixels).
- The picker is **one at a time, and it only appears when it can be used**.
  `desktopCapturer.getSources` plus the page load take a second or two and the
  Screenshot button stays clickable for all of it, so a second press is normal:
  it now joins the picker already being built instead of racing it into a
  **second** full-screen window. `shotWin` only ever tracked the newest one, so
  the older window's Esc, its Cancel button and even a finished selection all
  asked main to close a window it no longer tracked — a black screen on top of
  the desktop with nothing left to close it (`audittest` fails that race on
  purpose). The window is also created **hidden** and shown the moment its page
  reports the frozen screen is painted (`shot:painted`, 2.5s fallback), because
  a window that is up before it can paint is a black screen that ignores both
  clicks and Esc — indistinguishable from a hung app.
- `window.prompt` / `window.confirm` are **not supported in Electron** — the
  app ships its own `dialog.js` modals instead.
- The PiP bubble window is transparent, frameless, always-on-top, and
  throttled (`spellcheck: false`, `backgroundThrottling: true`) to stay light.
  It is **born at the size it will be used at**: opening the floating chat
  creates the window already expanded and centred (and main answers the
  renderer's `pip:getState()` pull, because the `pip:state` push can arrive
  before the renderer's listener exists), so the chat never starts up squeezed
  into a 56×286 pill.
- Realtime sync replays saved state into every other open window; the main
  process filters out the sender to avoid loops.
- The quick-note popup writes through the **main process** (`note:append`) and
  then replays the fresh state into every other window, so a stale renderer can
  never overwrite a note captured while the window was hidden.
- The login item is registered by main on every launch (default on) and points
  at **the installed exe**. It never registers in a dev run, where
  `process.execPath` is `electron.exe`.
  A `startAtLogin:false` carried over in an old settings.json (from before the
  tray existed) is honored — a launch then even *removes* the entry — so "it
  never starts with Windows" is usually that single line: flip *Start with
  Windows* once in Settings or the tray menu.
- The portable target is intentionally disabled. The old wrapper unpacked
  ~0.5–0.8 GB into `%TEMP%\loopback-portable`, and a second launch could
  overwrite the files of the running app. The installed NSIS build is the
  supported daily-use artifact.
- The global hotkey is registered best-effort: if another app already owns
  `Ctrl+Alt+N` the ⚡ rail button still opens the popup (a warning is logged).
- `combotest.js` (`npx electron combotest.js`) is the **combination** suite:
  every other file proves one feature works alone, this one uses them *at the
  same time*. It opens the chat window, the floating popup, all three side
  panels, the quick note and the monitor together; sends a message from the
  popup and back, a burst of 10 in one go; switches theme (and re-measures
  contrast in the popup); hammers collapse/expand ×6, flip, maximise/restore,
  dock and Esc while everything is open; starts a **real recording from the
  collapsed bubble**, then tucks the app away, opens + cancels the screenshot
  picker and expands the popup *during* that recording before stopping and
  saving it; parks both floating bubbles out of frame for a region grab (and
  checks `pip.json` is not rewritten); plays the fresh recording back from the
  media library while searching and deleting from it; then tucks, relaunches
  and closes the bar. Fails on any renderer error and on any `error.log` entry.
  Set `COMBOTEST_USERDATA=<dir>` for a throwaway profile.
- `traytest.js` (`npx electron traytest.js`) proves the app really lives in the
  background: the tray icon is created, its menu opens and closes the bubble by
  its own rows, both of its checkboxes write the setting they claim to (and the
  login-item one reports what the OS accepted), **closing every window leaves the
  process running** — then launching the app again brings the chat back out of
  the tray. Run it with `--autostart` for the boot path: tray + floating bubble,
  and *no* chat window is created at all. `TRAYTEST_USERDATA=<dir>` adds the two
  checks that write settings.json (skipped without one, so your own settings are
  never touched), and `--background-off` (with a throwaway profile) is the one
  run that is *supposed* to end without a verdict: with *Keep running in the
  tray* off, closing the last window must quit, so it prints `QUIT-EXPECTED` and
  the process exits — `echo $?` reading 0 with no `RESULT` line is the pass.
- `reviewtest.js` (`npx electron reviewtest.js`) takes a real region shot
  through the picker and then checks what the review card promises: it opens
  visible/in front/sized to the image with the picture really decoded (160×120,
  not a broken image) and no redundant "Screenshot saved" toast; **one click on
  Download writes a byte-identical PNG into the Downloads folder** and the card
  says where it went; Copy puts the image on the clipboard **as `image/png`**
  (the format a browser or a document pastes — checked, not assumed); typing a
  note grows the stored capture by the caption strip, the card shows the
  annotated picture itself, and the note's letters are counted **in the pixels**
  of the saved PNG, not just in the metadata; clearing the note restores the
  pristine file byte for byte; the minimize button really minimizes the card
  (it reports minimized, off screen) and the taskbar button brings it back with
  the exact same bounds; the file is named
  `day-month-year_hour-minute-second-shot.png`; a second shot replaces the card
  (the old one is destroyed *before* the new grab) instead of stacking; Delete
  removes the capture, closes the card and leaves nothing on screen. It
  redirects Downloads into a scratch folder and deletes the captures it made,
  so your real Downloads folder and library are untouched.
- `searchtest.js` (`npx electron searchtest.js`) smoke-tests global search +
  quick capture against the real app and restores your data afterwards.
- `monitortest.js` (`npx electron monitortest.js`) exercises the hidden
  workspace's realtime contract: the Finance tab survives one dead feed
  (each section owns its OFFLINE state instead of a blanket catch blanking the
  tab), its self-update timers exist at the right cadences (crypto 3m,
  Fear & Greed 5m, Polymarket prediction markets 2m, World Bank macro 60m),
  the INFRA port-weather table re-polls every 5 minutes, unreachable GDACS /
  GDELT / IODA feeds say "unreachable — retrying…" instead of faking a quiet
  world, GDELT's `seendate` renders a real date, and the threat log timestamps
  in UTC like the events log beside it. It also drives the new surfaces: a
  deduplicated all-category timeline (filter, detail, map centering), palette
  search over cached events, the country brief's live-evidence join and static
  label, a saved watch rule that fires once and respects its cooldown, feed
  health with last-success/error detail, and cross-source trending topics.
- The collapsed bubble is a real 56×286 (vertical) or 320×52 (horizontal)
  window, so its in-window UI adapts: the recording HUD drops to icon-only
  controls under 400px wide, stacks vertically in the narrow bubble, and
  toasts get a short caption — nothing is sliced off at the window edges.
- `hudtest.js` (`npx electron hudtest.js`) smoke-tests exactly that: it builds
  all three bubble-sized windows (vertical 56×286, horizontal 320×52 and the
  42×215 one that `pipScale 0.75` produces), shows the HUD + a toast and checks
  every control stays inside — including the pill itself: six round buttons
  must sit in **one straight column** (a wrapped second column lands outside
  the window, which is how the tools used to vanish) with a real hit target and
  a title. In the short bubble the toast has no room beside the stacked HUD, so
  it is suppressed rather than drawn over the pause/discard/stop buttons.
- `piptest.js` (`npx electron piptest.js`) also proves screenshots stay clean:
  it parks the bubble, opens the real region picker, asserts the bubble is off
  every display and back afterwards with a matching viewport, then takes an
  actual screenshot of a rect over a solid **magenta** backdrop window and
  checks the saved crop is still 100% magenta.
- `rectest.js` (`npx electron rectest.js`) smoke-tests the mini recording panel
  and the smoothness work: it opens the ⚙ from the floating menu, changes
  quality / fps / cursor, then records through the real pipeline with **no
  `requestAnimationFrame` at all** (what a throttled window looks like) and
  checks the frames keep moving, the frame is 480p, the capture stream really
  runs at 60 fps, the encoder bitrate follows the preset, the cursor setting
  reaches `getDisplayMedia`, and the unthrottled state is released afterwards.
- `captest.js` (`npx electron captest.js`) records a real clip through the
  app, then checks `local-file://` serves it (200/206/404), that `<img>` loads
  from `captures/` and that the media-library preview really plays it.
- The floating camera bubble (`cam.html`) is excluded from capture and is fed
  frames (JPEG, ~8fps) from the recording window, which already holds the
  camera stream — no second `getUserMedia`, so the hardware is opened once.
- Run `camtest.js` with `CAMTEST_USERDATA=<dir>` for deterministic geometry:
  it persists the camera position in the profile it runs against, so repeated
  runs against your real profile drift the floating camera bubble and a few
  position checks then fail.
- `camtest.js` (`npx electron camtest.js`) smoke-tests the camera in a
  recording without touching hardware (canvas streams stand in for the screen
  and camera): it reads real pixels out of the recorded frames to prove the
  camera is burned in where the preview shows it, that dragging moves it, that
  camera-off **stops the track** (LED out) and re-opens it on demand, that a
  camera which disappears on its own flips to off, and that pause really holds.
  Same run also guards the audio rule below. It covers **both flows**: the
  in-app preview (drag/resize/pause/release) and recording started from the
  floating bar, where it opens the floating camera window, checks live frames
  arrive, drags it on the desktop and verifies the burned bubble lands exactly
  there — then that camera-off says "Camera off" and stopping closes it.
- A recording never mixes in an audio track that has no real source behind it:
  a silent mixer destination makes the WebM muxer emit empty blobs, i.e. a
  recording that "saves" nothing.
- `menutest.js` (`npx electron menutest.js`) smoke-tests the message menu:
  edge clamping/flipping, item filtering, keyboard nav, follow-on-scroll and
  the sidebar ⋯ menu — including a PiP-sized 380×300 window. Set
  `MENUTEST_USERDATA=<dir>` to run it against a throwaway profile. It also
  compresses a window to 380×300 and 320×420 and measures the three side
  panels there: inside the window, one label column / one control column
  (nothing overlapping), toggles and pickers on a single right edge, no clipped
  segment label, hints ≥12px and AA contrast against the panel surface — plus a
  palette check that every theme accent really is less saturated than its raw
  hue.
- `piptest.js` also covers the window behaviour: maximize fills the work area
  and its layout follows, restore returns the previous size, **collapse lands on
  the bar within the same tick** (an animated shrink used to walk through every
  intermediate size), `pip:openbar` opens the bar collapsed and docked flush to
  an edge, minimizing the app brings that bar up right away, and **launching the
  app again after the chat window was closed rebuilds it** (see below) instead
  of dying on a dead window handle.
- Closing the chat window while the floating bar is open does **not** quit the
  app — the bar stays. That is a normal state, so `main.js` never keeps a
  destroyed `BrowserWindow` around: the variable is cleared on `closed`, every
  window reference is checked before use, and `createWindow()` is idempotent
  (it focuses the window when it exists, builds it when it does not). Starting
  the app a second time therefore always brings the chat window back. Touching a
  destroyed window used to surface as Electron's modal *"A JavaScript error
  occurred in the main process — TypeError: Object has been destroyed"* dialog.
- A last-resort `uncaughtException` / `unhandledRejection` handler writes stray
  main-process errors to `error.log` in the data folder (trimmed at 256 KB)
  instead of showing that modal dialog to the user.
- CSP: the chat page allows only its own scripts/styles plus `local-file:` media; the monitor allows only
  `'self'` scripts and the data sources it actually uses (no CDN, no remote script).
- UI is responsive — drag the window narrow and the sidebar collapses.
- Renderer code is split into ES modules under `src/renderer/`; no bundler —
  Electron >= 28 loads native ES modules directly via `<script type="module">`.

---

## License

Loopback is MIT-licensed. Copyright (c) An Nguyen.
See [LICENSE](LICENSE).
