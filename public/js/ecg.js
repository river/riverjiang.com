/*
 * Subtle sweeping ECG trace for the masthead divider.
 * Synthetic sinus rhythm built from Gaussian P/QRS/T components,
 * rendered like a bedside monitor (trace overwrites itself behind a
 * small gap). Static when the user prefers reduced motion.
 */
(function () {
  var canvas = document.getElementById("ecg");
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext("2d");

  var SPEED = 70;   // px per second
  var GAP = 18;     // erased gap ahead of the cursor, px
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  var darkMode = window.matchMedia("(prefers-color-scheme: dark)");

  var width = 0, height = 0, dpr = 1;
  var buf = null;            // y value (normalised) per x pixel
  var cursor = 0;            // current x position (float)
  var beatT = 0;             // seconds into current beat
  var rr = 1.0;              // current RR interval, seconds
  var color = "#b3262e";
  var last = null;

  // Each wave: [centre (s), amplitude, width (s)]
  var WAVES = [
    [0.12, 0.10, 0.022],  // P
    [0.235, -0.08, 0.007], // Q
    [0.26, 1.00, 0.009],  // R
    [0.285, -0.22, 0.008], // S
    [0.50, 0.24, 0.040]   // T
  ];

  function nextRR() {
    // ~62–72 bpm with gentle variability
    return 0.83 + Math.random() * 0.14;
  }

  function sample(t) {
    var y = 0;
    for (var i = 0; i < WAVES.length; i++) {
      var w = WAVES[i], d = (t - w[0]) / w[2];
      y += w[1] * Math.exp(-0.5 * d * d);
    }
    return y;
  }

  function step() {
    var y = sample(beatT);
    beatT += 1 / SPEED;
    if (beatT >= rr) { beatT -= rr; rr = nextRR(); }
    return y;
  }

  function readColor() {
    var c = getComputedStyle(document.documentElement).getPropertyValue("--ecg-color");
    if (c) color = c.trim();
  }

  function resize() {
    dpr = window.devicePixelRatio || 1;
    width = Math.max(1, Math.round(canvas.clientWidth));
    height = Math.max(1, Math.round(canvas.clientHeight));
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    buf = new Float32Array(width);
    for (var x = 0; x < width; x++) buf[x] = step();
    cursor = 0;
  }

  function toY(v) {
    var baseline = height * 0.68;
    return baseline - v * height * 0.58;
  }

  function strokeRange(a, b) {
    if (b <= a) return;
    ctx.beginPath();
    ctx.moveTo(a, toY(buf[a]));
    for (var x = a + 1; x < b; x++) ctx.lineTo(x, toY(buf[x]));
    ctx.stroke();
  }

  function draw(animated) {
    ctx.clearRect(0, 0, width, height);
    ctx.lineWidth = 1.25;
    ctx.lineJoin = "round";
    ctx.strokeStyle = color;

    if (!animated) { strokeRange(0, width); return; }

    var c = Math.floor(cursor);
    strokeRange(0, c);
    strokeRange(Math.min(width, c + GAP), width);

    // soft leading dot
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.arc(c, toY(buf[Math.max(0, c - 1)]), 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function frame(now) {
    if (reduceMotion.matches) { draw(false); last = null; return; }
    if (last === null) last = now;
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;

    var target = cursor + dt * SPEED;
    for (var x = Math.floor(cursor); x < Math.floor(target); x++) {
      buf[x % width] = step();
    }
    cursor = target % width;
    draw(true);
    requestAnimationFrame(frame);
  }

  function start() {
    readColor();
    resize();
    last = null;
    if (reduceMotion.matches) draw(false);
    else requestAnimationFrame(frame);
  }

  var resizeTimer;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      if (Math.round(canvas.clientWidth) !== width) {
        resize();
        if (reduceMotion.matches) draw(false);
      }
    }, 150);
  });

  function onChange(mq, fn) {
    if (mq.addEventListener) mq.addEventListener("change", fn);
    else if (mq.addListener) mq.addListener(fn);
  }
  onChange(darkMode, function () { readColor(); if (reduceMotion.matches) draw(false); });
  onChange(reduceMotion, function () { last = null; if (reduceMotion.matches) draw(false); else requestAnimationFrame(frame); });

  start();
})();
