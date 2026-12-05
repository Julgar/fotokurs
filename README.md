# Fotokurs

Installierbare Web-App zum Durcharbeiten von Fotokursen.

- Kurse werden als Datei importiert und sind nicht Teil dieses Repositorys.
- Fortschritt, Notizen und Bilder liegen nur auf dem jeweiligen Gerät (IndexedDB). Es gibt kein Konto und keinen Server.
- Die App läuft nach dem ersten Öffnen ohne Netz.

## App aktualisieren

1. Geänderte Dateien hochladen.
2. In `sw.js` die Zeile `const VERSION = "…"` erhöhen. Nur dann bemerken installierte Apps das Update.

## Schriften

- Barlow (SIL Open Font License), siehe `fonts/LIZENZ-Barlow.txt`
- Kontaktbogen Gravur, eine geänderte Fassung von Routed Gothic (SIL Open Font License), siehe `fonts/LIZENZ-Kontaktbogen-Gravur.txt`
- Symbole: Phosphor Icons (MIT-Lizenz)
