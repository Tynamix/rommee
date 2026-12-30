# Rommé

Rommé und Räuberrommé im Browser, am 3D-Holztisch. Für 2 bis 6 Spieler an einem Gerät oder übers Internet, Menschen und Computer gemischt.
Reines HTML, CSS und JavaScript (ES-Module, WebGL2). Kein Build-Schritt, keine Laufzeit-Abhängigkeiten, keine Anfragen an fremde Server außer an den eigenen fürs Internetspiel.

## Aufbau

| Ordner | Aufgabe | kennt |
| --- | --- | --- |
| `src/regeln/` | Karten, Kombinationen, Spielablauf. Zustand ist reines JSON. | nichts |
| `src/ki/` | Löser und Computer-Gegner, laufen in einem Web Worker | `regeln` |
| `src/szene/` | WebGL: Tisch, Kerzen, Karten, Kamera. Karten bekommen nur Ziele. | nichts |
| `src/ui/` | Startbild, Anordnung, Eingabe, Dialoge | `regeln`, `szene` |
| `src/partie.js` | Ablauf: wer ist dran, Weitergeben, Computerzüge, Speichern | `regeln`, `ki` |
| `src/net/` | Internetspiel am Handy: Verbindung, Raum, Netzpartie | `regeln` |
| `server/` | Internetspiel bei Cloudflare | `regeln`, `ki` |
| `src/main.js` | verbindet alles | alles |

Wichtige Regeln für Änderungen:

- Spielzüge gehen immer durch `regeln/spiel.js`. Auch die Computer-Gegner ziehen über dieselben Prüfungen.
- Computer-Gegner sehen nur `sicht(S)`, nie fremde Handkarten oder den Stapel.
- `ui/anordnung.js` rechnet nur in Bildschirmpunkten und ist ohne Browser testbar.

## Starten und testen

    python3 -m http.server     # im Projektordner, dann im Browser öffnen
    npm test                   # Regeln, Computer-Gegner, Anordnung

`PARTIEN=300 npm test` spielt mehr ganze Partien, `TURNIER=1 npm test` lässt die Stärken gegeneinander antreten.

Mit echtem Browser und echter Cloudflare-Laufzeit (braucht `wrangler` in einem eigenen Ordner, siehe `werkzeug/server.cjs`):

    node werkzeug/net-test.cjs            # Partie übers Netz ohne Anzeige, mit ADDRESS=https://… gegen den Server im Internet
    pw werkzeug/net-play.cjs rounds       # zwei Handys mit echten Tipps: Neuladen, Funkloch, Sperre, Verlassen
    pw werkzeug/net-play.cjs single       # eine Runde und zurück in den Raum

## Internetspiel

- `server/room.js` verwaltet einen Raum und kennt kein Rommé: Plätze, Leitung, Wiederkommen, Vertretung durch den Computer. `server/rommee-room.js` enthält das Spiel, `server/index.js` die Hülle für Cloudflare (Workers und Durable Objects). Einstellungen in `wrangler.jsonc`.
- Der Server mischt, prüft jeden Schritt mit den Regeln aus `src/regeln` und schickt danach jedem Handy den ganzen Stand. Fremde Hände und der Stapel kommen nur als Anzahl an, `src/net/mirror.js` füllt sie mit Platzhaltern.
- Eigene Schritte zeigt das Handy sofort. Lehnt der Server einen ab, schickt er den richtigen Stand.
- Für Computer-Gegner rechnet eines der Handys, denn dafür reicht die Rechenzeit im kostenlosen Tarif nicht. Nur einfache Ersatzzüge rechnet der Server selbst (`quickPlan`).
- Die Adresse des Servers steht in `src/net/address.js`. Ist sie leer, gibt es kein Internetspiel.
- Einrichten: im Cloudflare-Dashboard unter Workers & Pages dieses Repo verbinden, Name `rommee`. Danach stellt jeder Merge auf `main` den Server neu bereit.

## Kartenbilder

`assets/karten.webp` entsteht aus `werkzeug/karten-atlas.html`. Neu erzeugen: `pw werkzeug/karten-atlas.cjs`

## Veröffentlichen

`sh werkzeug/preview.sh` kopiert den Stand in die Vorschau. Gebraucht werden nur `index.html`, `css/`, `src/` und `assets/`.

## Lizenzen fremder Teile

- Figuren der Hofkarten und Joker: [svg-cards](https://github.com/htdebeer/SVG-cards) von David Bellot und Huub de Beer, LGPL 2.1, Farben und Rahmen verändert. Quelle und Lizenztext in `werkzeug/quellen/`.
- QR-Code: [uqr](https://github.com/unjs/uqr) von Anthony Fu, MIT, Lizenztext in `src/vendor/`.
- Schriften Caprasimo und Alegreya Sans: SIL Open Font License, Texte in `assets/fonts/`.
