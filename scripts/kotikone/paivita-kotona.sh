#!/bin/bash
# Kotikoneen ajastettu haku: Palloliiton tulokset, taulukot ja ottelutiedot → sivusto.
cd "$(dirname "$0")/../.." || exit 1
echo "== $(date '+%-d.%-m.%Y %H.%M') =="
git pull -q --rebase || { git rebase --abort 2>/dev/null; git fetch -q && git reset -q --hard origin/main; }
cd scripts/paivitys
[ -d node_modules ] || npm install --no-audit --no-fund --silent
node testi.mjs >/dev/null || { echo "Jäsennystesti epäonnistui, haku ohitetaan."; exit 1; }
[ -d "/Applications/Google Chrome.app" ] && export SELAIN=chrome
PAIVITA=palloliitto node paivita.mjs
cd ../..
rm -f scripts/paivitys/varoitukset.txt
if [ -n "$(git status --porcelain piirisarja eerikkila assets/logot scripts/paivitys/tila-palloliitto.json)" ]; then
  git add piirisarja eerikkila assets/logot scripts/paivitys/tila-palloliitto.json
  git -c user.name="Tulospäivitys (kotikone)" -c user.email="tulospaivitys@users.noreply.github.com" \
    commit -q -m "Palloliiton tulokset päivitetty $(date '+%-d.%-m.%Y klo %H.%M')"
  for i in 1 2 3; do git push -q && { echo "Viety sivustolle."; break; }; git pull -q --rebase -X theirs || { git rebase --abort; git pull -q --rebase; }; sleep 5; done
else
  echo "Ei muutoksia."
fi

# Huuhkajaliigan ja fudisturnaus-turnausten pelipäivinä käynnistetään live-haku taustalle (se lopettaa itse, kun päivän pelit ovat ohi)
TANAAN=$(date +%Y-%m-%d)
if python3 -c "import json,sys;c=json.load(open('config/lahteet.json'));sys.exit(0 if any(h['alku']<=sys.argv[1]<=h['loppu'] for h in c.get('huuhkajaliiga',[])) or any(t.get('paiva')==sys.argv[1] and t.get('tyyppi') in ('fudisturnaus','vpsapi') and not t.get('valmis') for t in c.get('turnaukset',[])) or any(m.get('date')==sys.argv[1] and g['team'] in (m['home'],m['away']) for g in (json.load(open('piirisarja/data.json')).get('karsinta') or {}).get('groups',[]) for m in g['matches']) else 1)" "$TANAAN"; then
  nohup perl -MPOSIX -e 'POSIX::setsid(); exec @ARGV' scripts/kotikone/live.sh >> "$HOME/Library/Logs/p2015-live.log" 2>&1 &
  echo "Live-haku käynnistetty taustalle (loki ~/Library/Logs/p2015-live.log)."
fi
