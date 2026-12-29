# Rommé

Rommé und Räuberrommé im Browser, am 3D-Holztisch. Für 2 bis 6 Spieler an einem Gerät, Menschen und Computer gemischt.
Reines HTML, CSS und JavaScript (ES-Module, WebGL2). Kein Build-Schritt, keine Laufzeit-Abhängigkeiten, keine Anfragen an fremde Server.

## Aufbau

| Ordner | Aufgabe | kennt |
| --- | --- | --- |
| `src/regeln/` | Karten, Kombinationen, Spielablauf. Zustand ist reines JSON. | nichts |
| `src/ki/` | Löser und Computer-Gegner, laufen in einem Web Worker | `regeln` |
| `src/szene/` | WebGL: Tisch, Kerzen, Karten, Kamera. Karten bekommen nur Ziele. | nichts |
| `src/ui/` | Startbild, Anordnung, Eingabe, Dialoge | `regeln`, `szene` |
| `src/partie.js` | Ablauf: wer ist dran, Weitergeben, Computerzüge, Speichern | `regeln`, `ki` |
| `src/main.js` | verbindet alles | alles |

Wichtige Regeln für Änderungen:

- Spielzüge gehen immer durch `regeln/spiel.js`. Auch die Computer-Gegner ziehen über dieselben Prüfungen.
- Computer-Gegner sehen nur `sicht(S)`, nie fremde Handkarten oder den Stapel.
- `ui/anordnung.js` rechnet nur in Bildschirmpunkten und ist ohne Browser testbar.

## Starten und testen

    python3 -m http.server     # im Projektordner, dann im Browser öffnen
    npm test                   # Regeln, Computer-Gegner, Anordnung

`PARTIEN=300 npm test` spielt mehr ganze Partien, `TURNIER=1 npm test` lässt die Stärken gegeneinander antreten.

## Kartenbilder

`assets/karten.webp` entsteht aus `werkzeug/karten-atlas.html`. Neu erzeugen: `pw werkzeug/karten-atlas.cjs`

## Veröffentlichen

Gebraucht werden nur `index.html`, `css/`, `src/` und `assets/`.

## Lizenzen fremder Teile

- Figuren der Hofkarten und Joker: [svg-cards](https://github.com/htdebeer/SVG-cards) von David Bellot und Huub de Beer, LGPL 2.1, Farben und Rahmen verändert. Quelle und Lizenztext in `werkzeug/quellen/`.
- Schriften Caprasimo und Alegreya Sans: SIL Open Font License, Texte in `assets/fonts/`.
