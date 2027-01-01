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
  const colors = ["#c6fa29", "#fff6b9", "#ffb437", "#74eedd", "#ffc562", "#efffa4"];
  let fireworks = !still;
  try {
    const motion =
      localStorage.getItem("playhub:logo-motion") ?? localStorage.getItem("playhub:falling-snow");
    if (motion === "off") fireworks = false;
  } catch {
    // The intro also works with browser storage disabled.
  }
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
  // Age is measured from detonation. Evaluate the same arc at earlier
  // times to leave a tapered wake, even when frames are skipped at startup.
  function shell(age, x, y, radius, lift, drift, tint, fade) {
    if (age < -0.46 || age >= 1 || fade <= 0) return;
    c.save();
    c.translate(x, y);
    c.globalCompositeOperation = "lighter";
    if (age < 0.22) {
      const rise = Math.max(0, -age) / 0.46;
      const headX = drift * rise * (0.65 + rise * 0.35);
      const headY = lift * rise * (0.48 + rise * 0.52);
      const gain = fade * smooth((age + 0.46) * 15);
      const width = Math.max(1, radius * 0.014);
      // A continuous incandescent core with slower sparks peeling off it.
      if (age < 0) {
        const back = Math.min(1, rise + 0.32);
        const tx = drift * back * (0.65 + back * 0.35);
        const ty = lift * back * (0.48 + back * 0.52);
        const streak = c.createLinearGradient(headX, headY, tx, ty);
        streak.addColorStop(0, "#fffce0");
        streak.addColorStop(0.36, "#ffae55");
        streak.addColorStop(1, "transparent");
        c.globalAlpha = gain;
        c.fillStyle = streak;
        c.beginPath();
        c.moveTo(headX - width, headY);
        c.lineTo(headX + width, headY);
        c.lineTo(tx, ty);
        c.fill();
      }
      for (let i = 0; i < 72; i++) {
        const lag = i / 320;
        const u = (lag - age) / 0.46;
        if (u <= 0 || u > 1) continue;
        const px = drift * u * (0.65 + u * 0.35);
        const py = lift * u * (0.48 + u * 0.52);
        const trail = gain * (1 - lag / 0.23) ** 2;
        c.globalAlpha = trail;
        c.fillStyle = i % 3 ? "#ffb040" : "#fffde4";
        const jitter = width * (0.5 + 32 * lag) * Math.sin(i * 16 + age * 54);
        c.fillRect(px + jitter, py, width * (i % 3 ? 0.6 : 1.1), width * 1.4);
        if (i % 5 === 0) glow(px, py, width * 4, 0.34 * trail, "#ff8027");
      }
      if (age < 0) {
        glow(headX, headY, width * 15, 0.44 * gain, "#ff7326");
        glow(headX, headY, width * 6, gain, "#ffcc66");
        glow(headX, headY, width * 3.5, gain, "#ffffff");
      }
    }
    if (age < 0) {
      c.restore();
      return;
    }
    c.scale(radius, radius);
    const gain = fade * (1 - smooth((age - 0.48) / 0.52));
    glow(0, 0, 1.1, 0.21 * gain, tint);
    glow(0, 0, 0.37, 1.6 * gain * (1 - age) ** 12, "#ffedbd");
    // Drag shortens the trails while gravity pulls the bright ends down.
    const head = 1 - (1 - age) ** 4;
    const tail = smooth(age * 0.96);
    c.lineCap = "round";
    for (let i = 0; i < 72; i++) {
      const a = i * 2.39996 + Math.sin(i * 13 + x) * 0.075;
      const reach = 0.34 + ((i * 7) % 23) * 0.031;
      const dx = reach * Math.cos(a);
      const dy = reach * Math.sin(a);
      const fall = age * age * (0.37 + (i % 5) * 0.09);
      const endX = dx * head,
        endY = dy * head + fall;
      const twinkle = 0.76 + 0.24 * Math.cos(age * 34 + i);
      const bright = i % 4 === 0;
      c.globalAlpha = gain * twinkle * (bright ? 0.95 : 0.65);
      c.strokeStyle = i % 7 ? tint : "#fff2d9";
      c.lineWidth = bright ? 0.013 : 0.008;
      c.beginPath();
      c.moveTo(dx * tail, dy * tail + fall * 0.38);
      c.quadraticCurveTo(endX * 0.91, dy * head * 0.91 + fall * 0.44, endX, endY);
      c.stroke();
      if (bright) glow(endX, endY, 0.063, gain * twinkle, tint);
      c.globalAlpha = gain * twinkle;
      c.fillStyle = "#fff8ee";
      const point = bright ? 0.013 : 0.009;
      c.beginPath();
      c.arc(endX, endY, point, 0, tau);
      c.fill();
      if (bright && i % 3) {
        c.fillRect(endX - 0.047, endY - 0.003, 0.094, 0.006);
        c.fillRect(endX - 0.003, endY - 0.047, 0.006, 0.094);
      }
    }
    c.restore();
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
    if (fireworks) {
      // Move the shells above the mark on narrow displays, never over the reel.
      const portrait = w < h;
      const spread = Math.min(w * 0.255, size * 1.65);
      const radius = Math.min(w * 0.207, size * 0.66);
      const fade = 1 - smooth(burst * 1.9);
      shell(
        (t - 430) / 1000,
        -spread,
        -h * (portrait ? 0.25 : 0.09),
        radius,
        h * 0.59,
        radius * 0.27,
        "#ffb441",
        fade,
      );
      shell(
        (t - 595) / 1000,
        spread,
        -h * (portrait ? 0.19 : 0.055),
        radius * 1.05,
        h * 0.57,
        -radius * 0.19,
        "#be66ff",
        fade,
      );
      shell(
        (t - 830) / 1000,
        spread * 0.61,
        h * (portrait ? 0.22 : -0.29),
        radius * 0.53,
        h * (portrait ? 0.3 : 0.76),
        radius * 0.22,
        "#5de3ce",
        fade,
      );
    }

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
      if (
        (!still && (t < 900 || exit > 0 || now - lastDraw > (fireworks && t < 1600 ? 32 : 90))) ||
        t === 0
      ) {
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
