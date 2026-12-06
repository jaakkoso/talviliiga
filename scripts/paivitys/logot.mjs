/* Vastustajien logokirjasto (Jaakko 6.12.2026: vastustajien logot näkyviin, kirjasto karttuu itsestään).
   Lähde: Palloliiton tulospalvelun seuralista (getClubs) ja ottelulistat (getMatches/getGroup), jotka selain hakee
   joka tapauksessa Palloliiton sivuja avatessaan. Logot tallennetaan sivustolle (assets/logot/<seura-id>.png),
   jotta katselijan selain ei hae mitään ulkopuoliselta palvelimelta.
   Kirjasto: assets/logot/logot.json  { nimet: { "Sepsi-78": "3114", "Joku": null }, seurat: { "3114": "Jalkapalloseura Sepsi -78" } }
   - nimi → seura-id; null = ei logoa (tai käsin estetty). Kerran ratkaistua nimeä ei ratkaista uudelleen, joten käsin
     korjattu rivi pysyy. Sivut lukevat generoidun tiedoston assets/logot/logot.js (window.P15_LOGOT). */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export const avain = s => String(s || '').toLowerCase().replace(/[^a-z0-9åäö]/g, '');
const oma = n => /^SJK/i.test(String(n || ''));

// Kaikki vastustajien nimet datatiedostoista (ottelujen home/away ja taulukkorivien team)
export function vastustajat(datat) {
  const nimet = new Set();
  const kay = x => {
    if (Array.isArray(x)) x.forEach(kay);
    else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) {
      if (['home', 'away', 'team'].includes(k) && typeof v === 'string') { if (v.trim() && !oma(v)) nimet.add(v.trim()); }
      else kay(v);
    }
  };
  datat.forEach(kay);
  return nimet;
}

// Seurahakemisto: nimi, lyhenne ja urheilunimi avaimiksi. Arkistoidut ja logottomat pois.
export function seuraIndeksi(seurat) {
  const ix = new Map();
  for (const c of seurat) {
    if (c.archived === '1' || !c.crest) continue;
    for (const n of new Set([avain(c.name), avain(c.abbrevation), avain(c.club_sport_id)])) {
      if (n) (ix.get(n) || ix.set(n, []).get(n)).push(c);
    }
  }
  return ix;
}

// Useasta osumasta valitaan: sama alue kuin SJK:lla, sitten seura jolla on 10–12-vuotiaiden poikajoukkueita
function valitse(ehdokkaat, alue) {
  let c = [...new Map(ehdokkaat.map(x => [x.club_id, x])).values()];
  if (c.length > 1 && alue) { const s = c.filter(x => x.region === alue); if (s.length) c = s; }
  if (c.length > 1) { const s = c.filter(x => (x.team_age_groups || []).some(g => g.gender === 'boys' && +g.age_group >= 10 && +g.age_group <= 12)); if (s.length) c = s; }
  return c[0] || null;
}

/* Nimi → seura. 1) Palloliiton otteluista tuttu joukkueen nimi, 2) nimen alku ennen "/":tä sana kerrallaan lyhentäen
   seuran nimeen tai lyhenteeseen ("WFA 2016 YJ3" → WFA), 3) yksittäinen vähintään 4-merkkinen sana, joka esiintyy
   täsmälleen yhden seuran nimessä ("Kanuunat" → Kauhavan Kanuunat). */
export function ratkaise(nimi, { joukkueet = new Map(), ix, seurat = [], alue } = {}) {
  const j = joukkueet.get(avain(nimi));
  if (j) return j;
  const w = nimi.split('/')[0].trim().split(/\s+/);
  for (let i = w.length; i > 0; i--) { const c = ix.get(avain(w.slice(0, i).join(' '))); if (c) return valitse(c, alue)?.club_id || null; }
  if (w.length === 1 && avain(w[0]).length >= 4) {
    const re = new RegExp(`(^|[^a-zåäö])${w[0].toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-zåäö]|$)`);
    const c = seurat.filter(x => x.crest && x.archived !== '1' && re.test(String(x.name).toLowerCase()));
    if (c.length === 1) return c[0].club_id;
  }
  return null;
}

// Selain-sivun vastauksista talteen seuralista ja joukkueiden nimet (kutsu kerran sivua avatessa)
export function kuuntele(sivu) {
  const k = { seurat: [], joukkueet: new Map() };
  sivu?.on('response', async r => {
    const u = r.url();
    if (!/torneopal\.net\/taso\/rest\/(getClubs|getMatches|getGroup)/.test(u)) return;
    try {
      const d = await r.json();
      if (Array.isArray(d.clubs) && d.clubs.length > k.seurat.length) k.seurat = d.clubs;
      for (const m of d.matches || []) for (const p of ['A', 'B']) if (m[`team_${p}_name`] && m[`club_${p}_id`] && m[`club_${p}_crest`]) k.joukkueet.set(avain(m[`team_${p}_name`]), m[`club_${p}_id`]);
      for (const t of d.group?.teams || []) if (t.team_name && t.club_id && t.crest) k.joukkueet.set(avain(t.team_name), t.club_id);
    } catch { }
  });
  return k;
}

export async function paivitaLogot(juuri, k, varoita = console.warn) {
  if (!k.seurat.length) { console.log('Logot: seuralistaa ei saatu, ohitetaan.'); return; }
  const kansio = path.join(juuri, 'assets/logot'), jsonP = path.join(kansio, 'logot.json');
  fs.mkdirSync(kansio, { recursive: true });
  let kirjasto = { nimet: {}, seurat: {} };
  try { kirjasto = JSON.parse(fs.readFileSync(jsonP, 'utf8')); } catch { }
  const datat = ['piirisarja/data.json', 'piirisarja/ottelut.json', 'eerikkila/data.json', 'turnaukset/data.json']
    .map(p => { try { return JSON.parse(fs.readFileSync(path.join(juuri, p), 'utf8')); } catch { return null; } }).filter(Boolean);
  const ix = seuraIndeksi(k.seurat), byId = new Map(k.seurat.map(c => [c.club_id, c]));
  const alue = k.seurat.find(c => /^SJK/.test(c.abbrevation || '') || /Seinäjoen Jalkapallokerho/i.test(c.name))?.region;
  let uusia = 0;
  for (const n of vastustajat(datat)) {
    if (n in kirjasto.nimet) continue;
    kirjasto.nimet[n] = ratkaise(n, { joukkueet: k.joukkueet, ix, seurat: k.seurat, alue });
    uusia++;
  }
  // Puuttuvat kuvat ladataan (pienennetään 96 px:iin, jos sips on käytettävissä)
  for (const id of new Set(Object.values(kirjasto.nimet).filter(Boolean))) {
    const c = byId.get(id), tiedosto = path.join(kansio, `${id}.png`);
    if (c) kirjasto.seurat[id] = c.name;
    if (fs.existsSync(tiedosto) || !c?.crest) continue;
    try {
      const r = await fetch(c.crest_dark_bg || c.crest);
      const b = Buffer.from(await r.arrayBuffer());
      if (!r.ok || !/^image\/png/.test(r.headers.get('content-type') || '') || b.length < 200 || b.length > 500000) throw new Error(`HTTP ${r.status}, ${b.length} t`);
      fs.writeFileSync(tiedosto, b);
      try { execFileSync('sips', ['-Z', '96', tiedosto], { stdio: 'ignore' }); } catch { }
      console.log('Logo ladattu:', c.name);
    } catch (e) { varoita(`Logon lataus epäonnistui (${c.name}): ${e.message}`); }
  }
  const jarj = o => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b, 'fi')));
  kirjasto = { _ohje: kirjasto._ohje || 'Vastustajan nimi → Palloliiton seura-id (logo assets/logot/<id>.png). null = ei logoa. Väärän logon voi korjata käsin: vaihda id tai laita null.', nimet: jarj(kirjasto.nimet), seurat: jarj(kirjasto.seurat) };
  const uusiJson = JSON.stringify(kirjasto, null, 1) + '\n';
  if (!fs.existsSync(jsonP) || fs.readFileSync(jsonP, 'utf8') !== uusiJson) fs.writeFileSync(jsonP, uusiJson);
  // Sivujen käyttämä kartta: vain nimet, joilla on logo tiedostona
  const kartta = Object.fromEntries(Object.entries(kirjasto.nimet).filter(([, id]) => id && fs.existsSync(path.join(kansio, `${id}.png`))).map(([n, id]) => [n, id]));
  const js = `/* Generoitu (scripts/paivitys/logot.mjs): vastustajan nimi → logo assets/logot/<id>.png */\nwindow.P15_LOGOT=${JSON.stringify(kartta)};\n`;
  const jsP = path.join(kansio, 'logot.js');
  if (!fs.existsSync(jsP) || fs.readFileSync(jsP, 'utf8') !== js) { fs.writeFileSync(jsP, js); console.log(`Logot päivitetty: ${Object.keys(kartta).length} nimeä, uusia ratkaistu ${uusia}.`); }
}
