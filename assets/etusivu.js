/* Etusivu B: NBA-sovelluksen Home- ja Games-näkymien rakenne SJK:n värein.
   Sama data kuin nykyisellä etusivulla (piirisarja, eerikkila, turnaukset). Ei nimiä, ei kuvia lapsista. */
(async () => {
  const $ = id => document.getElementById(id), E = P15.esc;
  const WD = ['su', 'ma', 'ti', 'ke', 'to', 'pe', 'la'];
  const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const TODAY = ymd(new Date());
  let piiri, eer, turn;
  try { [piiri, eer, turn] = await Promise.all(['piirisarja/data.json', 'eerikkila/data.json', 'turnaukset/data.json'].map(P15.load)); }
  catch (e) { $('hero').innerHTML = '<p class="note">Tietoja ei saatu ladattua. Tarkista verkkoyhteys ja päivitä sivu.</p>'; return; }

  /* --- Kaikki ottelut (kuten nykyisellä etusivulla) --- */
  const title = s => String(s).toLowerCase().replace(/(^|\s)(\S)/g, (a, b, c) => b + c.toUpperCase()).replace(/\bP(\d+)/g, 'P$1');
  const league = piiri.teams.flatMap(t => t.matches.map(m => ({ m, own: t.name, kind: 'sarja', level: title(m.series) })))
    .concat(((piiri.karsinta && piiri.karsinta.groups) || []).flatMap(g => g.matches.filter(m => m.date && (m.home === g.team || m.away === g.team)).map(m => ({ m: { ...m, series: piiri.karsinta.name }, own: g.team, kind: 'sarja', level: piiri.karsinta.name }))));
  const hh = eer.events.flatMap(ev => ev.matches.map(m => ({ m: { ...m, series: `Huuhkajaliiga · ${ev.name}` }, own: ev.team, kind: 'hh' })));
  const tour = turn.events.flatMap(ev => ev.teams.flatMap(t => t.matches.map(m => ({ m: { ...m, series: `${ev.name} · ${t.level}` }, own: t.name, kind: 'turnaus', link: ev.link }))));
  const all = [...league, ...hh, ...tour].filter(x => x.m.date);
  const played = all.filter(x => x.m.score);
  const page = x => x.kind === 'hh' ? 'eerikkila/' : x.kind === 'turnaus' ? 'turnaukset/' : 'piirisarja/';
  const byTime = (a, b) => a.m.date.localeCompare(b.m.date) || (a.m.time || '').localeCompare(b.m.time || '');
  const startOf = m => { const [h, mi] = (m.time || '').split('.').map(Number), d = P15.parseDate(m.date); return Number.isFinite(h) ? new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, mi || 0) : null; };
  const pvm = s => { const d = P15.parseDate(s); return `${WD[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}.`; };

  /* --- Tapahtumapallot (mallin pelaajapallojen paikalla; sisällä päivämäärä, ei kuvia) --- */
  const evDate = ev => { const m = String(ev.dates || '').match(/^(\d+)\.(?:–\d+\.)?(\d+)\.(\d{4})/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
  const st = (ms, d) => ms.some(m => m.live) ? 'live' : d === TODAY ? 'today' : d > TODAY ? 'next' : 'past';
  const stories = [];
  const kars = piiri.karsinta;
  if (kars) { const ms = kars.groups.flatMap(g => g.matches.filter(m => m.date && (m.home === g.team || m.away === g.team))); const nx = ms.filter(m => m.date >= TODAY).sort((a, b) => a.date.localeCompare(b.date))[0];
    if (nx) stories.push({ label: title(kars.name).replace(/^P12 /, ''), d: nx.date, s: st(ms.filter(m => m.date === nx.date), nx.date), href: 'piirisarja/', sub: 'sarja' }); }
  for (const ev of turn.events) { const ms = ev.teams.flatMap(t => t.matches); const d = (ms.map(m => m.date).sort()[0]) || evDate(ev); if (d) stories.push({ label: ev.name, d, s: st(ms, d), href: 'turnaukset/', sub: 'turnaus' }); }
  for (const ev of eer.events) { const d = ev.matches.map(m => m.date).sort()[0]; if (d) stories.push({ label: 'Huuhkajaliiga ' + ev.name.toLowerCase(), d, s: st(ev.matches.filter(m => m.date === TODAY), d), href: 'eerikkila/', sub: 'liiga' }); }
  const rank = { live: 0, today: 1, next: 2, past: 3 };
  stories.sort((a, b) => rank[a.s] - rank[b.s] || (a.s === 'past' ? b.d.localeCompare(a.d) : a.d.localeCompare(b.d)));

  /* --- Nostokortti: live-peli, muuten seuraava peli, muuten viimeisin tulos --- */
  const live = all.filter(x => x.m.live);
  const future = all.filter(x => !x.m.score && !x.m.live && startOf(x.m) && startOf(x.m) > Date.now() - 5 * 60000).sort((a, b) => startOf(a.m) - startOf(b.m));
  const last = [...played].sort((a, b) => byTime(b, a))[0];
  const heroX = live[0] || future[0] || last;
  const tunnus = TK.tunnus, lyh = TK.lyh;
  // Pitkä nimi (esim. WFA 2016 YJ3) pienemmällä ja enintään kahdelle riville
  const bn = n => { const t = lyh(n); return `<b${t.length > 10 ? ' class="pitka"' : ''}>${E(t)}</b>`; };
  function hero() {
    if (!heroX) { $('hero').hidden = true; return; }
    const m = heroX.m, isLive = !!m.live, isNext = !isLive && !m.score;
    const tag = isLive ? '<span class="kb-tag live"><i></i>LIVE</span>' : isNext ? '<span class="kb-tag">Seuraava peli</span>' : '<span class="kb-tag">Viimeisin tulos</span>';
    let when;
    if (isNext) { const min = Math.max(0, Math.round((startOf(m) - Date.now()) / 60000)), same = new Date().toDateString() === startOf(m).toDateString();
      when = min < 36 * 60 ? `alkuun ${min < 60 ? min + ' min' : Math.floor(min / 60) + ' h ' + (min % 60) + ' min'}` : '';
      const huom = new Date(); huom.setDate(huom.getDate() + 1);
      var paiva = same ? `Tänään <small>${pvm(m.date)}</small>` : ymd(huom) === m.date ? `Huomenna <small>${pvm(m.date)}</small>` : pvm(m.date); }
    else when = `${pvm(m.date)}${m.time ? ' klo ' + E(m.time) : ''}`;
    const sc = isLive ? (m.score || [[0, 0]]) : m.score;
    const mid = sc ? `<span class="kb-hs">${sc[0][0]}</span><span class="kb-hm">${isLive ? `<i></i>${E(P15.liveText(m) || 'käynnissä')}` : 'Loppu'}</span><span class="kb-hs">${sc[0][1]}</span>` : `<span class="kb-hwhen"><span class="kb-hday">${paiva}</span><span class="kb-hm big">${E(m.time || '–')}</span></span>`;
    const venue = (m.d && m.d.venue) || m.field || '';
    const ser = String(m.series || '').split(' · ');
    $('hero').innerHTML = `<a class="kb-board" href="${page(heroX)}">
        <span class="kb-board-top">${tag}<span>${when}</span></span>
        <span class="kb-board-row"><span class="kb-bt">${tunnus(m.home)}${bn(m.home)}</span><span class="kb-bmid">${mid}</span><span class="kb-bt">${tunnus(m.away)}${bn(m.away)}</span></span>
        <span class="kb-board-foot"><span><b>${E(ser[0])}</b>${E([ser.slice(1).join(' · '), venue].filter(Boolean).join(' · ')) ? ' · ' + E([ser.slice(1).join(' · '), venue].filter(Boolean).join(' · ')) : ''}</span><span class="kb-chev" aria-hidden="true">›</span></span>
      </a>`;
  }
  hero(); if (heroX && (!heroX.m.score || heroX.m.live)) setInterval(hero, 30000);
  // Live- tai pelattu peli: nostokortti avaa ottelun tiedot (maalit minuutteineen pelinumeroina), tuleva peli avaa sarjan sivun
  $('hero').addEventListener('click', e => { if (!heroX || !(heroX.m.live || heroX.m.score) || !P15.showMatch) return; e.preventDefault(); P15.showMatch(heroX.m, { own: heroX.own }); });

  const TYYPPI = { sarja: 'sarja', turnaus: 'turnaus', liiga: 'Huuhkajaliiga' };
  const ball = s => { const d = P15.parseDate(s.d);
    return `<a class="kb-story ${s.s}" href="${s.href}"><span class="kb-ring"><span class="kb-dot"><small>${WD[d.getDay()]}</small><b>${d.getDate()}.${d.getMonth() + 1}.</b></span></span>${s.s === 'live' ? '<span class="kb-live">LIVE</span>' : s.s === 'today' ? '<span class="kb-live today">TÄNÄÄN</span>' : ''}<span class="kb-lbl">${E(s.label)}</span><span class="kb-typ">${TYYPPI[s.sub] || ''}</span></a>`; };
  // Nostokortin pelin tapahtuma ei toistu palloissa (sama sivu ja sama päivä)
  const heroKey = heroX ? page(heroX) + '|' + heroX.m.date : '';
  const tulossa = stories.filter(s => s.s !== 'past' && s.href + '|' + s.d !== heroKey), pelattu = stories.filter(s => s.s === 'past').slice(0, 6);
  const grp = (title, list, cls) => list.length ? `<div class="kb-sgrp ${cls}"><h3 class="kb-sh">${title}</h3><div class="kb-srow">${list.map(ball).join('')}</div></div>` : '';
  $('stories').innerHTML = grp('Tulossa', tulossa, 'up') + grp('Viimeisimmät', pelattu, 'past');

  /* --- Listat päivittäin ryhmiteltyinä (NBA:n Games-näkymän tapaan). Nostokortin peli ei toistu. --- */
  const dayHead = (d, ev) => { const x = P15.parseDate(d), wd = ['sunnuntai', 'maanantai', 'tiistai', 'keskiviikko', 'torstai', 'perjantai', 'lauantai'][x.getDay()];
    return `<h3 class="kb-dh">${d === TODAY ? 'Tänään' : wd} ${x.getDate()}.${x.getMonth() + 1}.${ev ? ` <span>· ${E(ev)}</span>` : ''}</h3>`; };
  const grouped = (items, emptyText, row = card) => { if (!items.length) return `<p class="kb-none">${emptyText}</p>`; let out = '', cur = '';
    for (const x of items) { const k = x.m.date + '|' + evName(x); if (k !== cur) { if (cur) out += '</div>'; cur = k; out += dayHead(x.m.date, evName(x)) + `<div class="kb-day${row === card ? '' : ' glass'}">`; } out += row(x); }
    return out + '</div>'; };
  // Päivä ja tapahtuma ovat ryhmän otsikossa, joten rivillä näkyy vain taso (esim. P2015 · Haaste)
  const evName = x => String(x.m.series || '').split(' · ')[0], rest = x => String(x.m.series || '').split(' · ').slice(1).join(' · ');
  const card = x => P15.matchHTML(x.m, { own: x.own, link: x.link, showSeries: false }).replace(/<span class="g-cap">[\s\S]*?<\/span>/, '').replace('<span class="g-row', (rest(x) ? `<span class="g-cap">${E(rest(x))}</span>` : '') + '<span class="g-row');
  const upcoming = [...live, ...future].filter(x => x !== heroX).slice(0, 6);
  // Tulevat pelit: päivä vasemmalla, oma joukkue aina ensin värimerkillä, kellonaika oikealla.
  // Rivi avaa saman ottelun tiedot -ikkunan (matchHTML rekisteröi ottelun ja antaa data-mi-numeron).
  const upRow = x => TK.upRow(x.m, { own: x.own, link: x.link, cap: [rest(x), TK.venue(x.m)].filter(Boolean).join(' · ') });
  let upHTML = '', upCur = null;
  for (const x of upcoming) { if (evName(x) !== upCur) { if (upCur !== null) upHTML += '</div>'; upCur = evName(x); upHTML += `<h3 class="kb-dh">${E(upCur)}</h3><div class="kb-day">`; } upHTML += upRow(x); }
  $('upcoming').innerHTML = upcoming.length ? upHTML + '</div>' : '<p class="kb-none">Ei muita tulevia pelejä tiedossa.</p>';
  const recent = [...played].sort((a, b) => byTime(b, a)).filter(x => x !== heroX);
  const lastDays = [...new Set(recent.map(x => x.m.date))].slice(0, 2);
  // Tulokset: koti ylhäällä, vieras alhaalla, maalit oikealla, voittaja kirkkaana.
  // Kortin hienoinen hehku kertoo oman joukkueen tuloksen (vihreä voitto, punainen tappio, keltainen tasapeli).
  const resRow = x => TK.resRow(x.m, { own: x.own, link: x.link, cap: rest(x) });
  $('latest').innerHTML = grouped(recent.filter(x => lastDays.includes(x.m.date)).slice(0, 6), 'Ei vielä tuloksia.', resRow);

  /* --- Joukkue: kauden luvut yhtenä rivinä ja karsinnan taulukot --- */
  const rs = played.flatMap(x => P15.results(x.m, x.own)), cnt = r => rs.filter(x => x.r === r).length;
  const gf = rs.reduce((t, x) => t + x.f, 0), ga = rs.reduce((t, x) => t + x.g, 0);
  $('kausi').innerHTML = `<div><b>${rs.length}</b><small>Ottelut</small></div><div><b>${cnt('W')}</b><small>Voitot</small></div><div><b>${cnt('D')}</b><small>Tasapelit</small></div><div><b>${gf}–${ga}</b><small>Maalit</small></div>`;
  // Sarjataulukot ovat Sarjat-sivulla, etusivulla vain kauden luvut ja linkit

  /* --- Yläosan tekstivälilehdet: korostus seuraa vieritystä --- */
  const tabs = [...document.querySelectorAll('.kb-tabs a')], secs = ['uusimmat', 'pelit', 'tulokset', 'joukkue'].map($);
  const mark = () => { const y = innerHeight * 0.3; let cur = secs[0];
    for (const s of secs) if (s.getBoundingClientRect().top <= y) cur = s;
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) cur = secs[secs.length - 1];
    tabs.forEach(a => a.toggleAttribute('aria-current', a.getAttribute('href') === '#' + cur.id)); };
  addEventListener('scroll', mark, { passive: true }); addEventListener('resize', mark); mark();

  $('updated').textContent = `Tulokset Palloliiton ja turnausten tulospalveluista, päivitetty ${piiri.updated.split('-').reverse().map(Number).join('.')}.`;
})();
