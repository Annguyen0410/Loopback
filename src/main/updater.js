'use strict';

/**
 * Automatic updates for the installed Windows build.
 *
 * Loopback has no runtime update dependency: it asks GitHub for the latest
 * release, downloads the NSIS installer over HTTPS, checks its SHA-256 against
 * the digest published by GitHub, then hands the actual replacement to the
 * installer itself. The NSIS package already knows how to upgrade the
 * existing installation in place (same app id, same install folder), so the
 * old version's files, shortcuts and uninstall entry are replaced instead of
 * being installed side by side.
 *
 * Two details keep the update prompt from looping:
 *   1. The decision is always based on `app.getVersion()` vs the release tag.
 *      Once the new version starts, it is no longer older than the release and
 *      the prompt never appears again for that release.
 *   2. If an install attempt fails and the old version comes back up, the
 *      failure is recorded in `updates/state.json`. Automatic retries cool
 *      down and stop after a few attempts; a manual check still works.
 *
 * Everything here is plain Node (fetch, spawn, fs) with the side-effectful
 * pieces injectable, so the whole flow can be unit-tested without Electron.
 */

const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

const REPO_URL = 'https://github.com/Annguyen0410/Loopback';
const RELEASES_API = 'https://api.github.com/repos/Annguyen0410/Loopback/releases/latest';
const RELEASE_TAG_PREFIX = 'desktop-v';
const MAX_INSTALLER_BYTES = 400 * 1024 * 1024;
const DOWNLOAD_HOSTS = new Set([
  'api.github.com',
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com'
]);

function parseVersion(input) {
  if (typeof input !== 'string') return null;
  const text = input.trim();
  const match = /^(?:desktop-v|v)?(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/.exec(text);
  if (!match) return null;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (![major, minor, patch].every(Number.isSafeInteger)) return null;
  return { major, minor, patch, text: `${major}.${minor}.${patch}` };
}

function compareVersions(a, b) {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) throw new Error('Invalid version');
  if (left.major !== right.major) return left.major < right.major ? -1 : 1;
  if (left.minor !== right.minor) return left.minor < right.minor ? -1 : 1;
  if (left.patch !== right.patch) return left.patch < right.patch ? -1 : 1;
  return 0;
}

function isNewerVersion(latest, current) {
  const left = parseVersion(latest);
  const right = parseVersion(current);
  if (!left || !right) return false;
  return compareVersions(left.text, right.text) > 0;
}

function isAllowedDownloadUrl(raw) {
  let url;
  try { url = new URL(raw); } catch { return false; }
  if (url.protocol !== 'https:') return false;
  const host = url.hostname.toLowerCase();
  return DOWNLOAD_HOSTS.has(host) || host.endsWith('.githubusercontent.com');
}

/**
 * Validate the GitHub release payload and turn it into what the updater
 * needs. Returns `{ updateAvailable: false }` when the release is not newer
 * than the running build; throws when a newer release is malformed, because
 * guessing about a missing asset or checksum is not safe.
 */
function releaseInfo(release, currentVersion) {
  if (!release || typeof release !== 'object') throw new Error('Invalid release metadata');
  if (release.draft || release.prerelease) throw new Error('The latest release is a draft or prerelease');
  const version = parseVersion(release.tag_name);
  if (!version) throw new Error(`Unsupported release tag: ${String(release.tag_name || '')}`);
  const current = parseVersion(currentVersion);
  if (!current) throw new Error(`Unsupported installed version: ${String(currentVersion || '')}`);
  if (compareVersions(version.text, current.text) <= 0) {
    return { updateAvailable: false, latestVersion: version.text };
  }

  const expectedName = `Loopback-Setup-${version.text}.exe`;
  const assets = Array.isArray(release.assets) ? release.assets : [];
  const asset = assets.find(item => item && item.name === expectedName);
  if (!asset) throw new Error(`Release ${release.tag_name} does not contain ${expectedName}`);
  if (!isAllowedDownloadUrl(asset.browser_download_url)) {
    throw new Error('The release installer URL is not a trusted GitHub HTTPS address');
  }
  if (!/^sha256:[0-9a-f]{64}$/i.test(String(asset.digest || '').trim())) {
    throw new Error('The release is missing the installer SHA-256 checksum');
  }
  const size = Number(asset.size);
  if (!Number.isFinite(size) || size <= 0 || size > MAX_INSTALLER_BYTES) {
    throw new Error('The release installer size is invalid');
  }
  return {
    updateAvailable: true,
    latestVersion: version.text,
    tag: release.tag_name,
    releaseUrl: typeof release.html_url === 'string' && release.html_url.startsWith('https://github.com/')
      ? release.html_url
      : `${REPO_URL}/releases/tag/${release.tag_name}`,
    assetName: expectedName,
    assetUrl: asset.browser_download_url,
    size,
    sha256: String(asset.digest).trim().slice('sha256:'.length).toLowerCase()
  };
}

async function checkForUpdate({ currentVersion, fetchImpl, apiUrl = RELEASES_API, timeoutMs = 15000 }) {
  const fetcher = fetchImpl || globalThis.fetch;
  if (typeof fetcher !== 'function') throw new Error('No network client available');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (timer.unref) timer.unref();
  try {
    const response = await fetcher(apiUrl, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `Loopback-Updater/${parseVersion(currentVersion)?.text || 'unknown'}`,
        'Cache-Control': 'no-cache'
      },
      redirect: 'follow',
      signal: controller.signal
    });
    if (!response || !response.ok) {
      const status = response && Number(response.status);
      throw new Error(status ? `GitHub returned HTTP ${status}` : 'Update server did not respond');
    }
    const release = await response.json();
    const info = releaseInfo(release, currentVersion);
    const current = parseVersion(currentVersion).text;
    if (!info.updateAvailable) {
      return { updateAvailable: false, currentVersion: current, latestVersion: info.latestVersion };
    }
    return { updateAvailable: true, currentVersion: current, ...info };
  } catch (err) {
    if (err && err.name === 'AbortError') throw new Error('Update check timed out');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function sha256File(file) {
  const hash = crypto.createHash('sha256');
  await new Promise((resolve, reject) => {
    const stream = fs.createReadStream(file);
    stream.on('data', chunk => hash.update(chunk));
    stream.on('end', resolve);
    stream.on('error', reject);
  });
  return hash.digest('hex');
}

function abortError() {
  const err = new Error('Update download timed out');
  err.name = 'AbortError';
  return err;
}

/**
 * Stream an installer to `dest`, reporting progress and refusing to leave a
 * file behind unless its size and SHA-256 match what the release declared.
 */
async function downloadAndVerify({
  url,
  dest,
  expectedSha256,
  size,
  fetchImpl,
  onProgress,
  timeoutMs = 15 * 60 * 1000,
  maxBytes = MAX_INSTALLER_BYTES
}) {
  if (typeof dest !== 'string' || !dest) throw new Error('A destination path is required');
  if (!isAllowedDownloadUrl(url)) throw new Error('Refusing to download the installer from an untrusted address');
  if (!/^[0-9a-f]{64}$/i.test(String(expectedSha256 || ''))) throw new Error('A SHA-256 checksum is required');
  const fetcher = fetchImpl || globalThis.fetch;
  if (typeof fetcher !== 'function') throw new Error('No network client available');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (timer.unref) timer.unref();
  const part = `${dest}.part`;
  let handle = null;
  try {
    await fsp.mkdir(path.dirname(dest), { recursive: true });
    await fsp.rm(part, { force: true }).catch(() => {});
    const response = await fetcher(url, {
      headers: { 'User-Agent': 'Loopback-Updater', 'Cache-Control': 'no-cache' },
      redirect: 'follow',
      signal: controller.signal
    });
    if (!response || !response.ok) {
      const status = response && Number(response.status);
      throw new Error(status ? `Download failed with HTTP ${status}` : 'Update server did not respond');
    }
    if (response.url && !isAllowedDownloadUrl(response.url)) {
      throw new Error('The installer redirect left GitHub');
    }
    const declared = Number(size) || 0;
    if (declared > 0 && declared > maxBytes) throw new Error('Installer is too large');
    const headerLength = Number(response.headers && response.headers.get ? response.headers.get('content-length') : 0);
    if (Number.isFinite(headerLength) && headerLength > maxBytes) throw new Error('Installer is too large');
    if (!response.body) throw new Error('The download returned no data');

    handle = await fsp.open(part, 'w');
    const hash = crypto.createHash('sha256');
    let received = 0;
    const consume = async chunk => {
      if (controller.signal.aborted) throw abortError();
      const buffer = Buffer.from(chunk);
      received += buffer.length;
      if (received > maxBytes || (declared > 0 && received > declared)) {
        throw new Error('Installer is larger than expected');
      }
      hash.update(buffer);
      await handle.write(buffer);
      if (typeof onProgress === 'function') {
        const total = declared || received;
        onProgress({
          received,
          total,
          percent: declared > 0 ? Math.min(100, Math.floor((received / declared) * 100)) : 0
        });
      }
    };
    if (typeof response.body.getReader === 'function') {
      const reader = response.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        await consume(value);
      }
    } else {
      for await (const chunk of response.body) await consume(chunk);
    }
    await handle.close();
    handle = null;
    if (controller.signal.aborted) throw abortError();
    if (declared > 0 && received !== declared) {
      throw new Error(`Download size mismatch (expected ${declared} bytes, got ${received})`);
    }
    const digest = hash.digest('hex').toLowerCase();
    if (digest !== String(expectedSha256).toLowerCase()) {
      throw new Error('The downloaded installer failed checksum verification');
    }
    await fsp.rm(dest, { force: true }).catch(() => {});
    await fsp.rename(part, dest);
    return { path: dest, bytes: received, sha256: digest };
  } catch (err) {
    if (handle) { try { await handle.close(); } catch {} }
    await fsp.rm(part, { force: true }).catch(() => {});
    if (err && err.name === 'AbortError') throw abortError();
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function psQuote(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

/**
 * The helper script that runs after Loopback exits: it waits for every
 * Loopback process to finish, runs the NSIS installer silently (in-place
 * upgrade), removes old installers and caches, then starts the newly
 * installed app again.
 */
/**
 * The tiny launcher that starts the install helper through `Start-Process`
 * and exits immediately. A Windows process spawned directly with
 * `detached: true` runs with no console attached, and Windows PowerShell 5.1
 * exits without executing in that mode. A normal hidden launcher that hands
 * the helper to `Start-Process` succeeds, and the helper is orphaned into its
 * own process before Loopback quits, so it survives the app exit.
 */
function buildLauncherCommand({ shellPath, scriptPath }) {
  if (!shellPath || !scriptPath) throw new Error('Launcher needs both the shell and the helper script path');
  const args = [
    '-NoProfile',
    '-NonInteractive',
    '-ExecutionPolicy',
    'Bypass',
    '-WindowStyle',
    'Hidden',
    '-File',
    scriptPath
  ];
  const argString = args.map(value => {
    const text = String(value);
    return /[\s"]/.test(text) ? `"${text.replace(/"/g, '\\"')}"` : text;
  }).join(' ');
  return `try { Start-Process -FilePath ${psQuote(shellPath)} -ArgumentList ${psQuote(argString)} -WindowStyle Hidden -ErrorAction Stop } catch { exit 1 }`;
}

function buildInstallScript({
  installerPath,
  appExePath,
  cacheInstallerPath = '',
  logPath = '',
  relaunchArgs = [],
  processName = ''
}) {
  const name = processName || path.basename(appExePath, path.extname(appExePath)) || 'Loopback';
  const args = Array.isArray(relaunchArgs) ? relaunchArgs.filter(item => typeof item === 'string') : [];
  const argsLiteral = args.length ? `@(${args.map(psQuote).join(', ')})` : '@()';
  const lines = [
    "$ErrorActionPreference = 'SilentlyContinue'",
    `$installer = ${psQuote(installerPath)}`,
    `$appExe = ${psQuote(appExePath)}`,
    `$cacheInstaller = ${psQuote(cacheInstallerPath)}`,
    `$logFile = ${psQuote(logPath)}`,
    `$processName = ${psQuote(name)}`,
    `$relaunchArgs = ${argsLiteral}`,
    'function Write-UpdateLog([string]$message) {',
    '  if (-not $logFile) { return }',
    '  try { Add-Content -LiteralPath $logFile -Value ((Get-Date).ToString("o") + " " + $message) -Encoding UTF8 } catch {}',
    '}',
    'try {',
    '  Write-UpdateLog "waiting for old Loopback process to exit"',
    '  $exited = $false',
    '  for ($i = 0; $i -lt 240; $i++) {',
    '    $running = @(Get-Process -Name $processName -ErrorAction SilentlyContinue)',
    '    if ($running.Count -eq 0) { $exited = $true; break }',
    '    Start-Sleep -Milliseconds 250',
    '  }',
    '  if (-not $exited) {',
    '    Write-UpdateLog "old process did not exit in time; stopping it"',
    '    Get-Process -Name $processName -ErrorAction SilentlyContinue | Stop-Process -Force',
    '    Start-Sleep -Milliseconds 500',
    '  }',
    '  Write-UpdateLog "running installer"',
    '  $installerProcess = Start-Process -FilePath $installer -ArgumentList "/S" -PassThru -Wait',
    '  Write-UpdateLog ("installer exit code " + $installerProcess.ExitCode)',
    '} catch {',
    '  Write-UpdateLog ("installer error: " + $_.Exception.Message)',
    '}',
    'Start-Sleep -Milliseconds 700',
    '$updatesDir = Split-Path -Parent $installer',
    'Get-ChildItem -LiteralPath $updatesDir -Filter "Loopback-Setup-*" -ErrorAction SilentlyContinue | ForEach-Object {',
    '  if ($_.FullName -ne $installer) { Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue }',
    '}',
    'if ($installer -and (Test-Path -LiteralPath $installer)) { Remove-Item -LiteralPath $installer -Force -ErrorAction SilentlyContinue }',
    'Get-ChildItem -LiteralPath $updatesDir -Filter "install-*.ps1" -ErrorAction SilentlyContinue | ForEach-Object {',
    '  if ($_.FullName -ne $PSCommandPath) { Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue }',
    '}',
    'if ($cacheInstaller) {',
    '  $cacheDir = Split-Path -Parent $cacheInstaller',
    '  if ($cacheDir -and (Split-Path -Leaf $cacheDir) -eq "messenger-self-chat-updater") {',
    '    if (Test-Path -LiteralPath $cacheInstaller) { Remove-Item -LiteralPath $cacheInstaller -Force -ErrorAction SilentlyContinue }',
    '    Get-ChildItem -LiteralPath $cacheDir -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue',
    '    Remove-Item -LiteralPath $cacheDir -Recurse -Force -ErrorAction SilentlyContinue',
    '  }',
    '}',
    'if (Test-Path -LiteralPath $appExe) {',
    '  try {',
    '    $item = Get-Item -LiteralPath $appExe',
    '    Write-UpdateLog ("starting " + $appExe + " version " + $item.VersionInfo.ProductVersion)',
    '  } catch {}',
    '  try {',
    '    if ($relaunchArgs.Count -gt 0) { Start-Process -FilePath $appExe -ArgumentList $relaunchArgs }',
    '    else { Start-Process -FilePath $appExe }',
    '  } catch { Write-UpdateLog ("could not start app: " + $_.Exception.Message) }',
    '} else {',
    '  Write-UpdateLog "installed executable not found after update"',
    '}',
    'Start-Sleep -Milliseconds 300',
    'if ($PSCommandPath -and (Test-Path -LiteralPath $PSCommandPath)) { Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue }'
  ];
  return lines.join('\r\n') + '\r\n';
}

class AutoUpdater {
  constructor(options = {}) {
    this.currentVersion = parseVersion(options.currentVersion)?.text || String(options.currentVersion || '0.0.0');
    this.enabled = options.enabled !== false;
    this.updatesDir = options.updatesDir;
    this.stateFile = path.join(this.updatesDir, 'state.json');
    this.exePath = options.exePath || process.execPath;
    this.cacheInstallerPath = options.cacheInstallerPath
      || path.join(process.env.LOCALAPPDATA || path.join(require('node:os').homedir(), 'AppData', 'Local'),
        'messenger-self-chat-updater', 'installer.exe');
    this.apiUrl = options.apiUrl || RELEASES_API;
    this.fetchImpl = options.fetchImpl || ((...args) => globalThis.fetch(...args));
    this.spawnImpl = options.spawnImpl || spawn;
    this.onStatus = typeof options.onStatus === 'function' ? options.onStatus : () => {};
    this.onQuit = typeof options.onQuit === 'function' ? options.onQuit : () => {};
    this.logger = typeof options.logger === 'function' ? options.logger : () => {};
    this.restartArgs = Array.isArray(options.restartArgs) ? options.restartArgs : [];
    this.now = typeof options.now === 'function' ? options.now : () => Date.now();
    this.startupDelayMs = options.startupDelayMs ?? 5000;
    this.checkIntervalMs = options.checkIntervalMs ?? 6 * 60 * 60 * 1000;
    this.autoInstallDelayMs = options.autoInstallDelayMs ?? 12000;
    this.postponeMs = options.postponeMs ?? 2 * 60 * 60 * 1000;
    this.retryCooldownMs = options.retryCooldownMs ?? 30 * 60 * 1000;
    this.maxFailedAttempts = options.maxFailedAttempts ?? 3;
    this.checkTimeoutMs = options.checkTimeoutMs ?? 15000;
    this.downloadTimeoutMs = options.downloadTimeoutMs ?? 15 * 60 * 1000;
    this.launcherWaitMs = options.launcherWaitMs ?? 5000;

    this.status = {
      state: this.enabled ? 'idle' : 'disabled',
      currentVersion: this.currentVersion,
      latestVersion: null,
      releaseUrl: null,
      percent: 0,
      received: 0,
      total: 0,
      message: this.enabled ? '' : 'Automatic updates are available in the installed Windows app.',
      autoInstallAt: null,
      checkedAt: null
    };
    this.persisted = this.emptyPersisted();
    this.installInfo = null;
    this.installerFile = null;
    this.busy = false;
    this.started = false;
    this.disposed = false;
    this.startupTimer = null;
    this.intervalTimer = null;
    this.autoInstallTimer = null;
    this.postponeTimer = null;
    this.retryTimer = null;
  }

  emptyPersisted() {
    return {
      lastCheckAt: 0,
      postponedVersion: null,
      postponedUntil: 0,
      installingVersion: null,
      lastAttempt: null,
      failures: {}
    };
  }

  getStatus() {
    return { ...this.status };
  }

  emitStatus() {
    try { this.onStatus(this.getStatus()); } catch (err) { this.logger('status listener failed:', err); }
  }

  setStatus(patch) {
    this.status = { ...this.status, ...patch, currentVersion: this.currentVersion };
    this.emitStatus();
  }

  loadPersisted() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.stateFile, 'utf8'));
      if (!raw || typeof raw !== 'object') return;
      const next = this.emptyPersisted();
      next.lastCheckAt = Number.isFinite(raw.lastCheckAt) ? raw.lastCheckAt : 0;
      next.postponedVersion = parseVersion(raw.postponedVersion)?.text || null;
      next.postponedUntil = Number.isFinite(raw.postponedUntil) ? raw.postponedUntil : 0;
      next.installingVersion = parseVersion(raw.installingVersion)?.text || null;
      if (raw.lastAttempt && parseVersion(raw.lastAttempt.version) && Number.isFinite(raw.lastAttempt.at)) {
        next.lastAttempt = { version: parseVersion(raw.lastAttempt.version).text, at: raw.lastAttempt.at };
      }
      if (raw.failures && typeof raw.failures === 'object') {
        for (const [version, entry] of Object.entries(raw.failures)) {
          const parsed = parseVersion(version);
          if (!parsed || !entry || !Number.isFinite(entry.count) || entry.count < 0) continue;
          next.failures[parsed.text] = { count: Math.floor(entry.count), lastAt: Number.isFinite(entry.lastAt) ? entry.lastAt : 0 };
        }
      }
      this.persisted = next;
    } catch {
      this.persisted = this.emptyPersisted();
    }
  }

  savePersisted() {
    try {
      fs.mkdirSync(this.updatesDir, { recursive: true });
      const tmp = `${this.stateFile}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.persisted, null, 2), 'utf8');
      fs.renameSync(tmp, this.stateFile);
    } catch (err) {
      this.logger('could not save updater state:', err && err.message);
    }
  }

  clearTimers() {
    for (const key of ['autoInstallTimer', 'postponeTimer', 'retryTimer', 'startupTimer', 'intervalTimer']) {
      if (this[key]) {
        clearTimeout(this[key]);
        clearInterval(this[key]);
        this[key] = null;
      }
    }
  }

  dispose() {
    this.disposed = true;
    this.clearTimers();
  }

  cleanupFiles({ keepInstaller = null } = {}) {
    try { fs.mkdirSync(this.updatesDir, { recursive: true }); } catch { return; }
    const keep = keepInstaller ? path.resolve(keepInstaller) : null;
    try {
      for (const name of fs.readdirSync(this.updatesDir)) {
        const full = path.resolve(this.updatesDir, name);
        if (keep && full === keep) continue;
        if (/^(Loopback-Setup-.*\.(exe|part)|.*\.exe\.part|install-.*\.ps1)$/i.test(name)) {
          try { fs.rmSync(full, { recursive: true, force: true }); } catch {}
        }
      }
    } catch {}
    // NSIS stores a copy of the installer it ran; it is only useful to the
    // installer itself, not to the uninstaller, and 100+ MB of stale copies
    // should not pile up between versions.
    try {
      if (this.cacheInstallerPath && fs.existsSync(this.cacheInstallerPath)) {
        fs.rmSync(this.cacheInstallerPath, { force: true });
        const cacheDir = path.dirname(this.cacheInstallerPath);
        if (path.basename(cacheDir) === 'messenger-self-chat-updater') {
          try {
            if (!fs.readdirSync(cacheDir).length) fs.rmdirSync(cacheDir);
          } catch {}
        }
      }
    } catch {}
  }

  clearPersistedForCurrent() {
    let changed = false;
    for (const version of Object.keys(this.persisted.failures)) {
      const parsed = parseVersion(version);
      if (!parsed || compareVersions(parsed.text, this.currentVersion) <= 0) {
        delete this.persisted.failures[version];
        changed = true;
      }
    }
    if (this.persisted.installingVersion) {
      const parsed = parseVersion(this.persisted.installingVersion);
      if (!parsed || compareVersions(parsed.text, this.currentVersion) <= 0) {
        this.persisted.installingVersion = null;
        changed = true;
      }
    }
    if (this.persisted.postponedVersion) {
      const parsed = parseVersion(this.persisted.postponedVersion);
      if (!parsed || compareVersions(parsed.text, this.currentVersion) <= 0) {
        this.persisted.postponedVersion = null;
        this.persisted.postponedUntil = 0;
        changed = true;
      }
    }
    if (this.persisted.lastAttempt) {
      const parsed = parseVersion(this.persisted.lastAttempt.version);
      if (!parsed || compareVersions(parsed.text, this.currentVersion) <= 0) {
        this.persisted.lastAttempt = null;
        changed = true;
      }
    }
    if (changed) this.savePersisted();
  }

  handlePendingInstallOnStartup() {
    const attempted = this.persisted.installingVersion;
    if (!attempted) {
      this.clearPersistedForCurrent();
      return;
    }
    const target = parseVersion(attempted);
    if (!target) {
      this.persisted.installingVersion = null;
      this.savePersisted();
      return;
    }
    if (compareVersions(this.currentVersion, target.text) >= 0) {
      // The update finished: the new version is running. Forget the attempt
      // and remove anything the previous version left behind.
      this.persisted.installingVersion = null;
      this.persisted.lastAttempt = null;
      this.persisted.postponedVersion = null;
      this.persisted.postponedUntil = 0;
      delete this.persisted.failures[target.text];
      this.clearPersistedForCurrent();
      this.savePersisted();
      this.logger(`updated successfully to v${this.currentVersion}`);
      return;
    }
    const now = this.now();
    const entry = this.persisted.failures[target.text] || { count: 0, lastAt: 0 };
    entry.count += 1;
    entry.lastAt = now;
    this.persisted.failures[target.text] = entry;
    this.persisted.installingVersion = null;
    this.savePersisted();
    this.logger(`update to v${target.text} did not complete (attempt ${entry.count})`);
    this.setStatus({
      state: 'error',
      latestVersion: target.text,
      releaseUrl: `${REPO_URL}/releases/tag/${RELEASE_TAG_PREFIX}${target.text}`,
      message: entry.count >= this.maxFailedAttempts
        ? `Automatic update to Loopback v${target.text} failed ${entry.count} times. Use “Check for updates” in Settings to try again.`
        : `The last update to Loopback v${target.text} did not finish. It will retry automatically.`,
      autoInstallAt: null,
      checkedAt: now
    });
    if (entry.count < this.maxFailedAttempts) {
      const wait = Math.max(1000, this.retryCooldownMs);
      this.scheduleRetry(wait);
    }
  }

  scheduleRetry(delayMs) {
    if (this.retryTimer) { clearTimeout(this.retryTimer); this.retryTimer = null; }
    if (this.disposed) return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.disposed) return;
      this.check({ manual: false }).catch(err => this.logger('retry check failed:', err));
    }, Math.max(1000, delayMs));
    if (this.retryTimer.unref) this.retryTimer.unref();
  }

  start() {
    if (this.started || this.disposed) return;
    this.started = true;
    if (!this.enabled) {
      this.setStatus({ state: 'disabled' });
      return;
    }
    this.loadPersisted();
    this.handlePendingInstallOnStartup();
    this.cleanupFiles();
    this.clearPersistedForCurrent();
    if (this.status.state !== 'error') this.setStatus({ state: 'idle', message: '' });
    this.startupTimer = setTimeout(() => {
      this.startupTimer = null;
      if (this.disposed) return;
      this.check({ manual: false }).catch(err => this.logger('startup check failed:', err));
    }, this.startupDelayMs);
    if (this.startupTimer.unref) this.startupTimer.unref();
    this.intervalTimer = setInterval(() => {
      if (this.disposed || this.busy) return;
      this.check({ manual: false }).catch(err => this.logger('scheduled check failed:', err));
    }, this.checkIntervalMs);
    if (this.intervalTimer.unref) this.intervalTimer.unref();
  }

  installerPathFor(version) {
    return path.join(this.updatesDir, `Loopback-Setup-${version}.exe`);
  }

  async verifyExisting(file, info) {
    try {
      const stat = await fsp.stat(file);
      if (!stat.isFile() || stat.size !== info.size) return false;
      const digest = await sha256File(file);
      return digest.toLowerCase() === info.sha256;
    } catch {
      return false;
    }
  }

  async downloadAndPrepare(info, { postponed = false } = {}) {
    const dest = this.installerPathFor(info.latestVersion);
    try {
      const alreadyValid = await this.verifyExisting(dest, info);
      if (!alreadyValid) {
        if (!postponed) {
          this.setStatus({
            state: 'downloading',
            latestVersion: info.latestVersion,
            releaseUrl: info.releaseUrl,
            percent: 0,
            received: 0,
            total: info.size,
            autoInstallAt: null,
            message: `Downloading Loopback v${info.latestVersion}…`,
            checkedAt: this.now()
          });
        } else {
          this.setStatus({
            state: 'postponed',
            latestVersion: info.latestVersion,
            releaseUrl: info.releaseUrl,
            percent: 0,
            received: 0,
            total: info.size,
            autoInstallAt: null,
            message: `Update v${info.latestVersion} will install automatically later.`,
            checkedAt: this.now()
          });
        }
        let lastBroadcast = 0;
        try {
          await downloadAndVerify({
            url: info.assetUrl,
            dest,
            expectedSha256: info.sha256,
            size: info.size,
            fetchImpl: this.fetchImpl,
            timeoutMs: this.downloadTimeoutMs,
            onProgress: progress => {
              if (postponed) return;
              const now = Date.now();
              if (progress.percent >= 100 || now - lastBroadcast >= 180) {
                lastBroadcast = now;
                this.setStatus({
                  state: progress.percent >= 100 ? 'verifying' : 'downloading',
                  latestVersion: info.latestVersion,
                  releaseUrl: info.releaseUrl,
                  percent: progress.percent,
                  received: progress.received,
                  total: progress.total || info.size,
                  message: progress.percent >= 100
                    ? `Verifying Loopback v${info.latestVersion}…`
                    : `Downloading Loopback v${info.latestVersion}…`
                });
              }
            }
          });
        } catch (err) {
          err.updatePhase = 'download';
          throw err;
        }
      }
      this.cleanupFiles({ keepInstaller: dest });
      this.installInfo = info;
      this.installerFile = dest;
      const now = this.now();
      this.persisted.lastCheckAt = now;
      // A postpone pressed while the download was running still wins.
      const resumeAt = this.persisted.postponedVersion === info.latestVersion && this.persisted.postponedUntil > now
        ? this.persisted.postponedUntil
        : 0;
      if (postponed || resumeAt) {
        this.setPostponed(info, resumeAt || now + this.postponeMs);
        return;
      }
      this.persisted.postponedVersion = null;
      this.persisted.postponedUntil = 0;
      this.savePersisted();
      this.setReady(info);
    } catch (err) {
      if (!err.updatePhase) err.updatePhase = 'download';
      throw err;
    }
  }

  setReady(info) {
    if (this.autoInstallTimer) { clearTimeout(this.autoInstallTimer); this.autoInstallTimer = null; }
    if (this.postponeTimer) { clearTimeout(this.postponeTimer); this.postponeTimer = null; }
    const now = this.now();
    const autoInstallAt = now + this.autoInstallDelayMs;
    this.persisted.postponedVersion = null;
    this.persisted.postponedUntil = 0;
    this.savePersisted();
    this.setStatus({
      state: 'ready',
      latestVersion: info.latestVersion,
      releaseUrl: info.releaseUrl,
      percent: 100,
      received: info.size,
      total: info.size,
      autoInstallAt,
      message: `Loopback v${info.latestVersion} is ready to install.`,
      checkedAt: now
    });
    this.autoInstallTimer = setTimeout(() => {
      this.autoInstallTimer = null;
      if (this.disposed) return;
      this.installNow({ automatic: true }).catch(err => this.logger('automatic install failed:', err));
    }, this.autoInstallDelayMs);
    if (this.autoInstallTimer.unref) this.autoInstallTimer.unref();
  }

  setPostponed(info, resumeAt) {
    if (this.autoInstallTimer) { clearTimeout(this.autoInstallTimer); this.autoInstallTimer = null; }
    if (this.postponeTimer) { clearTimeout(this.postponeTimer); this.postponeTimer = null; }
    this.installInfo = info;
    this.installerFile = this.installerPathFor(info.latestVersion);
    const now = this.now();
    this.persisted.postponedVersion = info.latestVersion;
    this.persisted.postponedUntil = Math.max(resumeAt, now + 1000);
    this.savePersisted();
    this.setStatus({
      state: 'postponed',
      latestVersion: info.latestVersion,
      releaseUrl: info.releaseUrl,
      percent: 100,
      received: info.size,
      total: info.size,
      autoInstallAt: this.persisted.postponedUntil,
      message: `Update v${info.latestVersion} will install automatically later.`,
      checkedAt: now
    });
    const delay = Math.max(1000, this.persisted.postponedUntil - now);
    this.postponeTimer = setTimeout(() => {
      this.postponeTimer = null;
      if (this.disposed) return;
      this.persisted.postponedVersion = null;
      this.persisted.postponedUntil = 0;
      this.savePersisted();
      const pending = this.installInfo;
      if (pending && this.installerFile) this.installNow({ automatic: true }).catch(err => this.logger('postponed install failed:', err));
      else this.check({ manual: false }).catch(err => this.logger('postponed check failed:', err));
    }, delay);
    if (this.postponeTimer.unref) this.postponeTimer.unref();
  }

  async check({ manual = false, retry = false } = {}) {
    if (!this.enabled) {
      this.setStatus({ state: 'disabled' });
      return this.getStatus();
    }
    if (this.busy || this.status.state === 'installing') return this.getStatus();
    this.busy = true;
    const wasManual = !!manual;
    if (wasManual) {
      this.setStatus({
        state: 'checking',
        message: 'Checking for updates…',
        autoInstallAt: null,
        percent: 0,
        received: 0,
        total: 0,
        latestVersion: null,
        releaseUrl: null
      });
    }
    try {
      const result = await checkForUpdate({
        currentVersion: this.currentVersion,
        fetchImpl: this.fetchImpl,
        apiUrl: this.apiUrl,
        timeoutMs: this.checkTimeoutMs
      });
      const now = this.now();
      this.persisted.lastCheckAt = now;
      this.savePersisted();
      if (!result.updateAvailable) {
        this.clearPersistedForCurrent();
        this.cleanupFiles();
        if (wasManual) {
          this.setStatus({
            state: 'up-to-date',
            latestVersion: result.latestVersion || this.currentVersion,
            message: `You’re running the latest version (v${this.currentVersion}).`,
            autoInstallAt: null,
            percent: 0,
            received: 0,
            total: 0,
            releaseUrl: null,
            checkedAt: now
          });
        } else if (this.status.state !== 'ready' && this.status.state !== 'installing') {
          this.setStatus({
            state: 'idle',
            latestVersion: result.latestVersion || null,
            message: '',
            autoInstallAt: null,
            percent: 0,
            received: 0,
            total: 0,
            releaseUrl: null,
            checkedAt: now
          });
        }
        return this.getStatus();
      }

      const info = result;
      let failure = this.persisted.failures[info.latestVersion];
      if (wasManual || retry) {
        if (failure) {
          delete this.persisted.failures[info.latestVersion];
          failure = null;
        }
        this.persisted.postponedVersion = null;
        this.persisted.postponedUntil = 0;
        this.savePersisted();
      }
      if (!wasManual && failure) {
        if (failure.count >= this.maxFailedAttempts) {
          this.setStatus({
            state: 'error',
            latestVersion: info.latestVersion,
            releaseUrl: info.releaseUrl,
            message: `Automatic update to Loopback v${info.latestVersion} failed ${failure.count} times. Use “Check for updates” in Settings to try again.`,
            autoInstallAt: null,
            checkedAt: now
          });
          return this.getStatus();
        }
        if (failure.lastAt && now - failure.lastAt < this.retryCooldownMs) {
          this.setStatus({
            state: 'error',
            latestVersion: info.latestVersion,
            releaseUrl: info.releaseUrl,
            message: `The last update to Loopback v${info.latestVersion} did not finish. It will retry automatically.`,
            autoInstallAt: null,
            checkedAt: now
          });
          this.scheduleRetry(failure.lastAt + this.retryCooldownMs - now);
          return this.getStatus();
        }
      }

      const postponedActive = !wasManual
        && this.persisted.postponedVersion === info.latestVersion
        && this.persisted.postponedUntil > now;
      this.installInfo = info;
      await this.downloadAndPrepare(info, { postponed: postponedActive });
      return this.getStatus();
    } catch (err) {
      const message = (err && err.message) || String(err);
      this.logger('check failed:', message);
      const now = this.now();
      if (err && err.updatePhase === 'download') {
        this.setStatus({
          state: 'error',
          latestVersion: this.status.latestVersion || null,
          releaseUrl: this.status.releaseUrl || null,
          autoInstallAt: null,
          message: `Couldn’t download the update: ${message}`,
          checkedAt: now
        });
      } else if (wasManual) {
        this.setStatus({
          state: 'error',
          latestVersion: this.status.latestVersion || null,
          releaseUrl: this.status.releaseUrl || null,
          autoInstallAt: null,
          message: `Couldn’t check for updates: ${message}`,
          checkedAt: now
        });
      }
      return this.getStatus();
    } finally {
      this.busy = false;
    }
  }

  postpone() {
    if (!this.enabled) return this.getStatus();
    const info = this.installInfo || (this.status.latestVersion ? { latestVersion: this.status.latestVersion, releaseUrl: this.status.releaseUrl, size: this.status.total || 0 } : null);
    if (!info) return this.getStatus();
    if (this.status.state === 'ready' && this.installerFile) {
      this.setPostponed(info, this.now() + this.postponeMs);
      return this.getStatus();
    }
    const until = this.now() + this.postponeMs;
    this.persisted.postponedVersion = info.latestVersion;
    this.persisted.postponedUntil = until;
    this.savePersisted();
    if (this.autoInstallTimer) { clearTimeout(this.autoInstallTimer); this.autoInstallTimer = null; }
    if (this.status.state !== 'downloading' && this.status.state !== 'verifying' && this.status.state !== 'installing') {
      this.setStatus({
        state: 'postponed',
        latestVersion: info.latestVersion,
        releaseUrl: info.releaseUrl || null,
        autoInstallAt: until,
        message: `Update v${info.latestVersion} will install automatically later.`
      });
    }
    return this.getStatus();
  }

  async installNow({ automatic = false } = {}) {
    if (!this.enabled) return { ok: false, error: 'Updates are unavailable.' };
    if (this.status.state === 'installing') return { ok: true, installing: true, version: this.status.latestVersion };
    if (this.busy) return { ok: false, error: 'An update check is still running.' };
    const info = this.installInfo;
    const file = this.installerFile;
    if (!info || !file) return { ok: false, error: 'No update is ready to install.' };
    const valid = await this.verifyExisting(file, info);
    if (!valid) {
      this.installInfo = null;
      this.installerFile = null;
      this.setStatus({
        state: 'error',
        latestVersion: info.latestVersion,
        releaseUrl: info.releaseUrl,
        autoInstallAt: null,
        message: 'The downloaded update is no longer valid. Check for updates again.'
      });
      return { ok: false, error: 'The downloaded update is no longer valid.' };
    }
    if (this.autoInstallTimer) { clearTimeout(this.autoInstallTimer); this.autoInstallTimer = null; }
    if (this.postponeTimer) { clearTimeout(this.postponeTimer); this.postponeTimer = null; }
    if (this.retryTimer) { clearTimeout(this.retryTimer); this.retryTimer = null; }
    const now = this.now();
    if (!automatic) delete this.persisted.failures[info.latestVersion];
    this.persisted.installingVersion = info.latestVersion;
    this.persisted.lastAttempt = { version: info.latestVersion, at: now };
    this.persisted.postponedVersion = null;
    this.persisted.postponedUntil = 0;
    this.savePersisted();

    const scriptPath = path.join(this.updatesDir, `install-${info.latestVersion}.ps1`);
    const logPath = path.join(this.updatesDir, 'update.log');
    const script = buildInstallScript({
      installerPath: file,
      appExePath: this.exePath,
      cacheInstallerPath: this.cacheInstallerPath,
      logPath,
      relaunchArgs: this.restartArgs
    });
    try {
      await fsp.mkdir(this.updatesDir, { recursive: true });
      // Windows PowerShell 5.1 needs the BOM to read UTF-8 paths reliably.
      await fsp.writeFile(scriptPath, `\uFEFF${script}`, 'utf8');
    } catch (err) {
      this.persisted.installingVersion = null;
      this.persisted.lastAttempt = null;
      this.savePersisted();
      const message = `Couldn’t prepare the installer: ${(err && err.message) || err}`;
      this.setStatus({ state: 'error', latestVersion: info.latestVersion, message, autoInstallAt: null });
      return { ok: false, error: message };
    }

    this.setStatus({
      state: 'installing',
      latestVersion: info.latestVersion,
      releaseUrl: info.releaseUrl,
      percent: 100,
      received: info.size,
      total: info.size,
      autoInstallAt: null,
      message: `Installing Loopback v${info.latestVersion}…`
    });
    const shell = process.env.SystemRoot
      ? path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
      : 'powershell.exe';
    let launcherError = null;
    try {
      const launcherCommand = buildLauncherCommand({ shellPath: shell, scriptPath });
      const child = this.spawnImpl(
        shell,
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-Command', launcherCommand],
        { stdio: 'ignore', windowsHide: true }
      );
      if (child && typeof child.unref === 'function') child.unref();
      const result = await new Promise(resolve => {
        let settled = false;
        const finish = value => {
          if (settled) return;
          settled = true;
          if (timer) clearTimeout(timer);
          resolve(value);
        };
        let timer = null;
        try {
          if (child && typeof child.once === 'function') {
            child.once('exit', code => finish({ ok: code === 0, code }));
            child.once('error', err => finish({ ok: false, error: err }));
          } else {
            finish({ ok: true });
          }
          timer = setTimeout(() => finish({ ok: false, error: new Error('The update launcher did not finish in time') }), this.launcherWaitMs);
          if (timer.unref) timer.unref();
        } catch (err) {
          finish({ ok: false, error: err });
        }
      });
      if (!result.ok) {
        const err = result.error || new Error(`The update launcher exited with code ${result.code}`);
        launcherError = err;
        this.logger('installer launcher failed:', err && err.message);
      }
    } catch (err) {
      launcherError = err;
      this.logger('installer launcher could not start:', err && err.message);
    }
    if (launcherError) {
      this.persisted.installingVersion = null;
      this.persisted.lastAttempt = null;
      this.savePersisted();
      const message = `Couldn’t start the installer: ${(launcherError && launcherError.message) || launcherError}`;
      this.setStatus({ state: 'error', latestVersion: info.latestVersion, message, autoInstallAt: null });
      return { ok: false, error: message };
    }
    this.logger(`restarting to install v${info.latestVersion}`);
    setTimeout(() => {
      try { this.onQuit(); } catch (err) { this.logger('quit callback failed:', err); }
    }, automatic ? 100 : 300);
    return { ok: true, installing: true, version: info.latestVersion };
  }
}

function createUpdater(options = {}) {
  return new AutoUpdater(options);
}

module.exports = {
  RELEASES_API,
  RELEASE_TAG_PREFIX,
  MAX_INSTALLER_BYTES,
  parseVersion,
  compareVersions,
  isNewerVersion,
  isAllowedDownloadUrl,
  releaseInfo,
  checkForUpdate,
  sha256File,
  downloadAndVerify,
  buildLauncherCommand,
  buildInstallScript,
  AutoUpdater,
  createUpdater
};
