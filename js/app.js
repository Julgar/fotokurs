// Fotokurs-App: zeigt Kurspakete an und merkt sich den Fortschritt auf diesem Geraet.
import * as db from "./db.js";
import { verkleinern, alsUrl } from "./bilder.js";
import * as sicherung from "./sicherung.js";

const SCHEMA = 1;
const app = document.getElementById("app");
const menue = document.getElementById("menue");
const dateiwahl = document.getElementById("kursdatei");
const bildwahl = document.getElementById("bilddatei");
const fenster = document.getElementById("fenster");

const z = { kurse: [], kurs: null, stand: null, ansicht: "lesen", thema: "system", hinweis: "", rbSpaeter: {}, filmrad: 6, urls: [], bildZiel: null, letzteSicherung: 0, wartend: null, appVersion: "", geschuetzt: null, neueVersion: null, neustart: false, wach: null };

/* ---------- Hilfen ---------- */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const EINHEIT = /(\d) (m|cm|mm|s|MB|GB|W|EV|LW|Yen|Euro|Prozent|Megapixel|Minuten|Sekunden|Bildern|Bilder|Bild|dpi|Grad|Blatt|SEK|MIN|Punkten|Punkte)(?![A-Za-zÄÖÜäöüß])/g;
// Kurstext: alles maskieren, nur <b> und <m> (Menuebegriff) wieder zulassen. Zahl und Einheit bleiben zusammen.
function fmt(s) {
  return esc(s)
    .replace(/&lt;b&gt;/g, "<b>").replace(/&lt;\/b&gt;/g, "</b>")
    .replace(/&lt;m&gt;/g, '<span class="menue">').replace(/&lt;\/m&gt;/g, "</span>")
    .replace(EINHEIT, "$1 $2");
}
const ohneTags = (s) => String(s ?? "").replace(/<\/?[bm]>/g, "");

const SYMBOL = {
  menue: '<svg aria-hidden="true" viewBox="0 0 256 256"><path d="M224,128a8,8,0,0,1-8,8H40a8,8,0,0,1,0-16H216A8,8,0,0,1,224,128ZM40,72H216a8,8,0,0,0,0-16H40a8,8,0,0,0,0,16ZM216,184H40a8,8,0,0,0,0,16H216a8,8,0,0,0,0-16Z"/></svg>',
  zurueck: '<svg aria-hidden="true" viewBox="0 0 256 256"><path d="M165.66,202.34a8,8,0,0,1-11.32,11.32l-80-80a8,8,0,0,1,0-11.32l80-80a8,8,0,0,1,11.32,11.32L91.31,128Z"/></svg>',
  plus: '<svg aria-hidden="true" viewBox="0 0 256 256"><path d="M224,128a8,8,0,0,1-8,8H136v80a8,8,0,0,1-16,0V136H40a8,8,0,0,1,0-16h80V40a8,8,0,0,1,16,0v80h80A8,8,0,0,1,224,128Z"/></svg>',
};

// Fettstift: mehrere handgezogene Varianten, je ID immer dieselbe.
const KREISE = [
  "M54 6 C82 5 97 26 95 50 C93 77 73 95 47 94 C22 93 4 75 6 48 C8 23 28 7 58 9 C64 9.5 69 11 73 14",
  "M40 8 C14 14 2 36 6 58 C10 82 34 97 60 92 C84 87 98 66 94 42 C90 20 70 4 44 7 C38 8 33 10 29 13",
  "M62 9 C86 14 99 38 93 60 C87 83 62 97 38 91 C16 85 3 62 9 40 C15 18 38 4 64 8 C70 9 74 11 78 15",
];
const STRICH = "M6 30 C30 82 68 86 95 38";
const hash = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const kreis = (id, neu) => `<svg class="stift kreis${neu ? " neu" : ""}" aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none"><path pathLength="1" d="${KREISE[hash(id) % KREISE.length]}"/></svg>`;
const strich = () => `<svg class="stift strich" aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="${STRICH}"/></svg>`;

/* ---------- Kurs und Fortschritt ---------- */
const leererStand = () => ({ haken: {}, rueckblick: {}, logbuch: {}, eingaben: {} });
const istErledigt = (id) => !!z.stand.haken[id];
const modulVon = (id) => z.kurs.module.find((m) => m.id === id);
const pflicht = (m) => (m.typ === "setup" ? m.spickzettel || [] : (m.uebungen || []).filter((u) => !u.zugabe));
const zahl = (m) => { const p = pflicht(m); return { fertig: p.filter((x) => istErledigt(x.id)).length, alle: p.length }; };
const modulName = (m) => (m.typ === "lektion" ? `Lektion ${m.nummer}` : m.typ === "dunkelkammer" ? `Dunkelkammer ${m.nummer.replace("DK", "")}` : `Modul ${m.nummer}`);
const modulUnterzeile = (m) => m.thema || m.wann || (m.typ === "setup" ? "Quick Setup Guide" : "");

let speicherTimer = null;
// Jede Aenderung (Haken, Text) wird zusaetzlich sofort im Browser-Kurzspeicher abgelegt. Die Datenbank schreibt
// zeitversetzt und schafft es nicht immer, wenn die App im selben Moment geschlossen oder neu geladen wird.
const ENTWURF = "fotokurs-entwurf";
function entwurfMerken() {
  try { localStorage.setItem(ENTWURF, JSON.stringify({ kurs: z.kurs.courseId, stand: z.stand })); } catch (e) { /* ohne Kurzspeicher gilt nur die Datenbank */ }
}
function entwurfLoeschen(zeit) {
  try {
    const e = JSON.parse(localStorage.getItem(ENTWURF) || "null");
    // Nur loeschen, wenn inzwischen nichts Neueres gemerkt wurde.
    if (e && e.stand && (e.stand.geaendert || 0) <= zeit) localStorage.removeItem(ENTWURF);
  } catch (x) { /* nichts zu tun */ }
}
async function entwurfUebernehmen() {
  let e = null;
  try { e = JSON.parse(localStorage.getItem(ENTWURF) || "null"); } catch (x) { e = null; }
  if (!e || !e.stand || !z.kurs || e.kurs !== z.kurs.courseId) return;
  if ((e.stand.geaendert || 0) > (z.stand.geaendert || 0)) {
    z.stand = Object.assign(leererStand(), e.stand);
    await db.speichereStand(z.kurs.courseId, z.stand).catch(() => {});
  }
  entwurfLoeschen(z.stand.geaendert || 0);
}
const kanal = "BroadcastChannel" in window ? new BroadcastChannel("fotokurs") : null;
// Jede echte Aenderung ruft speichern(). sofort = ohne die kurze Wartezeit beim Tippen.
function speichern(sofort) {
  clearTimeout(speicherTimer); speicherTimer = null;
  z.stand.geaendert = Date.now();
  entwurfMerken();
  const tun = () => {
    speicherTimer = null;
    const zeit = z.stand.geaendert;
    return db.speichereStand(z.kurs.courseId, z.stand)
      .then(() => { entwurfLoeschen(zeit); if (kanal) kanal.postMessage("stand"); })
      .catch(() => meldung("Speichern fehlgeschlagen. Ist der Gerätespeicher voll?"));
  };
  if (sofort) return tun();
  speicherTimer = setTimeout(tun, 400);
}
// Ausstehendes Speichern sofort abschliessen, ohne den Aenderungszeitpunkt neu zu setzen.
function sichernFallsOffen() {
  if (!z.kurs || !speicherTimer) return Promise.resolve();
  clearTimeout(speicherTimer); speicherTimer = null;
  const zeit = z.stand.geaendert;
  return db.speichereStand(z.kurs.courseId, z.stand).then(() => { entwurfLoeschen(zeit); if (kanal) kanal.postMessage("stand"); }).catch(() => {});
}
// Ist die App zweimal offen (installiert und im Browser), uebernimmt die andere Instanz den neuen Stand.
async function standNeuLaden() {
  if (!z.kurs || speicherTimer) return;
  const tippt = document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName);
  const neu = await db.ladeStand(z.kurs.courseId).catch(() => null);
  if (!neu || (neu.geaendert || 0) <= (z.stand.geaendert || 0)) return;
  z.stand = Object.assign(leererStand(), neu);
  if (!tippt && !menue.open && !fenster.open) zeichne(true);
}
if (kanal) kanal.onmessage = () => { standNeuLaden(); };

function pruefePaket(p) {
  if (!p || typeof p !== "object") return "Die Datei enthält kein Kurspaket.";
  if (p.schemaVersion !== SCHEMA) return `Dieses Kurspaket hat Format ${p.schemaVersion ?? "unbekannt"}. Die App versteht Format ${SCHEMA}. Aktualisiere die App oder nimm ein passendes Paket.`;
  if (typeof p.courseId !== "string" || !Array.isArray(p.module) || !p.titel) return "Im Kurspaket fehlen Pflichtangaben (courseId, titel, module).";
  const ids = new Set();
  for (const m of p.module) {
    if (!m.id || ids.has(m.id)) return `Modul-Kennung fehlt oder ist doppelt: ${m.id ?? "ohne"}.`;
    ids.add(m.id);
  }
  return "";
}

async function importieren(datei) {
  let paket;
  try { paket = JSON.parse(await datei.text()); }
  catch (e) { return meldung("Die Datei lässt sich nicht lesen. Ist es die Kursdatei mit der Endung .json?"); }
  if (paket && paket.format === sicherung.FORMAT) return sicherungPruefen(paket);
  const fehler = pruefePaket(paket);
  if (fehler) return meldung(fehler);
  const vorher = z.kurse.find((k) => k.courseId === paket.courseId);
  await db.speichereKurs(paket);
  await db.dauerhaftSpeichern();
  z.kurse = await db.alleKurse();
  await kursWaehlen(paket.courseId);
  z.hinweis = vorher
    ? `Kurs aktualisiert auf Stand ${paket.contentVersion}. Dein Fortschritt ist erhalten.`
    : `Kurs importiert: ${paket.titel}, Stand ${paket.contentVersion}.`;
  if (menue.open) menue.close();
  if (location.hash && location.hash !== "#/") location.hash = "#/"; else zeichne();
}

async function kursWaehlen(id) {
  z.kurs = z.kurse.find((k) => k.courseId === id) || z.kurse[0] || null;
  if (!z.kurs) { z.stand = null; return; }
  z.stand = Object.assign(leererStand(), (await db.ladeStand(z.kurs.courseId)) || {});
  await entwurfUebernehmen();
  await db.speichereMeta("aktiv", z.kurs.courseId);
}

function meldung(text) { z.hinweis = text; if (menue.open) zeichneMenue(); else zeichne(); }

/* ---------- Bausteine ---------- */
const kopf = (links) => `<header class="kopf">${links}<button type="button" class="symbolknopf" data-aktion="menue" aria-label="Menü öffnen: Thema und Kurse">${SYMBOL.menue}</button></header>`;
const fuss = (wo) => `<nav class="fuss" aria-label="Hauptbereiche"><a href="#/"${wo === "kurs" ? ' aria-current="page"' : ""}>Kurs</a><a href="#/n"${wo === "n" ? ' aria-current="page"' : ""}>Nachschlagen</a></nav>`;
const hinweisZeile = () => { const h = z.hinweis; z.hinweis = ""; return h ? `<p class="meldung" role="status">${esc(h)}</p>` : ""; };
const abschnitt = (titel, innen, zaehler) => `<section class="abschnitt"><h2><span>${esc(titel)}</span>${zaehler ? `<span class="zaehler"${zaehler.attr || ""}>${esc(zaehler.text)}</span>` : ""}</h2>${innen}</section>`;
const punkte = (liste) => `<ul class="punkte">${liste.map((t) => `<li>${fmt(t)}</li>`).join("")}</ul>`;
const titelText = (liste) => `<ul class="liste">${liste.map((e) => `<li><h3>${fmt(e.titel)}</h3><p>${fmt(e.text)}</p></li>`).join("")}</ul>`;
const schritte = (liste) => `<ol class="schritte">${liste.map((e) => `<li><div><h3>${fmt(e.titel)}</h3><p>${fmt(e.text)}</p></div></li>`).join("")}</ol>`;
const aufklapper = (titel, innen, offen) => `<details${offen ? " open" : ""}><summary><span>${esc(titel)}</span>${SYMBOL.plus}</summary><div class="innen">${innen}</div></details>`;

function bildfeld(id, nr, name, klein) {
  const an = istErledigt(id);
  const label = an ? `${name}: erledigt. Antippen nimmt die Markierung zurück.` : `${name}: als erledigt markieren`;
  return `<button type="button" class="bildfeld${klein ? " klein" : ""}" data-aktion="haken" data-id="${esc(id)}" data-name="${esc(name)}" aria-pressed="${an}" aria-label="${esc(label)}">${esc(nr)}${an ? kreis(id) : ""}</button>`;
}

/* ---------- Start ---------- */
function ansichtLeer() {
  return `<main><div class="leer"><h1>Kurs importieren</h1>
    <p class="text">Die App enthält noch keinen Kurs. Wähle die Kursdatei, die du bekommen hast (Endung .json). Sie wird nur auf diesem Gerät gespeichert.</p>
    ${hinweisZeile()}
    <button type="button" class="knopf" data-aktion="import">Kursdatei wählen</button></div></main>`;
}

function weiterBlock() {
  // Weiter geht es dort, wo zuletzt gearbeitet wurde: im hintersten angefangenen Modul, sonst im naechsten offenen.
  const offenes = (x) => { const c = zahl(x); return c.alle > 0 && c.fertig < c.alle; };
  const mod = z.kurs.module;
  let letzter = -1; mod.forEach((x, i) => { if (zahl(x).fertig > 0) letzter = i; });
  const m = (letzter >= 0 && offenes(mod[letzter]) ? mod[letzter] : null) || mod.slice(letzter + 1).find(offenes) || mod.find(offenes);
  if (!m) return `<section class="weiter"><h1>Alle Module erledigt</h1><p class="text">Jede Übung des Kurses ist markiert. Die Module bleiben zum Nachlesen offen.</p></section>`;
  const p = pflicht(m);
  const offen = p.find((x) => !istErledigt(x.id));
  const nr = p.indexOf(offen) + 1;
  const neu = Object.keys(z.stand.haken).length === 0;
  if (m.typ === "setup") {
    const c = zahl(m);
    return `<section class="weiter"><span class="vorzeile">${esc(modulName(m))}, ${esc(modulUnterzeile(m))}</span>
      <h1>${neu ? "Beginne mit der Einrichtung" : "Weiter mit der Einrichtung"}</h1>
      <p class="text">Spickzettel: ${c.fertig} von ${c.alle} Punkten erledigt.</p>
      <a class="knopf" href="#/m/${esc(m.id)}">Modul öffnen</a></section>`;
  }
  const streifen = p.length <= 4 ? `<div class="streifen" data-n="${p.length}">${p.map((u, i) => {
    const an = istErledigt(u.id);
    return `<div class="${u === offen ? "offen" : ""}" role="img" aria-label="Übung ${i + 1}, ${esc(u.titel)}, ${an ? "erledigt" : "offen"}"><div class="feld">${i + 1}${an ? kreis(u.id) : ""}</div><span class="titel">${fmt(u.titel)}</span></div>`;
  }).join("")}</div>` : "";
  return `<section class="weiter">${streifen}
    <span class="vorzeile">${esc(modulName(m))}, ${fmt(m.titel)}</span>
    <h1>Weiter mit Übung ${nr}</h1>
    <p class="text">${fmt(offen.titel)}. ${fmt(offen.umfang)}${offen.geht_drinnen ? ", geht auch drinnen" : ""}.</p>
    <a class="knopf" href="#/m/${esc(m.id)}/${esc(offen.id)}">Übung öffnen</a></section>`;
}

function ansichtStart() {
  const fertig = z.kurs.module.filter((m) => { const c = zahl(m); return c.alle > 0 && c.fertig === c.alle; }).length;
  const zeilen = z.kurs.module.map((m) => {
    const c = zahl(m);
    const ganz = c.alle > 0 && c.fertig === c.alle, teil = c.fertig > 0 && !ganz;
    const stand = ganz ? "erledigt" : teil ? `${c.fertig} von ${c.alle}` : "";
    return `<li><a href="#/m/${esc(m.id)}"><span class="nr">${esc(m.nummer)}${ganz ? kreis(m.id) : teil ? strich() : ""}</span>
      <span class="mitte"><span class="t">${fmt(m.titel)}</span><span class="s">${fmt(modulUnterzeile(m))}</span></span>
      ${stand ? `<span class="stand">${stand}</span>` : ""}</a></li>`;
  }).join("");
  return `${kopf(`<span class="name">${fmt(z.kurs.titel)}</span>`)}<main>${hinweisZeile()}<div class="zwei"><div class="spalte">${weiterBlock()}</div>
    <div class="spalte">${abschnitt("Module", `<ul class="module">${zeilen}</ul>`, { text: `${fertig} von ${z.kurs.module.length} erledigt` })}${sicherungsZeile()}</div></div></main>${fuss("kurs")}`;
}

/* ---------- Module ---------- */
function platte(kamera) {
  // Kurze Werte stehen zu zweit nebeneinander. Bleibt in einer Reihe kurzer Werte einer uebrig, bekommt er die ganze Breite.
  const lang = kamera.map((k) => k.wert.length > 8);
  const breit = lang.slice();
  for (let i = 0; i < kamera.length;) {
    if (lang[i]) { i++; continue; }
    let j = i; while (j < kamera.length && !lang[j]) j++;
    if ((j - i) % 2 === 1) breit[j - 1] = true;
    i = j;
  }
  return `<div class="platte">${kamera.map((k, i) => `<div class="${breit[i] ? "breit" : ""}"><span class="b">${fmt(k.bedienelement)}</span><span class="w${lang[i] ? " lang" : ""}">${fmt(k.wert)}</span></div>`).join("")}</div>`;
}

function uebung(u, nr, lesen) {
  const meta = [u.umfang, u.geht_drinnen ? "geht auch drinnen" : "", u.zugabe ? "Zugabe" : ""].filter(Boolean).join(", ");
  return `<li class="uebung" id="${esc(u.id)}"><div class="inhalt"><h3>${fmt(u.titel)}</h3>
    <p class="aufgabe">${fmt(u.aufgabe)}</p><span class="meta">${fmt(meta)}</span>
    ${lesen && u.achtet_auf ? `<p class="zusatz"><b>Achtet auf:</b> ${fmt(u.achtet_auf)}</p>` : ""}
    ${u.allein ? `<p class="zusatz"><b>Allein:</b> ${fmt(u.allein)}</p>` : ""}</div>
    ${bildfeld(u.id, nr, `Übung ${nr}, ${ohneTags(u.titel)}`)}</li>`;
}

function uebungsAbschnitt(m, lesen) {
  const alle = m.uebungen || [];
  if (!alle.length) return "";
  const c = zahl(m);
  const feste = alle.filter((u) => !u.zugabe), zugaben = alle.filter((u) => u.zugabe);
  const nr = (u) => alle.indexOf(u) + 1;
  let html = `<ul>${feste.map((u) => uebung(u, nr(u), lesen)).join("")}${lesen ? zugaben.map((u) => uebung(u, nr(u), lesen)).join("") : ""}</ul>`;
  if (!lesen) html += zugaben.map((u) => aufklapper(`Zugabe: ${ohneTags(u.titel)}`, `<ul>${uebung(u, nr(u), false)}</ul>`)).join("");
  return abschnitt("Übungen", html, { text: `${c.fertig} von ${c.alle} erledigt`, attr: ` data-zaehler="${esc(m.id)}"` });
}

function rueckblick(m) {
  const fragen = m.rueckblick || [];
  if (!fragen.length) return "";
  const offen = fragen.filter((f) => z.stand.rueckblick[f.id] !== "gewusst");
  if (!offen.length) return `<p class="klein" style="margin-top:24px">Rückblick: ${fragen.length} von ${fragen.length} gewusst. <button type="button" class="textknopf" data-aktion="rb-neu" data-modul="${esc(m.id)}">Wiederholen</button></p>`;
  if (z.rbSpaeter[m.id]) return `<p class="klein" style="margin-top:24px">Rückblick: ${offen.length} ${offen.length === 1 ? "Frage" : "Fragen"} offen. <button type="button" class="textknopf" data-aktion="rb-zeigen" data-modul="${esc(m.id)}">Jetzt beantworten</button></p>`;
  const f = offen[0];
  const vor = z.kurs.module.find((x) => x.typ === "lektion" && Number(x.nummer) === Number(m.nummer) - 1);
  return `<section class="karte" aria-label="Rückblick"><span class="klein">Rückblick auf ${vor ? esc(modulName(vor)) : "die letzte Lektion"}, Frage ${fragen.indexOf(f) + 1} von ${fragen.length}</span>
    <p class="frage">${fmt(f.frage)}</p>
    <div class="knopfreihe"><button type="button" class="knopf" data-aktion="rb-gewusst" data-id="${esc(f.id)}">Gewusst</button>
    ${vor ? `<a class="knopf zweit" href="#/m/${esc(vor.id)}" data-aktion="rb-nachlesen">Nochmal nachlesen</a>` : ""}</div>
    <button type="button" class="textknopf" data-aktion="rb-spaeter" data-modul="${esc(m.id)}">Später</button></section>`;
}

function logbuch(m) {
  const fragen = ["Was habe ich probiert?", "Was hat geklappt?", "Was probiere ich als Nächstes?"];
  const werte = z.stand.logbuch[m.id] || ["", "", ""];
  return abschnitt("Logbuch", fragen.map((f, i) => `<div class="feldgruppe"><label for="log-${i}">${f}</label><textarea id="log-${i}" data-log="${esc(m.id)}" data-i="${i}">${esc(werte[i] || "")}</textarea></div>`).join("") + `<p class="gespeichert" role="status" data-gespeichert></p>`);
}

function eingaben(m) {
  if (!m.eingaben) return "";
  return m.eingaben.map((e) => `<div class="feldgruppe"><label for="${esc(e.id)}">${fmt(e.label)}</label><input type="text" id="${esc(e.id)}" data-eingabe="${esc(e.id)}" value="${esc(z.stand.eingaben[e.id] || "")}" placeholder="zum Beispiel 1/4 s" autocomplete="off"></div>`).join("") + `<p class="gespeichert" role="status" data-gespeichert></p>`;
}

function pruefliste(titel, liste, modulId, intro) {
  if (!liste || !liste.length) return "";
  const fertig = liste.filter((x) => istErledigt(x.id)).length;
  return abschnitt(titel, `${intro ? `<p class="text">${fmt(intro)}</p>` : ""}<ul class="haken">${liste.map((x, i) => `<li><span>${fmt(x.text)}</span>${bildfeld(x.id, i + 1, ohneTags(x.text), true)}</li>`).join("")}</ul>`,
    { text: `${fertig} von ${liste.length}`, attr: ` data-zaehler-liste="${esc(modulId)}:${esc(liste[0].id.replace(/\d+$/, ""))}"` });
}

function ansichtLektion(m) {
  const lesen = z.ansicht !== "unterwegs";
  // Zwei Spalten auf breiten Displays (Text links, Tun rechts). Auf dem Handy sorgt "order" fuer die Reihenfolge des Kurses.
  const links = [], rechts = []; let n = 0;
  const li = (h) => { if (h) links.push(`<div style="order:${++n}">${h}</div>`); };
  const re = (h) => { if (h) rechts.push(`<div style="order:${++n}">${h}</div>`); };
  const wege = m.kamera.filter((k) => k.pfad_oder_hinweis || (lesen && k.grund));
  const kamera = abschnitt("Kamera einstellen", platte(m.kamera) + (wege.length ? `<ul class="liste">${wege.map((k) => `<li><span class="name">${fmt(k.bedienelement)}</span>${k.pfad_oder_hinweis ? `<p class="klein">${fmt(k.pfad_oder_hinweis)}</p>` : ""}${lesen && k.grund ? `<p>${fmt(k.grund)}</p>` : ""}</li>`).join("")}</ul>` : ""));
  if (lesen) {
    li(abschnitt("Ziel", punkte(m.ziel)));
    li(abschnitt("Das braucht ihr", `<p class="text">${fmt(m.braucht)}</p>`));
    if (m.zeitplan) li(abschnitt("Zeitplan", `<p class="text">${fmt(m.zeitplan)}</p>`));
    if (m.planb) li(abschnitt("Plan B", `<p class="text">${fmt(m.planb)}</p>`));
    li(abschnitt("Idee des Tages", titelText(m.idee)));
    re(kamera);
    li(abschnitt("Trockenübung", `<p class="text">${fmt(m.trocken)}</p>${m.trocken_allein ? `<p class="text">${fmt(m.trocken_allein)}</p>` : ""}`));
    re(uebungsAbschnitt(m, true));
    re(eingaben(m));
    li(abschnitt("Typische Fallen", punkte(m.fallen)));
    li(abschnitt("Technik", punkte(m.technik)));
    if (m.projekt) li(abschnitt("Projekt", punkte(m.projekt)));
    re(pruefliste("Prüffragen", m.check, m.id));
    re(besteDrei(m));
    re(logbuch(m));
  } else {
    li(kamera);
    re(uebungsAbschnitt(m, false));
    re(eingaben(m));
    li(`<div style="margin-top:8px">${aufklapper(`${m.fallen.length} typische Fallen`, punkte(m.fallen))}${aufklapper("Technik-Hinweise", punkte(m.technik))}</div>`);
  }
  return `<div class="umschalter" role="group" aria-label="Ansicht"><button type="button" data-aktion="ansicht" data-wert="lesen" aria-pressed="${lesen}">Lesen</button><button type="button" data-aktion="ansicht" data-wert="unterwegs" aria-pressed="${!lesen}">Unterwegs</button></div>${rueckblick(m)}
    <div class="zwei"><div class="spalte">${links.join("")}</div><div class="spalte">${rechts.join("")}</div></div>`;
}

const DK_TITEL = { schritte: "Schritte", werte: "Einstellbare Werte", hinweise: "Hinweise", sichern: "Sichern", werkzeuge: "Werkzeuge", reihenfolge: "Reihenfolge beim Bearbeiten", regel: "Faustregel", jpegraw: "JPEG oder RAW", export: "Export", bildschirm: "Bildschirm" };
function ansichtDunkelkammer(m) {
  let h = `<p class="text">${fmt(m.intro)}</p>`;
  for (const [k, v] of Object.entries(m)) {
    if (k === "schritte") h += abschnitt(DK_TITEL[k], schritte(v));
    else if (k === "werte" || k === "sichern") h += abschnitt(DK_TITEL[k], titelText(v));
    else if (k === "hinweise" || k === "jpegraw" || k === "bildschirm") h += abschnitt(DK_TITEL[k], punkte(v));
    else if (k === "regel") h += abschnitt(DK_TITEL[k], `<p class="text">${fmt(v)}</p>`);
    else if (k === "werkzeuge") h += abschnitt(DK_TITEL[k], `<ul class="liste">${v.map((w) => `<li><h3>${fmt(w.name)}</h3><p class="klein">${fmt(w.art)}</p><p>${fmt(w.text)}</p></li>`).join("")}</ul>`);
    else if (k === "reihenfolge") h += abschnitt(DK_TITEL[k], `<ol class="schritte">${v.map((r) => `<li><div><h3>${fmt(r.schritt)}</h3><p>${fmt(r.wirkung)}</p><p class="klein">Typischer Fehler: ${fmt(r.typischer_fehler)}</p></div></li>`).join("")}</ol>`);
    else if (k === "export") h += abschnitt(DK_TITEL[k], `<ul class="liste">${v.map((e) => `<li><span class="name">${fmt(e.ziel)}</span><p><span class="zeile-wert">${fmt(e.wert)}</span></p>${e.hinweis ? `<p>${fmt(e.hinweis)}</p>` : ""}</li>`).join("")}</ul>`);
    else if (k === "uebungen") h += uebungsAbschnitt(m, true);
  }
  return h;
}

function block(b) {
  switch (b.typ) {
    case "ueberschrift": return `<h3 style="margin-top:24px">${fmt(b.text)}</h3>${b.pfad ? `<p class="klein">${fmt(b.pfad)}</p>` : ""}`;
    case "text": return `<p class="text">${fmt(b.text)}</p>`;
    case "einstellungen": return `<ul class="liste">${b.zeilen.map((r) => `<li><span class="name">${fmt(r.name)}</span>${r.zusatz ? ` <span class="klein">${fmt(r.zusatz)}</span>` : ""}<p><span class="zeile-wert">${fmt(r.wert)}</span></p><p>${fmt(r.text)}</p></li>`).join("")}</ul>`;
    case "bedienelemente": return `<ul class="liste">${b.zeilen.map((r) => `<li><span class="name">${fmt(r.name)}</span><p>${fmt(r.text)}</p></li>`).join("")}</ul>`;
    case "fallen": return `<div class="hinweisblock"><h3>${fmt(b.titel)}</h3>${punkte(b.punkte)}</div>`;
    case "schritte": return schritte(b.schritte);
    case "liste": return punkte(b.punkte);
    case "rezepte": return b.rezepte.map((r) => `<div class="rezept"><span class="platz">${fmt(r.platz)}</span><h3>${fmt(r.name)}</h3><p class="klein">${fmt(r.von)}</p><dl>${r.werte.map(([a, w]) => `<dt>${fmt(a)}</dt><dd>${fmt(w)}</dd>`).join("")}</dl><p class="klein">${fmt(r.separat)}</p></div>`).join("");
    default: return "";
  }
}

function filmradAnzeige(m) {
  const p = m.filmrad[z.filmrad] || m.filmrad[0];
  return `<div class="filmrad" role="group" aria-label="Positionen des Filmrads">${m.filmrad.map((f, i) => `<button type="button" data-aktion="filmrad" data-i="${i}" aria-pressed="${i === z.filmrad}" aria-label="${esc(f.name)}">${fmt(f.pos)}</button>`).join("")}</div>
    <div aria-live="polite" data-filmrad-text><h3 style="margin-top:12px">${fmt(p.name)}</h3><p>${fmt(p.text)}</p></div>`;
}

function ansichtSetup(m) {
  let h = `<p class="text">${fmt(m.lede)}</p>`;
  if (m.filmrad) h += abschnitt("Filmrad", `<p class="text">${fmt(m.filmrad_intro)}</p>${filmradAnzeige(m)}`);
  h += abschnitt("Kapitel", (m.kapitel || []).map((k) => aufklapper(k.titel, `${k.intro ? `<p class="text">${fmt(k.intro)}</p>` : ""}${k.bloecke.map(block).join("")}`)).join(""));
  if (m.spickzettel) h += pruefliste("Spickzettel", m.spickzettel, m.id, m.spickzettel_intro);
  if (m.stand) h += `<p class="klein" style="margin-top:32px">${fmt(m.stand)}</p>`;
  if (m.quellen) h += abschnitt("Quellen", quellenListe(m.quellen));
  return h;
}

const quellenListe = (q) => `<ul class="liste">${q.map((e) => `<li>${/^https?:\/\//i.test(e.url || "") ? `<a href="${esc(e.url)}" target="_blank" rel="noopener noreferrer">${fmt(e.titel)}</a>` : fmt(e.titel)}</li>`).join("")}</ul>`;

function ansichtModul(id) {
  const m = modulVon(id);
  if (!m) return `${kopf(`<a class="zurueck" href="#/">${SYMBOL.zurueck}Kurs</a>`)}<main><h1>Modul nicht gefunden</h1><p class="text">Dieses Modul gibt es im Kurs nicht (mehr).</p></main>${fuss("kurs")}`;
  const innen = m.typ === "lektion" ? ansichtLektion(m) : m.typ === "dunkelkammer" ? ansichtDunkelkammer(m) : ansichtSetup(m);
  return `${kopf(`<a class="zurueck" href="#/">${SYMBOL.zurueck}Kurs</a>`)}<main>
    <span class="vorzeile">${esc(modulName(m))}${m.wann ? `, ${fmt(m.wann)}` : ""}</span><h1>${fmt(m.titel)}</h1>
    ${m.thema ? `<span class="thema">${fmt(m.thema)}</span>` : ""}${innen}</main>${fuss("kurs")}`;
}

/* ---------- Nachschlagen ---------- */
const N = [
  ["glossar", "Glossar"], ["erste-hilfe", "Erste Hilfe an der Kamera"], ["reise", "Für die Reise"], ["kurs", "Zum Kurs"], ["quellen", "Quellen und Stand"],
];
function ansichtNachschlagen(was) {
  const n = z.kurs.nachschlagen || {}, v = z.kurs.vorspann || {};
  const zur = `<a class="zurueck" href="#/n">${SYMBOL.zurueck}Nachschlagen</a>`;
  if (!was) return `${kopf(`<span class="name">${fmt(z.kurs.titel)}</span>`)}<main><h1>Nachschlagen</h1>
    <ul class="module" style="margin-top:24px">${N.map(([k, t]) => `<li><a href="#/n/${k}"><span class="mitte"><span class="t">${t}</span></span></a></li>`).join("")}</ul></main>${fuss("n")}`;
  let titel = (N.find(([k]) => k === was) || [])[1], h = "";
  if (was === "glossar") h = titelText(n.glossar || []);
  else if (was === "erste-hilfe") h = `<ul class="liste">${(n.erste_hilfe || []).map((e) => `<li><h3>${fmt(e.problem)}</h3><p>${fmt(e.loesung)}</p></li>`).join("")}</ul>`;
  else if (was === "reise") h = `<p class="text">${fmt(n.reise_intro)}</p>${titelText(n.reise || [])}`;
  else if (was === "quellen") h = `${quellenListe(z.kurs.quellen || [])}<p class="klein" style="margin-top:24px">${fmt(z.kurs.stand)}</p>`;
  else if (was === "kurs") {
    const teile = [
      ["Was dieser Kurs ist", v.einleitung && titelText(v.einleitung)],
      ["Kamera halten", v.vorab_halten && punkte(v.vorab_halten)],
      ["Bilder ansehen", v.vorab_ansehen && punkte(v.vorab_ansehen)],
      ["Praxis ab dem ersten Tag", v.vorab_praxis && titelText(v.vorab_praxis)],
      ["Ablauf einer Lektion", v.ablauf && `<ul class="liste">${v.ablauf.map((a) => `<li><h3>${fmt(a.abschnitt)}, ${fmt(a.minuten)} Minuten</h3><p>${fmt(a.text)}</p></li>`).join("")}</ul>`],
      ["Übergabe-Check", v.uebergabe_check && punkte(v.uebergabe_check)],
      ["Drei Wege, eine Lektion zu machen", v.modi && titelText(v.modi)],
      ["Bildbesprechung zu zweit", v.besprechung && `<p class="text">${fmt(v.besprechung_intro)}</p>${schritte(v.besprechung)}<h3 style="margin-top:16px">Hausregeln</h3>${punkte(v.hausregeln || [])}`],
      ["Selbstbesprechung allein", v.selbstbesprechung && `<p class="text">${fmt(v.selbstbesprechung_intro)}</p>${schritte(v.selbstbesprechung)}<h3 style="margin-top:16px">Tipps für allein</h3>${punkte(v.allein_tipps || [])}`],
    ].filter(([, innen]) => innen);
    h = `<div style="margin-top:16px">${teile.map(([t, innen]) => aufklapper(t, innen)).join("")}</div>`;
  } else { titel = "Nicht gefunden"; h = `<p class="text">Diese Seite gibt es nicht.</p>`; }
  return `${kopf(zur)}<main><h1>${esc(titel)}</h1><div style="margin-top:16px">${h}</div></main>${fuss("n")}`;
}

/* ---------- Meine besten drei ---------- */
const KASTEN = ["M5 8 C30 5 70 6 96 7 C97 30 95 70 96 94 C70 96 30 95 6 96 C5 70 6 30 4 6 C10 5 14 5 18 6", "M95 6 C96 30 95 70 97 95 C70 97 30 95 5 96 C4 70 6 30 5 5 C30 4 70 6 97 5 C97 9 96 12 96 16"];
const bildSchluessel = (modulId, platz) => `${z.kurs.courseId}:${modulId}:${platz}`;

const leererPlatz = (modulId, i) => `<button type="button" class="leer" data-aktion="bild-neu" data-modul="${esc(modulId)}" data-platz="${i}" aria-label="Bild ${i + 1} hinzufügen">${SYMBOL.plus}</button>`;

function besteDrei(m) {
  const felder = [0, 1, 2].map((i) => `<div class="platz" data-platz="${i}">${leererPlatz(m.id, i)}</div>`).join("");
  return abschnitt("Meine besten drei", `<div class="dreier" data-dreier="${esc(m.id)}">${felder}</div><p class="gespeichert" role="status" data-bildmeldung></p>`, { text: "0 von 3", attr: " data-bildzahl" });
}

async function dreierFuellen() {
  z.urls.forEach((u) => URL.revokeObjectURL(u)); z.urls = [];
  const box = document.querySelector("[data-dreier]");
  if (!box) return;
  const modulId = box.dataset.dreier;
  let n = 0;
  for (let i = 0; i < 3; i++) {
    const bild = await db.ladeBild(bildSchluessel(modulId, i));
    const platz = box.querySelector(`[data-platz="${i}"]`);
    if (!platz || box !== document.querySelector("[data-dreier]")) return;
    if (!bild) { platz.innerHTML = leererPlatz(modulId, i); continue; }
    n++;
    const url = alsUrl(bild.vorschau, bild.typ); z.urls.push(url);
    platz.innerHTML = `<button type="button" class="voll" data-aktion="bild-zeigen" data-modul="${esc(modulId)}" data-platz="${i}" aria-label="Bild ${i + 1} ansehen, ersetzen oder entfernen"><img src="${url}" alt="Bild ${i + 1} dieser Lektion">
      <svg class="stift kasten" aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="${KASTEN[i % KASTEN.length]}"/></svg></button>`;
  }
  const zahlEl = document.querySelector("[data-bildzahl]"); if (zahlEl) zahlEl.textContent = `${n} von 3`;
}

async function bildHinzufuegen(datei) {
  const ziel = z.bildZiel; z.bildZiel = null;
  if (!ziel || !datei) return;
  const anzeige = document.querySelector("[data-bildmeldung]");
  if (anzeige) anzeige.textContent = "Bild wird verkleinert.";
  let bild;
  try { bild = await verkleinern(datei); }
  catch (e) { if (anzeige) anzeige.textContent = "Dieses Bild kann die App nicht lesen. Nimm ein JPEG aus der Kamera, keine RAW-Datei."; return; }
  try {
    await db.speichereBild(bildSchluessel(ziel.modul, ziel.platz), bild);
    await db.dauerhaftSpeichern();
    speichern(true);
    if (anzeige) anzeige.textContent = `Gespeichert: ${bild.w} × ${bild.h} Bildpunkte, ${Math.round(bild.daten.byteLength / 1024)} KB.`;
  } catch (e) {
    if (anzeige) anzeige.textContent = e && e.name === "QuotaExceededError"
      ? "Der Gerätespeicher ist voll. Das Bild wurde nicht gespeichert."
      : "Das Bild konnte nicht gespeichert werden. Versuche es noch einmal.";
    return;
  }
  if (fenster.open) fenster.close();
  await dreierFuellen();
}

async function bildZeigen(modulId, platz) {
  const bild = await db.ladeBild(bildSchluessel(modulId, platz));
  if (!bild) return;
  const url = alsUrl(bild.daten, bild.typ); z.urls.push(url);
  fenster.className = "bildfenster";
  fenster.innerHTML = `<img src="${url}" alt="Bild ${platz + 1} dieser Lektion, groß">
    <div class="knopfreihe"><button type="button" class="knopf zweit" data-aktion="bild-neu" data-modul="${esc(modulId)}" data-platz="${platz}">Bild ersetzen</button>
    <button type="button" class="knopf zweit" data-aktion="bild-weg" data-modul="${esc(modulId)}" data-platz="${platz}">Bild entfernen</button></div>
    <button type="button" class="knopf" style="margin-top:8px" data-aktion="fenster-zu">Schließen</button>`;
  fenster.showModal();
}

/* ---------- Sicherung ---------- */
function tageSeit(zeit) {
  const t = Math.floor((Date.now() - zeit) / 86400000);
  return t <= 0 ? "heute" : t === 1 ? "gestern" : `vor ${t} Tagen`;
}
function sicherungsStand() {
  if (!z.letzteSicherung) return "Noch keine Sicherung. Deine Einträge liegen nur auf diesem Gerät.";
  const offen = z.stand && (z.stand.geaendert || 0) > z.letzteSicherung;
  return `Letzte Sicherung ${tageSeit(z.letzteSicherung)}.${offen ? " Seitdem gibt es neue Einträge." : ""}`;
}
function sicherungsZeile() {
  const s = z.stand;
  const etwasDa = s && (Object.keys(s.haken).length || Object.keys(s.logbuch).length);
  if (!etwasDa || (z.letzteSicherung && (s.geaendert || 0) <= z.letzteSicherung)) return "";
  return `<p class="klein" style="margin-top:24px">${esc(sicherungsStand())} <button type="button" class="textknopf" data-aktion="menue">Zur Sicherung</button></p>`;
}

function kannTeilen() {
  try { return !!navigator.canShare && navigator.canShare({ files: [new File(["{}"], sicherung.dateiname(), { type: "application/json" })] }); }
  catch (e) { return false; }
}

async function sicherungSpeichern(teilen) {
  let datei;
  try { datei = await sicherung.erstellen(); }
  catch (e) { z.hinweis = "Die Sicherung konnte nicht erstellt werden."; return zeichneMenue(); }
  if (teilen) {
    if (!(navigator.canShare && navigator.canShare({ files: [datei] }))) { z.hinweis = "Teilen geht mit dieser Datei hier nicht. Nimm „Sicherung speichern“."; return zeichneMenue(); }
    try { await navigator.share({ files: [datei], title: datei.name }); }
    catch (e) { return; }
  } else {
    const url = URL.createObjectURL(datei);
    const a = Object.assign(document.createElement("a"), { href: url, download: datei.name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  z.letzteSicherung = Date.now();
  await db.speichereMeta("letzteSicherung", z.letzteSicherung);
  z.hinweis = `Sicherung erstellt: ${datei.name} (${(datei.size / 1048576).toFixed(1).replace(".", ",")} MB). Prüfe, dass sie im Ordner Downloads liegt, und kopiere sie an einen zweiten Ort.`;
  zeichneMenue();
}

async function sicherungPruefen(inhalt) {
  try { sicherung.pruefen(inhalt, pruefePaket); }
  catch (e) { return meldung(e.message); }
  const neu = sicherung.zaehle(inhalt.stand, inhalt.bilder.length), alt = sicherung.zaehle(await db.staende(), await db.zahlBilder());
  z.wartend = inhalt;
  if (menue.open) menue.close();
  fenster.className = "";
  fenster.innerHTML = `<h2>Sicherung einspielen</h2>
    <p class="text">Die Sicherung vom ${esc(new Date(inhalt.erstellt).toLocaleDateString("de-DE"))} ersetzt alles, was auf diesem Gerät liegt.</p>
    <ul class="liste" style="margin-top:12px">
      <li><span class="name">In der Sicherung</span><p>${inhalt.kurse.map((k) => fmt(k.titel)).join(", ") || "kein Kurs"}: ${neu.haken} Haken, ${neu.notizen} Logbuch-Einträge, ${neu.bilder} Bilder</p></li>
      <li><span class="name">Auf diesem Gerät, wird ersetzt</span><p>${alt.haken} Haken, ${alt.notizen} Logbuch-Einträge, ${alt.bilder} Bilder</p></li></ul>
    <div class="knopfreihe"><button type="button" class="knopf zweit" data-aktion="fenster-zu">Abbrechen</button><button type="button" class="knopf" data-aktion="sicherung-ja">Ersetzen</button></div>`;
  fenster.showModal();
}

async function sicherungEinspielen() {
  const inhalt = z.wartend; z.wartend = null;
  if (!inhalt) return;
  try { await sicherung.einspielen(inhalt); }
  catch (e) {
    fenster.close();
    z.kurse = await db.alleKurse().catch(() => z.kurse);
    await kursWaehlen(z.kurs && z.kurs.courseId).catch(() => {});
    return meldung("Einspielen fehlgeschlagen. Auf dem Gerät ist nichts verändert.");
  }
  fenster.close();
  z.kurse = await db.alleKurse();
  z.letzteSicherung = inhalt.erstellt;
  await kursWaehlen(await db.ladeMeta("aktiv"));
  z.hinweis = "Sicherung eingespielt.";
  if (location.hash && location.hash !== "#/") location.hash = "#/"; else zeichne();
}

/* ---------- Menue ---------- */
function zeichneMenue() {
  const t = z.thema;
  const wahl = [["system", "System"], ["hell", "Hell"], ["dunkel", "Dunkel"]].map(([w, n]) => `<button type="button" data-aktion="thema" data-wert="${w}" aria-pressed="${t === w}">${n}</button>`).join("");
  const kurse = z.kurse.length > 1 ? `<ul class="liste">${z.kurse.map((k) => `<li><button type="button" class="textknopf" data-aktion="kurs" data-id="${esc(k.courseId)}"${k === z.kurs ? ' aria-current="true"' : ""}>${fmt(k.titel)}${k === z.kurs ? " (geöffnet)" : ""}</button></li>`).join("")}</ul>` : "";
  const h = hinweisZeile();
  menue.innerHTML = `<h2 id="menue-titel">Menü</h2>${h}
    <div class="gruppe"><span class="klein">Thema</span><div class="wahl" role="group" aria-label="Thema">${wahl}</div></div>
    <div class="gruppe"><span class="klein">Kurse</span>
      ${z.kurs ? `<p>${fmt(z.kurs.titel)}, Stand ${esc(z.kurs.contentVersion || "unbekannt")}</p>` : `<p>Noch kein Kurs importiert.</p>`}${kurse}
      <button type="button" class="knopf zweit" style="margin-top:12px" data-aktion="import">Kurs importieren oder aktualisieren</button></div>
    <div class="gruppe"><span class="klein">Sicherung</span><p>${esc(sicherungsStand())}</p>
      <button type="button" class="knopf zweit" style="margin-top:12px" data-aktion="sichern"${z.kurs ? "" : " disabled"}>Sicherung speichern</button>
      ${kannTeilen() ? `<button type="button" class="knopf zweit" style="margin-top:8px" data-aktion="teilen"${z.kurs ? "" : " disabled"}>Sicherung teilen</button>` : ""}
      <button type="button" class="knopf zweit" style="margin-top:8px" data-aktion="import">Sicherung einspielen</button></div>
    <div class="gruppe"><span class="klein">App</span>
      <p>${z.appVersion ? `Version ${esc(z.appVersion)}, läuft auch ohne Netz.` : "Noch nicht für die Nutzung ohne Netz eingerichtet."}</p>
      ${z.geschuetzt === null ? "" : `<p class="klein">${z.geschuetzt ? "Der Browser schützt die Daten vor automatischem Löschen." : "Der Browser kann die Daten bei Platzmangel löschen. Installiere die App auf dem Startbildschirm und sichere regelmäßig."}</p>`}</div>
    <div class="gruppe"><button type="button" class="knopf" data-aktion="menue-zu">Schließen</button></div>`;
}

async function menueOeffnen() {
  try {
    const namen = "caches" in window ? await caches.keys() : [];
    const treffer = namen.filter((n) => n.startsWith("fotokurs-")).sort().pop();
    z.appVersion = treffer && navigator.serviceWorker && navigator.serviceWorker.controller ? treffer.replace("fotokurs-", "") : "";
    z.geschuetzt = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : null;
  } catch (e) { /* Angaben bleiben leer */ }
  zeichneMenue();
  if (!menue.open) menue.showModal();
}

function setzeThema(t) {
  z.thema = t;
  if (t === "hell" || t === "dunkel") document.documentElement.setAttribute("data-thema", t);
  else document.documentElement.removeAttribute("data-thema");
  try { localStorage.setItem("fotokurs-thema", t); } catch (e) { /* ohne localStorage gilt die Systemeinstellung */ }
  db.speichereMeta("thema", t).catch(() => {});
}

/* ---------- Zeichnen und Navigation ---------- */
function route() {
  const teile = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map((t) => { try { return decodeURIComponent(t); } catch (e) { return t; } });
  return { seite: teile[0] || "start", a: teile[1], b: teile[2] };
}

function zeichne(haltePosition) {
  const r = route();
  const y = window.scrollY;
  document.body.dataset.ansicht = z.ansicht;
  try {
    if (!z.kurs) app.innerHTML = ansichtLeer();
    else if (r.seite === "m") app.innerHTML = ansichtModul(r.a);
    else if (r.seite === "n") app.innerHTML = ansichtNachschlagen(r.a);
    else app.innerHTML = ansichtStart();
  } catch (e) {
    app.innerHTML = `${kopf(`<a class="zurueck" href="#/">${SYMBOL.zurueck}Kurs</a>`)}<main><h1>Diese Seite lässt sich nicht anzeigen</h1><p class="text">Im Kurspaket fehlt an dieser Stelle etwas. Deine Einträge sind nicht betroffen. Importiere das Kurspaket erneut oder nimm eine neuere Fassung.</p></main>${fuss("kurs")}`;
  }
  document.title = z.kurs ? `${z.kurs.titel}` : "Fotokurs";
  dreierFuellen();
  wachHalten(!!z.kurs && r.seite === "m" && z.ansicht === "unterwegs");
  if (haltePosition) { radZeigen(); return window.scrollTo(0, y); }
  const ziel = r.seite === "m" && r.b ? document.getElementById(r.b) : null;
  if (ziel) { const d = ziel.closest("details"); if (d) d.open = true; ziel.scrollIntoView({ block: "center" }); }
  else window.scrollTo(0, 0);
  const h1 = app.querySelector("h1");
  if (h1) { h1.tabIndex = -1; h1.focus({ preventScroll: true }); }
  radZeigen();
}

// Gewaehlte Filmrad-Position in die Mitte des Streifens schieben.
function radZeigen() {
  const k = document.querySelector('.filmrad [aria-pressed="true"]');
  if (k) k.parentElement.scrollLeft = k.offsetLeft - k.parentElement.offsetLeft - (k.parentElement.clientWidth - k.offsetWidth) / 2;
}

function aktualisiereZaehler() {
  document.querySelectorAll("[data-zaehler]").forEach((e) => { const m = modulVon(e.dataset.zaehler); if (m) { const c = zahl(m); e.textContent = `${c.fertig} von ${c.alle} erledigt`; } });
  document.querySelectorAll("[data-zaehler-liste]").forEach((e) => {
    const knoepfe = e.closest(".abschnitt").querySelectorAll(".bildfeld");
    e.textContent = `${[...knoepfe].filter((k) => k.getAttribute("aria-pressed") === "true").length} von ${knoepfe.length}`;
  });
}

function hakenUmschalten(knopf) {
  const id = knopf.dataset.id, name = knopf.dataset.name;
  const an = !istErledigt(id);
  if (an) z.stand.haken[id] = Date.now(); else delete z.stand.haken[id];
  speichern(true);
  knopf.setAttribute("aria-pressed", String(an));
  knopf.setAttribute("aria-label", an ? `${name}: erledigt. Antippen nimmt die Markierung zurück.` : `${name}: als erledigt markieren`);
  const alt = knopf.querySelector(".stift"); if (alt) alt.remove();
  if (an) knopf.insertAdjacentHTML("beforeend", kreis(id, true));
  aktualisiereZaehler();
}

app.addEventListener("click", (e) => {
  const el = e.target.closest("[data-aktion]");
  if (!el) return;
  const a = el.dataset.aktion;
  if (a === "haken") hakenUmschalten(el);
  else if (a === "menue") menueOeffnen();
  else if (a === "import") dateiwahl.click();
  else if (a === "ansicht") { sichernFallsOffen(); z.ansicht = el.dataset.wert; db.speichereMeta("ansicht", z.ansicht).catch(() => {}); zeichne(true); const k = app.querySelector('[data-aktion="ansicht"][aria-pressed="true"]'); if (k) k.focus({ preventScroll: true }); }
  else if (a === "rb-gewusst") { z.stand.rueckblick[el.dataset.id] = "gewusst"; speichern(true); zeichne(true); }
  else if (a === "rb-spaeter") { z.rbSpaeter[el.dataset.modul] = true; zeichne(true); }
  else if (a === "rb-zeigen") { delete z.rbSpaeter[el.dataset.modul]; zeichne(true); }
  else if (a === "rb-neu") { for (const f of modulVon(el.dataset.modul).rueckblick) delete z.stand.rueckblick[f.id]; speichern(true); zeichne(true); }
  else if (a === "rb-nachlesen") { z.ansicht = "lesen"; }
  else if (a === "bild-neu") { z.bildZiel = { modul: el.dataset.modul, platz: Number(el.dataset.platz) }; bildwahl.click(); }
  else if (a === "bild-zeigen") bildZeigen(el.dataset.modul, Number(el.dataset.platz));
  else if (a === "filmrad") {
    z.filmrad = Number(el.dataset.i);
    const m = modulVon(route().a), p = m.filmrad[z.filmrad];
    el.parentElement.querySelectorAll("button").forEach((b, i) => b.setAttribute("aria-pressed", String(i === z.filmrad)));
    document.querySelector("[data-filmrad-text]").innerHTML = `<h3 style="margin-top:12px">${fmt(p.name)}</h3><p>${fmt(p.text)}</p>`;
  }
});

menue.addEventListener("click", async (e) => {
  if (aufHintergrund(e, menue)) return menue.close();
  const el = e.target.closest("[data-aktion]");
  if (!el) return;
  const a = el.dataset.aktion;
  if (a === "thema") { setzeThema(el.dataset.wert); zeichneMenue(); }
  else if (a === "import") dateiwahl.click();
  else if (a === "menue-zu") menue.close();
  else if (a === "sichern") await sicherungSpeichern(false);
  else if (a === "teilen") await sicherungSpeichern(true);
  else if (a === "kurs") { await kursWaehlen(el.dataset.id); menue.close(); if (location.hash && location.hash !== "#/") location.hash = "#/"; else zeichne(); }
});

function aufHintergrund(e, dialog) {
  if (e.target !== dialog) return false;
  const r = dialog.getBoundingClientRect();
  return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
}
fenster.addEventListener("close", () => { z.wartend = null; });

fenster.addEventListener("click", async (e) => {
  if (aufHintergrund(e, fenster)) return fenster.close();
  const el = e.target.closest("[data-aktion]");
  if (!el) return;
  const a = el.dataset.aktion;
  if (a === "fenster-zu") { z.wartend = null; fenster.close(); }
  else if (a === "sicherung-ja") await sicherungEinspielen();
  else if (a === "bild-neu") { z.bildZiel = { modul: el.dataset.modul, platz: Number(el.dataset.platz) }; bildwahl.click(); }
  else if (a === "bild-weg") {
    if (el.dataset.sicher !== "ja") { el.dataset.sicher = "ja"; el.textContent = "Wirklich entfernen"; return; }
    await db.loescheBild(bildSchluessel(el.dataset.modul, Number(el.dataset.platz)));
    speichern(true); fenster.close(); await dreierFuellen();
  }
});

bildwahl.addEventListener("change", async () => {
  const datei = bildwahl.files[0];
  bildwahl.value = "";
  await bildHinzufuegen(datei);
});

dateiwahl.addEventListener("change", async () => {
  const datei = dateiwahl.files[0];
  dateiwahl.value = "";
  if (datei) await importieren(datei);
});

let tippTimer = null;
app.addEventListener("input", (e) => {
  const el = e.target;
  if (el.dataset.log) {
    const w = z.stand.logbuch[el.dataset.log] || (z.stand.logbuch[el.dataset.log] = ["", "", ""]);
    w[Number(el.dataset.i)] = el.value;
  } else if (el.dataset.eingabe) z.stand.eingaben[el.dataset.eingabe] = el.value;
  else return;
  speichern();
  const anzeige = el.closest(".abschnitt, main").querySelector("[data-gespeichert]");
  clearTimeout(tippTimer);
  tippTimer = setTimeout(() => { if (anzeige) anzeige.textContent = "Gespeichert."; }, 600);
});
// Beim Verlassen der Seite offene Eingaben sofort sichern.
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") sichernFallsOffen(); else standNeuLaden(); });
window.addEventListener("pagehide", () => { sichernFallsOffen(); });
app.addEventListener("change", (e) => { if (e.target.dataset && (e.target.dataset.log || e.target.dataset.eingabe)) sichernFallsOffen(); });
window.addEventListener("hashchange", () => zeichne());

// Unterwegs bleibt der Bildschirm an, solange eine Lektion offen ist (wo der Browser das kann).
async function wachHalten(an) {
  try {
    if (an && !z.wach && "wakeLock" in navigator && document.visibilityState === "visible") {
      z.wach = await navigator.wakeLock.request("screen");
      z.wach.addEventListener("release", () => { z.wach = null; });
    } else if (!an && z.wach) { await z.wach.release(); z.wach = null; }
  } catch (e) { z.wach = null; }
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") { const r = route(); wachHalten(!!z.kurs && r.seite === "m" && z.ansicht === "unterwegs"); }
});

/* ---------- Offline und Updates ---------- */
const updateLeiste = document.getElementById("update");
function zeigeUpdate() {
  updateLeiste.innerHTML = `<span>Eine neue Version der App ist bereit.</span><button type="button" class="knopf" data-aktion="neu-starten">Neu starten</button>`;
  updateLeiste.hidden = false;
}
updateLeiste.addEventListener("click", async (e) => {
  if (!e.target.closest("[data-aktion=neu-starten]") || !z.neueVersion) return;
  await sichernFallsOffen();
  z.neustart = true;
  z.neueVersion.postMessage("neu-starten");
});
async function offlineEinrichten() {
  if (!("serviceWorker" in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.register("sw.js");
    // Nur melden, wenn schon eine aeltere Version laeuft. Beim ersten Besuch gibt es nichts zu aktualisieren.
    const melde = (w) => { if (w && navigator.serviceWorker.controller) { z.neueVersion = w; zeigeUpdate(); } };
    melde(reg.waiting);
    reg.addEventListener("updatefound", () => {
      const w = reg.installing;
      if (w) w.addEventListener("statechange", () => { if (w.state === "installed") melde(w); });
    });
    // Lief schon eine Version und uebernimmt jetzt eine neue (auch von einem anderen Fenster ausgeloest): neu laden.
    const liefSchon = !!navigator.serviceWorker.controller;
    let laedtNeu = false;
    navigator.serviceWorker.addEventListener("controllerchange", async () => {
      if (laedtNeu || !(z.neustart || liefSchon)) return;
      laedtNeu = true; await sichernFallsOffen(); location.reload();
    });
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
  } catch (e) { /* ohne Service Worker laeuft die App nur mit Netz */ }
}

async function start() {
  try {
    z.kurse = await db.alleKurse();
    z.thema = (await db.ladeMeta("thema")) || "system";
    z.ansicht = (await db.ladeMeta("ansicht")) || "lesen";
    z.letzteSicherung = (await db.ladeMeta("letzteSicherung")) || 0;
    setzeThema(z.thema);
    await kursWaehlen(await db.ladeMeta("aktiv"));
  } catch (e) {
    app.innerHTML = `<main><h1>Speicher nicht verfügbar</h1><p class="text">Die App kann auf diesem Gerät keine Daten ablegen. Im privaten Modus des Browsers ist das oft gesperrt. Öffne die App in einem normalen Fenster.</p></main>`;
    return;
  }
  zeichne();
  offlineEinrichten();
}
start();
