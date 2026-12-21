// Loaded inline, before hydration, using the same image request as the header.
(() => {
  if (location.pathname !== "/" || /PlayHub(?:App|TV)\/|; wv\)/i.test(navigator.userAgent)) return;
  const canvas = document.getElementById("film-intro");
  const c = canvas?.getContext("2d", { alpha: false });
  if (!c) return;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const logo = new Image();
  logo.fetchPriority = "high";
  logo.src = canvas.dataset.mark;
  const start = performance.now();
  let lastDraw = -Infinity;
  let readyAt,
    artworkAt,
    firstFrame,
    frame,
    done = false;
  const clamp = (t) => Math.min(1, Math.max(0, t));
  const smooth = (t) => clamp(t) ** 2 * (3 - 2 * clamp(t));
  const tau = 2 * Math.PI;
  const colors = ["#95ff00", "#edff60", "#39e691", "#10cfdb", "#ffb334", "#ccff00"];
  function finish() {
    if (done) return;
    done = true;
    cancelAnimationFrame(frame);
    clearTimeout(deadline);
    window.removeEventListener("keydown", skip, true);
    canvas.removeEventListener("pointerdown", skip);
    canvas.setAttribute("data-finish", "");
    setTimeout(() => {
      canvas.removeAttribute("data-active");
      canvas.width = canvas.height = 1;
    }, 240);
  }
  function skip(event) {
    if (event.type === "keydown" && ["Shift", "Control", "Alt", "Meta"].includes(event.key)) return;
    finish();
  }
  const deadline = setTimeout(finish, 8500);
  canvas.setAttribute("data-active", "");
  canvas.addEventListener("pointerdown", skip);
  window.addEventListener("keydown", skip, true);
  function glow(x, y, r, gain, color) {
    if (gain <= 0) return;
    c.globalAlpha = clamp(gain);
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, "transparent");
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function draw(t, exit) {
    // Bound the fill rate on high-density displays. The reel lives in a
    // square of side 1 with its optical centre slightly left of the midpoint.
    const px = Math.min(devicePixelRatio || 1, 1920 / Math.max(innerWidth, innerHeight));
    const w = Math.round(innerWidth * px),
      h = Math.round(innerHeight * px);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.fillStyle = "black";
    c.fillRect(0, 0, w, h);
    const size = Math.min(w * 0.38, h * 0.34);
    const sweep = still ? 1 : smooth(t / 800);
    const burst = still ? 0 : clamp(exit / 610);
    const scale = size * (0.79 + 0.21 * smooth(t / 850)) * (1 + 9 * burst ** 3);
    c.translate(w / 2, h / 2);
    c.save();
    c.rotate(-0.18 * (1 - sweep));
    c.scale(scale, scale);
    glow(0, 0, 0.93, 0.14 + 0.035 * Math.sin(t * 0.005), "#b5ff00");
    const angle = 2.18 + tau * sweep;
    c.save();
    if (sweep < 1) {
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, 1, 2.18, angle);
      c.closePath();
      c.clip();
    }
    c.globalAlpha = (still ? 1 : smooth(t / 140)) * (1 - smooth((burst - 0.43) * 2.2));
    const edge = logo.naturalHeight;
    c.drawImage(logo, 0, 0, edge, edge, -0.42, -0.5, 1, 1);
    c.restore();
    // Projector light follows the raised outer edge of the three folds.
    if (!still && sweep < 1) {
      const r = 0.335 + 0.136 * Math.cos(3 * angle);
      const x = r * Math.cos(angle),
        y = r * Math.sin(angle);
      const intensity = Math.sin(Math.PI * sweep) ** 0.42;
      c.globalCompositeOperation = "lighter";
      glow(x, y, 0.28, intensity * 0.83, "#ceff25");
      glow(x, y, 0.072, intensity, "#fffed2");
      c.translate(x, y);
      c.scale(1, 0.025);
      glow(0, 0, 0.55, intensity, "#eeffb2");
    }
    c.restore();
    if (burst <= 0) return;
    // Fan the reel out into fine spectral trails with a dark centre.
    const span = Math.hypot(w, h) * 0.56;
    const opacity = Math.sin(Math.PI * burst);
    c.globalCompositeOperation = "lighter";
    for (let i = 0; i < 84; i++) {
      // Each optical band separates into fine neighbouring colour threads.
      const band = Math.floor(i / 7),
        thread = i % 7;
      const a = band * 2.39996 + (thread - 3) * 0.012 * (0.55 + burst);
      const head = span * burst ** 2 * (1.4 + (i % 7) / 9);
      const tail = span * burst ** 3 * (0.64 + 0.07 * thread);
      const width = (thread === 3 ? size * 0.11 : (thread === 1 ? 4 : 1.2) * px) * (0.25 + burst);
      c.save();
      c.rotate(a);
      const g = c.createLinearGradient(tail, 0, head, 0);
      const tint = colors[(band + Number(thread > 4)) % colors.length];
      g.addColorStop(0, "transparent");
      g.addColorStop(0.68, tint);
      g.addColorStop(1, "transparent");
      c.globalAlpha = opacity * (thread === 3 ? 0.19 : 0.73);
      c.fillStyle = g;
      c.fillRect(tail, -width / 2, head - tail, width);
      if (thread === 3) {
        c.translate((head + tail) * 0.5, 0);
        c.scale(1, 0.14);
        glow(0, 0, (head - tail) * 0.62, opacity * 0.28, tint);
      }
      c.restore();
    }
    glow(0, 0, size * 0.87, 0.42 * opacity, "#c5ee29");
    c.globalCompositeOperation = "source-over";
  }
  function tick(now) {
    if (done) return;
    const home = document.querySelector("main[data-playhub-home]");
    if (
      location.pathname !== "/" ||
      (document.documentElement.hasAttribute("data-playhub-ready") && !home)
    )
      return finish();
    if (home?.getAttribute("aria-busy") === "false" && home.querySelector(".tv-hero")) {
      artworkAt ??= now;
      const art = home.querySelector(".hero-backdrop");
      if (!art || art.complete || now - artworkAt >= 1350) readyAt ??= now;
    }
    if (logo.complete && logo.naturalWidth) {
      firstFrame ??= now;
      const t = now - firstFrame;
      const exit =
        readyAt === undefined
          ? 0
          : Math.max(0, now - Math.max(readyAt, Math.min(start + 1650, firstFrame + 1000)));
      if ((!still && (t < 900 || exit > 0 || now - lastDraw > 90)) || t === 0) {
        draw(still ? 1000 : t, exit);
        lastDraw = now;
      }
      if (exit >= 385) canvas.setAttribute("data-finish", "");
      if ((still && readyAt !== undefined) || exit >= 610) return finish();
    } else if (readyAt !== undefined && (logo.complete || now - start > 1800)) {
      return finish();
    }
    frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);
})();
