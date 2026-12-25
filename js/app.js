/* Kontaktbogen: Filmrollen, Bilder, Notizen. Läuft komplett im Browser, Daten in IndexedDB. */
const SEED_VERSION = 31;   // v318: Coloprint 12 Bilder
const view = document.getElementById('view');
const titleEl = document.getElementById('title');
const WORDMARK = '<span class="wordmark" aria-label="Lightleak">light<span>leak</span></span>';
const backBtn = document.getElementById('backBtn');
const topAction = document.getElementById('topAction');

const STATUS = {
  entwurf: { label: 'In der Kamera', short: 'In der Kamera' },
  belichtet: { label: 'In Entwicklung', short: 'In Entwicklung' },
  entwickelt: { label: 'Fotoalbum', short: 'Fotoalbum' }
};
const TYPES = { sw: 'Schwarzweiß', 'sw-c41': 'Schwarzweiß (C-41)', 'sw-umkehr': 'Schwarzweiß-Umkehr', ir: 'Infrarot (SW)', farbneg: 'Farbnegativ', dia: 'Dia', sonst: 'Sonstiges' };
const FORMATS = ['Kleinbild (135)', 'Mittelformat (120)', 'Halbformat', 'Instant', 'Sonstiges'];


/* ---------- Start ---------- */
async function boot() {
  const meta = await DB.get('meta', 'seed');
  if (!meta || meta.v < SEED_VERSION) {
    // Alle Skripte (auch filters.js) müssen geladen sein, bevor die Ergänzungen laufen
    if (document.readyState === 'loading') await new Promise(r => document.addEventListener('DOMContentLoaded', r, { once: true }));
    // Vivitar Point and Shoot war ein Platzhalter für die Superheadz Olive San: Eintrag umziehen, Rollen und Objektive mitnehmen
    const viv = await DB.get('cameras', 'cam-vivitar-ps');
    if (viv) {
      const seedOs = SEED_CAMERAS.find(c => c.id === 'cam-superheadz-olivesan');
      const os = Object.assign({}, viv, seedOs, { notes: viv.notes, photoId: viv.photoId }); delete os.auto; delete os.shutterAuto; delete os.shutterB; delete os.shutterT;
      await DB.put('cameras', os);
      for (const r of await DB.all('rolls')) if (r.cameraId === viv.id) { r.cameraId = seedOs.id; r.camera = seedOs.maker + ' ' + seedOs.name; await DB.put('rolls', r); }
      for (const l of await DB.all('lenses')) if ((l.cameraIds || []).includes(viv.id)) { l.cameraIds = l.cameraIds.map(x => x === viv.id ? seedOs.id : x); await DB.put('lenses', l); }
      await DB.del('cameras', viv.id);
    }
    const existing = new Set((await DB.all('stocks')).map(s => s.id));
    await DB.putMany('stocks', SEED_STOCKS.filter(s => !existing.has(s.id)));
    // v318: Coloprint-Hinweis und Bildzahl nachziehen
    if (meta && meta.v < 31) { const cp = await DB.get('stocks', 'coloprint-200'), sd = SEED_STOCKS.find(s => s.id === 'coloprint-200'); if (cp && sd) { cp.makerNote = sd.makerNote; cp.defExp = 12; await DB.put('stocks', cp); } }
    // Vorerst wieder: Beispielkameras und -objektive beim ersten Start und einmalig nach diesem Update ergänzen. Vorhandene Einträge bleiben unverändert.
    if (!meta || meta.v < 17) await loadSeedGear();
    // Die Hasselblad ist eine 500C, nicht 500C/M (Angabe der Nutzerin). Eigene Umbenennungen bleiben unberührt.
    if (meta && meta.v < 20) {
      const hb = await DB.get('cameras', 'cam-hasselblad-500cm');
      if (hb && hb.name === '500C/M') {
        hb.name = '500C'; await DB.put('cameras', hb);
        for (const r of await DB.all('rolls')) if (r.cameraId === hb.id && r.camera === 'Hasselblad 500C/M') { r.camera = 'Hasselblad 500C'; await DB.put('rolls', r); }
      }
    }
    // Hoya Infrared R72 (Schraubfilter) in die Filterliste der Nutzerin, falls noch nicht vorhanden
    if (meta && meta.v < 21) {
      const fl = (await DB.get('meta', 'filters'))?.list || [];
      if (!fl.some(f => /r ?72/i.test(f.name || ''))) {
        fl.push({ id: 'f-hoya-r72', code: '', name: 'Hoya Infrared R72', series: null, count: 1, notes: 'Schraubfilter, lässt Licht ab etwa 720 nm durch.' });
        await DB.put('meta', { id: 'filters', list: fl });
      }
    }
    // Rebeccas Cokin- und Effektfilter mit Fotos (26.10.2026): fehlende ergänzen, vorhandene bleiben unverändert
    if (meta && meta.v < 23) await mergeSeedFilters();  // v22: eigene Filter, v23: Farbfolien-Set B375
    // v25: Blitzsynchronzeit und X-Stellung der Kameras nachtragen, wo noch nichts eingetragen ist (auch im Gear-Lager)
    if (meta && meta.v < 25) {
      const fill = c => { const d = SEED_FLASH[c?.id]; if (!d) return false; let ch = false; for (const [k, v] of Object.entries(d)) if (c[k] === undefined) { c[k] = v; ch = true; } return ch; };
      for (const c of await DB.all('cameras')) if (fill(c)) await DB.put('cameras', c);
      const st = await DB.get('meta', 'gearStash');
      if (st) { Object.values(st.cameras || {}).forEach(fill); await DB.put('meta', st); }
    }
    // v24: Nikon AF Nikkor 50 mm hat f/1,4 (Angabe Rebecca 30.10.2026), nicht f/2,8. Auch im Gear-Lager korrigieren.
    if (meta && meta.v < 24) {
      const fix = l => l && String(l.maker || '').toLowerCase() === 'nikon' && String(l.focal) === '50' && String(l.maxAp).replace(',', '.') === '2.8' && (l.maxAp = '1.4', true);
      for (const l of await DB.all('lenses')) if (fix(l)) await DB.put('lenses', l);
      const st = await DB.get('meta', 'gearStash');
      if (st) { Object.values(st.lenses || {}).forEach(fix); await DB.put('meta', st); }
    }
    if (meta && meta.v >= 17 && meta.v < 19) {
      // Neue Kameras und Objektive vom 25.10.2026 nachtragen, ohne gelöschte Beispielausrüstung zurückzuholen
      const ci = new Set((await DB.all('cameras')).map(c => c.id)), li = new Set((await DB.all('lenses')).map(l => l.id));
      await DB.putMany('cameras', SEED_CAMERAS.filter(c => NEW_GEAR_1025.cams.includes(c.id) && !ci.has(c.id)).map(c => JSON.parse(JSON.stringify(c))));
      await DB.putMany('lenses', SEED_LENSES.filter(l => NEW_GEAR_1025.lenses.includes(l.id) && !li.has(l.id)).map(l => JSON.parse(JSON.stringify(l))));
    }
    for (const c of await DB.all('cameras')) {
      const seed = SEED_CAMERAS.find(x => x.id === c.id);
      if (seed && !c.mount) { c.mount = seed.mount; await DB.put('cameras', c); }
    }
    for (const st of await DB.all('stocks')) {
      if (SEED_FORMATS[st.id] && st.builtin && JSON.stringify(st.formats) !== JSON.stringify(SEED_FORMATS[st.id])) { st.formats = SEED_FORMATS[st.id]; await DB.put('stocks', st); }
    }
    for (const r of await DB.all('rolls')) {
      if (r.dev?.lab === 'Fotocotti') { r.dev.lab = 'Fotokotti'; await DB.put('rolls', r); }
    }
    for (const c of await DB.all('cameras')) {
      const v = SEED_SHUTTERS[c.id];
      if (v && c.shutterFast === undefined && c.auto === undefined) { Object.assign(c, v); await DB.put('cameras', c); }
    }
    for (const l of await DB.all('lenses')) {
      const v = SEED_LENS_APS[l.id];
      if (v && !l.minAp) { l.maxAp = l.maxAp || v.maxAp; l.minAp = v.minAp; await DB.put('lenses', l); }
    }
    // Kameras mit ISO-Rad (Nikon F3, Minolta XG-1) und übliche ISO-Empfehlungen mit Quelle
    if (!meta || meta.v < 15) {
      const dial = { 'cam-nikon-f3': true, 'cam-minolta-xg1': true, 'cam-praktica-l2': false, 'cam-hasselblad-500cm': false, 'cam-superheadz-olivesan': false };
      for (const c of await DB.all('cameras')) if (c.id in dial && c.isoDial === undefined) { c.isoDial = dial[c.id]; await DB.put('cameras', c); }
      const rec = {
        'cinestill-800t': ['500', 'photobite.uk: bei Tageslicht ISO 500; CineStill selbst nennt EI 800 bei Kunstlicht'],
        'kodak-portra400': ['200', 'shootitwithfilm.com, Samantha Stortecky: ISO 200 für warme Farben']
      };
      for (const st of await DB.all('stocks')) if (rec[st.id] && !st.communityIso) { st.communityIso = rec[st.id][0]; st.communitySource = rec[st.id][1]; await DB.put('stocks', st); }
    }
    // Doppelbelichtung war bisher bei jeder Kamera möglich: Häkchen setzen, damit sich nichts ändert
    if (!meta || meta.v < 16) for (const c of await DB.all('cameras')) if (c.multiExp === undefined) { c.multiExp = true; await DB.put('cameras', c); }
    const lensIds = new Set((await DB.all('lenses')).map(l => l.id));
    if (meta && meta.v < 6) await DB.putMany('lenses', SEED_LENSES.filter(l => !lensIds.has(l.id)));
    else if (meta && meta.v < 14) await DB.putMany('lenses', SEED_LENSES.filter(l => l.id === 'lens-olivesan-22' && !lensIds.has(l.id)));
    await DB.put('meta', { id: 'seed', v: SEED_VERSION });
  }
  if (navigator.storage && navigator.storage.persist) {
    try { await navigator.storage.persist(); } catch (_) {}
  }
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    // Neue Version: sobald der neue Service Worker übernimmt, Seite einmal neu laden, damit nicht der alte Stand sichtbar bleibt.
    // Beim Zurückholen der App aus dem Hintergrund nach Updates fragen (die Home-Bildschirm-App lädt sonst selten neu).
    const hadCtrl = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadCtrl && !reloaded) { reloaded = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js').then(reg => {
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    }).catch(() => {});
  }
  PROFILE = await DB.get('meta', 'profile') || null;
  window.addEventListener('hashchange', route);
  // Fehler sichtbar machen statt still zu scheitern, z. B. wenn ein Bild nicht gespeichert werden kann
  window.addEventListener('unhandledrejection', e => U.toast('Fehler: ' + (e.reason?.message || e.reason)));
  route();
  setTimeout(() => U.rethumbAll().then(() => U.warmThumbs()), 4000);   // schärfere Vorschaubilder für ältere Fotos
}

// Beispielausrüstung (die Kameras und Objektive der Entwicklerin) für Tests laden. Vorhandene Einträge bleiben unverändert.
const SEED_ISO_DIAL = { 'cam-nikon-f3': true, 'cam-minolta-xg1': true, 'cam-praktica-l2': false, 'cam-hasselblad-500cm': false, 'cam-superheadz-olivesan': false };
async function loadSeedGear() {
  const camIds = new Set((await DB.all('cameras')).map(c => c.id));
  const lensIds = new Set((await DB.all('lenses')).map(l => l.id));
  const cams = SEED_CAMERAS.filter(c => !camIds.has(c.id)).map(c => ({ ...JSON.parse(JSON.stringify(c)), isoDial: SEED_ISO_DIAL[c.id] ?? c.isoDial ?? false, multiExp: c.multiExp ?? true }));
  const lenses = SEED_LENSES.filter(l => !lensIds.has(l.id)).map(l => JSON.parse(JSON.stringify(l)));
  await DB.putMany('cameras', cams);
  await DB.putMany('lenses', lenses);
  const nf = await mergeSeedFilters();
  return cams.length + lenses.length + nf;
}

// Gear-Set umschalten: Einträge des Sets anlegen bzw. aktiv/inaktiv setzen. Alles andere wandert in ein Lager (meta gearStash)
// und kommt beim Zurückschalten unverändert wieder, samt Fotos, Preisen und Favoriten. Ausrüstung mit Filmrollen bleibt als inaktiv stehen.
const gearKey = (...p) => p.filter(Boolean).join(' ').toLowerCase().replace(/[^a-z0-9]/g, '');
async function applyGearSet(key) {
  const set = GEAR_SETS[key]; if (!set) return;
  const stash = (await DB.get('meta', 'gearStash')) || { id: 'gearStash', cameras: {}, lenses: {}, acc: {} };
  const rolls = await DB.all('rolls'), frames = await DB.all('frames');
  const usedCams = new Set(rolls.map(r => r.cameraId).filter(Boolean));
  const usedLenses = new Set([...rolls.map(r => r.fixedLensId), ...frames.map(f => f.lensId)].filter(Boolean));
  const clone = o => JSON.parse(JSON.stringify(o));
  // Kameras
  const cams = await DB.all('cameras'); const camById = new Map(cams.map(c => [c.id, c]));
  const outCams = [];
  for (const [id, active] of Object.entries(set.cams)) {
    let c = camById.get(id) || stash.cameras[id];
    if (!c) { const d = SEED_CAMERAS.find(x => x.id === id); if (!d) continue; c = { ...clone(d), isoDial: SEED_ISO_DIAL[id] ?? d.isoDial ?? false, multiExp: d.multiExp ?? true }; }
    delete stash.cameras[id]; camById.delete(id);
    c.inactive = !active; outCams.push(c);
  }
  await DB.putMany('cameras', outCams);
  // Nur Ausrüstung aus einem der Gear-Sets wird beiseitegelegt. Selbst angelegte Einträge, die zu keinem Set gehören, bleiben im Schrank.
  const anyCam = new Set(Object.values(GEAR_SETS).flatMap(g => Object.keys(g.cams)));
  for (const c of camById.values()) {
    if (!anyCam.has(c.id)) continue;
    if (usedCams.has(c.id)) { if (!c.inactive) { c.inactive = true; await DB.put('cameras', c); } }
    else { stash.cameras[c.id] = c; await DB.del('cameras', c.id); }
  }
  // Objektive: per id, sonst per Name (selbst angelegte Objektive haben zufällige ids)
  const lenses = await DB.all('lenses'); const left = new Map(lenses.map(l => [l.id, l]));
  const defs = [...SEED_LENSES, ...GEAR_EXTRA_LENSES];
  const outLenses = [];
  for (const [id, patch] of Object.entries(set.lenses)) {
    const d = defs.find(x => x.id === id); if (!d) continue;
    const want = { ...clone(d), ...patch };
    const k = gearKey(want.maker, want.name, want.focal);
    let l = left.get(id) || [...left.values()].find(x => gearKey(x.maker, x.name, x.focal) === k) || stash.lenses[id] || Object.values(stash.lenses).find(x => gearKey(x.maker, x.name, x.focal) === k);
    if (l) {
      delete stash.lenses[l.id]; left.delete(l.id); l.inactive = !!want.inactive;
      for (const [f, v] of Object.entries(patch)) if (l[f] === undefined || l[f] === '' || l[f] === null) l[f] = v;
    }
    else l = want;
    outLenses.push(l);
  }
  await DB.putMany('lenses', outLenses);
  const setLensKeys = new Set(Object.values(GEAR_SETS).flatMap(g => Object.keys(g.lenses)));
  const setLensNames = new Set(defs.filter(d => setLensKeys.has(d.id)).map(d => gearKey(d.maker, d.name, d.focal)));
  for (const l of left.values()) {
    if (!setLensKeys.has(l.id) && !setLensNames.has(gearKey(l.maker, l.name, l.focal))) continue;
    if (usedLenses.has(l.id)) { if (!l.inactive) { l.inactive = true; await DB.put('lenses', l); } }
    else { stash.lenses[l.id] = l; await DB.del('lenses', l.id); }
  }
  // Zubehör
  const acc = await getAccessories(); const accLeft = new Map(acc.map(a => [a.id, a])); const outAcc = [];
  for (const d of set.acc) {
    const k = gearKey(d.name);
    const a = accLeft.get(d.id) || acc.find(x => accLeft.has(x.id) && gearKey(x.name) === k && x.kind === d.kind) || stash.acc[d.id] || Object.values(stash.acc).find(x => gearKey(x.name) === k && x.kind === d.kind) || clone(d);
    delete stash.acc[a.id]; accLeft.delete(a.id); outAcc.push(a);
  }
  const setAcc = Object.values(GEAR_SETS).flatMap(g => g.acc);
  for (const a of accLeft.values()) {
    if (setAcc.some(d => d.id === a.id || (gearKey(d.name) === gearKey(a.name) && d.kind === a.kind))) stash.acc[a.id] = a;
    else outAcc.push(a);
  }
  await saveAccessories(outAcc);
  await DB.put('meta', stash);
  await DB.put('meta', { id: 'gearSet', key });
  await mergeSeedFilters();
}

// Kopfzeile: links immer die Startseite (Kreis mit App-Symbol), rechts immer das Profil
function setHeader(title, { action = '', soft = false } = {}) {
  titleEl.textContent = title || '';
  titleEl.classList.toggle('soft', soft);
  const has = !!PROFILE;
  // Unterseiten: oben links der Zurück-Pfeil (wie in iOS). Startseite und Profil: oben links das App-Symbol zur Startseite.
  const h = location.hash || '#/';
  // v236 Vorschau: vier Hauptseiten mit Leiste unten. App-Symbol und Profilkreis oben entfallen.
  const tabOf = h === '#/' || h === '#' || h === '' ? 'rollen' : h.startsWith('#/alle-fotos') ? 'fotos' : h.startsWith('#/karte') ? 'karte' : h === '#/profil' ? 'profil' : '';
  // v257: auch in der Bildansicht einer Rolle bleibt die Leiste unten sichtbar (Reiter Rollen), oben bleibt der Zurück-Pfeil
  const inRoll = /^#\/rolle\/(?!neu)[^/?]+$/.test(h);
  const top = (!!tabOf && h !== '#/karte/ort') || h.startsWith('#/willkommen');   // v290: Raster eines Kartenstapels hat den Zurück-Pfeil, Leiste bleibt
  document.getElementById('homeBtn').hidden = true;
  backBtn.hidden = !has || top;
  const bar = document.getElementById('tabBar');
  bar.hidden = !has || !(tabOf || inRoll);
  document.body.classList.toggle('hastabs', has && !!(tabOf || inRoll));
  bar.querySelectorAll('[data-tab]').forEach(a => { const on = a.dataset.tab === (tabOf || (inRoll ? 'rollen' : '')); a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
  const prof = document.getElementById('profBtn');
  prof.hidden = true;
  prof.classList.toggle('here', location.hash.startsWith('#/profil'));
  document.getElementById('homeBtn').classList.toggle('here', !location.hash || location.hash === '#/' || location.hash === '#');
  if (has) avatarHtml(34).then(h => { prof.querySelector('.whoav').innerHTML = h; });
  topAction.innerHTML = action;
}

function setTab() {}

let ARRIVE = '';
function arriveView() {
  const arr = ARRIVE; ARRIVE = '';
  if (arr) { view.classList.remove('arrive', 'arrive-l', 'arrive-r'); void view.offsetWidth; view.classList.add(arr); setTimeout(() => view.classList.remove(arr), 460); }
  document.body.classList.remove('leaving');
}
async function route() {
  await routeView();
  arriveView();
  if (typeof TOUR !== 'undefined') TOUR.after();
  restoreAnchor();
  // Nach „Haken“ aus Kamera oder Objektiv: an dieselbe Stelle zurückscrollen
  try {
    const r = JSON.parse(sessionStorage.getItem('kb-restore') || 'null');
    if (r && r.hash === (location.hash || '#/')) { sessionStorage.removeItem('kb-restore'); requestAnimationFrame(() => window.scrollTo(0, r.y)); }
  } catch (_) {}
}
// Merkt sich Seite und Scrollposition, bevor man eine Kamera oder ein Objektiv öffnet
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#/kamera/"], a[href^="#/objektiv/"], [data-add]');
  if (!a) return;
  try {
    const st = JSON.parse(sessionStorage.getItem('kb-return') || '[]');
    st.push({ hash: location.hash || '#/', y: window.scrollY });
    sessionStorage.setItem('kb-return', JSON.stringify(st.slice(-10)));
  } catch (_) {}
}, true);
function gearDoneButton() {
  const done = document.createElement('button');
  done.className = 'donebtn goesback'; done.setAttribute('aria-label', 'Fertig, eine Ebene zurück'); done.innerHTML = ART.check;
  document.body.appendChild(done);
  done.addEventListener('click', () => {
    try { if (sessionStorage.getItem('kb-newgear')) U.haptic([20, 60, 20]); } catch (_) {}
    let r = null, st = [];
    try { st = JSON.parse(sessionStorage.getItem('kb-return') || '[]'); } catch (_) {}
    while (st.length && (!r || r.hash === location.hash)) r = st.pop();
    if (!r || r.hash === location.hash) r = { hash: '#/profil', y: 0 };
    try { sessionStorage.setItem('kb-restore', JSON.stringify(r)); sessionStorage.setItem('kb-return', JSON.stringify(st)); } catch (_) {}
    document.activeElement?.blur();
    setTimeout(() => { location.hash = r.hash; }, 380);   // Autospeichern der Felder abwarten
  });
}

// Eine Ebene zurück: offenes Fenster schließen, sonst zur übergeordneten Seite
document.addEventListener('click', e => {
  const x = e.target.closest('.oncehint .oncex'); if (!x) return;
  const h = x.closest('.oncehint'); try { localStorage.setItem('kb-hint-' + h.dataset.hint, '1'); } catch (_) {}
  h.remove();
});
backBtn.setAttribute('aria-label', 'Zurück');
backBtn.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M15.5 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// Zurück-Pfeil: wie beim Haken leuchtet ein Lichtring auf, die Ansicht gleitet weg und die vorige taucht auf.
// Ein offenes Fenster schließt er ohne Übergang.
backBtn.addEventListener('click', () => {
  if (document.querySelector('.modalbg, .loadsheet #lsClose') || document.body.classList.contains('leaving')) { U.haptic && U.haptic(8); goUp(); return; }
  if (window.FEEL) FEEL.burst(backBtn);
  backBtn.classList.add('rewarded'); U.haptic && U.haptic([10, 30, 14]);
  // Lichtring und Wegfliegen gleichzeitig; gewechselt wird erst, wenn die Ansicht weg ist
  startLeave(parentHash() || '#/');
  setTimeout(() => { goUp(); setTimeout(() => backBtn.classList.remove('rewarded'), 900); }, 210);
});
// Beim Zurückgehen merkt sich die App, wo man herkommt: die Startseite zeigt danach die Karte dieser Rolle,
// „Alle Fotos“ und das Album das zuletzt angesehene Foto (statt wieder ganz oben anzufangen).
function markAnchor(target) {
  const parts = (location.hash.replace(/^#\/?/, '') || '').split('/').filter(Boolean);
  let sel = null;
  if ((parts[0] === 'album' || parts[0] === 'rolle') && parts[1] && target === '#/') sel = `[data-rc="${parts[1]}"]`;
  else if (parts[0] === 'foto' && parts[2]) sel = `[data-fid="${parts[2]}"]`;
  else if (parts[0] === 'album' && parts[2] === 'buch') sel = null;
  try { sel ? sessionStorage.setItem('kb-anchor', JSON.stringify({ hash: target, sel })) : sessionStorage.removeItem('kb-anchor'); } catch (_) {}
}
function goHash(target) { markAnchor(target); location.hash = target; }
function restoreAnchor() {
  let a = null; try { a = JSON.parse(sessionStorage.getItem('kb-anchor') || 'null'); } catch (_) {}
  if (!a || a.hash !== (location.hash || '#/')) return;
  try { sessionStorage.removeItem('kb-anchor'); } catch (_) {}
  const go = () => { const el = document.querySelector(a.sel); if (!el || !el.offsetHeight) return; const r = el.getBoundingClientRect(); window.scrollTo(0, Math.max(0, r.top + window.scrollY - (window.innerHeight - r.height) / 2)); };
  requestAnimationFrame(go); setTimeout(go, 260);
}
const fromMap = () => { try { return sessionStorage.getItem('kb-from-map') === '1'; } catch (_) { return false; } };
// v290: vom Foto zurück ins Raster, wenn es aus einem Stapel kam, sonst zur Karte
const mapBack = () => { try { return JSON.parse(sessionStorage.getItem('kb-map-set') || '[]').length > 1 ? '#/karte/ort' : '#/karte'; } catch (_) { return '#/karte'; } };
async function goUp() {
  const modals = document.querySelectorAll('.modalbg');
  if (modals.length) { modals[modals.length - 1].remove(); return; }
  const sheet = document.querySelector('.loadsheet #lsClose');
  if (sheet) { sheet.click(); return; }
  const parts = (location.hash.replace(/^#\/?/, '') || '').split('/').filter(Boolean);
  if (parts[0] === 'album' && parts[2] === 'buch') { location.hash = '#/album/' + parts[1]; return; }
  if ((parts[0] === 'foto' || parts[0] === 'bild') && fromMap()) { goHash(mapBack()); return; }
  if (parts[0] === 'karte' && parts[1] === 'ort') { goHash('#/karte'); return; }
  if (parts[0] === 'foto' && !document.querySelector('.modalbg')) { goHash(parts[1] === 'alle' ? '#/alle-fotos' : '#/album/' + parts[1]); return; }
  // Aus den Einstellungen geöffnete Seite: zurück in die Einstellungen
  try {
    const from = sessionStorage.getItem('kb-from-settings');
    if (from && location.hash === from) { sessionStorage.removeItem('kb-from-settings'); sessionStorage.setItem('kb-open-settings', '1'); location.hash = '#/profil'; return; }
  } catch (_) {}
  const done = document.querySelector('.donebtn.goesback');
  if (done) { done.click(); return; }
  if (parts.length) goHash(parentHash() || '#/');
}
// Übergeordnete Seite der aktuellen Ansicht
function parentHash(hash = location.hash) {
  const parts = (hash.replace(/^#\/?/, '') || '').split('/').filter(Boolean);
  if (!parts.length) return null;
  if (parts[0] === 'album' && parts[2] === 'buch') return '#/album/' + parts[1];
  if ((parts[0] === 'foto' || parts[0] === 'bild') && fromMap()) return mapBack();
  if (parts[0] === 'karte' && parts[1] === 'ort') return '#/karte';
  if (parts[0] === 'foto') return parts[1] === 'alle' ? '#/alle-fotos' : '#/album/' + parts[1];
  return { rolle: '#/', album: '#/', film: '#/filme', filme: '#/profil', rechner: '#/profil', mehr: '#/profil', kameras: '#/profil', 'alle-fotos': '#/profil', karte: '#/profil', tagebuch: parts[1] ? '#/tagebuch' : '#/profil', profil: '#/', schrank: '#/profil', archiv: '#/alle-fotos', analytics: '#/profil', kamera: '#/schrank/kameras', objektiv: '#/schrank/objektive' }[parts[0]] || '#/';
}
// Räumliche Ordnung der Ansichten: links die Startseite, in der Mitte die Unterseiten, rechts das Profil.
// Wechselt man die Ebene, gleitet die Ansicht leicht zur Seite weg und die neue kommt von der anderen Seite.
function levelOf(hash) { const h = hash || '#/'; return h === '#/' || h === '#' ? 0 : /^#\/profil\/?$/.test(h) ? 2 : 1; }
let LAST_HASH = location.hash || '#/';
function leaveDir(target) { const d = levelOf(target) - levelOf(location.hash); return d < 0 ? 'r' : d > 0 ? 'l' : ''; }
function startLeave(target) { document.body.dataset.dir = leaveDir(target); document.body.classList.add('leaving'); clearTimeout(startLeave.t); startLeave.t = setTimeout(() => { document.body.classList.remove('leaving'); }, 1500); }
// Startseiten- und Profilknopf oben: dieselbe Bewegung
document.addEventListener('click', e => {
  const a = e.target.closest('#homeBtn, #profBtn'); if (!a || document.body.classList.contains('leaving')) return;
  const target = a.getAttribute('href'); if ((location.hash || '#/') === target) return;
  e.preventDefault(); markAnchor(target); startLeave(target); setTimeout(() => { location.hash = target; }, 210);
}, true);

// Aus der oberen linken Ecke bewusst nach unten rechts wischen: eine Ebene zurück (ohne Anzeige).
// Ausgewertet wird schon während der Bewegung, weil iOS das Ende einer Berührung beim Scrollen verschlucken kann.
// Funktioniert mit dem Finger und am Computer mit gedrückter Maustaste.
(() => {
  let s = null;
  // nur vom Rand aus und nie in Text- oder Eingabefeldern (dort markiert man Text)
  const begin = (x, y, t) => { s = x <= 28 && y <= 240 && !t?.closest?.('.photogrid.sorting, .grid.reorder, input, textarea, select, [contenteditable], .maplibregl-map') ? { x, y, fired: false } : null; };   // nicht beim Sortieren per Ziehen
  const move = (x, y, e) => {
    if (!s || s.fired) return;
    const dx = x - s.x, dy = y - s.y;
    if (dx > 10 && dy > 0 && e && e.cancelable) e.preventDefault();   // Seite nicht mitscrollen
    if (String(window.getSelection?.() || '')) { s = null; return; }
    if (dx > 90 && dy > 60 && dy < dx * 2.5) { s.fired = true; goUp(); }
  };
  document.addEventListener('touchstart', e => begin(e.touches[0].clientX, e.touches[0].clientY, e.target), { passive: true, capture: true });
  document.addEventListener('touchmove', e => move(e.touches[0].clientX, e.touches[0].clientY, e), { passive: false, capture: true });
  document.addEventListener('touchend', e => { if (s?.fired) e.stopPropagation(); s = null; }, { capture: true });
  document.addEventListener('touchcancel', () => { s = null; }, { capture: true });
  document.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') begin(e.clientX, e.clientY, e.target); }, true);
  document.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && e.buttons) move(e.clientX, e.clientY); }, true);
  document.addEventListener('pointerup', e => { if (e.pointerType === 'mouse') { if (s?.fired) { const stop = ev => { ev.stopPropagation(); ev.preventDefault(); }; document.addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => document.removeEventListener('click', stop, true), 60); } s = null; } }, true);
})();

// Innere Liste mit eigenem Scrollbereich (z. B. Filmliste im Kühlschrank-Fenster) zwischen Fingerziel und Fenster
const innerScroller = (target, stop) => {
  for (let el = target; el && el !== stop; el = el.parentElement) {
    const oy = getComputedStyle(el).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 1) return el;
  }
  return null;
};

// Fenster und die „Film einlegen“-Karte nach unten wegwischen
(() => {
  let d = null;
  document.addEventListener('touchstart', e => {
    const m = e.target.closest('.modal, .loadsheet');
    if (!m) return;
    if (e.target.closest('.maplibregl-map, .mpmapwrap, input[type=range]')) return;   // Karte: verschieben, nicht Fenster schließen
    // In einer inneren Liste scrollt nur die Liste, das Fenster lässt sich dort nicht wegziehen
    const inner = innerScroller(e.target, m);
    if (inner && !inner.classList.contains('lsbody')) return;
    const scroller = m.classList.contains('loadsheet') ? m.querySelector('.lsbody') : m;
    if (scroller.scrollTop > 0 && !e.target.closest('.lshead')) return;
    d = { m, y: e.touches[0].clientY, x: e.touches[0].clientX, dy: 0 };
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (!d) return;
    d.dy = e.touches[0].clientY - d.y;
    if (d.dy > 0 && Math.abs(e.touches[0].clientX - d.x) < d.dy) { d.m.style.transition = 'none'; d.m.style.translate = `0 ${d.dy}px`; }
  }, { passive: true });
  document.addEventListener('touchend', () => {
    if (!d) return;
    const { m, dy } = d; d = null;
    m.style.transition = ''; m.style.translate = '';
    if (dy > 110) {
      if (m.classList.contains('loadsheet')) m.querySelector('#lsClose')?.click();
      else m.closest('.modalbg')?.remove();
    }
  });
})();

// Die App lässt sich nicht zoomen: kein Zwei-Finger-Zoom (iOS-Gesten) und kein Doppeltipp-Zoom. Fotos zoomen über U.pinch.
['gesturestart', 'gesturechange'].forEach(ev => document.addEventListener(ev, e => e.preventDefault(), { passive: false }));
document.addEventListener('touchmove', e => { if (e.touches.length > 1 && !e.target.closest('[data-pinch]')) e.preventDefault(); }, { passive: false });

// Offenes Fenster: Hintergrund steht still. Das Fenster selbst federt beim Ziehen nach oben ein Stück mit und schnappt zurück.
(() => {
  let lock = null;
  const OPEN = '.modalbg, .loadsheet, .overlay, .mtr';
  const apply = () => {
    const open = !!document.querySelector(OPEN);
    if (open && !lock) {
      lock = { y: window.scrollY, hash: location.hash };
      Object.assign(document.body.style, { position: 'fixed', top: -lock.y + 'px', left: '0', right: '0' });
      document.documentElement.classList.add('locked');
    } else if (!open && lock) {
      const { y, hash } = lock; lock = null;
      Object.assign(document.body.style, { position: '', top: '', left: '', right: '' });
      document.documentElement.classList.remove('locked');
      if (location.hash === hash) window.scrollTo(0, y);
    }
  };
  new MutationObserver(apply).observe(document.body, { childList: true });
  let t = null;
  const damp = d => Math.sign(d) * Math.min(48, Math.pow(Math.abs(d), 0.72));
  document.addEventListener('touchstart', e => {
    if (!lock) return;
    const m = e.target.closest('.modal, .loadsheet');
    const own = m ? (m.classList.contains('loadsheet') ? m.querySelector('.lsbody') : m) : null;
    t = { y: e.touches[0].clientY, m, sc: (m && innerScroller(e.target, m)) || own, inner: !!(m && innerScroller(e.target, m) && innerScroller(e.target, m) !== own), moved: false };
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (!lock || !t) return;
    if (e.target.closest('.mtr, .overlay, .maplibregl-map, .mpmapwrap, .cspv')) return;        // Belichtungsmesser, Fotoansicht, Karte und Contact-Sheet-Vorschau regeln ihre Gesten selbst
    if (!t.m) { e.preventDefault(); return; }               // Hintergrund: nichts bewegt sich
    if (e.target.closest('input[type=range]')) return;
    const dy = e.touches[0].clientY - t.y, sc = t.sc;
    const atEnd = sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 1;
    if (t.inner) return;                                     // innere Liste: normal scrollen, am Ende einfach stehen bleiben
    if (dy < 0 && atEnd) {                                   // weiter nach oben ziehen, obwohl nichts mehr kommt
      e.preventDefault();
      t.moved = true;
      t.m.style.transition = 'none';
      t.m.style.translate = `0 ${damp(dy)}px`;
    }
  }, { passive: false });
  document.addEventListener('touchend', () => {
    if (t?.moved) {
      const m = t.m;
      m.style.transition = 'translate .5s cubic-bezier(.2,1.25,.4,1)';
      m.style.translate = '';
      setTimeout(() => { m.style.transition = ''; }, 520);
    }
    t = null;
  });
})();

// Gerade neu angelegte Kamera, Objektiv oder Film: dort gibt es noch keinen Löschen-Knopf
let FRESH_ID = null;
async function routeView() {
  // Nach dem Haken: die vorige Ebene erscheint sanft statt abrupt
  const lv = levelOf(location.hash) - levelOf(LAST_HASH); LAST_HASH = location.hash || '#/';
  // Die alte Ansicht bleibt ausgeblendet, bis die neue gezeichnet ist (route() ruft danach arriveView auf)
  ARRIVE = lv < 0 ? 'arrive-l' : lv > 0 ? 'arrive-r' : document.body.classList.contains('leaving') ? 'arrive' : '';
  if (FRESH_ID && !location.hash.endsWith('/' + FRESH_ID)) FRESH_ID = null;
  document.body.classList.remove('albummode', 'mapmode');
  document.querySelectorAll('.modalbg, .overlay').forEach(x => x.remove());
  document.querySelectorAll('.donebtn, .framenavbtn, .loadsheet').forEach(x => x.remove()); document.body.classList.remove('sheetopen');
  const parts = (location.hash.replace(/^#\/?/, '') || '').split('/').filter(Boolean);
  window.scrollTo(0, 0);
  try {
    if (!PROFILE && parts[0] !== 'willkommen') { location.replace('#/willkommen'); return; }
    // v288: aus der Karte geöffnete Fotos führen zurück zur Karte. Merker gilt, bis man Foto- und Kartenansicht verlässt.
    if (!['foto', 'bild', 'karte'].includes(parts[0])) { try { sessionStorage.removeItem('kb-from-map'); } catch (_) {} }
    if (parts.length === 0) return await viewRolls();
    switch (parts[0]) {
      case 'rolle':
        if (parts[1] === 'neu') return await viewNewRoll(parts[2] === '2' ? 2 : 1);
        if (parts[2] === 'abgabe') return await viewHandover(parts[1]);
        return await viewRoll(parts[1], parts[2] || 'bilder');
      case 'album': return parts[2] === 'buch' ? await viewAlbumBook(parts[1]) : await viewAlbum(parts[1]);
      case 'foto': return await viewPhoto(parts[1], parts[2]);
      case 'alle-fotos': return await viewAllPhotos();
      case 'karte': return parts[1] === 'ort' ? await viewMapPlace() : await viewMap();
      case 'archiv': return await viewArchive();
      case 'analytics': return await viewAnalytics();
      case 'wannwo': return await viewWhenWhere(parts[1]);
      case 'schrank': return await viewCabinetPart(parts[1]);
      case 'kameras': return await viewCameras();
      case 'kamera': return await viewCamera(parts[1]);
      case 'objektiv': return await viewLens(parts[1]);
      case 'bild': return await viewFrame(parts[1]);
      case 'willkommen': return await viewWelcome();
      case 'profil': return await viewProfile();
      case 'rechner': return await viewCalc();
      case 'filme': return await viewStocks();
      case 'film': return await viewStock(parts[1]);
      case 'mehr': return await viewMore();
      case 'tagebuch': return parts[1] ? await viewDiary(parts[1]) : await viewDiaryList();
      default: return await viewRolls();
    }
  } catch (e) {
    console.error(e);
    view.innerHTML = `<div class="empty">Fehler: ${U.esc(e.message)}</div>`;
  }
}

/* ---------- Formular-Bindung mit Autospeichern ---------- */
function getPath(o, p) { return p.split('.').reduce((a, k) => (a == null ? a : a[k]), o); }
function setPath(o, p, v) {
  const ks = p.split('.'); let cur = o;
  ks.slice(0, -1).forEach(k => { if (cur[k] == null || typeof cur[k] !== 'object') cur[k] = {}; cur = cur[k]; });
  cur[ks[ks.length - 1]] = v;
}
function bind(root, obj, store, after) {
  root.querySelectorAll('[data-f]').forEach(el => {
    const v = getPath(obj, el.dataset.f);
    if (el.type === 'checkbox') el.checked = !!v;
    else if (el.type === 'radio') el.checked = (v === el.value);
    else if (v != null) el.value = v;
  });
  let timer;
  const save = () => { clearTimeout(timer); timer = setTimeout(async () => { obj.updatedAt = new Date().toISOString(); await DB.put(store, obj); after && after(); }, 350); };
  root.addEventListener('input', e => {
    const el = e.target.closest('[data-f]'); if (!el) return;
    let v = el.type === 'checkbox' ? el.checked : el.value;
    if (el.dataset.num !== undefined) v = v === '' ? null : Number(v);
    if (el.type === 'radio' && !el.checked) return;
    setPath(obj, el.dataset.f, v);
    save();
  });
  root.addEventListener('change', e => {
    const el = e.target.closest('[data-f]');
    if (!el) return;
    if (el.type === 'checkbox') { setPath(obj, el.dataset.f, el.checked); save(); }
    else if ((el.type === 'radio' && el.checked) || el.tagName === 'SELECT') {
      setPath(obj, el.dataset.f, el.dataset.num !== undefined ? Number(el.value) : el.value);
      save();
    }
  });
}

// v197: Verliehen. Das Textfeld erscheint erst, wenn der Haken gesetzt ist.
function lentFields(word) {
  return `<label class="check"><input type="checkbox" data-f="lent"> ${word} ist verliehen</label>
    <label class="fld lentbox" hidden><span>An wen und seit wann</span><input type="text" data-f="lentNote" maxlength="80" placeholder="z. B. Lena, seit Oktober"></label>`;
}
// Werte setzen (für Formulare ohne bind) und das Textfeld mit dem Haken ein- und ausblenden
function lentWire(root, obj) {
  const cb = root.querySelector('[data-f="lent"]'), box = root.querySelector('.lentbox'), inp = box?.querySelector('input');
  if (!cb || !box) return;
  cb.checked = !!obj.lent; inp.value = obj.lentNote || '';
  const show = () => { box.hidden = !cb.checked; };
  cb.addEventListener('change', () => { show(); if (cb.checked) inp.focus(); });
  show();
}
function lentRead(root, obj) {
  const cb = root.querySelector('[data-f="lent"]'); if (!cb) return;
  obj.lent = cb.checked; obj.lentNote = cb.checked ? root.querySelector('[data-f="lentNote"]').value.trim() : '';
}
function lentChip(x) { return x.lent ? `<span class="lenttag">verliehen${x.lentNote ? ' · ' + U.esc(x.lentNote.slice(0, 30)) : ''}</span>` : ''; }
function field(label, f, { type = 'text', ph = '', num = false, attrs = '' } = {}) {
  return `<label class="fld"><span>${label}</span><input type="${type}" data-f="${f}" ${num ? 'data-num inputmode="decimal"' : ''} ${attrs}></label>`;
}
function area(label, f, ph = '', rows = 3) {
  return `<label class="fld"><span>${label}</span><textarea data-f="${f}" rows="${rows}"></textarea></label>`;
}
function select(label, f, options) {
  return `<label class="fld"><span>${label}</span><select data-f="${f}">${options.map(([v, t]) => `<option value="${U.esc(v)}">${U.esc(t)}</option>`).join('')}</select></label>`;
}

/* ---------- Daten-Helfer ---------- */
async function framesOf(rollId) {
  const fr = await DB.byIndex('frames', 'rollId', rollId);
  return fr.sort((a, b) => a.index - b.index);
}
async function stocksMap() {
  const m = new Map(); (await DB.all('stocks')).forEach(s => m.set(s.id, s)); return m;
}
async function deleteImage(id) {
  if (!id) return; U.forgetImg(id); await DB.del('images', id);
}

/* ---------- Filme ---------- */
async function viewStocks() {
  setHeader('Alle Filme', { back: true, action: `<a class="btn small" href="#/film/neu">+ Film</a>` });
  const stocks = (await DB.all('stocks')).filter(s => s.id !== 'film-unbekannt').sort((a, b) => U.stockLabel(a).localeCompare(U.stockLabel(b)));
  const rolls = await DB.all('rolls');
  const count = id => rolls.filter(r => r.stockId === id).length;
  const items = await Promise.all(stocks.map(async s => `
      <a class="item stockitem" href="#/film/${s.id}" data-q="${U.esc(U.stockQ(s, TYPES[s.type] || ''))}">
        <span class="stockart">${await filmArt(s, 44)}</span>
        <div><b>${U.esc(U.stockLabel(s))}</b><div class="sub2">${TYPES[s.type] || ''} · ISO ${U.esc(s.isoLabel || s.boxIso || '?')}${s.myIso ? ' · ich: ' + U.esc(s.myIso) : ''}</div></div>
        <span class="cnt">${count(s.id) || ''}</span>
      </a>`));
  view.innerHTML = `
    ${gearSwitch('filme')}
    <div class="wizsec"><input type="search" placeholder=" " id="qStock" aria-label="Suchen" autocomplete="off"></div>
    <div class="list" id="stockList">${items.join('')}</div>`;
  view.querySelector('#qStock').addEventListener('input', e => {
    const q = U.nq(e.target.value);
    view.querySelectorAll('#stockList .item').forEach(el => { el.hidden = !el.dataset.q.includes(q); });
    const list = view.querySelector('#stockList');
    U.emptyHint(list, q && ![...list.querySelectorAll('.item')].some(el => !el.hidden), UPS_FILM);
  });
}

// Belichtungsrechner für Nachtaufnahmen: Schwarzschild-Korrektur nach der Angabe des jeweiligen Films
const NIGHT_TIMES = ['1', '2', '4', '8', '15', '30', '60', '120', '240', '480'];
const fmtLong = t => t >= 60 ? `${Math.floor(t / 60)} min${Math.round(t % 60) ? ' ' + Math.round(t % 60) + ' s' : ''}` : U.fmtSec(t);
function ruleText(st) {
  const r = st?.reciprocity;
  if (!r) return 'Für diesen Film ist keine Herstellerangabe hinterlegt.';
  if (r.model === 'power') return `Bis ${r.threshold || 1} s keine Korrektur, darüber Tc = Tm^${String(r.p).replace('.', ',')}.`;
  if (r.model === 'table') return `Herstellertabelle: ${r.points.map(([m, c]) => `${fmtLong(m)} → ${fmtLong(c)}`).join(', ')}. Zwischenwerte rechnet die App logarithmisch.`;
  if (r.model === 'none') return `Bis ${r.upTo} s keine Korrektur. Für längere Zeiten nennt der Hersteller keine Werte.`;
  if (r.model === 'custom' && r.p) return `Eigener Faktor: Tc = Tm^${String(r.p).replace('.', ',')}.`;
  return 'Für diesen Film sind keine geprüften Werte hinterlegt.';
}
async function viewCalc() {
  setHeader('Belichtungsrechner');
  const stocks = (await DB.all('stocks')).filter(s => s.id !== 'film-unbekannt').sort((a, b) => U.stockLabel(a).localeCompare(U.stockLabel(b)));
  let last = null;
  try { last = localStorage.getItem('kb-night-stock'); } catch (_) {}
  view.innerHTML = `
    <div class="card night">
      <h3 class="sub nighthead">${ART.moon}Nachtaufnahme</h3>
      <div class="fld"><span>Film</span>
      <div class="searchrow"><input type="search" placeholder=" " id="rcQ" aria-label="Film suchen" autocomplete="off"><select id="rcStock">${stocks.map(s => `<option value="${s.id}"${s.id === last ? ' selected' : ''}>${U.esc(U.stockLabel(s))}${s.reciprocity && s.reciprocity.model !== 'unknown' ? '' : ' (keine Angabe)'}</option>`).join('')}</select></div>
      <p class="ups" id="rcNone" hidden>Ups, der Film ist hier noch nicht gespeichert. <a href="#/film/neu">Film anlegen</a></p></div>
      <div class="rule" id="rcRule"></div>
      <div class="qlabel">Gemessene Zeit</div>
      <div class="chipwrap" id="rcChips">${NIGHT_TIMES.map(t => `<button type="button" class="chip" data-t="${t}">${fmtLong(Number(t))}</button>`).join('')}
        <input class="chip-input" id="rcTime" placeholder="andere"></div>
      <div id="rcOut" class="nightout"></div>
      <div id="rcTable"></div>
    </div>`;
  const $ = id => view.querySelector('#' + id);
  const stock = () => stocks.find(s => s.id === $('rcStock').value);
  const showRule = () => {
    const st = stock(), r = st?.reciprocity;
    const src = r?.source;
    $('rcRule').innerHTML = `<p>${U.esc(ruleText(st))}</p>${st?.nightNotes ? `<p class="hint">${U.esc(st.nightNotes)}</p>` : ''}${src ? `<p class="hint">Quelle: ${src.url ? `<a href="${U.esc(src.url)}" target="_blank" rel="noopener">${U.esc(src.label)}</a>` : U.esc(src.label)}</p>` : ''}`;
    const rows = NIGHT_TIMES.map(Number).map(t => { const x = U.reciprocity(st, t); return x.ok ? `<tr><td>${fmtLong(t)}</td><td>${fmtLong(x.tc)}</td></tr>` : ''; }).join('');
    $('rcTable').innerHTML = rows ? `<table class="nighttable"><thead><tr><th>gemessen</th><th>belichten</th></tr></thead><tbody>${rows}</tbody></table>` : '';
  };
  const calc = t => {
    const out = $('rcOut');
    if (!(t > 0)) { out.innerHTML = ''; return; }
    const r = U.reciprocity(stock(), t);
    out.innerHTML = r.ok
      ? `<span class="sub2">Belichten</span><b>${fmtLong(r.tc)}</b><span class="sub2">${r.tc > t ? (Math.log2(r.tc / t)).toFixed(1).replace('.', ',') + ' Blenden mehr · ' : ''}${U.esc(r.note)}</span>`
      : `<span class="sub2">${U.esc(r.msg)}</span>`;
  };
  let cur = null;
  $('rcChips').addEventListener('click', e => {
    const b = e.target.closest('[data-t]'); if (!b) return;
    cur = Number(b.dataset.t); $('rcTime').value = '';
    view.querySelectorAll('#rcChips .chip').forEach(c => c.classList.toggle('on', c === b));
    calc(cur);
  });
  $('rcTime').addEventListener('input', e => { cur = U.parseShutter(e.target.value); view.querySelectorAll('#rcChips .chip').forEach(c => c.classList.remove('on')); calc(cur); });
  // Suche: Liste auf passende Filme eingrenzen und den ersten Treffer wählen
  $('rcQ').addEventListener('input', e => {
    const q = U.nq(e.target.value);
    let first = null;
    [...$('rcStock').options].forEach(o => { const hit = !q || U.nq(o.textContent).includes(q); o.hidden = !hit; o.disabled = !hit; if (hit && !first) first = o; });
    $('rcNone').hidden = !!first;
    if (first && $('rcStock').selectedOptions[0]?.hidden !== false) { $('rcStock').value = first.value; }
    if (first && $('rcStock').value !== first.value && $('rcStock').selectedOptions[0].hidden) $('rcStock').value = first.value;
    if (first) { $('rcStock').dispatchEvent(new Event('change')); }
  });
  $('rcStock').addEventListener('change', () => { try { localStorage.setItem('kb-night-stock', $('rcStock').value); } catch (_) {} showRule(); calc(cur); });
  showRule();
}

function setupLatitude(box, stocks) {
  const $ = id => box.querySelector('#' + id);
  const stockOf = () => stocks.find(s => s.id === $('laStock').value);
  const fillEi = () => { const st = stockOf(); $('laEi').value = parseFloat(st?.myIso) || st?.boxIso || ''; };
  fillEi();
  const calc = () => {
    const st = stockOf();
    const ref = $('laRef').value;
    $('laMeter').hidden = ref !== 'meter';
    $('laMeterHint').hidden = ref !== 'meter';
    $('laEvBox').hidden = ref !== 'ev';
    const out = $('laOut');
    const src = $('laSrc');
    const ei = parseFloat(String($('laEi').value).replace(',', '.'));
    const N = U.parseAperture($('laN').value);
    const t = U.parseShutter($('laT').value);
    src.innerHTML = '';
    if (!(ei > 0 && N > 0 && t > 0)) { out.innerHTML = '<span class="sub2">EI, Blende und Zeit eintragen.</span>'; return; }
    let lo, hi;
    if (ref === 'meter') {
      const mN = U.parseAperture($('laMN').value), mT = U.parseShutter($('laMT').value);
      if (!(mN > 0 && mT > 0)) { out.innerHTML = '<span class="sub2">Gemessene Blende und Zeit eintragen.</span>'; return; }
      // Messung gilt für das EI; auf ISO 100 zurückrechnen. Gemessene Zeit ist unkorrigiert (Messwert).
      lo = hi = U.evOf(mN, mT) - Math.log2(ei / 100);
    } else if (ref === 'ev') {
      const ev = parseFloat(String($('laEv').value).replace(',', '.'));
      if (isNaN(ev)) { out.innerHTML = '<span class="sub2">Lichtwert eintragen.</span>'; return; }
      lo = hi = ev;
    } else {
      const sc = EV_SCENES[Number(ref.slice(1))]; lo = sc[1]; hi = sc[2];
      src.innerHTML = `Lichtwerte: <a href="${EV_SOURCE.url}" target="_blank" rel="noopener">${U.esc(EV_SOURCE.label)}</a>. Richtwerte, die echte Szene kann deutlich abweichen.`;
    }
    const r = U.latitude({ stock: st, ei, N, t, evNeedLo: lo, evNeedHi: hi });
    const dev = r.devMin === r.devMax ? U.fmtStops(r.devMin) : `${U.fmtStops(r.devMin)} bis ${U.fmtStops(r.devMax)}`;
    const mid = (r.devMin + r.devMax) / 2;
    const word = Math.abs(mid) < 0.15 ? 'passend belichtet' : (mid > 0 ? 'überbelichtet' : 'unterbelichtet');
    // Spielraum des Films
    const lu = parseFloat(st?.latUnder), lov = parseFloat(st?.latOver);
    let verdict = '', band = null;
    if (lu > 0 && lov > 0) {
      band = [-lu, lov];
      const inside = r.devMin >= -lu && r.devMax <= lov;
      const partly = !inside && r.devMax >= -lu && r.devMin <= lov;
      verdict = inside ? `<span class="ok">Liegt im eingetragenen Spielraum (−${lu} / +${lov}).</span>`
        : partly ? `<span class="warn">Liegt teilweise außerhalb des eingetragenen Spielraums (−${lu} / +${lov}).</span>`
        : `<span class="bad">Liegt außerhalb des eingetragenen Spielraums (−${lu} / +${lov}).</span>`;
      if (st.latSource) verdict += `<br><span class="sub2">Quelle Spielraum: ${U.esc(st.latSource)}</span>`;
    } else {
      verdict = `<span class="sub2">Für diesen Film ist kein Spielraum eingetragen. Du kannst ihn unter Filme → ${U.esc(U.stockLabel(st))} ergänzen.</span>`;
      if (st?.type === 'farbneg') verdict += `<br><span class="sub2">${U.esc(LAB_LATITUDE_NOTE.text)} <a href="${LAB_LATITUDE_NOTE.url}" target="_blank" rel="noopener">Quelle</a></span>`;
    }
    let recip = '';
    if (r.recipApplied) recip = `<br><span class="sub2">Schwarzschild berücksichtigt: ${U.fmtSec(t)} wirken auf diesem Film wie ${U.fmtSec(r.tEffective)}.</span>`;
    if (r.recipUnknown) recip = `<br><span class="sub2">Achtung: Für Zeiten über 1 s fehlen Schwarzschild-Werte. Die Abweichung ist ohne Korrektur gerechnet und fällt in Wirklichkeit eher zur Unterbelichtung aus.</span>`;
    const ideal = `<br><span class="sub2">Bei f/${String(N).replace('.', ',')} wäre ${U.fmtSec(r.tIdeal)} richtig${r.tIdeal > 1 ? (r.tIdealCorrected ? `, mit Schwarzschild ${U.fmtSec(r.tIdealCorrected)}` : ', Schwarzschild-Korrektur unbekannt') : ''}.</span>`;
    out.innerHTML = `<b>${dev} Blenden</b> · ${word}${ideal}${recip}${latBar(r.devMin, r.devMax, band)}<div>${verdict}</div>`;
  };
  $('laStock').addEventListener('change', () => { fillEi(); calc(); });
  box.addEventListener('input', calc);
  box.addEventListener('change', calc);
  calc();
}

function latBar(a, b, band) {
  const min = -6, max = 8, pct = v => ((Math.max(min, Math.min(max, v)) - min) / (max - min)) * 100;
  const ticks = [];
  for (let v = min; v <= max; v += 2) ticks.push(`<span style="left:${pct(v)}%">${v > 0 ? '+' + v : v}</span>`);
  return `<div class="latbar" aria-hidden="true">
    ${band ? `<div class="latband" style="left:${pct(band[0])}%;width:${pct(band[1]) - pct(band[0])}%"></div>` : ''}
    <div class="latzero" style="left:${pct(0)}%"></div>
    <div class="latmark" style="left:${pct(a)}%;width:${Math.max(1.2, pct(b) - pct(a))}%"></div>
    <div class="latticks">${ticks.join('')}</div>
  </div>`;
}

async function viewStock(id) {
  let stock;
  if (id === 'neu') {
    stock = { id: U.uid(), maker: '', name: '', type: 'sw', process: 'SW', boxIso: null, reciprocity: { model: 'unknown' }, builtin: false };
    await DB.put('stocks', stock);
    FRESH_ID = stock.id;
    location.replace('#/film/' + stock.id);
    return;
  }
  stock = await DB.get('stocks', id);
  if (!stock) { location.replace('#/filme'); return; }
  setHeader(U.stockLabel(stock), { back: true });
  const r = stock.reciprocity || { model: 'unknown' };
  const src = r.source ? `<a href="${U.esc(r.source.url)}" target="_blank" rel="noopener">${U.esc(r.source.label)}</a>` : 'keine';
  let recipText = '';
  if (r.model === 'power') recipText = `Formel Tc = Tm<sup>${r.p}</sup> für Zeiten über ${r.threshold || 1} s.`;
  else if (r.model === 'table') recipText = 'Tabelle: ' + r.points.filter(p => p[0] >= 1).map(p => `${p[0]} s → ${p[1]} s`).join(', ') + '.';
  else if (r.model === 'none') recipText = `Bis ${r.upTo} s keine Korrektur, darüber keine Herstellerwerte.`;
  else if (r.model === 'custom') recipText = 'Eigener Faktor.';
  else recipText = 'Keine geprüften Herstellerwerte hinterlegt.';

  const rolls = (await DB.all('rolls')).filter(x => x.stockId === id);
  view.innerHTML = `
  <div class="artrow">
    <div class="artbox" id="stockArt">${await filmArt(stock, 120)}</div>
    <div class="artbtns">
      <label class="btn ghost small">${stock.photoId ? 'Foto ersetzen' : 'Foto der Packung'}<input type="file" accept="image/*" hidden id="stockPhoto"></label>
      ${stock.photoId ? '<button class="btn ghost small" id="stockPhotoRm">Foto entfernen</button>' : ''}
      <p class="hint">Ohne eigenes Foto zeigt die App eine neutrale Filmdose mit ISO.</p>
    </div>
  </div>
  <div class="card" id="sf">
    ${field('Hersteller', 'maker')}
    ${field('Name', 'name')}
    ${select('Typ', 'type', Object.entries(TYPES))}
    ${select('Prozess', 'process', [['SW', 'SW'], ['C-41', 'C-41'], ['E-6', 'E-6'], ['ECN-2', 'ECN-2'], ['sonst', 'Sonstiges']])}
    ${field('Box Speed (ISO)', 'boxIso', { num: true })}
    <div class="fld"><span>Erhältlich als</span><div class="chips" id="fmtChips">${[['135', 'Kleinbild'], ['120', 'Mittelformat'], ['110', '110']].map(([k, t]) => `<button type="button" class="chip${(stock.formats || []).includes(k) ? ' on' : ''}" data-fmt="${k}">${t}</button>`).join('')}</div>
    <p class="hint">Ohne Auswahl erscheint der Film bei Kleinbild und Mittelformat.</p></div>
    ${stock.makerNote ? `<div class="note">${U.esc(stock.makerNote)}<br><span class="sub2">Quelle: ${src}</span></div>` : ''}
    <h3 class="sub">Empfohlene ISO (allgemeine Meinung)</h3>
    ${field('Wert', 'communityIso')}
    ${field('Quelle dafür', 'communitySource')}
    <h3 class="sub">Eigene Präferenz</h3>
    ${field('Meine ISO/EI', 'myIso')}
    ${area('Warum, Erfahrungen', 'myNotes', '')}
    <h3 class="sub">Nacht und Langzeit</h3>
    <div class="note">${recipText}<br><span class="sub2">Quelle: ${src}</span></div>
    <h3 class="sub">Belichtungsspielraum</h3>
    <p class="hint">Für den Rechner. Nur mit Quelle oder eigenen Tests eintragen.</p>
    <div class="two">
      ${field('Blenden unter', 'latUnder', { num: true })}
      ${field('Blenden über', 'latOver', { num: true })}
    </div>
    ${field('Quelle Spielraum', 'latSource')}
    ${area('Belichtungsspielraum nachts (eigene Notizen)', 'nightNotes', '', 4)}
    ${r.model === 'unknown' || r.model === 'custom' || !stock.builtin ? `
      <h3 class="sub">Eigener Schwarzschild-Faktor</h3>
      <p class="hint">Nur eintragen, wenn du eine Quelle oder eigene Tests hast. Formel Tc = Tm^p.</p>
      ${field('Faktor p', 'reciprocity.p', { num: true })}` : ''}
    ${field('Datenblatt-Link', 'datasheet', { type: 'url' })}
  </div>
  <a class="btn ghost wide" href="#/tagebuch/${stock.id}" style="margin:0 16px 12px;width:calc(100% - 32px)">Filmtagebuch zu diesem Film</a>
  <div class="card"><h3 class="sub">Rollen mit diesem Film</h3>${rolls.length ? rolls.map(x => `<a class="item" href="#/rolle/${x.id}"><span>${U.esc(x.title || U.fmtDate(x.loadedAt) || 'Rolle')}</span><span class="sub2">EI ${U.esc(x.ei || stock.boxIso || '?')}</span></a>`).join('') : '<p class="hint">Noch keine.</p>'}</div>
  ${rolls.length || FRESH_ID === stock.id ? '' : '<button class="btn danger wide" id="delStock">Film löschen</button>'}`;
  bind(view.querySelector('#sf'), stock, 'stocks', () => {
    if (stock.reciprocity && stock.reciprocity.p && stock.reciprocity.model === 'unknown') { stock.reciprocity.model = 'custom'; DB.put('stocks', stock); }
    setHeader(U.stockLabel(stock), { back: true });
  });
  view.querySelector('#fmtChips').addEventListener('click', async e => {
    const b = e.target.closest('[data-fmt]'); if (!b) return;
    const set = new Set(stock.formats || []);
    set.has(b.dataset.fmt) ? set.delete(b.dataset.fmt) : set.add(b.dataset.fmt);
    stock.formats = set.size ? [...set] : undefined;
    b.classList.toggle('on', set.has(b.dataset.fmt));
    await DB.put('stocks', stock);
  });
  view.querySelector('#stockPhoto').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    const rec = await U.storeImage(f, 'pack');
    await deleteImage(stock.photoId); stock.photoId = rec.id; await DB.put('stocks', stock); route();
  });
  view.querySelector('#stockPhotoRm')?.addEventListener('click', async () => {
    await deleteImage(stock.photoId); stock.photoId = null; await DB.put('stocks', stock); route();
  });
  view.querySelector('#delStock')?.addEventListener('click', async () => {
    if (!confirm('Film aus der Bibliothek löschen?')) return;
    await DB.del('stocks', stock.id); location.replace('#/filme');
  });
}

/* ---------- Mehr: Backup, Speicher ---------- */
async function viewMore() {
  setHeader('Sicherung und Speicher', { back: true });
  let est = '';
  if (navigator.storage?.estimate) {
    try {
      const e = await navigator.storage.estimate();
      est = `Belegt: ${(e.usage / 1048576).toFixed(1).replace('.', ',')} MB von ca. ${(e.quota / 1073741824).toFixed(1).replace('.', ',')} GB`;
    } catch (_) {}
  }
  let persisted = null;
  try { persisted = navigator.storage?.persisted ? await navigator.storage.persisted() : null; } catch (_) {}
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const lastBackup = (await DB.get('meta', 'backup'))?.at;
  view.innerHTML = `
  <div class="card">
    <h3 class="sub">Sicherung</h3>
    <p>Alle Daten liegen nur auf diesem Gerät. Die Sicherung ist eine ZIP-Datei mit allen Fotos in voller Größe und allem anderen: Rollen, Frames, Notizen, Kameraschrank, Kühlschrank, Favoriten, Reihenfolgen, Labore und Einstellungen. „Sicherung einspielen“ stellt daraus genau diesen Stand wieder her, auch nach einem Zurücksetzen oder auf einem neuen Gerät.</p>
    <p class="hint">Letzte Sicherung: ${lastBackup ? U.fmtDate(lastBackup) : 'noch keine'}</p>
    <button class="btn wide" id="exp">Sicherung erstellen</button>
    <label class="btn ghost wide">Sicherung einspielen<input type="file" accept=".zip,application/zip" multiple hidden id="imp"></label>
    <p class="hint">Große Sicherungen bestehen aus mehreren Teilen. Beim Einspielen alle Teile zusammen auswählen.</p>
  </div>
  <div class="card">
    <h3 class="sub">Speicher</h3>
    <p>${est || 'Speicherbelegung nicht abrufbar.'}</p>
    <p>Als App installiert: ${standalone ? 'ja' : /Android/i.test(navigator.userAgent) ? 'nein. In Chrome im Menü „App installieren“ wählen und nur noch das Symbol verwenden.' : 'nein. In Safari „Teilen“ → „Zum Home-Bildschirm“ wählen und nur noch das Symbol verwenden.'}</p>
    ${persisted !== null ? `<p>Dauerhafter Speicher gewährt: ${persisted ? 'ja' : 'nein'}</p>` : ''}
  </div>
  <div class="card">
    <h3 class="sub">Alles löschen</h3>
    <button class="btn danger wide" id="wipe">Alle Daten auf diesem Gerät löschen</button>
  </div>
  <p class="hint pad">Bibliotheken: JSZip, exifr (Lizenzen im Ordner vendor).</p>`;
  view.querySelector('#exp').addEventListener('click', exportZip);
  view.querySelector('#imp').addEventListener('change', e => importZip(e.target.files));
  view.querySelector('#wipe').addEventListener('click', async () => {
    if (!confirm('Wirklich alle Rollen, Bilder und Filme auf diesem Gerät löschen?')) return;
    if (!confirm('Letzte Rückfrage: Ohne Sicherung sind die Daten weg.')) return;
    for (const s of DB.STORES) await DB.clear(s);
    location.hash = '#/'; location.reload();
  });
}

// v238: Sicherung ohne Speicherüberlauf. Vorher lagen alle Fotos gleichzeitig im Arbeitsspeicher und die ZIP-Datei
// entstand mehrfach als Kopie, auf dem iPhone brach das bei vielen Fotos ohne Meldung ab. Jetzt wird jedes Foto einzeln
// gelesen und als Teil einer unkomprimierten ZIP-Datei abgelegt. Das Teilen löst ein eigener Knopf aus,
// weil iOS das Teilen-Fenster nur direkt nach einem Tipp erlaubt.
const ZIPW = (() => {
  let table = null;
  const crc32 = u8 => {
    if (!table) { table = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; } }
    let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = table[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  };
  return () => {
    const parts = [], central = []; let offset = 0;
    const enc = new TextEncoder();
    const now = new Date(), dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    return {
      // data: ArrayBuffer, Uint8Array oder Text
      add(name, data) {
        const u8 = typeof data === 'string' ? enc.encode(data) : data instanceof Uint8Array ? data : new Uint8Array(data);
        const nm = enc.encode(name), crc = crc32(u8), size = u8.length;
        if (offset + size > 0xFFFFFF00) throw new Error('Die Sicherung wäre größer als 4 GB');
        const h = new DataView(new ArrayBuffer(30));
        h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
        h.setUint16(10, dosTime, true); h.setUint16(12, dosDate, true); h.setUint32(14, crc, true); h.setUint32(18, size, true); h.setUint32(22, size, true);
        h.setUint16(26, nm.length, true); h.setUint16(28, 0, true);
        // als Blob ablegen, damit die Bilddaten nicht im Skript-Speicher liegen bleiben
        parts.push(new Blob([h.buffer, nm, u8]));
        const c = new DataView(new ArrayBuffer(46));
        c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
        c.setUint16(12, dosTime, true); c.setUint16(14, dosDate, true); c.setUint32(16, crc, true); c.setUint32(20, size, true); c.setUint32(24, size, true);
        c.setUint16(28, nm.length, true); c.setUint32(42, offset, true);
        central.push(c.buffer, nm);
        offset += 30 + nm.length + size;
      },
      finish() {
        const n = central.length / 2, cd = new Blob(central), e = new DataView(new ArrayBuffer(22));
        if (n > 0xFFFE) throw new Error('Zu viele Dateien für eine Sicherung');
        e.setUint32(0, 0x06054b50, true); e.setUint16(8, n, true); e.setUint16(10, n, true); e.setUint32(12, cd.size, true); e.setUint32(16, offset, true);
        return new Blob([...parts, cd, e.buffer], { type: 'application/zip' });
      }
    };
  };
})();

// v239: Sicherung in Teilen. Jeder Teil ist eine eigene ZIP-Datei von höchstens rund 100 MB und wird gespeichert,
// bevor der nächste entsteht. So liegt nie die ganze Sammlung im Arbeitsspeicher. Jeder Teil enthält alle Daten
// außer den Fotos und zusätzlich seine eigenen Fotos, das Einspielen nimmt alle Teile zusammen entgegen.
const BK_PART = 100 * 1048576;
async function exportZip() {
  const ov = document.createElement('div'); ov.className = 'modalbg';
  ov.innerHTML = `<div class="modal bkmodal" role="dialog" aria-modal="true" aria-label="Sicherung"><h2>Sicherung</h2>
    <p class="sub2" id="bkState"></p><div class="bkbar"><i id="bkBar"></i></div>
    <div class="modalfoot"><button class="closex" id="bkX" aria-label="Schließen">${ART.x}</button><button class="btn" id="bkSave" hidden></button></div></div>`;
  document.body.appendChild(ov);
  let stop = false;
  const $ = q => ov.querySelector(q), tr = t => I18N && I18N.t ? I18N.t(t) : t;
  $('#bkState').textContent = tr('Wird vorbereitet …');
  $('#bkX').onclick = () => { stop = true; ov.remove(); };
  const pause = ms => new Promise(r => setTimeout(r, ms));
  try {
    const base = { app: 'kontaktbogen', version: 2, exportedAt: new Date().toISOString() };
    // Version 2: auch die Geräte-Einstellungen aus localStorage (Lichtmodus, Sprache, aufgeklappte Bereiche, Alben, Sortierung, gesehene Hinweise)
    base.local = {};
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith('kb-')) base.local[k] = localStorage.getItem(k); } } catch (_) {}
    for (const s of ['stocks', 'cameras', 'lenses', 'fridge', 'rolls', 'frames', 'meta']) base[s] = await DB.all(s);
    const ids = await DB.keys('images');
    base.imagesTotal = ids.length;
    const stamp = U.today();
    let n = 0, part = 0, skipped = 0, saved = 0;
    // einen Teil bauen: Fotos ab Position n, bis die Grenze erreicht ist
    const build = async () => {
      const zip = ZIPW(), images = []; let size = 0; part++;
      while (n < ids.length && (size < (window.__bkPart || BK_PART) || !images.length)) {
        if (stop) return null;
        const rec = await DB.get('images', ids[n]); n++;
        if (!rec) continue;
        const { blob, thumb, data: _d, tdata, ...rest } = rec;
        // neue Einträge liegen als ArrayBuffer vor, ältere als Blob
        const full = rec.data || (rec.blob && await rec.blob.arrayBuffer()), small = rec.tdata || (rec.thumb && await rec.thumb.arrayBuffer());
        if (!full) { skipped++; continue; }
        images.push(rest);
        zip.add(`bilder/${rec.id}.jpg`, full); size += full.byteLength;
        if (small) { zip.add(`bilder/${rec.id}_klein.jpg`, small); size += small.byteLength; }
        $('#bkState').textContent = `Foto ${n} von ${ids.length}`;
        $('#bkBar').style.width = Math.round(n / Math.max(1, ids.length) * 100) + '%';
        if (n % 4 === 0) await pause(0);   // Anzeige nachziehen und Speicher freigeben lassen
      }
      const last = n >= ids.length;
      zip.add('daten.json', JSON.stringify({ ...base, part, lastPart: last, images }, null, 1));
      return { out: zip.finish(), count: images.length, last };
    };
    const step = async () => {
      $('#bkSave').hidden = true;
      const p = await build(); if (!p || stop) return;
      const single = p.last && part === 1;
      const name = single ? `lightleak-${stamp}.zip` : `lightleak-${stamp}-teil${part}.zip`;
      const mb = p.out.size / 1048576, mbTxt = (mb >= 100 ? Math.round(mb) : mb.toFixed(1).replace('.', ',')) + ' MB';
      $('#bkState').textContent = single
        ? `${mbTxt} · ${p.count} ${p.count === 1 ? 'Foto' : 'Fotos'}${skipped ? ` · ${skipped} ohne Bilddaten übersprungen` : ''}`
        : `Teil ${part}${p.last ? ' (letzter)' : ''} · ${mbTxt} · Fotos bis ${n} von ${ids.length}`;
      const btn = $('#bkSave'); btn.textContent = single ? tr('Sicherung speichern') : `Teil ${part} speichern`; btn.hidden = false;
      let cur = p;
      btn.onclick = async () => {
        const file = new File([cur.out], name, { type: 'application/zip' });
        let ok = false;
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          try { await navigator.share({ files: [file], title: name }); ok = true; }
          catch (e) { if (e.name === 'AbortError') return; }
        }
        if (!ok) downloadBlob(cur.out, name);
        saved++; const wasLast = cur.last; cur = null;   // Teil freigeben, bevor der nächste entsteht
        if (wasLast) {
          await DB.put('meta', { id: 'backup', at: new Date().toISOString() }); ov.remove();
          U.toast(saved > 1 ? `Sicherung erstellt, ${saved} Teile` : 'Sicherung erstellt');
          if (location.hash.startsWith('#/mehr')) route();
          return;
        }
        $('#bkState').textContent = tr('Wird vorbereitet …');
        await pause(400);
        try { await step(); } catch (e) { fail(e); }
      };
    };
    const fail = e => { console.error(e); $('#bkSave').hidden = true; $('#bkState').textContent = 'Sicherung fehlgeschlagen: ' + (e && e.message ? e.message : e); $('#bkState').classList.add('bkerr'); };
    try { await step(); } catch (e) { fail(e); }
  } catch (e) {
    console.error(e);
    $('#bkState').textContent = 'Sicherung fehlgeschlagen: ' + (e && e.message ? e.message : e);
    $('#bkState').classList.add('bkerr');
  }
}
function downloadBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// v239: nimmt eine Sicherung oder alle Teile einer Sicherung entgegen
async function importZip(files) {
  files = files instanceof File || files instanceof Blob ? [files] : [...(files || [])];
  if (!files.length) return;
  if (!confirm('Sicherung einspielen? Vorhandene Daten auf diesem Gerät werden dabei ersetzt.')) return;
  try {
    U.toast('Lese Sicherung …');
    let based = false, n = 0, total = null, parts = new Set(), sawLast = false;
    for (const file of files) {
      const zip = await JSZip.loadAsync(file);
      const entry = zip.file('daten.json'); if (!entry) throw new Error('Keine Lightleak-Sicherung');
      const data = JSON.parse(await entry.async('string'));
      if (data.app !== 'kontaktbogen') throw new Error('Keine Lightleak-Sicherung');
      if (!based) {
        for (const s of DB.STORES) await DB.clear(s);
        for (const s of ['stocks', 'cameras', 'lenses', 'fridge', 'rolls', 'frames', 'meta']) await DB.putMany(s, data[s] || []);
        try { for (const [k, v] of Object.entries(data.local || {})) if (k.startsWith('kb-')) localStorage.setItem(k, v); } catch (_) {}
        based = true;
      }
      if (data.part) { parts.add(data.part); if (data.lastPart) sawLast = data.part; } else sawLast = true;
      if (data.imagesTotal != null) total = data.imagesTotal;
      for (const meta of data.images || []) {
        const full = zip.file(`bilder/${meta.id}.jpg`), small = zip.file(`bilder/${meta.id}_klein.jpg`);
        if (!full) continue;
        const buf = await full.async('arraybuffer');
        const tbuf = small ? await small.async('arraybuffer') : buf;
        await DB.put('images', { ...meta, data: buf, tdata: tbuf, type: meta.type || 'image/jpeg' });
        if (++n % 10 === 0) U.toast(total ? `Bilder: ${n}/${total}` : `Bilder: ${n}`);
      }
    }
    U._urls.forEach(u => { if (u.startsWith('blob:')) URL.revokeObjectURL(u); }); U._urls.clear();
    // fehlen Teile? Der letzte Teil kennt seine Nummer, alle davor müssen dabei sein
    const missing = []; if (parts.size) { const max = sawLast || Math.max(...parts); for (let k = 1; k <= max; k++) if (!parts.has(k)) missing.push(k); }
    if (parts.size && (!sawLast || missing.length)) alert(`Es fehlen Teile der Sicherung${missing.length ? ': Teil ' + missing.join(', ') : ' (der letzte Teil fehlt)'}. Eingespielt sind ${n} Fotos. Zum Vervollständigen alle Teile zusammen auswählen und noch einmal einspielen.`);
    U.toast('Sicherung eingespielt');
    location.hash = '#/';
    location.reload();
  } catch (e) {
    alert('Einspielen fehlgeschlagen: ' + e.message);
  }
}


/* Ein Fenster zieht sich langsam aus dem Knopf auf, wie „Film einlegen“. Gibt die passende Schließen-Funktion zurück. */
function growFrom(ov, btn) {
  const m = ov.querySelector('.modal');
  if (!m || matchMedia('(prefers-reduced-motion: reduce)').matches) return () => ov.remove();
  const ease = 'cubic-bezier(.2,.8,.2,1)', dur = 340; // gleiche Dauer und Kurve wie die Karte „Film einlegen“
  const geo = () => {
    const a = btn.getBoundingClientRect(), b = m.getBoundingClientRect();
    return `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${Math.max(a.width / b.width, .02)}, ${Math.max(a.height / b.height, .02)})`;
  };
  m.style.transformOrigin = '0 0';
  const kids = [...m.children];
  const start = geo();
  m.animate([{ transform: start, borderRadius: '999px' }, { transform: 'none', borderRadius: getComputedStyle(m).borderRadius }], { duration: dur, easing: ease });
  ov.animate([{ backgroundColor: 'transparent', backdropFilter: 'blur(0)' }, {}], { duration: dur, easing: 'ease' });
  kids.forEach(k => k.animate([{ opacity: 0 }, { opacity: 0, offset: .47 }, { opacity: 1 }], { duration: 380, easing: 'ease' }));
  let closing = false;
  return () => {
    if (closing) return; closing = true;
    if (!btn.isConnected) { ov.remove(); return; }
    kids.forEach(k => k.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }));
    const an = m.animate([{ transform: 'none' }, { transform: geo(), borderRadius: '999px' }], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' });
    ov.animate([{}, { backgroundColor: 'transparent', backdropFilter: 'blur(0)' }], { duration: 320, fill: 'forwards' });
    an.onfinish = () => ov.remove();
  };
}

// Suchen mit eingeblendeter Tastatur: Fenster und Seite schrumpfen nicht, das Suchfeld bleibt oben, die Treffer stehen direkt darunter
// im sichtbaren Bereich über der Tastatur. Kein „OK“ auf der Tastatur nötig, um die Treffer zu sehen.
(() => {
  const vv = window.visualViewport;
  const fit = () => {
    document.querySelectorAll('.modalbg').forEach(bg => {
      if (!vv) return;
      bg.style.top = vv.offsetTop + 'px'; bg.style.height = vv.height + 'px'; bg.style.bottom = 'auto';
      const m = bg.querySelector('.modal'); if (!m) return;
      m.style.maxHeight = Math.round(vv.height - 10) + 'px';
      if (m.dataset.lockH) m.style.minHeight = Math.min(+m.dataset.lockH, Math.round(vv.height - 10)) + 'px';
    });
  };
  if (vv) { vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); }
  const toTop = inp => {
    const box = inp.closest('.modal, .lsbody');
    if (box) {
      const y = inp.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 10;
      if (Math.abs(box.scrollTop - y) > 4) box.scrollTo({ top: y, behavior: 'smooth' });
    } else {
      const head = document.querySelector('.topbar')?.getBoundingClientRect().bottom || 60;
      const y = inp.getBoundingClientRect().top + window.scrollY - head - 10;
      // Seite darf beim Filtern nicht kürzer werden, sonst springt das Suchfeld nach unten
      const v = document.getElementById('view');
      if (v) v.style.minHeight = Math.ceil(y + window.innerHeight + 40) + 'px';
      window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
    }
  };
  document.addEventListener('focusin', e => {
    const inp = e.target.closest?.('input[type=search]'); if (!inp) return;
    const m = inp.closest('.modal');
    if (m && !m.dataset.lockH) m.dataset.lockH = m.offsetHeight;   // aktuelle Höhe festhalten: das Fenster wird beim Filtern nicht kleiner
    fit();
    setTimeout(() => toTop(inp), 250);   // nach dem Einblenden der Tastatur
  });
  document.addEventListener('input', e => {
    const inp = e.target.closest?.('input[type=search]'); if (inp) requestAnimationFrame(() => toTop(inp));
  });
  // Seitenhöhe beim Seitenwechsel wieder freigeben
  window.addEventListener('hashchange', () => { const v = document.getElementById('view'); if (v) v.style.minHeight = ''; });
})();

/* ---------- Belohnung beim Eintragen ----------
   Knöpfe wachsen beim Drücken leicht und leuchten (CSS :active). Haken lösen einen Lichtring aus;
   der schwebende Fertig-Haken schließt die Ebene erst nach dem Ring, die Ansicht gleitet weg und die vorige taucht auf. */
(() => {
  const burst = el => {
    const r = el.getBoundingClientRect(); if (!r.width) return;
    const b = document.createElement('div'); b.className = 'burst'; b.setAttribute('aria-hidden', 'true');
    b.style.left = (r.left + r.width / 2) + 'px'; b.style.top = (r.top + r.height / 2) + 'px'; b.style.setProperty('--d', Math.max(r.width, r.height) + 'px');
    b.innerHTML = '<i></i><i></i>';
    document.body.appendChild(b); setTimeout(() => b.remove(), 800);
  };
  window.FEEL = { burst };
  document.addEventListener('click', e => {
    const ok = e.target.closest('.okbtn:not(:disabled)');
    if (ok) { burst(ok); U.haptic && U.haptic([10, 30, 14]); }
  }, true);
  document.addEventListener('click', e => {
    const d = e.target.closest('.donebtn');
    if (!d || d.dataset.go === '1' || document.body.classList.contains('leaving')) return;
    if (d.classList.contains('stay')) { burst(d); U.haptic && U.haptic([10, 30, 14]); return; }   // speichert, ohne die Ebene zu verlassen
    e.stopImmediatePropagation(); e.preventDefault();
    burst(d); d.classList.add('rewarded'); U.haptic && U.haptic([10, 30, 14]);
    startLeave(parentHash() || '#/');
    setTimeout(() => { d.dataset.go = '1'; d.click(); delete d.dataset.go; }, 210);
  }, true);
})();

/* v236 Vorschau: langes Drücken auf einen Symbolknopf zeigt seinen Namen. Der Knopf löst dabei nicht aus. */
(() => {
  const SEL = '.roundic, .reorderbtn, .lensbtn, .fridgeplus, .gearbtn, .cspvshare, .closex, .tabbar a, .placepin, .timenow, .fpbtn';   // .togbtn nicht: dort öffnet langes Drücken schon die Auswahl
  let timer = null, tip = null, shown = false;
  const hide = () => { clearTimeout(timer); timer = null; if (tip) { tip.remove(); tip = null; } };
  document.addEventListener('pointerdown', e => {
    hide(); shown = false;
    const el = e.target.closest(SEL); if (!el) return;
    const label = el.getAttribute('aria-label') || el.title; if (!label) return;
    const x0 = e.clientX, y0 = e.clientY;
    const move = ev => { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 9) { hide(); document.removeEventListener('pointermove', move, true); } };
    document.addEventListener('pointermove', move, true);
    timer = setTimeout(() => {
      document.removeEventListener('pointermove', move, true);
      tip = document.createElement('div'); tip.className = 'lptip'; tip.setAttribute('role', 'tooltip'); tip.textContent = I18N && I18N.t ? I18N.t(label) : label;
      document.body.appendChild(tip);
      const r = el.getBoundingClientRect(), w = tip.offsetWidth, hgt = tip.offsetHeight;
      const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
      const above = r.top - hgt - 10;
      tip.style.left = left + 'px'; tip.style.top = (above > 8 ? above : r.bottom + 10) + 'px';
      shown = true; U.haptic && U.haptic(10);
    }, 480);
  }, true);
  const up = () => { clearTimeout(timer); timer = null; if (shown) setTimeout(hide, 1400); };
  document.addEventListener('pointerup', up, true);
  document.addEventListener('pointercancel', () => { hide(); shown = false; }, true);
  // Der Klick nach einem langen Druck zählt nicht
  document.addEventListener('click', e => { if (shown) { shown = false; e.preventDefault(); e.stopPropagation(); } }, true);
  window.addEventListener('scroll', hide, { passive: true });
})();


// v267: iOS zeichnet die fest stehende Tab-Leiste nach schnellem Scrollen manchmal an alter Stelle. Nach dem Scrollen wird sie neu verankert.
// v315: dasselbe für die Kopfleiste mit dem Schriftzug. Nach einem Fenster (z. B. „Film entwickeln“) blieb sie beim Scrollen mitten im Bild hängen.
(() => {
  const bar = document.getElementById('tabBar'), head = document.querySelector('.topbar');
  let t = 0;
  const snap = () => {
    if (bar) bar.style.bottom = '0.02px';
    if (head) head.style.top = '0.02px';
    requestAnimationFrame(() => { if (bar) bar.style.bottom = ''; if (head) head.style.top = ''; });
  };
  window.addEventListener('scroll', () => { clearTimeout(t); t = setTimeout(snap, 120); }, { passive: true });
  window.addEventListener('touchend', () => { clearTimeout(t); t = setTimeout(snap, 200); }, { passive: true });
  window.addEventListener('hashchange', () => setTimeout(snap, 60));
  if (window.visualViewport) { window.visualViewport.addEventListener('resize', snap); window.visualViewport.addEventListener('scroll', () => { clearTimeout(t); t = setTimeout(snap, 120); }); }
  // Wenn ein Fenster schließt, beide Leisten neu verankern
  new MutationObserver(ms => { if (ms.some(m => [...m.removedNodes].some(n => n.classList?.contains('modalbg') || n.classList?.contains('cspv')))) setTimeout(snap, 50); }).observe(document.body, { childList: true });
})();
