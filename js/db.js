// Lokale Datenbank (IndexedDB). Alles bleibt auf diesem Geraet.
// Regel fuer spaetere Versionen: Speicher nur hinzufuegen, nie umbenennen oder loeschen.
const NAME = "fotokurs";
const VERSION = 1;
let dbPromise = null;

function oeffnen() {
  if (!dbPromise) {
    dbPromise = new Promise((ok, fehler) => {
      const anfrage = indexedDB.open(NAME, VERSION);
      anfrage.onupgradeneeded = () => {
        const db = anfrage.result;
        if (!db.objectStoreNames.contains("kurse")) db.createObjectStore("kurse", { keyPath: "courseId" });
        if (!db.objectStoreNames.contains("stand")) db.createObjectStore("stand");
        if (!db.objectStoreNames.contains("bilder")) db.createObjectStore("bilder");
        if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta");
      };
      anfrage.onsuccess = () => ok(anfrage.result);
      anfrage.onerror = () => fehler(anfrage.error);
    });
  }
  return dbPromise;
}

async function tx(speicher, modus, arbeit) {
  const db = await oeffnen();
  return new Promise((ok, fehler) => {
    const t = db.transaction(speicher, modus);
    const anfrage = arbeit(t.objectStore(speicher));
    t.oncomplete = () => ok(anfrage ? anfrage.result : undefined);
    t.onerror = () => fehler(t.error);
    t.onabort = () => fehler(t.error);
  });
}

export const alleKurse = () => tx("kurse", "readonly", (s) => s.getAll());
export const speichereKurs = (paket) => tx("kurse", "readwrite", (s) => s.put(paket));
export const ladeStand = (kursId) => tx("stand", "readonly", (s) => s.get(kursId));
export const speichereStand = (kursId, stand) => tx("stand", "readwrite", (s) => s.put(stand, kursId));
export const ladeMeta = (schluessel) => tx("meta", "readonly", (s) => s.get(schluessel));
export const speichereMeta = (schluessel, wert) => tx("meta", "readwrite", (s) => s.put(wert, schluessel));

// Bittet den Browser, die Daten nicht von sich aus zu loeschen. Antwort kann "nein" sein.
export async function dauerhaftSpeichern() {
  try {
    if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist();
  } catch (e) { /* nicht verfuegbar */ }
  return false;
}

/* ---------- Bilder ---------- */
export const ladeBild = (schluessel) => tx("bilder", "readonly", (s) => s.get(schluessel));
export const speichereBild = (schluessel, bild) => tx("bilder", "readwrite", (s) => s.put(bild, schluessel));
export const loescheBild = (schluessel) => tx("bilder", "readwrite", (s) => s.delete(schluessel));

/* ---------- Sicherung ---------- */
// Liest Kurse, Fortschritt und Bilder in einem Zug.
export async function alles() {
  const db = await oeffnen();
  return new Promise((ok, fehler) => {
    const t = db.transaction(["kurse", "stand", "bilder"], "readonly");
    const a = {
      kurse: t.objectStore("kurse").getAll(),
      standK: t.objectStore("stand").getAllKeys(), standW: t.objectStore("stand").getAll(),
      bilderK: t.objectStore("bilder").getAllKeys(), bilderW: t.objectStore("bilder").getAll(),
    };
    t.oncomplete = () => ok({
      kurse: a.kurse.result,
      stand: a.standK.result.map((k, i) => ({ schluessel: k, wert: a.standW.result[i] })),
      bilder: a.bilderK.result.map((k, i) => ({ schluessel: k, wert: a.bilderW.result[i] })),
    });
    t.onerror = () => fehler(t.error);
  });
}

export async function zahlBilder() { return tx("bilder", "readonly", (s) => s.count()); }

// Ersetzt Kurse, Fortschritt und Bilder vollstaendig. Entweder gelingt alles oder nichts.
export async function ersetze(daten) {
  const db = await oeffnen();
  return new Promise((ok, fehler) => {
    const t = db.transaction(["kurse", "stand", "bilder"], "readwrite");
    t.oncomplete = () => ok();
    t.onerror = () => fehler(t.error);
    t.onabort = () => fehler(t.error || new Error("abgebrochen"));
    try {
      for (const n of ["kurse", "stand", "bilder"]) t.objectStore(n).clear();
      for (const k of daten.kurse) t.objectStore("kurse").put(k);
      for (const s of daten.stand) t.objectStore("stand").put(s.wert, s.schluessel);
      for (const b of daten.bilder) t.objectStore("bilder").put(b.wert, b.schluessel);
    } catch (e) { try { t.abort(); } catch (x) { /* schon beendet */ } fehler(e); }
  });
}

// Nur der Fortschritt aller Kurse (ohne Bilder), z. B. zum Zaehlen.
export async function staende() {
  const db = await oeffnen();
  return new Promise((ok, fehler) => {
    const t = db.transaction("stand", "readonly");
    const k = t.objectStore("stand").getAllKeys(), w = t.objectStore("stand").getAll();
    t.oncomplete = () => ok(k.result.map((s, i) => ({ schluessel: s, wert: w.result[i] })));
    t.onerror = () => fehler(t.error);
  });
}
