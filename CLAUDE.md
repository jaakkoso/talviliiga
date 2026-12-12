# P2015 tulokset – ohje Claudelle

Tätä sivustoa (https://p2015-tulokset.sjk-juniorit.fi/) ylläpidetään kahdesta paikasta: **Claude-sovelluksen keskustelusta** (pilvi) ja **Claude Codesta Mac minillä**. Molemmat lukevat tämän tiedoston. Kieli: suomi.

## Yksi totuus: GitHub

- Ainoa ajantasainen versio on **GitHub `jaakkoso/talviliiga`, haara `main`**. Kaikki muutokset kulkevat sen kautta.
- **Aina ennen lukemista tai muokkausta:** `git pull --rebase`. Älä luota aiemmin luettuun tiedostoon, sillä toinen ympäristö tai automaatio on voinut muuttaa sitä.
- **Heti muutoksen jälkeen:** testit (`node scripts/paivitys/testi.mjs`), commit ja `git push`. Älä jätä muutoksia committaamatta tai pushaamatta.
- Jos push hylätään: `git pull --rebase` ja uudestaan. **Ei koskaan `--force`.**
- Julkaisu tapahtuu GitHub Actionsilla (`julkaise.yml`) jokaisesta pushista. Peruttu ("cancelled") ajo on normaali, kun uudempi push ohitti sen.

## Työkopiot Mac minillä

| Kansio | Käyttö |
|---|---|
| `~/p2015-tulokset` | **Automaation kopio, älä muokkaa käsin.** LaunchAgent `fi.p2015.tulospaivitys` ja `live.sh` tekevät siinä `git reset --hard` ja `git checkout --`, jolloin tallentamattomat muutokset katoavat. |
| `~/Projektit/p2015-tulokset` | **Claude Coden työkopio.** Kloonaa kerran: `git clone https://github.com/jaakkoso/talviliiga.git ~/Projektit/p2015-tulokset` |
| `~/p2015-ravinto-tyo` | Vanha kopio ilman git-historiaa. Ei käytössä, älä muokkaa. |

Lokit: `~/Library/Logs/p2015-tulospaivitys.log` (2 h välein) ja `~/Library/Logs/p2015-live.log` (pelipäivien livehaku).

## Automaatio pushaa itse

- Mac mini committaa `piirisarja/`, `eerikkila/`, `turnaukset/` ja `scripts/paivitys/tila-*.json` -tiedostoja: kahden tunnin välein ja pelipäivinä jopa parin minuutin välein ("Live-tulokset …", "Palloliiton tulokset päivitetty …").
- Kun muokkaat näitä datatiedostoja käsin (esim. Veo-linkit, tulokset viesteistä): pull juuri ennen muokkausta, tee pieni muutos ja pushaa heti. Haku säilyttää käsin lisätyt Veo-linkit ja nimikkeet.
- Koodimuutos hakuun (`scripts/paivitys/*.mjs`) tulee Mac minille voimaan seuraavalla ajolla, kun automaatio pullaa.

## Pysyvät säännöt

- **Ei pelaajien nimiä** sivulle, vain pelinumerot. Ei evästeitä eikä seurantaa.
- Toimitsijoiden PIN-koodit näkyvät vain tulostettavalla toimitsijakortilla, ylläpidon PIN ei koskaan. Älä kirjoita salasanoja tai PIN-koodeja kenttiin käyttäjän puolesta.
- Kehitystilastoissa ei mainita joukkueiden värejä.
- Palloliiton tulospalvelu (Cloudflare) on tavoitettavissa vain Mac miniltä tai Mac minin Chromesta, ei GitHubista eikä pilvestä. Älä kierrä Cloudflarea.
- Sofor-materiaalia ei käsitellä Mac minillä.

## Veo-kanavat

- **Oma:** SJK-juniorit ry, joukkue sjk-p2015 (`config/lahteet.json` → `veo.kanava`). Live-linkkien kamera-uuid `1c3f7320-…`.
- **VPS Juniorit:** usein vastustaja, ja silloin kuvataan usein VPS:n kameralla. Live-linkkien kamera-uuid `e00b9ce6-…`. Linkki tältä kameralta → ottelulle `veoVastustaja: true`.
- Uuden Veo-linkin kuuluvan ottelun voi päätellä linkin aikaleimasta (`@` jälkeen millisekunteina, UTC): se luodaan yleensä pari minuuttia ennen alkua.
- Lista: `veo.kamerat`. VPS:n kanavan osoite puuttuu vielä vastustajalistasta (`veo.vastustajat`).

## Rakenne lyhyesti

- `config/lahteet.json`: lähteet (piirisarjat, karsinta, Huuhkajaliiga, turnaukset: `oma`, `fudisturnaus`, `vpsapi` …)
- `*/data.json`: sivujen data. `assets/`: yhteinen ilme ja koodi (`matches.js`, `home.js`, `site.css`). Kun muutat assets-tiedostoa, nosta `?v=`-versio HTML-sivuilla.
- `scripts/paivitys/`: haku (`paivita.mjs`) ja jäsennys (`jasennys.mjs`) testeineen (`testi.mjs`). `scripts/kotikone/`: Mac minin ajastus ja livehaku.
- Tarkemmin: `README.md`.
