'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const fsp = fs.promises;
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const policy = require('../src/main/ipc-policy.js');
const updater = require('../src/main/updater.js');

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function fakeChild() {
  return {
    unref() {},
    once(event, callback) {
      if (event === 'exit') setImmediate(() => callback(0, null));
      return this;
    }
  };
}

function makeRelease(version, payload, overrides = {}) {
  const asset = {
    name: `Loopback-Setup-${version}.exe`,
    browser_download_url: `https://github.com/Annguyen0410/Loopback/releases/download/desktop-v${version}/Loopback-Setup-${version}.exe`,
    size: payload.length,
    digest: `sha256:${sha256(payload)}`,
    ...(overrides.asset || {})
  };
  return {
    tag_name: `desktop-v${version}`,
    draft: false,
    prerelease: false,
    html_url: `https://github.com/Annguyen0410/Loopback/releases/tag/desktop-v${version}`,
    assets: [asset],
    ...overrides.release
  };
}

async function withTempDir(fn) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'loopback-updater-'));
  try { return await fn(dir); }
  finally { await fsp.rm(dir, { recursive: true, force: true }); }
}

function fakeNetwork(release, payload) {
  const calls = { api: 0, asset: 0 };
  const fetchImpl = async (url, opts) => {
    if (url === updater.RELEASES_API) {
      calls.api += 1;
      assert.equal(opts.headers.Accept, 'application/vnd.github+json');
      return new Response(JSON.stringify(release), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (url === release.assets[0].browser_download_url) {
      calls.asset += 1;
      return new Response(payload, { status: 200, headers: { 'content-length': String(payload.length) } });
    }
    return new Response('not found', { status: 404 });
  };
  return { fetchImpl, calls };
}

test('version parsing and comparison are strict semver triples', () => {
  assert.deepEqual(updater.parseVersion('desktop-v1.2.3'), { major: 1, minor: 2, patch: 3, text: '1.2.3' });
  assert.deepEqual(updater.parseVersion('v0.9.10'), { major: 0, minor: 9, patch: 10, text: '0.9.10' });
  assert.equal(updater.parseVersion('1.2'), null);
  assert.equal(updater.parseVersion('1.2.3-beta'), null);
  assert.equal(updater.parseVersion('latest'), null);
  assert.equal(updater.compareVersions('1.10.0', '1.9.9'), 1);
  assert.equal(updater.compareVersions('1.10.0', '1.10.0'), 0);
  assert.equal(updater.compareVersions('1.2.3', '1.2.4'), -1);
  assert.equal(updater.isNewerVersion('1.11.0', '1.10.0'), true);
  assert.equal(updater.isNewerVersion('1.10.0', '1.10.0'), false);
  assert.equal(updater.isNewerVersion('1.9.9', '1.10.0'), false);
  assert.equal(updater.isNewerVersion('garbage', '1.10.0'), false);
});

test('releaseInfo requires the exact installer, an HTTPS GitHub URL and a SHA-256 digest', () => {
  const payload = Buffer.from('installer bytes');
  const info = updater.releaseInfo(makeRelease('1.11.0', payload), '1.10.0');
  assert.equal(info.updateAvailable, true);
  assert.equal(info.latestVersion, '1.11.0');
  assert.equal(info.assetName, 'Loopback-Setup-1.11.0.exe');
  assert.equal(info.sha256, sha256(payload));
  assert.equal(info.size, payload.length);

  const same = updater.releaseInfo(makeRelease('1.10.0', payload), '1.10.0');
  assert.equal(same.updateAvailable, false);
  const older = updater.releaseInfo(makeRelease('1.9.0', payload), '1.10.0');
  assert.equal(older.updateAvailable, false);

  assert.throws(
    () => updater.releaseInfo(makeRelease('1.11.0', payload, { asset: { digest: '' } }), '1.10.0'),
    /SHA-256/
  );
  assert.throws(
    () => updater.releaseInfo(makeRelease('1.11.0', payload, { asset: { browser_download_url: 'http://github.com/a.exe' } }), '1.10.0'),
    /trusted GitHub/
  );
  assert.throws(
    () => updater.releaseInfo(makeRelease('1.11.0', payload, { asset: { browser_download_url: 'https://evil.example/a.exe' } }), '1.10.0'),
    /trusted GitHub/
  );
  assert.throws(
    () => updater.releaseInfo(makeRelease('1.11.0', payload, { asset: { name: 'Loopback-Setup-1.11.0-other.exe' } }), '1.10.0'),
    /does not contain/
  );
  assert.throws(() => updater.releaseInfo({ tag_name: 'weird', assets: [] }, '1.10.0'), /Unsupported release tag/);
  assert.throws(() => updater.releaseInfo({ ...makeRelease('1.11.0', payload), prerelease: true }, '1.10.0'), /draft or prerelease/);
});

test('isAllowedDownloadUrl accepts GitHub release hosts only over HTTPS', () => {
  assert.equal(updater.isAllowedDownloadUrl('https://github.com/a/b'), true);
  assert.equal(updater.isAllowedDownloadUrl('https://objects.githubusercontent.com/a'), true);
  assert.equal(updater.isAllowedDownloadUrl('https://release-assets.githubusercontent.com/a'), true);
  assert.equal(updater.isAllowedDownloadUrl('http://github.com/a'), false);
  assert.equal(updater.isAllowedDownloadUrl('https://github.com.evil.example/a'), false);
  assert.equal(updater.isAllowedDownloadUrl('https://evilgithubusercontent.com/a'), false);
  assert.equal(updater.isAllowedDownloadUrl('file:///C:/x.exe'), false);
  assert.equal(updater.isAllowedDownloadUrl('not a url'), false);
});

test('checkForUpdate reports newer, current and HTTP error correctly', async () => {
  const payload = Buffer.from('installer bytes');
  const release = makeRelease('1.11.0', payload);
  const net = fakeNetwork(release, payload);
  const found = await updater.checkForUpdate({ currentVersion: '1.10.0', fetchImpl: net.fetchImpl });
  assert.equal(found.updateAvailable, true);
  assert.equal(found.latestVersion, '1.11.0');
  assert.equal(net.calls.api, 1);

  const upToDateNet = fakeNetwork(makeRelease('1.10.0', payload), payload);
  const upToDate = await updater.checkForUpdate({ currentVersion: '1.10.0', fetchImpl: upToDateNet.fetchImpl });
  assert.deepEqual(upToDate, { updateAvailable: false, currentVersion: '1.10.0', latestVersion: '1.10.0' });

  const failing = await updater.checkForUpdate({
    currentVersion: '1.10.0',
    fetchImpl: async () => new Response('rate limited', { status: 403 })
  }).catch(err => err);
  assert.match(failing.message, /HTTP 403/);
});

test('downloadAndVerify streams, reports progress, verifies size and SHA-256, and cleans up failures', async () => {
  await withTempDir(async dir => {
    const payload = Buffer.from('a'.repeat(200000));
    const dest = path.join(dir, 'updates', 'Loopback-Setup-1.11.0.exe');
    const progress = [];
    const fetchImpl = async () => new Response(payload, { status: 200, headers: { 'content-length': String(payload.length) } });
    const result = await updater.downloadAndVerify({
      url: 'https://github.com/Annguyen0410/Loopback/releases/download/desktop-v1.11.0/Loopback-Setup-1.11.0.exe',
      dest,
      expectedSha256: sha256(payload),
      size: payload.length,
      fetchImpl,
      onProgress: p => progress.push(p)
    });
    assert.equal(result.bytes, payload.length);
    assert.equal(result.sha256, sha256(payload));
    assert.equal(fs.readFileSync(dest).equals(payload), true);
    assert.equal(progress.length > 0, true);
    assert.equal(progress[progress.length - 1].percent, 100);

    const wrongDigest = path.join(dir, 'updates', 'wrong.exe');
    await assert.rejects(
      updater.downloadAndVerify({
        url: 'https://github.com/a/b.exe',
        dest: wrongDigest,
        expectedSha256: '0'.repeat(64),
        size: payload.length,
        fetchImpl
      }),
      /checksum verification/
    );
    assert.equal(fs.existsSync(wrongDigest), false);
    assert.equal(fs.existsSync(wrongDigest + '.part'), false);

    const wrongSize = path.join(dir, 'updates', 'size.exe');
    await assert.rejects(
      updater.downloadAndVerify({
        url: 'https://github.com/a/b.exe',
        dest: wrongSize,
        expectedSha256: sha256(payload),
        size: payload.length + 1,
        fetchImpl
      }),
      /size mismatch/
    );
    assert.equal(fs.existsSync(wrongSize), false);

    await assert.rejects(
      updater.downloadAndVerify({
        url: 'https://evil.example/a.exe',
        dest: path.join(dir, 'updates', 'evil.exe'),
        expectedSha256: sha256(payload),
        size: payload.length,
        fetchImpl
      }),
      /untrusted address/
    );
  });
});

test('buildLauncherCommand starts the helper through Start-Process and quotes tricky paths', () => {
  const command = updater.buildLauncherCommand({
    shellPath: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    scriptPath: "C:\\Users\\O'Brien\\My Apps\\messenger-self-chat\\updates\\install-1.11.0.ps1"
  });
  assert.match(command, /^try \{ Start-Process -FilePath 'C:\\Windows\\System32\\WindowsPowerShell\\v1\.0\\powershell\.exe' -ArgumentList /);
  assert.match(command, /O''Brien/);
  assert.match(command, /-File "C:\\Users\\O''Brien\\My Apps\\messenger-self-chat\\updates\\install-1\.11\.0\.ps1"/);
  assert.match(command, /-WindowStyle Hidden -ErrorAction Stop \} catch \{ exit 1 \}$/);
  assert.throws(() => updater.buildLauncherCommand({ shellPath: '', scriptPath: 'x' }), /needs both/);
});

test('buildInstallScript quotes paths and launches the silent in-place installer helper', () => {
  const script = updater.buildInstallScript({
    installerPath: "C:\\Users\\O'Brien\\AppData\\Roaming\\messenger-self-chat\\updates\\Loopback-Setup-1.11.0.exe",
    appExePath: 'C:\\Users\\O\'Brien\\AppData\\Local\\Programs\\Loopback\\Loopback.exe',
    cacheInstallerPath: 'C:\\Users\\O\'Brien\\AppData\\Local\\messenger-self-chat-updater\\installer.exe',
    logPath: 'C:\\Users\\O\'Brien\\AppData\\Roaming\\messenger-self-chat\\updates\\update.log',
    relaunchArgs: ['--autostart']
  });
  assert.match(script, /Loopback-Setup-1\.11\.0\.exe/);
  assert.match(script, /O''Brien/);
  assert.match(script, /ArgumentList "\/S"/);
  assert.match(script, /Stop-Process -Force/);
  assert.match(script, /messenger-self-chat-updater/);
  assert.match(script, /Start-Process -FilePath \$appExe -ArgumentList \$relaunchArgs/);
  assert.match(script, /\$relaunchArgs = @\('--autostart'\)/);
  assert.match(script, /Remove-Item -LiteralPath \$PSCommandPath/);
});

test('update IPC channels are reachable only from the chat roles', () => {
  for (const channel of ['app:updateStatus', 'app:checkUpdate', 'app:installUpdate', 'app:postponeUpdate']) {
    assert.equal(policy.channelAllowed(channel, 'chat'), true, channel);
    assert.equal(policy.channelAllowed(channel, 'pip'), true, channel);
    for (const role of ['monitor', 'quick', 'shot', 'review', 'cam', 'automation']) {
      assert.equal(policy.channelAllowed(channel, role), false, `${channel}/${role}`);
    }
  }
});

test('AutoUpdater downloads a newer release, verifies it, and hands off to the helper then restarts', async () => {
  await withTempDir(async dir => {
    const payload = Buffer.from('installer payload '.repeat(1000));
    const release = makeRelease('1.11.0', payload);
    const net = fakeNetwork(release, payload);
    const spawned = [];
    const statuses = [];
    let quitCalls = 0;
    const updaterOptions = {
      currentVersion: '1.10.0',
      updatesDir: path.join(dir, 'updates'),
      exePath: path.join(dir, 'Programs', 'Loopback', 'Loopback.exe'),
      cacheInstallerPath: path.join(dir, 'Local', 'messenger-self-chat-updater', 'installer.exe'),
      enabled: true,
      fetchImpl: net.fetchImpl,
      spawnImpl: (command, args, options) => {
        spawned.push({ command, args, options });
        return fakeChild();
      },
      onStatus: status => statuses.push(status),
      onQuit: () => { quitCalls += 1; },
      autoInstallDelayMs: 60000,
      startupDelayMs: 60000,
      checkIntervalMs: 60000,
      logger: () => {}
    };
    const app = updater.createUpdater(updaterOptions);
    try {
      app.loadPersisted();
      const status = await app.check({ manual: true });
      assert.equal(status.state, 'ready');
      assert.equal(status.latestVersion, '1.11.0');
      assert.equal(net.calls.api, 1);
      assert.equal(net.calls.asset, 1);
      const installerFile = path.join(dir, 'updates', 'Loopback-Setup-1.11.0.exe');
      assert.equal(fs.existsSync(installerFile), true);
      assert.equal(sha256(fs.readFileSync(installerFile)), sha256(payload));

      const saved = JSON.parse(fs.readFileSync(path.join(dir, 'updates', 'state.json'), 'utf8'));
      assert.equal(saved.installingVersion, null);

      const installResult = await app.installNow({ automatic: false });
      assert.deepEqual(installResult, { ok: true, installing: true, version: '1.11.0' });
      assert.equal(spawned.length, 1);
      assert.match(spawned[0].command, /powershell\.exe$/i);
      assert.equal(spawned[0].options.detached, undefined);
      assert.equal(spawned[0].options.windowsHide, true);
      const commandIndex = spawned[0].args.indexOf('-Command');
      assert.ok(commandIndex >= 0);
      const launcherCommand = spawned[0].args[commandIndex + 1];
      assert.match(launcherCommand, /Start-Process/);
      const scriptPath = path.join(dir, 'updates', 'install-1.11.0.ps1');
      assert.match(launcherCommand, /install-1\.11\.0\.ps1/);
      assert.equal(fs.existsSync(scriptPath), true);
      assert.equal(fs.readFileSync(scriptPath, 'utf8').charCodeAt(0), 0xfeff);
      const persisted = JSON.parse(fs.readFileSync(path.join(dir, 'updates', 'state.json'), 'utf8'));
      assert.equal(persisted.installingVersion, '1.11.0');
      assert.equal(persisted.lastAttempt.version, '1.11.0');
      assert.equal(app.getStatus().state, 'installing');
      assert.ok(statuses.some(item => item.state === 'downloading'));
      assert.ok(statuses.some(item => item.state === 'installing'));

      await new Promise(resolve => setTimeout(resolve, 450));
      assert.equal(quitCalls, 1);
    } finally {
      app.dispose();
    }
  });
});

test('a successful launch of the new version clears the update state and never re-prompts for the same release', async () => {
  await withTempDir(async dir => {
    const updatesDir = path.join(dir, 'updates');
    await fsp.mkdir(updatesDir, { recursive: true });
    await fsp.writeFile(path.join(updatesDir, 'Loopback-Setup-1.11.0.exe'), 'old installer');
    await fsp.writeFile(path.join(updatesDir, 'Loopback-Setup-1.10.0.exe.part'), 'partial');
    await fsp.writeFile(path.join(updatesDir, 'state.json'), JSON.stringify({
      installingVersion: '1.11.0',
      lastAttempt: { version: '1.11.0', at: 1 },
      failures: { '1.11.0': { count: 2, lastAt: 1 } },
      postponedVersion: '1.11.0',
      postponedUntil: 9999999999999
    }));

    const payload = Buffer.from('new installer');
    const net = fakeNetwork(makeRelease('1.11.0', payload), payload);
    const app = updater.createUpdater({
      currentVersion: '1.11.0',
      updatesDir,
      exePath: path.join(dir, 'Loopback.exe'),
      cacheInstallerPath: path.join(dir, 'cache', 'installer.exe'),
      enabled: true,
      fetchImpl: net.fetchImpl,
      spawnImpl: () => fakeChild(),
      autoInstallDelayMs: 60000,
      startupDelayMs: 60000,
      checkIntervalMs: 60000,
      logger: () => {}
    });
    try {
      app.loadPersisted();
      app.handlePendingInstallOnStartup();
      app.cleanupFiles();
      app.clearPersistedForCurrent();
      assert.equal(fs.existsSync(path.join(updatesDir, 'Loopback-Setup-1.11.0.exe')), false);
      assert.equal(fs.existsSync(path.join(updatesDir, 'Loopback-Setup-1.10.0.exe.part')), false);
      const persisted = JSON.parse(fs.readFileSync(path.join(updatesDir, 'state.json'), 'utf8'));
      assert.equal(persisted.installingVersion, null);
      assert.equal(persisted.postponedVersion, null);
      assert.deepEqual(persisted.failures, {});

      const status = await app.check({ manual: true });
      assert.equal(status.state, 'up-to-date');
      assert.equal(net.calls.asset, 0);
      assert.notEqual(app.getStatus().state, 'ready');
      assert.notEqual(app.getStatus().state, 'error');
    } finally {
      app.dispose();
    }
  });
});

test('a failed install is recorded, cooled down, stopped after three attempts, and manual retry resets it', async () => {
  await withTempDir(async dir => {
    const updatesDir = path.join(dir, 'updates');
    await fsp.mkdir(updatesDir, { recursive: true });
    const payload = Buffer.from('new installer payload');
    const release = makeRelease('1.11.0', payload);
    const net = fakeNetwork(release, payload);

    const makeOptions = (clockRef, spawnCalls = []) => ({
      currentVersion: '1.10.0',
      updatesDir,
      exePath: path.join(dir, 'Loopback.exe'),
      cacheInstallerPath: path.join(dir, 'cache', 'installer.exe'),
      enabled: true,
      fetchImpl: net.fetchImpl,
      spawnImpl: (command, args) => {
        spawnCalls.push({ command, args });
        return fakeChild();
      },
      onStatus: () => {},
      onQuit: () => {},
      now: () => clockRef.now,
      autoInstallDelayMs: 60000,
      startupDelayMs: 60000,
      checkIntervalMs: 60000,
      retryCooldownMs: 1000,
      logger: () => {}
    });

    // Simulate an interrupted/failed install (the old version came back up).
    const clock = { now: 10_000 };
    const app = updater.createUpdater(makeOptions(clock));
    app.loadPersisted();
    await app.check({ manual: true });
    await app.installNow({ automatic: true });
    app.dispose();
    assert.equal(JSON.parse(fs.readFileSync(path.join(updatesDir, 'state.json'), 'utf8')).installingVersion, '1.11.0');
    const initialDownloads = net.calls.asset;
    assert.equal(initialDownloads, 1);

    // First failed start: records one failure and schedules a delayed retry.
    const failed1 = updater.createUpdater(makeOptions(clock));
    try {
      failed1.loadPersisted();
      failed1.handlePendingInstallOnStartup();
      assert.equal(failed1.getStatus().state, 'error');
      const persisted = JSON.parse(fs.readFileSync(path.join(updatesDir, 'state.json'), 'utf8'));
      assert.equal(persisted.failures['1.11.0'].count, 1);
      assert.equal(failed1.getStatus().latestVersion, '1.11.0');

      // During the cooldown an automatic check must not immediately download/install again.
      clock.now = 10_100;
      const auto = await failed1.check({ manual: false });
      assert.equal(auto.state, 'error');
      assert.equal(net.calls.asset, initialDownloads);
    } finally {
      failed1.dispose();
    }

    // Three failures stop automatic retries for that release.
    const persistedState = JSON.parse(fs.readFileSync(path.join(updatesDir, 'state.json'), 'utf8'));
    persistedState.failures['1.11.0'] = { count: 3, lastAt: clock.now };
    persistedState.installingVersion = null;
    await fsp.writeFile(path.join(updatesDir, 'state.json'), JSON.stringify(persistedState));
    const stopped = updater.createUpdater(makeOptions(clock));
    try {
      stopped.loadPersisted();
      const status = await stopped.check({ manual: false });
      assert.equal(status.state, 'error');
      assert.match(status.message, /failed 3 times/);
      assert.equal(net.calls.asset, initialDownloads);

      // A manual check is allowed to retry, resets the failure counter and
      // reuses the already verified installer instead of downloading it again.
      const retried = await stopped.check({ manual: true });
      assert.equal(retried.state, 'ready');
      assert.equal(net.calls.asset, initialDownloads);
      const after = JSON.parse(fs.readFileSync(path.join(updatesDir, 'state.json'), 'utf8'));
      assert.equal(after.failures['1.11.0'], undefined);
    } finally {
      stopped.dispose();
    }
  });
});

test('postpone hides the automatic banner but keeps a timer and installs later when the delay ends', async () => {
  await withTempDir(async dir => {
    const payload = Buffer.from('postpone payload');
    const release = makeRelease('1.11.0', payload);
    const net = fakeNetwork(release, payload);
    const clock = { now: 1000 };
    const app = updater.createUpdater({
      currentVersion: '1.10.0',
      updatesDir: path.join(dir, 'updates'),
      exePath: path.join(dir, 'Loopback.exe'),
      cacheInstallerPath: path.join(dir, 'cache', 'installer.exe'),
      enabled: true,
      fetchImpl: net.fetchImpl,
      spawnImpl: () => fakeChild(),
      now: () => clock.now,
      autoInstallDelayMs: 60000,
      startupDelayMs: 60000,
      checkIntervalMs: 60000,
      postponeMs: 5000,
      logger: () => {}
    });
    try {
      app.loadPersisted();
      const ready = await app.check({ manual: true });
      assert.equal(ready.state, 'ready');
      const postponed = app.postpone();
      assert.equal(postponed.state, 'postponed');
      assert.equal(postponed.autoInstallAt, 6000);
      const persisted = JSON.parse(fs.readFileSync(path.join(dir, 'updates', 'state.json'), 'utf8'));
      assert.equal(persisted.postponedVersion, '1.11.0');
      assert.equal(persisted.postponedUntil, 6000);

      // An automatic check before the postpone expires keeps the quiet postponed state and reuses the verified file.
      const stillPostponed = await app.check({ manual: false });
      assert.equal(stillPostponed.state, 'postponed');
      assert.equal(net.calls.asset, 1);

      // A manual check clears the postpone and makes the update ready again.
      const manual = await app.check({ manual: true });
      assert.equal(manual.state, 'ready');
    } finally {
      app.dispose();
    }
  });
});

test('cleanupFiles removes stale installers, partial downloads and the old NSIS installer cache', async () => {
  await withTempDir(async dir => {
    const updatesDir = path.join(dir, 'updates');
    const cacheDir = path.join(dir, 'messenger-self-chat-updater');
    await fsp.mkdir(updatesDir, { recursive: true });
    await fsp.mkdir(cacheDir, { recursive: true });
    await fsp.writeFile(path.join(updatesDir, 'Loopback-Setup-1.9.0.exe'), 'old');
    await fsp.writeFile(path.join(updatesDir, 'Loopback-Setup-1.10.0.exe.part'), 'partial');
    await fsp.writeFile(path.join(updatesDir, 'install-1.9.0.ps1'), 'script');
    await fsp.writeFile(path.join(updatesDir, 'state.json'), '{}');
    await fsp.writeFile(path.join(updatesDir, 'update.log'), 'log');
    await fsp.writeFile(path.join(updatesDir, 'Loopback-Setup-1.11.0.exe'), 'keep me');
    await fsp.writeFile(path.join(cacheDir, 'installer.exe'), 'old installer cache');

    const app = updater.createUpdater({
      currentVersion: '1.10.0',
      updatesDir,
      exePath: path.join(dir, 'Loopback.exe'),
      cacheInstallerPath: path.join(cacheDir, 'installer.exe'),
      enabled: true,
      fetchImpl: async () => new Response('{}', { status: 200 }),
      logger: () => {}
    });
    app.cleanupFiles({ keepInstaller: path.join(updatesDir, 'Loopback-Setup-1.11.0.exe') });
    assert.equal(fs.existsSync(path.join(updatesDir, 'Loopback-Setup-1.9.0.exe')), false);
    assert.equal(fs.existsSync(path.join(updatesDir, 'Loopback-Setup-1.10.0.exe.part')), false);
    assert.equal(fs.existsSync(path.join(updatesDir, 'install-1.9.0.ps1')), false);
    assert.equal(fs.existsSync(path.join(updatesDir, 'state.json')), true);
    assert.equal(fs.existsSync(path.join(updatesDir, 'update.log')), true);
    assert.equal(fs.existsSync(path.join(updatesDir, 'Loopback-Setup-1.11.0.exe')), true);
    assert.equal(fs.existsSync(path.join(cacheDir, 'installer.exe')), false);
  });
});
