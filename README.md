<div align="center">

<img src="assets/icon.png" alt="Loopback" width="96" height="96">

# Loopback

**A private chat with yourself.** Notes, files, voice messages, screenshots, screen recordings — local-first, in a desktop window that feels like a chat app. With a built-in TaskOrbit automation workspace and a hidden world-monitor workspace.

[![Latest release](https://img.shields.io/github/v/release/Annguyen0410/Loopback?label=download&sort=semver&color=2f6fed&logo=windows)](https://github.com/Annguyen0410/Loopback/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%20%2F%2011-0078d4)](https://github.com/Annguyen0410/Loopback/releases/latest)
[![No account](https://img.shields.io/badge/account-none%20%C2%B7%20no%20sync-2ea44f)](#privacy--data)
[![CI](https://github.com/Annguyen0410/Loopback/actions/workflows/ci.yml/badge.svg)](https://github.com/Annguyen0410/Loopback/actions/workflows/ci.yml)
[![Website](https://github.com/Annguyen0410/Loopback/actions/workflows/pages.yml/badge.svg)](https://github.com/Annguyen0410/Loopback/actions/workflows/pages.yml)

[**Download for Windows**](https://github.com/Annguyen0410/Loopback/releases/latest) &nbsp;·&nbsp; [**Website**](https://annguyen0410.github.io/Loopback/) &nbsp;·&nbsp; [**Architecture**](docs/ARCHITECTURE.md) &nbsp;·&nbsp; [**Issues**](https://github.com/Annguyen0410/Loopback/issues)

<a href="https://annguyen0410.github.io/Loopback/"><img src="website/assets/shots/chat-dark.jpg" alt="Loopback chat window in dark mode with a self-chat, screenshot attachment and media library" width="900"></a>

</div>

---

## Overview

Loopback is a local-first Windows desktop app for your private notes and captures. It has **no account, no sync server, no telemetry and no cloud dependency**: every message, attachment, voice note and capture stays in `%APPDATA%\messenger-self-chat`. The installed Windows build keeps itself current by checking GitHub Releases, verifying the installer’s SHA-256 checksum and replacing the old version in place.

It also bundles two optional workspaces in the same app:

- **TaskOrbit** — a complete automation suite: daily routine checklist, encrypted credential vault, OpenCode provider manager, auto clicker / key presser / background tab clicker, PromptForge, social posting, watchers, scheduled tasks and an installable phone-control PWA for Android.
- **World Monitor** — a hidden, local-first world-data workspace with live event streams, maps, country briefs, watch rules, launch schedules and cyber advisories. It is intentionally not listed in the UI; the source is public and it is an experience feature, not a security boundary.

Loopback is MIT-licensed and built by [An Nguyen (@Annguyen0410)](https://github.com/Annguyen0410).

## Contents

- [Highlights](#highlights)
- [Download & install](#download--install)
- [Phone control on Android (PWA)](#phone-control-on-android-pwa)
- [TaskOrbit automation workspace](#taskorbit-automation-workspace)
- [World Monitor](#world-monitor)
- [Privacy & data](#privacy--data)
- [Security model](#security-model)
- [Build from source](#build-from-source)
- [Testing](#testing)
- [Project layout](#project-layout)
- [FAQ](#faq)
- [License](#license)

## Highlights

### Private chat workspace

- **Messenger-style UI** — dark rail, conversation sidebar, bubbles, day dividers, multiple self-chats (Notes to Self, Ideas, Tasks, or your own), pin/rename/delete.
- **Rich markdown** — tables, task lists, ordered lists, quotes, headings, images, code blocks, links, bold/italic/strikethrough.
- **Attachments** — any file type; inline image thumbnails, audio/video players and styled cards for everything else.
- **Voice messages and whiteboard** — record from the composer or draw and send as an image.
- **Message actions** — react, reply, copy, copy Markdown, save file, pin, edit, delete. The context menu is keyboard-driven and stays inside the window.
- **Global search** — `Ctrl+Shift+F` searches every chat and attachment name, with highlighted snippets and jump-to-message. `Ctrl+F` searches inside the current chat. Matching ignores Vietnamese accents.
- **16 themes** — Blue, Purple, Pink, Green, Orange, Red, Teal, Gradient, Sunset, Ocean, Forest, Candy, Mono, Galaxy, Aurora and Coffee, with adjusted contrast and calmer accent colors.
- **English interface throughout** — UI, automation workspace, phone PWA, World Monitor content and the default OCR language are English.

### Floating bar, screenshots and recording

- **Always-on-top floating bar (PiP)** — vertical bookmark tab or horizontal pill, adjustable size, drag to move, click to open; it behaves like a real window and can maximize or minimize to the bar.
- **Tray-first workflow** — closing windows keeps Loopback running in the system tray when enabled; start with Windows (hidden) is supported.
- **Region screenshots** — a full-screen picker opens only when the image is painted; the review card offers Download, Copy, Save as…, Show in folder, Delete, minimize, and an inline note that is baked into the image.
- **Screenshot naming** — `dd-mm-yyyy_hh-mm-ss-shot.png`; images and recordings live in the media library and capture folder.
- **Screen recording** — choose full screen or drag a crop region (everything outside the crop is dimmed), toggle camera and microphone before recording, then use the HUD for pause/resume, camera bubble with optional microphone, selectable display/device, quality/fps and compact output.
- **On-screen text selection** — force-highlight and copy text from other apps and blocked pages; the selection follows scrolling and recognises English words, digits and punctuation with the bundled RapidOCR engine.
- **Quick note popup** — `Ctrl+Alt+N` captures a thought without opening the main window.

### Desktop integrations

- Atomic JSON storage with schema migration and verified backups.
- `contextIsolation: true`, `nodeIntegration: false`, per-window permissions, and a role-scoped IPC policy for every channel.
- Safe external links: HTTPS only, no embedded credentials, private/local hosts rejected, opened in the system browser.
- Single-instance app with a tray menu for open chat, bubble visibility, start with Windows, keep running in background and quit.
- **Automatic updates** — checks the latest GitHub release on launch and every 6 hours, shows download progress in the chat window, verifies the installer’s SHA-256, then silently replaces the old version in place and restarts. **Check for updates** is also in Settings and the tray menu. Failed attempts cool down and stop after three tries, and a release is never offered again once the new version is running.

## Download & install

**[Download the latest Windows installer](https://github.com/Annguyen0410/Loopback/releases/latest)**

- Platform: **Windows 10 / 11 (x64)**.
- Installer: per-user NSIS setup (`Loopback-Setup-<version>.exe`). It installs to `%LOCALAPPDATA%\Programs\Loopback`, creates Start Menu and Desktop shortcuts, and upgrades an existing install in place.
- Your data lives in `%APPDATA%\messenger-self-chat` and is **never touched** by install, upgrade or uninstall.
- Builds are **unsigned**. Windows SmartScreen may show “Unknown publisher” — choose **More info → Run anyway** after verifying the SHA-256 published with the release.

### Automatic updates

Loopback 1.11.2 and newer keeps the installed Windows app up to date by itself:

1. On launch (after a short delay) and every 6 hours, the main process asks the GitHub Releases API for the latest `desktop-v*` release. Only the app version is compared — no chat content, files or identifiers are sent.
2. When the release is newer, the installer is downloaded over HTTPS from GitHub into `%APPDATA%\messenger-self-chat\updates`, streamed to a `.part` file, and checked against the SHA-256 digest published by GitHub. A mismatch, wrong size or non-GitHub redirect aborts the update and deletes the partial file.
3. When verified, a small banner shows a 10-second countdown. At the end (or on **Install & restart**) Loopback closes, a hidden PowerShell helper waits for the app to exit, runs the NSIS installer silently (`/S`), which upgrades the old installation in place, removes the staged installer and the old NSIS installer cache, then relaunches the new version. **Later** postpones the restart for 2 hours. The helper is started through a short hidden `Start-Process` launcher: Windows PowerShell 5.1 exits without running when spawned as a detached console-less process, which would otherwise leave the update half-finished.
4. Once the new version is running, its version is no longer older than the release, so the prompt does not come back. If an installer attempt fails and the old version returns, the failure is recorded in `updates\state.json`: automatic retries cool down for 30 minutes and stop after three attempts; **Settings → Updates → Check for updates** (or the tray menu) always retries manually.

The renderer can only read status, request a check, install an already verified update, or postpone it; it cannot choose a URL, file path or command. Automatic updates are disabled when running from source, in packaged smoke tests, for the portable wrapper, or with `LOOPBACK_DISABLE_AUTO_UPDATE=1`.

Silent manual upgrade from PowerShell:

```powershell
Start-Process ".\Loopback-Setup-1.12.0.exe" -ArgumentList "/S" -Wait
```

Check the installed version:

```powershell
(Get-Item "$env:LOCALAPPDATA\Programs\Loopback\Loopback.exe").VersionInfo.ProductVersion
```

## Phone control on Android (PWA)

TaskOrbit includes a self-contained phone control page served over your local network, designed to be installed on an Android home screen.

**Setup**

1. On the PC, open **TaskOrbit → Settings → Phone Control (LAN / PWA)**.
2. Enable the phone-control server. Loopback binds to your LAN address on port `8787` (or the next free port) and shows a QR code and access link.
3. On your Android phone, connect to the **same Wi-Fi**, scan the QR code with the camera or open the link in Chrome.
4. Save the page to your home screen. When the browser offers an **Install on phone** card, tap it for a full-screen standalone launch.

**What you can do from the phone**

- See and tick today’s routine steps, view your streak and trigger all browser check-ins.
- Start, stop or cancel the auto clicker, and see live click counts.
- Enable/disable scheduled tasks and run them immediately.
- Open today’s LeetCode challenge, send a test alert, and send a message or notification to the PC.
- Read recent notifications.

**Phone/PWA capabilities**

- **Access key is remembered on the device** after the first QR/link open, so opening the Home Screen app no longer lands on an empty “no key” screen.
- **Manual access-key form** if the key was rotated or the link is lost — paste the key from Settings → Phone Control.
- **Last synced state is cached** so the phone shows the latest known data with an offline banner when the PC is momentarily unreachable.
- **Refresh button**, auto-refresh paused while the tab is hidden, and the message draft is preserved across live re-renders instead of being wiped every few seconds.
- **Proper PWA icons** (`192×192`, `512×512`, maskable `512×512`), Android/iOS meta tags, safe-area padding, larger touch targets, accessible switches/progress bars and haptic feedback where supported.
- **Offline app shell** via service worker where the browser allows it.

> **Note about HTTP on a LAN:** Chrome only enables full PWA installation and service workers in a secure context (`https://` or `localhost`). Over plain `http://192.168.x.x` you can still open the page and add it to the home screen as a shortcut; the access key, cached state and layout improvements still apply. A native Android app is not part of this repository — the phone experience is this PWA served by the desktop app.

## TaskOrbit automation workspace

Open TaskOrbit from the **Automation** button in the chat rail or **Tray → Automation → Open Automation**. It runs in its own window and stores its data in `%APPDATA%\messenger-self-chat\automation`, separate from chat history. Closing the workspace does not quit Loopback; the tray keeps the scheduler and phone server available.

| Module | What it does |
| --- | --- |
| **Today / Daily** | Daily routine checklist: LeetCode challenge, draft file, images, Medium/LinkedIn, browser check-ins, custom steps; automatic daily run; 14-day history and streak. |
| **Home / Tasks** | Dashboard stats, scheduled tasks list (run now, enable/disable), recent notifications and Pomodoro focus timer (25/5/15 with wall-clock restore). |
| **Credential Vault** | AES-256-GCM encrypted credentials local to the machine; reveal/copy with auto-hide and clipboard clearing; encrypted passphrase backup/restore (scrypt + AES-256-GCM). |
| **Providers** | Read/write OpenCode provider configuration with timestamped backups; add providers manually or auto-fill a provider web form with Playwright. |
| **Auto Click** | Auto clicker (virtual/system click, fixed/route/pick/cursor modes, safe/fast/turbo presets, global hotkey, anti-idle), auto key presser, background tab clicker over CDP with screenshot point picker. |
| **PromptForge** | Enhances rough prompts into structured prompts and chats with OpenAI-compatible models; rules library, plugins, streaming replies, model catalogue and free-model fallback. |
| **Auto Post** | Publishes drafts to Medium and LinkedIn from today’s draft or hand-written content, with post history. |
| **Notifications** | Unified notification feed, read/unread state, type filters, search, and external alert mirroring to Discord webhooks / Telegram bots. |
| **Settings** | Appearance, security, logs viewer, notifications, external alerts, scheduled tasks (watchers, check-ins, routine, browser check-ins), remote browser config and phone control. |

Watchers can poll public pages by content hash, watch pages with a cookie credential, or read Gmail label Atom feeds with an app password credential. Browser check-ins use a separate Chromium profile per account, detect claim/login buttons automatically, support dry-run checks and run accounts sequentially with staggered timing.

## World Monitor

The hidden World Monitor is a full-screen data workspace bundled in Loopback. It is deliberately not listed in the chat rail, tray, settings or bubble; it is an experience feature for the person who knows how to open it, not a security boundary.

- **Normalized event stream** — earthquakes (USGS), GDACS disasters, GDELT conflict reports, internet outages (IODA), severe weather and other feeds are normalized with deterministic IDs, deduplication and bounded history.
- **Map & layers** — Leaflet bundled locally (no CDN), event density, city lights, chokepoints, country risk (labelled static vs live), weather, air quality, aurora, cyclones, launches, cyber advisories and more.
- **Search** — the palette searches cached headlines, events, countries and layers locally.
- **Country briefs** — combines the static baseline with matching live events, headlines, infrastructure and feed coverage.
- **Watch rules** — keyword, country, category and minimum-severity rules with dedupe, cooldown, history and optional native notifications.
- **Situation brief** — deterministic 24-hour summary built only from cached records; copyable, no AI or extra requests.
- **Saved events** — keep local snapshots of records after they leave the live window.
- **Honest feed health** — LIVE / STALE / OFFLINE / CACHED per feed; failed feeds are never displayed as “no events”. Cached headlines appear labelled CACHED before the network answers.
- **No invented data** — missing coordinates stay off the map, paused layers say they are paused, and static datasets carry their date and label.

**Network behaviour:** chat content never leaves your PC. The updater contacts GitHub Releases to compare versions and downloads the installer from GitHub when an update exists. World Monitor requests public key-less feeds only while its window is open; requests go through an exact-host allowlist proxy in the main process with HTTPS-only, 12 s timeout, 8 MB cap, concurrency limits and `429`/`5xx` backoff. Nothing from your chat, files or settings is sent to any feed or to the update server.

## Privacy & data

All personal data stays on your PC:

```text
%APPDATA%\messenger-self-chat\
├── messages.json        # chats and messages (.bak kept)
├── meta.json            # data schema version
├── backups\             # verified copies made before migrations
├── settings.json        # appearance, bubble/PiP options, startup and tray settings
├── pip.json             # floating-bar orientation and position
├── quick.json           # quick-note target chat
├── error.log            # last main-process errors
├── files\               # attachments
├── voice\               # voice messages
├── captures\            # screenshots and recordings
├── updates\             # updater state/log; staged installers exist only during an update
└── automation\          # TaskOrbit database, vault, logs, browser profiles, drafts
```

- **No account, no cloud, no sync, no analytics.**
- The updater contacts `api.github.com` only to read the latest release version and, when newer, downloads the installer from `github.com` over HTTPS. It sends no chat data, files or identifiers.
- The chat, attachments, captures and TaskOrbit data are written only to this folder.
- Writes to critical files (`messages.json`, `settings.json`, `pip.json`, vault backups, exports) are atomic and keep recoverable backups.
- The folder keeps the legacy name `messenger-self-chat` on purpose: it follows `package.json` `name`, so renaming it would make existing data appear lost.
- Local storage is not disk encryption: anyone with access to your Windows account can read the files. Use the Credential Vault for secrets and full-disk encryption if you need at-rest protection for chat attachments.

## Security model

- **Window isolation** — every window uses `contextIsolation: true`; the chat windows use a narrow preload bridge, while the monitor, quick note, screenshot picker, review card and camera bubble run sandboxed.
- **Role-based IPC** — every IPC channel is checked against the role of the page that actually loaded (`src/main/ipc-policy.js`), not just the requesting window.
- **Least-privilege permissions** — media capture is allowed only for chat windows, fullscreen/clipboard only for the monitor, clipboard only for the review card; nothing else gets them.
- **External links** — parsed and validated before opening: HTTPS only, no credentials, no local/private hosts; child windows are denied.
- **TaskOrbit vault** — secrets encrypted with AES-256-GCM; the master key is protected with the OS keystore (DPAPI on Windows) when available, with explicit fallback/error handling. Exports are encrypted with scrypt + AES-256-GCM and validated on import.
- **Phone-control server** — binds to the LAN address only, requires a bearer token for every API call, uses timing-safe token comparison, per-IP rate limiting, request body limits, and no CORS wildcard. Enable it only on a trusted Wi-Fi network.
- **Automation inputs** — configuration patches, presets, credentials, file paths and automation form inputs are validated; sensitive form values are redacted from logs.
- **Automatic updater** — HTTPS GitHub hosts only, exact `Loopback-Setup-<version>.exe` asset name, required SHA-256 digest from the GitHub release, size cap and `.part` staging. The renderer’s update IPC is limited to status/check/install/postpone; it cannot supply URLs, paths or commands. The helper runs PowerShell with a generated script from the app’s own update folder, installs silently in place, cleans old installers and restarts the app.
- **No unsafe content in the product site** — the static website has no analytics, no cookies, a strict CSP and no third-party runtime requests.

## Build from source

**Prerequisites:** Windows 10/11 x64, Node.js 18+ (Node 22 LTS recommended), npm.

```bash
git clone https://github.com/Annguyen0410/Loopback.git
cd Loopback
npm ci
npm start                 # run the Electron app from source
```

**Build the TaskOrbit workspace bundle only:**

```bash
npm run build:automation
npx electron tests/automation-app-smoke.cjs
```

**Build the Windows installer:**

```bash
npm run build             # builds TaskOrbit UI/main, then electron-builder → dist/
```

Outputs in `dist/`:

| File | Purpose |
| --- | --- |
| `Loopback-Setup-<version>.exe` | NSIS installer for Windows x64 (per-user, shortcuts included) |
| `Loopback-Setup-<version>.exe.blockmap` | Differential update metadata |
| `latest.yml` | Release metadata (electron-builder format) |

`dist/win-unpacked/` is only needed for debugging and can be removed after inspecting the build. The floating bar/PiP path is tested against the installed NSIS build; the repo intentionally does not ship the old self-extracting portable wrapper that unpacked into `%TEMP%` and could overwrite a running copy.

**Website (independent static site in `website/`):**

```bash
cd website
npm run dev               # local preview at http://127.0.0.1:4173
npm run build             # production build + integrity check
```

**Typecheck and tests:**

```bash
npm run typecheck:automation
npm run build:automation
npm test
npm run test:e2e          # real-window suites on throwaway profiles (needs a desktop session)
```

## Testing

| Command | Scope |
| --- | --- |
| `npm test` | Pure Node unit suites (`node --test`, no display, no network): store and migrations, atomic writes, IPC/security policy, monitor proxy/scheduler, updater version/checksum/retry logic, event models, lunar model, text search, reminders, geometry, packaging guardrails. |
| `npm run typecheck:automation` | TypeScript contract for the TaskOrbit main/preload/renderer/shared layers. |
| `npm run build:automation` | Vite renderer + esbuild main bundle + generated `automation.html`. |
| `npm run test:e2e` | Real Electron-window suites on isolated profiles (`npm run test:e2e -- --list` lists them). |
| `npx electron audittest.js` | Opens every window/state, checks bridge methods, DOM ids, themes, and console errors. |
| `npx electron tests/automation-app-smoke.cjs` | Boots the TaskOrbit workspace against a local IPC/DB smoke harness. |
| `npm run check` (in `website/`) | Static integrity check: assets, anchors, alt text, CSP hash, structured data, no inline script. |

The unit suite and automation typecheck run in CI on every push to `main`; real-window E2E suites are the local release gate. Manual Windows/installer checks live in [QA-CHECKLIST.md](QA-CHECKLIST.md).

## Project layout

| Path | Responsibility |
| --- | --- |
| `main.js` | Electron main process: windows, floating bar/PiP, tray, IPC, storage, realtime broadcast, TaskOrbit host |
| `preload.js` | Narrow `contextBridge` for chat windows |
| `index.html`, `styles.css` | Chat UI markup and 16 themes / animations / markdown / PiP styles |
| `src/renderer/` | Chat renderer modules: state, messages, search, composer, voice, whiteboard, capture, gallery, markdown, emoji |
| `src/main/` | Main-process feature modules: store, capture, monitor scheduler/proxy, automation host, IPC policy, text selection, automatic updater |
| `src/shared/` | Pure helpers shared by renderer and Node tests |
| `src/monitor/` | World Monitor page models and feed modules (events, weather, markets, cyber, launches, watch rules, lunar) |
| `src/automation/main/` | TaskOrbit main process: services, IPC, SQLite-backed config/vault, browser automation, remote control server |
| `src/automation/renderer/` | TaskOrbit React + Vite UI (Daily, Dashboard, Vault, Providers, AutoClick, PromptForge, Social, Notifications, Settings) |
| `src/automation/shared/` | IPC channels, shared types, constants |
| `src/automation/preload/` | TaskOrbit preload bridge (`window.api`) |
| `src/main/automation-host.js` | Host adapter that connects TaskOrbit to Loopback (window, notifications, hotkeys, icon path) |
| `assets/` | App icons, PWA icons, bundled Leaflet |
| `website/` | Independent static product website (no runtime dependencies) |
| `tests/` | Unit suites, E2E suites, QA documentation |
| `docs/` | Architecture, TaskOrbit integration notes, audits |
| `scripts/` | Build helpers and E2E runner |

## FAQ

**Is Loopback free?** Yes — MIT licensed, no account, no paid tier and no telemetry.

**Why does Windows SmartScreen warn about the installer?** The build is not code-signed, so Windows shows “Unknown publisher”. Verify the SHA-256 published in the GitHub release, then choose **More info → Run anyway**.

**Does upgrading lose my notes?** No. The app data folder is `%APPDATA%\messenger-self-chat`, outside the installation directory. The installer upgrades the app in place and leaves your data untouched.

**How do automatic updates work?** The installed Windows build checks the latest GitHub release shortly after launch and every 6 hours, downloads the installer when a newer version exists, verifies its SHA-256 and restarts into the new version automatically. You can also trigger it from **Settings → Updates → Check for updates** or the tray menu. The update banner never returns for a release once that version is installed; if an install fails, the app records the failure, cools down and stops automatic retries after three attempts while keeping manual retry available.

**Does the app use the internet?** Chat content never leaves your PC. The updater contacts GitHub Releases for version metadata and downloads the installer when a new version is available; no chat data is sent. World Monitor contacts public feeds only while its window is open, and the phone-control server listens on your LAN only when you enable it. The TaskOrbit workspace uses the network only for features you configure.

**Where is the Android app?** The Android experience is the installable TaskOrbit Control PWA served by the desktop app (see [Phone control on Android](#phone-control-on-android-pwa)). There is no separate native Android project in this repository.

**Can I use the phone control from outside my home?** It is designed for the same local network and binds to your LAN address. Do not expose the port to the public internet; if you need remote access, use a VPN.

**How do I back up my data?** Copy `%APPDATA%\messenger-self-chat`. For TaskOrbit credentials, use **Credential Vault → Export…** with a strong passphrase and store the backup safely; the passphrase cannot be recovered.

**Why is the World Monitor not in the menu?** It is intentionally a focus/experience workspace; the source is public, so hiding it is not a security boundary. See [World Monitor](#world-monitor) for what it does and its network behavior.

## License

[MIT](LICENSE) © An Nguyen ([@Annguyen0410](https://github.com/Annguyen0410)).
