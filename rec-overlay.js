/**
 * Recording area picker: the live desktop stays visible underneath a dim
 * overlay; drag a rectangle to record only that area, or press "Record full
 * screen". Camera and microphone can be turned on/off here before recording
 * starts — the same states are used for the recording and remembered for the
 * next one. The result is normalized (0..1) against the display's real bounds,
 * so DPI scaling and Windows clamping the overlay to the work area never shift
 * the recorded area.
 */
(function () {
  const q = new URLSearchParams(location.search);
  const physW = Math.max(1, Number(q.get("w")) || window.innerWidth || 1);
  const physH = Math.max(1, Number(q.get("h")) || window.innerHeight || 1);
  const disp = {
    x: q.has("dx") ? Number(q.get("dx")) : 0,
    y: q.has("dy") ? Number(q.get("dy")) : 0,
    w: Math.max(1, Number(q.get("dw")) || window.innerWidth || 1),
    h: Math.max(1, Number(q.get("dh")) || window.innerHeight || 1)
  };

  const sel = document.getElementById("sel");
  const dims = document.getElementById("dims");
  const btnCam = document.getElementById("btnCam");
  const btnMic = document.getElementById("btnMic");
  const btnCamText = document.getElementById("btnCamText");
  const btnMicText = document.getElementById("btnMicText");
  let camOn = q.get("cam") !== "0";
  let micOn = q.get("mic") !== "0";
  let start = null;
  let dragging = false;
  let lastNorm = null;

  const clamp01 = v => Math.min(1, Math.max(0, v));

  function paintToggles() {
    btnCam.classList.toggle("on", camOn);
    btnCam.classList.toggle("off", !camOn);
    btnCam.title = camOn
      ? "Camera on — click to turn it off before recording"
      : "Camera off — click to turn it on before recording";
    btnCam.setAttribute("aria-pressed", camOn ? "false" : "true");
    btnCamText.textContent = camOn ? "Cam on" : "Cam off";
    btnMic.classList.toggle("on", micOn);
    btnMic.classList.toggle("off", !micOn);
    btnMic.title = micOn
      ? "Microphone on — click to turn it off before recording"
      : "Microphone off — click to turn it on before recording";
    btnMic.setAttribute("aria-pressed", micOn ? "false" : "true");
    btnMicText.textContent = micOn ? "Mic on" : "Mic off";
  }

  /** Current choice: area + device states. */
  function choice(extra) {
    return Object.assign({ cam: camOn, mic: micOn }, extra || {});
  }

  /** Local overlay pixel → normalized point inside the whole display. */
  function toNorm(lx, ly) {
    const sx = typeof window.screenX === "number" ? window.screenX : disp.x;
    const sy = typeof window.screenY === "number" ? window.screenY : disp.y;
    return {
      x: clamp01((sx + lx - disp.x) / disp.w),
      y: clamp01((sy + ly - disp.y) / disp.h)
    };
  }

  function localPoint(e) {
    return {
      x: Math.min(window.innerWidth, Math.max(0, e.clientX)),
      y: Math.min(window.innerHeight, Math.max(0, e.clientY))
    };
  }

  function normRect(a, b) {
    const x = Math.min(a.x, b.x);
    const y = Math.min(a.y, b.y);
    return {
      x,
      y,
      w: Math.min(1 - x, Math.abs(a.x - b.x)),
      h: Math.min(1 - y, Math.abs(a.y - b.y))
    };
  }

  function showSel(x, y, w, h) {
    sel.classList.add("on");
    sel.style.left = x + "px";
    sel.style.top = y + "px";
    sel.style.width = w + "px";
    sel.style.height = h + "px";
    document.body.classList.add("picking");
  }

  function hideSel() {
    sel.classList.remove("on");
    document.body.classList.remove("picking");
    dims.textContent = "Full screen";
    lastNorm = null;
  }

  document.addEventListener("keydown", e => {
    if (e.key === "Escape") { e.preventDefault(); window.rec.cancel(); }
  });
  document.addEventListener("contextmenu", e => e.preventDefault());

  document.getElementById("btnCancel").addEventListener("click", e => {
    e.stopPropagation();
    window.rec.cancel();
  });

  btnCam.addEventListener("click", e => {
    e.stopPropagation();
    camOn = !camOn;
    paintToggles();
  });

  btnMic.addEventListener("click", e => {
    e.stopPropagation();
    micOn = !micOn;
    paintToggles();
  });

  document.getElementById("btnFull").addEventListener("click", e => {
    e.stopPropagation();
    window.rec.done(choice({ full: true }));
  });

  document.addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    if (e.target && e.target.closest && e.target.closest("#bar")) return;
    e.preventDefault();
    dragging = true;
    const p = localPoint(e);
    start = { local: p, norm: toNorm(p.x, p.y) };
    try { document.body.setPointerCapture(e.pointerId); } catch {}
    showSel(p.x, p.y, 0, 0);
  });

  document.addEventListener("pointermove", e => {
    if (!dragging || !start) return;
    const p = localPoint(e);
    const x = Math.min(start.local.x, p.x);
    const y = Math.min(start.local.y, p.y);
    const w = Math.abs(p.x - start.local.x);
    const h = Math.abs(p.y - start.local.y);
    showSel(x, y, w, h);
    lastNorm = normRect(start.norm, toNorm(p.x, p.y));
    dims.textContent = Math.max(1, Math.round(lastNorm.w * physW)) + "×" + Math.max(1, Math.round(lastNorm.h * physH));
  });

  document.addEventListener("pointerup", e => {
    if (!dragging || !start) return;
    dragging = false;
    const p = localPoint(e);
    const x = Math.min(start.local.x, p.x);
    const y = Math.min(start.local.y, p.y);
    const w = Math.abs(p.x - start.local.x);
    const h = Math.abs(p.y - start.local.y);
    const norm = normRect(start.norm, toNorm(p.x, p.y));
    start = null;
    if (w < 12 || h < 12 || norm.w < 0.01 || norm.h < 0.01) {
      hideSel();
      return;
    }
    window.rec.done(choice({ region: norm }));
  });

  document.addEventListener("pointercancel", () => {
    dragging = false;
    start = null;
    hideSel();
  });

  paintToggles();
})();
