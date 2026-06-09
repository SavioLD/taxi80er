/* ============================================================
   Taxi 80er GmbH – Chat-Assistent (Widget)
   ----------------------------------------------------------------
   · Selbst-injizierend, floating unten rechts.
   · PHASE 1 (jetzt): Demo-/Offline-Modus mit hilfreichen
     Standard-Antworten rund um Fahrten, Preise & Buchung.
   · PHASE 2: window.TAXI80.endpoints.chat auf den KI-Agenten
     (z. B. n8n / eigener Endpoint) setzen – dann übernimmt
     dieser die Antworten (Förderungen, Spezialfragen u. v. m.).
   Steuer-Tokens der KI:
     __OPEN_BOOKING__  → öffnet das Buchungs-Modal
     __OPEN_MANAGE__   → öffnet die Fahrt-Verwaltung
============================================================ */
(function () {
  "use strict";
  var CFG = window.TAXI80 || {};
  var FIRMA = CFG.firma || {};
  var STORAGE = CFG.storage || {};
  var ENDPOINT = (CFG.endpoints && CFG.endpoints.chat) || "";

  var WELCOME = [
    "Hallo &#x1F44B; ich bin der digitale Assistent von <strong>" + (FIRMA.kurz || "Taxi 80er") + "</strong>. Ich helfe Ihnen bei Fahrten, Preisen und Buchungen – rund um die Uhr.",
    "Fragen Sie mich z. B.: <em>Was kostet eine Fahrt zum Flughafen Zürich?</em> oder buchen Sie direkt eine Fahrt."
  ];
  var OPEN_BOOKING_TOKENS = ["__OPEN_BOOKING__", "__OPENBOOKING__"];
  var OPEN_MANAGE_TOKENS = ["__OPEN_MANAGE__", "__OPENMANAGE__", "__OPEN_BOOKING_MANAGE__"];
  var NEW_CONV_MS = 30 * 60 * 1000;

  // ---------- Helpers -------------------------------------------------
  function createId() {
    return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : "tx-" + Date.now() + "-" + Math.random().toString(16).slice(2);
  }
  function storedId(key) {
    var s = localStorage.getItem(key);
    if (s && s.trim()) return s.trim();
    var id = createId(); localStorage.setItem(key, id); return id;
  }
  function escapeHtml(v) {
    return String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
  }
  function formatMessage(t) { return escapeHtml(t).replace(/\*([^*\n]+)\*/g, "<strong>$1</strong>").replace(/\n/g, "<br>"); }
  function readReply(data) {
    if (!data) return "";
    if (Array.isArray(data)) { for (var i = 0; i < data.length; i++) { var n = readReply(data[i]); if (n) return n; } return ""; }
    return data.reply || data.answer || data.message || data.text || data.response || data.output || "";
  }
  function hasToken(t, list) { var v = String(t || ""); for (var i = 0; i < list.length; i++) if (v.indexOf(list[i]) !== -1) return true; return false; }
  function stripTokens(t, list) { var v = String(t || ""); for (var i = 0; i < list.length; i++) v = v.split(list[i]).join(""); return v.trim(); }

  // ---------- Offline-/Demo-Antworten --------------------------------
  function offlineReply(msg) {
    var m = String(msg || "").toLowerCase();
    var tel = FIRMA.tel || "";
    function has() { for (var i = 0; i < arguments.length; i++) if (m.indexOf(arguments[i]) !== -1) return true; return false; }

    if (has("stornier", "absag", "verschieb", "ändern", "meine fahrt", "mein code", "fahrt-code", "fahrtcode"))
      return "Kein Problem – Ihre Fahrt verwalten Sie mit Ihrem *Fahrt-Code*. Ich öffne Ihnen die Übersicht. __OPEN_MANAGE__";
    if (has("buch", "bestell", "fahrt anfrag", "taxi anfrag", "termin", "reservier", "abholen", "bestellen"))
      return "Sehr gern – ich öffne Ihnen das Buchungsfenster. Dort geben Sie einfach Route und Wunschzeit ein. __OPEN_BOOKING__";
    if (has("preis", "kostet", "kosten", "tarif", "wie teuer", "was kostet"))
      return "Eine Fahrt setzt sich aus *Grundpreis* (" + (CFG.tarif ? (CFG.tarif.grundpreis + " €") : "") + ") und einem *Kilometerpreis* (" + (CFG.tarif ? (CFG.tarif.kmPreis + " €/km") : "") + ") zusammen. Den genauen Preis schätzen Sie im Preisrechner – oder buchen Sie direkt und sehen die Schätzung sofort. __OPEN_BOOKING__";
    if (has("flughafen", "airport", "zürich", "stuttgart", "basel"))
      return "Flughafentransfers sind eine unserer Spezialitäten – pünktlich, mit Gepäckhilfe und Festpreis-Schätzung. Soll ich Ihnen direkt eine Fahrt zum Flughafen anlegen? __OPEN_BOOKING__";
    if (has("kranken", "arzt", "klinik", "dialyse", "rollstuhl", "therapie"))
      return "Wir fahren Sie sicher zu Arzt, Klinik oder Therapie – auf Wunsch mit Unterstützung. Möchten Sie eine Krankenfahrt anfragen? __OPEN_BOOKING__";
    if (has("öffnung", "wann", "uhrzeit", "nachts", "feiertag", "wochenende", "24", "erreichbar"))
      return "Wir sind *rund um die Uhr, 7 Tage die Woche* für Sie da – auch nachts und an Feiertagen.";
    if (has("telefon", "nummer", "anrufen", "kontakt", "erreich"))
      return "Sie erreichen unsere Zentrale telefonisch unter *" + tel + "*. Oder buchen Sie bequem hier online. __OPEN_BOOKING__";
    if (has("danke", "super", "top", "perfekt"))
      return "Sehr gern! Wenn ich sonst etwas für Sie tun kann, sagen Sie Bescheid. 🚕";
    if (has("hallo", "hi", "guten tag", "servus", "moin"))
      return "Hallo! Schön, dass Sie da sind. Möchten Sie eine Fahrt buchen oder einen Preis schätzen?";
    return "Gerne helfe ich Ihnen weiter. Ich kann für Sie eine *Fahrt buchen*, einen *Preis schätzen* oder eine bestehende *Fahrt verwalten*. Für alles Weitere erreichen Sie unsere Zentrale unter *" + tel + "*. __OPEN_BOOKING__";
  }

  // ---------- Markup --------------------------------------------------
  function injectMarkup() {
    var wrap = document.createElement("div");
    wrap.className = "tx-chat-root";
    wrap.innerHTML =
      '<button class="tx-chat-toggle" data-toggle aria-label="Chat öffnen" aria-expanded="false">' +
        '<span class="tx-chat-toggle__dot" aria-hidden="true"></span>' +
        '<svg class="tx-chat-toggle__icon-chat" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.4 8.4 0 0 1-8.5 8.4 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.4 8.4 0 0 1 12.5 3 8.4 8.4 0 0 1 21 11.5z"/></svg>' +
        '<svg class="tx-chat-toggle__icon-close" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>' +
      '</button>' +
      '<aside class="tx-chat-panel" data-panel role="dialog" aria-label="Chat mit Taxi 80er">' +
        '<header class="tx-chat-head">' +
          '<div class="tx-chat-head__avatar" aria-hidden="true">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 17a2 2 0 1 0 4 0M15 17a2 2 0 1 0 4 0M3 17v-4l2-5a2 2 0 0 1 1.9-1.3h10.2A2 2 0 0 1 19 8l2 5v4M3 13h18"/></svg>' +
          '</div>' +
          '<div><p class="tx-chat-head__title">' + escapeHtml(FIRMA.kurz || "Taxi 80er") + '</p><span class="tx-chat-head__status">Assistent · Online</span></div>' +
          '<button class="tx-chat-head__close" data-close aria-label="Chat schließen"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg></button>' +
        '</header>' +
        '<div class="tx-chat-messages" data-messages></div>' +
        '<div class="tx-chat-quickrow">' +
          '<button type="button" class="tx-chat-chip" data-chip-book><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 17a2 2 0 1 0 4 0M15 17a2 2 0 1 0 4 0M3 17v-4l2-5a2 2 0 0 1 1.9-1.3h10.2A2 2 0 0 1 19 8l2 5v4"/></svg>Fahrt buchen</button>' +
          '<button type="button" class="tx-chat-chip" data-chip-manage><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>Meine Fahrt</button>' +
        '</div>' +
        '<div class="tx-chat-error" data-error hidden></div>' +
        '<form class="tx-chat-form" data-form>' +
          '<div class="tx-input-wrap">' +
            '<textarea class="tx-chat-input" data-input rows="1" maxlength="1000" placeholder="Nachricht eingeben…" aria-label="Nachricht"></textarea>' +
            '<button class="tx-send" type="submit" aria-label="Senden"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12 20 4 13 20 10 14 4 12Z"/></svg></button>' +
          '</div>' +
          '<p class="tx-note">In der Regel antworten wir in Sekunden. Für sofortige Fahrten rufen Sie bitte ' + escapeHtml(FIRMA.tel || "") + ' an.</p>' +
        '</form>' +
      '</aside>';
    document.body.appendChild(wrap);
  }

  function init() {
    injectMarkup();
    var toggle = document.querySelector("[data-toggle]");
    var panel = document.querySelector("[data-panel]");
    var closeBtn = document.querySelector("[data-close]");
    var form = document.querySelector("[data-form]");
    var input = document.querySelector("[data-input]");
    var messages = document.querySelector("[data-messages]");
    var errorEl = document.querySelector("[data-error]");
    if (!toggle || !panel || !form || !input || !messages) return;

    var isSending = false, welcomeShown = false;

    function setError(m) { errorEl.hidden = !m; errorEl.textContent = m || ""; }
    function scrollDown() { requestAnimationFrame(function () { messages.scrollTo({ top: messages.scrollHeight, behavior: "smooth" }); }); }
    function append(role, html, rich) {
      var d = document.createElement("div");
      d.className = "tx-message " + (role === "user" ? "tx-message-user" : "tx-message-assistant");
      d.innerHTML = rich ? html : formatMessage(html);
      messages.appendChild(d); scrollDown(); return d;
    }
    function typing() {
      var d = document.createElement("div");
      d.className = "tx-message tx-message-assistant tx-typing";
      d.innerHTML = '<span style="margin-right:6px;">schreibt</span><i></i><i></i><i></i>';
      messages.appendChild(d); scrollDown(); return d;
    }
    function renderWelcome() { if (welcomeShown) return; welcomeShown = true; WELCOME.forEach(function (w) { append("assistant", w, true); }); }

    function handleAssistant(text) {
      var openBk = hasToken(text, OPEN_BOOKING_TOKENS);
      var openMn = hasToken(text, OPEN_MANAGE_TOKENS);
      var clean = stripTokens(stripTokens(text, OPEN_BOOKING_TOKENS), OPEN_MANAGE_TOKENS);
      append("assistant", clean || (openBk ? "Ich öffne Ihnen das Buchungsfenster." : "Hier können Sie Ihre Fahrt verwalten."));
      if (openBk && window.TX_Booking) { setTimeout(function () { closePanel(); window.TX_Booking.open(); }, 450); }
      else if (openMn && window.TX_Booking) { setTimeout(function () { closePanel(); window.TX_Booking.openManagement(); }, 450); }
    }

    function respond(message) {
      var t = typing();
      var done = function (reply) { t.remove(); handleAssistant(String(reply || "").trim() || offlineReply(message)); isSending = false; updateSend(); };
      if (!ENDPOINT) { setTimeout(function () { done(offlineReply(message)); }, 550 + Math.random() * 400); return; }
      fetch(ENDPOINT, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: message, uid: storedId(STORAGE.uid), session_id: storedId(STORAGE.session),
          new_conversation: shouldStartNew(message)
        })
      }).then(function (r) { return r.json().catch(function () { return null; }); })
        .then(function (data) { markActive(); done(readReply(data)); })
        .catch(function () { markActive(); done(offlineReply(message)); });
    }

    function shouldStartNew(message) {
      var last = Number(localStorage.getItem(STORAGE.lastMsg));
      if (!isFinite(last) || last <= 0) return true;
      return Date.now() - last >= NEW_CONV_MS;
    }
    function markActive() { localStorage.setItem(STORAGE.lastMsg, String(Date.now())); }

    function updateSend() {
      var btn = form.querySelector(".tx-send");
      input.disabled = isSending;
      if (btn) btn.disabled = isSending || !input.value.trim();
    }

    // open/close
    function openPanel() {
      panel.classList.add("is-open"); toggle.classList.add("is-open", "was-opened"); toggle.setAttribute("aria-expanded", "true");
      localStorage.setItem(STORAGE.chatSeen, "1");
      if (window.matchMedia && window.matchMedia("(max-width:600px)").matches) document.body.classList.add("tx-chat-locked");
      renderWelcome(); setTimeout(function () { input.focus(); }, 220);
    }
    function closePanel() {
      panel.classList.remove("is-open"); toggle.classList.remove("is-open"); toggle.setAttribute("aria-expanded", "false");
      document.body.classList.remove("tx-chat-locked");
    }
    function togglePanel() { panel.classList.contains("is-open") ? closePanel() : openPanel(); }

    toggle.addEventListener("click", togglePanel);
    closeBtn.addEventListener("click", closePanel);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && panel.classList.contains("is-open")) closePanel(); });
    if (localStorage.getItem(STORAGE.chatSeen) === "1") toggle.classList.add("was-opened");

    input.addEventListener("input", function () {
      input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 120) + "px"; updateSend();
    });
    input.addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var message = input.value.trim();
      if (!message || isSending) return;
      append("user", message); input.value = ""; input.style.height = "auto";
      setError(""); isSending = true; updateSend(); markActive();
      respond(message);
    });

    document.querySelector("[data-chip-book]").addEventListener("click", function () { if (window.TX_Booking) { closePanel(); window.TX_Booking.open(); } });
    document.querySelector("[data-chip-manage]").addEventListener("click", function () { if (window.TX_Booking) { closePanel(); window.TX_Booking.openManagement(); } });

    document.querySelectorAll("[data-tx-chat-open]").forEach(function (b) {
      b.addEventListener("click", function (e) { e.preventDefault(); openPanel(); });
    });

    updateSend();

    // Public API (z. B. Handoff aus der Buchung)
    window.TX_Chat = {
      open: openPanel, close: closePanel,
      openWithMessage: function (message) {
        openPanel();
        var text = String(message || "").trim(); if (!text) return;
        setTimeout(function () { input.value = text; input.dispatchEvent(new Event("input")); form.requestSubmit(); }, 380);
      }
    };
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
