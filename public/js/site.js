/* riverjiang.com — theme toggle + decorative ECG strip */
(function () {
  "use strict";

  var root = document.documentElement;
  var darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
  var motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

  function onChange(mq, fn) {
    if (mq.addEventListener) mq.addEventListener("change", fn);
    else if (mq.addListener) mq.addListener(fn);
  }

  /* ---------------- Theme: auto (follows device) / light / dark ---------------- */

  var buttons = Array.prototype.slice.call(document.querySelectorAll("[data-theme-choice]"));

  function storedChoice() {
    try {
      var t = localStorage.getItem("theme-choice");
      return t === "light" || t === "dark" ? t : "auto";
    } catch (e) { return "auto"; }
  }

  var themeMetas = Array.prototype.slice.call(document.querySelectorAll('meta[name="theme-color"]'));
  themeMetas.forEach(function (m) { m.setAttribute("data-default", m.getAttribute("content")); });
  var THEME_COLORS = { light: "#fbf8f4", dark: "#0b0d0c" };

  function applyTheme(choice) {
    themeMetas.forEach(function (m) {
      m.setAttribute("content", THEME_COLORS[choice] || m.getAttribute("data-default"));
    });
    if (choice === "auto") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", choice);
    buttons.forEach(function (b) {
      b.setAttribute("aria-checked", b.getAttribute("data-theme-choice") === choice ? "true" : "false");
    });
    if (strip) strip.restyle();
  }

  buttons.forEach(function (b) {
    b.addEventListener("click", function () {
      var choice = b.getAttribute("data-theme-choice");
      try {
        if (choice === "auto") localStorage.removeItem("theme-choice");
        else localStorage.setItem("theme-choice", choice);
      } catch (e) {}
      applyTheme(choice);
    });
  });
  onChange(darkQuery, function () { if (strip) strip.restyle(); });

  /* ---------------- ECG strip (decorative) ----------------
   * A stylised, randomly chosen rhythm swept across the hero.
   * Not a simulation: shapes are simplified for looks.
   * Add ?rhythm=<key> to the URL to pick one (e.g. ?rhythm=afib).
   */

  // --- waveform building blocks (times in seconds, amplitude in "mV") ---
  function bump(c, a, l, r) { return { k: 0, c: c, a: a, l: l, r: r || l, s: c - 4 * l, e: c + 4 * (r || l) }; }
  function poly(t0, pts) {
    var abs = pts.map(function (p) { return [t0 + p[0], p[1]]; });
    return { k: 1, pts: abs, s: abs[0][0], e: abs[abs.length - 1][0] };
  }
  function scalePts(pts, m) { return pts.map(function (p) { return [p[0], p[1] * m]; }); }

  var QRS_N = [[0, 0], [0.018, -0.07], [0.04, 1], [0.062, -0.24], [0.085, 0]];
  var QRS_W = [[0, 0], [0.04, 0.32], [0.085, 1.05], [0.125, 0.12], [0.155, -0.22], [0.18, 0]];
  var QRS_D = [[0, 0], [0.045, 0.2], [0.062, 0.3], [0.082, 1], [0.102, -0.12], [0.12, 0]];
  var PACE  = [[0, 0], [0.002, 0.9], [0.005, 0]];

  function P(t, a) { return bump(t, a == null ? 0.12 : a, 0.026, 0.022); }
  function T(t, a, l, r) { var b = bump(t, a == null ? 0.28 : a, l || 0.06, r || 0.035); b.vt = true; return b; }

  // Beat factories; t = start of the beat (P onset for sinus beats).
  function sinus(t, o) {
    o = o || {};
    var pr = o.pr == null ? 0.16 : o.pr, q = t + pr, c = [];
    if (o.p !== false) c.push(P(t + 0.04, o.pa));
    c.push(poly(q, o.qrs || QRS_N));
    c.push(T(q + (o.tq || 0.27), o.ta, o.tl, o.tr));
    return c;
  }
  function narrow(q, o) {             // QRS (no P) starting at q
    o = o || {};
    var c = [poly(q, QRS_N), T(q + (o.tq || 0.25), o.ta == null ? 0.26 : o.ta)];
    if (o.retro) c.push(bump(q + o.retro, -0.08, 0.018));
    return c;
  }
  function pvc(q, pol) {
    var t = bump(q + 0.34, -0.3 * pol, 0.07, 0.05); t.vt = true;
    return [poly(q, scalePts(QRS_W, pol)), t];
  }

  // --- baselines ---
  function flat() { return 0; }
  function fib(t) {
    return 0.03 * (Math.sin(t * 33.3) + 0.8 * Math.sin(t * 45.1 + 1.3) + 0.6 * Math.sin(t * 24.7 + 2.1)) *
           (0.7 + 0.3 * Math.sin(t * 1.7));
  }
  function flutter(t) {
    var ph = (t / 0.2) % 1;
    return ph < 0.78 ? 0.06 - 0.18 * (ph / 0.78) : -0.12 + 0.18 * ((ph - 0.78) / 0.22);
  }

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function ri(a, b) { return Math.floor(rnd(a, b + 1)); }

  // Each rhythm: next(s, t) -> { c: components, dt: seconds until next call }
  var RHYTHMS = {
    pac: { name: "Sinus rhythm with PACs", next: function (s, t) {
      s.n = (s.n || 0) + 1;
      if (s.pac) { s.pac = false; return { c: sinus(t, { pa: -0.06, pr: 0.13 }), dt: 1.12 }; }
      if (s.n > 2 && Math.random() < 0.2) { s.n = 0; s.pac = true; return { c: sinus(t), dt: 0.58 }; }
      return { c: sinus(t), dt: rnd(0.9, 0.96) };
    } },
    pvc: { name: "Sinus rhythm with PVCs", next: function (s, t) {
      s.pol = s.pol || pick([1, -1]);
      if (s.pvc) { s.pvc = false; return { c: pvc(t + 0.12, s.pol), dt: 1.33 }; }
      s.n = (s.n || 0) + 1;
      if (s.n > 2 && Math.random() < 0.22) { s.n = 0; s.pvc = true; return { c: sinus(t), dt: 0.5 }; }
      return { c: sinus(t), dt: 0.92 };
    } },
    bigeminy: { name: "Ventricular bigeminy", next: function (s, t) {
      s.pol = s.pol || pick([1, -1]);
      s.i = (s.i || 0) + 1;
      return s.i % 2 ? { c: sinus(t), dt: 0.5 } : { c: pvc(t + 0.12, s.pol), dt: 1.3 };
    } },
    trigeminy: { name: "Ventricular trigeminy", next: function (s, t) {
      s.pol = s.pol || pick([1, -1]);
      s.i = ((s.i || 0) + 1) % 3;
      if (s.i === 1) return { c: sinus(t), dt: 0.9 };
      if (s.i === 2) return { c: sinus(t), dt: 0.5 };
      return { c: pvc(t + 0.12, s.pol), dt: 1.3 };
    } },
    nsvt: { name: "Non-sustained VT", next: function (s, t) {
      s.pol = s.pol || pick([1, -1]);
      if (s.run > 0) { s.run--; return { c: pvc(t, s.pol), dt: s.run ? 0.34 : 1.2 }; }
      s.n = (s.n || 0) + 1;
      if (s.n > 3 && Math.random() < 0.3) { s.n = 0; s.run = ri(4, 9); return { c: sinus(t), dt: 0.62 }; }
      return { c: sinus(t), dt: 0.86 };
    } },
    afib: { name: "Atrial fibrillation", base: fib, next: function (s, t) {
      return { c: narrow(t), dt: Math.random() < 0.3 ? rnd(0.4, 0.55) : rnd(0.55, 1.1) };
    } },
    flutter: { name: "Atrial flutter", base: flutter, next: function (s, t) {
      if (s.ratio == null) s.ratio = pick([2, 4, 0]);       // 0 = variable block
      var k = s.ratio || pick([2, 3, 4, 4]);
      return { c: narrow(t + 0.06, { ta: 0.06 }), dt: k * 0.2 };
    } },
    junctional: { name: "Junctional rhythm", next: function (s, t) {
      return { c: narrow(t, { retro: 0.13 }), dt: 1.15 };
    } },
    avrt: { name: "Orthodromic AVRT", next: function (s, t) {
      if (s.run > 0) { s.run--; return { c: narrow(t, { retro: 0.12, ta: 0.16, tq: 0.2 }), dt: s.run ? 0.31 : 1.3 }; }
      s.n = (s.n || 0) + 1;
      if (s.n > 2 && Math.random() < 0.35) { s.n = 0; s.run = ri(10, 22); return { c: sinus(t), dt: 0.55 }; }
      return { c: sinus(t), dt: 0.9 };
    } },
    wpw: { name: "Ventricular pre-excitation", next: function (s, t) {
      return { c: sinus(t, { pr: 0.07, qrs: QRS_D, ta: 0.18, tq: 0.3 }), dt: 0.9 };
    } },
    longqt: { name: "Long QT", next: function (s, t) {
      return { c: sinus(t, { tq: 0.46, ta: 0.26, tl: 0.09, tr: 0.06 }), dt: 1.12 };
    } },
    wenckebach: { name: "Mobitz I (Wenckebach)", next: function (s, t) {
      var prs = [0.16, 0.26, 0.32];
      s.i = ((s.i == null ? -1 : s.i) + 1) % 4;
      if (s.i === 3) return { c: [P(t + 0.04)], dt: 0.85 };
      var pr = prs[s.i];
      return { c: sinus(t, { pr: pr }), dt: 0.85 };
    } },
    chb: { name: "Complete heart block", next: function (s, t) {
      // Chunks of 2 s: atria at ~80 bpm, wide escape at ~38 bpm, independent.
      var c = [], dt = 2;
      s.pa = s.pa == null ? 0.2 : s.pa;
      s.v = s.v == null ? 0.6 : s.v;
      while (s.pa < dt) { c.push(P(t + s.pa)); s.pa += 0.75; }
      s.pa -= dt;
      while (s.v < dt) { c = c.concat(pvc(t + s.v, 1)); s.v += 1.6; }
      s.v -= dt;
      return { c: c, dt: dt };
    } },
    paced: { name: "Ventricular paced rhythm", next: function (s, t) {
      return { c: [poly(t, PACE)].concat(pvc(t + 0.01, -1)), dt: 0.86 };
    } },
    sinus: { name: "Sinus rhythm", hidden: true, next: function (s, t) {
      return { c: sinus(t), dt: rnd(0.92, 0.98) };
    } },
    sinusarrhythmia: { name: "Sinus arrhythmia", next: function (s, t) {
      s.ph = (s.ph || 0) + 0.9;
      return { c: sinus(t), dt: 0.95 + 0.22 * Math.sin(s.ph * 1.2) };
    } }
  };

  function chooseRhythm() {
    var keys = Object.keys(RHYTHMS).filter(function (k) { return !RHYTHMS[k].hidden; });
    var m = /[?&]rhythm=([a-z]+)/.exec(location.search);
    if (m && RHYTHMS[m[1]]) return m[1];
    var prev = null;
    try { prev = sessionStorage.getItem("rhythm"); } catch (e) {}
    var k;
    do { k = pick(keys); } while (k === prev && keys.length > 1);
    try { sessionStorage.setItem("rhythm", k); } catch (e) {}
    return k;
  }

  var strip = (function () {
    var canvas = document.getElementById("ecg");
    if (!canvas || !canvas.getContext) return null;
    var ctx = canvas.getContext("2d");

    var key = chooseRhythm(), rhythm = RHYTHMS[key];
    var stripEl = canvas.parentNode;
    stripEl.setAttribute("data-rhythm", key);
    stripEl.setAttribute("title", rhythm.name);

    var w = 0, h = 0, g = 8, dpr = 1, speed = 200, unit = 56, mid = 0;
    var buf = null, head = 0, last = null, raf = null;
    var style = { trace: "#000", glow: 0 };

    // Signal generator. Beats are scheduled ~3 s ahead of the sweep head; a shock
    // discards everything scheduled after the instant it lands and queues what follows.
    var state = {}, comps = [], tau = 0, nextAt = 0, queue = [];
    var segs = [{ from: -1e9, fn: rhythm.base || flat, mode: null }];   // baseline + mode timeline

    function setSeg(from, fn, mode) { segs.push({ from: from, fn: fn || flat, mode: mode || null }); }
    function segAt(t) {
      for (var i = segs.length - 1; i > 0; i--) if (segs[i].from <= t) return segs[i];
      return segs[0];
    }

    function schedule(until) {
      while (nextAt < until) {
        if (queue.length) {
          var it = queue[0];
          if (!it.repeat) queue.shift();
          if (it.act) it.act(nextAt);
          if (it.base !== undefined) setSeg(nextAt, it.base, it.mode);
          if (it.c) comps = comps.concat(it.c(nextAt));
          nextAt += it.dt;
        } else {
          var r = rhythm.next(state, nextAt);
          comps = comps.concat(r.c);
          nextAt += r.dt;
        }
      }
    }
    function evalComp(c, t) {
      if (t < c.s || t > c.e) return 0;
      if (c.k === 0) {
        var d = t - c.c, z = d / (d < 0 ? c.l : c.r);
        return c.a * Math.exp(-0.5 * z * z);
      }
      if (c.k === 2) return c.a * Math.exp(-(t - c.s) / c.tc);
      var p = c.pts;
      for (var i = 1; i < p.length; i++) {
        if (t <= p[i][0]) {
          var f = (t - p[i - 1][0]) / (p[i][0] - p[i - 1][0] || 1);
          return p[i - 1][1] + f * (p[i][1] - p[i - 1][1]);
        }
      }
      return 0;
    }
    function valueAt(t) {
      var v = 0;
      for (var i = 0; i < comps.length; i++) v += evalComp(comps[i], t);
      return v;
    }
    // One pixel spans several ms; keep the peak so spikes and R waves never alias away.
    function sample() {
      schedule(tau + 3);
      var step = 1 / speed, best = 0;
      for (var j = 0; j < 4; j++) {
        var v = valueAt(tau + step * j / 4);
        if (Math.abs(v) > Math.abs(best)) best = v;
      }
      var out = segAt(tau).fn(tau) + best;
      tau += step;
      if (comps.length > 40) comps = comps.filter(function (c) { return c.e > tau - 0.1; });
      while (segs.length > 2 && segs[2].from <= tau - 0.5) segs.splice(1, 1);
      return out;
    }

    /* ---------- Easter egg: tap the strip to deliver a shock ---------- */

    var TACHY = { afib: 1, flutter: 1, avrt: 1 };   // shock converts these to sinus
    var lastShock = -1e9, ICD_DELAY = 9;              // untreated VF gets an "ICD" shock

    function expo(t0, a, tc) { return { k: 2, a: a, tc: tc, s: t0, e: t0 + tc * 6 }; }

    function vfBase() {
      var p1 = rnd(0, 6), p2 = rnd(0, 6), p3 = rnd(0, 6);
      var f1 = rnd(4.6, 5.6), f2 = rnd(3.2, 4.2), f3 = rnd(6.4, 7.8), t0 = null;
      return function (t) {
        if (t0 === null) t0 = t;
        var amp = 0.62 * Math.max(0.45, Math.exp(-(t - t0) / 25)) * (0.65 + 0.35 * Math.sin(t * 1.3 + p1));
        return amp * (Math.sin(6.283 * f1 * t + p1) + 0.55 * Math.sin(6.283 * f2 * t + p2) +
                      0.35 * Math.sin(6.283 * f3 * t + p3)) / 1.4;
      };
    }
    function tdpBase() {           // torsades: polymorphic VT twisting about the baseline
      var f = rnd(3.6, 4.4), tw = rnd(1.8, 2.6), ph = rnd(0, 6);
      return function (t) {
        var s = Math.sin(6.283 * f * t), shaped = (s < 0 ? -1 : 1) * Math.pow(Math.abs(s), 0.6);
        return Math.sin(6.283 * t / tw + ph) * shaped;
      };
    }

    // Beat used while recovering: matches the patient's own conduction.
    function beat(t) {
      if (key === "wpw") return sinus(t, { pr: 0.07, qrs: QRS_D, ta: 0.18, tq: 0.3 });
      if (key === "longqt") return sinus(t, { tq: 0.46, ta: 0.26, tl: 0.09, tr: 0.06 });
      return sinus(t);
    }
    function pause(d) { return { dt: d, base: flat }; }
    function rep(n, make) { var a = []; for (var i = 0; i < n; i++) a.push(make(i, n)); return a; }
    function ramp(from, to, n) {   // sinus rate recovering from rr=from to rr=to over n beats
      return rep(n, function (i) { return { c: beat, dt: from + (to - from) * i / Math.max(1, n - 1) }; });
    }
    function vf() { return [{ base: vfBase(), mode: "vf", dt: 0.5 }, { dt: 0.5, repeat: true }]; }
    function torsades() {
      var a = [{ base: tdpBase(), mode: "tdp", dt: rnd(3, 7) }];
      if (Math.random() < 0.65) return a.concat([pause(rnd(1, 2))], ramp(1.35, 1.12, 4));  // self-terminates
      return a.concat(vf());                                                             // degenerates
    }

    var OUTCOMES = {
      // Post-shock pause, junctional escape, then sinus node recovers.
      junctional: function () {
        return [pause(rnd(1.4, 2.8))]
          .concat(rep(ri(2, 4), function () { return { c: function (t) { return narrow(t, { retro: 0.13 }); }, dt: rnd(1.3, 1.5) }; }))
          .concat(ramp(1.25, 0.95, 6));
      },
      // Transient sinus bradycardia that warms back up.
      brady: function () { return [pause(rnd(0.7, 1.3))].concat(ramp(rnd(1.5, 1.8), 0.95, ri(7, 10))); },
      // Prompt return of sinus with a little post-shock ectopy.
      prompt: function () {
        var pol = pick([1, -1]), a = [pause(rnd(0.6, 1)), { c: beat, dt: 1 }];
        if (Math.random() < 0.5) a.push({ c: beat, dt: 0.5 }, { c: function (t) { return pvc(t + 0.12, pol); }, dt: 1.35 });
        else a.push({ c: beat, dt: 0.6 }, { c: function (t) { return sinus(t, { pa: -0.06, pr: 0.13 }); }, dt: 1.1 });
        return a.concat(ramp(0.95, 0.95, 2));
      },
      // Post-shock ventricular ectopy: couplet to a short run of NSVT.
      ectopy: function () {
        var pol = pick([1, -1]), n = ri(2, 6);
        return [pause(0.45)]
          .concat(rep(n, function (i) { return { c: function (t) { return pvc(t, pol); }, dt: i < n - 1 ? 0.36 : 1.2 }; }))
          .concat(ramp(1.1, 0.95, 4));
      },
      // Transient complete heart block, then 2:1, then 1:1 conduction.
      avblock: function () {
        var st = { pa: 0.1, v: 0.9 };
        var a = [pause(rnd(0.8, 1.2))].concat(rep(ri(3, 5), function () {
          return { c: function (t) { return RHYTHMS.chb.next(st, t).c; }, dt: 2 };
        }));
        a = a.concat(rep(3, function () { return { c: function (t) { return [P(t + 0.04)]; }, dt: 0.75 }; })
          .reduce(function (acc, p) { return acc.concat([p, { c: beat, dt: 0.75 }]); }, []));
        return a.concat(ramp(0.85, 0.93, 3));
      },
      // Shock-induced atrial fibrillation that spontaneously converts.
      af: function () {
        return [{ dt: 0.5, base: fib }]
          .concat(rep(ri(10, 16), function () { return { c: function (t) { return narrow(t); }, dt: rnd(0.42, 0.85) }; }))
          .concat([pause(rnd(1.2, 1.8))], ramp(1.2, 0.95, 5));
      },
      // Slow idioventricular escape until the sinus node takes over.
      idio: function () {
        return [pause(rnd(1.5, 2.5))]
          .concat(rep(ri(3, 5), function () { return { c: function (t) { return pvc(t, 1); }, dt: rnd(1.5, 1.8) }; }))
          .concat(ramp(1.3, 0.95, 6));
      }
    };
    function weighted(table) {
      var total = 0, k;
      for (k in table) total += table[k];
      var r = Math.random() * total;
      for (k in table) { r -= table[k]; if (r <= 0) return k; }
      return k;
    }

    function shock(force) {
      if (motionQuery.matches) return;
      var now = performance.now();
      if (!force && now - lastShock < 1200) return;      // capacitor recharging
      lastShock = now;

      var t = tau, mode = segAt(t).mode;
      // Vulnerable period: T-wave upslope through just past the peak (widened a little so a tap can hit it).
      var vulnerable = comps.some(function (c) { return c.vt && t > c.c - 2.2 * c.l && t < c.c + 1.0 * c.r; });

      // Discard the future, lay down the shock artefact (off-scale spike, then amplifier recovery).
      comps = comps.filter(function (c) { return c.s < t; });
      segs = segs.filter(function (s) { return s.from <= t; });
      setSeg(t, flat, "shock");
      comps.push(poly(t, [[0, 0], [0.004, 3.2], [0.012, -2.8], [0.03, -1.3]]), expo(t + 0.03, -1.3, 0.16));
      nextAt = t + 0.08;

      var arrest = mode === "vf" || mode === "tdp";
      if (TACHY[key]) {                                   // cardioverted
        key = "sinus";
        stripEl.setAttribute("data-rhythm", key);
        stripEl.setAttribute("title", RHYTHMS[key].name);
      }
      var plan, label;
      if (arrest) {
        label = Math.random() < 0.15 ? "vf" : weighted({ junctional: 25, brady: 20, idio: 15, prompt: 10, ectopy: 10, avblock: 12, af: 8 });
        plan = label === "vf" ? vf() : OUTCOMES[label]();   // 15%: refractory VF, shock again
      } else if (vulnerable) {                            // R-on-T
        label = key === "longqt" ? "torsades" : "vf";
        plan = label === "vf" ? vf() : torsades();
      } else if (key === "paced") {
        label = "noncapture";
        plan = rep(ri(2, 3), function () { return { c: function (tt) { return [poly(tt, PACE)]; }, dt: 0.86 }; }); // transient loss of capture
      } else {
        label = weighted({ junctional: 22, brady: 20, prompt: 20, ectopy: 12, avblock: 10, af: 8, idio: 8 });
        plan = OUTCOMES[label]();
      }
      stripEl.setAttribute("data-shock", label);
      queue = plan.concat([{ dt: 0, base: RHYTHMS[key].base || flat, act: function () { rhythm = RHYTHMS[key]; state = {}; } }]);

      stripEl.classList.remove("is-shocked");
      void stripEl.offsetWidth;
      stripEl.classList.add("is-shocked");
      if (navigator.vibrate) { try { navigator.vibrate(35); } catch (e) {} }
    }
    stripEl.addEventListener("click", function () { shock(false); });

    function readStyle() {
      var cs = getComputedStyle(root);
      style.trace = cs.getPropertyValue("--trace").trim() || "#000";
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
      // Grid-aligned: one small box = g px. Baseline is placed so a typical
      // complex (R up, small S/T down) sits visually centred in the 20-box strip (the
      // canvas bleeds 8 boxes above and 12 below it, like the grid).
      unit = g * 6;              // px per "mV" (stylised, not 10 mm/mV)
      mid = g * 21 + 0.5;      // canvas starts 8 boxes above the strip
      speed = g * 25;            // 25 mm/s
      buf = new Float32Array(w);
      for (var x = 0; x < w; x++) buf[x] = sample();
      head = 0;
    }

    function y(v) { return mid - v * unit; }

    function path(a, b) {
      a = Math.max(0, Math.floor(a)); b = Math.min(w - 1, Math.ceil(b));
      if (b <= a) return;
      ctx.beginPath();
      ctx.moveTo(a, y(buf[a]));
      for (var x = a + 1; x <= b; x++) ctx.lineTo(x, y(buf[x]));
      ctx.stroke();
    }
    function pathCirc(a, b) {        // [a, b] on the circular buffer
      while (a < 0) { a += w; b += w; }
      while (a >= w) { a -= w; b -= w; }
      if (b < w) { path(a, b); return; }
      path(a, w - 1);
      path(0, b - w);
    }

    function draw(animated) {
      ctx.clearRect(0, 0, w, h);
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = style.trace;
      ctx.fillStyle = style.trace;
      if (style.glow) { ctx.shadowColor = style.trace; ctx.shadowBlur = style.glow; }

      if (!animated) {
        ctx.globalAlpha = 0.9;
        path(0, w - 1);
      } else {
        // Newest trace is solid; the oldest quarter dissolves before the head overwrites it.
        // hx = newest written sample; head itself still holds last sweep's data.
        var hx = (Math.floor(head) - 1 + w) % w, gap = Math.round(g * 3);
        var len = w - gap, fade = len * 0.3, solid = len - fade, steps = 24, seg = fade / steps;
        ctx.globalAlpha = 1;
        pathCirc(hx - solid, hx);
        for (var i = 0; i < steps; i++) {
          var b = hx - solid - i * seg;
          var k = 1 - (i + 1) / steps;
          ctx.globalAlpha = k * k;
          pathCirc(b - seg, b);
        }
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(hx, y(buf[hx]), 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
    }

    function frame(now) {
      raf = null;
      if (motionQuery.matches) return;
      if (last === null) last = now;
      var dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      var adv = dt * speed;
      var from = Math.floor(head), to = Math.floor(head + adv);
      for (var x = from; x < to; x++) buf[x % w] = sample();
      head = (head + adv) % w;
      var sg = segAt(tau);
      if (sg.mode === "vf" && tau - sg.from > ICD_DELAY) shock(true);
      draw(true);
      tick();
    }
    function tick() {
      if (raf === null && !motionQuery.matches && !document.hidden) raf = requestAnimationFrame(frame);
    }
    function render() {
      if (motionQuery.matches) {
        if (raf !== null) { cancelAnimationFrame(raf); raf = null; }
        draw(false);
      }
      else { last = null; tick(); }
    }

    readStyle();
    layout();
    render();

    // Re-measure whenever the canvas size changes. This also covers the first
    // paint on slow loads (e.g. iOS Safari), where the script can run before the
    // stylesheet applies and would otherwise lay out a default 300x150 canvas.
    var resizeTimer;
    function relayout() {
      readStyle();
      if (Math.round(canvas.clientWidth) !== w || Math.round(canvas.clientHeight) !== h) { layout(); render(); }
      else if (motionQuery.matches) draw(false);
    }
    function relayoutSoon() { clearTimeout(resizeTimer); resizeTimer = setTimeout(relayout, 150); }
    if (window.ResizeObserver) new ResizeObserver(relayoutSoon).observe(canvas);
    window.addEventListener("resize", relayoutSoon);
    window.addEventListener("load", relayout);
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) { last = null; tick(); }
    });
    onChange(motionQuery, render);

    return {
      restyle: function () { readStyle(); if (motionQuery.matches) draw(false); }
    };
  })();

  applyTheme(storedChoice());
})();
