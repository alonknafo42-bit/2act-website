// 2Act open running challenge: landing page logic. No dependencies.
// The page is fully readable without this file; it only fills in the values
// below, runs the countdown, handles the store button and reports events.
(function () {
  "use strict";

  // ---------------------------------------------------------------------
  // SETTINGS. Everything that may change lives here: names, dates, prizes,
  // the store link. Edit values only; no layout or styling depends on them.
  //
  // A value wrapped in [square brackets] is a PLACEHOLDER that still needs
  // a real answer. While any placeholder remains the page shows it with a
  // dashed outline and a "draft" bar, so it cannot go live unnoticed.
  // ---------------------------------------------------------------------
  var CONFIG = {
    challengeName: "2027 מתחילה בריצה",
    hostName: "גילי",
    // PLACEHOLDER: two or three sentences about the host, approved by her.
    hostBio: "[שניים או שלושה משפטים על גילי, בניסוח שהיא מאשרת]",

    // Must equal open_challenges.slug on the server.
    // Letters, digits and dashes only.
    slug: "run-jan",
    // The code a new participant types when the app asks for one. Today the
    // app accepts the slug itself; replace with the host's short code once
    // the server holds it (open_challenges.config.entry_codes).
    entryCode: "RUN-JAN",
    linkBase: "https://2act-app.com/o/",

    // Dates carry the Israel winter offset (+02:00) so the countdown is
    // right in any timezone the visitor is in.
    startsAt: "2027-01-01T00:00:00+02:00",      // first run day
    joinClosesAt: "2027-01-15T00:00:00+02:00",  // joining is open through 14.1
    finalOpensAt: "2027-01-27T00:00:00+02:00",  // final-run window (48 hours)
    endsAt: "2027-01-29T00:00:00+02:00",        // challenge runs through 28.1
    registrationOpensAt: "2026-12-31T00:00:00+02:00",

    prizes: {
      // PLACEHOLDERS: prize names are not decided yet.
      track10Main: "[הפרס של מסלול 10 ק״מ]",
      track5Main: "[הפרס הראשי של מסלול 5 ק״מ]",
      track5SubscriptionTerm: "[משך המנוי]"
    },

    // PLACEHOLDERS for the terms page.
    contactEmail: "[כתובת ליצירת קשר]",
    organizerLegalName: "[השם המשפטי המלא של עורכת האתגר ומספר העוסק או החברה]",
    resultsDate: "[מועד ההכרזה על הזוכות]",
    claimDays: "[מספר הימים למימוש הפרס]",

    // App Store page. "ct" is Apple's campaign tag. Apple only counts a
    // campaign when the link also carries the account's provider token
    // ("pt"), which the site does not use today: paste it here when known.
    storeUrl: "https://apps.apple.com/il/app/2act/id6762620137",
    storeCampaign: "open-challenge",
    storeProviderToken: "",

    text: {
      cta: "אני בפנים",
      comingSoon: "ייחשף בקרוב",
      ctaAfterClose: "להורדת 2Act",
      countdownBefore: "האתגר נפתח בעוד",
      started: "האתגר התחיל, אפשר להצטרף עד {joinUntil}",
      joinClosed: "ההצטרפות לאתגר נסגרה ב-{joinUntil}. האפליקציה פתוחה להורדה.",
      androidNotice: "האתגר פועל בשלב הזה באייפון בלבד."
    }
  };
  // ---------------------------------------------------------------------

  var DAY = 86400000;
  var root = document.documentElement;

  function isPlaceholder(value) {
    return typeof value === "string" && /^\[.*\]$/.test(value);
  }

  // Day and month as shown in Israel, e.g. "14.1".
  function shortDate(ms) {
    try {
      var parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Jerusalem", day: "numeric", month: "numeric"
      }).formatToParts(new Date(ms));
      var day = "", month = "";
      parts.forEach(function (p) {
        if (p.type === "day") day = p.value;
        if (p.type === "month") month = p.value;
      });
      return Number(day) + "." + Number(month);
    } catch (e) {
      // No Intl timezone support: shift to Israel winter time by hand.
      var d = new Date(ms + 2 * 3600000);
      return d.getUTCDate() + "." + (d.getUTCMonth() + 1);
    }
  }

  var t = {
    registration: Date.parse(CONFIG.registrationOpensAt),
    start: Date.parse(CONFIG.startsAt),
    joinClose: Date.parse(CONFIG.joinClosesAt),
    finalOpen: Date.parse(CONFIG.finalOpensAt),
    end: Date.parse(CONFIG.endsAt)
  };

  // Values the page can show through data-cfg="key".
  var values = {
    challengeName: CONFIG.challengeName,
    entryCode: CONFIG.entryCode,
    hostName: CONFIG.hostName,
    hostBio: CONFIG.hostBio,
    prize10: CONFIG.prizes.track10Main,
    prize5: CONFIG.prizes.track5Main,
    prize5Term: CONFIG.prizes.track5SubscriptionTerm,
    contactEmail: CONFIG.contactEmail,
    organizer: CONFIG.organizerLegalName,
    resultsDate: CONFIG.resultsDate,
    claimDays: CONFIG.claimDays,
    registrationDate: shortDate(t.registration),
    startDate: shortDate(t.start),
    joinUntil: shortDate(t.joinClose - DAY),
    finalFrom: shortDate(t.finalOpen),
    endDate: shortDate(t.end - DAY),
    week1End: shortDate(t.start + 6 * DAY),
    // The four weeks of the road section, e.g. "1.1 עד 7.1".
    w1: shortDate(t.start) + " עד " + shortDate(t.start + 6 * DAY),
    w2: shortDate(t.start + 7 * DAY) + " עד " + shortDate(t.start + 13 * DAY),
    w3: shortDate(t.start + 14 * DAY) + " עד " + shortDate(t.start + 20 * DAY),
    w4: shortDate(t.start + 21 * DAY) + " עד " + shortDate(t.end - DAY)
  };

  var hasPlaceholder = false;
  document.querySelectorAll("[data-cfg]").forEach(function (el) {
    var value = values[el.getAttribute("data-cfg")];
    if (value == null) return;
    if (isPlaceholder(value)) {
      // Not decided yet. The page says so in its own voice instead of showing
      // the bracketed note; the "draft" mark still keeps it from going live.
      el.textContent = CONFIG.text.comingSoon;
      el.classList.add("ph");
      hasPlaceholder = true;
      var block = el.closest ? el.closest("[data-hide-if-ph]") : null;
      if (block) block.hidden = true;
    } else {
      el.textContent = value;
      el.classList.remove("ph");
    }
  });
  if (isPlaceholder(CONFIG.slug)) hasPlaceholder = true;
  root.classList.toggle("draft", hasPlaceholder);

  function fill(template) {
    return template.replace(/\{(\w+)\}/g, function (_, key) {
      return values[key] != null ? values[key] : "";
    });
  }

  // ---------- Measurement ----------
  // The site has no analytics tool today, and none is added here. Events
  // are handed to window.ocTrack when someone defines it, and are also
  // dispatched as a DOM event so a tool can be attached later in one place.
  function track(name, props) {
    try {
      var detail = { event: name, props: props || {} };
      if (typeof window.ocTrack === "function") window.ocTrack(name, detail.props);
      window.dispatchEvent(new CustomEvent("oc:track", { detail: detail }));
    } catch (e) { /* measurement must never break the page */ }
  }

  // ---------- Store link ----------
  function storeLink() {
    var url = CONFIG.storeUrl + "?ct=" + encodeURIComponent(CONFIG.storeCampaign);
    if (CONFIG.storeProviderToken) {
      url += "&pt=" + encodeURIComponent(CONFIG.storeProviderToken) + "&mt=8";
    }
    return url;
  }
  var challengeLink = CONFIG.linkBase + encodeURIComponent(CONFIG.slug);
  var isAndroid = /android/i.test(navigator.userAgent || "");
  var ctas = Array.prototype.slice.call(document.querySelectorAll("[data-cta]"));

  // Synchronous copy. Works inside the tap handler on iOS, including in
  // in-app browsers that do not expose the async clipboard API.
  function copySync(text) {
    var area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.setAttribute("aria-hidden", "true");
    area.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px";
    document.body.appendChild(area);
    var ok = false;
    try {
      area.focus({ preventScroll: true });
      area.select();
      area.setSelectionRange(0, text.length);
      ok = document.execCommand("copy");
    } catch (e) {
      ok = false;
    }
    document.body.removeChild(area);
    return ok;
  }

  // The app looks at the clipboard once after install, so the tap leaves
  // the challenge link there before going to the store. Copying is a
  // shortcut only: any failure is silent and the visitor still reaches
  // the store.
  function onCtaClick(event) {
    var link = event.currentTarget;
    track("challenge_cta_click", { position: link.getAttribute("data-cta") });

    var copied = false;
    try { copied = copySync(challengeLink); } catch (e) { copied = false; }
    if (copied) return; // the link navigates on its own

    var clip = navigator.clipboard;
    if (!clip || typeof clip.writeText !== "function") return;
    // Plain primary taps only; leave new-tab clicks alone.
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    event.preventDefault();
    var href = link.href;
    var left = false;
    var go = function () {
      if (left) return;
      left = true;
      window.location.assign(href);
    };
    try {
      clip.writeText(challengeLink).then(go, go);
    } catch (e) {
      go();
      return;
    }
    window.setTimeout(go, 350);
  }

  if (isAndroid) {
    root.classList.add("is-android");
    document.querySelectorAll("[data-android-notice]").forEach(function (el) {
      el.textContent = CONFIG.text.androidNotice;
      el.hidden = false;
    });
    ctas.forEach(function (link) { link.hidden = true; });
  } else {
    ctas.forEach(function (link) {
      link.href = storeLink();
      link.addEventListener("click", onCtaClick);
    });
  }

  // ---------- Countdown ----------
  var box = document.querySelector("[data-countdown]");
  var statusLine = document.querySelector("[data-status]");
  var units = {};
  document.querySelectorAll("[data-unit]").forEach(function (el) {
    units[el.getAttribute("data-unit")] = el;
  });
  var timer = null;

  function setCtaLabel(label) {
    document.querySelectorAll("[data-cta-label]").forEach(function (el) {
      el.textContent = label;
    });
  }

  function pad(n) { return n < 10 ? "0" + n : String(n); }

  function tick() {
    var now = Date.now();
    var left = t.start - now;

    if (left > 0) {
      var total = Math.floor(left / 1000);
      var days = Math.floor(total / 86400);
      if (units.days) {
        units.days.textContent = String(days);
        var daysLabel = units.days.nextElementSibling;
        if (daysLabel) daysLabel.textContent = days === 1 ? "יום" : "ימים";
      }
      if (units.hours) units.hours.textContent = pad(Math.floor((total % 86400) / 3600));
      if (units.minutes) units.minutes.textContent = pad(Math.floor((total % 3600) / 60));
      if (units.seconds) units.seconds.textContent = pad(total % 60);
      if (box) box.hidden = false;
      if (statusLine) statusLine.textContent = CONFIG.text.countdownBefore;
      root.setAttribute("data-phase", "before");
      return;
    }

    if (box) box.hidden = true;
    if (timer) { window.clearInterval(timer); timer = null; }
    if (now < t.joinClose) {
      if (statusLine) statusLine.textContent = fill(CONFIG.text.started);
      root.setAttribute("data-phase", "open");
    } else {
      if (statusLine) statusLine.textContent = fill(CONFIG.text.joinClosed);
      setCtaLabel(CONFIG.text.ctaAfterClose);
      root.setAttribute("data-phase", "closed");
    }
  }

  setCtaLabel(CONFIG.text.cta);
  if (statusLine) {
    tick();
    if (Date.now() < t.start) timer = window.setInterval(tick, 1000);
  }

  // ---------- Sticky button ----------
  // Shown whenever the hero button is out of view, so there is always one
  // main button on screen and never two stacked.
  var sticky = document.querySelector("[data-sticky]");
  var heroCta = document.querySelector("[data-hero-cta]");
  if (sticky) {
    // Every place on the page that already shows the main button.
    var ownButtons = Array.prototype.slice.call(document.querySelectorAll("[data-hero-cta], [data-own-cta]"));
    if (heroCta && "IntersectionObserver" in window) {
      var inView = 0;
      var visible = [];
      new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          var i = visible.indexOf(entry.target);
          if (entry.isIntersecting && i === -1) visible.push(entry.target);
          if (!entry.isIntersecting && i !== -1) visible.splice(i, 1);
        });
        inView = visible.length;
        sticky.classList.toggle("is-shown", inView === 0);
      }, { threshold: 0 }).observe(ownButtons[0]);
      // One observer per block keeps the count simple and exact.
      ownButtons.slice(1).forEach(function (el) {
        new IntersectionObserver(function (entries) {
          entries.forEach(function (entry) {
            var i = visible.indexOf(entry.target);
            if (entry.isIntersecting && i === -1) visible.push(entry.target);
            if (!entry.isIntersecting && i !== -1) visible.splice(i, 1);
          });
          sticky.classList.toggle("is-shown", visible.length === 0);
        }, { threshold: 0 }).observe(el);
      });
    } else {
      sticky.classList.add("is-shown");
    }
  }

  // ---------- Events ----------
  track("challenge_page_view", {
    path: location.pathname,
    via_invite_link: /^\/o\//.test(location.pathname),
    platform: isAndroid ? "android" : "other"
  });

  var marks = [25, 50, 75, 100];
  var reached = {};
  var queued = false;
  function measureDepth() {
    queued = false;
    var doc = document.documentElement;
    var scrollable = doc.scrollHeight - window.innerHeight;
    var percent = scrollable <= 0 ? 100 : ((window.scrollY || doc.scrollTop) / scrollable) * 100;
    marks.forEach(function (mark) {
      if (percent >= mark - 1 && !reached[mark]) {
        reached[mark] = true;
        track("challenge_scroll_depth", { percent: mark });
      }
    });
  }
  if (document.querySelector("[data-track-scroll]")) {
    window.addEventListener("scroll", function () {
      if (queued) return;
      queued = true;
      (window.requestAnimationFrame || window.setTimeout)(measureDepth);
    }, { passive: true });
  }

  // Exposed for the local test page only; nothing on the site reads it.
  window.__ocChallenge = { config: CONFIG, values: values, storeLink: storeLink, challengeLink: challengeLink };
})();
