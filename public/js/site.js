/* riverjiang.com — theme toggle + live ECG strip */
(function () {
  "use strict";

  var root = document.documentElement;
  var darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
  var motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

  function onChange(mq, fn) {
    if (mq.addEventListener) mq.addEventListener("change", fn);
    else if (mq.addListener) mq.addListener(fn);
  }

  /* ---------------- Theme: paper (light) / monitor (dark) ---------------- */

  var toggle = document.querySelector(".theme-toggle");
  var toggleLabel = toggle && toggle.querySelector(".theme-toggle-label");

  function isDark() {
    var t = root.getAttribute("data-theme");
    return t ? t === "dark" : darkQuery.matches;
  }

  function syncToggle() {
    if (!toggleLabel) return;
    // Label names the mode you would switch *to*.
    toggleLabel.textContent = isDark() ? "Paper" : "Monitor";
    toggle.setAttribute("aria-label", isDark() ? "Switch to light (paper) theme" : "Switch to dark (monitor) theme");
  }

  if (toggle) {
    toggle.addEventListener("click", function () {
      var next = isDark() ? "light" : "dark";
      root.setAttribute("data-theme", next);
      try { localStorage.setItem("theme", next); } catch (e) {}
      syncToggle();
      if (strip) strip.restyle();
    });
  }
  syncToggle();
  onChange(darkQuery, function () { syncToggle(); if (strip) strip.restyle(); });

  /* ---------------- ECG strip ---------------- */

  var strip = (function () {
    var canvas = document.getElementById("ecg");
    if (!canvas || !canvas.getContext) return null;
    var ctx = canvas.getContext("2d");
    var hrEl = document.getElementById("ecg-hr");
    var beatEl = document.querySelector(".strip-beat");

    // Paper standard: 25 mm/s, 10 mm/mV. One "mm" = one small grid box (--g px).
    var g = 8, w = 0, h = 0, dpr = 1;
    var baseline = 0;
    var calEnd = 0;          // x where the calibration pulse region ends
    var buf = null;          // mV per x pixel
    var head = 0;            // sweep position (px, float)
    var t = 0;               // seconds into current beat
    var clock = 0;           // running seconds (for respiration)
    var rr = 0.9;
    var style = { trace: "#000", ghost: 0.15, glow: 0 };
    var last = null, raf = null;

    // Asymmetric Gaussian components: [centre s, amplitude mV, width before, width after]
    var WAVES = [
      [0.100,  0.13, 0.026, 0.022], // P
      [0.206, -0.09, 0.007, 0.006], // Q
      [0.226,  1.05, 0.0085, 0.0085], // R
      [0.248, -0.26, 0.008, 0.012], // S
      [0.470,  0.30, 0.060, 0.034]  // T
    ];

    function ecg(s) {
      var v = 0;
      for (var i = 0; i < WAVES.length; i++) {
        var c = WAVES[i], d = s - c[0];
        var k = d / (d < 0 ? c[2] : c[3]);
        v += c[1] * Math.exp(-0.5 * k * k);
      }
      return v;
    }

    function nextRR() {
      // Respiratory sinus arrhythmia (~0.22 Hz) plus a touch of jitter: ~62–70 bpm
      return 0.91 + 0.04 * Math.sin(2 * Math.PI * 0.22 * clock) + (Math.random() - 0.5) * 0.025;
    }

    function sample() {
      var v = ecg(t) + 0.015 * Math.sin(2 * Math.PI * 0.22 * clock);
      var dt = 1 / (25 * g);
      t += dt; clock += dt;
      if (t >= rr) {
        t -= rr;
        rr = nextRR();
      }
      return v;
    }

    function onBeat() {
      if (hrEl) hrEl.textContent = Math.round(60 / rr);
      if (beatEl) {
        beatEl.classList.add("is-on");
        setTimeout(function () { beatEl.classList.remove("is-on"); }, 120);
      }
    }

    function readStyle() {
      var cs = getComputedStyle(root);
      style.trace = cs.getPropertyValue("--trace").trim() || "#000";
      style.ghost = parseFloat(cs.getPropertyValue("--trace-ghost")) || 0.15;
      style.glow = parseFloat(cs.getPropertyValue("--trace-glow")) || 0;
      g = parseFloat(getComputedStyle(canvas).getPropertyValue("--g")) || 8;
    }

    function layout() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = Math.max(1, Math.round(canvas.clientWidth));
      h = Math.max(1, Math.round(canvas.clientHeight));
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      baseline = g * 15;                 // sits on a major grid line
      buf = new Float32Array(w);

      // Calibration pulse: 1 mV, 0.2 s wide, starting one major box in.
      var c0 = Math.round(g * 5), c1 = Math.round(g * 10);
      calEnd = Math.round(g * 15);
      for (var x = 0; x < calEnd && x < w; x++) buf[x] = (x >= c0 && x < c1) ? 1 : 0;

      // Pre-fill the rest so the strip is never empty.
      t = 0.55; clock = 0;
      for (x = calEnd; x < w; x++) buf[x] = sample();
      head = calEnd;
    }

    function y(v) { return baseline - v * 10 * g; }

    function path(a, b) {
      ctx.beginPath();
      ctx.moveTo(a, y(buf[a]));
      for (var x = a + 1; x <= b && x < w; x++) ctx.lineTo(x, y(buf[x]));
      ctx.stroke();
    }

    function draw(animated) {
      ctx.clearRect(0, 0, w, h);
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.strokeStyle = style.trace;
      ctx.fillStyle = style.trace;

      if (!animated) {
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = 1.4;
        path(0, w - 1);
        ctx.globalAlpha = 1;
        return;
      }

      var hx = Math.floor(head);
      var span = w - calEnd;
      var gap = Math.round(g * 3);
      var tail = Math.min(span * 0.75, 25 * g * 2.4);   // ~2.4 s of phosphor persistence

      // Calibration pulse: steady.
      ctx.lineWidth = 1.4;
      ctx.globalAlpha = 0.75;
      path(0, calEnd);

      // Ghost of the previous sweep: everything except the erase gap and the bright tail.
      ctx.globalAlpha = style.ghost;
      ctx.lineWidth = 1.2;
      drawCirc(hx + gap, hx + span - tail, span);

      // Bright tail fading behind the head.
      ctx.lineWidth = 1.6;
      if (style.glow) { ctx.shadowColor = style.trace; ctx.shadowBlur = style.glow; }
      var steps = 28, seg = tail / steps;
      for (var i = 0; i < steps; i++) {
        var a1 = hx - i * seg, a0 = a1 - seg;
        var k = 1 - i / steps;
        ctx.globalAlpha = style.ghost + (1 - style.ghost) * k * k;
        drawCirc(Math.round(a0), Math.round(a1), span);
      }

      // Head.
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(hx, y(buf[Math.max(0, hx - 1)]), 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // Draw [a, b] on the circular sweep region [calEnd, w).
    function drawCirc(a, b, span) {
      if (b <= a) return;
      while (a < calEnd) { a += span; b += span; }
      while (a >= w) { a -= span; b -= span; }
      if (b < w) { path(a, b); return; }
      path(a, w - 1);
      path(calEnd, Math.min(b - span, w - 1));
    }

    function frame(now) {
      raf = null;
      if (last === null) last = now;
      var dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      var adv = dt * 25 * g;
      var from = Math.floor(head), to = Math.floor(head + adv);
      for (var x = from; x < to; x++) {
        var xi = calEnd + ((x - calEnd) % (w - calEnd));
        var before = t;
        buf[xi] = sample();
        if (before < 0.226 && t >= 0.226) onBeat();
      }
      head += adv;
      if (head >= w) head = calEnd + (head - w);

      draw(true);
      schedule();
    }

    function schedule() {
      if (raf === null && !motionQuery.matches && !document.hidden) raf = requestAnimationFrame(frame);
    }

    function render() {
      if (motionQuery.matches) draw(false);
      else { last = null; schedule(); }
    }

    readStyle();
    layout();
    render();

    var resizeTimer;
    window.addEventListener("resize", function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        var oldG = g;
        readStyle();
        if (Math.round(canvas.clientWidth) !== w || g !== oldG) { layout(); render(); }
      }, 150);
    });
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) { last = null; schedule(); }
    });
    onChange(motionQuery, render);

    return {
      restyle: function () { readStyle(); if (motionQuery.matches) draw(false); }
    };
  })();
})();
