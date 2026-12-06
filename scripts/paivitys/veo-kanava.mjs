/* Lisää vastustajan Veo-kanava kirjastoon (config/lahteet.json: veo.vastustajat).
   Käyttö: node scripts/paivitys/veo-kanava.mjs <kanavan osoite> <nimi tulospalvelussa>
   Esim.:  node scripts/paivitys/veo-kanava.mjs https://app.veo.co/clubs/<seura>/teams/<joukkue>/ VPS
   Tyhjän kanavan voi lisätä valinnalla --pakota.
   Nimi on vastustajan nimen alku sellaisena kuin se näkyy tulospalvelussa (VPS osuu myös "VPS J/Musta"). */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { veoKanavaOsoitteesta } from './jasennys.mjs';

const JUURI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TIEDOSTO = path.join(JUURI, 'config/lahteet.json');
const args = process.argv.slice(2), pakota = args.includes('--pakota');
const [url, ...nimiOsat] = args.filter(a => a !== '--pakota');
const nimi = nimiOsat.join(' ').trim();
const k = veoKanavaOsoitteesta(url);
if (!k || !nimi) { console.error('Käyttö: node scripts/paivitys/veo-kanava.mjs <kanavan osoite> <nimi tulospalvelussa>'); process.exit(1); }

// Tarkistus: kanavan tallennelista on julkinen (ei kirjautumista)
const r = await fetch(`https://app.veo.co/api/app/clubs/${k.seura}/recordings/?team=${k.joukkue}`, { headers: { accept: 'application/json' } });
if (!r.ok) { console.error(`Kanavan lista ei ole julkinen tai osoite on väärä (HTTP ${r.status}). Ei lisätty.`); process.exit(2); }
const lista = await r.json();
const julkiset = lista.filter(x => x.privacy === 'public');
console.log(`Kanava ${k.seura}/${k.joukkue}: ${lista.length} tallennetta, joista julkisia ${julkiset.length}.`);
julkiset.slice(0, 5).forEach(x => console.log(`  ${String(x.start).slice(0, 10)}  ${x.title}`));
// Väärä joukkueen tunnus palauttaa tyhjän listan ilman virhettä
if (!julkiset.length && !pakota) { console.error('Kanavalla ei ole julkisia tallenteita. Tarkista osoite. Jos kanava on oikea mutta vielä tyhjä, lisää valinnalla --pakota.'); process.exit(3); }

const cfg = JSON.parse(fs.readFileSync(TIEDOSTO, 'utf8'));
cfg.veo.vastustajat ||= [];
let rivi = cfg.veo.vastustajat.find(x => (x.nimet || []).some(n => n.toLowerCase() === nimi.toLowerCase()));
if (!rivi) { rivi = { nimet: [nimi], kanavat: [] }; cfg.veo.vastustajat.push(rivi); }
if (rivi.kanavat.some(x => x.seura === k.seura && x.joukkue === k.joukkue)) { console.log(`Kanava on jo kirjastossa nimellä ${rivi.nimet.join(', ')}.`); process.exit(0); }
rivi.kanavat.push(k);
fs.writeFileSync(TIEDOSTO, JSON.stringify(cfg, null, 1) + '\n');
console.log(`Lisätty: ${nimi} → ${k.seura}/${k.joukkue}. Muista testit, commit ja push.`);
