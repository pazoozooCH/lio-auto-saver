// Sicherung des Spielstands im Internet (Wunsch Lionel, nachdem sein Spielstand weg war).
// Jedes Gerät bekommt einen eigenen Sicherungs-Code (12 Zeichen, autoRetterBackupCode). Der ganze Spielstand (alle
// autoRetter…-Einträge im localStorage) wird alle 3 Minuten, wenn sich etwas geändert hat, und beim Verlassen nach
// backups/<Code> geschrieben (Firebase, Regeln in database.rules.json). Mit dem Code holt man ihn auf jedem Gerät zurück.
// Auf dem Test-Port 8124 wird nicht automatisch gesichert (von Hand schon).
import { connectFirebase } from './online.js';

const KEY = 'autoRetterBackupCode', SKIP = new Set([KEY, 'autoRetterCounted', 'autoRetterCountedDay']);
const AUTO = location.port !== '8124';
let fb = null, last = '', lastT = 0, version = '', busy = false;

const fmt = c => (c || '').match(/.{1,4}/g)?.join('-') || '';
const clean = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
function newCode() {
  const a = 'abcdefghjkmnpqrstuvwxyz23456789', b = new Uint32Array(12); crypto.getRandomValues(b);
  return [...b].map(n => a[n % a.length]).join('');
}
export function snapshot() {
  const o = {};
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith('autoRetter') && !SKIP.has(k)) o[k] = localStorage.getItem(k); }
  return o;
}
const myCode = () => { let c = null; try { c = localStorage.getItem(KEY); } catch (e) { /* ohne Speicher */ } return c; };
async function db() { return fb || (fb = await connectFirebase()); }
// Spielstand hochladen (nur wenn er sich geändert hat, ausser force)
export async function backupNow(force = false) {
  if (busy) return 'busy';
  const d = JSON.stringify(snapshot());
  if (!force && d === last) return 'same';
  busy = true;
  try {
    const f = await db();
    let code = myCode();
    if (!code) { code = newCode(); localStorage.setItem(KEY, code); }
    await f.set(f.ref(f.db, 'backups/' + code), { d, t: f.serverTimestamp(), v: version.slice(0, 60) });
    last = d; lastT = Date.now();
    return 'ok';
  } finally { busy = false; }
}
export function startBackup(opt = {}) {
  version = opt.version || '';
  if (!AUTO) return;
  const tick = () => backupNow().catch(() => {});
  setTimeout(tick, 20000);
  setInterval(tick, 180000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) tick(); });
}
async function fetchBackup(code) {
  const f = await db(), s = await f.get(f.ref(f.db, 'backups/' + code));
  return s.exists() ? s.val() : null;
}
function applyBackup(code, data) {
  const o = JSON.parse(data.d || '{}');
  for (const k of Object.keys(snapshot())) localStorage.removeItem(k);
  for (const [k, v] of Object.entries(o)) if (k.startsWith('autoRetter')) localStorage.setItem(k, v);
  localStorage.setItem(KEY, code);
  last = data.d; // gleich wie oben: nicht sofort wieder hochladen
}

// ---------- Fenster „💾 Sicherung“ ----------
const CSS = `
#backup { position: fixed; inset: 0; z-index: 90; background: rgba(5,8,15,.82); display: flex; align-items: center; justify-content: center; font-family: system-ui, sans-serif; color: #fff; }
#backup .box { background: #161b26; border: 2px solid #334155; border-radius: 16px; padding: 18px 20px; width: min(460px, 92vw); max-height: 92vh; overflow: auto; }
#backup h2 { margin: 0 0 10px; font-size: 22px; }
#backup p { margin: 6px 0; font-size: 15px; color: #cbd5e1; line-height: 1.35; }
#backup .code { font: 800 30px ui-monospace, monospace; letter-spacing: 2px; color: #ffe066; background: #0b0e15; border-radius: 10px; padding: 10px; text-align: center; margin: 8px 0; user-select: all; -webkit-user-select: all; }
#backup button { font-size: 16px; padding: 9px 12px; border-radius: 10px; border: 0; margin: 4px 4px 0 0; background: #2563eb; color: #fff; touch-action: manipulation; }
#backup button.grey { background: #475569; } #backup button.red { background: #dc2626; }
#backup input { font: 700 20px ui-monospace, monospace; width: 100%; box-sizing: border-box; padding: 8px; border-radius: 10px; border: 1px solid #475569; background: #0b0e15; color: #fff; margin: 6px 0; text-transform: lowercase; }
#backup .msg { min-height: 20px; color: #fbbf24; font-size: 14px; }
`;
export function openBackupPanel(opt = {}) {
  if (document.getElementById('backup')) return;
  if (opt.version) version = opt.version;
  if (!document.getElementById('backup-css')) { const st = document.createElement('style'); st.id = 'backup-css'; st.textContent = CSS; document.head.appendChild(st); }
  const root = document.createElement('div'); root.id = 'backup';
  for (const ev of ['pointerdown', 'pointerup', 'keydown', 'keyup', 'touchstart']) root.addEventListener(ev, e => e.stopPropagation()); // das Spiel bekommt nichts mit
  document.body.appendChild(root);
  const close = () => { root.remove(); opt.onClose && opt.onClose(); };
  const ago = () => !lastT ? 'noch nicht in diesem Spiel' : (s => s < 60 ? 'vor ' + s + ' s' : 'vor ' + Math.round(s / 60) + ' min')(Math.round((Date.now() - lastT) / 1000));
  const home = (msg = '') => {
    const code = myCode();
    root.innerHTML = `<div class="box"><h2>💾 Sicherung</h2>
      <p>Dein Spielstand wird automatisch im Internet gesichert. Mit diesem <b>Code</b> holst du ihn auf jedem Gerät zurück – <b>schreib ihn auf!</b></p>
      <div class="code">${code ? fmt(code) : '– noch kein Code –'}</div>
      <p>Zuletzt gesichert: ${ago()}</p>
      <div class="msg">${msg}</div>
      <button data-a="now">💾 Jetzt sichern</button><button data-a="get" class="grey">📥 Spielstand holen</button><button data-a="x" class="grey">✕ Schliessen</button></div>`;
  };
  const askCode = (msg = '') => {
    root.innerHTML = `<div class="box"><h2>📥 Spielstand holen</h2>
      <p>Gib den Sicherungs-Code ein (z. B. von deinem anderen Gerät):</p>
      <input class="in" maxlength="20" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="abcd-efgh-jkmn">
      <div class="msg">${msg}</div>
      <button data-a="find">🔍 Suchen</button><button data-a="home" class="grey">← Zurück</button></div>`;
    setTimeout(() => root.querySelector('.in').focus(), 50);
  };
  let found = null;
  const confirmGet = (code, data) => {
    let n = 0, coins = 0; try { const o = JSON.parse(data.d); n = JSON.parse(o.autoRetterFleet || '[]').length; coins = +JSON.parse(o.autoRetterCoins || '0') || 0; } catch (e) { /* egal */ }
    found = { code, data };
    root.innerHTML = `<div class="box"><h2>📥 Gefunden!</h2>
      <p>Gesicherter Spielstand vom <b>${new Date(data.t).toLocaleString('de-CH')}</b>: <b>${n} Fahrzeuge</b>, <b>${coins.toLocaleString('de-CH')} Münzen</b>.</p>
      <p>⚠️ Dein jetziger Spielstand auf diesem Gerät wird dadurch <b>ersetzt</b>.</p>
      <button data-a="apply" class="red">Ja, holen</button><button data-a="home" class="grey">Abbrechen</button></div>`;
  };
  root.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    const a = b.dataset.a;
    if (a === 'x') return close();
    if (a === 'home') return home();
    if (a === 'get') return askCode();
    if (a === 'now') {
      b.disabled = true; root.querySelector('.msg').textContent = '⏳ Sichern …';
      try { await backupNow(true); home('✅ Gesichert!'); } catch (err) { home('⚠️ Sichern ging nicht (Internet?)'); }
      return;
    }
    if (a === 'find') {
      const code = clean(root.querySelector('.in').value);
      if (code.length !== 12) return askCode('Der Code hat 12 Zeichen (Buchstaben und Zahlen).');
      b.disabled = true; root.querySelector('.msg').textContent = '⏳ Suchen …';
      try { const d = await fetchBackup(code); if (!d) return askCode('Zu diesem Code gibt es keine Sicherung.'); confirmGet(code, d); }
      catch (err) { askCode('⚠️ Holen ging nicht (Internet?)'); }
      return;
    }
    if (a === 'apply' && found) { applyBackup(found.code, found.data); root.innerHTML = '<div class="box"><h2>✅ Spielstand geholt</h2><p>Das Spiel startet neu …</p></div>'; setTimeout(() => location.reload(), 900); }
  });
  home();
}
