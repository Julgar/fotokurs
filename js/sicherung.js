// Sicherung: alles in einer Datei (Kurse, Fortschritt, Bilder). Dieselbe Datei spielt alles wieder ein.
import * as db from "./db.js";

export const FORMAT = "fotokurs-sicherung";
export const VERSION = 1;

function b64(puffer) {
  const u = new Uint8Array(puffer);
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}
function puffer(text) {
  const s = atob(text), u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u.buffer;
}

export function dateiname(datum = new Date()) {
  const z2 = (n) => String(n).padStart(2, "0");
  return `${datum.getFullYear()}-${z2(datum.getMonth() + 1)}-${z2(datum.getDate())}-fotokurs-sicherung.json`;
}

export async function erstellen() {
  const a = await db.alles();
  const daten = {
    format: FORMAT, version: VERSION, erstellt: Date.now(),
    kurse: a.kurse, stand: a.stand,
    bilder: a.bilder.map(({ schluessel, wert }) => ({ schluessel, typ: wert.typ, w: wert.w, h: wert.h, zeit: wert.zeit, daten: b64(wert.daten), vorschau: b64(wert.vorschau) })),
  };
  return new File([JSON.stringify(daten)], dateiname(), { type: "application/json" });
}

// Erkennt eine Sicherung und prueft sie. Wirft einen Fehler mit lesbarem Text.
export function pruefen(inhalt, pruefePaket) {
  if (!inhalt || inhalt.format !== FORMAT) throw new Error("Die Datei ist keine Sicherung dieser App.");
  if (inhalt.version !== VERSION) throw new Error(`Diese Sicherung hat Version ${inhalt.version}. Die App versteht Version ${VERSION}. Aktualisiere die App.`);
  if (!Array.isArray(inhalt.kurse) || !Array.isArray(inhalt.stand) || !Array.isArray(inhalt.bilder)) throw new Error("Die Sicherung ist unvollständig.");
  for (const k of inhalt.kurse) { const f = pruefePaket(k); if (f) throw new Error(`Kurs in der Sicherung fehlerhaft: ${f}`); }
  const text = (x) => typeof x === "string" && x.length > 0;
  for (const s of inhalt.stand) if (!s || !text(s.schluessel) || !s.wert || typeof s.wert !== "object") throw new Error("Die Sicherung ist beschädigt (Fortschritt).");
  for (const b of inhalt.bilder) if (!b || !text(b.schluessel) || !text(b.daten) || !text(b.vorschau)) throw new Error("Die Sicherung ist beschädigt (Bilder).");
  return inhalt;
}

export const zaehle = (staende, bilderZahl) => ({
  haken: staende.reduce((n, s) => n + Object.keys((s.wert && s.wert.haken) || {}).length, 0),
  notizen: staende.reduce((n, s) => n + Object.values((s.wert && s.wert.logbuch) || {}).flat().filter((t) => t && t.trim()).length, 0),
  bilder: bilderZahl,
});

export async function einspielen(inhalt) {
  await db.ersetze({
    kurse: inhalt.kurse, stand: inhalt.stand,
    bilder: inhalt.bilder.map((b) => ({ schluessel: b.schluessel, wert: { typ: b.typ, w: b.w, h: b.h, zeit: b.zeit, daten: puffer(b.daten), vorschau: puffer(b.vorschau) } })),
  });
  await db.speichereMeta("letzteSicherung", inhalt.erstellt);
}
