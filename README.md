# Taxi 80er GmbH – Website (Demo / Pitch)

Hochmoderne, mobiloptimierte Website für **Taxi 80er GmbH, Villingen-Schwenningen**.
Statische Site – kein Build-Tool nötig. Einfach deployen (Root-Verzeichnis dieses Ordners).

## Highlights / Funktionen

- **Online-Fahrtbuchung** (mehrstufig): Fahrtart → Route & Wunschzeit (mit **Live-Preisschätzung**) → Kontakt → Bestätigung mit **Fahrt-Code**
- **Fahrt-Verwaltung per Code**: Fahrt einsehen, **verschieben** oder **stornieren** ("Meine Fahrt")
- **Fahrpreis-Rechner**: eigene Sektion + Schnellschätzung im Hero, mit Schnellauswahl häufiger Ziele ab VS
- **Chat-Assistent** (selbst-injizierend, unten rechts): Phase 1 mit hilfreichen Demo-Antworten; in Phase 2 an den KI-Agenten anschließbar
- Dunkles Taxi-Branding (Schwarz + Taxigelb), Scroll-Reveals, Sticky-Mobile-CTA, SEO + strukturierte Daten

## Struktur

```
kunden/taxi-80er/
├── index.html            ← Landingpage
├── impressum.html        ← Impressum (Muster)
├── datenschutz.html      ← Datenschutz (Muster)
├── logo.svg              ← Logo / Favicon
├── css/style.css         ← komplettes Stylesheet (inkl. Modals & Chat)
└── js/
    ├── config.js         ← ⭐ zentrale Konfiguration (HIER pflegen)
    ├── booking.js        ← Buchungs-Modal + Code-Verwaltung
    ├── rechner.js        ← Preisrechner (Hero + Sektion)
    ├── chat-widget.js    ← Chat-Assistent
    └── main.js           ← Nav, Reveal, Jahr
```

## ⚠️ Vor dem Go-Live anpassen (alles in `js/config.js`)

| Feld | Bedeutung |
|------|-----------|
| `firma.tel` / `firma.telLink` | **Echte** Telefonnummer der Zentrale (aktuell Platzhalter `07721 / 80 80 80`) |
| `firma.email` / `firma.adresse` | Echte Kontaktdaten |
| `tarif.*` | **Behördlich gültiger Taxitarif** (Grundpreis, €/km, Mindestpreis …). Aktuell Beispielwerte! |
| `ziele[]` | Häufige Ziele + ungefähre km ab VS (für Schnellauswahl) |
| `endpoints.notify` | Webhook (eigener Server / n8n), der bei neuer/aktualisierter Buchung benachrichtigt. Leer = Demo (mailto-Fallback) |
| `endpoints.chat` | KI-Agent-Endpoint (**Phase 2**). Leer = Chat läuft im Demo-Modus |

> Hinweis: Telefonnummer/Adresse stehen aus SEO-/Verlinkungsgründen auch direkt im HTML
> (`index.html`, `impressum.html`, `datenschutz.html`, strukturierte Daten). Beim Einpflegen
> der echten Daten dort ebenfalls ersetzen (Suche nach `808080` / `Musterstraße`).

## Backend / Buchungslogik

Im Demo-Modus laufen Buchungen über **localStorage** (Browser) + **mailto-Fallback** an die
Zentrale. Für den Produktivbetrieb in `config.js` `endpoints.notify` setzen – dann sendet das
Buchungsmodul ein `POST { kind, ride }` an den Endpoint (Bestätigen/Verschieben/Stornieren).
Status-Updates der Zentrale können über denselben Endpoint zurückgespielt werden.

## Phase 2 – KI-Agent

Das Chat-Widget ist bereits eingebaut und beantwortet im Demo-Modus Standardfragen
(Preise, Buchung, Verwaltung). Sobald der KI-Agent steht, nur `endpoints.chat` setzen –
das Widget sendet dann `POST { message, uid, session_id, new_conversation }` und rendert die
Antwort. Steuer-Tokens `__OPEN_BOOKING__` / `__OPEN_MANAGE__` in der Antwort öffnen
automatisch Buchung bzw. Verwaltung.

## Vorschau

Design-Referenzen liegen unter `assets/preview-*.png` (Desktop, Buchungs-Modal,
Preisrechner, Mobil) – reine Doku, werden vom Live-Auftritt nicht eingebunden.

## Lokal anschauen

```bash
python3 -m http.server 8000
# → http://localhost:8000/kunden/taxi-80er/
```
