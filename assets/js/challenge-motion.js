// 2Act open running challenge: the motion of the landing page. No dependencies.
// The page reads fully without this file. What it adds:
//   - the opening lines arriving one after the other
//   - the photographs moving a little with the scroll (hero, podium, finish)
//   - the road: pinned while the visitor scrolls, the route drawing itself,
//     the four weeks taking turns, and the points counting up
//   - numbers that count up the first time they are seen
// Under prefers-reduced-motion the photographs stand still and numbers appear
// at once. The road still follows the scroll, because the visitor moves it.
(function () {
  "use strict";

  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var hasIO = "IntersectionObserver" in window;
  var NS = "http://www.w3.org/2000/svg";
  var MAX_POINTS = 1350; // 11 runs outdoors and the final
  var nf = (function () {
    try { return new Intl.NumberFormat("he-IL"); } catch (e) { return { format: String }; }
  })();

  function clamp(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

  // ---------- Opening ----------
  var hero = document.querySelector("[data-hero]");
  if (hero) {
    (window.requestAnimationFrame || window.setTimeout)(function () {
      hero.classList.add("ocx-ready");
    });
  }

  // ---------- The road ----------
  var road = document.querySelector("[data-road]");
  var route = road && road.querySelector("[data-route]");
  var roadState = null;
  if (road && route && typeof route.getTotalLength === "function" && window.CSS && CSS.supports && CSS.supports("position", "sticky")) {
    var total = route.getTotalLength();
    var stops = [0.1, 0.36, 0.62, 0.86];
    var nodesBox = road.querySelector("[data-route-nodes]");
    var nodes = stops.map(function (at, i) {
      var p = route.getPointAtLength(total * at);
      var g = document.createElementNS(NS, "g");
      g.setAttribute("class", "ocx-node");
      g.setAttribute("transform", "translate(" + p.x.toFixed(1) + " " + p.y.toFixed(1) + ")");
      var halo = document.createElementNS(NS, "circle");
      halo.setAttribute("class", "ocx-halo");
      halo.setAttribute("r", "24");
      var c = document.createElementNS(NS, "circle");
      c.setAttribute("r", "14");
      var tx = document.createElementNS(NS, "text");
      tx.textContent = String(i + 1);
      g.appendChild(halo); g.appendChild(c); g.appendChild(tx);
      nodesBox.appendChild(g);
      return g;
    });
    var flag = road.querySelector("[data-route-flag]");
    var end = route.getPointAtLength(total);
    if (flag) flag.setAttribute("transform", "translate(" + end.x.toFixed(1) + " " + end.y.toFixed(1) + ")");
    route.style.strokeDasharray = total + " " + total;
    roadState = {
      total: total,
      stops: stops,
      nodes: nodes,
      flag: flag,
      runner: road.querySelector("[data-route-runner]"),
      weeks: Array.prototype.slice.call(road.querySelectorAll("[data-week]")),
      points: road.querySelector("[data-road-points]"),
      last: -1
    };
    road.classList.add("is-pinned");
  }

  function playRoad(p) {
    var s = roadState;
    if (!s) return;
    // A little of the scroll is left at both ends so the first and the last
    // picture can be read.
    var q = clamp((p - 0.06) / 0.84);
    if (Math.abs(q - s.last) < 0.0015) return;
    s.last = q;
    route.style.strokeDashoffset = String(s.total * (1 - q));
    var at = route.getPointAtLength(s.total * q);
    if (s.runner) {
      s.runner.setAttribute("cx", at.x.toFixed(1));
      s.runner.setAttribute("cy", at.y.toFixed(1));
      // At the finish the flag takes over.
      s.runner.style.opacity = q > 0.985 ? "0" : "1";
    }
    var now = 0;
    s.stops.forEach(function (stop, i) { if (q >= stop - 0.02) now = i; });
    s.nodes.forEach(function (g, i) {
      g.setAttribute("class", "ocx-node" + (q >= s.stops[i] - 0.02 ? " is-on" : "") + (i === now ? " is-now" : ""));
    });
    s.weeks.forEach(function (li, i) { li.classList.toggle("is-now", i === now); });
    if (s.flag) s.flag.setAttribute("class", "ocx-flag" + (q > 0.985 ? " is-on" : ""));
    if (s.points) s.points.textContent = nf.format(Math.round((q * MAX_POINTS) / 50) * 50);
  }

  // ---------- Scroll ----------
  var parallax = Array.prototype.slice.call(document.querySelectorAll("[data-parallax]"));
  var progress = document.querySelector("[data-progress]");
  var queued = false;
  function frame() {
    queued = false;
    var vh = window.innerHeight || 1;
    if (progress) {
      var doc = document.documentElement;
      var room = doc.scrollHeight - vh;
      progress.style.setProperty("--pp", (room > 0 ? clamp((window.scrollY || doc.scrollTop) / room) : 0).toFixed(4));
    }
    if (hero && !reduce) {
      var hr = hero.getBoundingClientRect();
      hero.style.setProperty("--hp", clamp(-hr.top / (hr.height * 0.9)).toFixed(3));
    }
    if (roadState) {
      var rr = road.getBoundingClientRect();
      var span = rr.height - vh;
      playRoad(span > 0 ? clamp(-rr.top / span) : 1);
    }
    if (!reduce) {
      parallax.forEach(function (el) {
        var r = el.getBoundingClientRect();
        if (r.bottom < 0 || r.top > vh) return;
        // -1 when the block enters from below, 1 when it leaves at the top.
        var mid = (r.top + r.height / 2 - vh / 2) / (vh / 2 + r.height / 2);
        el.style.setProperty("--py", (-mid).toFixed(3));
      });
    }
  }
  function onScroll() {
    if (queued) return;
    queued = true;
    (window.requestAnimationFrame || window.setTimeout)(frame);
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll, { passive: true });
  frame();

  // ---------- Numbers that count up ----------
  var counts = Array.prototype.slice.call(document.querySelectorAll("[data-count]"));
  function countUp(el) {
    var target = Number(el.getAttribute("data-count")) || 0;
    if (reduce || !window.requestAnimationFrame) { el.textContent = nf.format(target); return; }
    var start = null;
    var dur = 900;
    function step(ts) {
      if (start === null) start = ts;
      var k = clamp((ts - start) / dur);
      var eased = 1 - Math.pow(1 - k, 3);
      el.textContent = nf.format(Math.round(target * eased));
      if (k < 1) window.requestAnimationFrame(step);
    }
    el.textContent = "0";
    window.requestAnimationFrame(step);
  }
  if (counts.length && hasIO) {
    var seen = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        countUp(entry.target);
        seen.unobserve(entry.target);
      });
    }, { threshold: 0.6 });
    counts.forEach(function (el) { seen.observe(el); });
  }

  // ---------- The board lifts into place ----------
  var board = document.querySelector("[data-board]");
  if (board && hasIO && !reduce) {
    board.style.setProperty("--seen", "0");
    var lift = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        board.style.setProperty("--seen", "1");
        lift.unobserve(board);
      });
    }, { threshold: 0.25 });
    lift.observe(board);
  }
})();
