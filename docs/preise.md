# Auxilium: Preisdateien

Ein stündlicher Job bei GitHub holt die Preise von poe.ninja und stellt sie als Dateien bereit. Auxilium lädt nur diese Dateien. So fragt nicht jeder Nutzer poe.ninja selbst an, wie es deren [Regeln](https://poe.ninja/docs/api) für verbreitete Apps verlangen.

- `ninja.mjs` holt und liest die Antworten, `sammle.mjs` schreibt `ligen.json` und je Liga eine Datei.
- `.github/workflows/preise.yml` startet beides jede Stunde und veröffentlicht das Ergebnis über GitHub Pages.
- Probelauf: `node sammle.mjs ausgabe`

