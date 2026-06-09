/* ============================================================
   Taxi 80er GmbH – Zentrale Konfiguration
   ----------------------------------------------------------------
   EINZIGE Stelle, an der die "echten" Werte gepflegt werden.
   Booking, Preisrechner und Chat lesen alles aus window.TAXI80.
   ----------------------------------------------------------------
   ⚠️  PLATZHALTER – vor dem Go-Live mit echten Daten ersetzen:
       · firma.tel / firma.email / firma.adresse
       · tarif.*  (offizieller Taxitarif Schwarzwald-Baar / VS)
       · endpoints.notify  (Webhook für Buchungs-Benachrichtigung)
       · endpoints.chat     (KI-Agent / n8n-Endpoint – Phase 2)
============================================================ */
(function () {
  "use strict";

  window.TAXI80 = {
    // ---------- Firmendaten ----------------------------------------
    firma: {
      name: "Taxi 80er GmbH",
      kurz: "Taxi 80er",
      stadt: "Villingen-Schwenningen",
      // ⚠️ PLATZHALTER-Telefonnummer – echte Zentrale eintragen!
      tel: "07721 / 80 80 80",
      telLink: "+497721808080",
      email: "info@infotaxi80er.de",
      domain: "infotaxi80er.de",
      // ⚠️ PLATZHALTER-Adresse
      strasse: "Musterstraße 80",
      plz: "78050",
      ort: "Villingen-Schwenningen"
    },

    // ---------- Taxitarif (Beispielwerte) --------------------------
    // ⚠️ Bitte durch den behördlich festgelegten Tarif ersetzen.
    // Schätzung = grundpreis + km * kmPreis  (mind. mindestpreis)
    tarif: {
      grundpreis: 4.50,     // € Grundgebühr / Einstieg
      kmPreis: 2.80,        // € pro Kilometer
      mindestpreis: 8.00,   // € Mindestfahrpreis
      wartezeitProStd: 36,  // € pro Stunde Wartezeit (nur Hinweis)
      // Zuschläge (multiplikativ auf den km-Anteil bzuschaltbar)
      zuschlagNacht: 0.0,   // z. B. 0.0 = kein gesonderter Nachttarif
      grossraumAufpreis: 8.00, // € Aufpreis Großraum-/Kombi (ab 5 Pers.)
      hinweis: "Unverbindliche Schätzung auf Basis des Beispieltarifs. " +
               "Der verbindliche Fahrpreis richtet sich nach dem geeichten Taxameter."
    },

    // ---------- Häufige Ziele ab Villingen-Schwenningen ------------
    // Ungefähre einfache Strecke in km – für die Schnellauswahl im Rechner.
    ziele: [
      { id: "bahnhof-vs",  name: "Bahnhof Villingen",            km: 2,   icon: "train" },
      { id: "klinikum",    name: "Schwarzwald-Baar-Klinikum",    km: 5,   icon: "cross" },
      { id: "donau",       name: "Donaueschingen",               km: 14,  icon: "pin" },
      { id: "rottweil",    name: "Rottweil",                     km: 26,  icon: "pin" },
      { id: "flh-zrh",     name: "Flughafen Zürich (ZRH)",       km: 95,  icon: "plane" },
      { id: "flh-str",     name: "Flughafen Stuttgart (STR)",    km: 110, icon: "plane" },
      { id: "flh-bsl",     name: "EuroAirport Basel (BSL)",      km: 132, icon: "plane" }
    ],

    // ---------- Buchbare Fahrtarten --------------------------------
    fahrtarten: [
      { id: "stadt",      name: "Stadt- & Nahfahrt",   desc: "Schnell und zuverlässig in VS und Umgebung.",         icon: "car" },
      { id: "flughafen",  name: "Flughafentransfer",   desc: "Pünktlich zum Flughafen – mit Gepäckhilfe.",         icon: "plane" },
      { id: "kranken",    name: "Krankenfahrt",        desc: "Sichere Fahrt zu Arzt, Klinik oder Therapie.",       icon: "cross" },
      { id: "geschaeft",  name: "Geschäftsfahrt",      desc: "Diskret und repräsentativ zu Ihrem Termin.",         icon: "briefcase" },
      { id: "fern",       name: "Fernfahrt",           desc: "Deutschlandweit & ins benachbarte Ausland.",         icon: "road" },
      { id: "sonstige",   name: "Anderes Anliegen",    desc: "Kurier, Sonderfahrt o. Ä. – wir klären es persönlich.", icon: "chat" }
    ],

    // ---------- Endpoints ------------------------------------------
    endpoints: {
      // Webhook, der bei neuer/aktualisierter Buchung benachrichtigt wird.
      // Leer lassen ("") -> Demo-Modus: mailto-Fallback an firma.email.
      // ⚠️ Für Produktivbetrieb echten Endpoint (eigener Server / n8n) eintragen.
      notify: "",
      // Empfänger-Webhook für das Kontaktformular. Leer -> Demo (nur Log).
      contact: "",
      // KI-Agent (Phase 2). Leer -> Chat läuft im Demo-/Offline-Modus.
      chat: ""
    },

    // ---------- Storage-Keys (localStorage) ------------------------
    storage: {
      rides:   "taxi80_rides_v1",
      uid:     "taxi80_uid",
      session: "taxi80_session_id",
      lastMsg: "taxi80_last_message_at",
      chatSeen:"taxi80_chat_opened"
    }
  };

  // ---------- Geteilte Helfer ------------------------------------
  window.TAXI80.util = {
    eur: function (n) {
      return new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(n);
    },
    // Preis-Schätzung aus km + Optionen
    schaetzePreis: function (km, opts) {
      opts = opts || {};
      var t = window.TAXI80.tarif;
      var fahrt = t.grundpreis + Math.max(0, km) * t.kmPreis;
      if (opts.grossraum) fahrt += t.grossraumAufpreis;
      if (opts.hin_rueck) fahrt = t.grundpreis + Math.max(0, km) * 2 * t.kmPreis + (opts.grossraum ? t.grossraumAufpreis : 0);
      return Math.max(t.mindestpreis, Math.round(fahrt * 100) / 100);
    }
  };
})();
