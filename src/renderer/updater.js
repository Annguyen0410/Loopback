/**
 * Automatic update UI: a small banner in the chat window and status inside
 * Settings. The main process owns the check, download, checksum verification
 * and installer handoff; this module only reflects its state and sends the
 * three allowed decisions (check now, install now, postpone).
 */

import { $ } from "./dom.js";
import { toast } from "./toast.js";

let currentStatus = null;
let countdownTimer = null;

function formatMB(bytes) {
  return (Math.max(0, Number(bytes) || 0) / (1024 * 1024)).toFixed(1) + " MB";
}

function renderSettings(status) {
  const label = $("updateSettingsStatus");
  const button = $("btnCheckUpdate");
  if (!label && !button) return;
  const v = status && status.currentVersion ? `v${status.currentVersion}` : "—";
  const latest = status && status.latestVersion ? `v${status.latestVersion}` : "";
  const state = status && status.state;
  let text = `Version ${v}`;
  if (state === "disabled") text = `Version ${v} · automatic updates are available in the installed Windows app`;
  else if (state === "checking") text = `Version ${v} · checking for updates…`;
  else if (state === "downloading" || state === "verifying") {
    const pct = Math.max(0, Math.min(100, Number(status.percent) || 0));
    text = `Version ${v} · ${state === "verifying" ? "verifying" : "downloading"} ${latest} (${pct}%)`;
  }
  else if (state === "ready") text = `Version ${v} · ${latest} is ready to install`;
  else if (state === "installing") text = `Version ${v} · installing ${latest}…`;
  else if (state === "postponed") text = `Version ${v} · ${latest || "the update"} will install automatically later`;
  else if (state === "error") text = `Version ${v} · ${latest ? `update to ${latest} didn’t finish` : "update check failed"}`;
  else if (state === "up-to-date") text = `Version ${v} · up to date`;
  else if (state === "idle") text = `Version ${v} · updates install automatically`;
  if (label) label.textContent = text;
  if (button) {
    const busy = state === "checking" || state === "downloading" || state === "verifying" || state === "installing";
    button.disabled = busy;
    button.textContent = state === "checking" ? "Checking…" : state === "installing" ? "Installing…" : "Check for updates";
  }
}

function hideBanner() {
  const banner = $("updateBanner");
  if (banner) banner.hidden = true;
  if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
}

function setActions({ primaryText = "", primaryHidden = true, laterText = "", laterHidden = true } = {}) {
  const primary = $("updatePrimary");
  const later = $("updateLater");
  if (primary) {
    primary.hidden = primaryHidden;
    primary.disabled = false;
    if (primaryText) primary.textContent = primaryText;
  }
  if (later) {
    later.hidden = laterHidden;
    later.disabled = false;
    if (laterText) later.textContent = laterText;
  }
}

function renderBanner(status) {
  const banner = $("updateBanner");
  if (!banner) return;
  if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
  const state = status && status.state;
  const latest = status && status.latestVersion ? `v${status.latestVersion}` : "a new version";
  // A manual check that simply couldn't reach GitHub is shown in Settings and
  // as a toast, not as a persistent update banner.
  const visible = state === "downloading" || state === "verifying" || state === "available"
    || state === "ready" || state === "installing"
    || (state === "error" && !!(status && status.latestVersion));
  if (!visible) { banner.hidden = true; return; }

  const title = $("updateTitle");
  const text = $("updateText");
  const progress = $("updateProgress");
  const bar = $("updateBar");
  banner.hidden = false;

  if (state === "downloading" || state === "verifying" || state === "available") {
    const pct = Math.max(0, Math.min(100, Number(status.percent) || 0));
    if (title) title.textContent = `Updating Loopback to ${latest}`;
    if (text) {
      text.textContent = state === "verifying"
        ? "Verifying the checksum before installing…"
        : `Downloading the installer automatically… ${pct}% (${formatMB(status.received || 0)} / ${formatMB(status.total || 0)})`;
    }
    if (progress) progress.hidden = false;
    if (bar) bar.style.width = pct + "%";
    setActions();
    return;
  }

  if (progress) progress.hidden = true;
  if (bar) bar.style.width = "0%";

  if (state === "ready") {
    if (title) title.textContent = `Loopback ${latest} is ready`;
    const tick = () => {
      if (!currentStatus || currentStatus.state !== "ready") return;
      const remaining = Math.max(0, Math.ceil(((Number(currentStatus.autoInstallAt) || 0) - Date.now()) / 1000));
      if (text) {
        text.textContent = remaining > 0
          ? `The old version will be replaced and Loopback will restart in ${remaining}s.`
          : "Installing the update — Loopback will close and reopen automatically.";
      }
    };
    tick();
    countdownTimer = setInterval(tick, 250);
    setActions({ primaryText: "Install & restart", primaryHidden: false, laterText: "Later", laterHidden: false });
    return;
  }

  if (state === "installing") {
    if (title) title.textContent = `Installing Loopback ${latest}`;
    if (text) text.textContent = "Loopback will close, replace the old version, and reopen automatically.";
    setActions();
    return;
  }

  if (state === "error") {
    if (title) title.textContent = `Update to Loopback ${latest} didn’t finish`;
    if (text) text.textContent = (status && status.message) || "Something went wrong while updating Loopback.";
    setActions({ primaryText: "Retry", primaryHidden: false, laterText: "Dismiss", laterHidden: false });
  }
}

function applyStatus(status) {
  if (!status || typeof status !== "object") return;
  currentStatus = status;
  renderSettings(status);
  renderBanner(status);
}

export function initUpdater() {
  const updaterApi = window.api && window.api.updater;
  if (!updaterApi) return;

  const primary = $("updatePrimary");
  if (primary) {
    primary.addEventListener("click", async () => {
      if (!updaterApi || !currentStatus) return;
      primary.disabled = true;
      try {
        if (currentStatus.state === "ready") {
          await updaterApi.install();
        } else if (currentStatus.state === "error") {
          const result = await updaterApi.check({ manual: true, retry: true });
          if (result && result.state === "error") toast(result.message || "Update failed");
        }
      } catch {
        toast("Couldn’t start the update");
      } finally {
        primary.disabled = false;
      }
    });
  }

  const later = $("updateLater");
  if (later) {
    later.addEventListener("click", async () => {
      if (!updaterApi) return;
      try { await updaterApi.postpone(); }
      catch { hideBanner(); }
    });
  }

  const checkButton = $("btnCheckUpdate");
  if (checkButton) {
    checkButton.addEventListener("click", async () => {
      checkButton.disabled = true;
      try {
        const result = await updaterApi.check({ manual: true });
        if (result && result.state === "up-to-date") {
          if (result.latestVersion) applyStatus(result);
          toast(`Loopback is up to date (v${result.currentVersion})`);
        } else if (result && result.state === "error") {
          toast(result.message || "Couldn’t check for updates");
        }
      } catch {
        toast("Couldn’t check for updates");
      } finally {
        renderSettings(currentStatus || { state: "idle" });
      }
    });
  }

  if (updaterApi.onStatus) updaterApi.onStatus(applyStatus);
  updaterApi.status().then(applyStatus).catch(() => {});
}
