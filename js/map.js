/* Weltkarte: jedes Foto mit Koordinaten als kleines Vorschaubild an seinem Aufnahmeort.
   Karte: OpenFreeMap, Stil „Liberty“ mit 3D-Gebäuden, gezeichnet mit MapLibre GL JS (kein Schlüssel nötig). */
const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';
let MAPLIBRE_P = null;
function loadMapLibre() {
  if (window.maplibregl) return Promise.resolve();
  if (MAPLIBRE_P) return MAPLIBRE_P;
  MAPLIBRE_P = new Promise((res, rej) => {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'vendor/maplibre/maplibre-gl.css'; document.head.appendChild(css);
    const js = document.createElement('script'); js.src = 'vendor/maplibre/maplibre-gl.js'; js.onload = res; js.onerror = () => { MAPLIBRE_P = null; rej(new Error('Karte konnte nicht geladen werden')); };
    document.head.appendChild(js);
  });
  return MAPLIBRE_P;
}

async function mapPhotos() {
  // auch Bilder ohne Scan und ohne Handyfoto (noch nicht entwickelt): dann mit Platzhalter
  // ohne eigenen Ort: am groben Ort der Rolle, falls festgelegt
  const rolls = new Map((await DB.all('rolls')).map(r => [r.id, r]));
  const fr = (await DB.all('frames')).map(f => {
    if (f.placeLat != null && f.placeLng != null) return f;
    const r = rolls.get(f.rollId);
    return r && r.placeLat != null && (f.imgId || f.shot) ? { ...f, placeLat: r.placeLat, placeLng: r.placeLng, place: f.place || r.place, rough: true } : null;
  }).filter(Boolean);
  // v271: Vorschaubilder erst laden, wenn der Stapel auf der Karte erscheint
  return fr.map(f => ({ f, url: null, iid: f.imgId || f.phoneId || null }));
}

let _mapQ = [], _mapBusy = 0;
function mapThumbLoad(p, node) {
  _mapQ.push([p, node]);
  const pump = () => {
    while (_mapBusy < 4 && _mapQ.length) {
      const [pt, nd] = _mapQ.pop();   // zuletzt gezeichnete zuerst, das ist der aktuelle Ausschnitt
      if (!nd.isConnected) continue;
      _mapBusy++;
      U.imgUrl(pt.iid, true).then(u => {
        if (!u) return; pt.url = u;
        const im = nd.querySelector('.mtimg'); if (im && nd.isConnected) { im.classList.remove('mtph'); im.style.backgroundImage = `url('${u}')`; im.innerHTML = ''; }
      }).catch(() => {}).finally(() => { _mapBusy--; pump(); });
    }
  };
  // v289: erst nach dem Einhängen des Markers starten. Vorher war der Knoten noch nicht im Dokument, wurde als „weg“ übersprungen und die Vorschau nie geladen.
  setTimeout(pump, 0);
}

// v292: Wärmebild, Zeitleiste und Wege einer Rolle. Zustand (Zeitpunkt, Rolle) bleibt beim Ausflug in Raster und Foto erhalten.
const MAP_IC = {
  heat: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="12" r="8.5" opacity=".35"/><circle cx="12" cy="12" r="5.2" opacity=".65"/><circle cx="12" cy="12" r="1.9" fill="currentColor"/></svg>',
  route: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="5.5" cy="18" r="2.2"/><circle cx="18.5" cy="6" r="2.2"/><path d="M7.5 17c4-1 2.5-5.5 6-6.5 1.6-.5 2.8-1.6 3.4-3"/></svg>',
  fit: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  time: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>'
};
const monthLabel = ym => { const [y, m] = ym.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('de-DE', { month: 'short', year: 'numeric' }).replace('.', ''); };

async function viewMap() {
  setHeader('Karte');
  document.body.classList.add('mapmode');
  view.innerHTML = `<div class="mapwrap"><div id="photoMap" class="photomap"></div>
    <div class="mapctl"><button type="button" id="mHeat" aria-label="Wärmebild" aria-pressed="false">${MAP_IC.heat}</button><button type="button" id="mRoute" aria-label="Weg einer Rolle">${MAP_IC.route}</button><button type="button" id="mClock" aria-label="Zeitleiste" aria-pressed="false">${MAP_IC.time}</button><button type="button" id="mFit" aria-label="Alle Fotos zeigen">${MAP_IC.fit}</button></div>
    <div class="maproll" id="mRoll" hidden></div>
    <div class="maptime" id="mTime" hidden><input type="range" id="mT" min="0" max="0" step="1" aria-label="Zeitleiste"><span id="mTl"></span></div>
  </div>`;
  const mlReady = loadMapLibre().then(() => null, e => e);   // Kartenbibliothek lädt parallel zu den Fotodaten
  const pts = await mapPhotos();
  const rolls = new Map((await DB.all('rolls')).map(r => [r.id, r]));
  pts.forEach(p => { p.day = String(p.f.date || rolls.get(p.f.rollId)?.loadedAt || '').slice(0, 10); });
  const months = [...new Set(pts.map(p => p.day.slice(0, 7)).filter(m => /^\d{4}-\d\d$/.test(m)))].sort();
  const wrap = view.querySelector('.mapwrap');
  if (!pts.length) wrap.insertAdjacentHTML('beforeend', '<p class="mapempty">Noch keine Fotos mit Ort</p>');
  try { const err = await mlReady; if (err) throw err; } catch (e) { wrap.insertAdjacentHTML('beforeend', `<p class="mapempty">${U.esc(e.message)}</p>`); return; }
  const el = view.querySelector('#photoMap'); if (!el) return;
  // Zustand: Wärmebild bleibt dauerhaft, Zeitpunkt und Rolle nur für den Rückweg aus Raster und Foto
  let heat = false; try { heat = localStorage.getItem('kb-map-heat') === '1'; } catch (_) {}
  let st = { upto: null, roll: null, clock: false }, cam = null;
  try { if (sessionStorage.getItem('kb-from-map') === '1') { cam = JSON.parse(sessionStorage.getItem('kb-map-cam') || 'null'); st = JSON.parse(sessionStorage.getItem('kb-map-st') || 'null') || st; } } catch (_) {}
  if (st.roll && !pts.some(p => p.f.rollId === st.roll)) st.roll = null;
  if (st.upto != null && st.upto >= months.length) st.upto = null;
  const saveSt = () => { try { sessionStorage.setItem('kb-map-st', JSON.stringify(st)); } catch (_) {} };
  const inTime = p => st.upto == null || !p.day || p.day.slice(0, 7) <= months[st.upto];
  const base = () => pts.filter(p => !st.roll || p.f.rollId === st.roll);
  const visible = () => base().filter(inTime);
  let map;
  try {
    map = new maplibregl.Map({ container: el, style: MAP_STYLE, center: [10.4, 51.2], zoom: 4.5, pitch: 0, maxPitch: 70, attributionControl: { compact: true } });
    window.__photoMap = map;
  } catch (e) { wrap.insertAdjacentHTML('beforeend', '<p class="mapempty">Karte konnte nicht geladen werden</p>'); return; }
  const stop = () => { if (!document.body.contains(el)) { try { map.remove(); } catch (_) {} window.removeEventListener('hashchange', later); } };
  const later = () => setTimeout(stop, 0);
  window.addEventListener('hashchange', later);
  map.on('moveend', () => { try { const c = map.getCenter(); sessionStorage.setItem('kb-map-cam', JSON.stringify({ c: [c.lng, c.lat], z: map.getZoom(), p: map.getPitch(), b: map.getBearing() })); } catch (_) {} });
  const fitTo = (list, opts = {}) => {
    if (!list.length) return;
    const b = new maplibregl.LngLatBounds(); list.forEach(p => b.extend([+p.f.placeLng, +p.f.placeLat]));
    map.fitBounds(b, { padding: { top: 70, bottom: 150, left: 60, right: 70 }, maxZoom: 15, duration: opts.instant ? 0 : 700, pitch: opts.pitch ?? map.getPitch() });
  };
  if (cam) map.jumpTo({ center: cam.c, zoom: cam.z, pitch: cam.p, bearing: cam.b });
  else if (pts.length) {
    // v243: Start dort, wo die meisten Fotos liegen (Foto mit den meisten Nachbarn im Umkreis von 8 km)
    const ll = pts.map(p => [+p.f.placeLat, +p.f.placeLng]);
    const R = 8, km = (a, b) => { const dy = (a[0] - b[0]) * 111.2, dx = (a[1] - b[1]) * 111.2 * Math.cos((a[0] + b[0]) * Math.PI / 360); return Math.hypot(dx, dy); };
    const step = Math.max(1, Math.floor(ll.length / 400));
    let best = 0, bestN = -1;
    for (let i = 0; i < ll.length; i += step) { let n = 0; for (const q of ll) if (km(ll[i], q) <= R) n++; if (n > bestN) { bestN = n; best = i; } }
    fitTo(pts.filter((p, i) => km(ll[best], ll[i]) <= R), { instant: true, pitch: 40 });
  }
  // Ebenen für Wärmebild und Weg, sobald der Kartenstil geladen ist
  const routePts = () => st.roll ? visible().filter(p => p.f.rollId === st.roll).sort((a, b) => (a.day || '').localeCompare(b.day || '') || String(a.f.date || '').localeCompare(String(b.f.date || '')) || (a.f.index || 0) - (b.f.index || 0)) : [];
  const syncLayers = () => {
    if (!map.isStyleLoaded() && !map.getSource('llpts')) return;
    const pf = { type: 'FeatureCollection', features: visible().map(p => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [+p.f.placeLng, +p.f.placeLat] } })) };
    const rp = routePts(), rf = { type: 'FeatureCollection', features: rp.length > 1 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: rp.map(p => [+p.f.placeLng, +p.f.placeLat]) } }] : [] };
    if (!map.getSource('llpts')) {
      map.addSource('llpts', { type: 'geojson', data: pf });
      map.addSource('llroute', { type: 'geojson', data: rf });
      map.addLayer({ id: 'llheat', type: 'heatmap', source: 'llpts', layout: { visibility: heat ? 'visible' : 'none' }, paint: {
        'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 3, 14, 9, 26, 14, 42],
        'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 3, 0.7, 14, 1.6],
        'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0.88, 15.5, 0.15],
        'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(60,80,200,0)', 0.15, 'rgba(110,130,255,.55)', 0.4, '#b06cff', 0.65, '#ff6b4a', 0.85, '#ffb347', 1, '#fff3c4'] } });
      map.addLayer({ id: 'llroutecase', type: 'line', source: 'llroute', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 7, 'line-opacity': 0.9 } });
      map.addLayer({ id: 'llroute', type: 'line', source: 'llroute', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ff8a4c', 'line-width': 3.5, 'line-dasharray': [1.6, 1.4] } });
    } else {
      map.getSource('llpts').setData(pf); map.getSource('llroute').setData(rf);
      map.setLayoutProperty('llheat', 'visibility', heat ? 'visible' : 'none');
    }
  };
  // Fotos, die auf dem Bildschirm übereinanderliegen, als Stapel mit Zahl. Im Wärmebild erst ab Straßenzoom.
  let markers = [];
  const draw = () => {
    markers.forEach(m => m.remove()); markers = [];
    syncLayers();
    if (heat && map.getZoom() < 14 && map.getLayer('llheat')) return;
    const groups = [];
    const rp = routePts(), order = new Map(rp.map((p, i) => [p, i + 1]));
    base().forEach(p => {
      const px = map.project([+p.f.placeLng, +p.f.placeLat]);
      const g = groups.find(g => Math.abs(g.px.x - px.x) < 44 && Math.abs(g.px.y - px.y) < 44);
      if (g) g.items.push(p); else groups.push({ px, ll: [+p.f.placeLng, +p.f.placeLat], items: [p] });
    });
    groups.forEach(g => {
      // v289: Stapel zeigen ein Foto mit Bild, falls eines dabei ist
      const first = g.items.find(p => p.iid) || g.items[0];
      const node = document.createElement('button');
      node.type = 'button'; node.className = 'mapthumb';
      const label = (first.f.place || 'Foto') + (g.items.length > 1 ? `, ${g.items.length} Fotos` : '');
      const n = st.roll ? Math.min(...g.items.map(p => order.get(p) || 1e9)) : 0;
      node.innerHTML = `<span class="mtimg${first.url ? '' : ' mtph'}"${first.url ? ` style="background-image:url('${first.url}')"` : ''}>${first.url ? '' : `<b>${U.esc(frameLabel(first.f))}</b>`}</span>${g.items.length > 1 ? `<span class="mtn">${g.items.length}</span>` : ''}${n && n < 1e9 ? `<span class="mtord">${n}</span>` : ''}`;
      if (!first.url && first.iid) mapThumbLoad(first, node);
      node.addEventListener('click', e => {
        e.stopPropagation();
        // v290: Ein Foto öffnet sich direkt, ein Stapel zeigt erst alle Fotos an diesem Ort als Raster
        const its = g.items.filter(inTime);
        try { sessionStorage.setItem('kb-from-map', '1'); sessionStorage.setItem('kb-map-set', JSON.stringify(its.map(p => p.f.id))); } catch (_) {}
        saveSt();
        if (its.length === 1) { const f = its[0].f; location.hash = (f.imgId ? '#/foto/alle/' : '#/bild/') + f.id; return; }
        if (g.items.length === 1) location.hash = (first.f.imgId ? '#/foto/alle/' : '#/bild/') + first.f.id;
        else location.hash = '#/karte/ort';
      });
      node._items = g.items;
      markers.push(new maplibregl.Marker({ element: node, anchor: 'bottom', offset: [0, -6] }).setLngLat(g.ll).addTo(map));
      node.setAttribute('aria-label', label);   // MapLibre setzt sonst „Map marker“
    });
  };
  // v295: Zeitleiste ändert nur Sichtbarkeit und Zahl der vorhandenen Stapel, ohne sie neu zu bauen
  const applyTime = () => {
    markers.forEach(m => { const nd = m.getElement(), its = nd._items || [], n = its.filter(inTime).length;
      nd.style.display = n ? '' : 'none'; const c = nd.querySelector('.mtn'); if (c) { c.textContent = n; c.style.display = n > 1 ? '' : 'none'; } });
    if (map.getSource('llpts')) map.getSource('llpts').setData({ type: 'FeatureCollection', features: visible().map(p => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [+p.f.placeLng, +p.f.placeLat] } })) });
  };
  const draw0 = draw;
  const drawAll = () => { draw0(); applyTime(); };
  // Bedienelemente
  const $ = id => wrap.querySelector('#' + id);
  const paintCtl = () => {
    $('mHeat').classList.toggle('on', heat); $('mHeat').setAttribute('aria-pressed', String(heat));
    $('mRoute').classList.toggle('on', !!st.roll);
    const r = st.roll && rolls.get(st.roll);
    $('mRoll').hidden = !r;
    if (r) $('mRoll').innerHTML = `<span>${U.esc(r.title || 'Rolle')}</span><span class="sub2">${routePts().length} Fotos</span><button type="button" id="mRollX" aria-label="Weg ausblenden">${ART.x}</button>`;
    $('mRollX')?.addEventListener('click', () => { st.roll = null; saveSt(); paintCtl(); drawAll(); });
    $('mClock').hidden = months.length < 2;
    $('mClock').classList.toggle('on', !!st.clock); $('mClock').setAttribute('aria-pressed', String(!!st.clock));
    const tm = $('mTime');
    tm.hidden = months.length < 2 || !st.clock;
    if (!tm.hidden) {
      const t = $('mT'); t.max = String(months.length - 1); t.value = String(st.upto ?? months.length - 1);
      const k = st.upto ?? months.length - 1;
      $('mTl').textContent = `${st.upto == null ? 'Alle' : 'Bis ' + monthLabel(months[k])} · ${visible().length}`;
    }
  };
  $('mHeat').addEventListener('click', () => { heat = !heat; try { localStorage.setItem('kb-map-heat', heat ? '1' : '0'); } catch (_) {} U.haptic && U.haptic(8); paintCtl(); drawAll(); });
  $('mFit').addEventListener('click', () => fitTo(visible()));
  $('mClock').addEventListener('click', () => { st.clock = !st.clock; if (!st.clock) st.upto = null; saveSt(); paintCtl(); applyTime(); });
  // Ziehen auf der Leiste darf die Karte nicht verschieben
  ['touchstart', 'touchmove', 'pointerdown', 'mousedown', 'wheel'].forEach(ev => $('mTime').addEventListener(ev, e => e.stopPropagation(), { passive: true }));
  let raf = 0;
  $('mT').addEventListener('input', e => {
    const v = +e.target.value; st.upto = v >= months.length - 1 ? null : v;
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = 0; paintCtl(); applyTime(); });
  });
  $('mT').addEventListener('change', saveSt);
  const stocks = await stocksMap();
  $('mRoute').addEventListener('click', async () => {
    const counts = new Map(); pts.forEach(p => counts.set(p.f.rollId, (counts.get(p.f.rollId) || 0) + 1));
    const list = [...counts.entries()].filter(([id, n]) => n > 1 && rolls.get(id)).map(([id, n]) => ({ r: rolls.get(id), n })).sort((a, b) => String(b.r.loadedAt || '').localeCompare(String(a.r.loadedAt || '')));
    const ov = document.createElement('div'); ov.className = 'modalbg';
    const rowsH = await Promise.all(list.map(async ({ r, n }) => `<button type="button" class="crow${st.roll === r.id ? ' on' : ''}" data-r="${r.id}"><span class="frowart">${await filmArt(stocks.get(r.stockId), 40)}</span><span class="frowmain"><span class="frowname">${U.esc(r.title || 'Rolle')}</span><span class="frowsub">${[r.loadedAt ? U.fmtDate(r.loadedAt) : '', n + ' Orte'].filter(Boolean).join(' · ')}</span></span></button>`));
    ov.innerHTML = `<div class="modal maprollpick" role="dialog" aria-modal="true" aria-label="Weg einer Rolle">
      <div class="flist">${rowsH.join('')}</div>
      <div class="modalfoot"><button class="closex" aria-label="Schließen">${ART.x}</button></div></div>`;
    document.body.appendChild(ov);
    const close = () => ov.remove();
    ov.addEventListener('click', e => {
      if (e.target === ov || e.target.closest('.closex')) return close();
      const b = e.target.closest('[data-r]'); if (!b) return;
      st.roll = b.dataset.r; saveSt(); close(); paintCtl(); drawAll(); fitTo(routePts());
    });
  });
  paintCtl();
  drawAll();
  map.on('load', drawAll);
  map.on('moveend', drawAll);
  map.on('error', ev => console.warn('Karte:', ev && ev.error && ev.error.message));
}


/* Ort auf einer Karte wählen: verschieben und zoomen, die Nadel in der Mitte markiert den Ort.
   Suche über OpenStreetMap Nominatim (nur auf Tastendruck, keine Vorschläge beim Tippen, wie es die Nutzungsregeln verlangen). */
const MAP_PICK_IC = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3.5 6.5 9 4l6 2.5 5.5-2.5v13.5L15 20l-6-2.5-5.5 2.5z"/><path d="M9 4v13.5M15 6.5V20"/></svg>';
// Zuletzt eingetragene Orte mit Koordinaten, neueste zuerst, jeder Name einmal
// v300: zuletzt gewählte Orte in der Reihenfolge der Auswahl (neueste zuerst), unabhängig vom Aufnahmedatum der Fotos
function rememberPlace(p) {
  if (!p || !p.name || p.lat == null) return;
  try { const l = JSON.parse(localStorage.getItem('kb-recent-places') || '[]').filter(x => x.name !== p.name); l.unshift({ name: p.name, lat: +p.lat, lng: +p.lng, cc: p.cc || null }); localStorage.setItem('kb-recent-places', JSON.stringify(l.slice(0, 12))); } catch (_) {}
}
async function recentPlaces(n) {
  const seen = new Set(), out = [];
  try { for (const p of JSON.parse(localStorage.getItem('kb-recent-places') || '[]')) { if (seen.has(p.name)) continue; seen.add(p.name); out.push(p); if (out.length >= n) return out; } } catch (_) {}
  const fr = (await DB.all('frames')).filter(f => f.place && f.placeLat != null).map(f => ({ f, at: String(f.placeAt || f.date || '') })).sort((a, b) => b.at.localeCompare(a.at));
  for (const { f, at } of fr) { if (seen.has(f.place)) continue; seen.add(f.place); out.push({ name: f.place, lat: +f.placeLat, lng: +f.placeLng, cc: f.placeCC, when: at }); if (out.length >= n) break; }
  return out;
}
async function openMapPicker(start, onPick, opts = {}) {
  const ov = document.createElement('div');
  ov.className = 'modalbg mappickbg';
  ov.innerHTML = `<div class="modal mappick" role="dialog" aria-modal="true" aria-label="Ort auf der Karte wählen">
    <form class="mpsearch" id="mpForm"><input id="mpQ" type="search" enterkeyhint="search" autocomplete="off" aria-label="Ort suchen" placeholder="Suchen"><button type="submit" class="mpgo" aria-label="Suchen">${typeof SEARCH_IC !== 'undefined' ? SEARCH_IC : '⌕'}</button></form>
    <div class="mpres" id="mpRes" hidden></div>
    <div class="mpmapwrap"><div id="mpMap" class="mpmap"></div><span class="mppin" aria-hidden="true">${typeof PIN_IC !== 'undefined' ? PIN_IC : ''}</span></div>
    <p class="mpname sub2" id="mpName"></p>
    <div class="mphist" id="mpHist" hidden></div>
    <div class="modalfoot"><button class="closex" id="mpNo" aria-label="Abbrechen">${ART.x}</button><button class="okbtn" id="mpOk" aria-label="Ort übernehmen">${ART.check}</button></div>
  </div>`;
  document.body.appendChild(ov);
  const close = () => ov.remove();
  const pick0 = onPick; onPick = p => { rememberPlace(p); pick0(p); };
  ov.querySelector('#mpNo').addEventListener('click', close);
  // v301: wieder unter der Karte, senkrecht zum Scrollen; Reihenfolge der Auswahl (v300): die zuletzt eingetragenen Orte (höchstens 5), antippen übernimmt den Ort direkt
  recentPlaces(8).then(list => {
    const box = ov.querySelector('#mpHist'); if (!list.length || !box) return;
    box.hidden = false;
    box.innerHTML = `<div class="qlabel">Zuletzt eingetragen</div>` + list.map((p, i) => `<button type="button" class="mpitem" data-h="${i}"><span>${U.esc(p.name)}</span>${p.when ? `<span class="sub2">${U.esc(U.fmtDate(p.when.slice(0, 10)))}</span>` : ''}</button>`).join('');
    box.querySelectorAll('[data-h]').forEach(b => b.addEventListener('click', () => { const p = list[+b.dataset.h]; try { window.__mpMap?.remove(); } catch (_) {} close(); onPick({ lat: p.lat, lng: p.lng, name: p.name, cc: p.cc || null }); }));
  });
  try { await loadMapLibre(); } catch (e) { ov.querySelector('#mpName').textContent = e.message; return; }
  const has = start && start.lat != null && start.lng != null;
  const map = window.__mpMap = new maplibregl.Map({ container: ov.querySelector('#mpMap'), style: MAP_STYLE, center: has ? [+start.lng, +start.lat] : [10.4, 51.2], zoom: has ? 15 : 4.5, attributionControl: { compact: true } });
  let chosenName = null;
  const nameEl = ov.querySelector('#mpName');
  map.on('movestart', () => { chosenName = null; nameEl.textContent = ''; });
  // Suche
  const res = ov.querySelector('#mpRes');
  ov.querySelector('#mpForm').addEventListener('submit', async e => {
    e.preventDefault();
    const q = ov.querySelector('#mpQ').value.trim(); if (!q) return;
    res.hidden = false; res.innerHTML = '<p class="sub2">Suche …</p>';
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=de&q=${encodeURIComponent(q)}`);
      const list = await r.json();
      res.innerHTML = list.length ? list.map((x, i) => `<button type="button" class="mpitem" data-i="${i}">${U.esc(x.display_name)}</button>`).join('') : '<p class="sub2">Nichts gefunden</p>';
      res.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => {
        const x = list[+b.dataset.i]; res.hidden = true;
        const bb = x.boundingbox && x.boundingbox.map(Number);
        if (bb && opts.city) map.fitBounds([[bb[2], bb[0]], [bb[3], bb[1]]], { padding: 20, duration: 600 });
        else map.flyTo({ center: [+x.lon, +x.lat], zoom: Math.max(map.getZoom(), x.type === 'city' ? 11 : 16), duration: 700 });
        map.once('moveend', () => { chosenName = String(x.name || x.display_name.split(',')[0]); nameEl.textContent = x.display_name; });
      }));
    } catch (_) { res.innerHTML = '<p class="sub2">Suche nicht erreichbar</p>'; }
  });
  ov.querySelector('#mpOk').addEventListener('click', async () => {
    const c = map.getCenter();
    const btn = ov.querySelector('#mpOk'); btn.disabled = true;
    let name = chosenName;
    if (!name && typeof placeName === 'function') name = await placeName(c.lat, c.lng);
    const cc = typeof placeName === 'function' ? placeName.cc : null;
    try { map.remove(); } catch (_) {}
    close();
    onPick({ lat: c.lat, lng: c.lng, name: name || null, cc: cc || null, zoom: map.getZoom ? undefined : undefined });
  });
}

/* v290: Alle Fotos eines Kartenstapels als Raster, gruppiert nach Rolle. Antippen öffnet das Foto, Wischen bleibt in diesem Stapel. */
function mapSet() { try { return new Set(JSON.parse(sessionStorage.getItem('kb-map-set') || '[]')); } catch (_) { return new Set(); } }
async function viewMapPlace() {
  const ids = mapSet();
  if (!ids.size) { location.replace('#/karte'); return; }
  const d = await albumData('alle');
  const all = (await DB.all('frames')).filter(f => ids.has(f.id));
  if (!all.length) { location.replace('#/karte'); return; }
  const rolls = d.rolls;
  // Ortsname: der häufigste eingetragene Name, sonst der Ort der Rolle
  const names = new Map();
  all.forEach(f => { const n = f.place || rolls.get(f.rollId)?.place; if (n) names.set(n, (names.get(n) || 0) + 1); });
  const top = [...names.entries()].sort((a, b) => b[1] - a[1]);
  const title = top.length ? (top.length === 2 ? top[0][0] + ', ' + top[1][0] : top[0][0] + (top.length > 2 ? ` und ${top.length - 1} weitere` : '')) : 'Fotos hier';
  const day = f => String(f.date || rolls.get(f.rollId)?.loadedAt || '').slice(0, 10);
  const days = all.map(day).filter(Boolean).sort();
  const span = days.length ? (days[0] === days[days.length - 1] ? U.fmtDate(days[0]) : U.fmtDate(days[0]) + ' bis ' + U.fmtDate(days[days.length - 1])) : '';
  const rollIds = [...new Set(all.map(f => f.rollId))].sort((a, b) => String(rolls.get(b)?.loadedAt || '').localeCompare(String(rolls.get(a)?.loadedAt || '')));
  setHeader(title);
  let html = `<p class="mpsub">${all.length} ${all.length === 1 ? 'Foto' : 'Fotos'}${rollIds.length > 1 ? ` · ${rollIds.length} Rollen` : ''}${span ? ' · ' + U.esc(span) : ''}</p>`;
  // v292: Steckbrief des Ortes
  const top1 = arr => { const m = new Map(); arr.filter(Boolean).forEach(x => m.set(x, (m.get(x) || 0) + 1)); const t = [...m.entries()].sort((a, b) => b[1] - a[1])[0]; return t ? [t[0], t[1], m.size] : null; };
  const film = top1(all.map(f => U.stockLabel(d.stocks.get(rolls.get(f.rollId)?.stockId))));
  const camT = top1(all.map(f => { const r = rolls.get(f.rollId); return camLabel(d.cams.get(r?.cameraId)) || r?.camera; }));
  const rated = all.filter(f => f.rate != null), favs = all.filter(f => f.rate === 5).length;
  const hrs = all.map(f => String(f.date || '').slice(11, 16)).filter(t => t && t !== '12:00').map(t => +t.slice(0, 2));
  const part = h => h < 5 ? 'Nachts' : h < 10 ? 'Morgens' : h < 14 ? 'Mittags' : h < 18 ? 'Nachmittags' : h < 22 ? 'Abends' : 'Nachts';
  const tod = top1(hrs.map(part));
  const visits = new Set(all.map(day).filter(Boolean)).size;
  const tiles = [
    film && ['Film', film[0], film[2] > 1 ? `${film[1]} von ${all.length}` : ''],
    camT && ['Kamera', camT[0], camT[2] > 1 ? `${camT[1]} von ${all.length}` : ''],
    rated.length && ['Bewertung', fmtRate(Math.round(rated.reduce((a, f) => a + f.rate, 0) / rated.length * 10) / 10).replace('.', ','), `Schnitt aus ${rated.length}`],
    favs && ['Favoriten', String(favs), `${Math.round(favs / all.length * 100)} %`],
    tod && ['Tageszeit', tod[0], `${tod[1]} von ${hrs.length} Fotos`],
    visits > 1 && ['Tage hier', String(visits), '']
  ].filter(Boolean);
  // v295: Fotos zuerst, der Steckbrief klein darunter
  const statsH = tiles.length ? `<dl class="mpstats">${tiles.map(([k, v, s]) => `<div><dt>${k}</dt><dd>${U.esc(v)}${s ? ` <small>${U.esc(s)}</small>` : ''}</dd></div>`).join('')}</dl>` : '';
  for (const rid of rollIds) {
    const r = rolls.get(rid), fs = all.filter(f => f.rollId === rid).sort((a, b) => (a.index || 0) - (b.index || 0));
    html += `<div class="rollsep">${[r?.title, U.stockLabel(d.stocks.get(r?.stockId)), camLabel(d.cams.get(r?.cameraId))].filter(Boolean).map(U.esc).join(' · ')}</div><div class="photogrid">`;
    html += fs.map(f => `<a href="${f.imgId ? '#/foto/alle/' : '#/bild/'}${f.id}" data-fid="${f.id}"${f.rate === 5 ? ' class="isfav"' : ''} aria-label="Bild ${frameLabel(f)}"><span class="apnum" aria-hidden="true">${frameLabel(f)}</span><img ${f.imgId ? `data-iid="${f.imgId}"` : ''} alt="" draggable="false">${f.rate === 5 ? '<span class="favdot" aria-label="Favorit"></span>' : ''}</a>`).join('');
    html += '</div>';
  }
  view.innerHTML = html + statsH;
  U.lazyImgs(view);
}
