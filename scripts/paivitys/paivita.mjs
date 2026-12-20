/* Hakee tulokset ja sarjataulukot lähteistä (config/lahteet.json) ja päivittää datatiedostot.
   Ajetaan GitHub Actionsissa. Sivut avataan oikeassa selaimessa (Playwright), joten palvelujen omat suojaukset toimivat kuten tavallisella käyttäjällä.
   Jos jokin lähde epäonnistuu, sen vanha data säilyy ennallaan. */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { palloliittoOttelut, taulukko, torneopalNimike, torneopalOttelu, turvallinen, ottelusivu, csv, omaTurnaus, asetusPaiva, fudisTurnaus, fudisLohkot, veoOsuma, vastustajanKanavat, veoVastustajalta, kategorianOttelut, vpsTurnaus } from './jasennys.mjs';
import { kuuntele as logoKuuntele, paivitaLogot } from './logot.mjs';

const JUURI = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const lue = p => JSON.parse(fs.readFileSync(path.join(JUURI, p), 'utf8'));
// Kirjoitetaan vain, jos sisältö oikeasti muuttui (päivityspäivämäärä ei yksin riitä muutokseksi)
const kirjoita = (p, d) => {
  const ilman = o => JSON.stringify({ ...o, updated: undefined });
  try { if (ilman(lue(p)) === ilman(d)) return; } catch { }
  fs.writeFileSync(path.join(JUURI, p), JSON.stringify(d, null, 1) + '\n');
  console.log('Päivitetty:', p);
};
const cfg = lue('config/lahteet.json');
// PAIVITA=palloliitto (kotikone), turnaukset (GitHub) tai kaikki
const MITA = process.env.PAIVITA || 'kaikki';
const tanaan = new Date().toISOString().slice(0, 10);
const varoitukset = [];
const tila = { piirisarjat: {}, huuhkajaliiga: {}, turnaukset: {} };
const varoita = msg => { varoitukset.push(msg); console.warn('VAROITUS:', msg); };

// Kotikoneella käytetään koneen omaa Chromea (SELAIN=chrome), jos se on asennettu
// Veo-tarkistus ei tarvitse selainta
const selain = MITA === 'veo' ? null : await chromium.launch(process.env.SELAIN ? { channel: process.env.SELAIN } : {});
// Englanninkielinen käyttöliittymä: ottelulistan tunniste on silloin "MATCH DETAILS" (sama kuin testatessa)
const sivu = selain && await selain.newPage({ locale: 'en-US', viewport: { width: 1300, height: 1000 },
  ...(process.env.SELAIN ? {} : { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36' }) });
sivu?.setDefaultTimeout(30000);
// Vastustajien logot: Palloliiton sivujen seuralista ja joukkueiden nimet talteen (scripts/paivitys/logot.mjs)
const logoKeruu = logoKuuntele(sivu);

/* ---------- Palloliiton tulospalvelu ---------- */
// Palloliiton sivun taustakutsut (JSON) talteen: luotettavampi lähde kuin sivun teksti
const restVastaukset = [];
sivu?.on('response', async r => {
  const u = r.url();
  if (!/torneopal\.net\/taso\/rest\//.test(u)) return;
  try { const t = await r.text(); restVastaukset.push({ url: u.replace(/hash=[^&]+/, 'hash=…'), status: r.status(), koko: t.length, alku: t.slice(0, 300) }); } catch { }
});
let viimeisinOttelu = null;
sivu?.on('response', async r => { if (/torneopal\.net\/taso\/rest\/getMatch/.test(r.url())) { try { viimeisinOttelu = await r.json(); } catch { } } });
async function palloliittoTeksti(url, odota) {
  restVastaukset.length = 0;
  await sivu.goto(url, { waitUntil: 'domcontentloaded' });
  try { await sivu.waitForFunction(t => (document.querySelector('main')?.innerText || '').includes(t), odota, { timeout: 20000 }); }
  catch { /* ei otteluita tai hidas sivu: palautetaan mitä on */ }
  await sivu.waitForTimeout(800);
  return (await sivu.evaluate(() => document.querySelector('main')?.innerText || '')).split('\n');
}
const diagnoosi = {};
async function palloliittoJoukkue(id) {
  const raaka = await palloliittoTeksti(`https://tulospalvelu.palloliitto.fi/team/${id}/results`, 'MATCH DETAILS');
  const tulokset = palloliittoOttelut(raaka, cfg.kausi);
  // Otteluiden tunnisteet (ottelutietoja varten): jokaisen ottelukortin linkki ja kortin teksti
  const kortit = await sivu.evaluate(() => [...document.querySelectorAll('main a[href*="/match/"]')].map(a => {
    let c = a; while (c.parentElement && !/\d+–\d+/.test(c.innerText)) c = c.parentElement;
    return { id: (a.getAttribute('href').match(/match\/(\d+)/) || [])[1], L: c.innerText.split('\n').map(s => s.trim()).filter(Boolean) };
  }));
  const kaytetty = new Set();
  for (const m of tulokset) {
    const k = kortit.find(k => k.id && !kaytetty.has(k.id) && k.L.includes(m.home) && k.L.includes(m.away));
    if (k) { m.pid = k.id; kaytetty.add(k.id); }
  }
  if (!tulokset.length) diagnoosi[id] = {
    url: sivu.url(), otsikko: await sivu.title(),
    main: await sivu.evaluate(() => !!document.querySelector('main')),
    teksti: (await sivu.evaluate(() => document.body ? document.body.innerText : '')).replace(/\s+/g, ' ').slice(0, 500),
    rest: restVastaukset.slice(0, 8)
  };
  const tulevat = palloliittoOttelut(await palloliittoTeksti(`https://tulospalvelu.palloliitto.fi/team/${id}/fixture`, 'MATCH DETAILS'), cfg.kausi).filter(m => !m.score);
  return [...tulokset, ...tulevat];
}
async function palloliittoTaulukko(url) {
  await sivu.goto(url, { waitUntil: 'domcontentloaded' });
  try { await sivu.waitForSelector('main table tr td', { timeout: 20000 }); } catch { return null; }
  await sivu.waitForTimeout(800);
  const { otsikot, rivit } = await sivu.evaluate(() => {
    const t = document.querySelector('main table');
    return { otsikot: [...t.querySelector('tr').children].map(c => c.innerText.trim()), rivit: [...t.querySelectorAll('tr')].slice(1).map(r => [...r.children].map(c => c.innerText.trim().replace(/\s+/g, ' '))) };
  });
  return taulukko(otsikot, rivit);
}

async function paivitaPiirisarjat() {
  const d = lue('piirisarja/data.json');
  for (const j of cfg.piirisarjat) {
    const t = d.teams.find(x => x.id === j.id) || (d.teams.push({ id: j.id, name: j.nimi, level: j.taso, taso: `https://tulospalvelu.palloliitto.fi/team/${j.id}/results`, matches: [], tables: [] }), d.teams.at(-1));
    t.name = j.nimi; t.level = j.taso;
    try {
      const kaikki = await palloliittoJoukkue(j.id);
      const sarja = kaikki.filter(m => !/HUUHKAJALIIGA/i.test(m.series));
      // Säilytetään ottelutietojen linkitys (pid) vanhoista otteluista
      for (const m of sarja) { const v = t.matches.find(x => x.date === m.date && x.home === m.home && x.away === m.away); if (v && v.pid) m.pid = v.pid; }
      // Uuden kauden karsintaottelut näytetään karsinnan omassa osiossa (d.karsinta), ei arkistossa
      if (cfg.karsinta) { const vanhat = new Set(t.matches.map(x => x.date + x.home + x.away)); for (let i = sarja.length - 1; i >= 0; i--) { const m = sarja[i]; if (/karsinta/i.test(m.series) && m.date >= cfg.karsinta.alku && !vanhat.has(m.date + m.home + m.away)) sarja.splice(i, 1); } }
      if (turvallinen(t.matches, sarja)) t.matches = sarja; else varoita(`${j.nimi}: haku palautti vähemmän pelattuja otteluita kuin ennen, vanhat säilytetty`);
      t._hh = kaikki.filter(m => /HUUHKAJALIIGA/i.test(m.series));
      tila.piirisarjat[j.nimi] = { ottelut: kaikki.length, pelatut: kaikki.filter(m => m.score).length };
    } catch (e) { varoita(`${j.nimi}: ${e.message}`); }
    const uudet = [];
    for (const tb of j.taulukot || []) {
      try { const rows = await palloliittoTaulukko(tb.url); const vanha = (t.tables || []).find(x => x.url === tb.url); uudet.push(rows ? { name: tb.nimi, url: tb.url, rows } : vanha || { name: tb.nimi, url: tb.url, rows: [] }); }
      catch (e) { varoita(`${tb.nimi}: ${e.message}`); const vanha = (t.tables || []).find(x => x.url === tb.url); if (vanha) uudet.push(vanha); }
    }
    t.tables = uudet;
    if (tila.piirisarjat[j.nimi]) tila.piirisarjat[j.nimi].taulukot = uudet.filter(x => x.rows && x.rows.length).length;
  }
  if (cfg.karsinta) await paivitaKarsinta(d);
  const hh = Object.fromEntries(d.teams.map(t => [t.name, t._hh || []]));
  d.teams.forEach(t => delete t._hh);
  d.updated = tanaan;
  kirjoita('piirisarja/data.json', d);
  return hh;
}

/* Karsinta: lohkotaulukot ja kaikki lohkon ottelut kategorian ottelu- ja tulossivuilta.
   Sopimattomat ottelut (vain pelaamisväli) näytetään valmiiksi; päivä, aika ja tulos päivittyvät kun ne julkaistaan. */
async function paivitaKarsinta(d) {
  const k = cfg.karsinta, vanha = d.karsinta || {};
  const kaikki = [];
  for (const osa of ['results', 'fixture']) {
    try { kaikki.push(...kategorianOttelut(await palloliittoTeksti(k.kategoria + osa, 'MATCH DETAILS'), k.alkuvuosi)); }
    catch (e) { varoita(`Karsinta ${osa}: ${e.message}`); }
  }
  const groups = [];
  for (const l of k.lohkot) {
    const url = k.kategoria + `group/${l.ryhma}/`, ennen = (vanha.groups || []).find(g => g.url === url) || {};
    let rows = ennen.rows || [];
    try { const r = await palloliittoTaulukko(url); if (r && r.length) rows = r; } catch (e) { varoita(`Karsinta ${l.nimi}: ${e.message}`); }
    const jj = new Set(rows.map(r => r.team));
    const pari = m => [m.home, m.away].sort().join('|');
    const uudet = new Map();
    // Pelattu (tulossivu) ohittaa ohjelman; samaa paria ei toisteta (yksinkertainen sarja)
    for (const m of kaikki) {
      if (!jj.has(m.home) || !jj.has(m.away)) continue;
      const v = uudet.get(pari(m));
      if (!v || (m.score && !v.score) || (m.date && !v.date && !v.score)) uudet.set(pari(m), { date: m.date, time: m.time, home: m.home, away: m.away, score: m.score || null, ...(m.venue ? { d: { venue: m.venue } } : {}), ...(m.ikkuna && !m.date ? { ikkuna: m.ikkuna } : {}) });
    }
    // Aiemmin tunnetut säilyvät, jos haku palautti vähemmän (esim. sivu ei latautunut); kellonaika muistetaan
    // (joukkueen nimi voi muuttua, esim. KuRy/-16 → KuRy: vanhaa paria ei pidetä, jos se ei ole enää lohkossa)
    for (const v of ennen.matches || []) { if (!jj.has(v.home) || !jj.has(v.away)) continue; const u = uudet.get(pari(v)); if (!u) { uudet.set(pari(v), v); continue; }
      if (!u.time && v.time && u.date === v.date) u.time = v.time;
      if (v.pid && !u.pid) u.pid = v.pid; if (v.veo && !u.veo) u.veo = v.veo;
      // Live-silmukan tilanne säilyy, kunnes tulossivulla on lopputulos
      if (v.live && !u.score) { u.score = v.score; u.live = v.live; if (v.liveClock) u.liveClock = v.liveClock; } }
    const matches = [...uudet.values()].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || (a.time || '99').localeCompare(b.time || '99'));
    groups.push({ name: l.nimi, team: l.joukkue, url, rows, matches });
    tila.piirisarjat[`Karsinta ${l.nimi}`] = { ottelut: matches.length, pelatut: matches.filter(m => m.score).length, taulukko: rows.length };
  }
  d.karsinta = { name: k.nimi, season: k.kausi, url: k.kategoria + 'tables', ...(k.jatko ? { jatko: k.jatko } : {}), groups };
}

/* Ottelutiedot (aika, kenttä, puoliaikatulos, maalit pelinumeroina) otteluille, joilta ne puuttuvat */
async function paivitaOttelutiedot() {
  const det = (() => { try { return lue('piirisarja/ottelut.json'); } catch { return {}; } })();
  const p = lue('piirisarja/data.json'), e = lue('eerikkila/data.json');
  const ottelut = [...p.teams.flatMap(t => t.matches), ...e.events.flatMap(ev => ev.matches)].filter(m => m.pid && m.score && !det[m.pid]);
  let haettu = 0;
  for (const m of ottelut.slice(0, 40)) {
    try {
      await sivu.goto(`https://tulospalvelu.palloliitto.fi/match/${m.pid}/shotmap`, { waitUntil: 'domcontentloaded' });
      await sivu.waitForFunction(() => /PÄÄTTYNYT|ENDED/i.test(document.querySelector('main')?.innerText || ''), null, { timeout: 20000 });
      await sivu.waitForTimeout(800);
      const o = ottelusivu(await sivu.evaluate(() => document.querySelector('main').innerText));
      const rec = { time: o.time, venue: o.venue };
      if (o.ht) rec.ht = o.ht;
      if (!o.tupla && o.goals.length) rec.goals = o.goals;
      det[m.pid] = rec; haettu++;
    } catch (err) { varoita(`Ottelutiedot ${m.pid}: ${err.message.split('\n')[0]}`); }
  }
  tila.ottelutiedot = { haettu, puuttui: ottelut.length };
  if (haettu) fs.writeFileSync(path.join(JUURI, 'piirisarja/ottelut.json'), JSON.stringify(det) + '\n');
}

/* Lohkon kaikki ottelut (myös muiden joukkueiden keskinäiset) sarjan tulos- ja ohjelmasivuilta, rajattuna lohkon joukkueisiin ja tapahtuman päiviin */
async function lohkonOttelut(h, ev) {
  const pohja = h.taulukko.replace(/group\/\d+\/?$/, '');
  const joukkueet = new Set(((ev.table && ev.table.rows) || []).map(r => r.team));
  if (!joukkueet.size) return null;
  const kaikki = [];
  for (const osa of ['results', 'fixture']) kaikki.push(...palloliittoOttelut(await palloliittoTeksti(pohja + osa, 'MATCH DETAILS'), cfg.kausi));
  const nahty = new Set();
  return kaikki.filter(m => m.date >= h.alku && m.date <= h.loppu && joukkueet.has(m.home) && joukkueet.has(m.away))
    .filter(m => { const k = m.date + m.home + m.away; if (nahty.has(k)) return false; nahty.add(k); return true; })
    .map(m => ({ date: m.date, time: m.time, home: m.home, away: m.away, score: m.score || null }))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time || '99').localeCompare(b.time || '99'));
}
async function paivitaLohko(h, ev) {
  try {
    const rows = await palloliittoTaulukko(h.taulukko); if (rows) ev.table = { ...(ev.table || {}), url: h.taulukko, rows };
    const lohko = await lohkonOttelut(h, ev);
    if (lohko && lohko.length) {
      // Kellonajat muistiin ohjelmasta (pelattujen tulossivulla ei ole aikaa) ja käynnissä olevat (puuttuvat molemmilta sivuilta) säilytetään
      const avain = m => m.date + '|' + m.home + '|' + m.away;
      const ajat = ev.lohkoAjat || {};
      for (const m of [...(ev.lohko || []), ...lohko]) if (m.time) ajat[avain(m)] = m.time;
      const uudet = new Map(lohko.map(m => [avain(m), m]));
      for (const v of ev.lohko || []) if (!uudet.has(avain(v))) uudet.set(avain(v), v);
      ev.lohko = [...uudet.values()].map(m => ({ ...m, time: m.time || ajat[avain(m)] }))
        .sort((a, b) => a.date.localeCompare(b.date) || (a.time || '99').localeCompare(b.time || '99'));
      ev.lohkoAjat = ajat;
    }
    return true;
  } catch (e) { varoita(`Huuhkajaliiga ${h.id} taulukko/lohko: ${e.message}`); return false; }
}
async function paivitaHuuhkajaliiga(hh) {
  const d = lue('eerikkila/data.json');
  for (const h of cfg.huuhkajaliiga) {
    const ev = d.events.find(e => e.id === h.id); if (!ev) { varoita(`Huuhkajaliiga ${h.id}: tapahtumaa ei löydy eerikkila/data.json-tiedostosta`); continue; }
    const haetut = (hh[h.joukkue] || []).filter(m => m.date >= h.alku && m.date <= h.loppu);
    // Päivitetään tulokset ohjelmaan; uusia otteluita lisätään, jos ohjelmassa ei ole niitä
    for (const m of haetut) {
      // Nimet voivat olla ohjelmassa lyhyempiä (esim. "P-Iirot" vs "P-Iirot/kelt"), joten verrataan nimien alkuja
      const ydin = n => String(n).toLowerCase().replace(/[^a-zäöå]/g, '').slice(0, 4);
      const vanha = ev.matches.find(x => x.date === m.date && ydin(x.home) === ydin(m.home) && ydin(x.away) === ydin(m.away));
      if (vanha) { vanha.home = m.home; vanha.away = m.away; if (m.score) { vanha.score = m.score; delete vanha.live; delete vanha.liveInfo; delete vanha.liveClock; } if (m.time && !vanha.time) vanha.time = m.time; if (m.pid && !vanha.pid) vanha.pid = m.pid; }
      else ev.matches.push({ ...m, series: 'P11 HUUHKAJALIIGA' });
    }
    tila.huuhkajaliiga[h.id] = { haetut: haetut.length, pelatut: haetut.filter(m => m.score).length };
    await paivitaLohko(h, ev);
    tila.huuhkajaliiga[h.id].taulukko = (ev.table && ev.table.rows || []).length; tila.huuhkajaliiga[h.id].lohko = (ev.lohko || []).length;
  }
  d.updated = tanaan;
  kirjoita('eerikkila/data.json', d);
}

/* ---------- Turnaukset ---------- */
async function torneopal(url, suodatin) {
  // Avataan suoraan palvelimen tuottama seurasivu: turnauksen etusivu voi ohjata uudempaan turnaukseen
  await sivu.goto('about:blank');
  await sivu.goto(new URL('/taso/seurat.php', url).href, { waitUntil: 'domcontentloaded' });
  const raaka = await sivu.evaluate(async (suodatin) => {
    const re = new RegExp(suodatin, 'i');
    const base = location.origin + '/taso/seurat.php';
    const html = async u => new DOMParser().parseFromString(await (await fetch(u)).text(), 'text/html');
    const g = (li, c) => { const e = li.querySelector('.' + c); return e ? e.textContent.trim().replace(/\s+/g, ' ') : ''; };
    const d = await html(base), res = [];
    for (const s of [...d.querySelectorAll('a')].filter(x => /SJK/.test(x.innerText))) {
      const seura = new URL(s.getAttribute('href'), base).href, dd = await html(seura);
      for (const x of [...dd.querySelectorAll('a')].filter(x => /joukkue\.php/.test(x.getAttribute('href') || ''))) {
        const nimike = (x.closest('tr') || x).innerText.trim().replace(/\s+/g, ' ');
        if (!re.test(nimike)) continue;
        const d3 = await html(new URL(x.getAttribute('href'), seura).href);
        let pv = ''; const rivit = []; const w = d3.createTreeWalker(d3.body, 1); let n;
        while ((n = w.nextNode())) {
          if (n.matches('li.match')) { rivit.push([g(n, 'ml_pvm') || pv, g(n, 'ml_sarja'), g(n, 'ml_kotisiisti'), g(n, 'ml_tulosklo'), g(n, 'ml_vierassiisti')]); continue; }
          if (n.children.length === 0) { const m = (n.textContent || '').trim().match(/^(?:[A-Za-zäö]{2}\s)?(\d{1,2}\.\d{1,2}\.(\d{4})?)$/); if (m) pv = m[1]; }
        }
        const nimi = (d3.querySelector('h1,h2,h3')?.textContent || '').trim().replace(/\s+/g, ' ');
        // Sijoitus: joukkueen sarjan (yleisin sarjakoodi otteluissa) sivun "Sijoitukset"-listasta
        const koodit = rivit.map(r => r[1]).filter(Boolean);
        const koodi = koodit.sort((a, b) => koodit.filter(v => v === b).length - koodit.filter(v => v === a).length)[0];
        const sarjaUrl = [...d3.querySelectorAll('a')].map(a => new URL(a.getAttribute('href') || '', location.origin + '/taso/')).find(q => /sarja\.php/.test(q.pathname) && q.searchParams.get('sarja') === koodi);
        let sijat = [];
        if (sarjaUrl) { const ds = await html(sarjaUrl.href); const box = ds.querySelector('.sijoitukset'); if (box) sijat = box.innerHTML.split(/<br\s*\/?>/i).map(z => z.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()).filter(z => /^\d+\./.test(z)); }
        res.push({ nimike, nimi, rivit, sijat });
      }
    }
    return res;
  }, suodatin || 'P11|2015');
  return raaka.map(r => {
    const n = torneopalNimike(r.nimike);
    const matches = r.rivit.map(x => torneopalOttelu(x, cfg.kausi)).filter(Boolean);
    const omat = [...new Set(matches.flatMap(m => [m.home, m.away]).filter(t => /SJK/.test(t)))];
    const laske = {}; matches.forEach(m => [m.home, m.away].filter(t => /SJK/.test(t)).forEach(t => laske[t] = (laske[t] || 0) + 1));
    const name = Object.entries(laske).sort((a, b) => b[1] - a[1])[0]?.[0] || omat[0] || r.nimi || 'SJK-j';
    const osuma = r.sijat.find(z => z.replace(/^\d+\.\s*/, '') === name);
    const place = osuma ? { pos: parseInt(osuma, 10), of: r.sijat.length } : undefined;
    return { name, label: n.label, level: n.level, place, matches };
  });
}

async function gameResultsOnline(url, paiva) {
  await sivu.goto(url, { waitUntil: 'domcontentloaded' });
  return sivu.evaluate(async (paiva) => {
    const linkit = [...document.querySelectorAll('a')].filter(a => /\/games$/.test(new URL(a.href).pathname) && a.innerText.trim());
    const nahty = new Set(), res = [];
    for (const a of linkit) {
      if (nahty.has(a.href)) continue; nahty.add(a.href);
      const d = new DOMParser().parseFromString(await (await fetch(a.href)).text(), 'text/html');
      const ms = [];
      for (const r of d.querySelectorAll('.schedule-game-row')) {
        const rivi = r.querySelectorAll('.row')[1]; if (!rivi) continue;
        const solut = [...rivi.children].map(c => c.textContent.trim().replace(/\s+/g, ' '));
        if (!/SJK/.test(solut.join(' '))) continue;
        const sc = (r.querySelector('.schedule-game-result')?.textContent || '').replace(/Päättynyt|Ended|Final/g, '').trim().replace(/\s+/g, ' ');
        ms.push({ time: (r.querySelector('.col-2')?.textContent || '').trim().replace(':', '.'), home: solut[0], away: solut[solut.length - 1], sc });
      }
      let place;
      try {
        const g = new DOMParser().parseFromString(await (await fetch(a.href.replace(/\/games$/, '/groups'))).text(), 'text/html');
        for (const tb of g.querySelectorAll('table')) {
          const rivit = [...tb.querySelectorAll('tr')].slice(1).map(r => [...r.children].map(c => c.textContent.trim().replace(/\s+/g, ' ')));
          const i = rivit.findIndex(c => c.some(x => /^SJK/.test(x)));
          if (i >= 0) { place = { pos: parseInt(rivit[i][0], 10) || i + 1, of: rivit.length }; break; }
        }
      } catch { }
      // Sarjan nimi sivun otsikosta ("Otteluohjelma - Kilpa | …"), linkin teksti on usein vain "Otteluohjelma"
      const otsikko = (d.title || '').split('|')[0];
      const label = (otsikko.includes(' - ') ? otsikko.split(' - ').slice(1).join(' - ') : a.innerText).trim();
      if (ms.length) res.push({ label, ms, place });
    }
    return res;
  }, paiva).then(res => res.map(r => ({
    name: (r.ms.flatMap(m => [m.home, m.away]).find(t => /SJK/.test(t))) || 'SJK',
    label: r.label, level: r.label, place: r.place,
    matches: r.ms.map(m => { const t = /^(\d+)\s*[–-]\s*(\d+)$/.exec(m.sc); return { date: paiva, time: m.time || undefined, series: r.label, home: m.home, away: m.away, score: t ? [[+t[1], +t[2]]] : null }; })
  })));
}

/* Oma turnaus: luetaan tulospalvelun Google Sheet (sama julkinen gviz-CSV, jota tulospalvelun sivu lukee).
   Turvana Asetukset-välilehden päivän pitää olla sama kuin asetuksissa, jottei seuraava turnaus samassa taulukossa korvaa tätä. */
async function omaHaku(tc) {
  const g = async n => {
    const r = await fetch(`https://docs.google.com/spreadsheets/d/${tc.sheet}/gviz/tq?tqx=out:csv&headers=1&sheet=${encodeURIComponent(n)}`);
    if (!r.ok) throw new Error(`${n}: HTTP ${r.status}`);
    return csv(await r.text());
  };
  const [ottelut, maalit, korjaukset, asetukset] = await Promise.all([g('Ottelut'), g('Maalit').catch(() => []), g('Korjaukset').catch(() => []), g('Asetukset')]);
  const paiva = asetusPaiva((asetukset.find(r => r.avain === 'paiva') || {}).arvo);
  if (tc.paiva && paiva !== tc.paiva) { varoita(`Turnaus ${tc.id}: taulukon päivä on ${paiva || '?'}, odotettiin ${tc.paiva}. Ei päivitetty.`); return null; }
  if (paiva && paiva > tanaanISO()) return []; // ei vielä pelattu: ohjelma on jo sivulla käsin
  return omaTurnaus({ ottelut, maalit, korjaukset, asetukset }, { joukkue: tc.joukkue || 'SJK', taso: tc.taso || '' });
}
function tanaanISO() { const n = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Helsinki' })); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`; }

/* fudisturnaus.com: sivu on selainsovellus, data tulee julkisesta JSON-rajapinnasta */
async function fudisHaku(url, joukkueet) {
  const slug = (url.match(/fudisturnaus\.com\/t\/([^/?#]+)/) || [])[1];
  if (!slug) throw new Error('osoitteesta ei löytynyt turnauksen tunnusta');
  const r = await fetch(`https://www.fudisturnaus.com/api/v1/public/tournaments/${slug}`, { headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const t = await r.json();
  return { teams: fudisTurnaus(t, { joukkueet }), groups: fudisLohkot(t, { joukkueet }) };
}
/* Turnauksen oma JSON-rajapinta (esim. vpsp2015.fi/api/tournament) */
async function vpsHaku(tc) {
  const r = await fetch(tc.api, { headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  return vpsTurnaus(j.data || j, { paiva: tc.paiva, joukkue: tc.joukkue || 'SJK', taso: tc.taso || 'P2015' });
}
const turnausHaku = tc => tc.tyyppi === 'vpsapi' ? vpsHaku(tc) : fudisHaku(tc.url, tc.joukkueet);
const liveTurnaus = t => ['fudisturnaus', 'vpsapi'].includes(t.tyyppi);

// fudisturnaus-tulokset tapahtumaan: joukkueiden ottelut (nimikkeet säilytetään) ja lohkojen taulukot kaikkine otteluineen
function fudisPaivita(ev, tulos) {
  const vanhat = ev.teams || [];
  const uudet = tulos.teams.map(t => { const v = vanhat.find(x => x.label.toLowerCase() === t.label.toLowerCase()); return { ...t, label: v?.label || t.label, level: v?.level || t.level, place: t.place || v?.place, matches: t.matches.map(m => { const vm = (v?.matches || []).find(x => x.date === m.date && x.home === m.home && x.away === m.away && (!x.time || !m.time || x.time === m.time)); return vm && vm.veo ? { ...m, veo: vm.veo } : m; }) }; });
  if (!turvallinen(vanhat.flatMap(t => t.matches), uudet.flatMap(t => t.matches))) { varoita(`Turnaus ${ev.id}: haku palautti vähemmän pelattuja otteluita kuin ennen, vanhat säilytetty`); return false; }
  ev.teams = uudet; if (tulos.groups.length) ev.groups = tulos.groups;
  return true;
}

async function paivitaTurnaukset() {
  const d = lue('turnaukset/data.json');
  for (const tc of cfg.turnaukset) {
    const ev = d.events.find(e => e.id === tc.id);
    if (!ev) { varoita(`Turnaus ${tc.id}: lisää nimi, päivät ja paikka turnaukset/data.json-tiedostoon (tai pyydä Claudea)`); continue; }
    if (tc.valmis || (tc.tyyppi === 'oma' ? !tc.sheet : !tc.url)) continue;
    try {
      if (tc.tyyppi === 'oma') {
        const teams = await omaHaku(tc);
        if (!teams || !teams.length) continue;
        tila.turnaukset[tc.id] = { joukkueet: teams.length, ottelut: teams.reduce((n, t) => n + t.matches.length, 0) };
        const vanhat = ev.teams || [];
        if (turvallinen(vanhat.flatMap(t => t.matches), teams.flatMap(t => t.matches))) ev.teams = teams;
        else varoita(`Turnaus ${tc.id}: taulukossa vähemmän pelattuja otteluita kuin sivulla, vanhat säilytetty`);
        continue;
      }
      if (liveTurnaus(tc)) {
        const tulos = await turnausHaku(tc);
        tila.turnaukset[tc.id] = { joukkueet: tulos.teams.length, ottelut: tulos.teams.reduce((n, t) => n + t.matches.length, 0), lohkot: tulos.groups.length };
        if (tulos.teams.length) { fudisPaivita(ev, tulos); ev.link = ev.link || tc.url; }
        continue;
      }
      const teams = tc.tyyppi === 'torneopal' ? await torneopal(tc.url, tc.suodatin) : tc.tyyppi === 'gameresultsonline' ? await gameResultsOnline(tc.url, tc.paiva) : null;
      if (!teams) { varoita(`Turnaus ${tc.id}: tuntematon tyyppi ${tc.tyyppi}`); continue; }
      tila.turnaukset[tc.id] = { joukkueet: teams.length, ottelut: teams.reduce((n, t) => n + t.matches.length, 0) };
      if (!teams.length) { varoita(`Turnaus ${tc.id}: SJK:n joukkueita ei löytynyt`); continue; }
      const vanhat = ev.teams || [];
      const uudet = teams.map(t => { const v = vanhat.find(x => x.label.toLowerCase() === t.label.toLowerCase()); return { ...t, label: v?.label || t.label, level: v?.level || t.level, place: t.place || v?.place }; });
      if (turvallinen(vanhat.flatMap(t => t.matches), uudet.flatMap(t => t.matches))) { ev.teams = uudet; ev.link = ev.link || tc.url; }
      else varoita(`Turnaus ${tc.id}: haku palautti vähemmän pelattuja otteluita kuin ennen, vanhat säilytetty`);
    } catch (e) { varoita(`Turnaus ${tc.id}: ${e.message}`); }
  }
  d.updated = tanaan;
  kirjoita('turnaukset/data.json', d);
}


/* ---------- Live (kotikone, Huuhkajaliigan pelipäivinä muutaman minuutin välein) ----------
   Haetaan vain käynnissä olevat ja juuri alkavat ottelut niiden ottelusivulta. Tuplapelissä (2 × 20 min samaa vastustajaa vastaan)
   sivulla on kaksi tulosta, ja ne tallennetaan kahtena pelinä kuten valmiissakin ottelussa. Palauttaa false, kun päivän pelit ovat ohi. */
function helsinki() { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Helsinki', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value])); return { pvm: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute, klo: `${p.hour}.${p.minute}` }; }
const minuutit = t => { const m = String(t || '').match(/(\d{1,2})[.:](\d{2})/); return m ? +m[1] * 60 + +m[2] : null; };
async function ottelukortit(id) {
  const kortit = [];
  for (const osa of ['fixture', 'results']) {
    await palloliittoTeksti(`https://tulospalvelu.palloliitto.fi/team/${id}/${osa}`, 'MATCH DETAILS');
    kortit.push(...await sivu.evaluate(() => [...document.querySelectorAll('main a[href*="/match/"]')].map(a => {
      let c = a; while (c.parentElement && !/(\d+–\d+|\d{1,2}:\d{2})/.test(c.innerText)) c = c.parentElement;
      return { id: (a.getAttribute('href').match(/match\/(\d+)/) || [])[1], L: c.innerText.split('\n').map(s => s.trim()).filter(Boolean) };
    })));
  }
  return kortit;
}
/* Yhden ottelun livetilanne Palloliiton ottelusivulta (tulos, käynnissä/päättynyt, pelikello). Palauttaa true, jos tulos tai tila muuttui. */
async function liveOttelu(m, nyt, diag) {
    viimeisinOttelu = null;
    const L = (await palloliittoTeksti(`https://tulospalvelu.palloliitto.fi/match/${m.pid}/shotmap`, m.away)).map(x => x.trim()).filter(Boolean);
    for (let i = 0; i < 10 && !viimeisinOttelu; i++) await sivu.waitForTimeout(300);
    const j = (viimeisinOttelu && viimeisinOttelu.match) || {};
    const loppu = L.findIndex(x => /KOKOONPANOT|LINEUPS|^1 PUOLIAIKA$/i.test(x));
    const yla = L.slice(0, loppu > 0 ? loppu : 40);
    // Yläosan otsikko: koti, kello, pelien tulokset ("–" = peli ei vielä alkanut), vieras. Tuplapelissä kaksi tulosta.
    const iH = yla.indexOf(m.home), iA = iH >= 0 ? yla.indexOf(m.away, iH + 1) : -1;
    const otsake = iH >= 0 && iA > iH ? yla.slice(iH + 1, iA) : yla;
    const tulokset = otsake.filter(x => /^\d+\s*[–-]\s*\d+$/.test(x)).map(x => x.split(/\s*[–-]\s*/).map(Number)).slice(0, 2);
    const ohi = /^(played|finished|ended|final)/i.test(j.status || '') || yla.some(x => /^(PÄÄTTYNYT|ENDED|FINISHED|FULL TIME)$/i.test(x));
    const alkanut = ohi || tulokset.length > 0 || /live|playing|started|ongoing|progress/i.test(j.status || '') || !!j.p1_start_time;
    diag[m.pid] = { klo: nyt.klo, status: j.status || null, fs: [j.fs_A ?? null, j.fs_B ?? null], tulokset, ohi, alkanut,
      kentat: Object.fromEntries(Object.entries(j).filter(([k, v]) => typeof v !== 'object' && v !== '' && /status|fs_|ps_|p\d_|minute|period|live|winner|elapsed/i.test(k))), yla: yla.slice(0, 30) };
    const ennen = JSON.stringify([m.score, m.live]);
    if (ohi && tulokset.length) { m.score = tulokset; delete m.live; delete m.liveInfo; delete m.liveClock; }
    else if (alkanut) {
      // Pelin aikana näytetään vain alkaneet pelit (tuplapelin 1. pelin aikana sivulla näkyy jo 0–0 toiselle pelille)
      const alkaneet = Math.max(1, +j.live_period || 1);
      m.score = tulokset.length ? tulokset.slice(0, alkaneet) : [[+j.fs_A || 0, +j.fs_B || 0]]; m.live = nyt.klo;
      // Tuplapelissä jakso = peli (2 × 20 min). Näytetään meneillään oleva peli ja minuutti, kun kello käy.
      // Pelikello sivun otsikosta (sivu laskee sen itse aloitushetkestä); taustadatan live_time on viimeisimmän tapahtuman aika
      const jakso = +j.live_period || 0, mm = /^(\d+):(\d{2})$/.exec(otsake.find(x => /^\d{1,3}:\d{2}$/.test(x)) || j.live_time_mmss || '');
      m.liveInfo = jakso ? (+j.period_count === 2 && +j.period_min <= 25 ? `${jakso}. peli` : `${jakso}. jakso`) : undefined;
      // Pelikello: sivu laskee minuutin itse tästä (ei tarvitse julkaista joka minuutti)
      m.liveClock = mm ? { s: +mm[1] * 60 + +mm[2], at: Date.now(), on: j.live_timer_on === '1', max: (+j.period_min || 0) * 60 || undefined } : undefined;
    }
  // Maalit minuutteineen ja pelinumeroina (nimiä ei tallenneta) sekä puoliaikatulos ottelun ikkunaan
  const maalitEnnen = JSON.stringify((m.d && m.d.goals) || []);
  try {
    const o = ottelusivu(L.join('\n'));
    if (!o.tupla && o.goals.length) m.d = { ...(m.d || {}), goals: o.goals, ...(o.ht ? { ht: o.ht } : {}) };
  } catch { }
  return JSON.stringify([m.score, m.live && 1]) !== JSON.stringify([JSON.parse(ennen)[0], JSON.parse(ennen)[1] && 1]) || JSON.stringify((m.d && m.d.goals) || []) !== maalitEnnen;
}

async function paivitaLive() {
  const d = lue('eerikkila/data.json'), nyt = helsinki(), diag = {};
  let jatkuu = false, seuraava = 60; // minuutteja seuraavaan hakuun (silmukka nukkuu tämän ajan)
  for (const h of cfg.huuhkajaliiga.filter(h => nyt.pvm >= h.alku && nyt.pvm <= h.loppu)) {
    const ev = d.events.find(e => e.id === h.id), joukkue = cfg.piirisarjat.find(j => j.nimi === h.joukkue);
    if (!ev || !joukkue) continue;
    const valmis = m => m.score && !m.live;
    const ikkuna = m => nyt.min >= minuutit(m.time) - 5 && nyt.min <= minuutit(m.time) + 150; // tuplapeli 2 × 20 min + mahdollinen viive
    let tanaan = ev.matches.filter(m => m.date === nyt.pvm && minuutit(m.time) != null);
    let aktiiviset = tanaan.filter(m => !valmis(m) && ikkuna(m));
    // Aikataulu tarkistetaan tulospalvelusta aina hiljaisella hetkellä (ja kun ottelun tunniste puuttuu): myöhästyneet tai siirretyt ajat päivittyvät
    if (!aktiiviset.length || aktiiviset.some(m => !m.pid)) {
      const kortit = await ottelukortit(joukkue.id);
      for (const m of tanaan) {
        const k = kortit.find(k => k.id && k.L.includes(m.home) && k.L.includes(m.away));
        if (!k) continue;
        if (!m.pid) m.pid = k.id;
        const t = k.L.find(x => /^\d{1,2}:\d{2}$/.test(x));
        if (t && !m.score) m.time = t.replace(':', '.').padStart(5, '0');
      }
      aktiiviset = tanaan.filter(m => !valmis(m) && ikkuna(m));
    }
    const tulevat = tanaan.filter(m => !valmis(m) && nyt.min < minuutit(m.time) - 5).map(m => minuutit(m.time) - 5 - nyt.min);
    if (aktiiviset.length) seuraava = 1; else if (tulevat.length) seuraava = Math.min(seuraava, Math.max(2, Math.min(...tulevat)));
    jatkuu = jatkuu || aktiiviset.length > 0 || tulevat.length > 0;
    let muuttui = false;
    for (const m of aktiiviset.filter(m => m.pid)) if (await liveOttelu(m, nyt, diag)) muuttui = true;
    // Sarjataulukko: päivitetään pelien aikana ja kun tulos muuttui
    // Sarjataulukko ja lohkon muut ottelut: tulosmuutoksen jälkeen ja muuten 15 min välein päiväsaikaan
    let edellinen = 0; try { edellinen = fs.statSync('/tmp/p2015-lohko-haettu').mtimeMs; } catch { }
    if (muuttui || Date.now() - edellinen > 14 * 60000) { if (await paivitaLohko(h, ev)) try { fs.writeFileSync('/tmp/p2015-lohko-haettu', nyt.klo); } catch { } }
    if (nyt.min >= 8 * 60 && nyt.min < 22 * 60) { seuraava = Math.min(seuraava, 15); jatkuu = true; }
  }
  // Karsinta: oman joukkueen ottelut livenä Palloliiton ottelusivulta pelipäivänä (tulos, kello), julkaisu piirisarja/data.json
  let piiriMuuttui = false;
  if (cfg.karsinta) {
    try {
      const pd = lue('piirisarja/data.json'), ennenP = JSON.stringify(pd.karsinta);
      for (const g of (pd.karsinta && pd.karsinta.groups) || []) {
        const lohko = cfg.karsinta.lohkot.find(l => l.nimi === g.name) || {};
        const valmis = m => m.score && !m.live;
        const ikkuna = m => nyt.min >= minuutit(m.time) - 5 && nyt.min <= minuutit(m.time) + 120;
        const omat = g.matches.filter(m => m.date === nyt.pvm && minuutit(m.time) != null && (m.home === g.team || m.away === g.team));
        const akt = omat.filter(m => !valmis(m) && ikkuna(m));
        const tulevat = omat.filter(m => !valmis(m) && nyt.min < minuutit(m.time) - 5).map(m => minuutit(m.time) - 5 - nyt.min);
        if (akt.some(m => !m.pid) && lohko.joukkueId) {
          const kortit = await ottelukortit(lohko.joukkueId);
          for (const m of akt.filter(m => !m.pid)) { const k = kortit.find(k => k.id && k.L.includes(m.home) && k.L.includes(m.away)); if (k) m.pid = k.id; }
        }
        if (akt.length) seuraava = 1; else if (tulevat.length) seuraava = Math.min(seuraava, Math.max(2, Math.min(...tulevat)));
        jatkuu = jatkuu || akt.length > 0 || tulevat.length > 0;
        for (const m of akt.filter(m => m.pid)) if (await liveOttelu(m, nyt, diag)) piiriMuuttui = true;
      }
      if (JSON.stringify(pd.karsinta) !== ennenP) { pd.updated = tanaan; kirjoita('piirisarja/data.json', pd); }
    } catch (e) { varoita(`Karsinnan live: ${e.message}`); }
  }
  // Turnaukset (fudisturnaus) pelipäivänä: tulokset ja taulukot minuutin välein otteluiden aikana
  let turnausMuuttui = false;
  try {
    const td = lue('turnaukset/data.json'), ennen = JSON.stringify(td.events);
    for (const tc of cfg.turnaukset.filter(t => liveTurnaus(t) && t.paiva === nyt.pvm && !t.valmis)) {
      const ev = td.events.find(e => e.id === tc.id); if (!ev) continue;
      const ajat = (ev.teams || []).flatMap(t => t.matches).map(m => minuutit(m.time)).filter(x => x != null);
      if (!ajat.length) continue;
      const alku = Math.min(...ajat) - 15, loppu = Math.max(...ajat) + 90;
      if (nyt.min < alku) { seuraava = Math.min(seuraava, Math.max(2, alku - nyt.min)); jatkuu = true; continue; }
      if (nyt.min > loppu) continue;
      jatkuu = true; seuraava = 1;
      try { fudisPaivita(ev, await turnausHaku(tc)); diag['turnaus:' + tc.id] = { klo: nyt.klo, pelatut: ev.teams.flatMap(t => t.matches).filter(m => m.score).length }; }
      catch (e) { varoita(`Turnaus ${tc.id} live: ${e.message}`); }
    }
    if (JSON.stringify(td.events) !== ennen) { td.updated = tanaan; kirjoita('turnaukset/data.json', td); turnausMuuttui = true; }
  } catch (e) { varoita(`Turnausten live: ${e.message}`); }

  // Veo-linkki: etsitään 5 min ennen alkua – 15 min alun jälkeen (lähetys tai tallenne kanavalla). Myöhemmin ilmestyvät tallenteet liittää 15 min välein ajettava GitHub-tarkistus.
  if (cfg.veo) {
    const etsittavat = d.events.flatMap(e => e.matches).filter(m => m.date === nyt.pvm && (!m.veo || m.veoVastustaja) && minuutit(m.time) != null && nyt.min >= minuutit(m.time) - 5 && nyt.min <= minuutit(m.time) + 15);
    if (etsittavat.length) {
      diag.veo = { etsitaan: etsittavat.map(m => `${m.time} ${m.home}–${m.away}`) };
      try {
        const r = await fetch(`https://app.veo.co/api/app/clubs/${cfg.veo.seura}/recordings/?team=${cfg.veo.joukkue}`, { headers: { accept: 'application/json' } });
        const lista = r.ok ? await r.json() : [];
        for (const m of etsittavat) { const u = veoOsuma(lista, m); if (u) { m.veo = u; delete m.veoVastustaja; } }
      } catch (e) { diag.veo.virhe = e.message; }
      // Kanavan julkinen sivu: live-lähetykset näkyvät siellä ennen kuin tallenne on listalla
      if (etsittavat.some(m => !m.veo || m.veoVastustaja) && cfg.veo.kanava) {
        try {
          await sivu.goto(cfg.veo.kanava, { waitUntil: 'domcontentloaded' }); await sivu.waitForTimeout(5000);
          const linkit = await sivu.evaluate(() => [...document.querySelectorAll('a[href]')].map(a => ({ href: a.href, t: a.innerText.replace(/\s+/g, ' ').trim().slice(0, 120) })).filter(x => /\/matches\/|\/live\/|stream/i.test(x.href)));
          diag.veo.kanava = { url: sivu.url(), linkit: linkit.slice(0, 15) };
          const y4 = n => String(n || '').toLowerCase().replace(/^(fc|ff|fk|ac|if)\s+/, '').replace(/[^a-zäöå0-9]/g, '').slice(0, 4);
          for (const m of etsittavat.filter(m => !m.veo || m.veoVastustaja)) {
            const vast = /^SJK/.test(m.home) ? m.away : m.home;
            const l = linkit.find(x => y4((x.t.split(/\bvs\.?\s*/i)[1] || '')) === y4(vast) && (x.href.includes(m.date.replace(/-/g, '')) || /live/i.test(x.t + x.href)));
            if (l) { m.veo = l.href; delete m.veoVastustaja; }
          }
        } catch (e) { diag.veo.kanavaVirhe = e.message; }
      }
      // Ei omaa kameraa: vastustajan julkiselta kanavalta (kirjasto veo.vastustajat)
      for (const m of etsittavat.filter(m => !m.veo)) {
        try { const u = await veoVastustajan(m); if (u) { m.veo = u; m.veoVastustaja = true; } } catch (e) { diag.veo.vastustajaVirhe = e.message; }
      }
      diag.veo.loydetty = etsittavat.filter(m => m.veo).map(m => m.veo + (m.veoVastustaja ? ' (vastustaja)' : ''));
    }
  }
  d.updated = tanaan;
  // Julkaistaan heti, kun tulos, tila tai aikataulu muuttuu; muuten 2 min välein (julkaisu GitHub Actionsilla, ei Pagesin tuntirajaa)
  const ilmanKelloa = o => JSON.stringify(o, (k, v) => k === 'updated' ? undefined : k === 'live' && typeof v === 'string' ? true : k === 'liveClock' && v ? { on: v.on, alku: Math.round((v.at / 1000 - v.s) / 120) } : v);
  let vanha = null; try { vanha = lue('eerikkila/data.json'); } catch { }
  let julkaistu = 0; try { julkaistu = fs.statSync('/tmp/p2015-live-julkaistu').mtimeMs; } catch { }
  const julkaise = turnausMuuttui || piiriMuuttui || !vanha || ilmanKelloa(vanha) !== ilmanKelloa(d) || Date.now() - julkaistu > 2 * 60000;
  kirjoita('eerikkila/data.json', d);
  tila.live = diag;
  try { fs.writeFileSync('/tmp/p2015-live-seuraava', String(seuraava)); fs.writeFileSync('/tmp/p2015-live-julkaise', julkaise ? '1' : '0'); } catch { }
  return jatkuu;
}

/* Vastustajan Veo-kanavat: julkinen tallennelista kanavaa kohden, haetaan kerran ajossa */
const veoListat = new Map();
function veoLista(seura, joukkue) {
  const k = seura + '/' + joukkue;
  if (!veoListat.has(k)) veoListat.set(k, fetch(`https://app.veo.co/api/app/clubs/${seura}/recordings/?team=${joukkue}`, { headers: { accept: 'application/json' } })
    .then(r => r.ok ? r.json() : []).catch(() => []));
  return veoListat.get(k);
}
async function veoVastustajan(m) {
  const vast = /^SJK/.test(m.home) ? m.away : m.home;
  for (const k of vastustajanKanavat(cfg.veo?.vastustajat, vast)) { const u = veoVastustajalta(await veoLista(k.seura, k.joukkue), m); if (u) return u; }
  return null;
}

/* Veo-tallenteiden linkit otteluihin (julkinen lista, ei kirjautumista). Kotikone päivittää sarjat ja Huuhkajaliigan, GitHub turnaukset. */
async function paivitaVeo(tiedostot, vainTuoreet = false) {
  if (!cfg.veo) return;
  let lista;
  try {
    const r = await fetch(`https://app.veo.co/api/app/clubs/${cfg.veo.seura}/recordings/?team=${cfg.veo.joukkue}`, { headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    lista = await r.json();
  } catch (e) { varoita(`Veo: ${e.message}`); return; }
  tila.veo = { tallenteet: lista.length, liitetty: 0 };
  for (const p of tiedostot) {
    const d = lue(p);
    const ottelut = p.startsWith('piirisarja') ? d.teams.flatMap(t => t.matches) : p.startsWith('eerikkila') ? d.events.flatMap(e => e.matches) : d.events.flatMap(e => e.teams.flatMap(t => t.matches));
    const raja = new Date(Date.now() - 5 * 864e5).toISOString().slice(0, 10);
    for (const m of ottelut) {
      // Käsin lisätty tai oma linkki säilyy; vastustajan linkki korvautuu omalla, kun se ilmestyy
      if ((m.veo && !m.veoVastustaja) || (vainTuoreet && (m.date < raja || m.date > tanaan))) continue;
      const u = veoOsuma(lista, m);
      if (u) { m.veo = u; delete m.veoVastustaja; tila.veo.liitetty++; }
      else if (!m.veo && m.date && m.date <= tanaan && cfg.veo.vastustajat?.length) { const v = await veoVastustajan(m); if (v) { m.veo = v; m.veoVastustaja = true; tila.veo.vastustajalta = (tila.veo.vastustajalta || 0) + 1; } }
    }
    kirjoita(p, d);
  }
}

/* Vanha live-silmukka (käynnistetty ennen päivitystä) vaihdetaan uuteen: käynnistetään uusi erillisenä prosessina ja pyydetään vanhaa lopettamaan. */
if (MITA === 'live' && process.env.LIVE_VERSIO !== '2') {
  const { spawn } = await import('node:child_process');
  const loki = path.join(process.env.HOME || '/tmp', 'Library/Logs/p2015-live.log');
  spawn('/bin/bash', ['-c', `sleep 20; cd "${JUURI}" && exec perl -MPOSIX -e 'POSIX::setsid(); exec @ARGV' scripts/kotikone/live.sh >> "${loki}" 2>&1`], { detached: true, stdio: 'ignore' }).unref();
  console.log('Live-silmukka päivitetty: uusi käynnistyy 20 s kuluttua.');
  await selain?.close();
  process.exit(3);
}

let liveJatkuu = true;
try {
  if (MITA === 'veo') { await paivitaVeo(['eerikkila/data.json', 'piirisarja/data.json', 'turnaukset/data.json'], true); }
  else if (MITA === 'live') liveJatkuu = await paivitaLive();
  else if (MITA !== 'turnaukset') {
    const hh = await paivitaPiirisarjat();
    await paivitaHuuhkajaliiga(hh);
    await paivitaOttelutiedot();
    try { await paivitaLogot(JUURI, logoKeruu, varoita); } catch (e) { varoita('Logojen päivitys epäonnistui: ' + e.message); }
  }
  if (MITA !== 'palloliitto' && MITA !== 'live' && MITA !== 'veo') await paivitaTurnaukset();
  if (MITA !== 'veo' && MITA !== 'live') await paivitaVeo(MITA === 'turnaukset' ? ['turnaukset/data.json'] : MITA === 'palloliitto' ? ['eerikkila/data.json', 'piirisarja/data.json'] : ['eerikkila/data.json', 'piirisarja/data.json', 'turnaukset/data.json']);
} finally { await selain?.close(); }

// Ajon tila talteen (ei aikaleimaa, joten tiedosto muuttuu vain kun tilanne muuttuu)
fs.writeFileSync(path.join(JUURI, `scripts/paivitys/tila-${MITA}.json`), JSON.stringify({ ...tila, varoitukset, diagnoosi }, null, 1) + '\n');
if (varoitukset.length) {
  fs.writeFileSync(path.join(JUURI, 'scripts/paivitys/varoitukset.txt'), varoitukset.join('\n') + '\n');
  // Varoitukset eivät kaada ajoa, mutta GitHub näyttää ne ajon yhteenvedossa
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '### Varoitukset\n' + varoitukset.map(v => '- ' + v).join('\n') + '\n');
}
console.log(`Valmis. Varoituksia: ${varoitukset.length}`);
// Live-tilassa poistumiskoodi 3 = päivän pelit ohi, silmukka voi lopettaa
if (MITA === 'live' && !liveJatkuu) process.exitCode = 3;
