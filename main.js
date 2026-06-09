/* Taxi 80er – UI-Grundlogik: Mobile-Nav, Reveal, Jahr */
(function () {
  "use strict";

  // Mobile-Navigation
  var burger = document.getElementById("burger");
  var mobile = document.getElementById("mobileNav");
  if (burger && mobile) {
    burger.addEventListener("click", function () {
      var open = mobile.classList.toggle("is-open");
      burger.classList.toggle("is-open", open);
      burger.setAttribute("aria-expanded", open ? "true" : "false");
    });
    mobile.querySelectorAll("a, button").forEach(function (a) {
      a.addEventListener("click", function () {
        mobile.classList.remove("is-open");
        burger.classList.remove("is-open");
        burger.setAttribute("aria-expanded", "false");
      });
    });
  }

  // Scroll-Reveal
  var els = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window && els.length) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -8% 0px" });
    els.forEach(function (el) { io.observe(el); });
  } else {
    els.forEach(function (el) { el.classList.add("is-in"); });
  }

  // Jahr im Footer
  var y = document.getElementById("year");
  if (y) y.textContent = new Date().getFullYear();

  var CFG = window.TAXI80 || {};

  // Kontaktformular
  var cform = document.getElementById("contactForm");
  if (cform) {
    cform.addEventListener("submit", function (e) {
      e.preventDefault();
      var f = cform.elements;
      var data = {
        name: (f.name.value || "").trim(),
        phone: (f.phone.value || "").trim(),
        email: (f.email.value || "").trim(),
        message: (f.message.value || "").trim()
      };
      var invalid = [];
      ["name", "email", "message"].forEach(function (k) {
        if (!data[k]) { f[k].classList.add("is-invalid"); invalid.push(f[k]); }
        else f[k].classList.remove("is-invalid");
      });
      if (invalid.length) { invalid[0].focus(); return; }

      var endpoint = (CFG.endpoints && CFG.endpoints.contact) || "";
      if (endpoint) {
        fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=UTF-8" },
          body: JSON.stringify({ kind: "kontakt", contact: data }),
          keepalive: true, mode: "cors"
        }).catch(function () {});
      } else {
        try { console.info("[Taxi 80er · Demo] Kontaktanfrage:", data); } catch (e2) {}
      }
      var okEl = cform.querySelector(".cform__ok");
      if (okEl) okEl.classList.add("is-show");
      cform.reset();
    });
  }

  // Cookie-Banner
  var cookie = document.getElementById("cookie");
  if (cookie) {
    var KEY = "taxi80_cookie_consent";
    var decided = false;
    try { decided = !!localStorage.getItem(KEY); } catch (e3) {}
    if (!decided) {
      setTimeout(function () {
        cookie.classList.add("is-show");
        document.body.classList.add("cookie-open");
      }, 900);
    }
    cookie.querySelectorAll("[data-cookie]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        try { localStorage.setItem(KEY, btn.getAttribute("data-cookie")); } catch (e4) {}
        cookie.classList.remove("is-show");
        document.body.classList.remove("cookie-open");
      });
    });
  }
})();
