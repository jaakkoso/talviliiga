/* Uusi ilme, vaihe 3: kelluva alavalikko kuvakkein (puhelin ja kapea näyttö).
   Kootaan sivun ylävalikosta (.menu), joten linkit ja aktiivinen sivu pysyvät yhdessä paikassa. */
(function () {
  var menu = document.querySelector('.menu .menu-in');
  if (!menu) return;
  var I = {
    koti: '<path d="M4 10.5 12 4l8 6.5V20h-5.2v-5.6H9.2V20H4z"/>',
    turnaukset: '<path d="M8 4h8v5.5a4 4 0 0 1-8 0z"/><path d="M8 6.5H5.2A2.8 2.8 0 0 0 8 10.6M16 6.5h2.8a2.8 2.8 0 0 1-2.8 4.1M12 13.5V17M8.5 20h7M9.5 17h5"/>',
    huuhkajaliiga: '<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M9 3v4M15 3v4M9.5 14h1M13.5 14h1M9.5 17h1"/>',
    sarjat: '<path d="M5.5 20v-8M10 20V5M14.5 20v-6M19 20V9"/>',
    somekuva: '<path d="M4 8.5h3.2L9 6h6l1.8 2.5H20V19H4z"/><circle cx="12" cy="13.5" r="3.3"/>'
  };
  var LYHYT = { huuhkajaliiga: 'H-liiga' };
  var nav = document.createElement('nav');
  nav.className = 'tabbar';
  nav.setAttribute('aria-label', 'Päävalikko');
  [].forEach.call(menu.querySelectorAll('a'), function (a) {
    var k = a.textContent.trim().toLowerCase();
    var b = document.createElement('a');
    b.href = a.getAttribute('href');
    if (a.hasAttribute('aria-current')) b.setAttribute('aria-current', 'page');
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + (I[k] || I.koti) + '</svg><span>' + (LYHYT[k] || a.textContent.trim()) + '</span>';
    b.title = a.textContent.trim();
    nav.appendChild(b);
  });
  document.body.appendChild(nav);
  document.documentElement.classList.add('has-tabbar');
  // iOS (erityisesti kotinäytön sovellus): position:fixed + bottom voi jäädä vierityksen tai sovellukseen palaamisen jälkeen
  // keskelle näyttöä. Valikko pidetään CSS:n bottom-kiinnityksessä, ja vain jos sen todellinen paikka poikkeaa näkyvän
  // alueen (visualViewport) alareunasta, sitä siirretään translateY:llä erotuksen verran. Ilman vikaa siirto on 0.
  var koetin = document.createElement('div');
  koetin.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding-bottom:env(safe-area-inset-bottom,0px)';
  document.body.appendChild(koetin);
  var dy = 0;
  function kiinnita() {
    var vv = window.visualViewport; if (!vv || getComputedStyle(nav).display === 'none') return;
    var turva = parseFloat(getComputedStyle(koetin).paddingBottom) || 0;
    var r = nav.getBoundingClientRect();
    var tavoite = vv.offsetTop + vv.height - 10 - turva;
    var uusi = Math.round(dy + tavoite - r.bottom);
    // Varmistus: siirto ei koskaan vie valikkoa näkyvän alueen ulkopuolelle
    if (Math.abs(uusi) > vv.height * 0.8) uusi = 0;
    if (Math.abs(uusi - dy) < 2) return;
    dy = uusi;
    nav.style.transform = dy ? 'translateX(-50%) translateY(' + dy + 'px)' : '';
  }
  setTimeout(kiinnita, 0);
  if (window.visualViewport) { visualViewport.addEventListener('resize', kiinnita); visualViewport.addEventListener('scroll', kiinnita); }
  window.addEventListener('scroll', kiinnita, { passive: true });
  window.addEventListener('resize', kiinnita);
  window.addEventListener('pageshow', kiinnita);
  window.addEventListener('orientationchange', function () { setTimeout(kiinnita, 300); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) setTimeout(kiinnita, 50); });
  // Live-pallo: etusivun skripti lisää sen ylävalikkoon, peilataan se alavalikkoon
  new MutationObserver(function () {
    [].forEach.call(menu.querySelectorAll('a'), function (a, i) {
      var t = nav.children[i];
      if (t && a.querySelector('.live-dot') && !t.querySelector('.live-dot')) t.insertAdjacentHTML('beforeend', '<i class="live-dot" aria-label="käynnissä"></i>');
    });
  }).observe(menu, { childList: true, subtree: true });
})();
/* Yläpalkin Päivitä-nappi: lataa sivun ja sen uusimman version (uusi osoite ohittaa puhelimen välimuistin) */
document.addEventListener('click', function (e) {
  var b = e.target.closest && e.target.closest('[data-paivita]'); if (!b) return;
  b.classList.add('pyorii');
  location.replace(location.pathname + '?p=' + Date.now() + location.hash);
});
