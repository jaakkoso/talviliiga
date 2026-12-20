/* Yhteiset apurit otteluluetteloille (piirisarja, eerikkila). Data tulee kansion data.json-tiedostosta. */
const P15 = (() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MONTHS = ['tammikuu', 'helmikuu', 'maaliskuu', 'huhtikuu', 'toukokuu', 'kesäkuu', 'heinäkuu', 'elokuu', 'syyskuu', 'lokakuu', 'marraskuu', 'joulukuu'];
  const WD = ['su', 'ma', 'ti', 'ke', 'to', 'pe', 'la'];
  const LETTER = { W: 'V', D: 'T', L: 'H' };
  const isOwn = name => /^SJK(-j|-15|-j P2015)?(\/|$)/.test(name);
  // SJK-logo oman joukkueen nimen eteen, jotta omat pelit erottuvat listoista
  const LOGO = new URL('logo-180.png', (document.currentScript && document.currentScript.src) || location.href).href;
  // lyhyt = näytetään oma joukkue pelkkänä "SJK" (sivuilla, joilla on vain yksi oma joukkue)
  // Vastustajan logo kirjastosta (assets/logot/logot.js → window.P15_LOGOT), tyhjä jos ei ole
  const vLogo = n => { const id = !isOwn(n) && window.P15_LOGOT && window.P15_LOGOT[String(n || '').trim()]; return id ? new URL('logot/' + id + '.png', LOGO).href : ''; };
  const nimi = (n, lyhyt) => !isOwn(n) && vLogo(n) ? `<img class="tlogo" src="${vLogo(n)}" alt="" width="18" height="18" loading="lazy">${esc(n)}` : isOwn(n) ? `<img class="tlogo" src="${LOGO}" alt="" width="18" height="18"><span title="${esc(n)}">${lyhyt && n !== 'SJK-15' ? 'SJK' : esc(n)}</span>` : esc(n);
  const parseDate = s => { if (!s) return new Date(NaN); const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };

  // Tulos oman joukkueen näkökulmasta. own = oman joukkueen nimi; tyhjä = kumpi tahansa SJK-j.
  function results(m, own) {
    if (!m.score || m.live) return []; // keskeneräinen ottelu ei vielä tilastoihin
    const home = own ? m.home === own : isOwn(m.home);
    return m.score.map(([h, a]) => { const f = home ? h : a, g = home ? a : h; return { f, g, r: f > g ? 'W' : f < g ? 'L' : 'D' }; });
  }
  function summary(matches, own) {
    // Uusin ensin: päivä ja kellonaika laskevasti, tuplapelissä 2. peli ennen 1. peliä
    const rs = matches.filter(m => m.score).sort((a, b) => b.date.localeCompare(a.date) || (b.time || '').localeCompare(a.time || '')).flatMap(m => results(m, own).reverse());
    const c = r => rs.filter(x => x.r === r).length;
    return { p: rs.length, w: c('W'), d: c('D'), l: c('L'), gf: rs.reduce((s, x) => s + x.f, 0), ga: rs.reduce((s, x) => s + x.g, 0), form: rs.slice(0, 5) };
  }
  function summaryHTML(s) {
    return `<div class="stats">
      <div class="stat"><b>${s.p}</b><small>Ottelut</small></div>
      <div class="stat w"><b>${s.w}</b><small>Voitot</small></div>
      <div class="stat d"><b>${s.d}</b><small>Tasapelit</small></div>
      <div class="stat l"><b>${s.l}</b><small>Tappiot</small></div>
      <div class="stat"><b>${s.gf}–${s.ga}</b><small>Maalit</small></div>
    </div>
    ${s.form.length ? `<div class="form"><span class="lbl">Viimeisimmät <small>uusin vasemmalla</small></span>${s.form.map(x => `<span class="pip ${x.r}" title="${x.f}–${x.g}">${LETTER[x.r]}</span>`).join('')}</div>` : ''}`;
  }
  // Live-teksti: peli ja minuutti. Minuutti lasketaan pelikellosta haun jälkeen kuluneen ajan mukaan.
  function liveText(m) {
    const c = m.liveClock; let t = m.liveInfo || '';
    if (c) { let s = c.s + (c.on ? Math.max(0, (Date.now() - c.at) / 1000) : 0); if (c.max) s = Math.min(s, c.max); t += (t ? ' ' : '') + (c.max && s >= c.max ? 'päättyi' : (Math.floor(s / 60) + 1) + "'"); }
    return t;
  }
  // Uusi ilme: joukkueen tunnus. SJK = oma logo, vastustaja = logo kirjastosta tai lyhenne ympyrässä.
  const badge = n => {
    if (isOwn(n)) return `<img class="g-logo" src="${LOGO}" alt="" width="40" height="40">`;
    if (vLogo(n)) return `<img class="g-logo" src="${vLogo(n)}" alt="" width="40" height="40" loading="lazy">`;
    const w = String(n || '').replace(/[^A-Za-zÅÄÖåäö0-9 ]/g, ' ').trim().split(/\s+/)[0] || '?';
    return `<span class="g-mono" aria-hidden="true">${esc(w.slice(0, 3).toUpperCase())}</span>`;
  };
  const shortName = n => isOwn(n) && /^SJK-j\//.test(n) ? n.replace(/^SJK-j\//, 'SJK ') : n;
  // Ottelukortti tulostaulun tapaan: koti vasemmalla, tulos keskellä, vieras oikealla
  function matchHTML(m, opt = {}) {
    const d = parseDate(m.date);
    const rs = results(m, opt.own);
    const pv = m.date ? `${WD[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}.` : 'päivä avoin';
    const sc = m.live ? (m.score || [[0, 0]]) : m.score;
    const col = i => sc ? `<span class="g-s">${sc.map(x => `<span>${x[i]}</span>`).join('')}</span>` : '';
    const mid = m.live
      ? `<span class="g-live"><i></i>LIVE</span>${liveText(m) ? `<small>${esc(liveText(m))}</small>` : ''}`
      : m.score
      ? `<span class="g-fin">Loppu</span>${rs.length ? `<span class="g-pips">${rs.map(x => `<span class="pip ${x.r}">${LETTER[x.r]}</span>`).join('')}</span>` : ''}${m.note ? `<small>${esc(m.note)}</small>` : ''}`
      : `<span class="g-time">${m.time ? esc(m.time) : !m.date && m.ikkuna ? 'avoin' : '–'}</span><small>${!m.date && m.ikkuna ? 'pelataan ' + esc(m.ikkuna) : esc(pv)}</small>`;
    const sub = [m.score || m.live ? pv : '', opt.showSeries !== false ? m.series : '', opt.showTeam ? (opt.teamLabel || '') : ''].filter(Boolean).join(' · ');
    const mi = REG.push({ m, opt }) - 1;
    const team = (n, side) => `<span class="g-t ${side}${isOwn(n) ? ' me' : ''}">${badge(n)}<span class="g-n" title="${esc(n)}">${esc(shortName(n))}</span></span>`;
    return `<button type="button" class="match g${m.live ? ' is-live' : ''}" data-mi="${mi}" aria-label="Ottelun tiedot: ${esc(m.home)} – ${esc(m.away)}">
      ${sub ? `<span class="g-cap">${esc(sub)}</span>` : ''}
      <span class="g-row${sc ? '' : ' no-sc'}">${team(m.home, 'h')}${col(0)}<span class="g-mid">${mid}</span>${col(1)}${team(m.away, 'a')}</span>
      ${m.veo ? `<span class="g-foot"><span class="veo-tag"><b>▶</b> Video${m.veoVastustaja ? ' · vastustajan kamera' : ''}</span></span>` : ''}</button>`;
  }

  /* ---------- Ottelun tiedot -ikkuna ---------- */
  const REG = [];
  const BASE = (document.currentScript && document.currentScript.src) || location.href;
  let DETAILS = null;
  const loadDetails = () => DETAILS || (DETAILS = fetch(new URL('../piirisarja/ottelut.json', BASE), { cache: 'no-cache' }).then(r => r.ok ? r.json() : {}).catch(() => ({})));
  function dialogEl() {
    let dlg = document.getElementById('otteluDlg');
    if (dlg) return dlg;
    dlg = document.createElement('dialog'); dlg.id = 'otteluDlg'; dlg.className = 'mdlg';
    dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('[data-close]')) dlg.close(); });
    document.body.appendChild(dlg); return dlg;
  }
  async function openMatch(mi) {
    const { m, opt } = REG[mi]; const dlg = dialogEl();
    const d = parseDate(m.date), det = m.d || (m.pid ? (await loadDetails())[m.pid] : null);
    const rs = results(m, opt.own);
    const verdict = m.live ? `Käynnissä${liveText(m) ? ' · ' + esc(liveText(m)) : ''} · tilanne klo ${esc(m.live)}` : rs.length ? rs.map(x => ({ W: 'Voitto', D: 'Tasapeli', L: 'Tappio' })[x.r]).join(' · ') : '';
    const score = m.score ? m.score.map(([h, a]) => `${h}–${a}`).join(' · ') : 'vs';
    const meta = [m.date ? `${WD[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}` : `Pelipäivä sopimatta${m.ikkuna ? ' · pelataan ' + esc(m.ikkuna) : ''}`, (det && det.time) || m.time ? 'klo ' + esc((det && det.time) || m.time) : '', det && det.venue ? esc(det.venue) : ''].filter(Boolean).join(' · ');
    let goals = '';
    if (det && det.goals && det.goals.length) {
      let h = 0, a = 0; const nums = det.goals.some(g => g.no != null || g.og);
      goals = `<h3>Maalit</h3><ol class="gl-list">${det.goals.map(g => {
        if (g.side === 'h') h++; else a++;
        const team = g.side === 'h' ? m.home : m.away;
        const who = g.og ? 'oma maali' : g.no != null ? '#' + g.no : '–';
        return `<li class="${isOwn(team) ? 'me' : ''}"><span class="mn">${g.min}'</span><span class="tm">${isOwn(team) ? 'SJK' : esc(team)}</span>${nums ? `<span class="no">${who}</span>` : '<span class="no"></span>'}<span class="st">${h}–${a}</span></li>`;
      }).join('')}</ol>${nums ? '<p class="tl-note">Maalintekijät pelinumeroina.</p>' : ''}`;
    } else if (m.score) goals = `<p class="note">Maalien tarkempia tietoja ei ole saatavilla tästä ottelusta.</p>`;
    const link = m.pid ? `https://tulospalvelu.palloliitto.fi/match/${m.pid}/shotmap` : opt.link;
    dlg.innerHTML = `<div class="mdlg-in">
      <button type="button" class="mdlg-x" data-close aria-label="Sulje">×</button>
      <div class="mdlg-ser">${esc(m.series || '')}</div>
      <div class="mdlg-meta">${meta}</div>
      <div class="mdlg-score">
        <span class="t h ${isOwn(m.home) ? 'me' : ''}">${nimi(m.home)}</span>
        <span class="s">${score}</span>
        <span class="t a ${isOwn(m.away) ? 'me' : ''}">${nimi(m.away)}</span>
      </div>
      <div class="mdlg-sub">${[det && det.ht ? 'Puoliaika ' + esc(det.ht) : '', m.note ? esc(m.note) : '', verdict].filter(Boolean).join(' · ')}</div>
      ${m.veo ? `<a class="veo-big" href="${esc(m.veo)}" target="_blank" rel="noopener"><span>▶</span>Katso ottelu Veosta${m.veoVastustaja ? ' (vastustajan kamera)' : ''}</a>` : ''}
      ${goals}
      ${m.pid && (m.score || m.live) ? `<div class="pl-embed"><button type="button" class="btn pl-open" data-pid="${esc(m.pid)}">Maalintekijät ja kokoonpanot (Palloliitto)</button></div>` : ''}
      <div class="btns">${link ? `<a class="btn" href="${link}" target="_blank" rel="noopener">Lähde ↗</a>` : ''}</div>
    </div>`;
    // Palloliiton ottelusivu upotetaan vasta pyynnöstä: sisältö tulee suoraan Palloliitolta, sivustolle ei tallenneta nimiä
    const pb = dlg.querySelector('.pl-open');
    if (pb) pb.addEventListener('click', () => {
      const url = `https://tulospalvelu.palloliitto.fi/match/${encodeURIComponent(pb.dataset.pid)}`;
      pb.parentElement.innerHTML = `<div class="pl-frame"><iframe src="${url}" title="Ottelu Palloliiton tulospalvelussa" loading="lazy" referrerpolicy="no-referrer"></iframe></div>
        <p class="tl-note">Näkymä tulee suoraan Palloliiton tulospalvelusta. Jos se ei lataudu, <a href="${url}" target="_blank" rel="noopener">avaa ottelu Palloliiton sivulla ↗</a></p>`;
      dlg.querySelector('.pl-frame').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
  }
  document.addEventListener('click', e => { const b = e.target.closest('.match[data-mi]'); if (b) openMatch(+b.dataset.mi); });
  // Yleinen ikkuna muille sisällöille (esim. turnausmitalit)
  // Joukkueen kaikki ottelut (sarjataulukon rivistä): tuplapeleissä molemmat pelit, V/T/H joukkueen näkökulmasta
  const WDS = ['su', 'ma', 'ti', 'ke', 'to', 'pe', 'la'];
  function teamDialog(team, matches, note) {
    const ms = [...matches].filter(m => m.home === team || m.away === team).sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || (a.time || '99').localeCompare(b.time || '99'));
    const pip = r => r === 'W' ? '<span class="pip W">V</span>' : r === 'D' ? '<span class="pip D">T</span>' : '<span class="pip L">H</span>';
    const body = `<h2 class="jk-h">${nimi(team)}</h2><ol class="jk-list">${ms.map(m => {
      const p = parseDate(m.date), koti = m.home === team, vast = koti ? m.away : m.home;
      const tul = m.score ? m.score.map(([h, a]) => { const f = koti ? h : a, g = koti ? a : h; return `<span class="jk-s">${f}–${g} ${pip(f > g ? 'W' : f < g ? 'L' : 'D')}</span>`; }).join('') : `<span class="jk-s tuleva">${m.time ? 'klo ' + esc(m.time) : m.date ? '' : 'tulossa'}</span>`;
      return `<li class="${isOwn(vast) ? 'oma' : ''}"><span class="jk-d">${m.date ? `${WDS[p.getDay()]} ${p.getDate()}.${p.getMonth() + 1}.` : 'päivä avoin'}<br>${esc(m.time || '')}${m.field ? '<br>' + esc(m.field) : ''}</span><span class="jk-v">vs ${nimi(vast)}</span><span class="jk-r">${tul}</span></li>`;
    }).join('')}</ol><p class="note">${esc(note || 'Tulos joukkueen näkökulmasta, sen omat maalit ensin.')}</p>`;
    openDialog('Joukkueen ottelut', body);
  }
  function openDialog(title, body) {
    const dlg = dialogEl();
    dlg.innerHTML = `<div class="mdlg-in"><button type="button" class="mdlg-x" data-close aria-label="Sulje">×</button><div class="mdlg-ser">${esc(title)}</div>${body}</div>`;
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
  }
  // items: [{m, opt}] ; ryhmitellään kuukausittain, uusin ensin (tai vanhin ensin, jos asc)
  function listHTML(items, asc) {
    items = [...items].sort((a, b) => asc ? a.m.date.localeCompare(b.m.date) || (a.m.time || '').localeCompare(b.m.time || '') : b.m.date.localeCompare(a.m.date) || (b.m.time || '').localeCompare(a.m.time || ''));
    const groups = [];
    for (const it of items) {
      const d = parseDate(it.m.date), k = d.getFullYear() + '-' + d.getMonth();
      let g = groups[groups.length - 1];
      if (!g || g.k !== k) { g = { k, label: MONTHS[d.getMonth()] + ' ' + d.getFullYear(), items: [] }; groups.push(g); }
      g.items.push(it);
    }
    return groups.map(g => `<div class="month"><h3>${g.label}</h3>${g.items.map(it => matchHTML(it.m, it.opt)).join('')}</div>`).join('');
  }
  const store = {
    get(k, d) { try { const v = localStorage.getItem('p2015:' + k); return v == null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('p2015:' + k, v); } catch (e) { } },
  };
  // Sarjataulukko; oma joukkue korostetaan
  // Jatkoon pääsy: opt.jatko = [{ sijat: [1, 2], nimi: 'P12 Ykkönen', tyyli: 'ylos' }, …]
  const vyohyke = (jatko, pos) => (jatko || []).find(j => j.sijat.includes(+pos));
  function tableHTML(t, opt = {}) {
    if (!t || !t.rows || !t.rows.length) return '';
    const empty = t.rows.every(r => r.o === 0);
    return `<div class="tbl">
      <div class="tbl-head"><b>${esc(t.name)}</b>${t.url ? `<a href="${t.url}" target="_blank" rel="noopener">${esc(t.urlLabel || 'Palloliitto')} ↗</a>` : ''}</div>
      <div class="tbl-scroll"><table>
        <thead><tr><th class="pos">#</th><th class="tn">Joukkue</th><th>O</th><th>V</th><th>T</th><th>H</th><th>Maalit</th><th>ME</th><th>P</th></tr></thead>
        <tbody>${t.rows.map(r => { const vy = vyohyke(opt.jatko, r.pos); return `<tr class="${isOwn(r.team) ? 'own' : ''}${opt.teamClick ? ' clickable' : ''}${vy ? ' vy-' + vy.tyyli : ''}"${vy ? ` title="${esc(vy.nimi)}"` : ''} ${opt.teamClick ? `data-team="${esc(r.team)}" tabindex="0" role="button" aria-label="Näytä joukkueen ${esc(r.team)} ottelut"` : ''}><td class="pos">${r.pos}</td><td class="tn">${nimi(r.team, opt.lyhyt)}${opt.teamClick ? ' <span class="tn-more" aria-hidden="true">›</span>' : ''}</td><td>${r.o}</td><td>${r.v}</td><td>${r.t}</td><td>${r.h}</td><td>${r.gf}–${r.ga}</td><td>${r.gf - r.ga > 0 ? '+' : ''}${r.gf - r.ga}</td><td class="pts">${r.p}</td></tr>`; }).join('')}</tbody>
      </table></div>
      ${opt.jatko && opt.jatko.length ? `<div class="vy-selite">${opt.jatko.map(j => `<span class="vy-${esc(j.tyyli)}"><i></i>${esc(j.sijat.length > 1 ? j.sijat[0] + '.–' + j.sijat[j.sijat.length - 1] + '.' : j.sijat[0] + '.')} ${esc(j.nimi)}</span>`).join('')}</div>` : ''}
      ${empty ? '<p class="note">Sarja ei ole vielä alkanut.</p>' : ''}
    </div>`;
  }
  async function load(url) { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) throw new Error(r.status); return r.json(); }
  // Ottelun ikkuna mistä tahansa (esim. etusivun nostokortti): rekisteröi ottelu ja avaa
  function showMatch(m, opt = {}) { openMatch(REG.push({ m, opt }) - 1); }
  return { showMatch, teamDialog, nimi, vLogo, liveText, esc, results, summary, summaryHTML, matchHTML, listHTML, tableHTML, store, load, isOwn, parseDate, openDialog };
})();
