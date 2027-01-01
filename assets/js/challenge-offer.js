// The participants' offer. Every value that may change is in OFFER.
// The page works only between opensAt and endsAt, and only when `ready` is
// true: the codes exist in App Store Connect and the prices match it.
(function () {
  "use strict";
  var OFFER = {
    ready: false,
    appId: "6762620137",
    opensAt: "2027-01-05T00:00:00+02:00",
    endsAt: "2027-02-01T00:00:00+02:00", // through 31.1
    yearly: { code: "RUN27YEAR", offer: "99.90", full: "199.90" },
    monthly: { code: "RUN27MONTH", offer: "16.90", full: "34.90" }
  };

  var preview = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).get("preview");
  var nis = function (v) { return "₪" + v; };
  var values = {
    yearlyOffer: nis(OFFER.yearly.offer), yearlyFull: nis(OFFER.yearly.full),
    monthlyOffer: nis(OFFER.monthly.offer), monthlyFull: nis(OFFER.monthly.full)
  };
  document.querySelectorAll("[data-of]").forEach(function (el) {
    var v = values[el.getAttribute("data-of")];
    if (v) el.textContent = v;
  });

  var now = Date.now();
  var phase = preview || (now >= Date.parse(OFFER.endsAt) ? "ended" : !OFFER.ready || now < Date.parse(OFFER.opensAt) ? "soon"
    : /android/i.test(navigator.userAgent) ? "android" : "open");

  // The line on the challenge page: only while the offer can be redeemed.
  var band = document.querySelector("[data-offer-band]");
  if (band && phase === "open") band.hidden = false;

  var form = document.querySelector("[data-offer]");
  if (!form) return;
  var button = form.querySelector("[data-redeem]");
  var terms = form.querySelector("[data-terms]");
  var state = form.querySelector("[data-state]");

  function render() {
    var yearly = form.elements.plan.value === "yearly";
    var plan = yearly ? OFFER.yearly : OFFER.monthly;
    terms.textContent = yearly
      ? "השנה הראשונה ב-" + plan.offer + " ₪. אחר כך המנוי מתחדש אוטומטית ב-" + plan.full + " ₪ לשנה, עד שמבטלים."
      : "החודש הראשון ב-" + plan.offer + " ₪. אחר כך המנוי מתחדש אוטומטית ב-" + plan.full + " ₪ לחודש, עד שמבטלים.";
    button.href = "https://apps.apple.com/redeem?ctx=offercodes&id=" + OFFER.appId + "&code=" + plan.code;
  }
  function close(message) { button.hidden = true; state.textContent = message; state.hidden = false; }

  form.addEventListener("change", render);
  form.addEventListener("submit", function (e) { e.preventDefault(); });
  render();

  // One real end, counted in days.
  var days = Math.ceil((Date.parse(OFFER.endsAt) - now) / 864e5);
  var left = document.querySelector("[data-left]");
  if (left && phase === "open" && days > 0) left.textContent = days === 1 ? "היום האחרון" : days === 2 ? "עד 31.1, נשארו יומיים" : "עד 31.1, נשארו " + days + " ימים";

  // The bar carries the price while the hero button and the plans are off screen.
  var bar = document.querySelector("[data-bar]");
  if (bar && phase === "open" && "IntersectionObserver" in window) {
    var seen = [document.querySelector(".of-hero .cta"), form].map(function (el) { return { el: el, on: true }; });
    bar.classList.add("is-off");
    bar.hidden = false;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { seen.forEach(function (x) { if (x.el === e.target) x.on = e.isIntersecting; }); });
      bar.classList.toggle("is-off", seen.some(function (x) { return x.on; }));
    });
    seen.forEach(function (x) { io.observe(x.el); });
  }

  if (phase === "ended") close("ההטבה הסתיימה ב-31.1. אפשר להצטרף למנוי במחיר הרגיל, מתוך האפליקציה.");
  if (phase === "soon") close("ההטבה עוד לא נפתחה.");
  if (phase === "android") close("ההטבה היא לאייפון בלבד.");
})();
