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

async function viewMap() {
  setHeader('Karte');
  document.body.classList.add('mapmode');
  view.innerHTML = `<div class="mapwrap"><div id="photoMap" class="photomap"></div></div>`;
  const mlReady = loadMapLibre().then(() => null, e => e);   // Kartenbibliothek lädt parallel zu den Fotodaten
  const pts = await mapPhotos();
  const wrap = view.querySelector('.mapwrap');
  if (!pts.length) wrap.insertAdjacentHTML('beforeend', '<p class="mapempty">Noch keine Fotos mit Ort</p>');
  try { const err = await mlReady; if (err) throw err; } catch (e) { wrap.insertAdjacentHTML('beforeend', `<p class="mapempty">${U.esc(e.message)}</p>`); return; }
  const el = view.querySelector('#photoMap'); if (!el) return;
  let map;
  try {
    map = new maplibregl.Map({ container: el, style: MAP_STYLE, center: [10.4, 51.2], zoom: 4.5, pitch: 0, maxPitch: 70, attributionControl: { compact: true } });
    window.__photoMap = map;
  } catch (e) { wrap.insertAdjacentHTML('beforeend', '<p class="mapempty">Karte konnte nicht geladen werden</p>'); return; }
  // Beim Verlassen der Ansicht die Karte freigeben
  const stop = () => { if (!document.body.contains(el)) { try { map.remove(); } catch (_) {} window.removeEventListener('hashchange', later); } };
  const later = () => setTimeout(stop, 0);
  window.addEventListener('hashchange', later);
  // Auf die Fotos zoomen, leicht gekippt, damit nah herangezoomt die Gebäude in 3D erscheinen
  // v243: Start dort, wo die meisten Fotos liegen. Gesucht wird das Foto mit den meisten Nachbarn im Umkreis von 8 km,
  // gezeigt werden dieses Foto und seine Nachbarn. Ausreißer in anderen Städten oder Ländern bleiben außerhalb.
  // v290: Zurück aus Raster oder Foto: Karte steht wieder dort, wo man sie verlassen hat
  let cam = null;
  try { if (sessionStorage.getItem('kb-from-map') === '1') cam = JSON.parse(sessionStorage.getItem('kb-map-cam') || 'null'); } catch (_) {}
  map.on('moveend', () => { try { const c = map.getCenter(); sessionStorage.setItem('kb-map-cam', JSON.stringify({ c: [c.lng, c.lat], z: map.getZoom(), p: map.getPitch(), b: map.getBearing() })); } catch (_) {} });
  if (cam) map.jumpTo({ center: cam.c, zoom: cam.z, pitch: cam.p, bearing: cam.b });
  else if (pts.length) {
    const ll = pts.map(p => [+p.f.placeLat, +p.f.placeLng]);
    const R = 8, km = (a, b) => { const dy = (a[0] - b[0]) * 111.2, dx = (a[1] - b[1]) * 111.2 * Math.cos((a[0] + b[0]) * Math.PI / 360); return Math.hypot(dx, dy); };
    // bei sehr vielen Fotos nur eine Stichprobe als Mittelpunkte prüfen
    const step = Math.max(1, Math.floor(ll.length / 400));
    let best = 0, bestN = -1;
    for (let i = 0; i < ll.length; i += step) { let n = 0; for (const q of ll) if (km(ll[i], q) <= R) n++; if (n > bestN) { bestN = n; best = i; } }
    const near = ll.filter(q => km(ll[best], q) <= R);
    const b = new maplibregl.LngLatBounds();
    near.forEach(q => b.extend([q[1], q[0]]));
    map.fitBounds(b, { padding: 70, maxZoom: 15, pitch: 50, duration: 0 });
  }
  // Fotos, die auf dem Bildschirm übereinanderliegen, als Stapel mit Zahl zeigen
  let markers = [];
  const draw = () => {
    markers.forEach(m => m.remove()); markers = [];
    const groups = [];
    pts.forEach(p => {
      const px = map.project([+p.f.placeLng, +p.f.placeLat]);
      const g = groups.find(g => Math.abs(g.px.x - px.x) < 44 && Math.abs(g.px.y - px.y) < 44);
      if (g) g.items.push(p); else groups.push({ px, ll: [+p.f.placeLng, +p.f.placeLat], items: [p] });
    });
    groups.forEach(g => {
      // v289: Stapel zeigen ein Foto mit Bild, falls eines dabei ist. Vorher war oft ein Frame ohne Bild (Ort von der Rolle) vorne und der Stapel blieb grau.
      const first = g.items.find(p => p.iid) || g.items[0];
      const node = document.createElement('button');
      node.type = 'button'; node.className = 'mapthumb';
      node.setAttribute('aria-label', (first.f.place || 'Foto') + (g.items.length > 1 ? `, ${g.items.length} Fotos` : ''));
      node.innerHTML = `<span class="mtimg${first.url ? '' : ' mtph'}"${first.url ? ` style="background-image:url('${first.url}')"` : ''}>${first.url ? '' : `<b>${U.esc(frameLabel(first.f))}</b>`}</span>${g.items.length > 1 ? `<span class="mtn">${g.items.length}</span>` : ''}`;
      // Vorschau nachladen, höchstens vier gleichzeitig; nach dem Laden bleibt sie am Foto
      if (!first.url && first.iid) mapThumbLoad(first, node);
      node.addEventListener('click', e => {
        e.stopPropagation();
        // v290: Ein Foto öffnet sich direkt, ein Stapel zeigt erst alle Fotos an diesem Ort als Raster
        try { sessionStorage.setItem('kb-from-map', '1'); sessionStorage.setItem('kb-map-set', JSON.stringify(g.items.map(p => p.f.id))); } catch (_) {}
        if (g.items.length === 1) location.hash = (first.f.imgId ? '#/foto/alle/' : '#/bild/') + first.f.id;
        else location.hash = '#/karte/ort';
      });
      const label = node.getAttribute('aria-label');
      markers.push(new maplibregl.Marker({ element: node, anchor: 'bottom', offset: [0, -6] }).setLngLat(g.ll).addTo(map));
      node.setAttribute('aria-label', label);   // MapLibre setzt sonst „Map marker“
    });
  };
  // Vorschaubilder sofort zeigen, auch wenn der Kartenstil noch lädt oder ohne Netz gar nicht kommt
  draw();
  map.on('load', draw);
  map.on('moveend', draw);
  map.on('error', ev => console.warn('Karte:', ev && ev.error && ev.error.message));
}

/* Ort auf einer Karte wählen: verschieben und zoomen, die Nadel in der Mitte markiert den Ort.
   Suche über OpenStreetMap Nominatim (nur auf Tastendruck, keine Vorschläge beim Tippen, wie es die Nutzungsregeln verlangen). */
const MAP_PICK_IC = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3.5 6.5 9 4l6 2.5 5.5-2.5v13.5L15 20l-6-2.5-5.5 2.5z"/><path d="M9 4v13.5M15 6.5V20"/></svg>';
// Zuletzt eingetragene Orte mit Koordinaten, neueste zuerst, jeder Name einmal
async function recentPlaces(n) {
  const seen = new Set(), out = [];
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
  ov.querySelector('#mpNo').addEventListener('click', close);
  // Unter der Karte: die zuletzt eingetragenen Orte (höchstens 5), antippen übernimmt den Ort direkt
  recentPlaces(5).then(list => {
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
  for (const rid of rollIds) {
    const r = rolls.get(rid), fs = all.filter(f => f.rollId === rid).sort((a, b) => (a.index || 0) - (b.index || 0));
    html += `<div class="rollsep">${[r?.title, U.stockLabel(d.stocks.get(r?.stockId)), camLabel(d.cams.get(r?.cameraId))].filter(Boolean).map(U.esc).join(' · ')}</div><div class="photogrid">`;
    html += fs.map(f => `<a href="${f.imgId ? '#/foto/alle/' : '#/bild/'}${f.id}" data-fid="${f.id}"${f.rate === 5 ? ' class="isfav"' : ''} aria-label="Bild ${frameLabel(f)}"><span class="apnum" aria-hidden="true">${frameLabel(f)}</span><img ${f.imgId ? `data-iid="${f.imgId}"` : ''} alt="" draggable="false">${f.rate === 5 ? '<span class="favdot" aria-label="Favorit"></span>' : ''}</a>`).join('');
    html += '</div>';
  }
  view.innerHTML = html;
  U.lazyImgs(view);
}
