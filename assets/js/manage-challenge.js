/* The founder's control room for the running challenge. The page holds no data:
   everything comes from the challenge-dashboard function, which answers only an
   admin. Names are written by users, so text only goes in through textContent. */
(function () {
  "use strict";
  var API = "https://auth.2act-app.com";
  var KEY = document.querySelector("meta[name=app-public-key]").content; // the public (anon) key, the same one the app ships with
  var REFRESH_MS = 60000, STALE_MS = 180000, DAY = 86400000, TZ = "Asia/Jerusalem";
  var START = Date.parse("2026-12-31T22:00:00Z"), DAYS = 28;

  var $ = function (id) { return document.getElementById(id); };
  var S = { data: null, raw: "", view: "home", track: null, skin: null, filter: "all", q: "", person: null, station: null, at: null, metric: "joined", day: null, busy: false, failed: false, saves: 0, saving: 0 };
  var sb = null, map = null, wide = matchMedia("(min-width: 900px)");

  // ── Small helpers ─────────────────────────────────────────────────────────
  function el(tag, props) {
    var n = document.createElement(tag), kids = [].slice.call(arguments, 2);
    Object.keys(props || {}).forEach(function (k) { if (k === "text") n.textContent = props[k]; else if (k === "on") n.addEventListener("click", props[k]); else if (props[k] != null) n.setAttribute(k, props[k]); });
    kids.forEach(function (c) { if (c) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c); }); return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function put(n) { clear(n); [].slice.call(arguments, 1).forEach(function (c) { if (c) n.appendChild(c); }); return n; }
  function svg(tag, a) { var n = document.createElementNS("http://www.w3.org/2000/svg", tag); Object.keys(a).forEach(function (k) { n.setAttribute(k, a[k]); }); return n; }
  function pct(n, k, v) { n.style[k] = v + "%"; return n; }
  var fDay = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }), fTime = new Intl.DateTimeFormat("he-IL", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }), fDate = new Intl.DateTimeFormat("he-IL", { timeZone: TZ, day: "numeric", month: "numeric" });
  function when(iso) { var d = new Date(iso), k = fDay.format(d); return (k === fDay.format(Date.now()) ? "היום" : k === fDay.format(Date.now() - DAY) ? "אתמול" : fDate.format(d)) + " " + fTime.format(d); }
  function short(k) { var p = k.split("-"); return +p[2] + "." + +p[1]; }
  function today() { return Math.max(0, Math.min(DAYS, Math.floor((Date.now() - START) / DAY) + 1)); } // 0: before the start
  function endOf(d) { return START + d * DAY; }

  // ── What the words mean ───────────────────────────────────────────────────
  var TRACK = { run_5k: "5 ק״מ", run_10k: "10 ק״מ" };
  var VERDICT = { counted: ["נספרה", "good"], station_only: ["סימנה תחנה", ""], rejected: ["לא נספרה", "warn"] };
  var REASON = {
    treadmill: "הליכון", no_steps: "לא נמדדו צעדים", recovered: "ריצה ששוחזרה אחרי סגירה", too_fast: "מהיר מדי לריצה",
    steps_too_low: "מעט מדי צעדים למרחק", cadence_out_of_range: "קצב צעדים לא סביר", track_gaps: "חורים במסלול", no_track: "בלי מסלול",
    outside_window: "מחוץ לתקופת האתגר", second_run_today: "ריצה שנייה באותו יום", duplicate_track: "מסלול שכבר נשלח",
    below_minimum: "קצרה מהמינימום", final_must_be_outdoors: "ריצת הגמר חייבת להיות בחוץ", not_a_participant: "לא היתה משתתפת",
    submitted_too_late: "נשלחה מאוחר מדי", station_already_lit: "התחנה כבר הושלמה", too_slow: "איטית מדי", untrusted_source: "מקור שלא ניתן לאמת"
  };
  var SKIN = { "new": "חדשות", returning: "היו רשומות", converted: "התחילו מנוי", member: "מנויות" };
  function bought(p) { return p.conversion === "trial" || p.conversion === "paid"; }
  function skin(p) { return p.source === "member" ? "member" : bought(p) ? "converted" : p.newAccount ? "new" : "returning"; }
  function origin(p) { return p.source === "member" ? "מנויה" : p.newAccount ? "חדשה באפליקציה" : "היתה רשומה בלי מנוי"; }
  function good(p) { return p.runs.some(function (r) { return r.verdict !== "rejected"; }); }
  function target(p) { return p.source !== "member" && p.status === "active"; }
  function quiet(p) { return target(p) && !p.runs.length && Date.now() - Math.max(Date.parse(p.joinedAt), START) > 3 * DAY; }
  function unpaid(p) { return p.source !== "member"; }
  function keyOf(p) { return p.id; }
  function stage(p) { return p.conversion === "paid" ? 4 : p.conversion === "trial" ? 3 : p.stations >= 6 ? 2 : good(p) ? 1 : 0; }
  var STAGE = ["הצטרפו", "רצו", "חצי דרך", "בניסיון", "משלמות"];

  var FILTER = {
    all: ["לא מנויות", target], fresh: ["הצטרפו היום", function (p) { return unpaid(p) && fDay.format(new Date(p.joinedAt)) === fDay.format(Date.now()); }],
    "new": ["חדשות באפליקציה", function (p) { return target(p) && p.newAccount; }], ran: ["רצו", function (p) { return target(p) && good(p); }],
    trial: ["בניסיון", function (p) { return p.conversion === "trial"; }], paid: ["משלמות", function (p) { return p.conversion === "paid"; }],
    rejected: ["אף ריצה לא נספרה", function (p) { return target(p) && p.runs.length > 0 && !good(p); }],
    flagged: ["ריצה לבדיקה ידנית", function (p) { return p.status === "active" && p.runs.some(function (r) { return r.flagged; }); }],
    quiet: ["3 ימים בלי ריצה", quiet], unknown: ["מנוי לא נבדק", function (p) { return p.conversion === "unknown"; }],
    young: ["נחסמה בגיל והצטרפה", function (p) { return p.status === "active" && !!p.app && p.app.underAge > 0; }],
    saw: ["ראו הצעה ולא קנו", function (p) { return target(p) && !bought(p) && !!p.app && p.app.offers > 0; }],
    almost: ["התחילו רכישה ולא סיימו", function (p) { return target(p) && !bought(p) && !!p.app && p.app.purchaseStarts > 0; }],
    stuck: ["התחילו ריצה ולא הגישו", function (p) { return target(p) && !p.runs.length && !!p.app && p.app.runStarts > 0 && Date.now() - Date.parse(p.app.lastSeen) > 3 * 3600000; }],
    away: ["לא נכנסו יומיים", function (p) { return target(p) && !!p.app && Date.now() - Date.parse(p.app.lastSeen) > 2 * DAY; }],
    nopush: ["בלי טלפון רשום להתראות", function (p) { return target(p) && !p.push; }],
    left: ["עזבו", function (p) { return p.status === "left" && unpaid(p); }], member: ["מנויות", function (p) { return p.source === "member"; }]
  };
  function scope() { return S.data.people.filter(function (p) { return !S.track || p.track === S.track; }); }
  function count(k) { return scope().filter(FILTER[k][1]).length; }
  function stationAt(p) { // where she stood at the end of the day on the time line
    if (S.at === null) return p.stations; var seen = {}, lim = endOf(S.at);
    p.runs.forEach(function (r) { if (r.verdict !== "rejected" && r.station && Date.parse(r.at) < lim) seen[r.station] = 1; }); return Object.keys(seen).length;
  }
  function onMap() { return scope().filter(function (p) { return (target(p) || (S.skin === "member" && p.source === "member" && p.status === "active")) && (S.at === null || Date.parse(p.joinedAt) < endOf(S.at)); }); }

  // ── Moving around ─────────────────────────────────────────────────────────
  var ICON = {
    home: "M4 11.500 12 5l8 6.500V19a1 1 0 0 1-1 1h-4v-5H9v5H5a1 1 0 0 1-1-1z",
    map: "M3 18c4 0 3-6 7-6s3 6 7 6 4-3 4-3M6 9a3 3 0 1 1 6 0c0 2-3 5-3 5S6 11 6 9Z", journey: "M4 5h5v5H4zM15 14h5v5h-5zM9 7.500h4a3 3 0 0 1 3 3V14",
    people: "M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7ZM3 20c0-3.500 2.700-6 6-6s6 2.500 6 6M16 5a3 3 0 0 1 0 6M18 14.500c2 .8 3 2.800 3 5.500", pace: "M4 5h16l-6.500 7.500V19l-3-1.500v-5z", sales: "M3 7h18v11H3zM3 11h18M7 15h3",
    sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.400 1.400M17.600 17.600 19 19M19 5l-1.400 1.400M6.400 17.600 5 19", moon: "M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500Z", out: "M10 4H5v16h5M14 8l4 4-4 4M18 12H9"
  };
  var VIEW = { home: "ראשי", sales: "רכישות", map: "מפה", journey: "מסע", people: "משתתפות", pace: "משפך" };
  function icon(k) { var s = svg("svg", { viewBox: "0 0 24 24", "aria-hidden": "true" }); s.appendChild(svg("path", { d: ICON[k] })); return s; }
  function dark() { return document.documentElement.dataset.theme === "dark"; }
  function setTheme(d) { document.documentElement.dataset.theme = d ? "dark" : "light"; document.querySelector("meta[name=theme-color]").content = d ? "#12160F" : "#E9ECE6"; if (map) map.theme(d); }
  function go(view) { S.view = view; document.body.dataset.view = view; if (view !== "map" && !wide.matches) { S.person = null; S.station = null; } render(); if (view === "map" && !wide.matches) snap("peek"); }
  function show(k) { S.filter = k; S.q = ""; go("people"); $("v-people").scrollTop = 0; }
  function open(p) { S.person = p ? keyOf(p) : null; if (map) map.select(S.person); panel(); if (p) snap("half"); }
  function openStation(n) { S.person = null; S.station = S.station === n ? null : n; drawMap(); panel(); if (S.station !== null) snap("half"); }

  // ── Frame ─────────────────────────────────────────────────────────────────
  function needs() { return [["young", "נחסמה כמתחת לגיל 13, ואז הצטרפה עם שנה אחרת"], ["almost", "התחילו רכישה ולא סיימו"], ["stuck", "התחילו ריצה ולא הגישו"], ["rejected", "בלי אף ריצה שנספרה"], ["flagged", "ריצה שמחכה לבדיקה ידנית"], ["quiet", "שלושה ימים בלי ריצה"], ["unknown", "רווניוקאט לא ענה, המנוי לא ידוע"]].map(function (x) { return [x[0], count(x[0]), x[1]]; }).filter(function (x) { return x[1]; }); }
  function frame() {
    var d = today(), need = needs().length, n = count("all");
    $("title").textContent = "אתגר הריצה";
    $("sentence").textContent = (Date.now() < START ? "מתחיל ב-1.1" : Date.now() > endOf(DAYS) ? "הסתיים" : "יום " + d + " מתוך " + DAYS) + (need ? " · " + (need === 1 ? "דבר אחד מחכה לך" : need + " דברים מחכים לך") : " · הכול רגוע");
    var figs = clear($("figures"));
    [["all", "לא מנויות", n, count("fresh")], ["ran", "רצו", count("ran")], ["trial", "בניסיון", count("trial")], ["paid", "משלמות", count("paid")]].forEach(function (x) {
      figs.appendChild(el("button", { type: "button", on: function () { show(x[0]); } }, el("b", {}, String(x[2]), x[3] ? el("small", { text: "+" + x[3] + " היום", dir: "rtl" }) : null), el("span", { text: x[1] })));
    });
    put($("track")); seg($("track"));
    var rail = clear($("rail"));
    Object.keys(VIEW).forEach(function (k) {
      var b = el("button", { type: "button", "aria-current": String(S.view === k), "aria-label": VIEW[k], on: function () { go(k); } }, icon(k), el("span", { text: VIEW[k] }));
      if (k === "home" && need) b.appendChild(el("em", { text: need, "aria-hidden": "true" })); rail.appendChild(b);
    });
    rail.appendChild(el("hr"));
    rail.appendChild(el("button", { type: "button", "aria-label": dark() ? "מצב בהיר" : "מצב כהה", on: function () { var v = !dark(); setTheme(v); try { localStorage.setItem("2act-manage-theme", v ? "dark" : "light"); } catch (e) { /* private mode */ } frame(); } }, icon(dark() ? "sun" : "moon"), el("span", { text: dark() ? "מצב בהיר" : "מצב כהה" })));
    if (wide.matches) rail.appendChild(el("button", { type: "button", "aria-label": "יציאה", on: signOut }, icon("out"), el("span", { text: "יציאה" })));
    status();
  }
  function seg(host) {
    [[null, "הכול"], ["run_5k", TRACK.run_5k], ["run_10k", TRACK.run_10k]].forEach(function (x) { host.appendChild(el("button", { type: "button", "aria-pressed": String(S.track === x[0]), text: x[1], on: function () { S.track = x[0]; render(); } })); }); return host;
  }
  function status() {
    if (!S.data) return; var at = Date.parse(S.data.generatedAt), old = S.failed || Date.now() - at > STALE_MS;
    $("updated").textContent = (S.failed ? "לא עודכן מאז " : old ? "עודכן " : "חי · ") + fTime.format(at); $("refresh").className = "live" + (old ? " old" : "") + (S.busy ? " busy" : "");
  }

  // ── Map ───────────────────────────────────────────────────────────────────
  function drawMap() {
    if (!map) {
      map = window.ChallengeMap($("canvas"), $("labels"), { pick: function (k) { var p = k && S.data.people.filter(function (x) { return keyOf(x) === k; })[0]; if (S.station !== null) { S.station = null; drawMap(); } open(p || null); if (!p) snap("peek"); }, station: openStation });
      map.theme(dark()); frameMap();
    }
    var d = S.at === null ? today() : S.at;
    map.update(onMap().map(function (p) { var k = skin(p), st = Math.min(12, stationAt(p)); return { key: keyOf(p), station: st, skin: k, dim: (S.skin && S.skin !== k) || (S.station !== null && S.station !== st) }; }), d ? Math.min(12, Math.ceil(d / 7) * 3) : 0);
    map.select(S.person);
    var lg = clear($("legend")); Object.keys(SKIN).forEach(function (k) {
      var n = scope().filter(function (p) { return p.status === "active" && skin(p) === k; }).length; if (!n && S.skin !== k) return;
      lg.appendChild(el("button", { type: "button", "aria-pressed": String(S.skin === k), on: function () { S.skin = S.skin === k ? null : k; drawMap(); } }, el("i", { "class": "d-" + k }), SKIN[k] + " " + n));
    });
    timeline();
  }
  function frameMap() { if (!map) return; if (wide.matches) map.inset(92, 84, 96, 384); else map.inset(150, 0, 314, 0); }
  var scrub = null;
  function timeline() {
    var t = today(), d = S.at === null ? t : S.at;
    if (!scrub) {
      var lane = el("i"), knob = el("div", { "class": "knob" }), box = el("div", { "class": "scrub", role: "slider", tabindex: "0", "aria-label": "יום באתגר", "aria-valuemin": "0", "aria-valuemax": String(DAYS) }, el("div", { "class": "lane" }, lane), knob), title = el("strong"), sub = el("p");
      [[0, "לפני"], [7, "שבוע 1"], [14, "שבוע 2"], [21, "שבוע 3"], [28, "גמר"]].forEach(function (x) { if (x[0] === 28 || x[0] === 0) return; var s = el("span", { text: x[1] }); s.style.insetInlineStart = x[0] / DAYS * 100 - 12.5 + "%"; box.appendChild(s); });
      var last = el("span", { text: "שבוע 4" }); last.style.insetInlineStart = "87.5%"; box.appendChild(last);
      put($("time"), el("div", {}, title, sub), box); scrub = { lane: lane, knob: knob, box: box, title: title, sub: sub };
      var set = function (v) { var tt = today(); v = Math.max(0, Math.min(tt, v)); var n = v >= tt ? null : v; if (n !== S.at) { S.at = n; drawMap(); if (S.station !== null || !S.person) panel(); } };
      var from = function (e) { var b = box.getBoundingClientRect(); set(Math.round((b.right - e.clientX) / b.width * DAYS)); };
      box.addEventListener("pointerdown", function (e) { box.setPointerCapture(e.pointerId); from(e); }); box.addEventListener("pointermove", function (e) { if (box.hasPointerCapture(e.pointerId)) from(e); });
      box.addEventListener("keydown", function (e) { var cur = S.at === null ? today() : S.at, m = { ArrowLeft: 1, ArrowUp: 1, ArrowRight: -1, ArrowDown: -1 }[e.key]; if (m) { e.preventDefault(); set(cur + m); } });
    }
    scrub.lane.style.width = d / DAYS * 100 + "%"; scrub.knob.style.insetInlineStart = d / DAYS * 100 + "%";
    scrub.title.textContent = S.at === null ? "עכשיו" : d ? "סוף יום " + d : "לפני הזינוק"; scrub.sub.textContent = S.at === null ? "אפשר לגרור אחורה" : short(fDay.format(endOf(d) - 1000)) + " · " + onMap().length + " היו כאן";
    if (S.at === null) scrub.sub.textContent = t ? "אפשר לגרור אחורה" : "עוד לא התחיל";
    scrub.box.setAttribute("aria-valuenow", d); scrub.box.setAttribute("aria-valuetext", scrub.title.textContent);
  }

  // ── Panel ─────────────────────────────────────────────────────────────────
  function face(p) { return el("span", { "class": "face d-" + skin(p), "aria-hidden": "true", text: p.name === "בלי שם" ? "?" : p.name.charAt(0) }); }
  function tagOf(p) { return p.conversion === "paid" ? ["משלמת", "gold"] : p.conversion === "trial" ? ["בניסיון", "gold"] : p.status === "left" ? ["עזבה", ""] : p.status !== "active" ? ["נפסלה", "warn"] : p.runs.length && !good(p) ? ["לא נספרה", "warn"] : p.stations ? [p.stations + " מתוך 12", "good"] : ["בזינוק", ""]; }
  function row(p, sub, noTag) { var t = tagOf(p); return el("button", { type: "button", "class": "row", on: function () { open(p); } }, face(p), el("span", {}, el("strong", { text: p.name }), el("small", { text: sub || TRACK[p.track] + " · " + when(p.joinedAt) })), noTag ? null : el("span", { "class": "tag " + t[1], text: t[0] })); }
  var panelSig = "", panelWho = "";
  function panel() {
    var body = $("panel-body"), p = S.person && everyone().filter(function (x) { return keyOf(x) === S.person; })[0], sig = JSON.stringify([S.person, S.station, S.at, S.track, S.raw.length, S.raw, dark(), wide.matches]);
    $("panel").classList.toggle("open", !!p || S.station !== null); if (sig === panelSig) return; panelSig = sig; var who = S.person + "|" + S.station, sameCard = who === panelWho, top = body.scrollTop; panelWho = who; body.classList.toggle("still", sameCard); setTimeout(function () { body.scrollTop = sameCard ? top : 0; }, 0);
    var only = !p && S.person && sales().filter(function (x) { return x.userId === S.person; });
    if (only && only.length) { $("panel").classList.add("open"); put.apply(null, [body, backButton(), el("h2", { text: only[0].name }), el("p", { "class": "muted", text: "לא באתגר" })].concat(saleCards(S.person))); return; }
    if (p) put.apply(null, [body].concat(personCard(p))); else if (S.station !== null) put.apply(null, [body].concat(stationCard(S.station))); else put.apply(null, [body].concat(overview()));
  }
  function backButton() { return el("button", { type: "button", "class": "back", text: "→ חזרה", on: function () { S.person = null; S.station = null; if (map) map.select(null); if (S.view === "map") drawMap(); if (S.view === "home") table(); panel(); snap("peek"); } }); }
  function overview() {
    var need = needs(), ul = el("ul", { "class": "need" }), events = [];
    need.forEach(function (x) { ul.appendChild(el("li", {}, el("button", { type: "button", on: function () { show(x[0]); } }, el("b", { text: x[1] }), el("span", { text: x[2] }), el("span", { "class": "arrow", "aria-hidden": "true", text: "←" })))); });
    scope().filter(unpaid).forEach(function (p) {
      events.push([p.joinedAt, p, "הצטרפה"]); p.runs.forEach(function (r) { events.push([r.at, p, (r.verdict === "rejected" ? "ריצה לא נספרה" : "רצה") + (r.km ? " " + r.km + " ק״מ" : "")]); });
    });
    events.sort(function (a, b) { return b[0].localeCompare(a[0]); });
    var feed = el("div"); events.slice(0, 14).forEach(function (e) { feed.appendChild(row(e[1], e[2] + " · " + when(e[0]), true)); }); if (!events.length) feed.appendChild(el("p", { "class": "muted", text: "כאן יופיע כל מה שקורה באתגר." }));
    return [el("h2", { text: need.length ? "מחכה לך" : "מצב" }), need.length ? ul : el("p", { "class": "calm", text: "הכול תקין, אין מה לטפל בו." }), wide.matches ? null : seg(el("div", { "class": "seg" })), el("h2", { text: "קורה עכשיו" }), feed, wide.matches ? null : el("button", { type: "button", "class": "soft", text: "יציאה", on: signOut })];
  }
  function stationCard(n) {
    var here = onMap().filter(function (p) { return Math.min(12, stationAt(p)) === n; }), list = el("div"); here.forEach(function (p) { list.appendChild(row(p)); });
    if (!here.length) list.appendChild(el("p", { "class": "muted", text: "אף אחת לא נמצאת כאן." }));
    return [backButton(), el("h2", { text: n === 0 ? "מחכות בזינוק" : n === 12 ? "סיימו את המסלול" : "השלימו " + n + " תחנות" }), el("p", { "class": "muted", text: (here.length === 1 ? "משתתפת אחת" : here.length + " משתתפות") + (S.at === null ? "" : " בסוף יום " + S.at) }), list];
  }
  function activity(p) {
    var a = p.app, acts = el("dl", { "class": "facts" });
    (a ? [["נראתה לאחרונה", when(a.lastSeen)], ["ימים פעילים", a.activeDays], ["ראתה הצעת מנוי", a.offers ? a.offers + " פעמים" : "עוד לא"], ["נשארה לקרוא", a.offerReads ? times(a.offerReads) : "לא"], ["התחילה רכישה", a.purchaseStarts ? a.purchaseStarts + " פעמים" : "לא"], a.submitFails ? ["שליחת ריצה נכשלה", a.submitFails + " פעמים"] : null, a.crashes ? ["תקלות אצלה", a.crashes] : null, a.underAge ? ["נחסמה בגיל", a.underAge + " פעמים"] : null] : []).forEach(function (x) { if (x) acts.appendChild(el("div", {}, el("dt", { text: x[0] }), el("dd", { text: x[1] }))); });
    return a ? acts : el("p", { "class": "muted gap", text: "פוסטהוג לא רואה אותה, אז אין נתוני שימוש." });
  }
  function personCard(p) {
    if (p.lead) return [backButton(), el("div", { "class": "who" }, face(p), el("div", {}, el("h2", { text: p.name }), el("p", { text: "נרשמה לאפליקציה, לא באתגר" })))].concat(saleCards(p.id), [crmCard(p), el("p", { "class": "muted gap", text: "נרשמה " + when(p.joinedAt) + (p.onboarded ? "" : " ולא סיימה את השאלון") }), activity(p)]);
    var dots = el("div", { "class": "dots", role: "img", "aria-label": p.stations + " תחנות מתוך 12" }); for (var i = 0; i < 12; i++) dots.appendChild(el("i", { "class": i < p.stations ? "on" : "" }));
    var facts = el("dl", { "class": "facts" });
    [["מסלול", TRACK[p.track]], ["הצטרפה", when(p.joinedAt)], ["מנוי", { trial: "בניסיון", paid: "משלמת", none: "אין", unknown: "לא נבדק", member: "היתה מנויה" }[p.conversion]], ["התראות", p.push ? "טלפון רשום" : "אין טלפון רשום"], p.prizeBlocked ? ["פרס", "לא זכאית"] : null, p.minor ? ["גיל", "מתחת ל-18"] : null].forEach(function (x) { if (x) facts.appendChild(el("div", {}, el("dt", { text: x[0] }), el("dd", { text: x[1] }))); });
    var runs = el("div"); p.runs.forEach(function (r) {
      var v = VERDICT[r.verdict] || [r.verdict, ""], why = r.reasons.map(function (x) { return REASON[x] || "סיבה לא מוכרת"; });
      runs.appendChild(el("div", { "class": "run" }, el("strong", { text: (r.station ? "תחנה " + r.station : "ריצה") + (r.km == null ? "" : " · " + r.km + " ק״מ") }), el("span", { "class": "tag " + v[1], text: v[0] }), el("p", { text: [when(r.at), r.min == null ? "" : r.min + " דקות", r.outdoor ? "בחוץ" : "הליכון"].filter(Boolean).join(" · ") }), why.length ? el("p", { text: "למה: " + why.join(", ") }) : null, r.flagged ? el("p", { text: "מסומנת לבדיקה ידנית" }) : null));
    });
    if (!p.runs.length) runs.appendChild(el("p", { "class": "muted", text: "עוד לא שלחה ריצה." }));
    return [backButton(), el("div", { "class": "who" }, face(p), el("div", {}, el("h2", { text: p.name }), el("p", { text: origin(p) + (p.status === "left" ? " · עזבה" : "") })))].concat(saleCards(p.id), [crmCard(p), dots, el("p", { "class": "muted", text: p.stations + " מתוך 12 תחנות, " + p.outdoor + " בחוץ" }), facts, el("h2", { text: "באפליקציה" }), activity(p), el("h2", { text: "ריצות" }), runs]);
  }

  // ── The sheet on a phone: follows the finger, lands where the flick goes ──
  var sheetY = null, drag = null;
  function stops() { var h = $("panel").offsetHeight; return { full: 0, half: Math.round(h * .42), peek: h - 216 }; }
  function place(y, ease) { var n = $("panel"); n.classList.toggle("ease", !!ease); sheetY = y; n.style.transform = "translateY(" + y + "px)"; }
  function snap(k) { var n = $("panel"); if (wide.matches) { n.style.transform = ""; return; } place(S.view !== "map" && k === "peek" ? stops().half : stops()[k], true); }
  $("grip").addEventListener("pointerdown", function (e) { if (wide.matches) return; this.setPointerCapture(e.pointerId); var m = new DOMMatrix(getComputedStyle($("panel")).transform); drag = { y: e.clientY, at: m.m42, moved: 0, log: [[e.timeStamp, e.clientY]] }; place(m.m42, false); });
  $("grip").addEventListener("pointermove", function (e) { if (!drag) return; var y = drag.at + e.clientY - drag.y, lo = 0, hi = stops().peek; drag.moved = Math.max(drag.moved, Math.abs(e.clientY - drag.y)); if (y < lo) y = lo - (lo - y) * .25; if (y > hi) y = hi + (y - hi) * .25; drag.log.push([e.timeStamp, e.clientY]); if (drag.log.length > 5) drag.log.shift(); place(y, false); });
  function drop(e) {
    if (!drag) return; var d = drag, s = stops(), a = d.log[0], z = d.log[d.log.length - 1], v = z[0] > a[0] ? (z[1] - a[1]) / (z[0] - a[0]) * 1000 : 0; drag = null;
    if (d.moved < 6) { snap(sheetY > s.half + 20 ? "half" : S.view === "map" ? "peek" : "full"); return; }
    var end = sheetY + v * .18, best = Object.keys(s).sort(function (x, y) { return Math.abs(s[x] - end) - Math.abs(s[y] - end); })[0];
    if (S.view !== "map" && best === "peek") { S.person = null; S.station = null; panel(); return; } snap(best);
  }
  $("grip").addEventListener("pointerup", drop); $("grip").addEventListener("pointercancel", drop);

  // ── Home: everyone in one table, with the founder's own marks ─────────────
  var MARK = { "new": "חדשה", watch: "במעקב", contacted: "פניתי", replied: "ענתה", done: "טופלה", skip: "לא רלוונטית" };
  var PIPE = [["lead", "נרשמו בלבד"], ["joined", "הצטרפו"], ["ran", "רצו"], ["half", "חצי דרך"], ["trial", "בניסיון"], ["paid", "משלמות"]];
  var HEAT = { hot: ["חמה", "warn"], risk: ["בסיכון", "gold"], warm: ["פעילה", "good"], fresh: ["חדשה", ""], won: ["לקוחה", "good"], gone: ["עזבה", ""] };
  var H = { stage: null, heat: null, mark: null, due: false, q: "", sort: "heat", sel: {}, shown: 60 };
  // A sign-up who did not join is shown with the same fields as a participant.
  function everyone() {
    return S.data.people.concat((S.data.leads || []).map(function (l) { return { id: l.id, crm: l.crm, name: l.name, track: null, source: "lead", newAccount: true, status: "lead", joinedAt: l.signedUpAt, minor: false, stations: 0, outdoor: 0, push: l.push, prizeBlocked: false, conversion: l.conversion, onboarded: l.onboarded, app: l.app, runs: [], lead: true }; }));
  }
  function pipe(p) { return p.source === "member" ? "member" : p.conversion === "paid" ? "paid" : p.conversion === "trial" ? "trial" : p.status === "left" ? "left" : p.lead ? "lead" : ["joined", "ran", "half"][Math.min(2, stage(p))]; }
  function read(p) { // how she is doing, and why, in words
    var a = p.app, ago = a ? (Date.now() - Date.parse(a.lastSeen)) / DAY : null;
    if (p.source === "member" || bought(p)) return ["won", p.conversion === "trial" ? "בניסיון, שווה ללוות אותה עד סופו" : "מנויה פעילה"];
    if (p.status === "left") return ["gone", "עזבה את האתגר"];
    if (a && a.purchaseStarts) return ["hot", "התחילה רכישה ולא סיימה"];
    if (a && a.offerReads) return ["hot", "קראה את ההצעה" + (a.offerReads > 1 ? " " + times(a.offerReads) : "")];
    if (p.runs.length && !good(p)) return ["risk", "הריצה שלה לא נספרה"];
    if (quiet(p)) return ["risk", "שלושה ימים בלי ריצה"];
    if (ago !== null && ago > 2) return ["risk", "לא נכנסה " + Math.floor(ago) + " ימים"];
    if (good(p)) return ["warm", "רצה, " + p.stations + " מתוך 12"];
    if (p.lead) return ["fresh", p.onboarded ? "סיימה הרשמה, לא הצטרפה לאתגר" : "התחילה להירשם ועצרה"];
    return ["fresh", "מחכה לריצה הראשונה"];
  }
  function times(n) { return n === 1 ? "פעם אחת" : n === 2 ? "פעמיים" : n + " פעמים"; }
  function dayKey(t) { return fDay.format(t || Date.now()); }
  function due(p) { return !!p.crm.followUp && p.crm.followUp <= dayKey() && p.crm.status !== "done" && p.crm.status !== "skip"; }
  function pool() { return everyone().filter(function (p) { return !S.track || p.track === S.track; }); }
  function homeRows() {
    var rank = { hot: 0, risk: 1, warm: 2, fresh: 3, won: 4, gone: 5 };
    return pool().filter(function (p) { return (!H.stage || pipe(p) === H.stage) && (!H.heat || read(p)[0] === H.heat) && (!H.mark || p.crm.status === H.mark) && (!H.due || due(p)) && (!H.q || p.name.indexOf(H.q) !== -1 || p.crm.note.indexOf(H.q) !== -1); })
      .sort(function (a, b) {
        if (H.sort === "seen") return (b.app ? b.app.lastSeen : "").localeCompare(a.app ? a.app.lastSeen : "");
        if (H.sort === "joined") return b.joinedAt.localeCompare(a.joinedAt);
        if (H.sort === "name") return a.name.localeCompare(b.name, "he");
        return (due(b) - due(a)) || rank[read(a)[0]] - rank[read(b)[0]] || b.joinedAt.localeCompare(a.joinedAt);
      });
  }
  function opt(value, text, now) { var o = el("option", { value: value, text: text }); if (value === now) o.selected = true; return o; }
  function pickOne(label, list, now, cb) { var s = el("select", { "aria-label": label, "class": "pick" + (now ? " on" : "") }, opt("", label, now || "")); Object.keys(list).forEach(function (k) { s.appendChild(opt(k, [].concat(list[k])[0], now)); }); s.addEventListener("change", function () { cb(s.value || null); }); return s; }
  function markSelect(p) { var s = el("select", { "class": "mark m-" + p.crm.status, "aria-label": "סטטוס של " + p.name }); Object.keys(MARK).forEach(function (k) { s.appendChild(opt(k, MARK[k], p.crm.status)); }); s.addEventListener("change", function () { save([p.id], { status: s.value }); }); return s; }
  function refreshHome() { H.shown = 60; home(); }

  var homeBox = null;
  function home() {
    if (!homeBox) {
      var q = el("input", { type: "search", "class": "search", placeholder: "חיפוש בשם או בהערה", "aria-label": "חיפוש בשם או בהערה", autocomplete: "off" }); q.addEventListener("input", function () { H.q = q.value.trim(); H.shown = 60; table(); });
      homeBox = { pipe: el("ol", { "class": "pipe" }), quick: el("div", { "class": "quick", role: "group", "aria-label": "סינון מהיר" }), tools: el("div", { "class": "crm-tools" }), bulk: el("div", { "class": "bulk", role: "status" }), list: el("div", { "class": "crm", role: "table", "aria-label": "כל המשתמשות" }), more: el("button", { type: "button", "class": "soft more", text: "להציג עוד", on: function () { H.shown += 60; table(); } }), q: q };
      put($("v-home"), homeBox.pipe, homeBox.quick, el("section", { "class": "sheet crm-sheet" }, homeBox.tools, homeBox.bulk, homeBox.list, homeBox.more));
    }
    var all = pool(), ol = clear(homeBox.pipe), peak = 1; PIPE.forEach(function (x) { peak = Math.max(peak, all.filter(function (p) { return pipe(p) === x[0]; }).length); });
    PIPE.forEach(function (x) {
      var here = all.filter(function (p) { return pipe(p) === x[0]; }), hot = here.filter(function (p) { return read(p)[0] === "hot"; }).length, outside = x[0] === "lead" ? 0 : here.filter(function (p) { return p.lead; }).length, fill = el("i"); fill.style.height = (here.length ? Math.max(6, here.length / peak * 100) : 0) + "%";
      ol.appendChild(el("li", {}, el("button", { type: "button", "aria-pressed": String(H.stage === x[0]), on: function () { H.stage = H.stage === x[0] ? null : x[0]; refreshHome(); } }, fill, el("b", { text: here.length }), el("span", { text: x[1] }), el("small", { text: hot ? hot + " חמות" : outside ? outside + " לא באתגר" : "" }))));
    });
    var quick = clear(homeBox.quick), dueN = all.filter(due).length;
    quick.appendChild(el("button", { type: "button", "class": dueN ? "alarm" : "", "aria-pressed": String(H.due), on: function () { H.due = !H.due; refreshHome(); } }, "לחזור אליהן היום", el("b", { text: dueN })));
    Object.keys(HEAT).forEach(function (k) { var n = all.filter(function (p) { return read(p)[0] === k; }).length; if (n || H.heat === k) quick.appendChild(el("button", { type: "button", "aria-pressed": String(H.heat === k), on: function () { H.heat = H.heat === k ? null : k; refreshHome(); } }, { hot: "חמות", risk: "בסיכון", warm: "פעילות", fresh: "חדשות", won: "לקוחות", gone: "עזבו" }[k], el("b", { text: n }))); });
    put(homeBox.tools, homeBox.q, pickOne("כל הסטטוסים", MARK, H.mark, function (v) { H.mark = v; refreshHome(); }), pickOne("קודם מי שדורשת טיפול", { seen: "נראו לאחרונה", joined: "הצטרפו לאחרונה", name: "לפי שם" }, H.sort === "heat" ? null : H.sort, function (v) { H.sort = v || "heat"; refreshHome(); }),
      (H.stage || H.heat || H.mark || H.due || H.q) ? el("button", { type: "button", "class": "soft", text: "ניקוי סינון", on: function () { H.stage = H.heat = H.mark = null; H.due = false; H.q = homeBox.q.value = ""; refreshHome(); } }) : null,
      el("button", { type: "button", "class": "soft export", text: "ייצוא לאקסל", on: exportCsv }));
    table();
  }
  function table() {
    var rows = homeRows(), host = clear(homeBox.list), ids = Object.keys(H.sel).filter(function (k) { return H.sel[k]; });
    var bulk = clear(homeBox.bulk); bulk.classList.toggle("on", ids.length > 0);
    bulk.appendChild(el("span", { text: ids.length ? (ids.length === 1 ? "נבחרה 1" : "נבחרו " + ids.length) : rows.length === 1 ? "משתמשת אחת" : rows.length + " משתמשות" }));
    if (ids.length) { var s = pickOne("לשנות סטטוס", MARK, null, function (v) { if (v) { H.sel = {}; save(ids, { status: v }); } }); bulk.appendChild(s); bulk.appendChild(el("button", { type: "button", "class": "soft", text: "ביטול", on: function () { H.sel = {}; table(); } })); }
    else if (rows.length && rows.length <= 200) bulk.appendChild(el("button", { type: "button", "class": "soft", text: "לבחור את כולן", on: function () { rows.forEach(function (p) { H.sel[p.id] = true; }); table(); } }));
    host.appendChild(el("div", { "class": "crm-row crm-head", role: "row" }, el("span"), el("span", { role: "columnheader", text: "משתמשת" }), el("span", { role: "columnheader", text: "שלב" }), el("span", { role: "columnheader", text: "מצב" }), el("span", { role: "columnheader", text: "נראתה" }), el("span", { role: "columnheader", text: "הסטטוס שלך" }), el("span", { role: "columnheader", text: "לחזור ב" })));
    rows.slice(0, H.shown).forEach(function (p) {
      var r = read(p), box = el("input", { type: "checkbox", "aria-label": "לבחור את " + p.name }); box.checked = !!H.sel[p.id]; box.addEventListener("change", function () { H.sel[p.id] = box.checked; table(); });
      var st = pipe(p), stageName = st === "member" ? "מנויה" : st === "left" ? "עזבה" : PIPE.filter(function (x) { return x[0] === st; })[0][1].replace("נרשמו בלבד", "נרשמה בלבד").replace("הצטרפו", "הצטרפה").replace("רצו", "רצה").replace("משלמות", "משלמת");
      host.appendChild(el("div", { "class": "crm-row" + (S.person === p.id ? " open" : ""), role: "row" }, el("label", { "class": "tick" }, box),
        el("button", { type: "button", "class": "crm-name", on: function () { open(p); table(); } }, face(p), el("span", {}, el("strong", { text: p.name }), el("small", { text: p.crm.note ? p.crm.note : (p.track ? TRACK[p.track] + " · " : "") + when(p.joinedAt) }))),
        el("span", { "class": "c-stage", text: stageName }), el("span", { "class": "c-why" }, el("em", { "class": "tag " + HEAT[r[0]][1], text: HEAT[r[0]][0] }), el("small", { text: r[1] })), el("span", { "class": "c-seen", text: p.app ? when(p.app.lastSeen) : "לא ידוע" }), markSelect(p),
        el("span", { "class": "c-due" + (due(p) ? " late" : ""), text: p.crm.followUp ? short(p.crm.followUp) : "" })));
    });
    if (!rows.length) host.appendChild(el("p", { "class": "empty", text: "אין משתמשות שמתאימות לסינון." })); homeBox.more.hidden = rows.length <= H.shown;
  }
  function exportCsv() { // a leading = + - @ would run as a formula in Excel
    var safe = function (v) { v = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    var lines = [["שם", "שלב", "מצב", "סיבה", "מסלול", "תחנות", "הצטרפה", "נראתה לאחרונה", "סטטוס", "לחזור ב", "הערה"]].concat(homeRows().map(function (p) { var r = read(p), st = pipe(p); return [p.name, st === "member" ? "מנויה" : st === "left" ? "עזבה" : PIPE.filter(function (x) { return x[0] === st; })[0][1], HEAT[r[0]][0], r[1], p.track ? TRACK[p.track] : "", p.stations, when(p.joinedAt), p.app ? when(p.app.lastSeen) : "", MARK[p.crm.status], p.crm.followUp || "", p.crm.note]; }));
    var a = el("a", { download: "challenge-" + dayKey() + ".csv", href: URL.createObjectURL(new Blob(["\ufeff" + lines.map(function (l) { return l.map(safe).join(","); }).join("\r\n")], { type: "text/csv;charset=utf-8" })) }); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
  }

  // Saved at once on the screen, then on the server; if that fails it goes back.
  var toastTimer = 0;
  function toast(text, bad, undo) { var t = $("toast"); put(t, el("span", { text: text }), undo ? el("button", { type: "button", text: "ביטול", on: function () { t.hidden = true; undo(); } }) : null); t.className = "toast" + (bad ? " bad" : ""); t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, undo ? 7000 : 4000); }
  function marks(ids) { var out = {}; S.data.people.concat(S.data.leads || []).forEach(function (x) { if (ids.indexOf(x.id) !== -1) out[x.id] = x; }); return out; }
  function apply(ids, patch) { var m = marks(ids); ids.forEach(function (id) { if (!m[id]) return; var c = m[id].crm = Object.assign({}, m[id].crm); if ("status" in patch) c.status = patch.status; if ("note" in patch) c.note = patch.note; if ("follow_up" in patch) c.followUp = patch.follow_up; }); S.raw = JSON.stringify([S.data.people, S.data.leads, S.data.days, S.data.analytics, S.data.sales]); if (S.view === "home") home(); panel(); }
  async function save(ids, patch, silent) {
    var m = marks(ids), before = ids.filter(function (id) { return m[id]; }).map(function (id) { return [id, m[id].crm]; }); apply(ids, patch); S.saves++; S.saving++;
    try {
      if (sb) {
        for (var i = 0; i < ids.length; i += 200) { var r = await sb.auth.getSession(), res = await fetch(API + "/functions/v1/challenge-dashboard", { method: "POST", headers: { Authorization: "Bearer " + r.data.session.access_token, apikey: KEY, "Content-Type": "application/json" }, body: JSON.stringify(Object.assign({ action: "crm", ids: ids.slice(i, i + 200) }, patch)) }); if (!res.ok) throw new Error("http " + res.status); }
      }
      if (!silent) toast("status" in patch ? (ids.length > 1 ? ids.length + " עודכנו: " : "עודכן: ") + MARK[patch.status] : "נשמר", false, "status" in patch ? function () { var by = {}; before.forEach(function (b) { (by[b[1].status] = by[b[1].status] || []).push(b[0]); }); Object.keys(by).forEach(function (k) { save(by[k], { status: k }, true); }); } : null);
      return true;
    } catch (e) { before.forEach(function (b) { apply([b[0]], { status: b[1].status, note: b[1].note, follow_up: b[1].followUp }); }); toast("לא נשמר. צריך לנסות שוב.", true); return false; } finally { S.saving--; }
  }
  function crmCard(p) {
    var note = el("textarea", { rows: "3", maxlength: "2000", placeholder: "הערה שרק אתה רואה", "aria-label": "הערה" }); note.value = p.crm.note; note.addEventListener("change", function () { if (note.value.trim() !== p.crm.note) save([p.id], { note: note.value.trim() }); });
    var day = el("input", { type: "date", "aria-label": "לחזור אליה ב" }); day.value = p.crm.followUp || ""; day.addEventListener("change", function () { save([p.id], { follow_up: day.value || null }); });
    var quick = el("div", { "class": "days" }); [["היום", 0], ["מחר", 1], ["עוד שבוע", 7]].forEach(function (x) { quick.appendChild(el("button", { type: "button", text: x[0], on: function () { save([p.id], { follow_up: dayKey(Date.now() + x[1] * DAY) }); } })); });
    if (p.crm.followUp) quick.appendChild(el("button", { type: "button", text: "בלי", on: function () { save([p.id], { follow_up: null }); } }));
    var r = read(p); return el("section", { "class": "crm-card" }, el("p", { "class": "why" }, el("em", { "class": "tag " + HEAT[r[0]][1], text: HEAT[r[0]][0] }), " " + r[1]), el("label", {}, el("span", { text: "הסטטוס שלך" }), markSelect(p)), el("label", {}, el("span", { text: "לחזור אליה ב" }), day), quick, note);
  }

  // ── Journey: everyone stands in the furthest step she reached ─────────────
  function journey() {
    var people = scope().filter(function (p) { return target(p) || (unpaid(p) && bought(p)); }), all = people.length || 1, board = el("div", { "class": "board" }), cols = [];
    STAGE.forEach(function (name, i) {
      var here = people.filter(function (p) { return stage(p) === i; }), c = el("section", { "class": "col" }, el("header", {}, el("b", { text: here.length }), el("strong", { text: name }), el("small", { text: here.length ? Math.round(here.length / all * 100) + "% נמצאות כאן" : "עוד אין" })));
      here.slice(0, 7).forEach(function (p) { c.appendChild(row(p, i === 0 ? when(p.joinedAt) : i < 3 ? p.stations + " תחנות" : TRACK[p.track], true)); });
      if (!here.length) c.appendChild(el("p", { "class": "none", text: ["אין מי שמחכה.", "הריצה הראשונה תופיע כאן.", "שש תחנות ומעלה.", "מי שתתחיל ניסיון תופיע כאן.", "מי שתשלם תופיע כאן."][i] }));
      if (here.length > 7) c.appendChild(el("button", { type: "button", "class": "all", text: "ועוד " + (here.length - 7), on: function () { show(["all", "ran", "ran", "trial", "paid"][i]); } }));
      cols.push(c); board.appendChild(c);
    });
    put($("v-journey"), board);
    var lines = svg("svg", { "aria-hidden": "true" }); board.insertBefore(lines, board.firstChild);
    requestAnimationFrame(function () {
      var b = board.getBoundingClientRect(); if (!b.width) return; var flat = wide.matches;
      for (var i = 0; i < 4; i++) {
        var from = cols[i].getBoundingClientRect(), to = cols[i + 1], t = to.getBoundingClientRect(), rows = [].slice.call(to.querySelectorAll(".row"), 0, 3), dry = !rows.length;
        var x0 = flat ? from.left - b.left : from.left - b.left + from.width / 2, y0 = flat ? 42 : from.bottom - b.top, ends = flat ? (dry ? [42] : [42].concat(rows.slice(1).map(function (r) { var q = r.getBoundingClientRect(); return q.top - b.top + q.height / 2; }))) : [0];
        lines.appendChild(svg("circle", { cx: x0, cy: y0, r: 4, "class": dry ? "dry" : "" }));
        ends.forEach(function (e) { var x1 = flat ? t.right - b.left : x0, y1 = flat ? e : t.top - b.top, m = (x0 + x1) / 2; lines.appendChild(svg("path", { d: flat ? "M" + x0 + " " + y0 + "C" + m + " " + y0 + " " + m + " " + y1 + " " + x1 + " " + y1 : "M" + x0 + " " + y0 + "V" + y1, "class": dry ? "dry" : "" })); lines.appendChild(svg("circle", { cx: x1, cy: y1, r: 4, "class": dry ? "dry" : "" })); });
      }
    });
  }

  // ── People ────────────────────────────────────────────────────────────────
  var search = null;
  function peopleView() {
    if (!search) { search = el("input", { type: "search", "class": "search", placeholder: "חיפוש לפי שם", "aria-label": "חיפוש לפי שם", autocomplete: "off" }); search.addEventListener("input", function () { S.q = search.value.trim(); list(); }); put($("v-people"), el("div", { "class": "sheet" }, el("div", { "class": "head" }, el("h2", { id: "p-title" }), search), el("div", { "class": "chips", id: "chips", role: "group", "aria-label": "סינון" }), el("div", { "class": "rows", id: "rows" }))); }
    if (search.value.trim() !== S.q) search.value = S.q;
    var c = clear($("chips")); Object.keys(FILTER).forEach(function (k) { var n = count(k); if (!n && k !== "all" && k !== S.filter) return; c.appendChild(el("button", { type: "button", "aria-pressed": String(S.filter === k), on: function () { S.filter = k; peopleView(); } }, FILTER[k][0], el("b", { text: n }))); }); var on = c.querySelector("[aria-pressed=true]"); if (on) c.scrollLeft += on.getBoundingClientRect().left + on.offsetWidth / 2 - c.getBoundingClientRect().left - c.offsetWidth / 2; list();
  }
  function list() {
    var rows = scope().filter(FILTER[S.filter][1]).filter(function (p) { return !S.q || p.name.indexOf(S.q) !== -1; }); $("p-title").textContent = (rows.length === 1 ? "משתתפת אחת" : rows.length + " משתתפות"); var host = clear($("rows"));
    rows.forEach(function (p) { host.appendChild(row(p)); }); if (!rows.length) host.appendChild(el("p", { "class": "empty", text: S.q ? "אין משתתפת בשם הזה." : "אין כאן אף אחת כרגע." }));
  }

  // ── Pace ──────────────────────────────────────────────────────────────────
  var METRIC = { joined: "הצטרפו לאתגר", ran: "רצו", signups: "נרשמו לאפליקציה" };
  function dayRows() { // the server's days are for everyone; with a track chosen they are counted here by the same rule
    var ppl = scope().filter(unpaid), k = function (i) { return fDay.format(new Date(i)); };
    return S.data.days.map(function (d) { return !S.track ? d : { day: d.day, signups: d.signups, joined: ppl.filter(function (p) { return k(p.joinedAt) === d.day; }).length, ran: ppl.filter(function (p) { return p.runs.some(function (r) { return r.verdict !== "rejected" && k(r.at) === d.day; }); }).length }; });
  }
  function funnel(title, note, steps) {
    var top = steps[0][1] || 1, box = el("section", { "class": "sheet wide" }, el("h2", { text: title }), el("p", { "class": "muted", text: note })), list = el("ol", { "class": "funnel" });
    steps.forEach(function (s, i) {
      var prev = i ? steps[i - 1][1] : 0, step = el(s[3] ? "button" : "div", s[3] ? { type: "button", "class": "step", on: function () { show(s[3]); } } : { "class": "step" }, el("span", { "class": "name", text: s[0] }), el("div", { "class": "tube" }, pct(el("i"), "width", Math.max(s[1] ? 2 : 0, Math.min(100, s[1] / top * 100)))), el("b", { text: s[1] }), el("span", { "class": "rate", text: i && prev ? Math.round(s[1] / prev * 100) + "%" : "" }), el("small", { text: s[2] }));
      list.appendChild(el("li", {}, step));
    });
    box.appendChild(list); return box;
  }
  function funnels() {
    var all = scope().filter(unpaid), n = function (f) { return all.filter(f).length; }, A = S.data.analytics, app = function (k) { return n(function (p) { return (p.app && p.app[k] > 0) || (k !== "runStarts" && bought(p)); }); };
    var out = [];
    if (!A) out.push(el("p", { "class": "calm warnbox wide", text: "פוסטהוג לא ענה. מוצגים רק המספרים של השרת ושל רווניוקאט." }));
    out.push(funnel("מהאתגר למנוי", "כל מי שהצטרפה בלי מנוי, כולל מי שעזבה. האחוז הוא מהשלב הקודם.", [["הצטרפו לאתגר", all.length, "מהשרת", "all"]].concat(A ? [["ראו הצעת מנוי", app("offers"), "פוסטהוג", "saw"], ["נשארו לקרוא", app("offerReads"), "פוסטהוג", null], ["התחילו רכישה", app("purchaseStarts"), "פוסטהוג", "almost"]] : [], [["התחילו מנוי או ניסיון", n(bought), "רווניוקאט", "trial"], ["משלמות", n(function (p) { return p.conversion === "paid"; }), "רווניוקאט", "paid"]])));
    out.push(funnel("מההצטרפות לגמר", "איפה הן עוצרות בדרך.", [["הצטרפו לאתגר", all.length, "מהשרת", "all"]].concat(A ? [["התחילו ריצה", n(function (p) { return good(p) || p.runs.length || (p.app && p.app.runStarts > 0); }), "פוסטהוג והשרת", null]] : [], [["ריצה שנספרה", n(good), "מהשרת", "ran"], ["שבוע שלם, 3 תחנות", n(function (p) { return p.stations >= 3; }), "מהשרת", null], ["חצי דרך, 6 תחנות", n(function (p) { return p.stations >= 6; }), "מהשרת", null], ["סיימו, 12 תחנות", n(function (p) { return p.stations >= 12; }), "מהשרת", null]])));
    if (A && !S.track) out.push(funnel("מהאפליקציה לאתגר", "כל מי שפתחה את גרסה 1.3.1, גם מנויות. נספר רק לפי פוסטהוג.", [["פתחו את הגרסה החדשה", A.entry.opened, "פוסטהוג", null], ["בחרו מסלול", A.entry.trackPicked, "פוסטהוג", null], ["לחצו להצטרף", A.entry.joinPressed, "פוסטהוג", null], ["הצטרפו, לפי פוסטהוג", A.seen, "פוסטהוג", null]]));
    if (A) out.push(el("p", { "class": "muted wide note", text: "פוסטהוג קלט " + A.seen + " מתוך " + A.of + " ההצטרפויות, אז המספרים שלו נמוכים מהאמת. הצטרפויות, ריצות וכסף באים מהשרת ומרווניוקאט, והם מדויקים." }));
    return out;
  }
  function pace() {
    var days = dayRows(), max = Math.max.apply(null, days.map(function (d) { return d[S.metric]; }).concat(1)), pick = days.filter(function (d) { return d.day === S.day; })[0] || days[days.length - 1];
    var tabs = el("div", { "class": "seg" }); Object.keys(METRIC).forEach(function (k) { tabs.appendChild(el("button", { type: "button", "aria-pressed": String(S.metric === k), text: METRIC[k], on: function () { S.metric = k; pace(); } })); });
    var bars = el("div", { "class": "bars" }); days.forEach(function (d) { var v = d[S.metric]; bars.appendChild(el("button", { type: "button", "aria-pressed": String(d === pick), "aria-label": short(d.day) + ": " + v, on: function () { S.day = d.day; pace(); } }, el("span", { text: v || "" }), pct(el("i"), "height", v / max * 100), el("span", { text: +d.day.split("-")[2] }))); });
    var main = el("section", { "class": "sheet wide" }, el("div", { "class": "head" }, el("h2", { text: short(pick.day) + ": " + pick[S.metric] + " " + METRIC[S.metric] }), tabs), bars);
    function split(title, parts) { var sum = parts.reduce(function (a, x) { return a + x[1]; }, 0) || 1, bar = el("div", { "class": "split" }), keys = el("div", { "class": "keys" }); parts.forEach(function (x) { if (x[1]) { var i = el("i", { "class": x[2] }); i.style.flex = x[1]; bar.appendChild(i); } keys.appendChild(el("div", {}, el("i", { "class": x[2] }), x[0], el("b", { text: x[1] + " · " + Math.round(x[1] / sum * 100) + "%" }))); }); return el("section", { "class": "sheet" }, el("h2", { text: title }), bar, keys); }
    var t = scope().filter(target), n = function (f) { return t.filter(f).length; };
    var lv = el("section", { "class": "sheet" }, el("h2", { text: "כמה תחנות השלימו" })); [[0, 0, "בזינוק"], [1, 3, "1 עד 3"], [4, 6, "4 עד 6"], [7, 9, "7 עד 9"], [10, 11, "10 עד 11"], [12, 99, "סיימו"]].forEach(function (b) { var c = n(function (p) { return p.stations >= b[0] && p.stations <= b[1]; }); lv.appendChild(el("div", { "class": "level" }, el("span", { text: b[2] }), el("div", {}, pct(el("i"), "width", c / (t.length || 1) * 100)), el("b", { text: c }))); });
    var grid = el("div", { "class": "grid" }); funnels().forEach(function (x) { grid.appendChild(x); }); [main, split("מאיפה הגיעו", [["חדשות באפליקציה", n(function (p) { return p.newAccount; }), "d-new"], ["היו רשומות בלי מנוי", n(function (p) { return !p.newAccount; }), "d-returning"]]), split("לאיזה מסלול", [["5 ק״מ", n(function (p) { return p.track === "run_5k"; }), "d-converted"], ["10 ק״מ", n(function (p) { return p.track === "run_10k"; }), "d-returning"]]), lv,
      split("מי זמינה להתראות", [["טלפון רשום", n(function (p) { return p.push; }), "d-returning"], ["אין טלפון רשום", n(function (p) { return !p.push; }), "d-member"]])].forEach(function (x) { grid.appendChild(x); }); put($("v-pace"), grid);
  }

  // ── Purchases: money in, money on the way, and who ────────────────────────
  var SALE = { trial: ["בשבוע החינם", "gold"], trial_cancelled: ["ביטלה בשבוע החינם", "warn"], active: ["משלמת", "good"], cancelled: ["ביטלה, פעיל עד הסוף", "warn"], billing: ["החיוב נכשל", "warn"], ended: ["הסתיים", ""], refunded: ["קיבלה החזר", "warn"] };
  var PLAN = { yearly: "שנתי", monthly: "חודשי" }, saleOnly = null;
  function money(n, cur) { return n == null ? "סכום לא ידוע" : new Intl.NumberFormat("he-IL", { style: "currency", currency: cur || "ILS", minimumFractionDigits: n % 1 ? 2 : 0 }).format(n); }
  function sales() { var all = S.data.sales ? S.data.sales.sales : []; if (!S.track) return all; var ids = {}; scope().forEach(function (p) { ids[p.id] = 1; }); return all.filter(function (x) { return ids[x.userId]; }); }
  function paidOf(x) { return x.payments.filter(function (y) { return !y.refunded; }); }
  function sums(list) { // one total for each currency, shekels first
    var by = { ILS: 0 }; list.forEach(function (x) { by[x[1]] = (by[x[1]] || 0) + (x[0] || 0); }); return Object.keys(by).filter(function (c) { return c === "ILS" || by[c]; }).map(function (c) { return money(Math.round(by[c] * 100) / 100, c); }).join(" + ");
  }
  function saleName(x) { return PLAN[x.plan] + (x.code ? " בחצי מחיר" : ""); }
  function dayWord(iso) { var k = fDay.format(new Date(iso)), now = Date.now(); return k === fDay.format(now) ? "היום" : k === fDay.format(now + DAY) ? "מחר" : short(k) + (k.slice(0, 4) === fDay.format(now).slice(0, 4) ? "" : "." + k.slice(0, 4)); }
  function saleCards(id) {
    return sales().filter(function (x) { return x.userId === id; }).map(function (x) {
      var facts = el("dl", { "class": "facts" }), got = paidOf(x);
      [["שילמה עד עכשיו", sums(got.map(function (y) { return [y.amount, x.currency]; }))], x.next ? ["החיוב הבא", money(x.next.amount, x.currency) + " · " + dayWord(x.next.at)] : ["החיוב הבא", "אין"], ["קנתה", when(x.startedAt)], x.code ? ["קוד", x.code] : null, x.cancelledAt ? ["ביטלה", when(x.cancelledAt)] : null, x.endsAt ? ["הגישה עד", dayWord(x.endsAt)] : null].forEach(function (f) { if (f) facts.appendChild(el("div", {}, el("dt", { text: f[0] }), el("dd", { text: f[1] }))); });
      return el("section", { "class": "sale-card" }, el("div", { "class": "head" }, el("h2", { text: "מנוי " + saleName(x) }), el("span", { "class": "tag " + SALE[x.state][1], text: SALE[x.state][0] })), facts);
    });
  }
  function saleRow(x, side, sub) {
    var p = everyone().filter(function (y) { return y.id === x.userId; })[0];
    return el("button", { type: "button", "class": "row", on: function () { if (x.userId) open(p || { id: x.userId }); } }, p ? face(p) : el("span", { "class": "face d-member", "aria-hidden": "true", text: x.name.charAt(0) }), el("span", {}, el("strong", { text: x.name }), el("small", { text: sub })), side);
  }
  function salesView() {
    var D = S.data.sales, host = $("v-sales"), all = sales(), soon = Date.now() + 30 * DAY;
    if (!D) { put(host, el("p", { "class": "calm warnbox", text: "נתוני הרכישות עוד לא הגיעו מהשרת." })); return; }
    var got = [], back = [], charged = 0; all.forEach(function (x) { if (paidOf(x).length) charged++; x.payments.forEach(function (y) { (y.refunded ? back : got).push([y.amount, x.currency]); }); });
    var next = all.filter(function (x) { return x.next && Date.parse(x.next.at) <= soon; }).sort(function (a, b) { return a.next.at.localeCompare(b.next.at); });
    var hero = el("section", { "class": "sheet wide purse" },
      el("div", {}, el("span", { text: "שולם עד עכשיו" }), el("b", { text: sums(got) }), el("small", { text: !charged ? "עוד לא היה חיוב ראשון" : charged === 1 ? "מלקוחה אחת" : "מ-" + charged + " לקוחות" })),
      el("div", { "class": "due" }, el("span", { text: "צפוי ב-30 הימים הקרובים" }), el("b", { text: sums(next.map(function (x) { return [x.next.amount, x.currency]; })) }), el("small", { text: !next.length ? "אין חיובים בדרך" : next.length === 1 ? "חיוב אחד, אם לא תבטל" : next.length + " חיובים, אם לא יבטלו" })),
      back.length ? el("div", {}, el("span", { text: "הוחזר" }), el("b", { text: sums(back) }), el("small", { text: "לא נספר בשולם" })) : null);
    var chips = el("div", { "class": "quick", role: "group", "aria-label": "סינון רכישות" });
    if (saleOnly && !all.some(function (x) { return x.state === saleOnly; })) saleOnly = null;
    [[null, "הכול"]].concat(Object.keys(SALE).map(function (k) { return [k, SALE[k][0]]; })).forEach(function (c) { var n = all.filter(function (x) { return !c[0] || x.state === c[0]; }).length; if (n || !c[0]) chips.appendChild(el("button", { type: "button", "aria-pressed": String(saleOnly === c[0]), on: function () { saleOnly = c[0]; salesView(); } }, c[1], el("b", { text: n }))); });
    var coming = el("section", { "class": "sheet" }, el("h2", { text: "החיובים הבאים" })); next.slice(0, 12).forEach(function (x) { coming.appendChild(saleRow(x, el("span", { "class": "sum" }, el("b", { text: money(x.next.amount, x.currency) })), dayWord(x.next.at) + " · " + saleName(x))); }); if (!next.length) coming.appendChild(el("p", { "class": "empty", text: "אין חיוב צפוי בחודש הקרוב." }));
    var off = all.filter(function (x) { return x.code; }), steps = (D.offer && !S.track ? [["ראו את ההצעה", D.offer.saw, "פוסטהוג", null], ["לחצו לקנות", D.offer.tapped, "פוסטהוג", null]] : []).concat([["קנו בחצי מחיר", off.length, "רווניוקאט", null], ["כבר חויבו", off.filter(function (x) { return paidOf(x).some(function (y) { return Math.abs(y.amount - (x.plan === "yearly" ? 99.9 : 16.9)) < .01; }); }).length, "רווניוקאט", null]]);
    var fun = funnel("מבצע חצי מחיר", "כמה ראו, לחצו, קנו וחויבו. פוסטהוג מפספס חלק מהנשים.", steps); fun.classList.remove("wide");
    var mix = el("section", { "class": "sheet wide" }, el("h2", { text: "מה הן קנו" })), ol = el("div", { "class": "mix" });
    [["yearly", true], ["yearly", false], ["monthly", true], ["monthly", false]].forEach(function (m) { var here = all.filter(function (x) { return x.plan === m[0] && !!x.code === m[1]; }), sum = []; here.forEach(function (x) { paidOf(x).forEach(function (y) { sum.push([y.amount, x.currency]); }); }); ol.appendChild(el("div", {}, el("span", { text: PLAN[m[0]] + (m[1] ? " בחצי מחיר" : " רגיל") }), el("b", { text: here.length }), el("small", { text: "שולם " + sums(sum) }))); });
    mix.appendChild(ol);
    var list = el("section", { "class": "sheet wide" }, el("h2", { text: "כל הרכישות" }), chips), rows = el("div", { "class": "rows" }); all.filter(function (x) { return !saleOnly || x.state === saleOnly; }).forEach(function (x) { rows.appendChild(saleRow(x, el("span", { "class": "sum" }, el("b", { text: sums(paidOf(x).map(function (y) { return [y.amount, x.currency]; })) }), el("em", { "class": "tag " + SALE[x.state][1], text: SALE[x.state][0] })), saleName(x) + " · " + when(x.startedAt))); }); if (!all.length) rows.appendChild(el("p", { "class": "empty", text: "עוד אין רכישות." })); list.appendChild(rows);
    var notes = ["הסכומים הם מה שהלקוחה משלמת, לפני העמלה של אפל ולפני מע״מ.", "נספרות רכישות מאז ההצטרפות לאתגר או ההרשמה, בלי רכישות בדיקה ומתנות."]; if (!D.history) notes.push("כרגע נשמר רק התשלום האחרון של כל לקוחה."); if (D.unchecked) notes.push("רווניוקאט לא ענה על " + D.unchecked + " נשים, ומוצג עליהן המידע האחרון שידוע.");
    put(host, el("div", { "class": "grid" }, hero, coming, fun, list, mix, el("p", { "class": "muted wide note", text: notes.join(" ") })));
  }

  function render() { if (!S.data) return; frame(); if (S.view === "home") home(); else if (S.view === "map") drawMap(); else if (S.view === "journey") journey(); else if (S.view === "people") peopleView(); else if (S.view === "sales") salesView(); else pace(); panel(); }

  // ── Data and sign-in ──────────────────────────────────────────────────────
  function gate(text, login, swap) { document.body.dataset.stage = "gate"; $("gate-text").textContent = text; $("login").hidden = !login; $("switch").hidden = !swap; }
  function editing() { var a = document.activeElement; return !!a && $("app").contains(a) && (a.tagName === "SELECT" || a.tagName === "TEXTAREA" || a.type === "date"); }
  function receive(data) {
    // Never redraw under his hands: a half-written note would be lost.
    if (S.data && editing()) { S.data.generatedAt = data.generatedAt; S.failed = false; return; }
    var raw = JSON.stringify([data.people, data.leads, data.days, data.analytics, data.sales]), same = raw === S.raw, first = !S.data; S.data = data; S.raw = raw; S.failed = false; document.body.dataset.stage = "app";
    if (same && !first) status(); else render(); if (first) snap("peek");
  }
  async function load() {
    if (S.busy) return; S.busy = true; status(); var saves = S.saves;
    try {
      var r = await sb.auth.getSession(), session = r.data && r.data.session;
      if (!session) { S.data = null; gate("כניסה לחשבון הניהול בלבד.", true); return; }
      var res = await fetch(API + "/functions/v1/challenge-dashboard", { method: "POST", headers: { Authorization: "Bearer " + session.access_token, apikey: KEY } });
      if (res.status === 401) { S.data = null; await sb.auth.signOut({ scope: "local" }); gate("החיבור פג. צריך להיכנס שוב.", true); return; }
      if (res.status === 403) { S.data = null; gate("לחשבון הזה אין גישה. צריך להיכנס עם חשבון הניהול.", false, true); return; }
      if (!res.ok) throw new Error("http " + res.status); var fresh = await res.json(); if (saves === S.saves && !S.saving) receive(fresh); // an answer from before a save would undo it on screen
    } catch (e) { S.failed = true; if (!S.data) gate("לא הצלחתי לטעון את הנתונים. ננסה שוב בעוד דקה.", false); } finally { S.busy = false; status(); }
  }
  async function signOut() { if (sb) await sb.auth.signOut({ scope: "local" }); S.data = null; S.raw = ""; S.person = null; S.station = null; panelSig = ""; gate("כניסה לחשבון הניהול בלבד.", true); }

  var saved = null; try { saved = localStorage.getItem("2act-manage-theme"); } catch (e) { /* private mode */ }
  setTheme(saved ? saved === "dark" : matchMedia("(prefers-color-scheme: dark)").matches);
  $("refresh").addEventListener("click", function () { if (sb) load(); }); $("zin").addEventListener("click", function () { map.zoom(1.5); }); $("zout").addEventListener("click", function () { map.zoom(1 / 1.5); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && S.data) { S.station = null; open(null); if (S.view === "map") { map.reset(); drawMap(); } } });
  wide.addEventListener("change", function () { panelSig = ""; $("panel").style.transform = ""; frameMap(); render(); snap("peek"); });

  // Local design preview with made-up data; never on the real site.
  if (location.hostname === "localhost") { window.__challengePreview = receive; window.__challengeSave = save; window.__challengeTheme = setTheme; gate("תצוגה מקומית", true); return; }

  sb = window.supabase.createClient(API, KEY, { auth: { flowType: "pkce", storageKey: "2act-manage" } });
  $("login").addEventListener("click", function () { sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: "https://2act-app.com/manage/challenge/", queryParams: { prompt: "select_account" } } }); });
  $("switch").addEventListener("click", signOut);
  load(); setInterval(function () { if (!document.hidden) load(); }, REFRESH_MS); document.addEventListener("visibilitychange", function () { if (!document.hidden) load(); });
})();
