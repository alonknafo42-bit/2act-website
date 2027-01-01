/* The challenge as a place: a small world seen from above at an angle, the
   running route through it with its 12 stations, and one figure per woman
   standing where she is. Drawn by hand on a canvas, no library.
   Coordinates: x runs along the route (start at +X), z across it, y is up. */
(function () {
  "use strict";
  var LEN = 17, WID = 9, STATIONS = 12, reduce = matchMedia("(prefers-reduced-motion: reduce)");
  var POND = { x: -6.4, z: 5.9, r: 1.7 };

  var THEME = {
    light: { top: ["#F7F8F3", "#E3EADB"], side: "#BFCBB3", side2: "#A9B79C", under: "rgba(62,74,56,.22)", hill: ["#EDF2E6", "#CBD8BF"], water: ["#D5E6E8", "#B4D0D5"],
      tree: [["#B9CFA6", "#7F9D6B"], ["#CBDDBB", "#93AE80"]], trunk: "#A89682", road: "#C4DBB6", roadSide: "#9DB98D", live: "#3F8A4B", liveSide: "#2C6636", dash: "rgba(255,255,255,.9)",
      pad: ["#FFFFFF", "#E4E9DE"], num: "#8E9B82", padSide: "#B8C4AD", padOn: ["#57A563", "#3F8A4B"], padOnSide: "#2C6636", gate: "#1F251C", shadow: "rgba(40,52,34,.2)", ring: "#1F251C" },
    dark: { top: ["#2B3525", "#1D2519"], side: "#151B12", side2: "#10150E", under: "rgba(0,0,0,.5)", hill: ["#35412D", "#222B1D"], water: ["#2C4347", "#1F3135"],
      tree: [["#5B7549", "#33452A"], ["#6B8657", "#3B4F31"]], trunk: "#4A4034", road: "#46583B", roadSide: "#2B3724", live: "#8FD07F", liveSide: "#4C7F44", dash: "rgba(20,24,15,.65)",
      pad: ["#4A5841", "#37432F"], num: "#93A286", padSide: "#1D2418", padOn: ["#A6E096", "#86C777"], padOnSide: "#4C7F44", gate: "#F3F1EA", shadow: "rgba(0,0,0,.38)", ring: "#F3F1EA" }
  };
  var SKIN = {
    "new": { light: ["#F0936B", "#C9562F"], dark: ["#FFB08C", "#DB6E45"] },
    returning: { light: ["#6E8FC9", "#3D5E9C"], dark: ["#A6C2F2", "#6489C6"] },
    converted: { light: ["#F6C453", "#C98A12"], dark: ["#FFDA80", "#E0A32B"] },
    member: { light: ["#B9BDB2", "#8B9184"], dark: ["#8E9686", "#666D60"] }
  };

  // ── The route ──────────────────────────────────────────────────────────────
  function road(t) { // t: 0 start … 1 finish
    return { x: LEN - 3.6 - t * (LEN * 2 - 6.2), z: Math.sin(t * Math.PI * 3.1 - .25) * 5.1 * Math.min(1, .35 + t * 2.6) };
  }
  function normal(t) {
    var a = road(t - .002), b = road(t + .002), dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
    return { x: -dz / l, z: dx / l };
  }
  function stationT(n) { return .17 + .83 * n / STATIONS - (n ? 0 : .05); } // 0 = the start line
  function rng(seed) { return function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }

  var START = { x: LEN - 3.3, z: road(0).z };

  var SCENERY = (function () {
    var r = rng(77), out = [], i, tries = 0;
    var hills = [{ x: 3.4, z: -6.3, r: 2.3, h: .8 }, { x: -13.9, z: -6.2, r: 1.9, h: .7 }];
    hills.forEach(function (h) { out.push({ k: "hill", x: h.x, z: h.z, r: h.r, h: h.h }); });
    while (out.length < 120 && tries++ < 4000) {
      var x = (r() * 2 - 1) * (LEN - 1), z = (r() * 2 - 1) * (WID - .8), ok = true;
      for (i = 0; i <= 60 && ok; i++) { var p = road(i / 60); if (Math.hypot(p.x - x, p.z - z) < 2.1) ok = false; }
      if (x > LEN - 8.6 && Math.abs(z - START.z) < 5.4) ok = false;
      if (Math.hypot(x - POND.x, (z - POND.z) * 1.5) < POND.r + .7) ok = false;
      if (r() > .35 + .65 * Math.abs(Math.sin(x * .9) * Math.cos(z * 1.3))) ok = false;
      if (ok) out.push({ k: "tree", x: x, z: z, s: .5 + r() * .45, v: r() > .5 ? 1 : 0 });
    }
    return out;
  })();

  function ChallengeMap(canvas, labels, on) {
    var ctx = canvas.getContext("2d"), dpr = 1, W = 0, H = 0, dark = false;
    var view = { a: 0, e: 0, s: 20, cx: 0, cy: 0, zoom: 1, px: 0, py: 0 }, inset = { t: 0, r: 0, b: 0, l: 0 };
    var people = [], pos = new Map(), plan = 0, selected = null, raf = 0, last = 0, hits = [], chips = [], vel = null;

    function P(x, y, z) {
      var c = Math.cos(view.a), s = Math.sin(view.a), S = view.s * view.zoom;
      return [view.cx + view.px + (x * c - z * s) * S, view.cy + view.py + ((x * s + z * c) * Math.sin(view.e) - y * Math.cos(view.e)) * S];
    }
    function depth(o) { return o.x * Math.sin(view.a) + o.z * Math.cos(view.a); }

    function fit() {
      var box = canvas.getBoundingClientRect(); W = box.width; H = box.height; if (!W || !H) return;
      dpr = Math.min(window.devicePixelRatio || 1, 2.5); canvas.width = W * dpr; canvas.height = H * dpr;
      var w = W - inset.l - inset.r, h = H - inset.t - inset.b, tall = h > w * .95;
      view.a = tall ? 1.36 : -.16; view.e = tall ? .84 : .8; view.s = 1; view.cx = view.cy = 0; var z = view.zoom, px = view.px, py = view.py;
      view.zoom = 1; view.px = view.py = 0;
      var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (c) { [-1.2, 1.6].forEach(function (y) { var p = P(c[0] * LEN, y, c[1] * WID); x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }); });
      view.s = Math.min(w / (x1 - x0), h / (y1 - y0)) * (tall ? 1.06 : 1.02);
      view.cx = inset.l + w / 2 - (x0 + x1) / 2 * view.s; view.cy = inset.t + h / 2 - (y0 + y1) / 2 * view.s;
      view.zoom = z; view.px = px; view.py = py; draw();
    }

    // ── Drawing ──────────────────────────────────────────────────────────────
    function poly(pts, fill) { ctx.beginPath(); pts.forEach(function (p, i) { i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); }
    function disc(x, y, z, r, fill) {
      var c = P(x, y, z), S = view.s * view.zoom; ctx.beginPath(); ctx.ellipse(c[0], c[1], r * S, r * S * Math.sin(view.e), 0, 0, 7); ctx.fillStyle = fill; ctx.fill(); return c;
    }
    function grad(x0, y0, x1, y1, c) { var g = ctx.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, c[0]); g.addColorStop(1, c[1]); return g; }
    function slab(y, grow) {
      var out = [], R = 3.4, i, q, cs = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
      for (q = 0; q < 4; q++) for (i = 0; i <= 12; i++) {
        var an = (q + i / 12) * Math.PI / 2; out.push(P(cs[q][0] * (LEN - R) + Math.cos(an) * (R + grow), y, cs[q][1] * (WID - R) + Math.sin(an) * (R + grow)));
      }
      return out;
    }
    function ribbon(t0, t1, w, y) {
      var a = [], b = [], n = Math.max(2, Math.ceil((t1 - t0) * 150));
      for (var i = 0; i <= n; i++) { var t = t0 + (t1 - t0) * i / n, p = road(t), m = normal(t); a.push(P(p.x + m.x * w, y, p.z + m.z * w)); b.unshift(P(p.x - m.x * w, y, p.z - m.z * w)); }
      return a.concat(b);
    }
    function plaza(y) { // the paved square where everyone waits before the start
      var out = [], i; for (i = 0; i < 40; i++) { var an = i / 40 * Math.PI * 2, c = Math.cos(an), d = Math.sin(an); out.push(P(START.x + Math.sign(c) * Math.pow(Math.abs(c), .5) * 2.7, y, START.z + Math.sign(d) * Math.pow(Math.abs(d), .5) * 4.5)); } return out;
    }
    function platform(x, z, r, on, n) {
      var c = T(); disc(x + .22, .01, z + .18, r * 1.06, c.shadow); for (var y = 0; y < .3; y += .06) disc(x, y, z, r, on ? c.padOnSide : c.padSide);
      var p = P(x, .3, z), S = view.s * view.zoom * r; disc(x, .3, z, r, grad(p[0] - S, p[1] - S, p[0] + S, p[1] + S, on ? c.padOn : c.pad));
      if (n && n < STATIONS) { ctx.save(); ctx.translate(p[0], p[1]); ctx.scale(1, Math.sin(view.e)); ctx.font = "800 " + S * 1.05 + "px Heebo, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = on ? (dark ? "#14200F" : "#FFFFFF") : c.num; ctx.fillText(String(n), 0, S * .06); ctx.restore(); }
    }
    function T() { return THEME[dark ? "dark" : "light"]; }
    function tree(o) {
      var c = T(), S = view.s * view.zoom * o.s, b = P(o.x, 0, o.z), col = c.tree[o.v];
      ctx.beginPath(); ctx.ellipse(b[0] + S * .4, b[1] + S * .1, S * .72, S * .34, 0, 0, 7); ctx.fillStyle = c.shadow; ctx.fill();
      ctx.fillStyle = c.trunk; ctx.fillRect(b[0] - S * .07, b[1] - S * .5, S * .14, S * .5);
      var g = ctx.createRadialGradient(b[0] - S * .25, b[1] - S * 1.3, S * .05, b[0], b[1] - S * .95, S * .85); g.addColorStop(0, col[0]); g.addColorStop(1, col[1]);
      ctx.fillStyle = g; ctx.beginPath();
      if (o.v) { ctx.moveTo(b[0], b[1] - S * 1.95); ctx.quadraticCurveTo(b[0] + S * .72, b[1] - S * .5, b[0] + S * .5, b[1] - S * .38); ctx.quadraticCurveTo(b[0], b[1] - S * .2, b[0] - S * .5, b[1] - S * .38); ctx.quadraticCurveTo(b[0] - S * .72, b[1] - S * .5, b[0], b[1] - S * 1.95); }
      else ctx.ellipse(b[0], b[1] - S * .95, S * .58, S * .66, 0, 0, 7);
      ctx.fill();
    }
    function hill(o) {
      var c = T(), b = P(o.x, 0, o.z), S = view.s * view.zoom, rx = o.r * S, h = o.h * S;
      ctx.beginPath(); ctx.ellipse(b[0], b[1], rx, rx * Math.sin(view.e), 0, 0, Math.PI); ctx.bezierCurveTo(b[0] - rx, b[1] - h * 1.5, b[0] - rx * .4, b[1] - h * 2, b[0], b[1] - h * 2); ctx.bezierCurveTo(b[0] + rx * .4, b[1] - h * 2, b[0] + rx, b[1] - h * 1.5, b[0] + rx, b[1]);
      ctx.fillStyle = grad(b[0] - rx * .7, b[1] - h * 2, b[0] + rx * .6, b[1] + rx * .6, c.hill); ctx.fill();
    }
    function figure(o) {
      var p = o.p, S = view.s * view.zoom * o.s, b = P(o.x, o.y, o.z), col = SKIN[p.skin][dark ? "dark" : "light"], on = selected === p.key;
      ctx.globalAlpha = p.dim || (selected && !on) ? .2 : 1;
      if (on) { ctx.beginPath(); ctx.ellipse(b[0], b[1], S * .62, S * .44, 0, 0, 7); ctx.lineWidth = 3; ctx.strokeStyle = T().ring; ctx.stroke(); S *= 1.25; }
      ctx.beginPath(); ctx.ellipse(b[0] + S * .2, b[1] + S * .03, S * .36, S * .17, 0, 0, 7); ctx.fillStyle = T().shadow; ctx.fill();
      ctx.fillStyle = grad(b[0] - S * .3, b[1] - S, b[0] + S * .3, b[1], col);
      ctx.beginPath(); ctx.moveTo(b[0] - S * .3, b[1] - S * .06); ctx.quadraticCurveTo(b[0], b[1] + S * .14, b[0] + S * .3, b[1] - S * .06); ctx.bezierCurveTo(b[0] + S * .26, b[1] - S * .5, b[0] + S * .2, b[1] - S * .84, b[0], b[1] - S * .84); ctx.bezierCurveTo(b[0] - S * .2, b[1] - S * .84, b[0] - S * .26, b[1] - S * .5, b[0] - S * .3, b[1] - S * .06); ctx.fill();
      var hy = b[1] - S * 1.02, g = ctx.createRadialGradient(b[0] - S * .08, hy - S * .1, S * .02, b[0], hy, S * .25); g.addColorStop(0, col[0]); g.addColorStop(1, col[1]);
      ctx.beginPath(); ctx.arc(b[0], hy, S * .23, 0, 7); ctx.fillStyle = g; ctx.fill();
      ctx.globalAlpha = 1; if (!p.dim) hits.push({ x: b[0], y: b[1] - S * .6, r: Math.max(S * .6, 14), key: p.key });
    }
    function gate(t, label) {
      var p = road(t), m = normal(t), c = T(), w = 1.35, a = P(p.x + m.x * w, 0, p.z + m.z * w), a2 = P(p.x + m.x * w, 2.1, p.z + m.z * w), b = P(p.x - m.x * w, 0, p.z - m.z * w), b2 = P(p.x - m.x * w, 2.1, p.z - m.z * w), S = view.s * view.zoom;
      ctx.strokeStyle = c.gate; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.lineWidth = S * .16; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(a2[0], a2[1]); ctx.lineTo(b2[0], b2[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      ctx.lineWidth = S * .5; ctx.beginPath(); ctx.moveTo(a2[0], a2[1]); ctx.lineTo(b2[0], b2[1]); ctx.stroke();
    }

    function draw() {
      if (!W) return; var c = T(), i; hits = []; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      ctx.save(); ctx.filter = "blur(" + Math.round(view.s * .8) + "px)"; poly(slab(-2.1, .1), c.under); ctx.restore();
      for (i = 0; i <= 10; i++) poly(slab(-1.1 + i * .11, 0), i < 5 ? c.side2 : c.side);
      var tl = P(LEN, 0, -WID), br = P(-LEN, 0, WID); poly(slab(0, 0), grad(tl[0], Math.min(tl[1], br[1]), br[0], Math.max(tl[1], br[1]), c.top));
      var w = disc(POND.x, .0, POND.z, POND.r + .22, c.hill[1]), S = view.s * view.zoom; disc(POND.x, .0, POND.z, POND.r, grad(w[0], w[1] - S * 2, w[0], w[1] + S * 2, c.water));
      for (i = 0; i <= 3; i++) poly(plaza(i * .03), i < 3 ? c.padSide : c.pad[1]);
      // the road: pale all the way, strong up to where the plan is today
      for (i = 0; i <= 4; i++) poly(ribbon(-.02, 1.02, .82, i * .045), i < 4 ? c.roadSide : c.road);
      if (plan > 0) for (i = 0; i <= 4; i++) poly(ribbon(-.02, stationT(plan), .82, i * .045), i < 4 ? c.liveSide : c.live);
      ctx.strokeStyle = c.dash; ctx.lineWidth = Math.max(1, S * .07); ctx.setLineDash([S * .4, S * .36]); ctx.beginPath();
      for (i = 0; i <= 160; i++) { var p = road(i / 160), q = P(p.x, .18, p.z); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); } ctx.stroke(); ctx.setLineDash([]);

      var items = SCENERY.map(function (o) { return { d: depth(o), f: function () { o.k === "hill" ? hill(o) : tree(o); } }; });
      for (i = 1; i <= STATIONS; i++) (function (n) { var s = road(stationT(n)); items.push({ d: depth(s) - 1.1, f: function () { platform(s.x, s.z, n === STATIONS ? 1.4 : .98, n <= plan, n); } }); })(i);
      items.push({ d: depth(road(.1)) - .6, f: function () { gate(.1); } }); items.push({ d: depth(road(.985)) - .6, f: function () { gate(.985); } });
      people.forEach(function (p) { var at = pos.get(p.key); if (at) items.push({ d: depth(at), f: function () { figure({ x: at.x, y: at.y, z: at.z, s: p.size, p: p }); } }); });
      items.sort(function (a, b) { return a.d - b.d; }); items.forEach(function (o) { o.f(); });
      place();
    }
    function place() {
      chips.forEach(function (ch) {
        var p = P(ch.x, ch.y, ch.z); ch.el.style.transform = "translate(-50%,-100%) translate(" + p[0].toFixed(1) + "px," + p[1].toFixed(1) + "px)";
      });
    }

    // ── Where everyone stands ────────────────────────────────────────────────
    function layout() {
      var at = {}; people.forEach(function (p) { (at[p.station] = at[p.station] || []).push(p); });
      Object.keys(at).forEach(function (k) {
        var n = +k, list = at[k], base = road(stationT(n)), size = list.length > 90 ? .62 : list.length > 24 ? .8 : 1, step = .58 * size;
        // The start is a crowd behind the line; a station is a ring on its platform.
        var cx = n === 0 ? START.x : base.x, cz = n === 0 ? START.z : base.z, ySq = n === 0 ? 1.35 : 1;
        list.forEach(function (p, i) {
          var r = step * Math.sqrt(i + (list.length > 1 ? .6 : 0)), an = i * 2.39996;
          p.size = size; p.tx = cx + Math.cos(an) * r * (n === 0 ? .62 : 1); p.tz = cz + Math.sin(an) * r * ySq; p.ty = n > 0 && r < 1 ? .3 : .02;
          if (n === 0) { p.tx = Math.min(p.tx, LEN - .9); p.tz = Math.max(-WID + 1, Math.min(WID - 1, p.tz)); }
        });
      });
    }
    function tick(now) {
      raf = 0; var dt = Math.min(.05, (now - last) / 1000 || .016), busy = false; last = now;
      var k = reduce.matches ? 1 : 1 - Math.exp(-dt * 8); // a critically damped follow: starts from where she is now, so it can be redirected
      people.forEach(function (p) {
        var c = pos.get(p.key); if (!c) { pos.set(p.key, { x: p.tx, y: p.ty, z: p.tz }); return; }
        ["x", "y", "z"].forEach(function (d) { c[d] += (p["t" + d] - c[d]) * k; });
        if (Math.abs(p.tx - c.x) + Math.abs(p.tz - c.z) > .01) busy = true;
      });
      if (vel) { view.px += vel.x * dt; view.py += vel.y * dt; var f = Math.exp(-dt * 5); vel.x *= f; vel.y *= f; if (Math.hypot(vel.x, vel.y) < 8) vel = null; else busy = true; }
      if (!pointers.size) { // soft edges: pulled back when dragged too far
        var lim = clampPan(), bx = lim.x - view.px, by = lim.y - view.py; if (Math.abs(bx) + Math.abs(by) > .5) { view.px += bx * k; view.py += by * k; busy = true; }
      }
      draw(); if (busy) wake();
    }
    function wake() { if (!raf) { raf = requestAnimationFrame(tick); } }
    function clampPan() { var mx = W * .5 * Math.max(0, view.zoom - .8), my = H * .5 * Math.max(0, view.zoom - .8); return { x: Math.max(-mx, Math.min(mx, view.px)), y: Math.max(-my, Math.min(my, view.py)) }; }
    function zoomAt(f, x, y) {
      var z = Math.max(1, Math.min(4, view.zoom * f)), g = z / view.zoom; view.px = (x - view.cx) - ((x - view.cx) - view.px) * g; view.py = (y - view.cy) - ((y - view.cy) - view.py) * g; view.zoom = z; wake();
    }

    // ── Touch ────────────────────────────────────────────────────────────────
    var pointers = new Map(), moved = 0, trail = [], pinch = 0;
    canvas.addEventListener("pointerdown", function (e) { canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, [e.clientX, e.clientY]); vel = null; moved = 0; trail = []; pinch = 0; });
    canvas.addEventListener("pointermove", function (e) {
      var q = pointers.get(e.pointerId); if (!q) { canvas.style.cursor = hit(e) ? "pointer" : "grab"; return; }
      var dx = e.clientX - q[0], dy = e.clientY - q[1]; pointers.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
      if (pointers.size === 2) {
        var v = Array.from(pointers.values()), d = Math.hypot(v[0][0] - v[1][0], v[0][1] - v[1][1]), b = canvas.getBoundingClientRect();
        if (pinch) zoomAt(d / pinch, (v[0][0] + v[1][0]) / 2 - b.left, (v[0][1] + v[1][1]) / 2 - b.top); pinch = d; return;
      }
      if (moved < 8) return; view.px += dx; view.py += dy; trail.push([performance.now(), e.clientX, e.clientY]); if (trail.length > 6) trail.shift(); wake();
    });
    function up(e) {
      if (!pointers.delete(e.pointerId)) return; pinch = 0;
      if (moved < 8 && e.type === "pointerup") { var h = hit(e); on.pick(h ? h.key : null); return; }
      var a = trail[0], z = trail[trail.length - 1]; if (a && z && z[0] - a[0] > 10 && performance.now() - z[0] < 60) { var s = (z[0] - a[0]) / 1000; vel = { x: (z[1] - a[1]) / s, y: (z[2] - a[2]) / s }; } wake();
    }
    canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("wheel", function (e) { e.preventDefault(); var b = canvas.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY * .002), e.clientX - b.left, e.clientY - b.top); }, { passive: false });
    function hit(e) {
      var b = canvas.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, best = null, bd = 1e9;
      hits.forEach(function (h) { var d = Math.hypot(h.x - x, h.y - y); if (d < h.r && d < bd) { bd = d; best = h; } }); return best;
    }

    new ResizeObserver(fit).observe(canvas);
    return {
      /** people: [{key, station, skin, dim}], planStation: how far the plan has opened. */
      update: function (list, planStation) {
        var keep = new Set(); people = list; plan = planStation; layout();
        list.forEach(function (p) { keep.add(p.key); }); Array.from(pos.keys()).forEach(function (k) { if (!keep.has(k)) pos.delete(k); });
        while (labels.firstChild) labels.removeChild(labels.firstChild); chips = [];
        for (var n = 0; n <= STATIONS; n++) (function (n) {
          var count = list.filter(function (p) { return p.station === n && !p.dim; }).length, s = road(stationT(n)); if (!count && n !== 0 && n !== STATIONS) return;
          var el = document.createElement("button");
          el.type = "button"; el.className = "chip" + (count ? " has" : "") + (n === 0 || n === STATIONS ? " end" : ""); el.textContent = n === 0 ? "זינוק" : n === STATIONS ? "סיום" : String(n);
          if (count) { var b = document.createElement("b"); b.textContent = count; el.appendChild(b); }
          el.setAttribute("aria-label", (n === 0 ? "בזינוק" : "תחנה " + n) + ": " + count + " משתתפות"); el.addEventListener("click", function () { on.station(n); });
          labels.appendChild(el); chips.push({ el: el, x: n === 0 ? START.x : s.x, z: n === 0 ? START.z - 1 : s.z, y: n === 0 ? 3.4 : n === STATIONS ? 3.1 : 2.2 });
        })(n);
        wake();
      },
      select: function (key) { selected = key; wake(); },
      theme: function (d) { dark = d; wake(); },
      inset: function (t, r, b, l) { inset = { t: t, r: r, b: b, l: l }; fit(); },
      reset: function () { view.zoom = 1; view.px = view.py = 0; vel = null; wake(); },
      zoom: function (f) { zoomAt(f, W / 2, H / 2); }
    };
  }
  window.ChallengeMap = ChallengeMap;
})();
