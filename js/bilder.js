// Bilder beim Import verkleinern. Originale der Kamera (bis ca. 24 MB) werden nie gespeichert.
export const LANGE_KANTE = 2048;
const VORSCHAU_KANTE = 400;

// Breite und Hoehe aus dem Dateikopf lesen (JPEG, PNG), ohne das Bild zu dekodieren.
async function masse(datei) {
  try {
    const b = new DataView(await datei.slice(0, 1024 * 1024).arrayBuffer());
    if (b.byteLength > 24 && b.getUint32(0) === 0x89504e47) return { w: b.getUint32(16), h: b.getUint32(20) };
    if (b.byteLength > 4 && b.getUint16(0) === 0xffd8) {
      let p = 2;
      while (p + 9 < b.byteLength) {
        if (b.getUint8(p) !== 0xff) break;
        const marke = b.getUint8(p + 1), laenge = b.getUint16(p + 2);
        const sof = marke >= 0xc0 && marke <= 0xcf && marke !== 0xc4 && marke !== 0xc8 && marke !== 0xcc;
        if (sof) return { h: b.getUint16(p + 5), w: b.getUint16(p + 7) };
        p += 2 + laenge;
      }
    }
  } catch (e) { /* unbekannt */ }
  return null;
}

async function dekodieren(datei) {
  const m = await masse(datei);
  if ("createImageBitmap" in window) {
    try {
      // Kleine Bilder und Formate mit unbekannten Massen bleiben, wie sie sind. Sonst reicht die Breite 2048
      // fuer Quer- und Hochformat, den Rest erledigt alsJpeg() ueber die lange Kante.
      // Hinweis: Der Browser kann das Bild intern trotzdem erst voll dekodieren (bei 40 Megapixeln rund 160 MB).
      if (!m || Math.max(m.w, m.h) <= LANGE_KANTE) return await createImageBitmap(datei, { imageOrientation: "from-image" });
      return await createImageBitmap(datei, { resizeWidth: LANGE_KANTE, resizeQuality: "high", imageOrientation: "from-image" });
    } catch (e) { /* weiter mit dem Ersatzweg */ }
  }
  const url = URL.createObjectURL(datei);
  try {
    const bild = new Image();
    bild.src = url;
    await bild.decode();
    return bild;
  } finally { URL.revokeObjectURL(url); }
}

function alsJpeg(quelle, kante, guete) {
  const qw = quelle.width || quelle.naturalWidth, qh = quelle.height || quelle.naturalHeight;
  const f = Math.min(1, kante / Math.max(qw, qh));
  const w = Math.max(1, Math.round(qw * f)), h = Math.max(1, Math.round(qh * f));
  const flaeche = document.createElement("canvas");
  flaeche.width = w; flaeche.height = h;
  const stift = flaeche.getContext("2d");
  stift.fillStyle = "#000"; stift.fillRect(0, 0, w, h);
  stift.imageSmoothingQuality = "high";
  stift.drawImage(quelle, 0, 0, w, h);
  return new Promise((ok, fehler) => flaeche.toBlob(async (blob) => {
    if (!blob) return fehler(new Error("toBlob"));
    ok({ daten: await blob.arrayBuffer(), w, h });
  }, "image/jpeg", guete));
}

// Liefert das gespeicherte Format: JPEG als ArrayBuffer plus kleine Vorschau.
export async function verkleinern(datei) {
  const quelle = await dekodieren(datei);
  try {
    const gross = await alsJpeg(quelle, LANGE_KANTE, 0.85);
    const klein = await alsJpeg(quelle, VORSCHAU_KANTE, 0.8);
    return { typ: "image/jpeg", daten: gross.daten, vorschau: klein.daten, w: gross.w, h: gross.h, zeit: Date.now() };
  } finally { if (quelle.close) quelle.close(); }
}

export const alsUrl = (daten, typ) => URL.createObjectURL(new Blob([daten], { type: typ || "image/jpeg" }));
