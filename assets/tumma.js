/* Tumma ilme: yhteiset rivikomponentit kaikille sivuille (etusivu B, Turnaukset, Huuhkajaliiga, Sarjat).
   Ladataan matches.js:n jälkeen. Rivit avaavat ottelun tiedot -ikkunan: P15.matchHTML rekisteröi ottelun
   ja antaa data-mi-numeron, joka annetaan omalle button.match-elementille. */
const TK = (() => {
  const E = P15.esc;
  const WD = ['su', 'ma', 'ti', 'ke', 'to', 'pe', 'la'];
  const WDL = ['sunnuntai', 'maanantai', 'tiistai', 'keskiviikko', 'torstai', 'perjantai', 'lauantai'];
  const LOGO = new URL('logo-180.png', (document.currentScript && document.currentScript.src) || location.href).href;
  const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const today = () => ymd(new Date());
  const pvm = s => { const d = P15.parseDate(s); return `${WD[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}.`; };
  const lyh = n => P15.isOwn(n) ? String(n).replace(/^SJK-j\//, 'SJK ') : n;
  // SJK = oma logo, vastustaja = logo kirjastosta (P15.vLogo) tai lyhenne ympyrässä
  const tunnus = n => P15.isOwn(n) ? `<img src="${LOGO}" alt="" width="48" height="48">`
    : P15.vLogo(n) ? `<img src="${P15.vLogo(n)}" alt="" width="48" height="48" loading="lazy">`
    : `<span class="g-mono">${E((String(n).replace(/[^A-Za-zÅÄÖåäö0-9 ]/g, ' ').trim().split(/\s+/)[0] || '?').slice(0, 3).toUpperCase())}</span>`;
  const mi = (m, own, link) => (P15.matchHTML(m, { own, link }).match(/data-mi="(\d+)"/) || [])[1];
  const venue = m => (m.d && m.d.venue) || m.field || '';
  const tRow = (n, me) => `<span class="kb-tr${me ? ' me' : ''}">${tunnus(n)}<span>${E(lyh(n))}</span></span>`;

  // Tuleva peli: päivä vasemmalla, koti ylhäällä ja vieras alhaalla, kellonaika oikealla
  function upRow(m, o = {}) {
    const cap = o.cap !== undefined ? o.cap : venue(m);
    const d = m.date ? P15.parseDate(m.date) : null;
    return `<button type="button" class="match kb-up${m.live ? ' is-live' : ''}" data-mi="${mi(m, o.own, o.link)}" aria-label="Ottelun tiedot: ${E(m.home)} – ${E(m.away)}">
      <span class="kb-ud">${d ? `<small>${WD[d.getDay()]}</small><b>${d.getDate()}.${d.getMonth() + 1}.</b>` : '<small>päivä</small><b>avoin</b>'}</span>
      <span class="kb-um">${tRow(m.home, P15.isOwn(m.home))}${tRow(m.away, P15.isOwn(m.away))}${cap ? `<small>${E(cap)}</small>` : ''}</span>
      <span class="kb-ut">${m.live ? '<span class="g-live"><i></i>LIVE</span>' : E(m.time || '–')}</span></button>`;
  }
  // Oman joukkueen tulos: W, L, D tai '' (tuplapelissä voitettujen ja hävittyjen pelien määrä ratkaisee)
  function res(m, own) {
    const rr = P15.results(m, own), w = rr.filter(r => r.r === 'W').length, l = rr.filter(r => r.r === 'L').length;
    return !rr.length ? '' : w > l ? 'W' : l > w ? 'L' : 'D';
  }
  // Tulos: lasikortti, koti ylhäällä, maalit oikealla, voittaja kirkkaana, hienoinen tulosväri vasemmasta reunasta
  function resRow(m, o = {}) {
    if (!m.score && !m.live) return upRow(m, o);
    const r = m.live ? '' : res(m, o.own), sc = m.score || [[0, 0]], hw = sc.reduce((t, [h, a]) => t + (h > a) - (a > h), 0);
    const side = (n, i, win) => `<span class="kb-rr${win ? ' win' : ''}${P15.isOwn(n) ? ' me' : ''}">${tunnus(n)}<span class="kb-rn">${E(lyh(n))}</span><span class="kb-rs">${sc.map(g => `<b>${g[i]}</b>`).join('')}</span></span>`;
    const txt = { W: 'Voitto', L: 'Tappio', D: 'Tasapeli' }[r] || '';
    const cap = o.cap !== undefined ? o.cap : '';
    return `<button type="button" class="match kb-res ${r}${m.live ? ' is-live' : ''}" data-mi="${mi(m, o.own, o.link)}" aria-label="${E(m.home)} – ${E(m.away)} ${sc.map(g => g.join('–')).join(', ')}${txt ? ', ' + txt : ''}. Ottelun tiedot">
      <span class="kb-rt2">${side(m.home, 0, !m.live && hw > 0)}${side(m.away, 1, !m.live && hw < 0)}</span>
      <span class="kb-rx">${m.live ? `<span class="g-live"><i></i>LIVE</span>${P15.liveText(m) ? `<small>${E(P15.liveText(m))}</small>` : ''}` : `<small>${E(cap || 'Loppu')}</small>`}${m.veo ? `<span class="kb-veo">▶ Video${m.veoVastustaja ? '<small> · vastustajan kamera</small>' : ''}</span>` : ''}</span></button>`;
  }
  // Päiväotsikko: "Lauantai 5.12. · tapahtuma"
  const dayHead = (date, extra) => { if (!date) return `<h3 class="kb-dh">Päivä avoin${extra ? ` <span>· ${E(extra)}</span>` : ''}</h3>`;
    const x = P15.parseDate(date);
    return `<h3 class="kb-dh">${date === today() ? 'Tänään' : WDL[x.getDay()]} ${x.getDate()}.${x.getMonth() + 1}.${extra ? ` <span>· ${E(extra)}</span>` : ''}</h3>`; };
  // items: [{m, own, link, cap, extra}] valmiiksi järjestettyinä. Ryhmittely päivän (ja extra-tekstin) mukaan.
  // Pelatut lasikortteina, tulevat tiiviinä riveinä.
  function byDay(items, empty) {
    if (!items.length) return empty ? `<p class="kb-none">${empty}</p>` : '';
    let out = '', cur = null;
    for (const x of items) {
      const k = (x.m.date || '') + '|' + (x.extra || ''), glass = !!(x.m.score || x.m.live);
      if (k !== cur) { if (cur !== null) out += '</div>'; cur = k; out += dayHead(x.m.date, x.extra) + `<div class="kb-day${glass ? ' glass' : ''}">`; }
      out += glass ? resRow(x.m, x) : upRow(x.m, x);
    }
    return out + '</div>';
  }
  // Kauden luvut yhtenä rivinä (joukkueen yhteiset, ei yksilöitä)
  function kausi(items) {
    const rs = items.flatMap(x => P15.results(x.m, x.own)), c = r => rs.filter(x => x.r === r).length;
    const gf = rs.reduce((t, x) => t + x.f, 0), ga = rs.reduce((t, x) => t + x.g, 0);
    return rs.length ? `<div class="kb-kausi"><div><b>${rs.length}</b><small>Ottelut</small></div><div><b>${c('W')}</b><small>Voitot</small></div><div><b>${c('D')}</b><small>Tasapelit</small></div><div><b>${gf}–${ga}</b><small>Maalit</small></div></div>` : '';
  }
  // Tapahtumakortti listanäkymään: päivä vasemmalla, nimi ja tiedot keskellä, nuoli oikealla
  function evCard(o) {
    return `<a class="kb-ev${o.state ? ' ' + o.state : ''}" href="${o.href}">
      <span class="kb-evd">${o.d1 ? `<small>${E(o.d1)}</small>` : ''}<b>${E(o.d2 || '')}</b></span>
      <span class="kb-evm">${o.tag ? `<span class="kb-evtag">${o.tag}</span>` : ''}<b>${E(o.name)}</b>${o.sub ? `<small>${E(o.sub)}</small>` : ''}${o.chips && o.chips.length ? `<span class="kb-evc">${o.chips.join('')}</span>` : ''}</span>
      <span class="kb-chev" aria-hidden="true">›</span></a>`;
  }
  // Tapahtuman päivä kortin vasempaan laitaan: "LA" + "5.12." (myös "23.–24.5.")
  function evDate(dates, firstDate) {
    if (firstDate) { const d = P15.parseDate(firstDate), m = String(dates || '').match(/^(\d+)\.\s*–\s*(\d+)\.(\d+)\./);
      return { d1: WD[d.getDay()] + (m ? '–' : ''), d2: m ? `${m[1]}.–${m[2]}.${m[3]}.` : `${d.getDate()}.${d.getMonth() + 1}.`, year: d.getFullYear() }; }
    const m = String(dates || '').match(/^(\d+\.(?:\s*–\s*\d+\.)?\d+\.)(\d{4})?/);
    return { d1: '', d2: m ? m[1].replace(/\s/g, '') : String(dates || ''), year: m && m[2] ? +m[2] : null };
  }
  // Tila: live, today, next, past
  const state = ms => ms.some(m => m.live) ? 'live' : ms.some(m => m.date === today()) ? 'today' : ms.length && ms.every(m => !m.score) ? 'next' : 'past';
  const stateTag = s => s === 'live' ? '<i class="kb-ld"></i>Käynnissä' : s === 'today' ? 'Tänään' : s === 'next' ? 'Tulossa' : '';
  // Yksinkertainen hash-reititys: #id avaa tiedot, tyhjä = lista. Vierityskohta palautetaan listaan palatessa.
  function router(render) {
    let y = 0;
    const go = () => { const id = decodeURIComponent(location.hash.slice(1)); render(id); if (id) scrollTo(0, 0); else requestAnimationFrame(() => scrollTo(0, y)); };
    addEventListener('hashchange', go);
    document.addEventListener('click', e => { const a = e.target.closest('a[href^="#"]'); if (a && a.getAttribute('href').length > 1 && !location.hash) y = scrollY; }, true);
    go();
  }
  return { E, WD, ymd, today, pvm, lyh, tunnus, venue, upRow, resRow, res, byDay, dayHead, kausi, evCard, evDate, state, stateTag, router, LOGO };
})();
