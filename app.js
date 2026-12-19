/* Teeter: start-up. Load the saved game, show the title, keep it offline, and pick up new versions between towers. */
'use strict';
const APP_VERSION = '1.0.0';

let UPDATE_READY = false, lastUpdateCheck = 0;
const busyNow = () => !!SHEET || (UI.screen === 'run' && RUN && RUN.phase === 'tower');
async function checkForUpdate() {
  if (UPDATE_READY || !/^https?:$/.test(location.protocol) || /[?&]nosw/.test(location.search) || Date.now() - lastUpdateCheck < 60000) return;
  lastUpdateCheck = Date.now();
  try {
    const r = await fetch('app.js', { cache: 'no-store' });
    const m = /APP_VERSION = '([^']+)'/.exec(r.ok ? await r.text() : '');
    if (m && m[1] !== APP_VERSION) { UPDATE_READY = true; if (!busyNow()) { saveAll(); location.reload(); } }
  } catch (e) { /* offline */ }
}
function boot() {
  loadAll();
  applyTheme();
  UI.screen = 'home';
  $('#app').addEventListener('click', onAppClick);
  render();
  window.addEventListener('resize', () => { if (P.view && UI.screen === 'run' && document.contains(P.view.cv)) { P.view.resize(); wake(); } if (HERO) HERO.tv.resize(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveAll(); else checkForUpdate(); });
  window.addEventListener('pagehide', saveAll);
  // Between towers is a safe moment to move to a new version.
  document.addEventListener('click', () => { if (UPDATE_READY && !busyNow()) setTimeout(() => { if (!busyNow()) { saveAll(); location.reload(); } }, 400); });
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !/[?&]nosw/.test(location.search)) navigator.serviceWorker.register('sw.js').catch(() => {});
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persisted().then(p => p || navigator.storage.persist()).catch(() => {}); } catch (e) { /* not supported */ }
}
boot();
