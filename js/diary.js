/* Filmtagebuch: eigene Erfahrungen je Film, mit Notizen und Beispielfotos nach Lichtsituation.
   Gespeichert in „meta“ unter der Kennung diary:<Film-ID>, damit keine neue Datenbank-Tabelle nötig ist. */
// v291: „Innen“ entfällt (geht in „Kunstlicht“ auf), „Hauttöne“ steht oben über der Bewertung
const DIARY_SKIN = ['haut', 'Hauttöne'];
const DIARY_TAGS = [
  ['box', 'Box Speed'], ['unter', 'Unterbelichtet'], ['ueber', 'Überbelichtet'], ['tag', 'Tageslicht'],
  ['kunst', 'Kunstlicht'], ['blitz', 'Blitz'], ['nacht', 'Nacht']
];
const DIARY_BACK = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M19 12H6M11.5 6 5.5 12l6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const diaryKey = stockId => 'diary:' + stockId;
async function getDiary(stockId) { return (await DB.get('meta', diaryKey(stockId))) || { id: diaryKey(stockId), stockId, notes: '', photos: [] }; }
async function allDiaries() { return (await DB.all('meta')).filter(m => String(m.id).startsWith('diary:')); }
const diaryHas = d => !!(d && ((d.notes || '').trim() || (d.photos || []).length || d.rate != null || (d.dev || []).length || Object.keys(d.cr || {}).length || Object.values(d.cn || {}).some(x => (x || '').trim())));
// v220: Kurzzeile unter dem Filmnamen, mit Bewertung auf der Lichtpunkte-Skala
const diarySub = d => { const n = (d.photos || []).length; return [d.rate != null ? fmtRate(d.rate) : '', n ? `${n} ${n === 1 ? 'Foto' : 'Fotos'}` : '', ...(d.dev || []).map(devTitle), (d.notes || '').trim() ? 'mit Notizen' : ''].filter(Boolean).join(' · '); };

// Zurück geht jetzt über den Pfeil oben links in der Kopfzeile
function diaryBackBtn() {}

/* Übersicht: alle Filme mit Tagebuch */
async function viewDiaryList() {
  setHeader('Filmtagebuch', {});
  const stocks = new Map((await DB.all('stocks')).map(s => [s.id, s]));
  const list = (await allDiaries()).filter(diaryHas).sort((a, b) => U.stockLabel(stocks.get(a.stockId)).localeCompare(U.stockLabel(stocks.get(b.stockId))));
  const rows = await Promise.all(list.map(async d => {
    const st = stocks.get(d.stockId);
    const n = (d.photos || []).length;
    return `<a class="item diaryrow" href="#/tagebuch/${d.stockId}"><span class="stockart">${await filmArt(st, 44)}</span>
      <span><b>${U.esc(U.stockLabel(st) || 'Unbekannter Film')}</b><br><span class="sub2">${diarySub(d)}</span></span><span class="chev">›</span></a>`;
  }));
  view.innerHTML = `
    <button type="button" class="newfilm small plusonly" id="diaryNew" aria-label="Film zum Tagebuch hinzufügen"><span class="plusbox">+</span></button>
    ${rows.length ? `<div class="list">${rows.join('')}</div>` : ''}`;
  view.querySelector('#diaryNew').addEventListener('click', () => openStockPicker(id => { location.hash = '#/tagebuch/' + id; }));
  diaryBackBtn('#/profil', 'Zurück zum Profil');
}

/* Ein Film auf einer Seite (v293): oben Gesamteindruck und Notizen, darunter die Lichtsituationen bei regulärer Entwicklung
   mit eigener Bewertung, Fotos und Notiz, unten aufklappbare Einträge für Push, Pull und Selbst entwickelt.
   Daten: rate, notes, photos [{imgId, tag, ref}], cr {tag: Bewertung}, cn {tag: Notiz}, on [aktivierte leere Tags],
   dev [{id, kind, stops, note, photos [imgId], at}] */
const DEV_KIND = { push: 'Push', pull: 'Pull', self: 'Selbst entwickelt' };
const devTitle = e => DEV_KIND[e.kind] + (e.kind === 'self' ? '' : ' ' + (e.kind === 'push' ? '+' : '−') + (e.stops || 1));
async function viewDiary(stockId) {
  const stock = await DB.get('stocks', stockId);
  if (!stock) { location.replace('#/tagebuch'); return; }
  const d = await getDiary(stockId);
  d.photos = d.photos || []; d.cr = d.cr || {}; d.cn = d.cn || {}; d.on = d.on || []; d.dev = d.dev || [];
  if (d.photos.some(p => p.tag === 'innen')) { d.photos.forEach(p => { if (p.tag === 'innen') p.tag = 'kunst'; }); await DB.put('meta', d); }
  setHeader(U.stockLabel(stock), { action: diaryHas(d) ? `<button class="trashbtn" id="dDel" aria-label="Tagebucheintrag löschen" title="Tagebucheintrag löschen">${TRASH_BTN('').match(/<svg[\s\S]*<\/svg>/)[0]}</button>` : '' });
  const save = () => DB.put('meta', d);
  document.getElementById('dDel')?.addEventListener('click', async () => {
    const before = JSON.parse(JSON.stringify(d));
    await DB.del('meta', d.id); location.hash = '#/tagebuch';
    U.undo('Tagebucheintrag gelöscht', async () => { await DB.put('meta', before); location.hash = '#/tagebuch/' + stockId; }, async () => { for (const p of before.photos || []) if (!p.ref) await deleteImage(p.imgId); });
  });
  const thumbs = {};
  const allIds = [...d.photos.map(p => p.imgId), ...d.dev.flatMap(e => e.photos || [])];
  for (const id of allIds) if (!(id in thumbs)) thumbs[id] = await U.imgUrl(id, true);
  const gone = d.photos.filter(p => p.ref && !thumbs[p.imgId]);
  if (gone.length) { d.photos = d.photos.filter(p => !gone.includes(p)); await save(); }
  d.dev.forEach(e => { e.photos = (e.photos || []).filter(id => thumbs[id]); });
  const strip = (ids, key) => `<div class="dstrip">${ids.map(id => `<span class="dtph"><img src="${thumbs[id] || ''}" alt="" data-img="${id}"><button type="button" class="dtdel" data-del="${id}" data-from="${key}" aria-label="Foto entfernen">×</button></span>`).join('')}<button type="button" class="daddph" data-add="${key}" aria-label="Fotos auswählen">+</button></div>`;
  const used = k => d.photos.some(p => p.tag === k) || d.cr[k] != null || (d.cn[k] || '').trim() || d.on.includes(k);
  const cats = [DIARY_SKIN, ...DIARY_TAGS];
  const catCard = ([k, label]) => `<section class="card dcat" data-tag="${k}">
      <div class="dthead"><h3>${label}</h3><button type="button" class="dcatdel" data-catdel="${k}" aria-label="${label} entfernen">${ART.x}</button></div>
      ${rateHtml(d.cr[k] ?? null, 'cr_' + k)}
      ${strip(d.photos.filter(p => p.tag === k).map(p => p.imgId), 'tag:' + k)}
      <label class="dnote"><span>Notiz</span><textarea rows="1" data-cn="${k}">${U.esc(d.cn[k] || '')}</textarea></label>
    </section>`;
  const devCard = e => `<details class="card ddev" data-dev="${e.id}"${e.open ? ' open' : ''}>
      <summary><span class="ddevtag ${e.kind}">${devTitle(e)}</span><span class="ddevsum">${U.esc((e.note || '').split('\n')[0])}</span>${e.photos.length ? `<span class="sub2">${e.photos.length} ${e.photos.length === 1 ? 'Foto' : 'Fotos'}</span>` : ''}<span class="foldchev" aria-hidden="true"></span></summary>
      <div class="ddevbody"><div class="seggroup ddevkind">${Object.entries(DEV_KIND).map(([k, l]) => `<button type="button" class="seg${e.kind === k ? ' on' : ''}" data-kind="${k}">${l}</button>`).join('')}</div>
      ${e.kind === 'self' ? '' : `<div class="dstops ${e.kind}" role="radiogroup" aria-label="Stops">${[1, 2, 3].map(s => `<button type="button" class="${(e.stops || 1) >= s ? 'on' : ''}" data-stops="${s}" role="radio" aria-checked="${(e.stops || 1) === s}" aria-label="${s} Stops"><i style="--s:${s}"></i><span>${e.kind === 'push' ? '+' : '−'}${s}</span></button>`).join('')}</div>`}
      <label class="dnote"><span>Notiz</span><textarea rows="2" data-dn="${e.id}">${U.esc(e.note || '')}</textarea></label>
      ${strip(e.photos, 'dev:' + e.id)}
      <button type="button" class="ddevdel" data-devdel="${e.id}" aria-label="Eintrag löschen">${TRASH_BTN('').match(/<svg[\s\S]*<\/svg>/)[0]}</button></div>
    </details>`;
  view.innerHTML = `<div class="diarypage">
    <div class="diaryhead"><span class="stockart">${await filmArt(stock, 56)}</span><div><b>${U.esc(U.stockLabel(stock))}</b><br><span class="sub2">ISO ${U.esc(stock.isoLabel || stock.boxIso || '?')}</span></div></div>
    <div class="card"><div class="titlefld raterow"><span>Gesamteindruck</span>${rateHtml(d.rate ?? null, 'dRate')}</div>
      <label class="fld"><span>Deine Erfahrungen</span><textarea id="dNotes" rows="4">${U.esc(d.notes || '')}</textarea></label></div>
    <h2 class="dsec">Reguläre Entwicklung</h2>
    ${cats.filter(c => used(c[0])).map(catCard).join('')}
    <div class="dchips">${cats.filter(c => !used(c[0])).map(([k, l]) => `<button type="button" class="dchip" data-on="${k}">+ ${l}</button>`).join('')}</div>
    <h2 class="dsec">Besondere Entwicklung</h2>
    ${d.dev.map(devCard).join('')}
    <div class="dchips"><button type="button" class="dchip" data-new="push">+ Push</button><button type="button" class="dchip" data-new="pull">+ Pull</button><button type="button" class="dchip" data-new="self">+ Selbst entwickelt</button></div>
  </div>`;
  const page = view.querySelector('.diarypage');
  const keepY = async () => { const y = window.scrollY; await save(); await route(); window.scrollTo(0, y); };
  let tmr = null;
  const later = () => { clearTimeout(tmr); tmr = setTimeout(save, 400); };
  wireRate(page, 'dRate', () => d.rate ?? null, async v => { if (v == null) delete d.rate; else d.rate = v; await save(); });
  cats.forEach(([k]) => wireRate(page, 'cr_' + k, () => d.cr[k] ?? null, async v => { if (v == null) delete d.cr[k]; else d.cr[k] = v; await save(); }));
  page.querySelector('#dNotes').addEventListener('input', e => { d.notes = e.target.value; later(); });
  page.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.cn) { d.cn[t.dataset.cn] = t.value; later(); }
    if (t.dataset.dn) { const en = d.dev.find(x => x.id === t.dataset.dn); if (en) { en.note = t.value; t.closest('details').querySelector('.ddevsum').textContent = t.value.split('\n')[0]; later(); } }
    if (t.tagName === 'TEXTAREA') { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }
  });
  page.querySelectorAll('textarea').forEach(t => { if (t.value) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; } });
  page.addEventListener('toggle', e => { const dv = e.target.closest?.('[data-dev]'); if (!dv) return; const en = d.dev.find(x => x.id === dv.dataset.dev); if (en) { en.open = dv.open; save(); } }, true);
  page.addEventListener('click', async e => {
    const t = e.target.closest('button, img[data-img]'); if (!t) return;
    if (t.dataset.on) { d.on.push(t.dataset.on); return keepY(); }
    // v310: Kategorie wieder entfernen (Bewertung, Notiz und verknüpfte Fotos dieser Kategorie), mit Rückgängig
    if (t.dataset.catdel) {
      const k = t.dataset.catdel, before = JSON.parse(JSON.stringify({ p: d.photos, cr: d.cr, cn: d.cn, on: d.on }));
      const own = d.photos.filter(p => p.tag === k && !p.ref).map(p => p.imgId);
      d.photos = d.photos.filter(p => p.tag !== k); delete d.cr[k]; delete d.cn[k]; d.on = d.on.filter(x => x !== k);
      await keepY();
      U.undo('Kategorie entfernt', async () => { Object.assign(d, { photos: before.p, cr: before.cr, cn: before.cn, on: before.on }); await keepY(); }, async () => { for (const id of own) await deleteImage(id); });
      return;
    }
    if (t.dataset.new) { d.dev.push({ id: U.uid(), kind: t.dataset.new, stops: 1, note: '', photos: [], open: true, at: new Date().toISOString() }); U.haptic && U.haptic(10); return keepY(); }
    const en = d.dev.find(x => x.id === t.closest('[data-dev]')?.dataset.dev);
    if (t.dataset.kind && en) { en.kind = t.dataset.kind; en.stops = en.stops || 1; return keepY(); }
    if (t.dataset.stops && en) { en.stops = +t.dataset.stops; U.haptic && U.haptic(8); return keepY(); }
    if (t.dataset.devdel) {
      const before = JSON.parse(JSON.stringify(d.dev));
      d.dev = d.dev.filter(x => x.id !== t.dataset.devdel); await keepY();
      U.undo('Eintrag gelöscht', async () => { d.dev = before; await keepY(); });
      return;
    }
    if (t.dataset.add) {
      if (Date.now() < (window.__dpUntil || 0) || document.querySelector('.diarypick')) return;   // v310: kein zweites Fenster durch den nachlaufenden Tipp
      const [kind, key] = t.dataset.add.split(':');
      clearTimeout(tmr);
      const cur = kind === 'tag' ? d.photos.filter(p => p.tag === key).map(p => p.imgId) : (d.dev.find(x => x.id === key)?.photos || []);
      openDiaryPicker(stockId, cur, async ids => {
        if (kind === 'tag') {
          // v222: nur verknüpfen, kein zweites Bild. Abgewählte verknüpfte Fotos fallen aus dieser Lichtsituation heraus.
          d.photos = d.photos.filter(p => p.tag !== key || !p.ref || ids.includes(p.imgId));
          const have = new Set(d.photos.filter(p => p.tag === key).map(p => p.imgId));
          ids.filter(id => !have.has(id)).forEach(id => d.photos.push({ imgId: id, tag: key, ref: true, at: new Date().toISOString() }));
        } else { const x = d.dev.find(x => x.id === key); if (x) x.photos = ids; }
        await keepY();
      });
      return;
    }
    if (t.dataset.del) {
      const [kind, key] = t.dataset.from.split(':'), id = t.dataset.del;
      const before = JSON.parse(JSON.stringify({ p: d.photos, v: d.dev }));
      let own = false;
      if (kind === 'tag') { own = d.photos.some(p => p.tag === key && p.imgId === id && !p.ref); d.photos = d.photos.filter(p => !(p.tag === key && p.imgId === id)); }
      else { const x = d.dev.find(x => x.id === key); if (x) x.photos = x.photos.filter(i => i !== id); }
      await keepY();
      U.undo('Foto entfernt', async () => { d.photos = before.p; d.dev = before.v; await keepY(); }, () => { if (own) return deleteImage(id); });
      return;
    }
    if (t.dataset.img) zoom(await U.imgUrl(t.dataset.img) || t.src);
  });
  // v293: kein Wischen zwischen Filmen mehr (v291 entfernt)
  diaryBackBtn('#/profil', 'Zurück zum Profil');
}

/* Karte im Reiter „Rolle“: deine Erfahrungen mit diesem Film */
async function diaryCardHtml(stock) {
  if (!stock) return '';
  const d = await getDiary(stock.id);
  const photos = d.photos || [];
  const groups = [DIARY_SKIN, ...DIARY_TAGS].map(([k, label]) => [label, photos.filter(p => p.tag === k)]).filter(([, ps]) => ps.length);
  const th = {};
  for (const p of photos) th[p.imgId] = await U.imgUrl(p.imgId, true);
  return `<section class="diarycard">
    <h3>Deine Erfahrungen mit ${U.esc(U.stockLabel(stock))}</h3>
    ${d.rate != null ? `<p class="sub2">Bewertung ${fmtRate(d.rate)}</p>` : ''}
    ${(d.notes || '').trim() ? `<p class="dnotes">${U.esc(d.notes).replace(/\n/g, '<br>')}</p>` : ''}
    ${groups.map(([label, ps]) => `<div class="dgroup"><span class="sub2">${label}</span><div class="dtgrid small">${ps.map(p => `<img src="${th[p.imgId] || ''}" alt="" data-img="${p.imgId}">`).join('')}</div></div>`).join('')}
    ${diaryHas(d) ? '' : '<p class="hint">Noch nichts notiert.</p>'}
    <a class="btn ghost small" href="#/tagebuch/${stock.id}">${diaryHas(d) ? 'Im Filmtagebuch öffnen' : 'Im Filmtagebuch anlegen'}</a>
  </section>`;
}

/* Karte im Profil nach dem Kameraschrank: alle Filme mit Tagebuch, Plus legt einen neuen Eintrag an */
async function diaryFoldHtml() {
  const stocks = new Map((await DB.all('stocks')).map(s => [s.id, s]));
  const list = (await allDiaries()).filter(diaryHas).sort((a, b) => U.stockLabel(stocks.get(a.stockId)).localeCompare(U.stockLabel(stocks.get(b.stockId))));
  const rows = await Promise.all(list.map(async d => {
    const st = stocks.get(d.stockId), n = (d.photos || []).length;
    return `<a class="crow diaryrow" href="#/tagebuch/${d.stockId}"><span class="frowart">${await filmArt(st, 42)}</span>
      <span class="frowmain"><span class="frowname">${U.esc(U.stockLabel(st) || 'Unbekannter Film')}</span><span class="frowsub">${diarySub(d)}</span></span><span class="chev">›</span></a>`;
  }));
  return `
    <section class="diaryfold fold${foldOpen('diary') ? ' open' : ''}" data-fold="diary">
      <div class="fridgetop foldhead">
        <span class="fridgeicon diaryicon">${ART.diary}</span>
        <div><h2>Filmtagebuch</h2><span class="sub2">${list.length ? `${list.length} ${list.length === 1 ? 'Film' : 'Filme'}` : 'Noch leer'}</span></div>
        <button class="fridgeplus" id="addDiary" aria-label="Film zum Tagebuch hinzufügen">+</button>
        <span class="foldchev" aria-hidden="true"></span>
      </div>
      <div class="foldbody">
        <div class="flist">${rows.join('')}</div>
      </div>
    </section>`;
}
function setupDiaryFold(root) {
  root.querySelector('#addDiary')?.addEventListener('click', () => openStockPicker(id => { location.hash = '#/tagebuch/' + id; }));
}

/* v222: Fotos aus den eigenen Rollen mit diesem Film auswählen. Das Tagebuch speichert nur einen Verweis (ref) auf das Bild. */
async function openDiaryPicker(stockId, chosenIds, onDone) {
  if (document.querySelector('.diarypick')) return;
  const rolls = (await DB.all('rolls')).filter(r => r.stockId === stockId).sort((a, b) => String(b.loadedAt || '').localeCompare(String(a.loadedAt || '')));
  const groups = [];
  for (const r of rolls) { const fs = (await framesOf(r.id)).filter(f => f.imgId); if (fs.length) groups.push([r, fs]); }
  if (!groups.length) { U.toast('Noch keine Fotos mit diesem Film'); return; }
  const chosen = new Set(chosenIds), own = [], urls = new Map();
  await Promise.all(groups.flatMap(([, fs]) => fs).map(async f => { const rec = await DB.get('images', f.imgId); const b = rec && U.recBlob(rec, true); if (b) { const u = URL.createObjectURL(b); own.push(u); urls.set(f.imgId, u); } }));
  const ov = document.createElement('div'); ov.className = 'cspv storypick diarypick';
  ov.innerHTML = `<div class="spgrid">${groups.map(([r, fs]) => `<div class="sproll">${U.esc(r.title || U.fmtDate(String(r.loadedAt || '').slice(0, 10)) || 'Rolle')}</div>${fs.filter(f => urls.has(f.imgId)).map(f => `<button type="button" class="spph" data-i="${f.imgId}"><img src="${urls.get(f.imgId)}" alt="" draggable="false"><span class="spnum">${U.esc(String(frameLabel(f)))}</span><span class="spck" aria-hidden="true">${ART.check}</span></button>`).join('')}`).join('')}</div>
    <div class="cspvfoot"><button class="closex" id="dpX" aria-label="Abbrechen">${ART.x}</button>
    <span class="sub2 mcount" id="dpN"></span>
    <button class="cspvshare" id="dpOk" aria-label="Übernehmen">${ART.check}</button></div>`;
  document.body.appendChild(ov);
  const close = () => { ov.remove(); setTimeout(() => own.forEach(u => URL.revokeObjectURL(u)), 1000); };
  const draw = () => {
    ov.querySelectorAll('.spph').forEach(b => b.classList.toggle('on', chosen.has(b.dataset.i)));
    ov.querySelector('#dpN').textContent = chosen.size ? `${chosen.size} gewählt` : '';
  };
  ov.querySelector('.spgrid').addEventListener('click', e => {
    const b = e.target.closest('.spph'); if (!b) return;
    const id = b.dataset.i; chosen.has(id) ? chosen.delete(id) : chosen.add(id);
    U.haptic && U.haptic(8); draw();
  });
  ov.querySelector('#dpX').onclick = e => { e.preventDefault(); window.__dpUntil = Date.now() + 700; close(); };
  ov.querySelector('#dpOk').onclick = async e => { e.preventDefault(); e.stopPropagation(); window.__dpUntil = Date.now() + 700; const ids = [...chosen]; close(); await onDone(ids); };
  window.addEventListener('hashchange', close, { once: true });
  draw();
}
