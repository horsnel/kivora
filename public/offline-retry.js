// v5.30.55 — offline page wiring, as an EXTERNAL script.
//
// Why external: the CSP the platform minted for HTML responses
// (script-src 'self' + a bootstrap hash, NO 'unsafe-inline') silently
// blocked the old page's inline onclick handler and inline <script> block —
// the Retry button did nothing and auto-recover never fired. script-src
// 'self' allows this file everywhere: the direct asset serve AND the
// service-worker Cache Storage serve alike. Wired via id, not onclick.
(function () {
  var btn = document.getElementById('retry')
  if (btn) btn.addEventListener('click', function () { location.reload() })
  // Auto-recover (kept from the v5.30.44 design, silent per the mockup's
  // minimal layout): reload as soon as the network is back.
  window.addEventListener('online', function () { location.reload() })
})()
