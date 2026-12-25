/* Profil, Willkommen, Filmkühlschrank und Menü */

let PROFILE = null;

function genitive(name) {
  const n = String(name || '').trim();
  if (!n) return 'Meine';
  return /(s|ß|x|z|ce)$/i.test(n) ? n + '’' : n + 's';
}

// Der Nutzername steht immer mit @ davor. Gespeichert wird er ohne @.
const atName = n => '@' + String(n || '').replace(/^@+/, '');
function stripAt(inp) { if (/^@/.test(inp.value)) { const p = inp.selectionStart; inp.value = inp.value.replace(/^@+/, ''); try { inp.setSelectionRange(Math.max(0, p - 1), Math.max(0, p - 1)); } catch (_) {} } }

function initials(name) {
  return String(name || '?').replace(/^@+/, '').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || '?';
}

// Rundes Nutzerbild. Ohne eigenes Bild: Initialen auf einem Prisma-Verlauf.
async function avatarHtml(size = 96, profile = PROFILE) {
  if (profile?.avatarId) {
    const u = await U.imgUrl(profile.avatarId, true);
    if (u) return `<img class="avimg" src="${u}" alt="" style="width:${size}px;height:${size}px">`;
  }
  const id = 'av' + Math.random().toString(36).slice(2, 7);
  return `<svg class="avimg" viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffd6a5"/><stop offset=".35" stop-color="#ffb8d0"/><stop offset=".65" stop-color="#cdb8ff"/><stop offset="1" stop-color="#a8e6ff"/></linearGradient></defs>
    <circle cx="50" cy="50" r="50" fill="url(#${id})"/>
    <circle cx="34" cy="28" r="14" fill="#fff" opacity=".35"/>
    <text x="50" y="61" text-anchor="middle" font-family="ui-rounded, 'SF Pro Rounded', system-ui, sans-serif" font-size="34" font-weight="700" fill="#3a3550">${U.esc(initials(profile?.name))}</text>
  </svg>`;
}

async function profileHero() {
  return `<a class="profilehead homehead" href="#/profil" aria-label="Profil">
    <span class="heroav big">${await avatarHtml(120)}${await BADGES.pinHtml()}</span>
    <span class="pname">${U.esc(atName(PROFILE?.name))}</span>
  </a>`;
}

/* ---------- Willkommen ---------- */
async function viewWelcome() {
  setHeader('', {});
  let avatarFile = null;
  view.innerHTML = `
    <div class="welcome">
      <div class="brand"><img src="icon-192.png" alt="" width="88" height="88">${WORDMARK}</div>
      <label class="welcomeav" aria-label="Profilbild wählen"><span id="wAv">${await avatarHtml(132, { name: '' })}</span><span class="avedit">Bild wählen</span><input type="file" accept="image/*" hidden id="wPic"></label>
      <div class="langpick" id="wLang">${['de', 'en'].map(l => `<button type="button" data-lang="${l}" class="${I18N.get() === l ? 'on' : ''}">${l.toUpperCase()}</button>`).join('')}</div>
      <h1 class="welcometitle">Willkommen</h1>
      <label class="atname"><span class="at" aria-hidden="true">@</span><input id="wName" autocomplete="nickname" maxlength="40" aria-label="Dein Nutzername" autocapitalize="none" spellcheck="false"></label>
      <button class="btn wide accent" id="wGo" disabled>Los geht’s</button>
    </div>`;
  const nameIn = view.querySelector('#wName');
  view.querySelector('#wLang').addEventListener('click', e => {
    const b = e.target.closest('[data-lang]'); if (!b || b.dataset.lang === I18N.get()) return;
    try { sessionStorage.setItem('kb-welcome-name', nameIn.value); } catch (_) {}
    I18N.set(b.dataset.lang);
  });
  try { const keep = sessionStorage.getItem('kb-welcome-name'); if (keep) { nameIn.value = keep; view.querySelector('#wGo').disabled = !keep.trim(); sessionStorage.removeItem('kb-welcome-name'); } } catch (_) {}
  const refreshAv = async () => {
    if (avatarFile) {
      const u = await U.fileToDataUrl(avatarFile);
      view.querySelector('#wAv').innerHTML = `<img class="avimg" src="${u}" alt="" style="width:132px;height:132px">`;
    } else view.querySelector('#wAv').innerHTML = await avatarHtml(132, { name: nameIn.value });
  };
  nameIn.addEventListener('input', () => { stripAt(nameIn); view.querySelector('#wGo').disabled = !nameIn.value.trim(); if (!avatarFile) refreshAv(); });
  view.querySelector('#wPic').addEventListener('change', e => { avatarFile = e.target.files[0] || null; refreshAv(); });
  view.querySelector('#wGo').addEventListener('click', async () => {
    const p = { id: 'profile', name: nameIn.value.replace(/^@+/, '').trim(), createdAt: new Date().toISOString() };
    if (avatarFile) p.avatarId = (await U.storeImage(avatarFile, 'avatar')).id;
    await DB.put('meta', p);
    PROFILE = p;
    TOUR.start();
    location.replace('#/');
  });
}

/* ---------- Filmkühlschrank ---------- */
function monthEnd(ym) {
  const [y, m] = String(ym).split('-').map(Number);
  return new Date(y, m, 0, 23, 59, 59);
}
function fmtMonth(ym) {
  if (!ym) return '';
  const [y, m] = String(ym).split('-');
  return `${m}/${y}`;
}
function ageText(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr), now = new Date();
  const months = (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth());
  if (months <= 0) return 'diesen Monat gekauft';
  if (months < 12) return `vor ${months} ${months === 1 ? 'Monat' : 'Monaten'} gekauft`;
  const y = Math.floor(months / 12), r = months % 12;
  return `vor ${y} ${y === 1 ? 'Jahr' : 'Jahren'}${r ? ` und ${r} ${r === 1 ? 'Monat' : 'Monaten'}` : ''} gekauft`;
}
function fridgeExpiry(e) {
  if (!e.expiresAt) return { state: 'none', tag: '' };
  const end = monthEnd(e.expiresAt), now = new Date();
  const days = (end - now) / 86400000;
  if (days < 0) return { state: 'expired', tag: '<span class="exptag">Expired</span>' };
  if (days < 92) return { state: 'soon', tag: '<span class="exptag soon">bald</span>' };
  return { state: 'ok', tag: '' };
}


const SW_TYPES = ['sw', 'sw-c41', 'sw-umkehr', 'ir'];
const FRIDGE_SORTS = [['bought', 'Kaufdatum'], ['color', 'SW / Farbe'], ['iso', 'ISO'], ['brand', 'Marke'], ['name', 'Name']];

function sortFridge(entries, stocks, key) {
  const st = e => stocks.get(e.stockId) || {};
  const name = e => (st(e).name || '').toLowerCase();
  const brand = e => (st(e).maker || '').toLowerCase();
  const byName = (a, b) => brand(a).localeCompare(brand(b)) || name(a).localeCompare(name(b));
  const cmp = {
    bought: (a, b) => (b.boughtAt || '').localeCompare(a.boughtAt || '') || byName(a, b),
    color: (a, b) => (SW_TYPES.includes(st(a).type) ? 0 : 1) - (SW_TYPES.includes(st(b).type) ? 0 : 1) || byName(a, b),
    iso: (a, b) => (st(a).boxIso || 0) - (st(b).boxIso || 0) || byName(a, b),
    brand: byName,
    name: (a, b) => name(a).localeCompare(name(b)) || brand(a).localeCompare(brand(b)),
    expiry: (a, b) => {
      const r = e => ({ expired: 0, soon: 1, ok: 2, none: 3 }[fridgeExpiry(e).state]);
      return r(a) - r(b) || (a.expiresAt || '9999').localeCompare(b.expiresAt || '9999') || byName(a, b);
    }
  }[key] || byName;
  return [...entries].sort(cmp);
}

async function fridgeRow(e, st, { pick = false, on = false } = {}) {
  const exp = fridgeExpiry(e);
  const kind = st ? (SW_TYPES.includes(st.type) ? 'SW' : 'Farbe') : '';
  const q = st ? U.stockQ(st, kind) : '';
  const attrs = pick
    ? `data-fridge="${e.id}" data-stock="${st?.id || ''}" data-format="${e.format || ''}" data-exp="${e.exposures || ''}"`
    : `data-entry="${e.id}"`;
  return `<button type="button" class="frow ${exp.state}${on ? ' on' : ''}" ${attrs} data-q="${U.esc(q)}">
    <span class="frowart">${await filmArt(st, 42, e.format)}</span>
    <span class="frowmain">
      <span class="frowname">${U.esc(st ? U.stockLabel(st) : 'Unbekannter Film')}${exp.tag ? ' ' + exp.tag.replace('exptag', 'exptag inline') : ''}</span>
      <span class="frowchips"><span>${e.format === 'bulk' ? 'Meterware' : FORMAT_LABEL[e.format] || '?'}</span><span>ISO ${U.esc(st?.isoLabel || st?.boxIso || '?')}</span><span>${kind}</span>${e.spooled ? `<span class="spchip">${e.exposures} Bilder · selbst gespult</span>` : e.exposures ? `<span>${e.exposures} Bilder</span>` : ''}</span>
      <span class="frowsub">${e.format === 'bulk' ? BULK.restText(e) : (e.boughtAt ? ageText(e.boughtAt) : 'Kaufdatum offen') + (e.expiresAt ? ` · haltbar bis ${fmtMonth(e.expiresAt)}` : '')}</span>
      ${e.format === 'bulk' ? `<span class="bulkbar"><i style="width:${Math.round(BULK.restM(e) / Math.max(.1, BULK.totalM(e)) * 100)}%"></i></span>` : ''}
      ${e.format === 'bulk' && !pick && BULK.fits(e, 12) > 0 ? `<span class="spoolbtn">${BULK.IC}<span>Spulen</span></span>` : ''}
    </span>
    <span class="frowcount">${e.format === 'bulk' ? BULK.fmtM(BULK.restM(e)) : '×' + (e.count || 0)}</span>
    ${pick ? '' : `<span class="frowx" role="button" tabindex="0" data-delentry="${e.id}" aria-label="Aus dem Kühlschrank entfernen">${ART.x}</span>`}
  </button>`;
}

// Auswahl aus allen Filmen (für einen Film, der nicht im Kühlschrank liegt)
async function openStockPicker(onPick, format, title) {
  const stocks = (await DB.all('stocks')).filter(s => s.id !== 'film-unbekannt').filter(s => !format || !s.formats || s.formats.includes(format)).sort((a, b) => U.stockLabel(a).localeCompare(U.stockLabel(b)));
  const ov = document.createElement('div');
  ov.className = 'modalbg';
  ov.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="spTitle">
      <h2 id="spTitle">${U.esc(title || 'Neuer Film')}${format && !title ? ` · ${FORMAT_LABEL[format] || format}` : ''}</h2>
      <input type="search" placeholder=" " id="spQ" aria-label="Suchen" autocomplete="off">
      <div class="frlist tall" id="spList">${stocks.map(s => `<button type="button" class="fropt" data-s="${s.id}" data-q="${U.esc(U.stockQ(s))}">${U.esc(U.stockLabel(s))}<span class="sub2"> ISO ${U.esc(s.isoLabel || s.boxIso || '?')}</span></button>`).join('')}</div>
      <p class="hint">Film fehlt? <a href="#/film/neu">Neu in der Filmliste anlegen</a></p>
      <button class="btn ghost wide" id="spCancel">Abbrechen</button>
    </div>`;
  document.body.appendChild(ov);
  const close = () => ov.remove();
  ov.querySelector('#spCancel').addEventListener('click', close);
  ov.addEventListener('click', e => { if (e.target === ov) close(); });
  ov.querySelector('#spQ').addEventListener('input', e => {
    const q = U.nq(e.target.value);
    ov.querySelectorAll('.fropt').forEach(b => { b.hidden = !b.dataset.q.includes(q); });
    const list = ov.querySelector('#spList');
    U.emptyHint(list, q && ![...list.children].some(b => !b.hidden), UPS_FILM);
  });
  ov.querySelector('#spList').addEventListener('click', e => {
    const b = e.target.closest('[data-s]'); if (!b) return;
    close(); onPick(b.dataset.s);
  });
  setTimeout(() => ov.querySelector('#spQ').focus(), 50);
}

function euro(n) { return (n || 0).toLocaleString((typeof I18N !== 'undefined' ? I18N.locale() : 'de-DE'), { style: 'currency', currency: 'EUR' }); }

// Preisliste Fotokotti (Angabe der Nutzerin): Entwicklung nach Format und Farbe/SW, Scan nach Format
// Labore mit Preisen. Entweder Einzelpreise (Entwicklung und Scan je Format und SW/Farbe) oder ein Gesamtpreis pro Film.
// Vorbelegt: Fotokotti mit den Preisen der Nutzerin.
const DEFAULT_LABS = [{ id: 'lab-fotokotti', name: 'Fotokotti', mode: 'detail',
  dev: { '135': { farbe: 4.5, sw: 7.5 }, '120': { farbe: 5.5, sw: 7.5 } },
  scan: { '135': { farbe: 6.5, sw: 6.5 }, '120': { farbe: 9.5, sw: 9.5 } } }];
async function getLabs() {
  const m = await DB.get('meta', 'labs');
  if (m?.list) return m.list;
  await DB.put('meta', { id: 'labs', list: DEFAULT_LABS });
  return DEFAULT_LABS;
}
async function saveLabs(list) { await DB.put('meta', { id: 'labs', list }); }
function labPrice(roll, stock, scan, lab) {
  if (!lab) return { dev: 0, scan: 0 };
  if (lab.mode === 'flat') return { dev: Number(lab.flat) || 0, scan: 0 };
  const fmt = roll.format === '120' ? '120' : '135';
  const kind = stock?.process === 'SW' ? 'sw' : 'farbe';   // XP2 und andere C-41-SW-Filme laufen im Farbprozess
  const sc = lab.scan?.[fmt];
  return { dev: Number(lab.dev?.[fmt]?.[kind]) || 0, scan: scan ? Number(typeof sc === 'object' ? sc?.[kind] : sc) || 0 : 0 };
}

// Alle Buchungen: Filmkäufe im Kühlschrank, einzeln verbuchte Filme, Entwicklung und Scan
function transactions(fridgeEntries, rolls, stocks, gear = []) {
  const tx = [...gear];
  for (const e of fridgeEntries) {
    if (e.price == null) continue;
    const n = e.bought ?? e.count ?? 0;
    if (!n) continue;
    tx.push({ key: 'f:' + e.id, date: e.boughtAt || '', kind: 'film', amount: e.price * n, label: `${n} × ${U.stockLabel(stocks.get(e.stockId))}` });
  }
  for (const r of rolls) {
    const st = stocks.get(r.stockId);
    if (r.filmCost) tx.push({ key: 'r:' + r.id, date: r.loadedAt || '', kind: 'film', amount: Number(r.filmCost), label: U.stockLabel(st) });
    const d = r.dev;
    if (!d || d.mode !== 'labor' || (r.status || 'entwurf') === 'entwurf') continue;
    if (d.cost) tx.push({ key: 'd:' + r.id, date: d.sentAt || '', kind: 'dev', amount: Number(d.cost), label: `Entwicklung ${U.stockLabel(st)}` });
    if (d.scanCost) tx.push({ key: 's:' + r.id, date: d.sentAt || '', kind: 'scan', amount: Number(d.scanCost), label: `Scan ${U.stockLabel(st)}` });
  }
  return tx.sort((a, b) => b.date.localeCompare(a.date));
}
// Ausrüstung mit Kaufpreis: Kameras, Objektive, Filter, Zubehör
async function gearTx() {
  const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isNaN(n) || n <= 0 ? 0 : Math.round(n * 100) / 100; };
  const out = [];
  for (const c of await DB.all('cameras')) if (num(c.price)) out.push({ key: 'gc:' + c.id, date: c.boughtAt || '', kind: 'gear', amount: num(c.price), label: camLabel(c) || 'Kamera' });
  for (const l of await DB.all('lenses')) if (num(l.price)) out.push({ key: 'gl:' + l.id, date: l.boughtAt || '', kind: 'gear', amount: num(l.price), label: lensLabel(l) || 'Objektiv' });
  for (const f of await getFilters()) if (num(f.price)) out.push({ key: 'gf:' + f.id, date: f.boughtAt || '', kind: 'gear', amount: num(f.price), label: `Filter ${filterCode(f) || filterName(f)}` });
  for (const a of await getAccessories()) if (num(a.price)) out.push({ key: 'ga:' + a.id, date: a.boughtAt || '', kind: 'gear', amount: num(a.price), label: [a.maker, a.name].filter(Boolean).join(' ') || 'Zubehör' });
  return out;
}
// Eigene Ausgaben, z. B. ein Entwicklerkit: Betrag, Datum, Bezeichnung und Kategorie (gespeichert in meta 'expenses')
const EXP_CATS = ['Chemie', 'Laborbedarf', 'Druck und Abzüge', 'Versand', 'Sonstiges'];
async function ownExpenses() { return (await DB.get('meta', 'expenses'))?.list || []; }
async function saveOwnExpenses(list) { await DB.put('meta', { id: 'expenses', list }); }
async function ownTx() {
  return (await ownExpenses()).filter(x => Number(x.amount) > 0).map(x => ({ key: 'o:' + x.id, date: x.date || '', kind: 'own', cat: x.cat || 'Sonstiges', amount: Number(x.amount), label: x.label || x.cat || 'Ausgabe', oid: x.id }));
}
async function allGearTx() { return [...await gearTx(), ...await ownTx()]; }
function openExpenseEditor(item, done) {
  const x = item ? { ...item } : { id: U.uid(), date: U.today(), amount: null, label: '', cat: '' };
  const ov = document.createElement('div'); ov.className = 'modalbg';
  const known = [...new Set([...EXP_CATS])];
  ov.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="${item ? 'Ausgabe bearbeiten' : 'Ausgabe hinzufügen'}">
    <label class="fld"><span>Wofür</span><input id="exLabel" maxlength="80" value="${U.esc(x.label || '')}" placeholder="z. B. Entwicklerkit C-41" enterkeyhint="next"></label>
    <div class="two"><label class="fld"><span>Betrag (€)</span><input id="exAmt" inputmode="decimal" value="${x.amount != null ? String(x.amount).replace('.', ',') : ''}"></label>
    <label class="fld"><span>Datum</span><input id="exDate" type="date" value="${U.esc(x.date || '')}"></label></div>
    <div class="qlabel">Kategorie</div>
    <div class="chipwrap" id="exCats">${known.map(c => `<button type="button" class="chip${x.cat === c ? ' on' : ''}" data-c="${U.esc(c)}">${U.esc(c)}</button>`).join('')}<input class="chip-input" id="exCatOther" placeholder="andere" value="${x.cat && !known.includes(x.cat) ? U.esc(x.cat) : ''}"></div>
    <div class="modalfoot"><button class="closex" id="exNo" aria-label="Abbrechen">${ART.x}</button>${item ? `<button type="button" class="btn danger small" id="exDel">Löschen</button>` : '<span></span>'}<button class="okbtn" id="exOk" aria-label="Speichern" disabled>${ART.check}</button></div></div>`;
  document.body.appendChild(ov);
  const $ = id => ov.querySelector('#' + id);
  let cat = x.cat || '';
  const amt = () => { const n = parseFloat($('exAmt').value.replace(',', '.')); return isNaN(n) || n <= 0 ? null : Math.round(n * 100) / 100; };
  const check = () => { $('exOk').disabled = !(amt() && cat); };
  $('exCats').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (!b) return; cat = b.dataset.c; $('exCatOther').value = ''; ov.querySelectorAll('#exCats .chip').forEach(c => c.classList.toggle('on', c === b)); check(); });
  $('exCatOther').addEventListener('input', e => { const v = e.target.value.trim(); if (v) { cat = v; ov.querySelectorAll('#exCats .chip').forEach(c => c.classList.remove('on')); } else cat = ''; check(); });
  $('exAmt').addEventListener('input', check); check();
  $('exNo').onclick = () => ov.remove();
  $('exDel')?.addEventListener('click', async () => { await saveOwnExpenses((await ownExpenses()).filter(e => e.id !== x.id)); ov.remove(); U.toast('Ausgabe gelöscht'); done && done(); });
  $('exOk').onclick = async () => {
    x.amount = amt(); x.cat = cat; x.label = $('exLabel').value.trim(); x.date = $('exDate').value || U.today();
    const list = (await ownExpenses()).filter(e => e.id !== x.id); list.push(x); await saveOwnExpenses(list);
    ov.remove(); U.toast(item ? 'Ausgabe geändert' : 'Ausgabe verbucht'); U.haptic && U.haptic([12, 40, 12]); done && done();
  };
  setTimeout(() => { if (!item) $('exLabel').focus(); }, 60);
}
function spending(tx) {
  const now = new Date();
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const r = { total: 0, month: 0, film: 0, dev: 0, scan: 0, gear: 0, own: 0, cats: {} };
  for (const t of tx) {
    r.total += t.amount; r[t.kind] += t.amount;
    if (t.kind === 'own') r.cats[t.cat] = (r.cats[t.cat] || 0) + t.amount;
    if (t.date.slice(0, 7) === ym) r.month += t.amount;
  }
  return r;
}
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
function historyHtml(tx) {
  if (!tx.length) return '<p class="hint">Noch keine Buchungen.</p>';
  const groups = new Map();
  for (const t of tx) { const k = t.date.slice(0, 7) || 'ohne Datum'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); }
  const KIND = { film: 'Film', dev: 'Entwicklung', scan: 'Scan', gear: 'Ausrüstung' };
  const own = list => [...new Set(list.filter(t => t.kind === 'own').map(t => t.cat))];
  return [...groups].map(([k, list]) => {
    const [y, m] = k.split('-');
    const sum = kind => list.filter(t => t.kind === kind).reduce((n, t) => n + t.amount, 0);
    return `<div class="txmonth">
      <div class="txhead"><b>${m ? I18N.t(MONTHS[Number(m) - 1]) + ' ' + y : I18N.t(k)}</b><span>${euro(list.reduce((n, t) => n + t.amount, 0))}</span></div>
      <div class="txsplit">${['film', 'dev', 'scan', 'gear'].filter(kd => kd !== 'gear' || sum(kd)).map(kd => `<span>${KIND[kd]} ${euro(sum(kd))}</span>`).join('')}${own(list).map(c => `<span>${U.esc(c)} ${euro(list.filter(t => t.kind === 'own' && t.cat === c).reduce((n, t) => n + t.amount, 0))}</span>`).join('')}</div>
      ${list.map(t => t.oid ? `<button type="button" class="txrow txown" data-exp="${t.oid}"><span>${U.esc(t.label)}<em>${U.esc(t.cat)}</em></span><span>${euro(t.amount)}</span></button>` : `<div class="txrow"><span>${U.esc(t.label)}</span><span>${euro(t.amount)}</span></div>`).join('')}
    </div>`;
  }).join('');
}

const SNOW = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7"/><path d="M9.5 3.8 12 5.5l2.5-1.7M9.5 20.2 12 18.5l2.5 1.7M4.2 10.2l2.9-.3.4-2.9M19.8 13.8l-2.9.3-.4 2.9M4.2 13.8l2.9.3.4 2.9M19.8 10.2l-2.9-.3-.4-2.9"/></g></svg>`;

async function viewProfile() {
  setHeader('');
  const allEntries = await DB.all('fridge');
  const entries = allEntries.filter(e => (e.count || 0) > 0);
  const [stocks, rolls] = [await stocksMap(), await DB.all('rolls')];
  // Zurückgesetzte Beträge werden je Buchung abgezogen; spätere Käufe zählen wieder
  const cleared = (await DB.get('meta', 'spendReset'))?.cleared || {};
  const tx = transactions(allEntries, rolls, stocks)
    .map(t => ({ ...t, amount: Math.round((t.amount - (cleared[t.key] || 0)) * 100) / 100 }))
    .filter(t => t.amount > 0.004);
  const spend = spending(tx);
  let sortKey = 'bought';
  try { sortKey = localStorage.getItem('kb-fridge-sort') || 'bought'; } catch (_) {}
  const sorted = sortFridge(entries, stocks, sortKey);
  const cells = await Promise.all(sorted.map(e => fridgeRow(e, stocks.get(e.stockId))));
  const total = entries.reduce((n, e) => n + (e.format === 'bulk' ? 0 : e.count || 0), 0);
  const allFr = await DB.all('frames');
  const photos = allFr.filter(f => f.imgId);
  const located = allFr.filter(f => f.placeLat != null).length;
  view.innerHTML = `
    <div class="profilehead">
      <button class="gearbtn" id="openSettings" aria-label="Einstellungen">${ART.menu}</button>
      <button class="heroav big" id="pAv" aria-label="Profilbild ändern">${await avatarHtml(120)}${await BADGES.pinHtml()}</button>
      <input type="file" accept="image/*" hidden id="pPic">
      <span class="pname" id="pNameTxt">${U.esc(atName(PROFILE?.name))}</span>
    </div>

    <h3 class="pgroup">Ausrüstung</h3>
    <section class="fridge fold${foldOpen('fridge') ? ' open' : ''}" data-fold="fridge">
      <div class="fridgetop foldhead">
        <span class="fridgeicon">${SNOW}</span>
        <div><h2>Filmkühlschrank</h2><span class="sub2">${total ? `${total} ${total === 1 ? 'Rolle' : 'Rollen'} vorrätig` : 'Noch leer'}</span></div>
        <button class="fridgeplus" id="addFridge" aria-label="Film in den Kühlschrank legen">+</button>
        <span class="foldchev" aria-hidden="true"></span>
      </div>
      <div class="foldbody">
      ${entries.length > 1 ? `<div class="sortrow" id="fSort"><span class="sub2">Sortieren</span>${FRIDGE_SORTS.map(([k, l]) => `<button type="button" class="chip${k === sortKey ? ' on' : ''}" data-sort="${k}">${l}</button>`).join('')}</div>` : ''}
      <div class="flist" id="fList">${cells.length ? cells.join('') : '<p class="hint fridgeempty">Lege mit dem Plus die Filme hinein, die du gekauft hast.</p>'}</div>
      </div>
    </section>

    ${await cabinetHtml(true)}

    <h3 class="pgroup">Auswertung</h3>
    ${await analyticsTileHtml()}
    ${await BADGES.foldHtml()}

    <h3 class="pgroup">Notizen</h3>
    ${await ideasFoldHtml()}

    ${await diaryFoldHtml()}`;
  view.querySelector('#pAv').addEventListener('click', () => view.querySelector('#pPic').click());
  view.querySelector('#pPic').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    const rec = await U.storeImage(f, 'avatar');
    await deleteImage(PROFILE.avatarId);
    PROFILE.avatarId = rec.id; await DB.put('meta', PROFILE); route();
  });
  view.querySelector('#addFridge').addEventListener('click', e => openFridgeModal(null, e.currentTarget));
  view.querySelector('#fSort')?.addEventListener('click', e => {
    const b = e.target.closest('[data-sort]'); if (!b) return;
    try { localStorage.setItem('kb-fridge-sort', b.dataset.sort); } catch (_) {}
    view.querySelectorAll('#fSort .chip').forEach(c => c.classList.toggle('on', c === b));
    const list = sortFridge(entries, stocks, b.dataset.sort);
    Promise.all(list.map(x => fridgeRow(x, stocks.get(x.stockId)))).then(h => { view.querySelector('#fList').innerHTML = h.join(''); });
  });
  view.querySelector('#fList').addEventListener('click', async e => {
    const x = e.target.closest('[data-delentry]');
    if (x) {
      e.stopPropagation();
      // Versehentlich hinzugefügt: noch vorrätige Rollen samt Preis entfernen. Schon eingelegte Rollen bleiben als Ausgabe stehen.
      const en = await DB.get('fridge', x.dataset.delentry); if (!en) return;
      const keep = JSON.parse(JSON.stringify(en));
      const left = en.count || 0, bought = en.bought ?? left;
      const used = Math.max(0, bought - left);
      if (used > 0) { en.bought = used; en.count = 0; await DB.put('fridge', en); }
      else await DB.del('fridge', en.id);
      U.undo(left === 1 ? 'Film entfernt' : `${left} Rollen entfernt`, async () => { await DB.put('fridge', keep); route(); });
      route();
      return;
    }
    const b = e.target.closest('[data-entry]'); if (!b) return;
    const en = await DB.get('fridge', b.dataset.entry);
    if (en?.format === 'bulk') BULK.open(en); else openFridgeModal(en);
  });
  setupCabinet(view);
  setupDiaryFold(view);
  setupIdeas(view);
  // Abzeichen prüfen; neue Stufen zeigen sich als Hinweis und beim nächsten Öffnen im Profil. Danach im Hintergrund Wetter nachholen.
  BADGES.check().then(r => { if (r.fresh.length && location.hash === '#/profil') { const y = window.scrollY; viewProfile().then(() => window.scrollTo(0, y)); } setTimeout(() => BADGES.backfillWeather(), 1500); });
  setupFolds(view);
  view.querySelector('#openSettings').addEventListener('click', openSettings);
  try { if (sessionStorage.getItem('kb-open-settings')) { sessionStorage.removeItem('kb-open-settings'); openSettings(); } } catch (_) {}
}

// Einstellungen und weitere Bereiche in einem Fenster, damit das Profil bei vier Bereichen bleibt
async function openSettings() {
  const gearSetKey = (await DB.get('meta', 'gearSet'))?.key || '';
  const ov = document.createElement('div');
  ov.className = 'modalbg';
  ov.innerHTML = `
    <div class="modal setmodal" role="dialog" aria-modal="true" aria-labelledby="setTitle">
      <h2 id="setTitle">Einstellungen</h2>
      <span class="appver" title="App-Version und letzte Änderung">${typeof APP_VERSION !== 'undefined' ? `Version ${APP_VERSION.replace('kb-v', '')}<br>${(() => { const [d, t] = APP_BUILT.split('T'); const [y, m, dd] = d.split('-'); return `${dd}.${m}.${y}, ${t}`; })()}` : ''}</span>
      <div class="sethead"><span>Profil</span></div>
      <div class="namerow"><label class="atname setname"><span class="at" aria-hidden="true">@</span><input id="setName" value="${U.esc(PROFILE?.name || '')}" aria-label="Nutzername" maxlength="40" autocapitalize="none" spellcheck="false" enterkeyhint="done"></label>
      <div class="genderpick" id="genderPick" role="group" aria-label="Anrede">${[['f', 'w', 'Weiblich'], ['m', 'm', 'Männlich'], ['n', 'd', 'Divers']].map(([k, l, a]) => `<button type="button" class="seg gchip${(PROFILE?.gender || 'n') === k ? ' on' : ''}" data-gender="${k}" aria-label="${a}" title="${a}" aria-pressed="${(PROFILE?.gender || 'n') === k}">${l}</button>`).join('')}</div></div>
      <div class="sethead"><span>Sprache</span></div>
      <div class="langpick" id="setLang">${['de', 'en'].map(l => `<button type="button" data-lang="${l}" class="${I18N.get() === l ? 'on' : ''}">${l.toUpperCase()}</button>`).join('')}</div>
      <div class="sethead"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/></svg><span>Töne</span></div>
      <div class="seggroup" id="sndSet">${[['1', 'An'], ['0', 'Aus']].map(([k, l]) => `<button type="button" class="seg${(SND.enabled() ? '1' : '0') === k ? ' on' : ''}" data-snd="${k}">${l}</button>`).join('')}</div>
      <details class="labfold"><summary>Labor: Entwürfe und Tests</summary>
      <div class="sethead"><span>Alle Fotos (Entwurf)</span></div>
      <div class="seggroup" id="apLook">${[['', 'Raster'], ['sheet', 'Contact Sheet'], ['sheet-ring', 'Sheet mit Fettstift']].map(([k, l]) => `<button type="button" class="seg${(localStorage.getItem('kb-ap-look') || '') === k ? ' on' : ''}" data-apl="${k}">${l}</button>`).join('')}</div>
      <div class="sethead">${ART.sun}<span>Licht nach Tageszeit</span></div>
      <div class="seggroup" id="skyTest">${[['', 'Echt'], ['golden', 'Glut'], ['evening', 'Abend'], ['blue', 'Blau']].map(([k, l]) => `<button type="button" class="seg" data-skyt="${k}">${l}</button>`).join('')}</div>
      <div class="qlabel">Blaue Stunde am Morgen (Entwurf)</div>
      <div class="seggroup" id="skyBlue">${[['a', 'Tiefblau'], ['b', 'Stadtlicht'], ['c', 'Petrol']].map(([k, l]) => `<button type="button" class="seg" data-skyv="blue:${k}">${l}</button>`).join('')}</div>
      <div class="qlabel" id="clockLabel"></div>
      <input type="range" id="clockRange" min="0" max="23.75" step="0.25" aria-label="Uhrzeit simulieren" style="padding:0;border:0;background:none;accent-color:var(--teal)">
      <button type="button" class="btn ghost small" id="clockReal">Echte Uhrzeit</button>
      <div class="sethead"><span>Licht bei Nacht (zum Ausprobieren)</span></div>
      <div class="seggroup nightpick" id="nightPick">${NIGHT_LIGHT_NAMES.map(([k, l]) => `<button type="button" class="seg${(localStorage.getItem('kb-nightlight') || 'streif') === k ? ' on' : ''}" data-nl="${k}">${l}</button>`).join('')}</div>
      <div class="sethead"><span>Schrift (zum Ausprobieren)</span></div>
      <label class="fld" style="margin:0"><select id="fontPick" aria-label="Schrift">${TEST_FONTS.map(([k, l]) => `<option value="${k}"${(localStorage.getItem('kb-font') || '') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      </details>
      <div class="sethead">${ART.tank}<span>Entwicklung</span></div>
      <div class="list labs" id="labList" style="margin:0"></div>
      <button type="button" class="btn ghost small" id="labNew" style="margin-top:8px">+ Neues Labor anlegen</button>
      <div class="list profilelinks" style="margin:16px 0 0">
        <a class="item" href="#/filme"><span class="setlink">${ART.filmIc}Alle Filme und Infos</span><span class="chev">›</span></a>
        <a class="item" href="#/rechner"><span class="setlink">${ART.moon}Belichtungsrechner für Nachtaufnahmen</span><span class="chev">›</span></a>
        <a class="item" href="#/mehr"><span class="setlink">${ART.save}Sicherung und Speicher</span><span class="chev">›</span></a>
      </div>
      <details class="labfold"><summary>Zurücksetzen und Testdaten</summary>
      <div class="sethead">${ART.x}<span>Reset/Test</span></div>
      <p class="hint" style="margin:0 0 8px">Löscht alle hochgeladenen Fotos, deinen Namen und dein Profilbild. Rollen, Filme, Kameras und Preise bleiben.</p>
      <button type="button" class="btn danger small" id="resetAll">Fotos, Name und Profilbild löschen</button>
      <p class="hint" style="margin:14px 0 8px">Wessen Ausrüstung steht im Kameraschrank? Was nicht zum gewählten Gear gehört, wird beiseitegelegt und kommt beim Zurückwechseln unverändert wieder. Ausrüstung mit Filmrollen bleibt als inaktiv stehen.</p>
      <div class="seg gearset" id="gearSet" role="group" aria-label="Ausrüstung">${Object.entries(GEAR_SETS).map(([k, g]) => `<button type="button" data-gear="${k}" aria-pressed="${gearSetKey === k}" class="${gearSetKey === k ? 'on' : ''}">${g.label}</button>`).join('')}</div>
      </details>
      <div class="modalfoot"><button class="closex" id="setClose" aria-label="Schließen">${ART.x}</button><span></span></div>
    </div>`;
  document.body.appendChild(ov);
  setupLightSettings(ov);
  ov.querySelector('#sndSet').addEventListener('click', e => { const b = e.target.closest('[data-snd]'); if (!b) return; SND.set(b.dataset.snd === '1'); ov.querySelectorAll('#sndSet .seg').forEach(x => x.classList.toggle('on', x === b)); });
  ov.querySelector('#apLook').addEventListener('click', e => { const b = e.target.closest('[data-apl]'); if (!b) return; try { b.dataset.apl ? localStorage.setItem('kb-ap-look', b.dataset.apl) : localStorage.removeItem('kb-ap-look'); } catch (_) {} MOOD.apply(); ov.querySelectorAll('#apLook .seg').forEach(x => x.classList.toggle('on', x === b)); });
  // Nutzername nur noch hier änderbar (nicht mehr auf Startseite und Profil)
  { const inp = ov.querySelector('#setName'); let tn;
    inp.addEventListener('input', () => { stripAt(inp); clearTimeout(tn); tn = setTimeout(async () => { const v = inp.value.trim(); if (!v) return; PROFILE.name = v; await DB.put('meta', PROFILE); document.querySelectorAll('#pNameTxt, .homehead .pname').forEach(el => el.textContent = atName(v)); }, 400); });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') inp.blur(); }); }
  // Anrede: bestimmt die Bezeichnungen der Abzeichen (Milliardärin, Milliardär, Milliardär*in)
  ov.querySelector('#genderPick').addEventListener('click', async e => {
    const b = e.target.closest('[data-gender]'); if (!b) return;
    PROFILE.gender = b.dataset.gender; await DB.put('meta', PROFILE);
    ov.querySelectorAll('#genderPick .seg').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); U.haptic && U.haptic(8);
  });
  ov.querySelector('#nightPick').addEventListener('click', e => {
    const b = e.target.closest('[data-nl]'); if (!b) return;
    try { localStorage.setItem('kb-nightlight', b.dataset.nl); } catch (_) {}
    ov.querySelectorAll('#nightPick .seg').forEach(x => x.classList.toggle('on', x === b)); BEAM.update(); U.haptic && U.haptic(8);
  });
  ov.querySelector('#fontPick').addEventListener('change', e => { try { e.target.value ? localStorage.setItem('kb-font', e.target.value) : localStorage.removeItem('kb-font'); } catch (_) {} MOOD.testLook(); });
  // Seiten aus den Einstellungen: Zurück führt wieder in die Einstellungen (Zwischenebene)
  ov.querySelectorAll('.profilelinks a').forEach(l => l.addEventListener('click', () => { try { sessionStorage.setItem('kb-from-settings', l.getAttribute('href')); } catch (_) {} }));
  ov.querySelector('#setLang').addEventListener('click', e => {
    const b = e.target.closest('[data-lang]'); if (!b || b.dataset.lang === I18N.get()) return;
    ov.querySelectorAll('#setLang button').forEach(x => x.classList.toggle('on', x === b));
    try { sessionStorage.setItem('kb-open-settings', '1'); } catch (_) {}
    I18N.set(b.dataset.lang);
  });
  const drawLabs = async () => {
    const labs = await getLabs();
    ov.querySelector('#labList').innerHTML = labs.map(l => `<button type="button" class="item" data-lab="${l.id}"><span>${U.esc(l.name)}<br><span class="sub2">${l.mode === 'flat' ? 'Gesamtpreis ' + euro(Number(l.flat) || 0) : 'Einzelpreise'}</span></span><span class="chev">›</span></button>`).join('');
  };
  drawLabs();
  ov.querySelector('#labList').addEventListener('click', async e => { const b = e.target.closest('[data-lab]'); if (b) openLabEditor((await getLabs()).find(l => l.id === b.dataset.lab), drawLabs); });
  ov.querySelector('#labNew').addEventListener('click', () => openLabEditor(null, drawLabs));
  ov.querySelector('#resetAll').addEventListener('click', () => {
    const cf = document.createElement('div');
    cf.className = 'modalbg';
    cf.innerHTML = `<div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="raTitle">
      <h2 id="raTitle">Wirklich zurücksetzen?</h2>
      <p class="hint">Alle Fotos, dein Name und dein Profilbild werden gelöscht. Das lässt sich nicht rückgängig machen.</p>
      <div class="modalfoot"><button class="closex" id="raNo" aria-label="Abbrechen">${ART.x}</button><button class="btn danger" id="raYes">Löschen</button></div>
    </div>`;
    document.body.appendChild(cf);
    cf.querySelector('#raNo').addEventListener('click', () => cf.remove());
    cf.addEventListener('click', e => { if (e.target === cf) cf.remove(); });
    cf.querySelector('#raYes').addEventListener('click', async () => { await resetPhotosAndProfile(); cf.remove(); ov.remove(); });
  });
  ov.querySelector('#gearSet').addEventListener('click', async e => {
    const b = e.target.closest('[data-gear]'); if (!b || b.disabled) return;
    ov.querySelectorAll('#gearSet button').forEach(x => { x.disabled = true; });
    await applyGearSet(b.dataset.gear);
    ov.querySelectorAll('#gearSet button').forEach(x => { const on = x === b; x.disabled = false; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
    U.haptic && U.haptic();
    U.toast(GEAR_SETS[b.dataset.gear].label + ' im Kameraschrank');
  });
  const close = () => ov.remove();
  ov.querySelector('#setClose').addEventListener('click', close);
  ov.addEventListener('click', e => { if (e.target === ov) close(); });
}

/* Lichtwahl und simulierte Uhrzeit (früher im Menü) */
function setupLightSettings(root) {
  const hm = h => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
  const mark = () => {
    const ls = k => { try { return localStorage.getItem(k) || ''; } catch (_) { return ''; } };
    root.querySelectorAll('[data-skyt]').forEach(b => b.classList.toggle('on', b.dataset.skyt === ls('kb-skytest')));
    root.querySelectorAll('[data-skyv]').forEach(b => { const [k, v] = b.dataset.skyv.split(':'); b.classList.toggle('on', (ls('kb-sky-' + k) || 'a') === v); });
    const c = MOOD.clock(), now = new Date();
    root.querySelector('#clockRange').value = c ?? (now.getHours() + now.getMinutes() / 60);
    root.querySelector('#clockLabel').textContent = c === null ? 'Uhrzeit simulieren' : `Simuliert: ${hm(c)} Uhr`;
  };
  root.querySelector('#clockRange').addEventListener('input', e => { try { localStorage.removeItem('kb-skytest'); } catch (_) {} MOOD.setClock(parseFloat(e.target.value)); mark(); });
  root.querySelector('#clockReal').addEventListener('click', () => { MOOD.setClock(null); mark(); });
  root.querySelector('#skyTest').addEventListener('click', e => { const b = e.target.closest('[data-skyt]'); if (!b) return; try { b.dataset.skyt ? localStorage.setItem('kb-skytest', b.dataset.skyt) : localStorage.removeItem('kb-skytest'); } catch (_) {} MOOD.apply(); mark(); });
  root.querySelectorAll('#skyBlue').forEach(g => g.addEventListener('click', e => { const b = e.target.closest('[data-skyv]'); if (!b) return; const [k, v] = b.dataset.skyv.split(':'); try { localStorage.setItem('kb-sky-' + k, v); if (localStorage.getItem('kb-skytest')) localStorage.setItem('kb-skytest', k); } catch (_) {} MOOD.apply(); mark(); }));
  mark();
}

// v285: Bulk Loader (Tageslichtlader mit Kurbel und Patrone) für „selbst gespult“
const LOADER_IC = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="1.8" y="4.5" width="15" height="15.5" rx="2.5"/><circle cx="9.3" cy="12.2" r="5"/><path d="M9.3 12.2l3-3"/><circle cx="12.9" cy="8.6" r="1.1" fill="currentColor"/><rect x="17.2" y="9.5" width="5" height="7.5" rx="1.4"/><path d="M19.7 9.5V8"/></svg>';
async function openFridgeModal(entry, fromBtn) {
  const isNew = !entry;
  entry = entry || { id: U.uid(), count: 1, format: '135', boughtAt: U.today() };
  const stocks = (await DB.all('stocks')).filter(s => s.id !== 'film-unbekannt').sort((a, b) => U.stockLabel(a).localeCompare(U.stockLabel(b)));
  const current = stocks.find(s => s.id === entry.stockId);
  // v285: „Gespult“ ist ein eigener Knopf in der Formatreihe. Erst dann erscheint das Feld für die Bildzahl.
  let spoolMode = entry.format === '135' && !!entry.spooled;
  const ov = document.createElement('div');
  ov.className = 'modalbg';
  const slotHtml = async st => `<span class="frslotart">${await filmArt(st, 40, entry.format)}</span><span class="frslottxt"><b>${U.esc(U.stockLabel(st))}</b><span class="frowchips"><span>ISO ${U.esc(st.isoLabel || st.boxIso || '?')}</span><span>${SW_TYPES.includes(st.type) ? 'SW' : 'Farbe'}</span><span>${entry.format === 'bulk' ? 'Meterware' : FORMAT_LABEL[entry.format]}</span></span></span>`;
  // Kompakt ohne Überschrift: Format oben (bleibt beim Scrollen stehen), gewählter Film als schmale Zeile, Suche mit Lupe links,
  // darunter vier gleich große Felder in zwei Reihen und unten rechts der Haken
  ov.innerHTML = `
    <div class="modal frmodal" role="dialog" aria-modal="true" aria-label="${isNew ? 'Film in den Kühlschrank legen' : 'Film im Kühlschrank bearbeiten'}">
      <div class="seggroup fmtpick" id="frFmt">
        <button type="button" class="seg${entry.format === '135' && !spoolMode ? ' on' : ''}" data-f="135" aria-label="Kleinbild">${ART.fmt135}<span>135</span></button>
        <button type="button" class="seg${entry.format === '120' ? ' on' : ''}" data-f="120" aria-label="Mittelformat">${ART.fmt120}<span>120</span></button>
        <button type="button" class="seg${entry.format === 'gross' ? ' on' : ''}" data-f="gross" aria-label="Planfilm für Großformat">${ART.fmtGross}<span>Planfilm</span></button>
        <button type="button" class="seg${entry.format === 'bulk' ? ' on' : ''}" data-f="bulk" aria-label="Meterware zum Selbstspulen">${BULK.IC}<span>Meter</span></button>
        <button type="button" class="seg${spoolMode ? ' on' : ''}" data-f="spool" aria-label="Selbst gespulte Patrone">${LOADER_IC}<span>Gespult</span></button>
      </div>
      ${isNew ? `
        <div class="frslot empty" id="frSlot" aria-live="polite" hidden></div>
        <input type="search" placeholder=" " id="frQ" aria-label="Suchen" autocomplete="off">
        <div class="frlist three" id="frList">${stocks.map(s => `<button type="button" class="fropt" data-s="${s.id}" data-fmts="${(s.formats || ['135', '120']).join(' ')}${SEED_BULK[s.id] || (!s.builtin && (s.formats || ['135']).includes('135')) ? ' bulk' : ''}" data-q="${U.esc(U.stockQ(s))}">${U.esc(U.stockLabel(s))}<span class="sub2"> ISO ${U.esc(s.isoLabel || s.boxIso || '?')}</span></button>`).join('')}</div>`
      : `<div class="frslot" id="frSlot">${current ? await slotHtml(current) : '<span class="frslottxt">Film</span>'}</div>`}
      <div class="frgrid">
        <div class="fld"><span>Anzahl</span>
          <div class="stepper"><button type="button" id="frMinus" aria-label="weniger">−</button><span id="frCount">${entry.count}</span><button type="button" id="frPlus" aria-label="mehr">+</button></div>
        </div>
        <label class="fld" id="frLenFld" ${entry.format === 'bulk' ? '' : 'hidden'}><span>Länge (m)</span><input id="frLen" inputmode="decimal" value="${entry.lengthM != null ? String(entry.lengthM).replace('.', ',') : ''}"></label>
        <div class="fld frspool" id="frSpFld" ${entry.format === '135' ? '' : 'hidden'}><span>Bilder pro Rolle</span><div class="frexp" id="frExpC">${[12, 24, 36].map(n => `<button type="button" class="chip${entry.exposures === n ? ' on' : ''}" data-e="${n}">${n}</button>`).join('')}<input id="frSp" type="number" inputmode="numeric" min="1" max="99" class="chip-input" aria-label="Andere Anzahl" value="${entry.exposures && ![12, 24, 36].includes(entry.exposures) ? entry.exposures : ''}"></div></div>
        <label class="fld"><span>Preis (€)</span><input id="frPrice" inputmode="decimal" value="${entry.price != null ? String(entry.price).replace('.', ',') : ''}"></label>
        <label class="fld"><span>Gekauft am</span><input type="date" id="frBought" value="${entry.boughtAt || ''}"></label>
        <label class="fld"><span>Läuft ab</span><input type="month" id="frExp" value="${U.esc(entry.expiresAt || '')}"></label>
      </div>
      ${isNew ? '' : '<button class="btn danger small" id="frDel">Aus dem Kühlschrank nehmen</button>'}
      <div class="modalfoot">
        <button class="closex" id="frCancel" aria-label="Abbrechen">${ART.x}</button>
        <button class="okbtn" id="frSave" aria-label="${isNew ? 'In den Kühlschrank legen' : 'Speichern'}" ${isNew ? 'disabled' : ''}>${ART.check}</button>
      </div>
    </div>`;
  document.body.appendChild(ov);
  const $ = id => ov.querySelector('#' + id);
  const close = fromBtn ? growFrom(ov, fromBtn) : () => ov.remove();
  $('frCancel').addEventListener('click', close);
  ov.addEventListener('click', e => { if (e.target === ov) close(); });
  const filter = () => {
    const q = U.nq($('frQ')?.value);
    ov.querySelectorAll('.fropt').forEach(b => { b.hidden = !b.dataset.q.includes(q) || (entry.format !== 'gross' && !b.dataset.fmts.split(' ').includes(entry.format)); });
    const list = $('frList');
    if (list) U.emptyHint(list, q && ![...list.children].some(b => !b.hidden), UPS_FILM);
  };
  $('frQ')?.addEventListener('input', filter);
  // Gewählter Film fliegt aus der Liste in das Feld oben und rastet dort ein
  const fillSlot = async b => {
    const slot = $('frSlot'), st = stocks.find(x => x.id === entry.stockId);
    // Erst beim Wählen erscheint die Filmzeile (kein Platzhalter vorher)
    if (slot.hidden) { slot.hidden = false; slot.innerHTML = '<span class="frslottxt">&nbsp;</span>'; }
    const from = b.getBoundingClientRect(), to = slot.getBoundingClientRect();
    const ghost = document.createElement('div');
    ghost.className = 'frghost'; ghost.textContent = U.stockLabel(st);
    ghost.style.cssText = `left:${from.left}px;top:${from.top}px;width:${from.width}px;height:${from.height}px`;
    document.body.appendChild(ghost);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    requestAnimationFrame(() => {
      ghost.style.transform = `translate(${to.left - from.left}px, ${to.top - from.top}px)`;
      ghost.style.width = to.width + 'px'; ghost.style.height = to.height + 'px'; ghost.style.opacity = '.2';
    });
    const inner = await slotHtml(st);
    setTimeout(() => {
      ghost.remove();
      slot.classList.remove('empty', 'slotpop'); void slot.offsetWidth;
      slot.innerHTML = inner + `<span class="frslotok">${ART.check}</span>`;
      slot.classList.add('slotpop');
      U.haptic();
    }, reduce ? 0 : 320);
  };
  $('frList')?.addEventListener('click', e => {
    const b = e.target.closest('[data-s]'); if (!b) return;
    entry.stockId = b.dataset.s;
    ov.querySelectorAll('.fropt').forEach(x => x.classList.toggle('on', x === b));
    const de = stocks.find(x => x.id === entry.stockId)?.defExp;
    if (de && entry.format === '135' && !expPick()) ov.querySelectorAll('#frExpC .chip').forEach(x => x.classList.toggle('on', +x.dataset.e === de));
    $('frSave').disabled = false;
    if (entry.format === 'bulk') $('frLen').value = String(BULK.defLen(entry.stockId)).replace('.', ',');
    fillSlot(b);
  });
  $('frFmt').addEventListener('click', e => {
    const b = e.target.closest('[data-f]'); if (!b) return;
    spoolMode = b.dataset.f === 'spool';
    entry.format = spoolMode ? '135' : b.dataset.f;
    $('frLenFld').hidden = entry.format !== 'bulk';
    $('frSpFld').hidden = entry.format !== '135';
    ov.querySelectorAll('#frFmt .seg').forEach(x => x.classList.toggle('on', x === b));
    filter();
    const chosen = ov.querySelector('.fropt.on');
    if (chosen && chosen.hidden) { chosen.classList.remove('on'); entry.stockId = null; $('frSave').disabled = true; const sl = $('frSlot'); sl.className = 'frslot empty'; sl.innerHTML = ''; sl.hidden = true; }
    else { const c = ov.querySelector('#frSlot .frowchips span:last-child'); if (c) c.textContent = entry.format === 'bulk' ? 'Meterware' : FORMAT_LABEL[entry.format]; }
  });
  filter();
  const expPick = () => parseInt($('frSp').value, 10) || +(ov.querySelector('#frExpC .chip.on')?.dataset.e || 0);
  $('frExpC').addEventListener('click', e => {
    const b = e.target.closest('[data-e]'); if (!b) return;
    const on = !b.classList.contains('on');
    ov.querySelectorAll('#frExpC .chip').forEach(x => x.classList.toggle('on', on && x === b));
    $('frSp').value = '';
  });
  $('frSp').addEventListener('input', () => ov.querySelectorAll('#frExpC .chip').forEach(x => x.classList.remove('on')));
  $('frMinus').addEventListener('click', () => { entry.count = Math.max(1, (entry.count || 1) - 1); $('frCount').textContent = entry.count; });
  $('frPlus').addEventListener('click', () => { entry.count = (entry.count || 0) + 1; $('frCount').textContent = entry.count; });
  const startCount = entry.count || 0;
  $('frSave').addEventListener('click', async () => {
    const pr = parseFloat($('frPrice').value.replace(',', '.'));
    entry.price = isNaN(pr) ? null : Math.round(pr * 100) / 100;
    if (entry.format === 'bulk') { const L = parseFloat($('frLen').value.replace(',', '.')); if (!(L > 0)) { U.toast('Länge in Metern eintragen'); return; } entry.lengthM = L; entry.usedM = entry.usedM || 0; }
    else { delete entry.lengthM; }
    // v284: selbst gespulte Patronen ohne eigene Meterware (z. B. geschenkt). Bildzahl wie bei Patronen aus dem Bulk Loader.
    // v318: Bildzahl auch für gekaufte Kleinbildpatronen (z. B. alte 12er). Bei „Gespult“ Pflicht, sonst freiwillig.
    const sp = expPick();
    if (spoolMode) { if (!(sp > 0 && sp < 100)) { U.toast('Bilder pro Rolle eintragen'); return; } entry.spooled = true; entry.exposures = sp; }
    else { delete entry.spooled; if (entry.format === '135' && sp > 0 && sp < 100) entry.exposures = sp; else delete entry.exposures; }
    if (isNew) entry.bought = entry.count;
    else if (entry.count > startCount) entry.bought = (entry.bought ?? startCount) + (entry.count - startCount);
    entry.boughtAt = $('frBought').value;
    entry.expiresAt = $('frExp').value || null;
    await DB.put('fridge', entry);
    close(); U.toast(isNew ? 'Im Filmkühlschrank' : 'Gespeichert'); route();
    if (isNew || entry.count > startCount) FX.film(await DB.get('stocks', entry.stockId));
  });
  $('frDel')?.addEventListener('click', async () => { await DB.del('fridge', entry.id); close(); route(); });
}

// Labor anlegen oder bearbeiten
async function openLabEditor(lab, done) {
  const isNew = !lab;
  lab = lab ? JSON.parse(JSON.stringify(lab)) : { id: U.uid(), name: '', mode: 'detail', dev: { '135': {}, '120': {} }, scan: { '135': {}, '120': {} } };
  lab.dev = lab.dev || { '135': {}, '120': {} }; lab.scan = lab.scan || { '135': {}, '120': {} };
  const num = v => v == null || v === '' ? '' : String(v).replace('.', ',');
  const cell = (grp, fmt, kind) => { const v = lab[grp]?.[fmt]; return num(typeof v === 'object' ? v?.[kind] : v); };
  const grid = grp => `<div class="pricegrid">
      <span></span><span class="sub2">Farbe</span><span class="sub2">SW</span>
      ${[['135', 'Kleinbild'], ['120', 'Mittelformat']].map(([f, l]) => `<span>${l}</span>
        <input inputmode="decimal" data-p="${grp}.${f}.farbe" aria-label="${grp === 'dev' ? 'Entwicklung' : 'Scan'} ${l} Farbe" value="${cell(grp, f, 'farbe')}">
        <input inputmode="decimal" data-p="${grp}.${f}.sw" aria-label="${grp === 'dev' ? 'Entwicklung' : 'Scan'} ${l} Schwarzweiß" value="${cell(grp, f, 'sw')}">`).join('')}
    </div>`;
  const ov = document.createElement('div');
  ov.className = 'modalbg';
  ov.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="labTitle">
      <h2 id="labTitle">${isNew ? 'Neues Labor' : 'Labor'}</h2>
      <label class="fld"><span>Name</span><input id="labName" value="${U.esc(lab.name)}" maxlength="40"></label>
      <div class="seggroup" id="labMode">
        <button type="button" class="seg${lab.mode !== 'flat' ? ' on' : ''}" data-m="detail">Einzelpreise</button>
        <button type="button" class="seg${lab.mode === 'flat' ? ' on' : ''}" data-m="flat">Gesamtpreis</button>
      </div>
      <div id="labDetail">
        <h3 class="sub">Entwicklung (€)</h3>${grid('dev')}
        <h3 class="sub">Scan (€)</h3>${grid('scan')}
      </div>
      <div id="labFlat"><label class="fld"><span>Gesamtpreis pro Film (€)</span><input id="labFlatIn" inputmode="decimal" value="${num(lab.flat)}"></label></div>
      ${isNew ? '' : '<button class="btn danger small" id="labDel">Labor löschen</button>'}
      <div class="modalfoot"><button class="closex" id="labNo" aria-label="Abbrechen">${ART.x}</button><button class="okbtn" id="labOk" aria-label="Speichern">${ART.check}</button></div>
    </div>`;
  document.body.appendChild(ov);
  const $ = id => ov.querySelector('#' + id);
  const sync = () => { $('labDetail').hidden = lab.mode === 'flat'; $('labFlat').hidden = lab.mode !== 'flat'; $('labOk').disabled = !$('labName').value.trim(); };
  $('labMode').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; lab.mode = b.dataset.m; ov.querySelectorAll('#labMode .seg').forEach(x => x.classList.toggle('on', x === b)); sync(); });
  $('labName').addEventListener('input', sync);
  sync();
  const close = () => ov.remove();
  $('labNo').addEventListener('click', close);
  ov.addEventListener('click', e => { if (e.target === ov) close(); });
  $('labOk').addEventListener('click', async () => {
    const p = v => { const n = parseFloat(String(v).replace(',', '.')); return isNaN(n) ? null : Math.round(n * 100) / 100; };
    lab.name = $('labName').value.trim();
    ov.querySelectorAll('[data-p]').forEach(inp => { const [g, f, k] = inp.dataset.p.split('.'); lab[g][f] = typeof lab[g][f] === 'object' ? lab[g][f] : {}; lab[g][f][k] = p(inp.value); });
    lab.flat = p($('labFlatIn').value);
    const labs = await getLabs();
    const i = labs.findIndex(l => l.id === lab.id);
    if (i >= 0) labs[i] = lab; else labs.push(lab);
    await saveLabs(labs);
    close(); U.toast(isNew ? 'Labor angelegt' : 'Labor gespeichert'); done && done();
  });
  $('labDel')?.addEventListener('click', async () => { await saveLabs((await getLabs()).filter(l => l.id !== lab.id)); close(); U.toast('Labor gelöscht'); done && done(); });
}

function closeMenu() {}

boot();

/* Reset/Test: alle Bilder löschen, Verweise darauf entfernen, Name und Profilbild zurücksetzen */
async function resetPhotosAndProfile() {
  const imgs = await DB.all('images');
  const ids = new Set(imgs.map(i => i.id));
  for (const i of imgs) { U.forgetImg(i.id); await DB.del('images', i.id); }
  const strip = o => {
    let changed = false;
    for (const k of Object.keys(o)) {
      const v = o[k];
      if (typeof v === 'string' && ids.has(v)) { delete o[k]; changed = true; }
      else if (v && typeof v === 'object') changed = strip(v) || changed;
    }
    return changed;
  };
  for (const st of ['frames', 'rolls', 'cameras', 'lenses', 'stocks', 'fridge']) {
    for (const r of await DB.all(st)) if (strip(r)) await DB.put(st, r);
  }
  for (const d of await allDiaries()) { d.photos = (d.photos || []).filter(p => !ids.has(p.imgId)); await DB.put('meta', d); }
  const ideas = await getIdeas(); if (ideas.length) { ideas.forEach(i => { i.imgIds = (i.imgIds || []).filter(x => !ids.has(x)); }); await saveIdeas(ideas); }
  await DB.del('meta', 'profile');
  PROFILE = null;
  U.toast('Zurückgesetzt');
  location.hash = '#/';
  route();
}

/* Fotozähler: gezählt werden Bilder mit Aufnahmetag (beim ersten Eintrag automatisch oder oben in der Bildansicht gesetzt) */
/* Gemachte Fotos: je Rolle zählen alle Bilder bis zum zuletzt notierten, auch unnotierte davor, denn sie müssen belichtet worden sein.
   Mit Bonusbild kommt es dazu (es liegt vor Bild 1). Ein Bild ohne eigenes Datum bekommt den Aufnahmetag des nächsten datierten Bildes
   der Rolle (spätestens dann war es gemacht), sonst des vorigen, sonst den Einlegetag der Rolle. */
function shotList(allFrames, rolls) {
  const byRoll = new Map();
  for (const f of allFrames) { if (!byRoll.has(f.rollId)) byRoll.set(f.rollId, []); byRoll.get(f.rollId).push(f); }
  const out = [];
  for (const [rid, fs] of byRoll) {
    const roll = rolls.get(rid);
    const reg = fs.filter(f => !f.bonus).sort((a, b) => a.index - b.index);
    const bonus = fs.find(f => f.bonus);
    const used = f => f && !contentEmpty(frameContent(f));
    let last = -1;
    reg.forEach((f, i) => { if (used(f)) last = i; });
    const seq = [...((bonus && (roll?.bonus || used(bonus)) && (last >= 0 || used(bonus))) ? [bonus] : []), ...reg.slice(0, last + 1)];
    seq.forEach((f, i) => {
      const next = seq.slice(i).find(x => x.date), prev = [...seq.slice(0, i)].reverse().find(x => x.date);
      // Archivierte Rollen: eigenes Datum, sonst gleichmäßig über den angegebenen Zeitraum verteilt
      const spread = () => {
        if (roll.shotFrom) { const a = Date.parse(roll.shotFrom), b = Date.parse(roll.shotTo || roll.shotFrom); return new Date(a + (b - a) * (seq.length > 1 ? i / (seq.length - 1) : 0)).toISOString().slice(0, 10); }
        return roll.shotMonth ? roll.shotMonth + '-15' : null;
      };
      const date = roll?.archived ? (f.date || spread()) : ((next || prev)?.date || roll?.loadedAt);
      if (date) out.push({ rollId: rid, date, implied: !f.date });
    });
  }
  return out;
}

/* ---------- Analytics: Lieblingsfilm, Ranking der Filme, Fotos und Geld ---------- */
// Spruch zum Lieblingsfilm (Texte von Rebecca)
function filmQuip(st) {
  if (!st) return '';
  const id = st.id || '', mk = (st.maker || '').toLowerCase(), nm = (st.name || '').toLowerCase();
  // Infrarot zuerst (Typ ir oder Name), egal von welchem Hersteller
  if (st.type === 'ir' || /infra|aerochrome|\bir\s?\d/.test(nm)) return 'Harkonnen Enjoyer 2000.';
  if (id.startsWith('kodak-gold') || (mk === 'kodak' && nm.startsWith('gold'))) return 'Der Klassiker. Gut und günstig. So wie du.';
  if (id === 'agfa-color400' || (mk.startsWith('agfa') && nm.startsWith('color'))) return 'Du magst wohl keine Farben, huh?';
  if (nm.includes('portra')) return 'Du bist reich oder warst reich. Jedenfalls hattest du mal Geld.';
  if (mk.startsWith('lomo') || (st.id || '').startsWith('lomo-')) return 'Du willst keine Fotos machen. Du machst Kunst. Cool.';
  if (mk === 'cinestill') return 'Halation Enjoyer 3000. Das bist du.';
  if (mk === 'foma' || nm.includes('fomapan')) return 'Die Qualität des Bildes ist dir egal. Hauptsache billig.';
  if (mk === 'harman' && st.type !== 'sw') return 'Okay? Du willst wirklich eigenständig die Filmindustrie am Leben halten.';
  if (mk === 'ilford') return 'Ich weiß nichts über Ilford, deswegen fällt mir kein sassy Satz ein. Sorry.';
  return '';
}
// Rollen je Film, meistbenutzter zuerst; bei Gleichstand der zuletzt eingelegte
async function filmRanking() {
  const rolls = (await DB.all('rolls')).filter(r => r.stockId && r.stockId !== 'film-unbekannt');
  const stocks = await stocksMap();
  const m = new Map();
  for (const r of rolls) {
    const e = m.get(r.stockId) || { st: stocks.get(r.stockId), n: 0, last: '' };
    e.n++; const d = r.loadedAt || r.createdAt || ''; if (d > e.last) e.last = d;
    m.set(r.stockId, e);
  }
  return [...m.values()].filter(e => e.st).sort((a, b) => b.n - a.n || b.last.localeCompare(a.last));
}
const ANALYTICS_IC = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M5 20V11M10 20V5M15 20v-7M20 20V8"/></svg>';
async function analyticsTileHtml() {
  const top = (await filmRanking())[0];
  return `<a class="tile photostile analyticstile" href="#/analytics">
      <span class="fridgeicon">${ANALYTICS_IC}</span>
      <div><h2>Auswertung</h2><span class="sub2">${top ? `Dein Lieblingsfilm: ${U.esc(U.stockLabel(top.st))}` : 'Filme, Fotos und Geld'}</span></div>
      <span class="chev">›</span>
    </a>`;
}
async function spendFoldHtml() {
  const allEntries = await DB.all('fridge');
  const [stocks, rolls] = [await stocksMap(), await DB.all('rolls')];
  const cleared = (await DB.get('meta', 'spendReset'))?.cleared || {};
  const tx = transactions(allEntries, rolls, stocks, await allGearTx())
    .map(t => ({ ...t, amount: Math.round((t.amount - (cleared[t.key] || 0)) * 100) / 100 }))
    .filter(t => t.amount > 0.004);
  const spend = spending(tx);
  // Kosten pro Bild: Film, Entwicklung und Scan geteilt durch alle Bilder mit Scan bzw. durch die mit +4 oder besser
  const allFr = await DB.all('frames');
  const pics = allFr.filter(f => f.imgId).length, good = allFr.filter(f => f.imgId && f.rate >= 4).length;
  const filmCost = spend.film + spend.dev + spend.scan;
  const perPic = pics ? `<div class="spendsplit">
        <div><span class="sub2">pro Bild</span><b>${euro(filmCost / pics)}</b><span class="sub2">${pics} Bilder</span></div>
        <div><span class="sub2">pro gutem Bild ${infoBtn('Film, Entwicklung und Scan geteilt durch die Bilder mit +4 oder besser. Ausrüstung und eigene Ausgaben zählen nicht mit.')}</span><b>${good ? euro(filmCost / good) : '–'}</b><span class="sub2">${good} mit +4 oder +5</span></div>
      </div>` : '';
  return `
    <section class="spend fold${foldOpen('spend') ? ' open' : ''}" data-fold="spend">
      <div class="fridgetop foldhead">
        <span class="fridgeicon spendicon">€</span>
        <div><h2>Geld</h2><span class="sub2">diesen Monat ${euro(spend.month)}</span></div>
        <span class="foldchev" aria-hidden="true"></span>
      </div>
      <div class="foldbody">
      <p class="spendtext">Du hast diesen Monat schon <b>${euro(spend.month)}</b> für Film${spend.gear || spend.own ? ' und Ausrüstung' : ''} ausgegeben. Insgesamt hast du schon <b>${euro(spend.total)}</b> in das bodenlose Loch geworfen.</p>
      <div class="spendsplit spendmain">
        <div><span class="sub2">Diesen Monat</span><b>${euro(spend.month)}</b><span class="sub2">${I18N.t(MONTHS[new Date().getMonth()])}</span></div>
        <div><span class="sub2">Gesamt</span><b>${euro(spend.total)}</b><span class="sub2">im bodenlosen Loch</span></div>
      </div>
      <details class="txhist spendsplitd"><summary><span>Aufteilung</span></summary>
      <div class="spendsplit four">
        <div><span class="sub2">Filme</span><b>${euro(spend.film)}</b></div>
        <div><span class="sub2">Entwicklung</span><b>${euro(spend.dev)}</b></div>
        <div><span class="sub2">Scans</span><b>${euro(spend.scan)}</b></div>
        <div><span class="sub2">Ausrüstung</span><b>${euro(spend.gear)}</b></div>
        ${Object.entries(spend.cats).sort((a, b) => b[1] - a[1]).map(([c, v]) => `<div><span class="sub2">${U.esc(c)}</span><b>${euro(v)}</b></div>`).join('')}
      </div>
      ${perPic}
      </details>
      <details class="txhist spendhist"><summary><span>Verlauf</span><button type="button" class="roundic expadd" id="expAdd" aria-label="Ausgabe hinzufügen">+</button></summary>${historyHtml(tx)}
        ${tx.length ? '<button class="btn danger small" id="spendReset">Ausgaben zurücksetzen</button>' : ''}</details>
      </div>
    </section>`;
}
function setupSpend(root) {
  const redraw = () => { const y = window.scrollY; route().then(() => window.scrollTo(0, y)); };
  root.querySelector('#expAdd')?.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); openExpenseEditor(null, redraw); });
  root.querySelectorAll('[data-exp]').forEach(b => b.addEventListener('click', async () => { const it = (await ownExpenses()).find(e => e.id === b.dataset.exp); if (it) openExpenseEditor(it, redraw); }));
  root.querySelector('#spendReset')?.addEventListener('click', () => {
    const ov = document.createElement('div');
    ov.className = 'modalbg';
    ov.innerHTML = `<div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="rsTitle">
      <h2 id="rsTitle">Ausgaben zurücksetzen?</h2>
      <p class="hint">Das bodenlose Loch und dieser Monat stehen danach auf 0 €. Filme, Rollen und Fotos bleiben erhalten. Was du danach kaufst oder entwickeln lässt, zählt wieder.</p>
      <div class="modalfoot"><button class="closex" id="rsNo" aria-label="Abbrechen">${ART.x}</button><button class="btn danger" id="rsYes">Zurücksetzen</button></div>
    </div>`;
    document.body.appendChild(ov);
    ov.querySelector('#rsNo').addEventListener('click', () => ov.remove());
    ov.addEventListener('click', e => { if (e.target === ov) ov.remove(); });
    ov.querySelector('#rsYes').addEventListener('click', async () => {
      const all = transactions(await DB.all('fridge'), await DB.all('rolls'), await stocksMap(), await allGearTx());
      const map = {};
      all.forEach(t => { map[t.key] = (map[t.key] || 0) + t.amount; });
      await DB.put('meta', { id: 'spendReset', at: new Date().toISOString(), cleared: map });
      ov.remove(); U.toast('Ausgaben zurückgesetzt'); route();
    });
  });
}
async function viewAnalytics() {
  setHeader('Auswertung');
  const rank = await filmRanking();
  const top = rank[0], max = top ? top.n : 1;
  const rows = await Promise.all(rank.slice(0, 10).map(async (e, i) => `
    <div class="rankrow${i === 0 ? ' first' : ''}"><span class="rankno">${i + 1}</span><span class="rankart">${await filmArt(e.st, 40)}</span>
      <span class="rankmain"><span class="rankname">${U.esc(U.stockLabel(e.st))}</span><span class="rankbar"><i style="width:${Math.max(6, Math.round(e.n / max * 100))}%"></i></span></span>
      <span class="rankn">${e.n} ${e.n === 1 ? 'Rolle' : 'Rollen'}</span></div>`));
  const quip = filmQuip(top?.st);
  view.innerHTML = `
    <section class="favfilm">
      ${top ? `<span class="favart">${await filmArt(top.st, 96)}</span>
        <p class="favline">Dein Lieblingsfilm ist <b>${U.esc(U.stockLabel(top.st))}</b>.</p>
        ${quip ? `<p class="favquip">${U.esc(quip)}</p>` : ''}`
      : '<p class="favline">Noch kein Lieblingsfilm. Leg deinen ersten Film ein.</p>'}
    </section>
    <section class="anfold rankfold fold${foldOpen('rank', true) ? ' open' : ''}" data-fold="rank">
      <div class="fridgetop foldhead">
        <span class="fridgeicon">${ART.filmIc}</span>
        <div><h2>Deine Filme</h2><span class="sub2">${rank.length} ${rank.length === 1 ? 'Film' : 'Filme'}</span></div>
        <span class="foldchev" aria-hidden="true"></span>
      </div>
      <div class="foldbody">
      ${rows.length ? rows.join('') : '<p class="hint">Noch keine Rollen.</p>'}
      ${rank.length > 10 ? `<p class="hint">und ${rank.length - 10} weitere</p>` : ''}
      </div>
    </section>
    ${await spendFoldHtml()}
    ${await filmRateFoldHtml()}
    ${await exposureFoldHtml()}
    ${await shotsFoldHtml()}
    ${await rateFoldHtml()}
    ${await rollTimeFoldHtml()}
    ${await labFoldHtml()}`;
  setupFolds(view);
  setupSpend(view);
}

async function shotsFoldHtml() {
  const rolls = new Map((await DB.all('rolls')).map(r => [r.id, r]));
  const frames = shotList(await DB.all('frames'), rolls);
  const stocks = await stocksMap();
  const now = new Date(), ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`, y = String(now.getFullYear());
  const day = f => String(f.date).slice(0, 10);
  const month = frames.filter(f => day(f).startsWith(ym)).length, year = frames.filter(f => day(f).startsWith(y)).length;
  const word = n => n === 1 ? 'Foto' : 'Fotos';
  // Verlauf: Monate, darin Tage mit Anzahl und Rollen
  const byDay = new Map();
  for (const f of frames) { const d = day(f); if (!byDay.has(d)) byDay.set(d, []); byDay.get(d).push(f); }
  const days = [...byDay.keys()].sort().reverse();
  const months = new Map();
  for (const d of days) { const k = d.slice(0, 7); if (!months.has(k)) months.set(k, []); months.get(k).push(d); }
  const hist = days.length ? [...months].map(([k, ds]) => {
    const [yy, mm] = k.split('-');
    const total = ds.reduce((n, d) => n + byDay.get(d).length, 0);
    return `<div class="txmonth"><div class="txhead"><b>${I18N.t(MONTHS[Number(mm) - 1])} ${yy}</b><span>${total} ${word(total)}</span></div>
      ${ds.map(d => { const fs = byDay.get(d); const names = [...new Set(fs.map(f => { const r = rolls.get(f.rollId); return r?.title || U.stockLabel(stocks.get(r?.stockId)); }).filter(Boolean))];
        return `<div class="txrow"><span>${U.fmtDate(d)}<span class="sub2">${U.esc(names.join(', '))}</span></span><span>${fs.length} ${word(fs.length)}</span></div>`; }).join('')}
    </div>`;
  }).join('') : '<p class="hint">Noch keine Fotos notiert.</p>';
  return `
    <section class="shots fold${foldOpen('shots') ? ' open' : ''}" data-fold="shots">
      <div class="fridgetop foldhead">
        <span class="fridgeicon">${ART.camIc}</span>
        <div><h2>Fotos gemacht</h2><span class="sub2">diesen Monat ${month} ${word(month)}</span></div>
        <span class="foldchev" aria-hidden="true"></span>
      </div>
      <div class="foldbody">
        <p class="spendtext">Du hast diesen Monat schon <b>${month} ${word(month)}</b> gemacht. Insgesamt sind es <b>${frames.length} ${word(frames.length)}</b>.</p>
        <div class="spendsplit three whenlinks">
          <a href="#/wannwo/monat"><span class="sub2">Diesen Monat</span><b>${month}</b><span class="whengo">Wann und wo ›</span></a>
          <a href="#/wannwo/jahr"><span class="sub2">Dieses Jahr</span><b>${year}</b><span class="whengo">Wann und wo ›</span></a>
          <a href="#/wannwo/gesamt"><span class="sub2">Insgesamt</span><b>${frames.length}</b><span class="whengo">Wann und wo ›</span></a>
        </div>
        <details class="txhist"><summary>Verlauf</summary>${hist}</details>
      </div>
    </section>`;
}

/* ---------- Analytics: Wann und wo, Filme in der Kamera ---------- */
// Rechenwege stehen nicht im Text. Ein kleines Infosymbol zeigt sie erst nach einem Tipp.
const INFO_IC = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><path d="M12 7.6h.01" stroke-width="2.6"/></svg>';
const infoBtn = text => `<button type="button" class="infobtn" aria-label="So wird gerechnet" aria-expanded="false">${INFO_IC}</button><span class="infotext" hidden>${text}</span>`;
document.addEventListener('click', e => {
  const b = e.target.closest('.infobtn'); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const t = b.nextElementSibling; if (!t || !t.classList.contains('infotext')) return;
  t.hidden = !t.hidden; b.setAttribute('aria-expanded', String(!t.hidden));
}, true);
function distKm(la1, lo1, la2, lo2) {
  const r = Math.PI / 180, dLa = (la2 - la1) * r, dLo = (lo2 - lo1) * r;
  const a = Math.sin(dLa / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin(dLo / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
}
const median = xs => { if (!xs.length) return null; const a = [...xs].sort((x, y) => x - y), m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
const quant = (xs, q) => { if (!xs.length) return null; const a = [...xs].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(q * a.length))]; };
const fmtKm = k => k == null ? '–' : k < 1 ? `${Math.round(k * 1000)} m` : k < 10 ? `${k.toFixed(1).replace('.', ',')} km` : `${Math.round(k).toLocaleString('de-DE')} km`;
const fmtNum = (v, d = 1) => v == null || !isFinite(v) ? '–' : (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('de-DE');
// Bilder mit echter Uhrzeit (ein von Hand gesetzter Tag ohne Zeit steht intern auf 12:00 und zählt nicht)
const hasTime = f => { const s = String(f.date || ''); return s.length > 10 && !/T12:00$/.test(s); };
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
function anFold(key, cls, icon, title, sub, body) {
  return `<section class="anfold ${cls} fold${foldOpen(key) ? ' open' : ''}" data-fold="${key}">
    <div class="fridgetop foldhead"><span class="fridgeicon">${icon}</span><div><h2>${title}</h2><span class="sub2">${sub}</span></div><span class="foldchev" aria-hidden="true"></span></div>
    <div class="foldbody">${body}</div></section>`;
}
function barList(entries, unit = '') {
  const max = Math.max(1, ...entries.map(e => e[1]));
  return entries.map(([k, n, sub, shown]) => `<div class="anrow"><span class="anname">${U.esc(k)}${sub ? `<span class="sub2">${U.esc(sub)}</span>` : ''}</span><span class="anbar"><i style="width:${Math.max(4, Math.round(n / max * 100))}%"></i></span><span class="ann">${shown ?? n}${unit}</span></div>`).join('');
}

// Zeitraum aus „Fotos gemacht“: Monat, Jahr oder gesamt. Bilder ohne Datum zählen nur in der Gesamtansicht.
function whenScope(scope) {
  const now = new Date(), y = String(now.getFullYear()), ym = `${y}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  if (scope === 'monat') return { key: 'monat', label: `${I18N.t(MONTHS[now.getMonth()])} ${y}`, test: f => String(f.date || '').startsWith(ym) };
  if (scope === 'jahr') return { key: 'jahr', label: y, test: f => String(f.date || '').startsWith(y) };
  return { key: 'gesamt', label: 'Insgesamt', test: () => true };
}

async function viewWhenWhere(scope) {
  const sc = whenScope(scope);
  setHeader('Wann und wo');
  const frames = (await DB.all('frames')).filter(sc.test);
  const home = await DB.get('meta', 'home');
  const { body, sub } = whenWhereBody(frames, home);
  view.innerHTML = `
    <div class="whenscope">${[['monat', 'Monat'], ['jahr', 'Jahr'], ['gesamt', 'Gesamt']].map(([k, t]) => `<a class="chip${k === sc.key ? ' on' : ''}" href="#/wannwo/${k}" ${k === sc.key ? 'aria-current="page"' : ''}>${t}</a>`).join('')}</div>
    <section class="card whencard">
      <h2 class="whentitle">${U.esc(sc.label)}</h2>
      <p class="sub2">${sub}</p>
      ${body}
    </section>`;
  view.querySelectorAll('.whenscope a').forEach(a => a.addEventListener('click', e => { e.preventDefault(); location.replace(a.getAttribute('href')); }));
  // Zuhause selbst festlegen (Liste, Karte oder Standort); ohne Festlegung gilt das Gebiet mit den meisten Fotos
  view.querySelector('#homeSet')?.addEventListener('click', () => openPlaceChooser(async p => {
    if (p.lat == null) { U.toast('Dieser Ort hat keine Koordinaten'); return; }
    await DB.put('meta', { id: 'home', name: p.name || 'Zuhause', lat: +p.lat, lng: +p.lng, cc: p.cc || null });
    U.toast('Zuhause festgelegt'); U.haptic && U.haptic([12, 40, 12]); viewWhenWhere(scope);
  }));
  view.querySelector('#homeClr')?.addEventListener('click', async () => { await DB.del('meta', 'home'); U.toast('Zuhause wird wieder aus den Fotos bestimmt'); viewWhenWhere(scope); });
}

function whenWhereBody(frames, home = null) {
  const timed = frames.filter(hasTime);
  const located = frames.filter(f => f.placeLat != null && f.placeLng != null);
  if (!timed.length && !located.length) return { sub: 'noch keine Zeiten oder Orte', body: '<p class="hint">In diesem Zeitraum hat noch kein Bild eine Uhrzeit oder einen Ort. Beides kommt über das Uhr- und das Standortsymbol in der Bildansicht oder aus Handyfotos.</p>' };
  let body = '';
  // Uhrzeit: Verteilung über den Tag, häufigste Stunde, Wochentag
  if (timed.length) {
    const hours = Array(24).fill(0), wds = Array(7).fill(0);
    timed.forEach(f => { const d = new Date(f.date); hours[d.getHours()]++; wds[d.getDay()]++; });
    const hMax = Math.max(...hours), topH = hours.indexOf(hMax), wMax = Math.max(...wds), topW = wds.indexOf(wMax);
    body += `<h3 class="anh">Uhrzeit</h3>
      <p class="spendtext">Am meisten fotografierst du zwischen <b>${topH} und ${topH + 1} Uhr</b> (${hMax} von ${timed.length}), am liebsten <b>${['sonntags', 'montags', 'dienstags', 'mittwochs', 'donnerstags', 'freitags', 'samstags'][topW]}</b>.</p>
      <div class="hourbars" role="img" aria-label="Fotos je Stunde">${hours.map((n, h) => `<span class="hb${h === topH ? ' top' : ''}" style="--v:${hMax ? n / hMax : 0}" title="${h} Uhr: ${n}"><i></i>${h % 6 === 0 ? `<em>${h}</em>` : ''}</span>`).join('')}</div>
      <div class="wdrow">${wds.map((n, i) => ({ n, i })).slice(1).concat({ n: wds[0], i: 0 }).map(({ n, i }) => `<span class="wd${i === topW ? ' top' : ''}"><b>${n}</b>${WD[i]}</span>`).join('')}</div>`;
    // Licht: Sonnenstand am Ort zur Aufnahmezeit
    const lit = timed.filter(f => f.placeLat != null && typeof SKY !== 'undefined');
    if (lit.length) {
      const ph = { 'Tag': 0, 'goldene Stunde': 0, 'blaue Stunde': 0, 'Nacht': 0 };
      lit.forEach(f => { const a = SKY.sun(new Date(f.date), +f.placeLat, +f.placeLng).alt; ph[a < -6 ? 'Nacht' : a < -4 ? 'blaue Stunde' : a < 6 ? 'goldene Stunde' : 'Tag']++; });
      body += `<h3 class="anh">Licht</h3>${barList(Object.entries(ph).filter(e => e[1]).map(([k, n]) => [k, n, `${Math.round(n / lit.length * 100)} %`]))}`;
    }
  }
  // Orte: genaue Orte (auf rund 100 m zusammengefasst), Zuhause, Radius, Ausland, Rate
  if (located.length) {
    const byCell = new Map();
    located.forEach(f => { const k = `${(+f.placeLat).toFixed(3)},${(+f.placeLng).toFixed(3)}`; if (!byCell.has(k)) byCell.set(k, []); byCell.get(k).push(f); });
    const mostName = fs => { const c = new Map(); fs.forEach(f => f.place && c.set(f.place, (c.get(f.place) || 0) + 1)); return [...c].sort((a, b) => b[1] - a[1])[0]?.[0] || `${(+fs[0].placeLat).toFixed(4)}, ${(+fs[0].placeLng).toFixed(4)}`; };
    // Orte mit gleichem Namen zusammenführen
    const byName = new Map();
    [...byCell.values()].forEach(fs => { const n = mostName(fs); byName.set(n, (byName.get(n) || []).concat(fs)); });
    const topPlaces = [...byName].sort((a, b) => b[1].length - a[1].length).slice(0, 8).map(([n, fs]) => [n, fs.length]);
    // Zuhause: das Gebiet (rund 1 km) mit den meisten Fotos
    const km1 = new Map();
    located.forEach(f => { const k = `${(+f.placeLat).toFixed(2)},${(+f.placeLng).toFixed(2)}`; if (!km1.has(k)) km1.set(k, []); km1.get(k).push(f); });
    const homeFs = [...km1.values()].sort((a, b) => b.length - a.length)[0];
    const own = home && home.lat != null;
    const hLa = own ? +home.lat : homeFs.reduce((a, f) => a + +f.placeLat, 0) / homeFs.length, hLo = own ? +home.lng : homeFs.reduce((a, f) => a + +f.placeLng, 0) / homeFs.length;
    const homeName = own ? home.name : mostName(homeFs);
    const ccCount = new Map(); homeFs.forEach(f => f.placeCC && ccCount.set(f.placeCC, (ccCount.get(f.placeCC) || 0) + 1));
    const homeCC = own && home.cc ? home.cc : [...ccCount].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    const dist = located.map(f => ({ f, d: distKm(hLa, hLo, +f.placeLat, +f.placeLng) }));
    const ds = dist.map(x => x.d);
    const cat = x => (homeCC && x.f.placeCC && x.f.placeCC !== homeCC) ? 'Ausland' : x.d <= 3 ? 'Zuhause' : x.d <= 50 ? 'Umgebung' : 'Unterwegs';
    const cats = { Zuhause: [], Umgebung: [], Unterwegs: [], Ausland: [] };
    dist.forEach(x => cats[cat(x)].push(x.f));
    const far = dist.reduce((a, b) => b.d > a.d ? b : a);
    const rate = fs => { const days = new Set(fs.filter(f => f.date).map(f => String(f.date).slice(0, 10))); return days.size ? fs.filter(f => f.date).length / days.size : null; };
    const catDesc = { Zuhause: 'bis 3 km', Umgebung: '3 bis 50 km', Unterwegs: 'über 50 km', Ausland: homeCC ? 'anderes Land' : '' };
    body += `<h3 class="anh">Orte</h3>${barList(topPlaces)}
      <h3 class="anh">Radius</h3>
      <div class="homerow"><span class="sub2">Zuhause${own ? '' : ' (aus deinen Fotos)'}</span><b>${U.esc(homeName)}</b><button type="button" class="placepin homeset" id="homeSet" aria-label="Zuhause festlegen">${PIN_IC}</button>${own ? `<button type="button" class="placepin homeclr" id="homeClr" aria-label="Festlegung aufheben">${ART.x}</button>` : ''}</div>
      <p class="spendtext">Die Hälfte deiner Fotos entsteht im Umkreis von <b>${fmtKm(median(ds))}</b>, neun von zehn innerhalb von <b>${fmtKm(quant(ds, 0.9))}</b>. Am weitesten weg: <b>${U.esc(far.f.place || 'ohne Namen')}</b>, ${fmtKm(far.d)}.${infoBtn('Als Zuhause gilt der Ort, den du mit der Ortsnadel festlegst. Ohne Festlegung ist es das Gebiet von rund einem Kilometer, in dem die meisten deiner Fotos mit Ort entstanden sind. Umkreis und Entfernungen misst die App von dort aus.')}</p>
      <div class="spendsplit four">${Object.entries(cats).filter(([k, fs]) => fs.length || k !== 'Ausland').map(([k, fs]) => `<div><span class="sub2">${k}${catDesc[k] ? ` · ${catDesc[k]}` : ''}</span><b>${fs.length}</b><span class="sub2">${Math.round(fs.length / located.length * 100)} %</span></div>`).join('')}</div>`;
  }
  const sub = [timed.length ? `${timed.length} mit Uhrzeit` : '', located.length ? `${located.length} mit Ort` : ''].filter(Boolean).join(' · ');
  return { body, sub };
}

/* ---------- v186: nützliche Analytics, knapp als Zeilen und Kacheln ---------- */
const AN_FILM_IC = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 8h16M4 16h16M8 4v4M12 4v4M16 4v4M8 16v4M12 16v4M16 16v4"/></svg>';
const AN_AP_IC = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5 15 12M20.5 12l-8.5 3M12 20.5 9 12M3.5 12l8.5-3"/></svg>';
const AN_LAB_IC = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6M10 3v6l-5 10a1.6 1.6 0 0 0 1.4 2.3h11.2A1.6 1.6 0 0 0 19 19l-5-10V3"/><path d="M7.5 15h9"/></svg>';
const num1 = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isNaN(n) ? null : n; };
const fmtRateAvg = v => (v > 0 ? '+' : '') + fmtNum(v, 1).replace('-', '−');
// Belichtungszeit in Sekunden: „1/125“, „2 s“, „2“; B, T, X zählen nicht
const anShutterSec = v => { const t = String(v || '').trim(); let m = t.match(/^1\/(\d+(?:[.,]\d+)?)$/); if (m) return 1 / num1(m[1]); m = t.match(/^(\d+(?:[.,]\d+)?)\s*s?$/); return m ? num1(m[1]) : null; };
// Film nach Bewertung: Schnitt der bewerteten Fotos je Film, ab 3 bewerteten Fotos
async function filmRateFoldHtml() {
  const frames = (await DB.all('frames')).filter(f => f.rate != null);
  const rolls = new Map((await DB.all('rolls')).map(r => [r.id, r])), stocks = await stocksMap();
  const m = new Map();
  frames.forEach(f => { const st = rolls.get(f.rollId)?.stockId; if (!st) return; const e = m.get(st) || []; e.push(f.rate); m.set(st, e); });
  const rows = [...m].filter(([, r]) => r.length >= 3).map(([id, r]) => ({ st: stocks.get(id), avg: r.reduce((a, b) => a + b, 0) / r.length, n: r.length })).filter(x => x.st).sort((a, b) => b.avg - a.avg);
  if (!rows.length) return anFold('filmrate', 'filmratefold', AN_FILM_IC, 'Film nach Bewertung', 'ab 3 bewerteten Fotos je Film', '<p class="hint">Noch kein Film mit mindestens drei bewerteten Fotos.</p>');
  return anFold('filmrate', 'filmratefold', AN_FILM_IC, 'Film nach Bewertung', `am besten: ${U.esc(U.stockLabel(rows[0].st))}`,
    barList(rows.slice(0, 10).map(x => [U.stockLabel(x.st), x.avg + 5.01, `${x.n} bewertet`, fmtRateAvg(x.avg)])));
}
// Blende und Zeit: häufigste Werte mit Schnitt der Bewertung, Anteil Offenblende, Verwacklungsgefahr
async function exposureFoldHtml() {
  const frames = (await DB.all('frames')).filter(f => f.aperture || f.shutter);
  if (!frames.length) return anFold('exposure', 'exposurefold', AN_AP_IC, 'Blende und Zeit', 'noch nichts eingetragen', '<p class="hint">Noch keine Blende oder Zeit eingetragen.</p>');
  const lenses = new Map((await DB.all('lenses')).map(l => [l.id, l]));
  const count = key => { const c = new Map(); frames.forEach(f => { const v = String(f[key] || '').trim(); if (!v || /^(auto|B|T|X)$/i.test(v)) return; const e = c.get(v) || { n: 0, r: [] }; e.n++; if (f.rate != null) e.r.push(f.rate); c.set(v, e); }); return [...c].sort((a, b) => b[1].n - a[1].n).slice(0, 8); };
  const row = (label, e) => [label, e.n, e.r.length ? `Schnitt ${fmtRateAvg(e.r.reduce((a, b) => a + b, 0) / e.r.length)}` : ''];
  const aps = count('aperture').map(([v, e]) => row('f/' + v.replace(/^f\//, '').replace('.', ','), e));
  const shs = count('shutter').map(([v, e]) => row(/^\d+$/.test(v) ? v + ' s' : v, e));
  // Offenblende: Blende gleich der Lichtstärke des Objektivs
  const withLens = frames.filter(f => f.aperture && num1(lenses.get(f.lensId)?.maxAp));
  const open = withLens.filter(f => Math.abs(num1(f.aperture) - num1(lenses.get(f.lensId).maxAp)) < 0.06).length;
  // Verwacklungsgefahr: Zeit länger als 1/Brennweite (bei Zooms das lange Ende), Faustregel für Kleinbild aus der Hand
  const withFocal = frames.filter(f => anShutterSec(f.shutter) && lenses.get(f.lensId)?.focal);
  const shaky = withFocal.filter(f => { const fl = Math.max(...String(lenses.get(f.lensId).focal).split(/[^\d.,]+/).map(num1).filter(Boolean)); return fl > 0 && anShutterSec(f.shutter) > 1 / fl; }).length;
  const tiles = `<div class="spendsplit">
      <div><span class="sub2">Offenblende</span><b>${withLens.length ? Math.round(open / withLens.length * 100) + ' %' : '–'}</b><span class="sub2">${open} von ${withLens.length}</span></div>
      <div><span class="sub2">Verwacklungsgefahr ${infoBtn('Belichtungszeit länger als 1 durch Brennweite, also z. B. länger als 1/50 s bei 50 mm. Faustregel für Kleinbild aus der Hand, ein Stativ kennt die App nicht.')}</span><b>${withFocal.length ? Math.round(shaky / withFocal.length * 100) + ' %' : '–'}</b><span class="sub2">${shaky} von ${withFocal.length}</span></div>
    </div>`;
  return anFold('exposure', 'exposurefold', AN_AP_IC, 'Blende und Zeit', aps[0] ? `meist ${aps[0][0]}${shs[0] ? ', ' + shs[0][0] : ''}` : `${frames.length} Bilder`,
    tiles + (aps.length ? `<h3 class="anh">Blende</h3>${barList(aps)}` : '') + (shs.length ? `<h3 class="anh">Zeit</h3>${barList(shs)}` : ''));
}
// Labore im Vergleich: Rollen, Preis je Rolle, Tage bis zum Abholen, Schnitt der Bewertung
async function labFoldHtml() {
  const rolls = (await DB.all('rolls')).filter(r => r.dev?.mode === 'labor' && (r.status || 'entwurf') !== 'entwurf');
  if (!rolls.length) return anFold('labs', 'labfold', AN_LAB_IC, 'Labore', 'noch keine Rolle im Labor', '<p class="hint">Sobald eine Rolle im Labor war, steht hier der Vergleich.</p>');
  const frames = await DB.all('frames');
  const m = new Map();
  rolls.forEach(r => { const k = r.dev.lab || 'Labor'; const e = m.get(k) || { n: 0, cost: [], days: [], rate: [] }; e.n++;
    const c = (Number(r.dev.cost) || 0) + (Number(r.dev.scanCost) || 0); if (c) e.cost.push(c);
    if (r.dev.sentAt && r.dev.backAt) { const d = Math.round((new Date(r.dev.backAt) - new Date(r.dev.sentAt)) / 864e5); if (d >= 0) e.days.push(d); }
    frames.filter(f => f.rollId === r.id && f.rate != null).forEach(f => e.rate.push(f.rate)); m.set(k, e); });
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  const rows = [...m].sort((a, b) => b[1].n - a[1].n).map(([k, e]) => `<div class="txrow labrow"><span>${U.esc(k)}<span class="sub2">${e.n} ${e.n === 1 ? 'Rolle' : 'Rollen'}</span></span>
      <span class="labvals"><span><b>${avg(e.cost) != null ? euro(avg(e.cost)) : '–'}</b><span class="sub2">je Rolle</span></span><span><b>${avg(e.days) != null ? fmtNum(avg(e.days), 0) + ' T' : '–'}</b><span class="sub2">bis zurück</span></span><span><b>${avg(e.rate) != null ? fmtRateAvg(avg(e.rate)) : '–'}</b><span class="sub2">Schnitt</span></span></span></div>`).join('');
  return anFold('labs', 'labfold', AN_LAB_IC, 'Labore', `${m.size} ${m.size === 1 ? 'Labor' : 'Labore'} · ${rolls.length} ${rolls.length === 1 ? 'Rolle' : 'Rollen'}`, rows);
}
async function rollTimeFoldHtml() {
  const rolls = await DB.all('rolls'), frames = await DB.all('frames'), stocks = await stocksMap();
  const byRoll = new Map(); frames.forEach(f => { if (!byRoll.has(f.rollId)) byRoll.set(f.rollId, []); byRoll.get(f.rollId).push(f); });
  const used = f => f.shot || f.imgId || f.date;
  const day = s => s ? new Date(String(s).slice(0, 10) + 'T00:00:00') : null;
  const stats = [];
  let current = [];
  for (const r of rolls) {
    const fs = (byRoll.get(r.id) || []).filter(f => !f.bonus);
    const n = fs.filter(used).length || 0;
    const dates = fs.map(f => f.date).filter(Boolean).sort();
    const start = day(r.loadedAt) || day(dates[0]);
    if (!start || !n) continue;
    if ((r.status || 'entwurf') === 'entwurf') { current.push({ r, n, start, total: r.exposures || fs.length }); continue; }
    const end = day(r.finishedAt) || day(r.dev?.sentAt) || day(dates[dates.length - 1]);
    if (!end || end < start) continue;
    const days = Math.max(1, Math.round((end - start) / 864e5) + 1);   // Einlegetag mitgezählt
    const timedF = fs.filter(hasTime).map(f => new Date(f.date)).sort((a, b) => a - b);
    const hours = timedF.length > 1 ? (timedF[timedF.length - 1] - timedF[0]) / 36e5 : null;
    stats.push({ r, n, days, per36: days / n * 36, hours, name: r.title || U.stockLabel(stocks.get(r.stockId)) });
  }
  if (!stats.length && !current.length) return anFold('rolltime', 'rolltimefold', ART.calIc, 'Filme in der Kamera', 'noch keine fertigen Rollen', '<p class="hint">Sobald eine Rolle entwickelt ist, steht hier, wie lange sie in der Kamera lag.</p>');
  let body = '';
  if (stats.length) {
    // Einfach in Tagen in der Kamera, ohne Umrechnung auf 36 Bilder
    const mDays = median(stats.map(s => s.days));
    const fast = stats.reduce((a, b) => b.days < a.days ? b : a), slow = stats.reduce((a, b) => b.days > a.days ? b : a);
    const dd = n => `${fmtNum(n, 0)} ${n === 1 ? 'Tag' : 'Tage'}`;
    body += `<div class="spendsplit three">
        <div><span class="sub2">Üblich</span><b>${dd(mDays)}</b><span class="sub2">je Rolle</span></div>
        <div><span class="sub2">Schnellste</span><b>${dd(fast.days)}</b><span class="sub2">${U.esc(fast.name)}</span></div>
        <div><span class="sub2">Langsamste</span><b>${dd(slow.days)}</b><span class="sub2">${U.esc(slow.name)}</span></div>
      </div>
      <details class="txhist"><summary>Alle Rollen</summary>${stats.sort((a, b) => a.days - b.days).map(s => `<div class="txrow"><span>${U.esc(s.name)}<span class="sub2">${s.n} Bilder</span></span><span>${dd(s.days)}</span></div>`).join('')}</details>`;
  }
  // Rolle gerade in der Kamera: Tempo und voraussichtlich voll
  current.forEach(c => {
    const days = Math.max(1, Math.round((day(U.today()) - c.start) / 864e5) + 1);
    const left = Math.max(0, c.total - c.n), perDay = c.n / days;
    const eta = perDay > 0 ? new Date(Date.now() + left / perDay * 864e5) : null;
    body += `<div class="curroll"><b>${U.esc(c.r.title || 'Rolle in der Kamera')}</b><span class="sub2">seit ${days} ${days === 1 ? 'Tag' : 'Tagen'} eingelegt · ${c.n} von ${c.total} Bildern${left && eta ? ` · im gleichen Tempo voll um den ${U.fmtDate(eta.toISOString().slice(0, 10))}` : ''}</span></div>`;
  });
  return anFold('rolltime', 'rolltimefold', ART.calIc, 'Filme in der Kamera', stats.length ? `üblich ${fmtNum(median(stats.map(s => s.days)), 0)} Tage je Rolle` : 'Rolle in der Kamera', body);
}

/* ---------- Analytics: Bewertungen und Personen ---------- */
async function rateFoldHtml() {
  const frames = await DB.all('frames');
  const rated = frames.filter(f => f.rate != null);
  const tagged = frames.filter(f => (f.people || []).length);
  if (!rated.length && !tagged.length) return anFold('rate', 'ratefold', PERSON_IC, 'Bewertungen und Personen', 'noch nichts bewertet', '<p class="hint">Bewerten (−5 bis +5) und Personen benennen geht in der Fotoansicht eines Albums.</p>');
  const rolls = new Map((await DB.all('rolls')).map(r => [r.id, r]));
  const lenses = new Map((await DB.all('lenses')).map(l => [l.id, l]));
  const cams = new Map((await DB.all('cameras')).map(c => [c.id, c]));
  const people = await getPeople(), pname = id => people.find(p => p.id === id)?.name;
  const dayPart = f => { if (!hasTime(f)) return null; const h = new Date(f.date).getHours(); return h < 5 ? 'nachts' : h < 11 ? 'morgens' : h < 14 ? 'mittags' : h < 18 ? 'nachmittags' : h < 22 ? 'abends' : 'nachts'; };
  const dims = [
    ['sind mit dem Objektiv %s entstanden', f => lenses.get(f.lensId) ? lensLabel(lenses.get(f.lensId)) : null],
    ['sind mit der Kamera %s entstanden', f => camLabel(cams.get(rolls.get(f.rollId)?.cameraId)) || null],
    ['sind am Ort %s entstanden', f => f.place || rolls.get(f.rollId)?.place || null],
    ['sind %s entstanden', dayPart],
    ['zeigen %s', f => (f.people || []).map(pname).filter(Boolean)]
  ];
  let body = '';
  if (rated.length) {
    const cnt = new Map(); for (let k = -5; k <= 5; k++) cnt.set(k, 0);
    rated.forEach(f => cnt.set(f.rate, cnt.get(f.rate) + 1));
    const avg = rated.reduce((a, f) => a + f.rate, 0) / rated.length;
    const top = rated.filter(f => f.rate >= 4), maxN = Math.max(1, ...cnt.values());
    body += `<p class="spendtext"><b>${rated.length}</b> ${rated.length === 1 ? 'Foto' : 'Fotos'} bewertet, im Schnitt <b>${(avg > 0 ? '+' : '') + fmtNum(avg, 1).replace('-', '−')}</b>. <b>${cnt.get(5)}</b> mit +5, <b>${top.length}</b> mit +4 oder besser.</p>
      <div class="ratebars" role="img" aria-label="Verteilung der Bewertungen">${[...cnt].map(([k, n]) => `<span class="rb${k > 0 ? ' pos' : k < 0 ? ' neg' : ''}" style="--v:${n / maxN};--i:${Math.abs(k)}"><i></i><b>${n || ''}</b><em>${fmtRate(k)}</em></span>`).join('')}</div>`;
    // Auffälligkeiten nur bei deutlichem Trend: ein Wert stellt mindestens die Hälfte der +4/+5-Fotos und ist dort mindestens 1,3-mal so häufig wie unter allen bewerteten
    const trends = [];
    if (top.length >= 3) {
      for (const [pre, fn] of dims) {
        const vals = f => { const v = fn(f); return Array.isArray(v) ? v : v ? [v] : []; };
        const c = new Map(), all = new Map();
        top.forEach(f => vals(f).forEach(v => c.set(v, (c.get(v) || 0) + 1)));
        rated.forEach(f => vals(f).forEach(v => all.set(v, (all.get(v) || 0) + 1)));
        const best = [...c].sort((a, b) => b[1] - a[1])[0]; if (!best) continue;
        const share = best[1] / top.length, base = (all.get(best[0]) || 0) / rated.length;
        if (best[1] >= 3 && share >= 0.5 && share >= base * 1.3) trends.push(`Die meisten deiner Fotos mit +4 oder besser ${pre.replace('%s', `<b>${U.esc(best[0])}</b>`)} (${best[1]} von ${top.length}).`);
      }
    }
    body += trends.length ? `<h3 class="anh">Auffällig</h3>${trends.map(t => `<p class="spendtext antrend">${t}</p>`).join('')}` : '<p class="hint">Noch kein deutlicher Zusammenhang mit Objektiv, Kamera, Ort, Tageszeit oder Personen. Er erscheint, sobald mindestens drei Fotos mit +4 oder besser überwiegend etwas gemeinsam haben.</p>';
  }
  if (tagged.length) {
    const pc = new Map();
    tagged.forEach(f => f.people.forEach(id => { const e = pc.get(id) || { n: 0, r: [], places: new Map() }; e.n++; if (f.rate != null) e.r.push(f.rate); const pl = f.place || rolls.get(f.rollId)?.place; if (pl) e.places.set(pl, (e.places.get(pl) || 0) + 1); pc.set(id, e); }));
    const rows = [...pc].filter(([id]) => pname(id)).sort((a, b) => b[1].n - a[1].n).slice(0, 10).map(([id, e]) => {
      const pl = [...e.places].sort((a, b) => b[1] - a[1])[0];
      const sub = [e.r.length ? `Schnitt ${fmtNum(e.r.reduce((a, b) => a + b, 0) / e.r.length, 1).replace('-', '−')}` : '', pl ? `meist in ${pl[0]}` : ''].filter(Boolean).join(' · ');
      return [pname(id), e.n, sub];
    });
    body += `<h3 class="anh">Personen</h3>${barList(rows)}`;
  }
  return anFold('rate', 'ratefold', PERSON_IC, 'Bewertungen und Personen', [rated.length ? `${rated.length} bewertet` : '', tagged.length ? `${tagged.length} mit Personen` : ''].filter(Boolean).join(' · '), body);
}

// Nur zum Ausprobieren in den Einstellungen; wird nach der Entscheidung wieder entfernt
const NIGHT_LIGHT_NAMES = [['streif', 'Streiflicht'], ['glut', 'Glut von unten']];
const TEST_FONTS = [['', 'System (SF Pro)'], ['Inter', 'Inter'], ['DM Sans', 'DM Sans'], ['Manrope', 'Manrope'], ['Plus Jakarta Sans', 'Plus Jakarta Sans'], ['Outfit', 'Outfit'], ['Nunito', 'Nunito'], ['Sora', 'Sora'], ['Space Grotesk', 'Space Grotesk'], ['Fraunces', 'Fraunces (Serif)']];
