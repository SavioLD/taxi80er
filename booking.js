/* ============================================================
   Taxi 80er GmbH – Online-Fahrtbuchung
   ----------------------------------------------------------------
   Ablauf:
   1. Fahrgast wählt Fahrtart
   2. Fahrgast gibt Route + Wunschzeit an → Live-Preisschätzung
   3. Fahrgast hinterlegt Kontaktdaten → Anfrage wird gesendet
   4. Fahrgast erhält einen Fahrt-Code. Über „Meine Fahrt" kann er
      den Status sehen, die Fahrt verschieben oder stornieren.
   ----------------------------------------------------------------
   Backend: localStorage (Demo) + optionaler Webhook
   (TAXI80.endpoints.notify). Ohne Endpoint → mailto-Fallback an
   TAXI80.firma.email. Status-Updates der Zentrale werden im
   Produktivbetrieb über denselben Endpoint eingespielt.
============================================================ */
(function () {
  "use strict";

  var CFG = window.TAXI80 || {};
  var FIRMA = CFG.firma || {};
  var ZIELE = CFG.ziele || [];
  var FAHRTARTEN = CFG.fahrtarten || [];
  var STORAGE = (CFG.storage || {});
  var UTIL = CFG.util || {};

  var STATUS_META = {
    requested:   { label: "Angefragt – wartet auf Bestätigung", css: "is-pending" },
    confirmed:   { label: "Bestätigt", css: "is-ok" },
    alternative: { label: "Alternativvorschlag der Zentrale", css: "is-info" },
    declined:    { label: "Abgelehnt", css: "is-bad" },
    cancelled:   { label: "Storniert", css: "is-mute" }
  };

  var LEAD_MIN = 30; // frühester Wunschtermin = jetzt + 30 Min

  // ---------- Icons --------------------------------------------------
  var ICONS = {
    car:       '<path d="M5 17a2 2 0 1 0 4 0M15 17a2 2 0 1 0 4 0M3 17v-4l2-5a2 2 0 0 1 1.9-1.3h10.2A2 2 0 0 1 19 8l2 5v4M3 13h18"/>',
    plane:     '<path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5L21 16z"/>',
    cross:     '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>',
    briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    road:      '<path d="M4 21 8 3M20 21 16 3M12 5v3M12 11v3M12 17v3"/>',
    chat:      '<path d="M21 11.5a8.4 8.4 0 0 1-8.5 8.4 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.4 8.4 0 0 1 12.5 3 8.4 8.4 0 0 1 21 11.5z"/>',
    train:     '<rect x="5" y="3" width="14" height="13" rx="3"/><path d="M5 11h14M9 19l-2 2M15 19l2 2"/><circle cx="8.5" cy="13.5" r="1"/><circle cx="15.5" cy="13.5" r="1"/>',
    pin:       '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
    clock:     '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'
  };
  function svg(name, size) {
    var s = size || 22;
    return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" ' +
           'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (ICONS[name] || ICONS.car) + '</svg>';
  }

  // ---------- Helpers ------------------------------------------------
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function el(tag, attrs, html) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === "class") e.className = attrs[k]; else e.setAttribute(k, attrs[k]);
    });
    if (html != null) e.innerHTML = html;
    return e;
  }
  function pad(n) { return n < 10 ? "0" + n : "" + n; }
  function isoDate(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function parseIso(s) { var p = String(s).split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function escapeHtml(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[c];
    });
  }
  function getUid() {
    var u = localStorage.getItem(STORAGE.uid);
    if (u && u.trim()) return u.trim();
    var id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : "tx-" + Date.now() + "-" + Math.random().toString(16).slice(2);
    localStorage.setItem(STORAGE.uid, id);
    return id;
  }
  function genCode() {
    var rnd = function () { return Math.random().toString(36).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4).padEnd(4, "0"); };
    return "TX-" + rnd() + "-" + rnd();
  }
  function fmtDateLong(d) { return d.toLocaleDateString("de-DE", { weekday: "long", day: "2-digit", month: "long", year: "numeric" }); }
  function fmtPreis(p) { return (UTIL.eur ? UTIL.eur(p) : (p.toFixed(2) + " €")); }

  // ---------- Storage ------------------------------------------------
  function loadRides() {
    try { var raw = localStorage.getItem(STORAGE.rides); var a = raw ? JSON.parse(raw) : []; return Array.isArray(a) ? a : []; }
    catch (e) { return []; }
  }
  function saveRides(list) { localStorage.setItem(STORAGE.rides, JSON.stringify(list)); }
  function upsertRide(r) {
    var list = loadRides();
    var i = list.findIndex(function (x) { return x.code === r.code; });
    if (i >= 0) list[i] = r; else list.push(r);
    saveRides(list); return r;
  }
  function findByCode(code) { return loadRides().find(function (r) { return r.code === String(code).trim().toUpperCase(); }); }
  function userRides(uid) {
    return loadRides()
      .filter(function (r) { return r.uid === uid && r.status !== "cancelled"; })
      .sort(function (a, b) { return (a.date + a.time).localeCompare(b.date + b.time); });
  }

  // ---------- Zentrale benachrichtigen -------------------------------
  function notifyDispatch(r, kind) {
    var endpoint = (CFG.endpoints && CFG.endpoints.notify) || "";
    if (endpoint) {
      try {
        fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=UTF-8" },
          body: JSON.stringify({ kind: kind, ride: r }),
          keepalive: true, mode: "cors"
        }).catch(function () {});
      } catch (e) {}
      return;
    }
    // Demo-Modus (kein Endpoint gesetzt): nur protokollieren – die Buchung
    // bleibt voll funktionsfähig (localStorage + Fahrt-Code). Im Produktiv-
    // betrieb benachrichtigt endpoints.notify die Zentrale.
    try {
      console.info("[Taxi 80er · Demo] Buchungs-Benachrichtigung (" + kind + "):", {
        code: r.code, status: r.status, fahrtart: r.fahrtart.name,
        von: r.von, nach: r.nach, wann: r.date + " " + r.time + " Uhr",
        personen: r.personen, km: r.km, preis: r.preis, hin_rueck: r.hin_rueck,
        name: r.name, phone: r.phone, email: r.email, notes: r.notes
      });
    } catch (e) {}
  }

  // ---------- State --------------------------------------------------
  var state = {
    step: 1,
    fahrtart: null,
    von: "", nach: "", date: "", time: "",
    personen: 1, km: null, hin_rueck: false,
    rescheduleCode: null,
    contact: { name: "", phone: "", email: "", notes: "" },
    _last: null
  };
  function resetState() {
    state.step = 1; state.fahrtart = null;
    state.von = ""; state.nach = ""; state.date = ""; state.time = "";
    state.personen = 1; state.km = null; state.hin_rueck = false;
    state.rescheduleCode = null;
    state.contact = { name: "", phone: "", email: "", notes: "" };
  }

  function estPrice() {
    if (!state.km || state.km <= 0) return null;
    return (UTIL.schaetzePreis ? UTIL.schaetzePreis(state.km, { hin_rueck: state.hin_rueck, grossraum: state.personen >= 5 }) : null);
  }

  // ---------- Markup -------------------------------------------------
  function injectMarkup() {
    var root = el("div", { class: "tx-bk-root" });
    root.innerHTML =
      '<div class="tx-bk-overlay" data-bk-overlay hidden>' +
        '<div class="tx-bk-modal" role="dialog" aria-modal="true" aria-labelledby="tx-bk-title">' +
          '<header class="tx-bk-head">' +
            '<div><span class="tx-bk-pill">Fahrt buchen</span><h2 id="tx-bk-title">Fahrt anfragen</h2></div>' +
            '<button class="tx-bk-close" type="button" data-bk-close aria-label="Schließen">' +
              '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>' +
            '</button>' +
          '</header>' +
          '<ol class="tx-bk-steps" data-bk-steps>' +
            '<li class="is-active" data-step="1"><span>1</span>Fahrtart</li>' +
            '<li data-step="2"><span>2</span>Route &amp; Zeit</li>' +
            '<li data-step="3"><span>3</span>Kontakt</li>' +
            '<li data-step="4"><span>4</span>Fertig</li>' +
          '</ol>' +
          '<div class="tx-bk-body" data-bk-body></div>' +
          '<footer class="tx-bk-foot" data-bk-foot></footer>' +
        '</div>' +
      '</div>' +

      '<div class="tx-bk-overlay" data-mn-overlay hidden>' +
        '<div class="tx-bk-modal tx-bk-modal--narrow" role="dialog" aria-modal="true" aria-labelledby="tx-mn-title">' +
          '<header class="tx-bk-head">' +
            '<div><span class="tx-bk-pill">Meine Fahrt</span><h2 id="tx-mn-title">Fahrt verwalten</h2></div>' +
            '<button class="tx-bk-close" type="button" data-mn-close aria-label="Schließen">' +
              '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>' +
            '</button>' +
          '</header>' +
          '<div class="tx-bk-body" data-mn-body></div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(root);
  }

  // ---------- Open / Render ------------------------------------------
  function open(prefill) {
    resetState();
    if (prefill) {
      if (prefill.artId) { var a = FAHRTARTEN.find(function (x) { return x.id === prefill.artId; }); if (a) { state.fahrtart = a; state.step = 2; } }
      if (prefill.von) state.von = prefill.von;
      if (prefill.nach) state.nach = prefill.nach;
      if (prefill.km) state.km = prefill.km;
      if (prefill.hin_rueck) state.hin_rueck = true;
    }
    showOverlay(true);
    render();
  }
  function openReschedule(code) {
    var r = findByCode(code);
    if (!r) return;
    resetState();
    state.step = 2;
    state.fahrtart = FAHRTARTEN.find(function (x) { return x.id === r.fahrtart.id; }) || r.fahrtart;
    state.von = r.von; state.nach = r.nach; state.date = r.date; state.time = r.time;
    state.personen = r.personen || 1; state.km = r.km || null; state.hin_rueck = !!r.hin_rueck;
    state.rescheduleCode = r.code;
    state.contact = { name: r.name, phone: r.phone, email: r.email, notes: r.notes || "" };
    showOverlay(true);
    render();
  }
  function showOverlay(show) {
    $("[data-bk-overlay]").hidden = !show;
    document.body.classList.toggle("tx-locked", show);
  }

  function render() {
    var body = $("[data-bk-body]"), foot = $("[data-bk-foot]");
    $$("[data-bk-steps] li").forEach(function (li) {
      var s = +li.getAttribute("data-step");
      li.classList.toggle("is-active", s === state.step);
      li.classList.toggle("is-done", s < state.step);
    });
    if (state.step === 1) stepArt(body, foot);
    else if (state.step === 2) stepRoute(body, foot);
    else if (state.step === 3) stepKontakt(body, foot);
    else stepDone(body, foot);
  }

  // -- Step 1: Fahrtart ----
  function stepArt(body, foot) {
    body.innerHTML =
      '<p class="tx-bk-lead">Wofür brauchen Sie ein Taxi? Wählen Sie Ihre Fahrtart – im nächsten Schritt sehen Sie direkt eine Preisschätzung.</p>' +
      '<div class="tx-bk-services">' +
        FAHRTARTEN.map(function (a) {
          var active = state.fahrtart && state.fahrtart.id === a.id ? " is-active" : "";
          return '<button type="button" class="tx-bk-service' + active + '" data-art="' + a.id + '">' +
                   '<span class="tx-bk-service__ico">' + svg(a.icon, 20) + '</span>' +
                   '<span class="tx-bk-service__name">' + escapeHtml(a.name) + '</span>' +
                   '<span class="tx-bk-service__desc">' + escapeHtml(a.desc) + '</span>' +
                 '</button>';
        }).join("") +
      '</div>';
    $$("[data-art]", body).forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-art");
        if (id === "sonstige") { connectToStaff(); return; }
        state.fahrtart = FAHRTARTEN.find(function (x) { return x.id === id; });
        state.step = 2; render();
      });
    });
    foot.innerHTML =
      '<span class="tx-bk-foot__hint">Schritt 1 von 4</span>' +
      '<div class="tx-bk-foot__actions"><button type="button" class="tx-bk-btn tx-bk-btn--ghost" data-bk-cancel>Abbrechen</button></div>';
    bindCancel(foot);
  }

  // -- Step 2: Route & Zeit ----
  function stepRoute(body, foot) {
    var a = state.fahrtart;
    var minDate = isoDate(new Date());
    body.innerHTML =
      '<div class="tx-bk-summary">' +
        '<div><strong>' + escapeHtml(a.name) + '</strong><span class="tx-bk-summary__meta">' + escapeHtml(a.desc) + '</span></div>' +
        '<button type="button" class="tx-bk-link" data-bk-changeart>Fahrtart ändern</button>' +
      '</div>' +
      '<form class="tx-bk-form" data-bk-form novalidate>' +
        '<label class="tx-bk-field tx-bk-field--full"><span>Abholadresse *</span>' +
          '<input type="text" name="von" autocomplete="street-address" placeholder="z. B. Rietstraße 12, Villingen" value="' + escapeHtml(state.von) + '" /></label>' +
        '<label class="tx-bk-field tx-bk-field--full"><span>Zielort *</span>' +
          '<input type="text" name="nach" placeholder="z. B. Flughafen Zürich" value="' + escapeHtml(state.nach) + '" /></label>' +
        '<div class="tx-bk-field tx-bk-field--full"><span>Häufige Ziele ab VS</span>' +
          '<div class="calc__chips" data-bk-ziele>' +
            ZIELE.map(function (z) {
              return '<button type="button" class="calc__chip" data-ziel="' + z.id + '" data-km="' + z.km + '" data-name="' + escapeHtml(z.name) + '">' + svg(z.icon, 14) + escapeHtml(z.name) + '</button>';
            }).join("") +
          '</div>' +
        '</div>' +
        '<div class="tx-bk-row2">' +
          '<label class="tx-bk-field"><span>Datum *</span><input type="date" name="date" min="' + minDate + '" value="' + escapeHtml(state.date) + '" /></label>' +
          '<label class="tx-bk-field"><span>Uhrzeit *</span><input type="time" name="time" value="' + escapeHtml(state.time) + '" /></label>' +
        '</div>' +
        '<div class="tx-bk-row2">' +
          '<label class="tx-bk-field"><span>Personen</span><select name="personen">' +
            [1,2,3,4,5,6,7,8].map(function (n) { return '<option value="' + n + '"' + (state.personen === n ? ' selected' : '') + '>' + n + (n === 1 ? ' Person' : ' Personen') + '</option>'; }).join("") +
          '</select></label>' +
          '<label class="tx-bk-field"><span>Entfernung (km, optional)</span><input type="number" name="km" min="0" step="1" inputmode="numeric" placeholder="z. B. 12" value="' + (state.km != null ? state.km : "") + '" /></label>' +
        '</div>' +
        '<label class="tx-bk-field tx-bk-field--full" style="display:flex;flex-direction:row;align-items:center;gap:10px;font-weight:600;color:var(--muted);">' +
          '<input type="checkbox" name="hin_rueck" style="width:18px;height:18px;accent-color:var(--yellow);"' + (state.hin_rueck ? ' checked' : '') + ' /> Hin- und Rückfahrt' +
        '</label>' +
        '<div class="tx-bk-estimate" data-bk-est>' +
          '<div class="lbl">Unverbindliche Preisschätzung<b data-est-detail>Bitte Entfernung angeben oder Ziel wählen</b></div>' +
          '<div class="amount" data-est-amount>—</div>' +
        '</div>' +
      '</form>';

    $("[data-bk-changeart]", body).addEventListener("click", function () { syncRouteForm(); state.step = 1; render(); });

    var form = $("[data-bk-form]", body);
    // Zielauswahl-Chips
    $$("[data-ziel]", body).forEach(function (chip) {
      chip.addEventListener("click", function () {
        $$("[data-ziel]", body).forEach(function (c) { c.classList.remove("is-active"); });
        chip.classList.add("is-active");
        form.elements.nach.value = chip.getAttribute("data-name");
        form.elements.km.value = chip.getAttribute("data-km");
        readForm(form); updateEstimate(body);
      });
    });
    ["von","nach","date","time","personen","km","hin_rueck"].forEach(function (n) {
      var f = form.elements[n];
      if (f) f.addEventListener("input", function () { readForm(form); updateEstimate(body); });
      if (f) f.addEventListener("change", function () { readForm(form); updateEstimate(body); });
    });
    updateEstimate(body);

    foot.innerHTML =
      '<span class="tx-bk-foot__hint">Schritt 2 von 4</span>' +
      '<div class="tx-bk-foot__actions">' +
        '<button type="button" class="tx-bk-btn tx-bk-btn--ghost" data-bk-back>Zurück</button>' +
        '<button type="button" class="tx-bk-btn tx-bk-btn--primary" data-bk-next>Weiter</button>' +
      '</div>';
    bindCancel(foot);
    $("[data-bk-back]", foot).addEventListener("click", function () { syncRouteForm(); state.step = 1; render(); });
    $("[data-bk-next]", foot).addEventListener("click", function () {
      var form = $("[data-bk-form]");
      readForm(form);
      var invalid = [];
      ["von","nach","date","time"].forEach(function (n) {
        var f = form.elements[n];
        if (!f.value.trim()) { f.classList.add("is-invalid"); invalid.push(f); } else f.classList.remove("is-invalid");
      });
      if (invalid.length) { invalid[0].focus(); return; }
      // Zeit in der Zukunft?
      var when = new Date(state.date + "T" + state.time);
      if (isFinite(when) && when.getTime() < Date.now() + LEAD_MIN * 60000) {
        form.elements.date.classList.add("is-invalid"); form.elements.time.classList.add("is-invalid");
        showInlineHint(form, "Bitte wählen Sie einen Zeitpunkt mindestens " + LEAD_MIN + " Minuten in der Zukunft. Für sofortige Fahrten rufen Sie uns bitte an.");
        return;
      }
      state.step = 3; render();
    });
  }

  function readForm(form) {
    if (!form) return;
    if (form.elements.von) state.von = form.elements.von.value.trim();
    if (form.elements.nach) state.nach = form.elements.nach.value.trim();
    if (form.elements.date) state.date = form.elements.date.value;
    if (form.elements.time) state.time = form.elements.time.value;
    if (form.elements.personen) state.personen = +form.elements.personen.value || 1;
    if (form.elements.km) state.km = form.elements.km.value ? Math.max(0, +form.elements.km.value) : null;
    if (form.elements.hin_rueck) state.hin_rueck = form.elements.hin_rueck.checked;
  }
  function syncRouteForm() { var f = $("[data-bk-form]"); if (f) readForm(f); }

  function updateEstimate(body) {
    var p = estPrice();
    var amount = $("[data-est-amount]", body), detail = $("[data-est-detail]", body);
    if (p != null) {
      amount.innerHTML = fmtPreis(p).replace(/\s?€/, '<small> €</small>');
      detail.textContent = state.km + " km" + (state.hin_rueck ? " · Hin & zurück" : "") + (state.personen >= 5 ? " · Großraum" : "");
    } else {
      amount.textContent = "—";
      detail.textContent = "Bitte Entfernung angeben oder Ziel wählen";
    }
  }
  function showInlineHint(form, msg) {
    var old = form.querySelector(".tx-inline-hint");
    if (old) old.remove();
    var p = el("p", { class: "tx-inline-hint" }, escapeHtml(msg));
    p.style.cssText = "grid-column:1/-1;margin:0;color:var(--bad);font-size:13px;font-weight:600;";
    form.appendChild(p);
  }

  // -- Step 3: Kontakt ----
  function stepKontakt(body, foot) {
    var c = state.contact, p = estPrice();
    body.innerHTML =
      '<div class="tx-bk-summary">' +
        '<div><strong>' + escapeHtml(state.fahrtart.name) + '</strong>' +
          '<span class="tx-bk-summary__meta">' + escapeHtml(state.von) + ' → ' + escapeHtml(state.nach) + '<br>' +
            escapeHtml(fmtDateLong(parseIso(state.date))) + ' · ' + escapeHtml(state.time) + ' Uhr · ' + state.personen + (state.personen === 1 ? ' Person' : ' Personen') +
            (p != null ? ' · ca. ' + fmtPreis(p) : '') + '</span>' +
        '</div>' +
        '<button type="button" class="tx-bk-link" data-bk-changeroute>Ändern</button>' +
      '</div>' +
      '<form class="tx-bk-form" data-bk-cform novalidate>' +
        '<label class="tx-bk-field tx-bk-field--full"><span>Vollständiger Name *</span><input type="text" name="name" autocomplete="name" value="' + escapeHtml(c.name) + '" /></label>' +
        '<label class="tx-bk-field"><span>Telefon *</span><input type="tel" name="phone" autocomplete="tel" placeholder="für Rückfragen &amp; Bestätigung" value="' + escapeHtml(c.phone) + '" /></label>' +
        '<label class="tx-bk-field"><span>E-Mail *</span><input type="email" name="email" autocomplete="email" value="' + escapeHtml(c.email) + '" /></label>' +
        '<label class="tx-bk-field tx-bk-field--full"><span>Anmerkung (optional)</span><textarea name="notes" placeholder="z. B. Kindersitz, Rollstuhl, Gepäck, Flugnummer…">' + escapeHtml(c.notes) + '</textarea></label>' +
        '<p class="tx-bk-consent">Mit dem Absenden stimmen Sie zu, dass wir Ihre Angaben zur Abwicklung der Fahrt verarbeiten. Es handelt sich um eine Anfrage – die Zentrale bestätigt Ihre Fahrt anschließend.</p>' +
      '</form>';
    $("[data-bk-changeroute]", body).addEventListener("click", function () { state.step = 2; render(); });
    foot.innerHTML =
      '<span class="tx-bk-foot__hint">Schritt 3 von 4</span>' +
      '<div class="tx-bk-foot__actions">' +
        '<button type="button" class="tx-bk-btn tx-bk-btn--ghost" data-bk-back>Zurück</button>' +
        '<button type="button" class="tx-bk-btn tx-bk-btn--primary" data-bk-confirm>' + (state.rescheduleCode ? "Verschiebung anfragen" : "Fahrt anfragen") + '</button>' +
      '</div>';
    bindCancel(foot);
    $("[data-bk-back]", foot).addEventListener("click", function () { state.step = 2; render(); });
    $("[data-bk-confirm]", foot).addEventListener("click", submit);
  }

  function submit() {
    var form = $("[data-bk-cform]");
    var name = form.elements.name.value.trim();
    var phone = form.elements.phone.value.trim();
    var email = form.elements.email.value.trim();
    var notes = form.elements.notes.value.trim();
    state.contact = { name: name, phone: phone, email: email, notes: notes };
    var invalid = [];
    [["name", name], ["phone", phone], ["email", email]].forEach(function (pair) {
      var f = form.elements[pair[0]];
      if (!pair[1]) { f.classList.add("is-invalid"); invalid.push(f); } else f.classList.remove("is-invalid");
    });
    if (invalid.length) { invalid[0].focus(); return; }

    var code = state.rescheduleCode || genCode();
    var existing = state.rescheduleCode ? findByCode(state.rescheduleCode) : null;
    var ride = {
      code: code, uid: getUid(),
      fahrtart: { id: state.fahrtart.id, name: state.fahrtart.name },
      von: state.von, nach: state.nach, date: state.date, time: state.time,
      personen: state.personen, km: state.km, preis: estPrice(), hin_rueck: state.hin_rueck,
      name: name, phone: phone, email: email, notes: notes,
      createdAt: existing && existing.createdAt ? existing.createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      status: "requested", rescheduled: !!state.rescheduleCode
    };
    upsertRide(ride);
    state._last = ride;
    notifyDispatch(ride, state.rescheduleCode ? "reschedule" : "new");
    state.step = 4; render();
  }

  // -- Step 4: Bestätigung ----
  function stepDone(body, foot) {
    var r = state._last, d = parseIso(r.date), meta = STATUS_META.requested;
    body.innerHTML =
      '<div class="tx-bk-done">' +
        '<div class="tx-bk-done__ico">' +
          '<svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m22 4-10 10-3-3"/></svg>' +
        '</div>' +
        '<h3>' + (r.rescheduled ? "Verschiebung angefragt" : "Anfrage eingegangen") + '</h3>' +
        '<p class="tx-bk-done__lead">Vielen Dank, <strong>' + escapeHtml(r.name) + '</strong>! Ihre Fahrtanfrage liegt der Zentrale vor. Sie erhalten in Kürze eine <strong>Bestätigung per SMS/Telefon</strong>.</p>' +
        '<div class="tx-bk-done__card">' +
          '<div class="tx-bk-done__row"><span>Status</span><strong><span class="tx-mn-badge ' + meta.css + '">' + meta.label + '</span></strong></div>' +
          '<div class="tx-bk-done__row"><span>Fahrtart</span><strong>' + escapeHtml(r.fahrtart.name) + '</strong></div>' +
          '<div class="tx-bk-done__row"><span>Strecke</span><strong>' + escapeHtml(r.von) + ' → ' + escapeHtml(r.nach) + '</strong></div>' +
          '<div class="tx-bk-done__row"><span>Wann</span><strong>' + escapeHtml(fmtDateLong(d)) + ' · ' + escapeHtml(r.time) + ' Uhr</strong></div>' +
          (r.preis ? '<div class="tx-bk-done__row"><span>Preisschätzung</span><strong>ca. ' + fmtPreis(r.preis) + (r.hin_rueck ? ' (hin &amp; zurück)' : '') + '</strong></div>' : '') +
          '<div class="tx-bk-done__row tx-bk-done__row--code"><span>Fahrt-Code</span><code>' + r.code + '</code></div>' +
        '</div>' +
        '<p class="tx-bk-done__hint">Notieren Sie sich Ihren <strong>Fahrt-Code</strong>. Über <a href="#" data-bk-openmgmt>„Meine Fahrt"</a> können Sie den Status einsehen, die Fahrt verschieben oder stornieren.</p>' +
      '</div>';
    $("[data-bk-openmgmt]", body).addEventListener("click", function (e) { e.preventDefault(); closeAll(); openManagement(r.code); });
    foot.innerHTML =
      '<span class="tx-bk-foot__hint">Code: ' + r.code + '</span>' +
      '<div class="tx-bk-foot__actions">' +
        '<button type="button" class="tx-bk-btn tx-bk-btn--ghost" data-bk-mgmt>Meine Fahrt</button>' +
        '<button type="button" class="tx-bk-btn tx-bk-btn--primary" data-bk-done>Fertig</button>' +
      '</div>';
    $("[data-bk-mgmt]", foot).addEventListener("click", function () { closeAll(); openManagement(r.code); });
    $("[data-bk-done]", foot).addEventListener("click", closeAll);
  }

  function bindCancel(foot) { var c = foot.querySelector("[data-bk-cancel]"); if (c) c.addEventListener("click", closeAll); }

  // ---------- Verwaltung ---------------------------------------------
  function openManagement(prefillCode) { showMgmt(true); renderManagement(prefillCode); }
  function showMgmt(show) {
    $("[data-mn-overlay]").hidden = !show;
    document.body.classList.toggle("tx-locked", show || !$("[data-bk-overlay]").hidden);
  }
  function renderManagement(prefillCode) {
    var box = $("[data-mn-body]");
    var mine = userRides(getUid());
    var code = (prefillCode || "").toUpperCase();
    box.innerHTML =
      '<p class="tx-bk-lead">Geben Sie Ihren Fahrt-Code ein, um eine Fahrt einzusehen, zu <strong>verschieben</strong> oder zu <strong>stornieren</strong>.</p>' +
      '<div class="tx-mn-lookup"><div class="tx-mn-lookup__row">' +
        '<input type="text" data-mn-code placeholder="TX-XXXX-XXXX" value="' + escapeHtml(code) + '" />' +
        '<button type="button" class="tx-bk-btn tx-bk-btn--primary" data-mn-find>Suchen</button>' +
      '</div></div>' +
      '<div class="tx-mn-list" data-mn-list>' +
        (mine.length ? '<h4 class="tx-mn-list__h">Ihre Fahrten aus diesem Browser</h4>' + mine.map(itemHtml).join("")
                     : '<p class="tx-mn-empty">In diesem Browser ist aktuell keine Fahrt hinterlegt. Geben Sie oben Ihren Fahrt-Code ein.</p>') +
      '</div>';
    $("[data-mn-find]", box).addEventListener("click", function () {
      var c = box.querySelector("[data-mn-code]").value.trim().toUpperCase();
      if (!c) return;
      var r = findByCode(c), listEl = box.querySelector("[data-mn-list]");
      if (!r) listEl.innerHTML = '<p class="tx-mn-empty">Keine Fahrt mit diesem Code gefunden. Bitte Schreibweise prüfen.</p>';
      else if (r.status === "cancelled") listEl.innerHTML = '<p class="tx-mn-empty">Diese Fahrt wurde bereits storniert.</p>';
      else { listEl.innerHTML = '<h4 class="tx-mn-list__h">Gefundene Fahrt</h4>' + itemHtml(r); bindItems(listEl); }
    });
    bindItems(box);
  }
  function itemHtml(r) {
    var d = parseIso(r.date), meta = STATUS_META[r.status] || STATUS_META.requested;
    return '<article class="tx-mn-item" data-code="' + escapeHtml(r.code) + '">' +
      '<div>' +
        '<div class="tx-mn-item__head"><div class="tx-mn-item__title">' + escapeHtml(r.fahrtart.name) + '</div><span class="tx-mn-badge ' + meta.css + '">' + escapeHtml(meta.label) + '</span></div>' +
        '<div class="tx-mn-item__meta">' + escapeHtml(r.von) + ' → ' + escapeHtml(r.nach) + '<br>' + escapeHtml(fmtDateLong(d)) + ' · ' + escapeHtml(r.time) + ' Uhr' + (r.preis ? ' · ca. ' + fmtPreis(r.preis) : '') + '</div>' +
        '<div class="tx-mn-item__sub">Code <code>' + escapeHtml(r.code) + '</code> · ' + escapeHtml(r.name) + '</div>' +
      '</div>' +
      '<div class="tx-mn-item__actions">' +
        '<button type="button" class="tx-bk-btn tx-bk-btn--ghost" data-mn-resched>Verschieben</button>' +
        '<button type="button" class="tx-bk-btn tx-bk-btn--danger" data-mn-cancel>Stornieren</button>' +
      '</div>' +
    '</article>';
  }
  function bindItems(scope) {
    $$(".tx-mn-item", scope).forEach(function (it) {
      var code = it.getAttribute("data-code");
      it.querySelector("[data-mn-resched]").addEventListener("click", function () { showMgmt(false); openReschedule(code); });
      it.querySelector("[data-mn-cancel]").addEventListener("click", function () {
        if (!window.confirm("Diese Fahrt wirklich stornieren? Die Zentrale wird informiert.")) return;
        var list = loadRides(), i = list.findIndex(function (x) { return x.code === code; });
        if (i >= 0) { list[i].status = "cancelled"; list[i].updatedAt = new Date().toISOString(); saveRides(list); notifyDispatch(list[i], "cancel"); }
        renderManagement();
      });
    });
  }

  // ---------- Mitarbeiter-Handoff ------------------------------------
  function connectToStaff(message) {
    closeAll();
    var text = message || "Ich habe ein besonderes Anliegen und möchte gerne mit der Taxizentrale sprechen.";
    if (window.TX_Chat && typeof window.TX_Chat.openWithMessage === "function") window.TX_Chat.openWithMessage(text);
    else if (window.TX_Chat && typeof window.TX_Chat.open === "function") window.TX_Chat.open();
    else if (FIRMA.telLink) window.location.href = "tel:" + FIRMA.telLink;
  }

  function closeAll() { showOverlay(false); showMgmt(false); }

  // ---------- Public API ---------------------------------------------
  window.TX_Booking = { open: open, openManagement: openManagement, openReschedule: openReschedule };

  // ---------- Init ---------------------------------------------------
  function init() {
    injectMarkup();
    $("[data-bk-close]").addEventListener("click", closeAll);
    $("[data-mn-close]").addEventListener("click", function () { showMgmt(false); });
    $("[data-bk-overlay]").addEventListener("click", function (e) { if (e.target === e.currentTarget) closeAll(); });
    $("[data-mn-overlay]").addEventListener("click", function (e) { if (e.target === e.currentTarget) showMgmt(false); });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      if (!$("[data-bk-overlay]").hidden) closeAll();
      else if (!$("[data-mn-overlay]").hidden) showMgmt(false);
    });
    // Trigger-Attribute auf der Seite
    document.addEventListener("click", function (e) {
      var b = e.target.closest("[data-tx-book]");
      if (b) {
        e.preventDefault();
        open({
          artId: b.getAttribute("data-tx-art") || null,
          von: b.getAttribute("data-tx-von") || "",
          nach: b.getAttribute("data-tx-nach") || "",
          km: b.getAttribute("data-tx-km") ? +b.getAttribute("data-tx-km") : null
        });
        return;
      }
      var m = e.target.closest("[data-tx-manage]");
      if (m) { e.preventDefault(); openManagement(); }
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
