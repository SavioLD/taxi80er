/* ============================================================
   Taxi 80er GmbH – Fahrpreis-Rechner
   Speist Hero-Schnellschätzung + große Rechner-Sektion.
   Liest Tarif & Ziele aus window.TAXI80, teilt die Logik mit
   dem Buchungs-Modul (TX_Booking).
============================================================ */
(function () {
  "use strict";
  var CFG = window.TAXI80 || {};
  var T = CFG.tarif || {};
  var ZIELE = CFG.ziele || [];
  var UTIL = CFG.util || {};
  function eur(n) { return UTIL.eur ? UTIL.eur(n) : (Number(n).toFixed(2) + " €"); }
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

  function price(km, opts) { return UTIL.schaetzePreis ? UTIL.schaetzePreis(km, opts) : 0; }

  var CHIP_ICONS = {
    train: '<rect x="5" y="3" width="14" height="13" rx="3"/><path d="M5 11h14M9 19l-2 2M15 19l2 2"/>',
    cross: '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>',
    pin:   '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
    plane: '<path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5L21 16z"/>'
  };
  function chipIcon(name) {
    return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (CHIP_ICONS[name] || CHIP_ICONS.pin) + '</svg>';
  }

  // ---------- Große Rechner-Sektion ----------------------------------
  function initCalc() {
    var root = $("[data-calc]");
    if (!root) return;
    // Ziel-Chips aus der Konfiguration rendern
    var chipBox = $("[data-calc-ziele]", root);
    if (chipBox && !chipBox.children.length) {
      chipBox.innerHTML = ZIELE.map(function (z) {
        return '<button type="button" class="calc__chip" data-km="' + z.km + '" data-name="' + z.name.replace(/"/g, "&quot;") + '">' + chipIcon(z.icon) + z.name + '</button>';
      }).join("");
    }
    var kmInput   = $("[data-calc-km]", root);
    var vonInput  = $("[data-calc-von]", root);
    var nachInput = $("[data-calc-nach]", root);
    var personen  = $("[data-calc-personen]", root);
    var hinRueck  = $("[data-calc-hinrueck]", root);
    var amount    = $("[data-calc-amount]", root);
    var sub       = $("[data-calc-sub]", root);
    var breakdown = $("[data-calc-breakdown]", root);
    var bookBtn   = $("[data-calc-book]", root);

    function state() {
      var km = kmInput && kmInput.value ? Math.max(0, +kmInput.value) : 0;
      return {
        km: km,
        hin_rueck: hinRueck ? hinRueck.checked : false,
        personen: personen ? +personen.value : 1,
        grossraum: personen ? +personen.value >= 5 : false
      };
    }
    function update() {
      var s = state();
      if (!s.km) {
        amount.innerHTML = '—';
        if (sub) sub.textContent = "Entfernung eingeben oder ein häufiges Ziel wählen.";
        breakdown.innerHTML = "";
        if (bookBtn) bookBtn.disabled = false;
        return;
      }
      var p = price(s.km, { hin_rueck: s.hin_rueck, grossraum: s.grossraum });
      amount.innerHTML = eur(p).replace(/\s?€/, '<small> €</small>');
      if (sub) sub.textContent = "Unverbindliche Schätzung für " + s.km + " km" + (s.hin_rueck ? " (Hin- & Rückfahrt)" : "") + ".";

      var faktor = s.hin_rueck ? 2 : 1;
      var kmCost = s.km * faktor * (T.kmPreis || 0);
      var rows = [
        ["Grundpreis (Einstieg)", eur(T.grundpreis || 0)],
        [s.km + " km" + (s.hin_rueck ? " × 2" : "") + " × " + eur(T.kmPreis || 0), eur(kmCost)]
      ];
      if (s.grossraum) rows.push(["Großraum-/Kombi-Aufpreis", eur(T.grossraumAufpreis || 0)]);
      var raw = (T.grundpreis || 0) + kmCost + (s.grossraum ? (T.grossraumAufpreis || 0) : 0);
      if (p > raw + 0.001) rows.push(["Mindestfahrpreis greift", eur(T.mindestpreis || 0)]);
      breakdown.innerHTML = rows.map(function (r) {
        return '<div class="calc__break-row"><span>' + r[0] + '</span><b>' + r[1] + '</b></div>';
      }).join("");
    }

    // Ziel-Chips
    $$("[data-calc-ziele] [data-km]", root).forEach(function (chip) {
      chip.addEventListener("click", function () {
        $$("[data-calc-ziele] [data-km]", root).forEach(function (c) { c.classList.remove("is-active"); });
        chip.classList.add("is-active");
        if (kmInput) kmInput.value = chip.getAttribute("data-km");
        if (nachInput && chip.getAttribute("data-name")) nachInput.value = chip.getAttribute("data-name");
        update();
      });
    });
    [kmInput, personen, hinRueck].forEach(function (f) {
      if (!f) return;
      f.addEventListener("input", function () { clearChips(root); update(); });
      f.addEventListener("change", update);
    });
    function clearChips(root) {
      // bei manueller km-Eingabe Chip-Markierung lösen
      if (document.activeElement === kmInput) $$("[data-calc-ziele] [data-km]", root).forEach(function (c) { c.classList.remove("is-active"); });
    }

    if (bookBtn) bookBtn.addEventListener("click", function () {
      var s = state();
      if (window.TX_Booking) window.TX_Booking.open({
        artId: s.km >= 40 ? "fern" : "stadt",
        von: vonInput ? vonInput.value.trim() : "",
        nach: nachInput ? nachInput.value.trim() : "",
        km: s.km || null,
        hin_rueck: s.hin_rueck
      });
    });

    update();
  }

  // ---------- Hero-Schnellschätzung ----------------------------------
  function initMini() {
    var root = $("[data-mini]");
    if (!root) return;
    var sel = $("[data-mini-ziel]", root);
    var amount = $("[data-mini-amount]", root);
    var sub = $("[data-mini-sub]", root);
    var bookBtn = $("[data-mini-book]", root);
    if (!sel) return;

    // Optionen aus Zielen aufbauen
    sel.innerHTML = '<option value="">Ziel wählen…</option>' +
      ZIELE.map(function (z) { return '<option value="' + z.km + '" data-name="' + z.name.replace(/"/g, "&quot;") + '">' + z.name + '</option>'; }).join("");

    function update() {
      var km = +sel.value || 0;
      if (!km) { amount.textContent = "—"; if (sub) sub.textContent = "ab Villingen-Schwenningen"; return; }
      var p = price(km, { hin_rueck: false, grossraum: false });
      amount.innerHTML = eur(p).replace(/\s?€/, '<small> €</small>');
      if (sub) sub.textContent = "ca. " + km + " km · einfache Fahrt";
    }
    sel.addEventListener("change", update);
    if (bookBtn) bookBtn.addEventListener("click", function () {
      var opt = sel.options[sel.selectedIndex];
      var km = +sel.value || null;
      if (window.TX_Booking) window.TX_Booking.open({
        artId: km && km >= 40 ? "flughafen" : "stadt",
        nach: opt && opt.getAttribute("data-name") ? opt.getAttribute("data-name") : "",
        km: km
      });
    });
    update();
  }

  // ---------- Tarifübersicht (aus Config) ----------------------------
  function initTarif() {
    var box = $("[data-tarif-rows]");
    if (!box) return;
    var rows = [
      ["Grundpreis (Einstieg)", eur(T.grundpreis || 0)],
      ["Kilometerpreis", eur(T.kmPreis || 0) + " / km"],
      ["Mindestfahrpreis", eur(T.mindestpreis || 0)],
      ["Wartezeit", eur(T.wartezeitProStd || 0) + " / Std."],
      ["Großraum-/Kombi-Aufpreis (ab 5 Pers.)", eur(T.grossraumAufpreis || 0)]
    ];
    box.innerHTML = rows.map(function (r) {
      return '<div class="tarif__row"><span>' + r[0] + '</span><b>' + r[1] + '</b></div>';
    }).join("");
  }

  function init() { initCalc(); initMini(); initTarif(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
