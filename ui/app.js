const { invoke, convertFileSrc } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;
const dialog = window.__TAURI__.dialog;
const opener = window.__TAURI__.opener;

const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

function ls(k, def = null) {
  try { return localStorage.getItem(k) ?? def; } catch { return def; }
}
function lsSet(k, v) {
  try { localStorage.setItem(k, v); } catch {}
}

// ---------- i18n ----------

// Interface languages, by native name. English is the default and the fallback for any missing string.
const LANGS = [['en', 'English'], ['ru', 'Русский'], ['uk', 'Українська'], ['es', 'Español'], ['pt', 'Português'],
  ['fr', 'Français'], ['de', 'Deutsch'], ['it', 'Italiano'], ['pl', 'Polski'], ['tr', 'Türkçe'],
  ['zh', '简体中文'], ['ja', '日本語'], ['ko', '한국어']].filter(([c]) => STRINGS[c]);
const LANG = STRINGS[ls('lang')] ? ls('lang') : 'en';
const L = STRINGS[LANG];
function t(k, ...a) {
  const v = L[k] ?? STRINGS.en[k] ?? k;
  return typeof v === 'function' ? v(...a) : v;
}
const IS_MAC = /Mac/.test(navigator.userAgent);
document.documentElement.lang = LANG;
document.documentElement.classList.toggle('mac', IS_MAC);
const revealLabel = () => t(IS_MAC ? 'reveal' : 'reveal_other');

const shots = n => t('shots', n), files = n => t('files', n);
function gb(b) {
  const [kb, mb, g] = L.units;
  if (b >= 1e9) return (b / 1e9).toLocaleString(LANG, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' ' + g;
  if (b >= 1e6) return Math.round(b / 1e6) + ' ' + mb;
  return Math.round(b / 1e3) + ' ' + kb;
}
const fmtN = n => n.toLocaleString(LANG);

// Review folders: "<prefix> (<kind>)" — Russian names in the Russian UI, English ones otherwise; both are recognised.
const KINDS = { dupes: ['дубли', 'duplicates'], blurry: ['смазанные', 'blurry'], rejects: ['отсев', 'rejects'] };
const folderFor = k => (LANG === 'ru' ? `_на проверку (${KINDS[k][0]})` : `_review (${KINDS[k][1]})`);
function kindLabel(raw) {
  const k = Object.keys(KINDS).find(k => KINDS[k].includes(raw.toLowerCase()));
  return k ? t('kind_' + k) : raw;
}

// ---------- icons ----------

const ICON = {
  map: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/>',
  gallery: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  play: '<path d="M8 5.5v13l11-6.5z" fill="currentColor"/>',
  star: '<path d="m12 3.5 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>',
  import: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
  mindful: '<path d="M7 7h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z"/><path d="M9 3h6"/><path d="m9.5 14 2 2 3.5-4"/>',
  dupes: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  blurry: '<circle cx="12" cy="12" r="3.2"/><path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3"/>',
  review: '<rect x="3" y="4" width="18" height="5" rx="1.5"/><path d="M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9"/><path d="M10 13h4"/>',
  stats: '<path d="M4 20V11"/><path d="M10 20V5"/><path d="M16 20v-6"/><path d="M21 20H3"/>',
  verify: '<path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.1 7.5 9.5 4.3-1.4 7.5-4.9 7.5-9.5V6z"/><path d="m9 12 2.2 2.2L15.5 10"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  card: '<path d="M7 3h8l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M10 7v3M13 7v3M16 8v2"/>',
  eject: '<path d="m12 5 7 8H5z"/><path d="M5 18h14"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  share: '<path d="M12 3v12"/><path d="m8 7 4-4 4 4"/><path d="M8 11H6a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-2"/>',
  print: '<path d="M7 8V3h10v5"/><path d="M7 17H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="7" y="14" width="10" height="7" rx="1"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
};
// Keepframe logo: the full app icon, and a bare mark (frame corners + red tick) for the sidebar.
const APP_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"> <defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b4248"/><stop offset="1" stop-color="#23282b"/></linearGradient></defs> <rect x="100" y="100" width="824" height="824" rx="186" fill="url(#bg)"/> <g fill="none" stroke="#B8C6D0" stroke-width="46" stroke-linecap="round" stroke-linejoin="round">  <path d="M282 420 V330 Q282 282 330 282 H420"/>  <path d="M604 282 H694 Q742 282 742 330 V420"/>  <path d="M742 604 V694 Q742 742 694 742 H604"/>  <path d="M420 742 H330 Q282 742 282 694 V604"/> </g> <path d="M398 520 L478 600 L636 430" fill="none" stroke="#E63E35" stroke-width="58" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const logoMark = (s = 20) => `<svg class="ic" viewBox="250 250 524 524" width="${s}" height="${s}" fill="none" stroke-linecap="round" stroke-linejoin="round">
  <g stroke="currentColor" stroke-width="52"><path d="M282 420V330q0-48 48-48h90M604 282h90q48 0 48 48v90M742 604v90q0 48-48 48h-90M420 742h-90q-48 0-48-48v-90"/></g>
  <path d="M398 520l80 80 158-170" stroke="var(--brand)" stroke-width="64"/></svg>`;
const icon = (n, s = 18) =>
  `<svg class="ic" viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICON[n]}</svg>`;

// ---------- state ----------

const state = {
  view: ls('onboarded') ? 'import' : 'welcome',
  lib: '',
  cards: [],
  card: null,          // selected card path
  cardInfo: {},        // path -> {total, free}
  plan: null,          // import plan for state.card
  report: null,        // last import report
  newFolders: null,    // folders touched by the last import
  verify: null,
  recs: null,          // analysis records for the library
  scope: { dupes: '*', blurry: '*', stats: '*' },
  dupes: { groups: [], i: 0 },
  blurry: { items: [], i: 0, dec: new Map() },
  mindful: null,
  cull: { dupes: new Map(), blurry: new Map(), kept: new Set() },  // decisions waiting to be applied, by library-relative path
  print: null,         // print albums; {albums, printed, draft, album, picks, skipped, swipe, final}
  review: { items: null, dir: null, folder: '*', sel: new Set() },
  videos: null,        // videos in the library
  stars: new Set(),    // favourite shots, library-relative paths
  meta: {},            // library-relative path -> {rating, label, shift}
  backup: null,        // second-copy folder, or null
  importOffset: 0,     // seconds added to the camera clock at import
  gallery: { scope: '*', filter: 'all', rating: 0, label: '', open: null, sel: new Set(), selecting: false, anchor: null },
  busy: false,
};

// ---------- thumbs ----------

const thumbs = new Map();
function thumb(path, size = 1400) {
  const k = path + '|' + size;
  if (!thumbs.has(k)) thumbs.set(k, invoke('thumb', { path, size }).then(convertFileSrc).catch(() => ''));
  return thumbs.get(k);
}
function setThumb(img, size) {
  thumb(img.dataset.path, size).then(src => { if (src && !img.dataset.full) img.src = src; });
}
function fillThumbs(root, size) {
  root.querySelectorAll('img[data-path]').forEach(img => setThumb(img, size));
}
function lazyThumbs(root, size, scrollRoot = $('#main')) {
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    io.unobserve(e.target);
    setThumb(e.target, size);
  }), { root: scrollRoot, rootMargin: '400px' });
  root.querySelectorAll('img[data-path]').forEach(img => io.observe(img));
}

// Full-size original for zooming; resolves with its natural width. Loaded originals are remembered
// per path, so re-renders (toggling keep in a burst) show them straight away.
// If the webview cannot open the original, a 4000 px preview from the backend stands in.
const fullCache = new Map();
function fullRes(img) {
  const path = img.dataset.path;
  if (img._full) return img._full;
  const show = f => {
    if (f && img.isConnected) { img.dataset.full = '1'; img.src = f.src; img.dataset.nw = f.nw; }
    return f?.nw || 0;
  };
  if (!fullCache.has(path)) {
    const load = src => new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => res({ src, nw: im.naturalWidth });
      im.onerror = rej;
      im.src = src;
    });
    // RAW can't be shown by the webview: go straight to the camera's embedded preview at full size.
    const viaBackend = () => invoke('thumb', { path, size: 8000 }).then(convertFileSrc).then(load);
    fullCache.set(path, (isRaw(path) ? viaBackend() : load(convertFileSrc(path)).catch(viaBackend))
      .catch(() => { fullCache.delete(path); return null; }));
  }
  img._full = fullCache.get(path).then(show);
  return img._full;
}

// ---------- toast & errors ----------

let toastTimer;
function toast(html, ms = 6000) {
  const el = $('#toast');
  el.innerHTML = html;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), ms);
  return el;
}
// ---------- sharing ----------

// The system Share menu exists on macOS only; elsewhere Copy and Show in folder cover it.
function shareFiles(paths, btn) {
  const r = btn.getBoundingClientRect();
  invoke('share_files', { paths, anchor: { x: r.left, y: r.top, w: r.width, h: r.height } }).catch(showError);
}
function copyFiles(paths) {
  invoke('copy_files', { paths }).then(() => toast(esc(t('copied', fmtN(paths.length))), 2500)).catch(() => showError(t('copy_failed')));
}
const revealFiles = paths => invoke('reveal_files', { paths }).catch(showError);
// Compact = icon-only buttons, for the viewer's crowded header.
const shareButtons = (p, n = 1, compact = false) => `${IS_MAC ? `<button class="btn" id="${p}Share" ${n ? '' : 'disabled'} title="${t('share')}">${icon('share', 15)}${compact ? '' : ' ' + t('share')}</button>` : ''}
    <button class="btn" id="${p}Copy" ${n ? '' : 'disabled'} title="${t('copy')} (${IS_MAC ? '⌘' : 'Ctrl+'}C)">${icon('dupes', 15)}${compact ? '' : ' ' + t('copy')}</button>`;
function bindShare(root, p, paths) {
  const s = $(`#${p}Share`, root), c = $(`#${p}Copy`, root);
  if (s) s.onclick = () => shareFiles(paths(), s);
  if (c) c.onclick = () => copyFiles(paths());
}

const msg = e => String(e).replace(/@(\w+)/g, (_, k) => t(k));
function showError(e) {
  toast(`<span style="color:var(--bad)">${t('error')}:</span> ${esc(msg(e))}`, 9000);
}

// ---------- progress ----------

let progressTask = null;
function startProgress(task, text) {
  progressTask = task;
  $('#progress').hidden = false;
  $('#ptext').textContent = text;
  $('#pnum').textContent = '';
  $('.pbar').classList.add('indet');
}
function stopProgress() {
  progressTask = null;
  $('#progress').hidden = true;
}
const speed = { t0: 0, b0: 0 };
listen('progress', ({ payload: p }) => {
  if (!progressTask) return;
  $('#ptext').textContent = p.label.startsWith('@') ? t('p_' + p.label.slice(1)) : p.label;
  if (!p.total) return;
  $('.pbar').classList.remove('indet');
  $('#pfill').style.width = (100 * p.done / p.total).toFixed(1) + '%';
  if (p.task === 'analyze') {
    $('#pnum').textContent = t('of', fmtN(p.done), fmtN(p.total));
  } else {
    const now = performance.now();
    if (!speed.t0 || p.done < speed.b0) Object.assign(speed, { t0: now, b0: p.done });
    const mbs = (p.done - speed.b0) / 1e6 / Math.max(0.5, (now - speed.t0) / 1000);
    $('#pnum').textContent = t('of', gb(p.done), gb(p.total)) + (mbs > 1 ? ' · ' + t('mbs', Math.round(mbs)) : '');
  }
});

async function task(name, text, fn) {
  if (state.busy) return;
  state.busy = true;
  speed.t0 = 0;
  startProgress(name, text);
  render();
  try {
    return await fn();
  } catch (e) {
    showError(e);
  } finally {
    state.busy = false;
    stopProgress();
    render();
  }
}

// ---------- zoom ----------
// Scroll zooms around the cursor; while zoomed, the visible area follows the cursor.
// Boxes bound together (duplicates) share one zoom, so the same spot is compared in every shot.

const Z = { s: 1, u: 0.5, v: 0.5 };
function resetZoom() { Z.s = 1; zoomReq = 0; }
// To the next shot with the same zoom on the same spot; Esc goes back to the whole picture.
function keepZoom() { zoomReq = 0; }

function bindZoom(boxes) {
  const imgOf = b => b.querySelector('img.zimg');
  const apply = () => boxes.forEach(b => {
    const img = imgOf(b);
    if (!img) return;
    img.style.transformOrigin = `${Z.u * 100}% ${Z.v * 100}%`;
    img.style.transform = Z.s > 1 ? `scale(${Z.s})` : '';
    b.classList.toggle('zoomed', Z.s > 1);
    if (Z.s > 1) {
      if (!img.dataset.full) b.classList.add('loading');
      fullRes(img).then(() => { b.classList.remove('loading'); badge(b); });
    }
    badge(b);
  });
  const badge = b => {
    const el = b.querySelector('.zbadge'), img = imgOf(b);
    if (!el || !img) return;
    const nw = +img.dataset.nw;
    el.textContent = Z.s > 1 ? (nw ? Math.round(100 * Z.s * img.offsetWidth / nw) + '%' : '×' + Z.s.toFixed(1)) : '';
  };
  const track = (b, e) => {
    const img = imgOf(b), r = b.getBoundingClientRect();
    if (!img?.offsetWidth) return;
    Z.u = clamp((e.clientX - r.left - img.offsetLeft) / img.offsetWidth, 0, 1);
    Z.v = clamp((e.clientY - r.top - img.offsetTop) / img.offsetHeight, 0, 1);
  };
  boxes.forEach(b => {
    b.addEventListener('wheel', e => {
      e.preventDefault();
      track(b, e);
      Z.s = clamp(Z.s * Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.003)), 1, 12);
      if (Z.s < 1.03) Z.s = 1;
      apply();
    }, { passive: false });
    b.addEventListener('mousemove', e => { track(b, e); if (Z.s > 1) apply(); });
  });
  apply();
  return apply;
}
// Jump to 1:1 pixels at (u, v), or back to fit. Zooms in at once and settles on the exact 1:1 scale
// when the original has loaded; a second click before that cancels it.
let zoomReq = 0;
async function zoom1to1(box, apply, u, v) {
  const img = box?.querySelector('img.zimg');
  if (!img) return;
  if (Z.s > 1 || zoomReq) { zoomReq = 0; Z.s = 1; return apply(); }
  const req = (zoomReq = performance.now());
  if (u != null) { Z.u = u; Z.v = v; }
  Z.s = 2;
  apply();
  const nw = await fullRes(img);
  if (zoomReq !== req) return;
  zoomReq = 0;
  Z.s = nw ? clamp(nw / img.offsetWidth, 2, 12) : 4;
  apply();
}

// ---------- cards ----------

async function pollCards() {
  try {
    const cards = await invoke('list_cards');
    const key = JSON.stringify(cards.map(c => c.path));
    if (key !== JSON.stringify(state.cards.map(c => c.path))) {
      state.cards = cards;
      if (!cards.some(c => c.path === state.card)) {
        state.card = cards[0]?.path ?? null;
        state.plan = null;
        state.verify = null;
      }
      if (['import', 'verify'].includes(state.view)) render();
      if (state.view === 'import' && state.card && !state.plan && !state.busy) scan();
    }
  } catch (_) {}
}

function cardInfo(card) {
  if (!card || card in state.cardInfo) return state.cardInfo[card];
  state.cardInfo[card] = null;
  invoke('card_info', { card }).then(i => {
    state.cardInfo[card] = i;
    if (['import', 'verify'].includes(state.view)) render();
  }).catch(() => {});
}

function cardBox() {
  const c = state.cards.find(c => c.path === state.card);
  if (!c) return '';
  const info = cardInfo(c.path);
  const used = info ? info.total - info.free : 0;
  return `<div class="cardbox">
    <div class="cb-ic">${icon('card', 26)}</div>
    <div class="grow"><b>${esc(c.name)}</b>
      <div class="mut small">${info ? t('card_used', gb(used), gb(info.total)) : esc(c.path)}</div>
      ${info ? `<div class="cap"><i style="width:${(100 * used / info.total).toFixed(1)}%"></i></div>` : ''}</div>
    ${state.cards.length > 1 ? `<div class="chips">${state.cards.map(x =>
      `<div class="chip ${x.path === state.card ? 'on' : ''}" data-card="${esc(x.path)}">${esc(x.name)}</div>`).join('')}</div>` : ''}
    <button class="btn" id="eject" ${state.busy ? 'disabled' : ''}>${icon('eject', 15)} ${t('eject')}</button>
  </div>`;
}
function bindCard(main, after) {
  main.querySelectorAll('[data-card]').forEach(el => el.onclick = () => {
    state.card = el.dataset.card;
    state.plan = null;
    state.verify = null;
    render();
    after?.();
  });
  $('#eject', main)?.addEventListener('click', async () => {
    const c = state.cards.find(c => c.path === state.card);
    try {
      await invoke('eject_card', { card: c.path });
      toast(t('ejected', esc(c.name)));
      pollCards();
    } catch (e) { showError(e); }
  });
}
const noCard = () => `<div class="empty"><div class="big">${icon('card', 54)}</div><h2>${t('no_card')}</h2>${t('no_card_sub')}</div>`;

// ---------- welcome ----------

function viewWelcome(main) {
  document.body.classList.add('welcome');
  main.innerHTML = `<div class="welcome-box">
    <div class="logo">${APP_ICON}</div>
    <h1>Keepframe</h1>
    <p class="sub">${t('welcome_tag')}</p>
    <div class="panel"><h3>${t('welcome_lang')}</h3>
      ${langSelect()}</div>
    <div class="panel"><h3>${t('welcome_lib')}</h3><div class="mut small" style="margin-bottom:10px">${t('welcome_lib_sub')}</div>
      <div class="pathrow">${icon('folder', 16)}<span>${esc(state.lib)}</span><button class="btn" id="pick">${t('change')}</button></div></div>
    <button class="btn primary big" id="start">${t('welcome_go')}</button>
  </div>`;
  bindLang(main);
  $('#pick', main).onclick = pickLibrary;
  $('#start', main).onclick = () => {
    lsSet('onboarded', '1');
    document.body.classList.remove('welcome');
    go('import');
  };
}
const langSelect = () =>
  `<select id="lang">${LANGS.map(([c, n]) => `<option value="${c}" ${c === LANG ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
function bindLang(main) {
  $('#lang', main).onchange = e => {
    lsSet('lang', e.target.value);
    location.reload();
  };
}
async function pickLibrary() {
  const dir = await dialog.open({ directory: true, defaultPath: state.lib });
  if (!dir) return;
  try {
    const s = await invoke('set_library', { library: dir });
    setLib(s.library);
    await loadStars();
    await loadMeta();
    await loadCull();
    render();
  } catch (e) { showError(e); }
}

// ---------- import ----------

function scan() {
  const card = state.card;
  return task('scan', t('task_scan'), async () => {
    state.plan = await invoke('scan_import', { card, library: state.lib, offset: state.importOffset });
  });
}

function runImport() {
  const items = state.plan.items;
  return task('import', t('task_import'), async () => {
    const rep = await invoke('run_import', { items, library: state.lib, offset: state.importOffset });
    state.report = rep;
    state.newFolders = rep.folders;
    state.recs = null;
    state.videos = null;
    delete state.cardInfo[state.card];
    state.plan = await invoke('scan_import', { card: state.card, library: state.lib, offset: state.importOffset });
    await loadMeta();
  }).then(() => {
    if (mindfulOn() && state.report?.photos.length) startMindful(state.report.photos);
  });
}

const isRaw = n => /\.(raf|fp2|dng|cr2|cr3|crw|nef|nrw|arw|srf|sr2|orf|rw2|rwl|raw|pef|x3f|3fr|fff|iiq|srw|mrw|kdc|dcr|erf|mef|mos|gpr)$/i.test(n);
const isViewable = n => /\.(jpe?g|hif|heic|heif)$/i.test(n);
function fmtDay(d) {
  const dt = new Date(d + 'T12:00:00');
  return isNaN(dt) ? d : dt.toLocaleDateString(LANG, { weekday: 'short', day: 'numeric', month: 'long' });
}

function viewImport(main) {
  const name = state.cards.find(c => c.path === state.card)?.name;
  let html = `<h1>${t('import_title')}</h1><p class="sub">${t('import_sub')}</p>`;
  if (!state.card) { main.innerHTML = html + noCard(); return; }
  html += cardBox();
  const p = state.plan;
  if (state.report) {
    const r = state.report;
    const short = r.backup && (r.backup_unavailable || r.backup_failed.length);
    html += `<div class="panel ${r.failed.length || short ? 'badbox' : 'okbox'}">
      <h3>${r.failed.length ? t('rep_errors') : short ? t('rep_backup_short') : t('rep_done')}</h3>
      <div>${t('rep_line', files(r.copied), gb(r.bytes), r.skipped)}</div>
      ${r.failed.length ? `<div class="scroll small" style="margin-top:8px">${r.failed.map(f => esc(msg(f))).join('<br>')}</div>` : ''}
      ${r.backup ? (r.backup_unavailable ? `<div class="panel warnbox" style="margin:10px 0 0">${t('rep_backup_unavail')}</div>`
        : `<div class="small" style="margin-top:6px">${t('rep_backup', files(r.backup_copied), esc(r.backup))}</div>
          ${r.backup_failed.length ? `<div class="panel warnbox" style="margin:10px 0 0">${t('rep_backup_failed', files(r.backup_failed.length))}<div class="scroll small">${r.backup_failed.map(f => esc(msg(f))).join('<br>')}</div></div>` : ''}`) : ''}
      <div class="row" style="margin-top:12px">
        ${r.photos.length ? `<button class="btn" id="goMindful">${t('go_mindful', shots(r.photos.length))}</button>` : ''}
        <button class="btn" id="goDupes">${t('go_dupes')}</button>
        <button class="btn" id="goVerify">${t('go_verify')}</button>
      </div></div>`;
  }
  if (!p) { main.innerHTML = html + `<div class="mut"><span class="spin"></span> ${t('reading', esc(name))}</div>`; bindImport(main); return; }

  html += `<div class="kpis">
    <div class="kpi"><b>${fmtN(p.total)}</b><span>${t('k_on_card', esc(name))}</span></div>
    <div class="kpi"><b>${fmtN(p.already)}</b><span>${t('k_already')}</span></div>
    <div class="kpi ${p.items.length ? 'accent' : 'good'}"><b>${fmtN(p.items.length)}</b><span>${t('k_new', gb(p.bytes))}</span></div>
  </div>`;
  if (p.unread.length) html += `<div class="panel badbox"><h3>${t('plan_unread')}</h3><div style="margin-bottom:8px">${t('v_unread_sub')}</div>
    <div class="scroll small">${p.unread.map(esc).join('<br>')}</div></div>`;
  if (p.items.length) {
    const byDay = {};
    // Preview strip: the day's JPEG/HEIF shots, or its RAWs when shot RAW-only.
    const raws = {};
    p.items.forEach(it => {
      if (it.kind === 'photo' && isViewable(it.name)) (byDay[it.dest_dir] ||= []).push(it);
      if (it.kind === 'raw') (raws[it.dest_dir.split('/')[0]] ||= []).push(it);
    });
    for (const [d, list] of Object.entries(raws)) if (!byDay[d]) byDay[d] = list;
    html += `<div class="days">${p.days.map(d => {
      const ph = byDay[d.folder] || [], show = ph.slice(0, 14);
      return `<div class="day">
        <div class="day-h"><b>${esc(d.folder)}</b><span class="mut">${fmtDay(d.date)}</span><span class="grow"></span>
          <span class="mut small">${t('day_counts', d.photos, d.raws, d.videos, d.others)} · ${gb(d.bytes)}</span></div>
        ${show.length ? `<div class="filmrow">${show.map(it => `<img data-path="${esc(it.src)}" alt="">`).join('')}
          ${ph.length > show.length ? `<span class="morebox">${t('more', ph.length - show.length)}</span>` : ''}</div>` : ''}
      </div>`;
    }).join('')}</div>
    <label class="mindful"><input type="checkbox" id="mindful" ${mindfulOn() ? 'checked' : ''}>
      <span><b>${t('mindful')}</b><br><span class="mut small">${t('mindful_sub')}</span></span></label>
    ${clockBox()}
    <div class="backup-line small">${icon('folder', 15)} ${state.backup ? esc(t('backup_to', state.backup))
      : `<span class="mut">${t('backup_off')}</span> · <button class="link" id="goBackup">${t('backup_setup')}</button>`}</div>
    <div class="row"><button class="btn primary" id="doImport" ${state.busy ? 'disabled' : ''}>${t('do_import', files(p.items.length), gb(p.bytes))}</button>
    <button class="btn" id="rescan" ${state.busy ? 'disabled' : ''}>${t('rescan')}</button></div>`;
  } else if (!p.total) {
    if (!p.unread.length) html += `<div class="panel warnbox">${t('v_empty')}</div>`;
  } else if (!state.report && !p.unread.length) {
    html += `<div class="panel okbox"><h3>${t('all_in_lib')}</h3>
      <div class="row" style="margin-top:8px"><button class="btn" id="goVerify">${t('verify_sums')}</button></div></div>`;
  }
  main.innerHTML = html;
  lazyThumbs(main, 320);
  bindImport(main);
}
// Camera clock correction for the import: sign, hours, minutes. Changing it re-plans the day folders.
function clockBox() {
  const o = state.importOffset, a = Math.abs(o), open = o !== 0 || state.clockOpen;
  return `<details class="clock" ${open ? 'open' : ''}><summary>${t('clock')}${o ? ` <b>${o > 0 ? '+' : '−'}${Math.floor(a / 3600)}:${String(Math.floor(a % 3600 / 60)).padStart(2, '0')}</b>` : ''}</summary>
    <div class="row" style="margin-top:8px">${t('clock_shift')}
      <select id="cSign"><option value="1" ${o >= 0 ? 'selected' : ''}>+</option><option value="-1" ${o < 0 ? 'selected' : ''}>−</option></select>
      <input type="number" id="cH" min="0" max="99" value="${Math.floor(a / 3600)}" class="num"> ${t('hours')}
      <input type="number" id="cM" min="0" max="59" value="${Math.floor(a % 3600 / 60)}" class="num"> ${t('minutes')}</div>
    <div class="mut small" style="margin-top:6px">${t('clock_sub')}</div></details>`;
}
function bindClock(main) {
  const d = $('details.clock', main);
  if (!d) return;
  d.ontoggle = () => (state.clockOpen = d.open);
  const read = () => +$('#cSign', main).value * ((+$('#cH', main).value || 0) * 3600 + (+$('#cM', main).value || 0) * 60);
  ['#cSign', '#cH', '#cM'].forEach(id => ($(id, main).onchange = () => {
    state.importOffset = read();
    state.plan = null;
    scan();
  }));
}
function bindImport(main) {
  bindCard(main, scan);
  $('#doImport', main)?.addEventListener('click', runImport);
  $('#mindful', main)?.addEventListener('change', e => setMindful(e.target.checked));
  $('#goMindful', main)?.addEventListener('click', () => {
    const M = state.mindful;
    M?.items.length ? go('mindful') : startMindful(state.report.photos);
  });
  $('#rescan', main)?.addEventListener('click', () => { state.plan = null; scan(); });
  $('#goBackup', main)?.addEventListener('click', () => go('settings'));
  bindClock(main);
  $('#goVerify', main)?.addEventListener('click', () => go('verify'));
  $('#goDupes', main)?.addEventListener('click', () => { state.scope.dupes = 'new'; state.dupes.groups = []; go('dupes'); });
}

// ---------- verify ----------

function runVerify() {
  return task('verify', t('task_verify'), async () => {
    state.verify = null;   // a failed check must not leave the last green result on screen
    state.verify = await invoke('verify_card', { card: state.card, library: state.lib });
  });
}

function viewVerify(main) {
  let html = `<h1>${t('verify_title')}</h1><p class="sub">${t('verify_sub')}</p>`;
  if (!state.card) { main.innerHTML = html + noCard(); return; }
  html += cardBox();
  const v = state.verify;
  if (v) {
    if (v.unread.length || !v.card_files) {
      html += `<div class="panel badbox"><h3>${t(v.unread.length ? 'v_unread' : 'v_empty')}</h3>
        ${v.unread.length ? `<div style="margin-bottom:8px">${t('v_unread_sub')}</div><div class="scroll small">${v.unread.map(esc).join('<br>')}</div>` : ''}</div>`;
    }
    if (v.missing.length) {
      html += `<div class="panel badbox"><h3>${t('v_bad', files(v.missing.length))}</h3>
        <div class="scroll small">${v.missing.map(m => `${esc(m.path)} <span class="mut">${gb(m.size)}</span>`).join('<br>')}</div>
        <div class="row" style="margin-top:10px"><button class="btn" id="goImport">${t('go_import')}</button></div></div>`;
    } else if (!v.unread.length && v.card_files) {
      html += `<div class="panel okbox"><h3>${t('v_ok')}</h3>
        ${t('v_ok_line', files(v.card_files), gb(v.card_bytes))}
        ${v.only_in_review ? `<div class="panel warnbox" style="margin:12px 0 0">${t('v_review', files(v.only_in_review))}</div>` : ''}
      </div>`;
    }
    if (v.backup) {
      const b = v.backup;
      html += b.unavailable ? `<div class="panel warnbox">${t('v_backup_unavail')} <span class="mut small">${esc(b.path)}</span></div>`
        : !b.missing.length ? `<div class="panel okbox"><b>${t('v_backup_ok', files(b.matched))}</b> <span class="mut small">${esc(b.path)}</span></div>`
        : `<div class="panel warnbox"><b>${t('v_backup_missing', files(b.missing.length))}</b> <span class="mut small">${esc(b.path)}</span>
            <div class="scroll small" style="margin-top:6px">${b.missing.slice(0, 200).map(m => esc(m.path)).join('<br>')}</div></div>`;
    }
    html += `<div class="mut small">${t('v_sums')} <button class="link" id="revealSums">${esc(v.checksum_file)}</button></div>`;
  }
  html += `<div class="row" style="margin-top:16px"><button class="btn ${v ? '' : 'primary'}" id="doVerify" ${state.busy ? 'disabled' : ''}>${v ? t('v_again') : t('v_run')}</button></div>`;
  main.innerHTML = html;
  bindCard(main);
  $('#doVerify', main)?.addEventListener('click', runVerify);
  $('#goImport', main)?.addEventListener('click', () => go('import'));
  $('#revealSums', main)?.addEventListener('click', () => opener.revealItemInDir(v.checksum_file));
}

// ---------- analysis ----------

function ensureRecs() {
  if (state.recs) return Promise.resolve();
  return task('analyze', t('task_analyze'), async () => {
    await analyzeLib();
  });
}
// The backend also follows folders renamed outside the app, so everything kept by path is read again.
async function analyzeLib() {
  await cullSaving;
  const recs = await invoke('analyze', { library: state.lib });
  await Promise.all([loadMeta(), loadStars(), loadCull()]);
  state.recs = recs;
}

// ---------- second copy of ratings, albums and culling ----------

let stateTimer;
function backupState(ms = 20000) {
  if (!state.backup) return;
  clearTimeout(stateTimer);
  // The drive may be unplugged; the next change or start tries again.
  stateTimer = setTimeout(() => invoke('backup_state', { library: state.lib }).catch(() => {}), ms);
}

// ---------- culling decisions ----------
// Kept in the library's cull.json after every step, so quitting, changing folder or language loses nothing.

let cullSaving = Promise.resolve();
function saveCull() {
  const C = state.cull, M = state.mindful;
  const args = { library: state.lib, cull: { dupes: Object.fromEntries(C.dupes), blurry: Object.fromEntries(C.blurry), kept: [...C.kept],
    mindful: M ? M.items.map(r => [relPath(r.path), M.dec.get(r.path) || '']) : [] } };
  backupState();
  return (cullSaving = cullSaving.then(() => invoke('save_cull', args)).catch(showError));
}
async function loadCull() {
  await cullSaving;
  const c = await invoke('get_cull', { library: state.lib });
  state.cull = { dupes: new Map(Object.entries(c.dupes)), blurry: new Map(Object.entries(c.blurry)), kept: new Set(c.kept) };
  state.dupes.groups = [];
  state.blurry.stale = true;
  const sep = state.lib.includes('\\') ? '\\' : '/';
  const items = c.mindful.map(([p, d]) => [state.lib + sep + p, d]);
  state.mindful = items.length ? mindfulPass(items.map(([p]) => p), new Map(items.filter(([, d]) => d))) : null;
  // Up to 0.5.0 blurry shots kept for good were remembered by the webview.
  const old = 'blurry-kept:' + state.lib;
  if (ls(old)) {
    try { JSON.parse(ls(old)).forEach(p => state.cull.kept.add(relPath(p))); } catch {}
    await saveCull();
    localStorage.removeItem(old);
  }
}

function folders() {
  return [...new Set((state.recs || []).map(r => r.folder))].sort((a, b) => a.localeCompare(b, LANG, { numeric: true }));
}
function scoped(scope) {
  const recs = state.recs || [];
  if (scope === '*') return recs;
  if (scope === 'new') return recs.filter(r => (state.newFolders || []).includes(r.folder));
  return recs.filter(r => r.folder === scope);
}
function scopeSelect(id, cur) {
  const opts = [['*', t('scope_all')]];
  if (state.newFolders?.length) opts.push(['new', t('scope_new')]);
  folders().forEach(f => opts.push([f, f]));
  return `<select id="${id}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
}
function needAnalysis(main, title, sub) {
  main.innerHTML = `<h1>${title}</h1><p class="sub">${sub}</p>
    <div class="empty"><div class="big">${icon('blurry', 54)}</div><h2>${t('need_analysis')}</h2>
    <p>${t('need_analysis_sub')}</p>
    <button class="btn primary" id="doAnalyze" ${state.busy ? 'disabled' : ''}>${t('analyze')}</button></div>`;
  $('#doAnalyze', main).onclick = () => ensureRecs();
}

function hamming(a, b) {
  let x = BigInt('0x' + a) ^ BigInt('0x' + b), c = 0;
  while (x) { c += Number(x & 1n); x >>= 1n; }
  return c;
}

function progressBar(i, n) {
  return `<div class="pbar thin"><i style="width:${(100 * Math.min(i, n) / Math.max(1, n)).toFixed(1)}%"></i></div>`;
}

// ---------- dupes ----------

function findBursts(recs) {
  const by = {};
  recs.forEach(r => (by[r.folder] ||= []).push(r));
  const groups = [];
  for (const list of Object.values(by)) {
    list.sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0) || a.name.localeCompare(b.name));
    let g = [list[0]];
    const flush = () => { if (g.length > 1) groups.push(g); };
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1], b = list[i];
      const close = a.ts != null && b.ts != null && b.ts - a.ts <= 15;
      if (close && hamming(a.dhash, b.dhash) <= 12) g.push(b);
      else { flush(); g = [b]; }
    }
    flush();
  }
  return groups.map(items => ({
    key: items.map(r => r.path).join('|'),
    folder: items[0].folder,
    items,
    best: items.reduce((m, r) => (r.sharp > m.sharp ? r : m)).path,
  }));
}

// A burst counts as seen once it was on screen; its choice is then kept per shot as "keep" or "out", and as "done"
// after it was applied, so an applied burst never comes back.
const markOf = r => state.cull.dupes.get(relPath(r.path));
const burstSeen = g => g.items.every(markOf);
const burstDone = g => g.items.every(r => markOf(r) === 'done');
function dupesKeep(g) {
  const kept = g.items.filter(r => ['keep', 'done'].includes(markOf(r))).map(r => r.path);
  return kept.length || burstSeen(g) ? kept : [g.best];
}
function markBurst(g, keep = dupesKeep(g)) {
  g.items.forEach(r => state.cull.dupes.set(relPath(r.path), keep.includes(r.path) ? 'keep' : 'out'));
}
const rejectedIn = groups => groups.flatMap(g => { const k = dupesKeep(g); return g.items.filter(r => !k.includes(r.path)).map(r => r.path); });
async function applyDupes(groups) {
  const C = state.cull, out = rejectedIn(groups);
  const settle = () => {
    groups.forEach(g => g.items.forEach(r => {
      const k = relPath(r.path);
      out.includes(r.path) ? C.dupes.delete(k) : C.dupes.set(k, 'done');
    }));
    saveCull();
    state.dupes.groups = [];
    badgeMemo.recs = undefined;
  };
  if (out.length) return applyMoves('dupes', out, settle);
  settle();
  render();
}
// The program's choice for bursts nobody looked at: a separate step that says so.
function applyRest(groups) {
  confirmBox(t('dupes_rest_q', shots(rejectedIn(groups).length), t('series', groups.length)), t('dupes_rest_sub'), t('move_n', shots(rejectedIn(groups).length)), () => {
    groups.forEach(g => markBurst(g));
    applyDupes(groups);
  });
}
function confirmBox(title, text, go, fn) {
  const el = document.createElement('div');
  el.className = 'modal-bg';
  el.innerHTML = `<div class="modal"><h3>${title}</h3><div class="mut">${text}</div>
    <div class="row" style="justify-content:flex-end;margin-top:18px"><button class="btn" id="cNo">${t('cancel')}</button><button class="btn primary" id="cGo">${go}</button></div></div>`;
  document.body.appendChild(el);
  el.onclick = e => { if (e.target === el || e.target.id === 'cNo') el.remove(); };
  $('#cGo', el).onclick = () => { el.remove(); fn(); };
  $('#cNo', el).focus();
}

let dupesApply = null;
const dupesModeSeg = () =>
  `<div class="seg">${['similar', 'exact'].map(m => `<button data-dm="${m}" class="${(state.dupesMode || 'similar') === m ? 'on' : ''}">${t('d_' + m)}</button>`).join('')}</div>`;
function bindDupesMode(main) {
  main.querySelectorAll('[data-dm]').forEach(b => (b.onclick = () => { state.dupesMode = b.dataset.dm; render(); }));
}

// Byte-identical files imported more than once: keep one, set the rest aside.
function viewExact(main) {
  const E = (state.exact ||= { groups: null, keep: {} });
  const head = `<h1>${t('dupes_title')}</h1><div class="row" style="margin-bottom:14px">${dupesModeSeg()}</div><p class="sub">${t('exact_sub')}</p>`;
  if (!E.groups) {
    main.innerHTML = head + `<div class="empty"><div class="big">${icon('dupes', 54)}</div>
      <button class="btn primary" id="findExact" ${state.busy ? 'disabled' : ''}>${t('find_exact')}</button></div>`;
    bindDupesMode(main);
    $('#findExact', main).onclick = () => task('hash', t('task_hash'), async () => {
      E.groups = await invoke('exact_copies', { library: state.lib });
      E.keep = {};
    });
    return;
  }
  if (!E.groups.length) {
    main.innerHTML = head + `<div class="empty"><div class="big">${icon('check', 54)}</div><h2>${t('exact_none')}</h2></div>`;
    return bindDupesMode(main);
  }
  const keepOf = gi => E.keep[gi] ?? E.groups[gi].paths[0];
  const out = E.groups.flatMap((g, gi) => g.paths.filter(p => p !== keepOf(gi)));
  const free = E.groups.reduce((t, g) => t + g.size * (g.paths.length - 1), 0);
  main.innerHTML = head + `<div class="row" style="margin-bottom:14px"><span class="mut">${t('exact_free', gb(free))}</span><span class="grow"></span>
      <button class="btn primary" id="xApply" ${out.length && !state.busy ? '' : 'disabled'}>${t('move_n', files(out.length))}</button></div>
    ${E.groups.map((g, gi) => `<div class="panel xg"><div class="mut small" style="margin-bottom:8px">${t('exact_group', files(g.paths.length), gb(g.size))}</div>
      <div class="xrow">${g.paths.map(p => `<div class="xc ${p === keepOf(gi) ? 'keep' : ''}" data-g="${gi}" data-p="${esc(p)}">
        <img data-path="${esc(p)}" alt=""><span class="tag">${p === keepOf(gi) ? t('keep_tag') : t('out_tag')}</span>
        <span class="fname">${esc(relPath(p))}</span></div>`).join('')}</div></div>`).join('')}`;
  bindDupesMode(main);
  lazyThumbs(main, 320);
  main.querySelectorAll('.xc').forEach(el => (el.onclick = () => { E.keep[el.dataset.g] = el.dataset.p; render(); }));
  $('#xApply', main).onclick = () => applyMoves('dupes', out)?.then(() => { state.exact = null; render(); });
}

function viewDupes(main) {
  if (state.dupesMode === 'exact') return viewExact(main);
  const title = t('dupes_title'), sub = t('dupes_sub');
  if (!state.recs) return needAnalysis(main, title, sub);
  const D = state.dupes;
  if (!D.groups.length || D.scope !== state.scope.dupes) {
    const all = findBursts(scoped(state.scope.dupes));
    D.groups = all.filter(g => !burstDone(g));
    D.hidden = all.length - D.groups.length;
    D.scope = state.scope.dupes;
    D.i = Math.max(0, D.groups.findIndex(g => !burstSeen(g)));
  }
  const again = D.hidden ? `<button class="link small" id="reset">${t('dupes_again', t('series', D.hidden))}</button>` : '';
  const bindAgain = () => $('#reset', main)?.addEventListener('click', () => {
    scoped(state.scope.dupes).forEach(r => { if (markOf(r) === 'done') state.cull.dupes.delete(relPath(r.path)); });
    saveCull();
    D.groups = [];
    badgeMemo.recs = undefined;
    render();
  });
  if (!D.groups.length) {
    main.innerHTML = `<h1>${title}</h1><div class="row" style="margin-bottom:20px">${dupesModeSeg()}${scopeSelect('scope', state.scope.dupes)}</div>
      <div class="empty"><div class="big">${icon('check', 54)}</div><h2>${t(D.hidden ? 'all_seen' : 'no_dupes')}</h2>${again}</div>`;
    bindAgain();
    $('#scope', main).onchange = e => { state.scope.dupes = e.target.value; render(); };
    bindDupesMode(main);
    return;
  }
  main.classList.add('fill');
  D.i = Math.min(D.i, D.groups.length - 1);
  const g = D.groups[D.i];
  if (!burstSeen(g) && !state.busy) { markBurst(g); saveCull(); }
  const keep = dupesKeep(g);
  const seen = D.groups.filter(burstSeen), rest = D.groups.filter(x => !burstSeen(x));
  const rej = rejectedIn(seen).length;
  main.innerHTML = `
    <div class="rv-head">
      ${dupesModeSeg()}
      ${scopeSelect('scope', state.scope.dupes)}
      <b>${t('series_n', D.i + 1, D.groups.length)}</b>
      <span class="mut">${esc(g.folder)} · ${shots(g.items.length)}</span>
      ${keep.length ? '' : `<span class="warn-txt">${t('all_out')}</span>`}
      <span class="grow"></span>
      <button class="btn" id="prev">←</button><button class="btn" id="next">→</button>
      <button class="btn primary" id="apply" ${state.busy ? 'disabled' : ''}>${rej ? t('dupes_seen', shots(rej)) : t('done')}</button>
    </div>
    ${progressBar(seen.length, D.groups.length)}
    <div class="rv-stage">${g.items.map((r, j) => `
      <div class="shot zoom ${keep.includes(r.path) ? 'keep' : ''}" data-j="${j}">
        <img class="zimg" data-path="${esc(r.path)}" alt="">
        <span class="tag">${j + 1} ${keep.includes(r.path) ? t('keep_tag') : t('out_tag')}</span>
        <span class="zbadge"></span>
        <span class="fname">${esc(r.name)}</span>
      </div>`).join('')}</div>
    <div class="strip" id="strip">${D.groups.map((x, i) => {
      const edited = burstSeen(x), none = !dupesKeep(x).length;
      return `<div class="sitem ${i === D.i ? 'cur' : ''} ${none ? 'none' : ''}" data-i="${i}">
        <img data-path="${esc(x.best)}" alt=""><span>${x.items.length}</span>${edited ? '<i></i>' : ''}</div>`;
    }).join('')}</div>
    <div class="rv-foot"><span><kbd>${t('h_click')}</kbd> ${t('h_or')} <kbd>1</kbd>–<kbd>9</kbd> ${t('h_toggle')}</span>
      <span><kbd>←</kbd> <kbd>→</kbd> <kbd>${t('h_space')}</kbd> ${t('h_page')}</span>
      <span><kbd>${t('h_wheel')}</kbd> ${t('h_zoom_sync')}</span><span><kbd>Z</kbd> ${t('h_hold')}</span><span class="grow"></span>
      ${again}${rest.length ? `<button class="link small" id="rest" ${state.busy ? 'disabled' : ''}>${t('dupes_rest', t('series', rest.length))}</button>` : ''}</div>`;
  bindAgain();
  $('#rest', main)?.addEventListener('click', () => applyRest(rest));
  const stage = $('.rv-stage', main), strip = $('#strip', main);
  fillThumbs(stage, 1400);
  D.groups[D.i + 1]?.items.forEach(r => thumb(r.path, 1400));
  lazyThumbs(strip, 200, strip);
  strip.querySelector('.cur')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  strip.querySelectorAll('.sitem').forEach(el => (el.onclick = () => { D.i = +el.dataset.i; keepZoom(); render(); }));
  dupesApply = bindZoom([...stage.querySelectorAll('.zoom')]);
  bindDupesMode(main);
  $('#scope', main).onchange = e => { state.scope.dupes = e.target.value; render(); };
  $('#prev', main).onclick = () => stepDupes(-1);
  $('#next', main).onclick = () => stepDupes(1);
  $('#apply', main).onclick = () => applyDupes(seen);
  stage.querySelectorAll('.shot').forEach(el => {
    el.onclick = () => toggleDupe(+el.dataset.j);
    el.onmouseenter = () => (hoverPath = g.items[+el.dataset.j].path);
  });
}
function stepDupes(d) {
  const D = state.dupes;
  const i = clamp(D.i + d, 0, D.groups.length - 1);
  if (i === D.i) return;
  D.i = i;
  keepZoom();
  render();
}
function toggleDupe(j) {
  const g = state.dupes.groups[state.dupes.i];
  const r = g?.items[j];
  if (!r) return;
  const k = dupesKeep(g);
  markBurst(g, k.includes(r.path) ? k.filter(p => p !== r.path) : [...k, r.path]);
  saveCull();
  render();
}

// ---------- blurry ----------

function findBlurry(recs, also = () => false) {
  if (recs.length < 10 && !recs.some(also)) return [];
  const all = (state.recs || []).map(r => r.sharp).sort((a, b) => a - b);
  const p15 = all[Math.floor(all.length * 0.15)];
  const med = {};
  const by = {};
  recs.forEach(r => (by[r.folder] ||= []).push(r.sharp));
  for (const [f, v] of Object.entries(by)) { v.sort((a, b) => a - b); med[f] = v[Math.floor(v.length / 2)]; }
  return recs
    .filter(r => also(r) || (r.sharp < p15 && r.sharp < 0.35 * med[r.folder]))
    .sort((a, b) => a.sharp - b.sharp)
    .map(r => ({ ...r, rel: r.sharp / med[r.folder] }));
}

function viewBlurry(main) {
  const title = t('blurry_title'), sub = t('blurry_sub');
  if (!state.recs) return needAnalysis(main, title, sub);
  const B = state.blurry;
  if (B.scope !== state.scope.blurry || B.stale) {
    // Decided earlier but not applied: these come first, so the pass goes on where it stopped and ⌫ still works.
    const C = state.cull, decided = r => C.blurry.has(relPath(r.path));
    const found = findBlurry(scoped(state.scope.blurry), decided);
    B.hidden = found.filter(r => C.kept.has(relPath(r.path))).length;
    const open = found.filter(r => !C.kept.has(relPath(r.path)));
    B.items = [...open.filter(decided), ...open.filter(r => !decided(r))];
    B.dec = new Map(open.filter(decided).map(r => [r.path, C.blurry.get(relPath(r.path))]));
    B.i = B.dec.size;
    B.onDecide = (r, d) => { C.blurry.set(relPath(r.path), d); saveCull(); };
    B.onBack = r => { C.blurry.delete(relPath(r.path)); saveCull(); };
    B.scope = state.scope.blurry;
    B.stale = false;
    B.loupe = true;
    B.outLabel = t('stamp_out');
    B.outHint = t('h_out');
  }
  const out = swipeOut(B).length, kept = B.dec.size - out;
  const head = `<div class="rv-head">${scopeSelect('scope', state.scope.blurry)}
      ${B.i < B.items.length ? `<b>${t('shot_n', B.i + 1, B.items.length)}</b>` : ''}
      ${tally(out, kept)}
      <span class="grow"></span>
      ${B.hidden ? `<button class="link small" id="reset">${t('show_kept', shots(B.hidden))}</button>` : ''}
      ${B.i < B.items.length && out ? `<button class="btn" id="apply">${t('apply_now', out)}</button>` : ''}</div>
      ${B.items.length ? progressBar(B.i, B.items.length) : ''}`;
  const bind = () => {
    $('#scope', main).onchange = e => { state.scope.blurry = e.target.value; render(); };
    $('#reset', main)?.addEventListener('click', () => { state.cull.kept.clear(); saveCull(); B.stale = true; badgeMemo.recs = undefined; render(); });
    $('#apply', main)?.addEventListener('click', applyBlurry);
  };

  if (!B.items.length) {
    main.innerHTML = `<h1>${title}</h1>${head}<div class="empty"><div class="big">${icon('check', 54)}</div><h2>${t('no_blurry')}</h2></div>`;
    return bind();
  }
  main.classList.add('fill');

  if (B.i >= B.items.length) {
    main.innerHTML = `${head}<div class="empty"><div class="big">🎉</div><h2>${t('all_seen')}</h2>
      <p>${out ? t('blurry_end', shots(out), shots(kept)) : t('nothing_out')}</p>
      <div class="row" style="justify-content:center;margin-top:16px">
        <button class="btn" id="back1">${t('back_last')}</button>
        <button class="btn primary" id="done" ${state.busy ? 'disabled' : ''}>${out ? t('move_n', shots(out)) : t('done')}</button>
      </div></div>`;
    bind();
    $('#back1', main).onclick = () => swipeBack(B);
    $('#done', main).onclick = applyBlurry;
    return;
  }

  main.innerHTML = head + swipeStage(B, r => t('sharpness', Math.round(r.rel * 100)));
  bind();
  swipeBind(main, B);
}
const tally = (out, kept) =>
  `<span class="mut tally"><span class="bad-txt">✕ ${out}</span> · <span class="ok-txt">✓ ${kept}</span></span>`;

// ---------- swipe (shared by blurry and mindful import) ----------

let swipeZoom = null;
function swipeStage(S, info) {
  const r = S.items[S.i], nx = S.items[S.i + 1];
  hoverPath = r.path;
  const loupe = S.loupe && r.sharp_u != null;
  return `<div class="tinder">
      ${nx ? `<div class="tcard under"><img data-path="${esc(nx.path)}" alt=""></div>` : ''}
      <div class="tcard zoom" id="tcard">
        <img class="zimg" data-path="${esc(r.path)}" alt="">
        <span class="stamp s-out">${S.outLabel}</span><span class="stamp s-keep">${S.keepLabel || t('stamp_keep')}</span>
        <div class="exif" id="exif" ${exifOn() ? '' : 'hidden'}></div>
        <span class="zbadge"></span>
        ${metaOf(r.path).rating || metaOf(r.path).label ? `<span class="tmeta">${stars5(metaOf(r.path).rating)}${metaOf(r.path).label
          ? `<i style="background:${LABELS[metaOf(r.path).label]}"></i>` : ''}</span>` : ''}
        <span class="fname">${esc(r.folder)} · ${esc(r.name)}${info ? ' · ' + info(r) : ''}</span>
      </div>
      ${loupe ? `<div class="loupe" id="loupe" title="${t('loupe')}" hidden><img alt=""><span>${t('loupe')}</span></div>` : ''}
    </div>
    <div class="tbtns">
      <button class="round bad" id="no" title="${S.outHint} (←)">✕</button>
      <button class="round" id="undo1" title="${t('t_back')}" ${S.i ? '' : 'disabled'}>↶</button>
      <button class="round ok" id="yes" title="${S.keepHint || t('h_keep')} (→)">✓</button>
    </div>
    <div class="rv-foot" style="justify-content:center"><span><kbd>←</kbd> ${S.outHint}</span><span><kbd>→</kbd> ${S.keepHint || t('h_keep')}</span>
      <span><kbd>⌫</kbd> ${t('h_prev')}</span><span><kbd>${t('h_wheel')}</kbd> ${t('h_zoom')}</span>
      <span><kbd>${t('h_click')}</kbd> / <kbd>${t('h_space')}</kbd> ${t('h_1to1')}</span>${S.noRate ? '' : `<span><kbd>1</kbd>–<kbd>5</kbd> ${t('h_rate')}</span>`}
      <span><kbd>I</kbd> ${t('h_info')}</span><span>${t('h_drag')}</span></div>`;
}
function swipeBind(main, S) {
  const r = S.items[S.i], card = $('#tcard', main);
  fillThumbs(main, 1400);
  S.items.slice(S.i + 2, S.i + 5).forEach(x => thumb(x.path, 1400));
  $('#no', main).onclick = () => swipeDecide(S, 'out');
  $('#yes', main).onclick = () => swipeDecide(S, 'keep');
  $('#undo1', main).onclick = () => swipeBack(S);
  dragCard(card, S);
  const apply = bindZoom([card]);
  swipeZoom = { card, apply };
  fillExif(r);
  const lp = $('#loupe', main);
  if (lp) {
    const img = lp.querySelector('img'), im = new Image();
    let src;
    im.onload = () => {
      if (!lp.isConnected) return;
      lp.hidden = false;   // measure only once shown: a hidden loupe has no size
      const w = lp.clientWidth, h = lp.clientHeight;
      Object.assign(img.style, { width: im.naturalWidth + 'px', height: im.naturalHeight + 'px',
        left: w / 2 - r.sharp_u * im.naturalWidth + 'px', top: h / 2 - r.sharp_v * im.naturalHeight + 'px' });
      img.src = src;
    };
    (isRaw(r.path) ? invoke('thumb', { path: r.path, size: 8000 }).then(convertFileSrc) : Promise.resolve(convertFileSrc(r.path)))
      .then(u => { src = u; im.src = u; }).catch(() => {});
    lp.onclick = () => { Z.s = 1; zoom1to1(card, apply, r.sharp_u, r.sharp_v); };
  }
}

// Shot settings overlay; analysis records already carry them, imported shots ask the backend.
const exifOn = () => ls('exif', '1') === '1';
const shutter = s => (!s ? null : s >= 0.5 ? `${+s.toFixed(1)} s` : `1/${Math.round(1 / s)}`);
async function fillExif(r) {
  const el = $('#exif');
  if (!el) return;
  const x = r.iso != null ? r : await invoke('photo_info', { path: r.path }).catch(() => ({}));
  if (!el.isConnected) return;
  el.innerHTML = [x.model, x.iso && `ISO ${x.iso}`, shutter(x.t), x.f && `f/${+x.f.toFixed(1)}`,
    x.fl && `${Math.round(x.fl)} ${t('mm')}`, x.ev ? `${x.ev > 0 ? '+' : ''}${x.ev.toFixed(1)} EV` : null]
    .filter(Boolean).map(s => `<span>${esc(s)}</span>`).join('');
}
function toggleExif() {
  lsSet('exif', exifOn() ? '0' : '1');
  const el = $('#exif');
  if (el) el.hidden = !exifOn();
}

function swipeOut(S) {
  return [...S.dec].filter(([, d]) => d === 'out').map(([p]) => p);
}
function swipeKept(S) {
  return [...S.dec].filter(([, d]) => d === 'keep').map(([p]) => p);
}

let flying = null;
// A keypress during the fly-out finishes it at once, so fast swiping never drops a decision.
function land() {
  if (!flying) return;
  const f = flying;
  flying = null;
  clearTimeout(f.timer);
  f.S.i++;
  keepZoom();
  render();
}
function swipeDecide(S, d) {
  land();
  const card = $('#tcard');
  if (!card || S.i >= S.items.length) return;
  if (S.allow && !S.allow(d)) return;
  S.dec.set(S.items[S.i].path, d);
  S.onDecide?.(S.items[S.i], d);
  card.style.transition = 'transform .22s ease-in, opacity .22s';
  card.style.transform = `translateX(${d === 'out' ? -130 : 130}%) rotate(${d === 'out' ? -18 : 18}deg)`;
  card.style.opacity = '0';
  card.classList.add(d === 'out' ? 'go-out' : 'go-keep');
  flying = { S, timer: setTimeout(land, 200) };
}
function swipeBack(S) {
  land();
  if (!S.i) return;
  S.i--;
  S.dec.delete(S.items[S.i].path);
  S.onBack?.(S.items[S.i]);
  keepZoom();
  render();
}
function dragCard(card, S, onClick) {
  // While zoomed the card does not swipe: the mouse only steers the zoomed view, a click zooms back out.
  let x0 = null, dx = 0, zoomed = false;
  card.onpointerdown = e => {
    x0 = e.clientX; dx = 0; zoomed = Z.s > 1;
    card.setPointerCapture(e.pointerId);
    card.style.transition = 'none';
  };
  card.onpointermove = e => {
    if (x0 === null) return;
    dx = e.clientX - x0;
    if (zoomed) return;
    card.style.transform = `translateX(${dx}px) rotate(${dx / 25}deg)`;
    card.classList.toggle('go-out', dx < -40);
    card.classList.toggle('go-keep', dx > 40);
  };
  card.onpointerup = card.onpointercancel = e => {
    if (x0 === null) return;
    x0 = null;
    if (!zoomed && Math.abs(dx) > 120) return swipeDecide(S, dx < 0 ? 'out' : 'keep');
    if (onClick && e.type === 'pointerup' && Math.abs(dx) < 5) { card.style.transform = ''; return onClick(e); }
    // A click without dragging toggles 100% at the clicked spot (Z.u/Z.v follow the cursor).
    if (e.type === 'pointerup' && Math.abs(dx) < 5 && e.target.closest('.tcard') === card && swipeZoom?.card === card) {
      card.style.transform = '';
      card.classList.remove('go-out', 'go-keep');
      const img = card.querySelector('img.zimg'), r = card.getBoundingClientRect();
      const u = Z.s > 1 ? null : clamp((e.clientX - r.left - img.offsetLeft) / img.offsetWidth, 0, 1);
      const v = Z.s > 1 ? null : clamp((e.clientY - r.top - img.offsetTop) / img.offsetHeight, 0, 1);
      return zoom1to1(card, swipeZoom.apply, u, v);
    }
    card.style.transition = 'transform .18s';
    card.style.transform = '';
    card.classList.remove('go-out', 'go-keep');
  };
}

// ---------- mindful import ----------

const mindfulOn = () => ls('mindful') === '1';
const setMindful = v => lsSet('mindful', v ? '1' : '0');
function mindfulPass(paths, dec = new Map()) {
  return {
    items: paths.map(p => {
      const parts = p.split(/[\\/]/);
      return { path: p, name: parts.pop(), folder: parts.pop() };
    }),
    i: dec.size,
    dec,
    outLabel: t('stamp_rej'),
    outHint: t('h_rej'),
    onDecide: saveCull,
    onBack: saveCull,
  };
}
// Shots of an unfinished pass stay in front of the new ones.
function startMindful(photos) {
  const M = state.mindful, old = M ? M.items.map(r => r.path) : [];
  state.mindful = mindfulPass([...new Set([...old, ...photos])], M?.dec);
  saveCull();
  go('mindful');
}

// Any folder, not only what was just imported. One pass at a time, so two never mix.
function cullFolder(f) {
  if (state.mindful?.items.length) return confirmBox(t('cull_busy_q'), t('cull_busy_sub'), t('cull_continue'), () => go('mindful'));
  startMindful(state.recs.filter(r => r.folder === f).sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0)).map(r => r.path));
}
function stopMindful() {
  confirmBox(t('cull_stop_q'), t('cull_stop_sub'), t('cull_stop'), () => { state.mindful = null; saveCull(); go('mindful'); });
}
// Photo folders by month of their first shot, newest first.
function folderMonths() {
  const count = new Map(), month = new Map();
  state.recs.forEach(r => {
    count.set(r.folder, (count.get(r.folder) || 0) + 1);
    const m = monthOf(r);
    if (m && (!month.get(r.folder) || m < month.get(r.folder))) month.set(r.folder, m);
  });
  const all = folders();
  return [...new Set(all.map(f => month.get(f) || ''))].sort().reverse().map(m => ({
    m, name: m ? new Date(m + '-15T12:00:00Z').toLocaleDateString(LANG, { month: 'long', year: 'numeric' }) : '—',
    folders: all.filter(f => (month.get(f) || '') === m).map(f => [f, count.get(f)]),
  }));
}

function viewMindful(main) {
  const M = state.mindful;
  if (M && !M.items.length && state.busy) {
    main.innerHTML = `<h1>${t('nav_mindful')}</h1><div class="empty"><span class="spin"></span><h2>${t('moving_rej')}</h2></div>`;
    return;
  }
  if (!M?.items.length) {
    if (!state.recs) return needAnalysis(main, t('nav_mindful'), t('cull_sub'));
    main.innerHTML = `<h1>${t('nav_mindful')}</h1><p class="sub">${t('cull_sub')}</p>
      <div class="panel">${folderMonths().map(m => `<div class="prmonth"><b>${esc(m.name)}</b>
        <div class="chips">${m.folders.map(([f, n]) => `<div class="chip" data-f="${esc(f)}">${esc(f)} <span class="mut">${fmtN(n)}</span></div>`).join('')}</div></div>`).join('')}</div>`;
    main.querySelectorAll('[data-f]').forEach(b => (b.onclick = () => cullFolder(b.dataset.f)));
    return;
  }
  main.classList.add('fill');
  const out = swipeOut(M).length, kept = M.dec.size - out;
  const head = `<div class="rv-head"><b>${t('nav_mindful')}</b>
      ${M.i < M.items.length ? `<span class="mut">${t('shot_n', M.i + 1, M.items.length)}</span>` : ''}
      ${tally(out, kept)}
      <span class="grow"></span>
      <button class="btn" id="stop" ${state.busy ? 'disabled' : ''}>${t('cull_stop')}</button>
      ${M.i < M.items.length && out ? `<button class="btn" id="apply">${t('apply_now', out)}</button>` : ''}</div>
      ${progressBar(M.i, M.items.length)}`;
  if (M.i >= M.items.length) {
    main.innerHTML = `${head}<div class="empty"><div class="big">🎉</div><h2>${t('all_seen_n', shots(M.items.length))}</h2>
      <p>${out ? t('mindful_end', shots(kept), shots(out)) : t('nothing_out')}</p>
      <div class="row" style="justify-content:center;margin-top:16px">
        <button class="btn" id="back1">${t('back_last')}</button>
        <button class="btn primary" id="done" ${state.busy ? 'disabled' : ''}>${out ? t('move_rej_n', shots(out)) : t('done')}</button>
      </div></div>`;
    $('#stop', main).onclick = stopMindful;
    $('#back1', main).onclick = () => swipeBack(M);
    $('#done', main).onclick = applyMindful;
    return;
  }
  main.innerHTML = head + swipeStage(M);
  $('#stop', main).onclick = stopMindful;
  $('#apply', main)?.addEventListener('click', applyMindful);
  swipeBind(main, M);
}
async function applyMindful() {
  const M = state.mindful, out = swipeOut(M);
  let left;
  const settle = () => {
    // Keep the undecided tail so the pass can continue after an early apply.
    left = M.items.slice(M.i).map(r => r.path);
    if (state.report) state.report.photos = state.report.photos.filter(p => !M.dec.has(p));
    state.mindful = left.length ? mindfulPass(left) : null;
    saveCull();
  };
  if (!out.length) settle();
  else if (!(await applyMoves('rejects', out, settle))) return;
  if (left.length) render(); else go(state.report ? 'import' : 'mindful');
}

function applyBlurry() {
  const B = state.blurry, C = state.cull, out = swipeOut(B), keep = swipeKept(B);
  const settle = () => {
    keep.forEach(p => C.kept.add(relPath(p)));
    [...out, ...keep].forEach(p => C.blurry.delete(relPath(p)));
    saveCull();
    B.stale = true;
    badgeMemo.recs = undefined;
  };
  if (out.length) return applyMoves('blurry', out, settle);
  settle();
  render();
}

// ---------- print ----------
// Print albums. First the album is set up: name, folders, and how to choose: by hand or by filters. By hand means
// swiping shots and whole bursts (→ print, ← skip); filters take every match at once. Both end in the grid with
// size and copies. Everything lives in the library's print.json, so an album goes on from the same place later.

const PRINT_FORMATS = ['10x15', '13x18', '20x30'];
const fmtLabel = f => `${f.replace('x', '×')} ${t('cm')}`;
const monthOf = r => (r.ts == null ? '' : new Date(r.ts * 1000).toISOString().slice(0, 7));

// Saves are queued, so the last decision always wins on disk.
let printSaving = Promise.resolve();
function queuePrint(cmd, args) {
  args = { library: state.lib, ...args };
  backupState();
  return (printSaving = printSaving.then(() => invoke(cmd, args)).catch(showError));
}
const savePrint = (a = state.print.album) =>
  queuePrint('save_print_album', { album: { ...a, picks: Object.fromEntries([...a.picks].map(([k, p]) => [k, { ...p }])), skipped: [...a.skipped] } });

async function loadPrint() {
  await printSaving;
  const old = state.print, recs = state.recs;
  const s = await invoke('get_print', { library: state.lib });
  const albums = s.albums.map(a => ({ ...a, picks: new Map(Object.entries(a.picks)), skipped: new Set(a.skipped) }));
  state.print = { recs, albums, printed: new Set(Object.keys(s.printed)), draft: old?.draft, album: null };
  const cur = albums.find(a => a.id === old?.album?.id);
  if (cur) openAlbum(cur, old.final);
}
function openAlbum(a, final) {
  Object.assign(state.print, { album: a, picks: a.picks, skipped: a.skipped, swipe: null, memo: null, draft: null, final });
}
function closeAlbum() {
  Object.assign(state.print, { album: null, swipe: null, memo: null, final: false });
  resetZoom();
  go('print');
}
// Shots an album chooses from.
function albumRecs(a) {
  const P = state.print, from = new Set(a.folders);
  return (state.recs || []).filter(r => {
    const k = relPath(r.path);
    return from.has(r.folder) && !(a.hide_printed && P.printed.has(k) && !a.picks.has(k));
  });
}
// Picked shots that are still in the library, in shooting order.
function printPicked() {
  const P = state.print;
  return (P.memo ||= state.recs.filter(r => P.picks.has(relPath(r.path))).sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0)));
}

// ----- albums and the new-album form

function viewPrintHome(main) {
  const P = state.print;
  main.innerHTML = `<div class="row" style="margin-bottom:18px"><h1 style="margin:0">${t('print_albums')}</h1><span class="grow"></span>
      <button class="btn primary" id="prNew">${t('print_new')}</button></div>
    <div class="grid">${P.albums.map((a, i) => {
      const got = state.recs.filter(r => a.picks.has(relPath(r.path))), done = got.filter(r => a.picks.get(relPath(r.path)).done).length;
      const cover = got[0] || state.recs.find(r => a.folders.includes(r.folder));
      return `<div class="prc album" data-i="${i}"><div class="cell">${cover ? `<img data-path="${esc(cover.path)}" alt="">` : ''}
          <button class="prx" title="${t('print_del')}">✕</button></div>
        <b>${esc(a.name)}</b><div class="mut small">${t('print_list', fmtN(got.length))}${done ? ` · ${t('print_copied')} ${fmtN(done)}` : ''}</div></div>`;
    }).reverse().join('')}</div>`;
  lazyThumbs(main, 640);
  $('#prNew', main).onclick = () => { P.draft = newDraft(); go('print'); };
  main.querySelectorAll('.album').forEach(el => {
    const a = P.albums[+el.dataset.i];
    el.onclick = () => { openAlbum(a, a.mode === 'filter' || [...a.picks.values()].some(p => p.done)); go('print'); };
    $('.prx', el).onclick = e => {
      e.stopPropagation();
      P.albums = P.albums.filter(x => x !== a);
      queuePrint('delete_print_album', { id: a.id });
      render();
      const tEl = toast(`${t('print_deleted')} <button class="btn" id="tUndo">${t('undo')}</button>`, 10000);
      $('#tUndo', tEl).onclick = () => {
        $('#toast').hidden = true;
        savePrint(a).then(() => { state.print.recs = undefined; if (state.view === 'print') render(); });
      };
    };
  });
}

const newDraft = () => ({ name: '', folders: new Set(), mode: 'manual', hidePrinted: true, fav: false, rating: 0, label: '', orient: '', sharp: false });
const draftAlbum = D => ({ id: String(Date.now()), name: D.name.trim(), folders: [...D.folders], mode: D.mode, hide_printed: D.hidePrinted, picks: new Map(), skipped: new Set() });
function draftShots(D) {
  let recs = albumRecs(draftAlbum(D));
  if (D.mode !== 'filter') return recs;
  if (D.sharp) { const soft = new Set(findBlurry(recs).map(r => r.path)); recs = recs.filter(r => !soft.has(r.path)); }
  return recs.filter(r => {
    const m = metaOf(r.path);
    return (!D.fav || isStar(r.path)) && (m.rating || 0) >= D.rating && (!D.label || (D.label === 'none' ? !m.label : m.label === D.label))
      && (!D.orient || (D.orient === 'v') === !!r.vertical);
  });
}

function viewPrintNew(main) {
  const P = state.print, D = P.draft;
  const all = folders(), months = folderMonths();
  const inMonth = m => months.find(x => x.m === m).folders.map(([f]) => f);
  const allOn = fs => fs.every(f => D.folders.has(f));
  const n = draftShots(D).length, filter = D.mode === 'filter';
  const chk = (id, on, text) => `<label class="chk"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}> ${text}</label>`;
  const sel = (id, cur, opts) => `<select id="${id}">${opts.map(([v, l]) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  main.innerHTML = `<div class="row" style="margin-bottom:18px">${P.albums.length ? `<button class="btn" id="prHome">← ${t('print_albums')}</button>` : ''}<h1 style="margin:0">${t('print_new')}</h1></div>
    <div class="panel"><h3>${t('print_name')}</h3>
      <input type="text" class="txt" id="prName" maxlength="80" value="${esc(D.name)}" placeholder="${t('print_name_ph')}">
      <div class="warn-txt small" id="prDup" style="margin-top:6px" hidden>${t('print_dup')}</div></div>
    <div class="panel"><div class="row" style="margin-bottom:10px"><h3 style="margin:0">${t('print_from')}</h3><span class="mut">${shots(state.recs.filter(r => D.folders.has(r.folder)).length)}</span>
        <span class="grow"></span><button class="link" id="prAllF">${allOn(all) ? t('sel_none') : t('sel_all')}</button></div>
      ${months.map(({ m, name, folders: fs }) => `<div class="prmonth"><button class="link" data-m="${m}">${esc(name)}</button>
        <div class="chips">${fs.map(([f, c]) => `<div class="chip ${D.folders.has(f) ? 'on' : ''}" data-f="${esc(f)}">${esc(f)} <span class="mut">${fmtN(c)}</span></div>`).join('')}</div></div>`).join('')}</div>
    <div class="panel"><h3>${t('print_how')}</h3>
      <div class="prmodes">${['manual', 'filter'].map(m => `<div class="prmode ${D.mode === m ? 'on' : ''}" data-mode="${m}"><b>${t('print_' + m)}</b><div class="mut small">${t(`print_${m}_sub`)}</div></div>`).join('')}</div>
      ${filter ? `<div class="row" style="margin-top:14px">
        ${chk('fFav', D.fav, t('g_stars'))}
        ${sel('fRate', D.rating, [[0, t('rating_any')], ...[1, 2, 3, 4, 5].map(i => [i, i === 5 ? '★ 5' : t('rating_min', i)])])}
        ${sel('fLabel', D.label, [['', t('label_any')], ...Object.keys(LABELS).map(l => [l, t('label_' + l)]), ['none', t('label_none')]])}
        ${sel('fOrient', D.orient, [['', t('orient_any')], ['h', t('orient_h')], ['v', t('orient_v')]])}
        ${chk('fSharp', D.sharp, t('print_sharp'))}</div>` : ''}
      ${P.printed.size ? `<div class="row" style="margin-top:14px">${chk('fPrinted', D.hidePrinted, t('print_hide'))}</div>` : ''}</div>
    <div class="selbar"><span class="mut">${D.folders.size && !n ? t('print_none') : ''}</span><span class="grow"></span>
      <button class="btn primary big" id="prStart">${filter ? t('print_take', shots(n)) : t('print_start')}</button></div>`;
  const name = $('#prName', main);
  const check = () => {
    const key = s => s.trim().toLowerCase(), dup = P.albums.some(a => key(a.name) === key(D.name));
    $('#prDup', main).hidden = !dup;
    $('#prStart', main).disabled = !D.name.trim() || dup || !n;
  };
  check();
  name.oninput = () => { D.name = name.value; check(); };
  if (!D.name && !D.folders.size) name.focus();
  $('#prHome', main)?.addEventListener('click', () => { P.draft = null; go('print'); });
  const toggle = fs => { const on = allOn(fs); fs.forEach(f => (on ? D.folders.delete(f) : D.folders.add(f))); render(); };
  $('#prAllF', main).onclick = () => toggle(all);
  main.querySelectorAll('[data-m]').forEach(b => (b.onclick = () => toggle(inMonth(b.dataset.m))));
  main.querySelectorAll('[data-f]').forEach(b => (b.onclick = () => toggle([b.dataset.f])));
  main.querySelectorAll('[data-mode]').forEach(b => (b.onclick = () => { D.mode = b.dataset.mode; render(); }));
  const on = (id, k, get) => $('#' + id, main)?.addEventListener('change', e => { D[k] = get(e.target); render(); });
  on('fFav', 'fav', e => e.checked);
  on('fRate', 'rating', e => +e.value);
  on('fLabel', 'label', e => e.value);
  on('fOrient', 'orient', e => e.value);
  on('fSharp', 'sharp', e => e.checked);
  on('fPrinted', 'hidePrinted', e => e.checked);
  $('#prStart', main).onclick = () => {
    const a = draftAlbum(D);
    if (filter) draftShots(D).forEach(r => a.picks.set(relPath(r.path), { format: PRINT_FORMATS[0], copies: 1, done: false }));
    P.albums.push(a);
    savePrint(a);
    openAlbum(a, filter);
    go('print');
  };
}

// ----- choosing by hand

// One step of the pass is a single shot or a whole burst; steps with nothing left to decide are left out.
function printPass() {
  const P = state.print, recs = albumRecs(P.album);
  const bursts = findBursts(recs), inBurst = new Set(bursts.flatMap(g => g.items));
  const seen = r => { const k = relPath(r.path); return P.picks.has(k) || P.skipped.has(k); };
  const items = [...bursts.map(g => g.items), ...recs.filter(r => !inBurst.has(r)).map(r => [r])]
    .filter(g => !g.every(seen))
    .sort((a, b) => (a[0].ts ?? 0) - (b[0].ts ?? 0) || a[0].name.localeCompare(b[0].name))
    .map(g => ({ ...g[0], shots: g }));
  P.swipe = {
    items, i: 0, dec: new Map(), before: new Map(),
    // Marked in a burst: nothing at first, except shots picked earlier.
    sel: new Map(items.map(u => [u.path, new Set(u.shots.map(r => r.path).filter(p => P.picks.has(relPath(p))))])),
    noRate: true,   // digits mark shots of a burst here, so they never rate
    outLabel: t('stamp_skip'), outHint: t('h_skip'), keepLabel: t('stamp_print'), keepHint: t('h_print'),
    allow: d => {
      const u = P.swipe.items[P.swipe.i];
      if (d === 'out' || u.shots.length === 1 || P.swipe.sel.get(u.path).size) return true;
      printPickOne();
      return false;
    },
    onDecide: (u, d) => {
      const chosen = d === 'out' ? new Set() : u.shots.length === 1 ? new Set([u.path]) : P.swipe.sel.get(u.path);
      P.swipe.before.set(u.path, u.shots.map(r => { const k = relPath(r.path); return [k, P.picks.get(k), P.skipped.has(k)]; }));
      u.shots.forEach(r => {
        const k = relPath(r.path);
        if (chosen.has(r.path)) { P.skipped.delete(k); if (!P.picks.has(k)) P.picks.set(k, { format: PRINT_FORMATS[0], copies: 1, done: false }); }
        else if (!P.picks.get(k)?.done) { P.picks.delete(k); P.skipped.add(k); }
      });
      P.memo = null;
      savePrint();
    },
    onBack: u => {
      (P.swipe.before.get(u.path) || []).forEach(([k, pick, skipped]) => {
        pick ? P.picks.set(k, pick) : P.picks.delete(k);
        skipped ? P.skipped.add(k) : P.skipped.delete(k);
      });
      P.memo = null;
      savePrint();
    },
  };
}
// → on a burst with nothing marked: say so and stay.
function printPickOne() {
  const card = $('#tcard'), warn = $('#prWarn');
  if (warn) warn.hidden = false;
  if (!card) return;
  card.style.transition = 'transform .18s';
  card.style.transform = '';
  card.classList.remove('go-out', 'go-keep', 'shake');
  void card.offsetWidth;
  card.classList.add('shake');
}

function viewPrint(main) {
  const title = t('nav_print'), sub = t('print_sub');
  if (!state.recs) return needAnalysis(main, title, sub);
  // Moves, undo and re-analysis change the records, and the backend re-keys print.json with them: read it again.
  if (state.print?.recs !== state.recs) {
    main.innerHTML = `<h1>${title}</h1><div class="empty"><span class="spin"></span></div>`;
    loadPrint().then(() => { if (state.view === 'print') render(); }).catch(showError);
    return;
  }
  const P = state.print;
  if (!P.album) {
    if (P.albums.length && !P.draft) return viewPrintHome(main);
    P.draft ||= newDraft();
    return viewPrintNew(main);
  }
  if (P.final) return viewPrintFinal(main);
  if (!P.swipe) printPass();
  const S = P.swipe, u = S.items[S.i], picked = printPicked().length;
  const again = albumRecs(P.album).filter(r => P.skipped.has(relPath(r.path))).length;
  const head = `<div class="rv-head"><button class="btn" id="prHome">← ${t('print_albums')}</button><b>${esc(P.album.name)}</b>
      ${u ? `<span class="mut">${t('of', S.i + 1, S.items.length)}</span>` : ''}
      ${u?.shots.length > 1 ? `<span class="mut">${t('print_series', shots(u.shots.length))}</span>
        <span class="warn-txt" id="prWarn" hidden>${t('print_pick_one')}</span>` : ''}
      <span class="grow"></span>
      ${picked ? `<button class="btn ${u ? '' : 'primary'}" id="toFinal">${icon('print', 15)} ${t('print_list', fmtN(picked))}</button>` : ''}</div>
      ${S.items.length ? progressBar(S.i, S.items.length) : ''}`;
  const bind = () => {
    $('#prHome', main).onclick = closeAlbum;
    $('#toFinal', main)?.addEventListener('click', () => { P.final = true; go('print'); });
  };
  if (!u) {
    main.innerHTML = `${head}<div class="empty"><div class="big">${icon('check', 54)}</div><h2>${t('all_seen')}</h2>
      <p>${picked ? t('print_end', shots(picked)) : t('print_empty')}</p>
      <div class="row" style="justify-content:center;margin-top:16px">
        ${S.i ? `<button class="btn" id="back1">${t('back_last')}</button>` : ''}
        ${again ? `<button class="btn" id="again">${t('print_again', shots(again))}</button>` : ''}</div></div>`;
    bind();
    $('#back1', main)?.addEventListener('click', () => swipeBack(S));
    $('#again', main)?.addEventListener('click', () => {
      albumRecs(P.album).forEach(r => P.skipped.delete(relPath(r.path)));
      savePrint();
      P.swipe = null;
      render();
    });
    return;
  }
  main.classList.add('fill');
  if (u.shots.length === 1) {
    main.innerHTML = head + swipeStage(S);
    bind();
    swipeBind(main, S);
  } else {
    main.innerHTML = head + seriesStage(S);
    bind();
    seriesBind(main, S);
  }
  S.items.slice(S.i + 1, S.i + 3).forEach(x => x.shots.forEach(r => thumb(r.path, 1400)));
}

function seriesStage(S) {
  const u = S.items[S.i], sel = S.sel.get(u.path);
  hoverPath = u.path;
  return `<div class="tinder">
      <div class="tcard series" id="tcard">
        <span class="stamp s-out">${S.outLabel}</span><span class="stamp s-keep">${S.keepLabel}</span>
        ${u.shots.map((r, j) => `<div class="shot zoom ${sel.has(r.path) ? 'keep' : ''}" data-j="${j}">
          <img class="zimg" data-path="${esc(r.path)}" alt="">
          <span class="tag">${j + 1}<span class="on"> ${t('print_tag')}</span></span><span class="zbadge"></span>
          <span class="fname">${esc(r.name)}</span></div>`).join('')}
      </div>
    </div>
    <div class="tbtns">
      <button class="round bad" id="no" title="${t('h_skip_all')} (←)">✕</button>
      <button class="round" id="undo1" title="${t('t_back')}" ${S.i ? '' : 'disabled'}>↶</button>
      <button class="round ok" id="yes" title="${t('h_print_sel')} (→)">✓</button>
    </div>
    <div class="rv-foot" style="justify-content:center"><span><kbd>${t('h_click')}</kbd> ${t('h_or')} <kbd>1</kbd>–<kbd>9</kbd> ${t('h_mark')}</span>
      <span><kbd>←</kbd> ${t('h_skip_all')}</span><span><kbd>→</kbd> ${t('h_print_sel')}</span>
      <span><kbd>⌫</kbd> ${t('h_prev')}</span><span><kbd>${t('h_wheel')}</kbd> ${t('h_zoom_sync')}</span><span><kbd>Z</kbd> ${t('h_hold')}</span></div>`;
}
// Columns that show the shots of a burst as large as the stage allows.
function fitSeries() {
  const card = $('.tcard.series');
  if (!card) return;
  const u = state.print.swipe.items[state.print.swipe.i], n = u.shots.length;
  const ar = u.vertical ? 2 / 3 : 3 / 2, w = card.clientWidth, h = card.clientHeight;
  let best = 1, size = 0;
  for (let c = 1; c <= n; c++) {
    const s = Math.min(w / c / ar, h / Math.ceil(n / c));
    if (s > size) { size = s; best = c; }
  }
  card.style.gridTemplateColumns = `repeat(${best}, minmax(0, 1fr))`;
}
addEventListener('resize', fitSeries);
function seriesBind(main, S) {
  const card = $('#tcard', main), u = S.items[S.i];
  fitSeries();
  fillThumbs(main, 1400);
  $('#no', main).onclick = () => swipeDecide(S, 'out');
  $('#yes', main).onclick = () => swipeDecide(S, 'keep');
  $('#undo1', main).onclick = () => swipeBack(S);
  dragCard(card, S, e => {
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('.shot');
    if (el) toggleSeries(+el.dataset.j);
  });
  swipeZoom = { card, apply: bindZoom([...card.querySelectorAll('.zoom')]) };
  card.querySelectorAll('.shot').forEach(el => (el.onmouseenter = () => (hoverPath = u.shots[+el.dataset.j].path)));
}
function toggleSeries(j) {
  const S = state.print.swipe, u = S.items[S.i], r = u?.shots[j], el = $(`.tcard.series .shot[data-j="${j}"]`);
  if (!r || !el || flying) return;
  const sel = S.sel.get(u.path);
  sel.has(r.path) ? sel.delete(r.path) : sel.add(r.path);
  el.classList.toggle('keep', sel.has(r.path));
  $('#prWarn').hidden = true;
}

// ----- what to look at before printing

let softMemo = { recs: null };
const isSoft = r => {
  if (softMemo.recs !== state.recs) softMemo = { recs: state.recs, set: new Set(findBlurry(state.recs).map(x => x.path)) };
  return softMemo.set.has(r.path);
};
// Labs fill the paper and cut off what sticks out, evenly on both sides. `frame` is what stays, in % of a square cell.
function printCheck(r, format) {
  const [a, b] = format.split('x').map(Number), res = { soft: isSoft(r), crop: 0, low: false };
  if (!r.px) return res;
  const [w, h] = r.px, ar = w / h, paper = w >= h ? b / a : a / b;
  const iw = Math.min(100, 100 * ar), ih = Math.min(100, 100 / ar);
  const cw = Math.min(iw, ih * paper), ch = Math.min(ih, iw / paper);
  res.crop = Math.round(100 * (1 - (cw * ch) / (iw * ih)));
  res.frame = `left:${(100 - cw) / 2}%;top:${(100 - ch) / 2}%;width:${cw}%;height:${ch}%`;
  // Under 150 dots per inch softness shows at arm's length.
  res.low = (w * cw / iw) / ((w >= h ? b : a) / 2.54) < 150;
  return res;
}
function printMarks(r, format) {
  const c = printCheck(r, format);
  return `${c.crop ? `<i class="crop" style="${c.frame}"></i>` : ''}
    <span class="prwarn">${[c.crop && t('print_crop', c.crop), c.low && t('print_low'), c.soft && t('print_soft')].filter(Boolean).map(x => `<span>${x}</span>`).join('')}</span>`;
}

function viewPrintFinal(main) {
  const P = state.print, items = printPicked(), todo = items.filter(r => !P.picks.get(relPath(r.path)).done);
  const pick = r => P.picks.get(relPath(r.path));
  const summary = () => PRINT_FORMATS.map(f => [f, items.reduce((n, r) => n + (pick(r).format === f ? pick(r).copies : 0), 0)])
    .filter(([, n]) => n).map(([f, n]) => `${fmtLabel(f)}: ${fmtN(n)}`).join(' · ');
  const warn = () => {
    const c = items.map(r => printCheck(r, pick(r).format)), n = k => c.filter(x => x[k]).length;
    return [[n('crop'), 'print_n_crop'], [n('low'), 'print_n_low'], [n('soft'), 'print_n_soft']].filter(([x]) => x).map(([x, k]) => t(k, fmtN(x))).join(' · ');
  };
  const opts = cur => PRINT_FORMATS.map(f => `<option value="${f}" ${f === cur ? 'selected' : ''}>${fmtLabel(f)}</option>`).join('');
  const top = `<div class="row" style="margin-bottom:6px"><button class="btn" id="prHome">← ${t('print_albums')}</button><h1 style="margin:0">${esc(P.album.name)}</h1>
    <span class="grow"></span><button class="btn" id="prBack">${t('print_more')}</button></div>`;
  const back = () => {
    $('#prHome', main).onclick = closeAlbum;
    $('#prBack', main).onclick = () => { P.final = false; P.swipe = null; go('print'); };
  };
  if (!items.length) {
    main.innerHTML = `${top}<div class="empty"><div class="big">${icon('print', 54)}</div><h2>${t('print_empty')}</h2></div>`;
    return back();
  }
  const first = todo[0] && pick(todo[0]).format, same = todo.every(r => pick(r).format === first);
  main.innerHTML = `${top}<p class="sub">${t('print_final_sub')} ${t('print_files_note')}</p>
    ${todo.length ? '' : `<div class="panel okbox"><h3>${t('print_ready')}</h3><div class="row">${t('print_ready_sub')}<span class="grow"></span>
      <button class="btn" id="prEditAll">${t('print_edit_all')}</button></div></div>`}
    <div class="row" style="margin-bottom:16px">${todo.length ? `<label class="mut" for="prAll">${t('print_all')}</label>
      <select id="prAll">${same ? '' : '<option selected disabled>—</option>'}${opts(same ? first : null)}</select>` : ''}
      <span class="mut" id="prSum">${summary()}</span><span class="grow"></span>
      ${P.album.dir ? `<button class="btn ${todo.length ? '' : 'primary'}" id="prOpen">${icon('folder', 15)} ${revealLabel()}</button>` : ''}
      ${todo.length ? `<button class="btn primary" id="prGo" ${state.busy ? 'disabled' : ''}>${t('print_do', shots(todo.length))}</button>` : ''}</div>
    <p class="mut" id="prWarns">${warn()}</p>
    <div class="grid prgrid">${items.map((r, i) => { const d = pick(r).done, off = d ? 'disabled' : ''; return `<div class="prc" data-i="${i}">
      <div class="cell"><img data-path="${esc(r.path)}" alt=""><span class="fname">${esc(r.folder)} · ${esc(r.name)}</span><span class="marks">${printMarks(r, pick(r).format)}</span>
        ${d ? `<span class="tag">${t('print_copied')}</span><button class="btn predit">${t('print_edit')}</button>` : `<button class="prx" title="${t('print_remove')}">✕</button>`}</div>
      <div class="prctl"><select ${off} title="${t('print_size')}">${opts(pick(r).format)}</select>
        <span class="step" title="${t('print_copies')}"><button ${off} data-d="-1">−</button><b>${pick(r).copies}</b><button ${off} data-d="1">+</button></span></div></div>`; }).join('')}</div>`;
  back();
  lazyThumbs(main, 640);
  const changed = () => { savePrint(); $('#prSum', main).textContent = summary(); $('#prWarns', main).textContent = warn(); };
  $('#prAll', main)?.addEventListener('change', e => { todo.forEach(r => (pick(r).format = e.target.value)); savePrint(); render(); });
  $('#prGo', main)?.addEventListener('click', () => exportPrint(todo));
  $('#prOpen', main)?.addEventListener('click', () => opener.revealItemInDir([state.lib, '_print', P.album.dir].join('/')).catch(showError));
  const reopen = recs => task('print', t('task_print'), async () => {
    await printSaving;
    await invoke('reopen_print', { library: state.lib, id: P.album.id, keys: recs.map(r => relPath(r.path)) });
    await loadPrint();
  });
  $('#prEditAll', main)?.addEventListener('click', () => reopen(items));
  main.querySelectorAll('.prc').forEach(el => {
    const r = items[+el.dataset.i], k = relPath(r.path);
    $('.cell', el).onmouseenter = () => (hoverPath = r.path);
    $('.prctl select', el).onchange = e => { pick(r).format = e.target.value; $('.marks', el).innerHTML = printMarks(r, e.target.value); changed(); };
    el.querySelectorAll('.step button').forEach(b => (b.onclick = () => {
      pick(r).copies = clamp(pick(r).copies + +b.dataset.d, 1, 99);
      $('.step b', el).textContent = pick(r).copies;
      changed();
    }));
    if (pick(r).done) { $('.predit', el).onclick = () => reopen([r]); return; }
    $('.prx', el).onclick = () => {
      const was = pick(r), album = P.album;
      const put = on => {
        if (on) { P.picks.set(k, was); P.skipped.delete(k); } else { P.picks.delete(k); P.skipped.add(k); }
        P.memo = null;
        P.swipe = null;
        savePrint();
        render();
      };
      put(false);
      const tEl = toast(`${esc(r.name)}: ${t('print_removed')} <button class="btn" id="tUndo">${t('undo')}</button>`, 8000);
      $('#tUndo', tEl).onclick = () => { $('#toast').hidden = true; if (state.print === P && P.album === album) put(true); };
    };
  });
}

function exportPrint(recs) {
  const P = state.print;
  const items = recs.map(r => ({ path: r.path, date: r.ts == null ? null : new Date(r.ts * 1000).toISOString().slice(0, 10), ...P.picks.get(relPath(r.path)) }));
  return task('print', t('task_print'), async () => {
    await printSaving;
    const rep = await invoke('export_print', { library: state.lib, id: P.album.id, items });
    await loadPrint();
    if (rep.failed.length) showError(`${t('print_failed', files(rep.failed.length))}: ${rep.failed[0]}`);
    else {
      const el = toast(`${t('print_done', shots(rep.copied), gb(rep.bytes))} <button class="btn" id="tReveal">${t('show')}</button>`, 20000);
      $('#tReveal', el).onclick = () => opener.revealItemInDir(rep.dir);
    }
  });
}

// ---------- moves ----------

// `after` records the applied decisions while the move still counts as running, so no redraw comes in between.
function applyMoves(kind, paths, after) {
  if (!paths.length) return;
  const folder = folderFor(kind);
  return task('move', t('task_move'), async () => {
    const n = await invoke('move_to_review', { library: state.lib, folder, paths });
    after?.();
    const gone = new Set(paths);
    if (state.recs) state.recs = state.recs.filter(r => !gone.has(r.path));
    state.dupes.groups = [];
    state.blurry.stale = true;
    state.review.items = null;
    const dir = await invoke('review_dir', { library: state.lib, folder });
    const el = toast(`${t('moved', files(n), esc(folder))} <button class="btn" id="tReveal">${t('show')}</button><button class="btn" id="tUndo">${t('undo')}</button>`, 12000);
    $('#tReveal', el).onclick = () => opener.revealItemInDir(dir);
    $('#tUndo', el).onclick = undo;
    loadReview().then(updateNav).catch(() => {});
    return true;
  });
}

function undo() {
  $('#toast').hidden = true;
  return task('undo', t('task_undo'), async () => {
    const n = await invoke('undo_last', { library: state.lib });
    state.recs = null;
    state.review.items = null;
    state.dupes.groups = [];
    state.blurry.stale = true;
    toast(t('returned', files(n)));
    await analyzeLib();
    loadReview().then(updateNav).catch(() => {});
  });
}

// ---------- review folders ----------

async function loadReview() {
  state.review.items = await invoke('list_review', { library: state.lib });
  state.review.sel.clear();
}

async function viewReview(main) {
  const R = state.review;
  const title = t('review_title'), sub = t('review_sub');
  if (!R.items) {
    main.innerHTML = `<h1>${title}</h1><p class="sub">${sub}</p><div class="empty"><span class="spin"></span></div>`;
    try { await loadReview(); } catch (e) { return showError(e); }
    if (state.view !== 'review') return;
    updateNav();
  }
  const dirs = [...new Set(R.items.map(i => i.dir))];
  if (!dirs.length) {
    main.innerHTML = `<h1>${title}</h1><p class="sub">${sub}</p><div class="empty"><div class="big">${icon('check', 54)}</div><h2>${t('review_empty')}</h2></div>`;
    return;
  }
  if (!dirs.includes(R.dir)) { R.dir = dirs[0]; R.folder = '*'; }
  const ofDir = R.items.filter(i => i.dir === R.dir);
  const fl = [...new Set(ofDir.map(i => i.folder))].sort((a, b) => a.localeCompare(b, LANG, { numeric: true }));
  if (R.folder !== '*' && !fl.includes(R.folder)) R.folder = '*';
  const shown = ofDir.filter(i => R.folder === '*' || i.folder === R.folder);
  const sum = a => a.reduce((s, i) => s + i.size + i.raw_size, 0);
  const selIn = () => [...R.sel].filter(p => ofDir.some(i => i.path === p));
  main.innerHTML = `<h1>${title}</h1><p class="sub">${sub}</p>
    <div class="chips">${dirs.map(d => {
      const a = R.items.filter(i => i.dir === d);
      return `<div class="chip ${d === R.dir ? 'on' : ''}" data-dir="${esc(d)}" title="${esc(d)}">${esc(kindLabel(a[0].kind))} · ${shots(a.length)} · ${gb(sum(a))}</div>`;
    }).join('')}</div>
    <div class="row" style="margin-bottom:16px">
      <select id="rfolder"><option value="*">${t('all_folders', ofDir.length)}</option>${fl.map(f =>
        `<option value="${esc(f)}" ${f === R.folder ? 'selected' : ''}>${esc(f)} (${ofDir.filter(i => i.folder === f).length})</option>`).join('')}</select>
      <span class="mut">${t('with_raw', gb(sum(shown)))}</span><span class="grow"></span>
      <button class="btn" id="rall">${shown.every(i => R.sel.has(i.path)) ? t('sel_none') : t('sel_all')}</button>
      <button class="btn" id="rshow">${revealLabel()}</button>
      <button class="btn" id="rswipe" ${shown.length && !state.busy ? '' : 'disabled'}>${t('review_swipe', shots(shown.length))}</button>
      <button class="btn primary" id="rback" ${selIn().length && !state.busy ? '' : 'disabled'}>${t('restore_n', shots(selIn().length))}</button>
    </div>
    <div class="grid">${shown.map(i => `
      <div class="cell ${R.sel.has(i.path) ? 'back' : ''}" data-path="${esc(i.path)}">
        <img data-path="${esc(i.path)}" alt=""><span class="tag">${R.sel.has(i.path) ? t('back_tag') : esc(i.folder)}</span>
        <span class="fname">${esc(i.name)}${i.raws ? ' + RAW' : ''}</span></div>`).join('')}</div>
    <div class="rv-foot"><span><kbd>${t('h_click')}</kbd> ${t('h_select')}</span><span><kbd>${t('h_dbl')}</kbd> ${t('h_open')}</span>
      <span><kbd>Z</kbd> ${t('h_hold')}</span></div>`;
  lazyThumbs(main, 640);
  main.querySelectorAll('.chip[data-dir]').forEach(c => (c.onclick = () => { R.dir = c.dataset.dir; R.folder = '*'; render(); }));
  $('#rfolder', main).onchange = e => { R.folder = e.target.value; render(); };
  $('#rall', main).onclick = () => {
    const all = shown.every(i => R.sel.has(i.path));
    shown.forEach(i => (all ? R.sel.delete(i.path) : R.sel.add(i.path)));
    render();
  };
  $('#rshow', main).onclick = async () => {
    const dir = await invoke('review_dir', { library: state.lib, folder: R.dir });
    opener.revealItemInDir(R.folder === '*' ? dir : dir + '/' + R.folder);
  };
  $('#rback', main).onclick = () => restoreSelected(selIn());
  $('#rswipe', main).onclick = () => startReviewSwipe(shown);
  main.querySelectorAll('.cell').forEach(el => {
    const p = el.dataset.path;
    el.onclick = () => {
      R.sel.has(p) ? R.sel.delete(p) : R.sel.add(p);
      const on = R.sel.has(p);
      el.classList.toggle('back', on);
      el.querySelector('.tag').textContent = on ? t('back_tag') : R.items.find(i => i.path === p).folder;
      const n = selIn().length, b = $('#rback', main);
      b.textContent = t('restore_n', shots(n));
      b.disabled = !n || state.busy;
    };
    el.ondblclick = () => opener.openPath(p);
    el.onmouseenter = () => (hoverPath = p);
  });
}

function restoreSelected(paths) {
  if (!paths.length) return;
  return task('restore', t('task_restore'), async () => {
    const n = await invoke('restore_from_review', { library: state.lib, paths });
    await loadReview();
    const el = toast(`${t('returned_home', files(n))} <button class="btn" id="tUndo">${t('undo')}</button>`, 12000);
    $('#tUndo', el).onclick = undo;
    render();
    state.dupes.groups = [];
    state.blurry.stale = true;
    if (state.recs) await analyzeLib();
  });
}

// Swipe through a review folder: → returns the shot (and its RAW) to the library, ← leaves it in review.
function startReviewSwipe(items) {
  state.rswipe = {
    items: items.map(i => ({ path: i.path, name: i.name, folder: i.folder })),
    i: 0,
    dec: new Map(),
    outLabel: t('stamp_stay'),
    outHint: t('h_stay'),
    keepLabel: t('stamp_return'),
    keepHint: t('h_return'),
  };
  go('rswipe');
}

function viewRSwipe(main) {
  const S = state.rswipe;
  if (S && !S.items.length && state.busy) {
    main.innerHTML = `<h1>${t('rs_title')}</h1><div class="empty"><span class="spin"></span><h2>${t('task_restore')}</h2></div>`;
    return;
  }
  if (!S?.items.length) { state.rswipe = null; state.view = 'review'; return viewReview(main); }
  main.classList.add('fill');
  const back = swipeKept(S).length, stay = S.dec.size - back;
  const head = `<div class="rv-head"><button class="btn" id="rsBack">${t('back_to_review')}</button><b>${t('rs_title')}</b>
      ${S.i < S.items.length ? `<span class="mut">${t('shot_n', S.i + 1, S.items.length)}</span>` : ''}
      ${tally(stay, back)}
      <span class="grow"></span>
      ${S.i < S.items.length && back ? `<button class="btn" id="apply">${t('return_now', back)}</button>` : ''}</div>
      ${progressBar(S.i, S.items.length)}`;
  const bind = () => {
    $('#rsBack', main).onclick = () => go('review');
    $('#apply', main)?.addEventListener('click', applyRSwipe);
  };
  if (S.i >= S.items.length) {
    main.innerHTML = `${head}<div class="empty"><div class="big">🎉</div><h2>${t('all_seen_n', shots(S.items.length))}</h2>
      <p>${back ? t('rs_end', shots(back), shots(stay)) : t('rs_nothing')}</p>
      <div class="row" style="justify-content:center;margin-top:16px">
        <button class="btn" id="back1">${t('back_last')}</button>
        <button class="btn primary" id="done" ${state.busy ? 'disabled' : ''}>${back ? t('restore_n', shots(back)) : t('done')}</button>
      </div></div>`;
    bind();
    $('#back1', main).onclick = () => swipeBack(S);
    $('#done', main).onclick = applyRSwipe;
    return;
  }
  main.innerHTML = head + swipeStage(S);
  bind();
  swipeBind(main, S);
}
function applyRSwipe() {
  const S = state.rswipe, back = swipeKept(S);
  // Keep the undecided tail so the pass can continue after an early apply.
  const done = new Set(S.items.slice(0, S.i).map(r => r.path));
  S.items = S.items.filter(r => !done.has(r.path));
  S.i = 0;
  S.dec = new Map();
  if (!back.length) { if (S.items.length) render(); else go('review'); return; }
  return restoreSelected(back).then(() => { if (!S.items.length) go('review'); });
}

// ---------- gallery ----------

const relPath = p => (p.startsWith(state.lib) ? p.slice(state.lib.length).replace(/^[\\/]/, '') : p);
const isStar = p => state.stars.has(relPath(p));
async function loadStars() {
  state.stars = new Set(await invoke('get_stars', { library: state.lib }).catch(() => []));
}
async function setStars(paths, on) {
  try {
    state.stars = new Set(await invoke('set_stars', { library: state.lib, paths, on }));
    backupState();
  } catch (e) { showError(e); }
  render();
}
const toggleStar = path => setStars([path], !isStar(path));

// Ratings and colour labels, mirrored to XMP sidecars by the backend.
const LABELS = { Red: '#e63e35', Yellow: '#e8b923', Green: '#4caf50', Blue: '#3b82c4', Purple: '#8e5cc2' };
const metaOf = p => state.meta[relPath(p)] || {};
async function loadMeta() {
  state.meta = await invoke('get_meta', { library: state.lib }).catch(() => ({}));
}
async function setMeta(paths, rating, label) {
  try {
    state.meta = await invoke('set_meta', { library: state.lib, paths, rating, label });
    backupState();
  } catch (e) { showError(e); }
  render();
}
const stars5 = r => (r ? '★'.repeat(r) : '');
function rateKey(k, paths) {
  if (/^[0-5]$/.test(k)) { setMeta(paths, +k, null); return true; }
  const lab = { 6: 'Red', 7: 'Yellow', 8: 'Green', 9: 'Blue' }[k];
  if (lab) {
    const all = paths.every(p => metaOf(p).label === lab);
    setMeta(paths, null, all ? '' : lab);
    return true;
  }
  return false;
}
function rateControls(paths, idp) {
  const cur = paths.length === 1 ? metaOf(paths[0]) : {};
  return `<span class="rate" id="${idp}rate">${[1, 2, 3, 4, 5].map(n =>
      `<button data-r="${n}" class="${(cur.rating || 0) >= n ? 'on' : ''}" title="${t('h_rate')} ${n}">★</button>`).join('')}
      <button data-r="0" class="clr" title="${t('clear_rating')}">✕</button></span>
    <span class="labs" id="${idp}labs">${Object.entries(LABELS).map(([n, c]) =>
      `<button data-l="${n}" class="${cur.label === n ? 'on' : ''}" style="--c:${c}" title="${t('label_' + n)}"></button>`).join('')}
      <button data-l="" class="clr" title="${t('clear_label')}">✕</button></span>`;
}
function bindRate(root, idp, paths) {
  root.querySelectorAll(`#${idp}rate [data-r]`).forEach(b => (b.onclick = () => setMeta(paths, +b.dataset.r, null)));
  root.querySelectorAll(`#${idp}labs [data-l]`).forEach(b => (b.onclick = () => setMeta(paths, null, b.dataset.l)));
}

// Capture-time shift for chosen shots.
function openShift(paths) {
  const el = document.createElement('div');
  el.className = 'modal-bg';
  el.innerHTML = `<div class="modal"><h3>${t('shift_title', shots(paths.length))}</h3>
    <div class="row">${t('clock_shift')}
      <select id="sSign"><option value="1">+</option><option value="-1">−</option></select>
      <input type="number" id="sH" min="0" max="999" value="0" class="num"> ${t('hours')}
      <input type="number" id="sM" min="0" max="59" value="0" class="num"> ${t('minutes')}</div>
    <div class="mut small" id="sPrev" style="margin:10px 0"></div>
    <div class="mut small">${t('shift_note')}</div>
    <div class="row" style="justify-content:flex-end;margin-top:16px">
      <button class="btn" id="sCancel">${t('cancel')}</button><button class="btn primary" id="sGo">${t('shift_apply')}</button></div></div>`;
  document.body.appendChild(el);
  const first = galleryItems().find(i => i.path === paths[0]);
  const secs = () => +$('#sSign', el).value * ((+$('#sH', el).value || 0) * 3600 + (+$('#sM', el).value || 0) * 60);
  const fmt = ts => fmtTs(ts, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const prev = () => { if (first) $('#sPrev', el).textContent = `${fmt(first.ts)} → ${fmt(first.ts + secs())}`; };
  ['#sSign', '#sH', '#sM'].forEach(id => ($(id, el).oninput = prev));
  prev();
  const close = () => el.remove();
  $('#sCancel', el).onclick = close;
  el.onclick = e => { if (e.target === el) close(); };
  $('#sGo', el).onclick = () => {
    const s = secs();
    close();
    if (!s) return;
    task('move', t('task_move'), async () => {
      const n = await invoke('shift_time', { library: state.lib, paths, seconds: s });
      await analyzeLib();
      state.videos = null;
      state.gallery.sel.clear();
      state.gallery.open = null;
      const el2 = toast(`${n ? t('shifted', files(n)) : t('shifted0')} <button class="btn" id="tUndo">${t('undo')}</button>`, 12000);
      $('#tUndo', el2).onclick = undo;
    });
  };
}

// Photos come from the analysis records (one per shot, RAW-only included), videos from their own listing.
let galleryMemo = { recs: null, videos: null, items: [] };
function galleryItems() {
  if (galleryMemo.recs !== state.recs || galleryMemo.videos !== state.videos || galleryMemo.meta !== state.meta) {
    // Capture times include the user's corrections (camera clock off).
    const shift = p => metaOf(p).shift || 0;
    const items = (state.recs || []).map(r => ({ path: r.path, folder: r.folder, name: r.name, ts: (r.ts ?? r.mtime) + shift(r.path), vertical: r.vertical, rec: r }))
      .concat((state.videos || []).map(v => ({ path: v.path, folder: v.folder, name: v.name, ts: v.mtime + shift(v.path), video: true })));
    // Display order: newest day first, shots inside a day in shooting order (RAW-only shots join their day).
    const dayOf = it => it.folder.replace(/ RAW$/, ''), start = {};
    items.forEach(it => { const d = dayOf(it); start[d] = Math.min(start[d] ?? Infinity, it.ts); });
    items.sort((a, b) => start[dayOf(b)] - start[dayOf(a)] || dayOf(a).localeCompare(dayOf(b)) || a.ts - b.ts || a.name.localeCompare(b.name));
    galleryMemo = { recs: state.recs, videos: state.videos, meta: state.meta, items };
  }
  return galleryMemo.items;
}
// Stacks (optional): a burst shows as its sharpest shot with a count; clicking the count expands it.
let stackMemo = { recs: null, of: new Map() };
function stackOf(path) {
  if (stackMemo.recs !== state.recs) {
    const of = new Map();
    findBursts(state.recs || []).forEach(g => g.items.forEach(r => of.set(r.path, g)));
    stackMemo = { recs: state.recs, of };
  }
  return stackMemo.of.get(path);
}
const stacksOn = () => ls('stacks') === '1';

function galleryShown() {
  const G = state.gallery;
  G.expanded ||= new Set();
  return galleryItems().filter(it => {
    if (!((G.scope === '*' || it.folder.replace(/ RAW$/, '') === G.scope) &&
      (G.filter === 'all' || (G.filter === 'stars' ? isStar(it.path) : it.video)) &&
      (!G.rating || (metaOf(it.path).rating || 0) >= G.rating) &&
      (!G.label || (G.label === 'none' ? !metaOf(it.path).label : metaOf(it.path).label === G.label)))) return false;
    if (!stacksOn() || it.video) return true;
    const g = stackOf(it.path);
    return !g || g.best === it.path || G.expanded.has(g.key);
  });
}
const fmtTs = (ts, o) => new Date(ts * 1000).toLocaleDateString(LANG, { timeZone: 'UTC', ...o });

// Justified layout computed up front; only the tiles near the viewport exist in the DOM, so the gallery stays
// fast with tens of thousands of shots.
const G_GAP = 4, G_HEAD = 44, G_DAYGAP = 18;
function galleryLayout(shown, width, h) {
  const out = [], aspect = it => (it.video ? 16 / 9 : it.vertical ? 2 / 3 : 3 / 2);
  let y = 0, i = 0;
  while (i < shown.length) {
    const day = shown[i].folder.replace(/ RAW$/, '');
    let j = i;
    while (j < shown.length && shown[j].folder.replace(/ RAW$/, '') === day) j++;
    out.push({ head: true, day, n: j - i, ts: shown[i].ts, y, h: G_HEAD });
    y += G_HEAD;
    let row = [];
    const flush = last => {
      const sum = row.reduce((t, k) => t + aspect(shown[k]), 0);
      const rh = last ? Math.min(h, (width - G_GAP * (row.length - 1)) / sum) : (width - G_GAP * (row.length - 1)) / sum;
      let x = 0;
      row.forEach(k => { const w = aspect(shown[k]) * rh; out.push({ i: k, x, y, w, h: rh }); x += w + G_GAP; });
      y += rh + G_GAP;
      row = [];
    };
    for (let k = i; k < j; k++) {
      row.push(k);
      const sum = row.reduce((t, q) => t + aspect(shown[q]), 0);
      if (sum * h + G_GAP * (row.length - 1) >= width) flush(false);
    }
    if (row.length) flush(true);
    y += G_DAYGAP;
    i = j;
  }
  return { cells: out, height: y };
}

let galleryView = null;
function viewGallery(main) {
  const G = state.gallery, title = t('gallery_title');
  if (!state.recs) return needAnalysis(main, title, '');
  if (!state.videos) {
    invoke('list_videos', { library: state.lib }).then(v => { state.videos = v; if (state.view === 'gallery') render(); }).catch(() => {});
    state.videos = [];
  }
  const shown = galleryShown();
  if (G.compare) return viewCompare(main);
  if (G.open != null) return viewViewer(main, shown);
  const h = +ls('gsize', '180');
  const photos = shown.filter(i => !i.video).length, vids = shown.length - photos;
  const days4sel = [...new Set(galleryItems().map(i => i.folder.replace(/ RAW$/, '')))].sort((a, b) => a.localeCompare(b, LANG, { numeric: true }));
  const keepScroll = galleryView?.main === main && state.view === 'gallery' ? main.scrollTop : 0;
  main.innerHTML = `<div class="g-top"><h1>${title}</h1><span class="mut">${t('g_count', photos && shots(photos), vids && t('videos', vids))}</span>
      <span class="grow"></span>
      <select id="gscope"><option value="*">${t('scope_all')}</option>${days4sel.map(d => `<option value="${esc(d)}" ${d === G.scope ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select>
      <div class="seg">${['all', 'stars', 'videos'].map(f => `<button data-f="${f}" class="${G.filter === f ? 'on' : ''}">${t('g_' + f)}</button>`).join('')}</div>
      <select id="grate"><option value="0">${t('rating_any')}</option>${[1, 2, 3, 4, 5].map(n => `<option value="${n}" ${G.rating === n ? 'selected' : ''}>${t('rating_min', n)}</option>`).join('')}</select>
      <select id="glabel"><option value="">${t('label_any')}</option>${Object.keys(LABELS).map(n => `<option value="${n}" ${G.label === n ? 'selected' : ''}>${t('label_' + n)}</option>`).join('')}<option value="none" ${G.label === 'none' ? 'selected' : ''}>${t('label_none')}</option></select>
      <label class="tgl" title="${t('stacks_hint')}"><input type="checkbox" id="gstacks" ${stacksOn() ? 'checked' : ''}> ${t('stacks')}</label>
      <input type="range" id="gsize" min="110" max="340" step="10" value="${h}" title="${t('g_size')}">
      ${G.scope !== '*' && state.recs.some(r => r.folder === G.scope) ? `<button class="btn" id="gcull">${t('cull_this')}</button>` : ''}
      <button class="btn ${G.selecting ? 'on' : ''}" id="gselect">${t('g_select')}</button></div>
    ${shown.length ? '<div class="g-canvas" id="gcanvas"></div>' + selBar()
      : `<div class="empty"><div class="big">${icon(G.filter === 'stars' ? 'star' : 'gallery', 54)}</div><h2>${t('g_empty')}</h2>${G.filter === 'stars' ? t('g_empty_stars') : ''}</div>`}`;
  $('#gcull', main)?.addEventListener('click', () => cullFolder(G.scope));
  $('#gscope', main).onchange = e => { G.scope = e.target.value; render(); };
  $('#grate', main).onchange = e => { G.rating = +e.target.value; render(); };
  $('#glabel', main).onchange = e => { G.label = e.target.value; render(); };
  $('#gstacks', main).onchange = e => { lsSet('stacks', e.target.checked ? '1' : '0'); render(); };
  main.querySelectorAll('[data-f]').forEach(b => (b.onclick = () => { G.filter = b.dataset.f; render(); }));
  main.classList.toggle('selecting', G.selecting || G.sel.size > 0);
  $('#gselect', main).onclick = () => { G.selecting = !G.selecting; if (!G.selecting) G.sel.clear(); render(); };
  bindSelBar(main, shown);
  const canvas = $('#gcanvas', main);
  if (!canvas) { galleryView = null; return; }

  const V = (galleryView = { main, canvas, shown, h, els: new Map(), layout: null });
  const relayout = () => {
    V.layout = galleryLayout(shown, canvas.clientWidth, V.h);
    canvas.style.height = V.layout.height + 'px';
    V.els.forEach(el => el.remove());
    V.els.clear();
    paint();
  };
  const tileSize = () => (V.h > 220 ? 800 : 480);
  const makeTile = c => {
    if (c.head) {
      const el = document.createElement('div');
      el.className = 'g-h';
      el.innerHTML = `<b>${esc(c.day)}</b><span class="mut">${fmtTs(c.ts, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })} · ${c.n}</span>`;
      return el;
    }
    const it = shown[c.i], m = metaOf(it.path), g = stacksOn() && !it.video ? stackOf(it.path) : null;
    const el = document.createElement('div');
    el.className = `gt ${it.video ? 'vid' : ''} ${G.sel.has(it.path) ? 'sel' : ''}`;
    el.dataset.i = c.i;
    el.innerHTML = `<span class="gck">${icon('check', 14)}</span><img data-path="${esc(it.path)}" alt="">
      ${it.video ? `<span class="gv">${icon('play', 22)}</span>` : ''}
      ${isStar(it.path) ? `<span class="gs">${icon('star', 14)}</span>` : ''}
      ${m.rating ? `<span class="gr">${stars5(m.rating)}</span>` : ''}
      ${m.label ? `<span class="gl" style="background:${LABELS[m.label]}"></span>` : ''}
      ${g && g.best === it.path ? `<button class="gstack ${G.expanded.has(g.key) ? 'open' : ''}" data-k="${esc(g.key)}">×${g.items.length}</button>` : ''}`;
    setThumb(el.querySelector('img'), tileSize());
    el.onclick = e => {
      const sb = e.target.closest('.gstack');
      if (sb) { G.expanded.has(sb.dataset.k) ? G.expanded.delete(sb.dataset.k) : G.expanded.add(sb.dataset.k); return render(); }
      const i = c.i;
      // Shift picks a range from the last clicked tile, ⌘/Ctrl toggles one; in selection mode a plain click toggles too.
      if (e.shiftKey && G.anchor != null) {
        const [a, b] = [Math.min(G.anchor, i), Math.max(G.anchor, i)];
        shown.slice(a, b + 1).forEach(x => G.sel.add(x.path));
      } else if (e.metaKey || e.ctrlKey || G.selecting || G.sel.size) {
        G.sel.has(it.path) ? G.sel.delete(it.path) : G.sel.add(it.path);
        G.anchor = i;
      } else {
        G.anchor = i;
        return it.video ? opener.openPath(it.path) : openViewer(i);
      }
      refreshSel(main, shown);
    };
    el.onmouseenter = () => (hoverPath = it.path);
    return el;
  };
  const paint = () => {
    if (!V.layout || !canvas.isConnected) return;
    const top = main.scrollTop - canvas.offsetTop - 900, bottom = main.scrollTop - canvas.offsetTop + main.clientHeight + 900;
    const want = new Set();
    V.layout.cells.forEach((c, k) => {
      if (c.y + c.h < top || c.y > bottom) return;
      want.add(k);
      if (V.els.has(k)) return;
      const el = makeTile(c);
      Object.assign(el.style, { position: 'absolute', top: c.y + 'px', left: (c.x || 0) + 'px', width: c.head ? '100%' : c.w + 'px', height: c.h + 'px' });
      canvas.appendChild(el);
      V.els.set(k, el);
    });
    V.els.forEach((el, k) => { if (!want.has(k)) { el.remove(); V.els.delete(k); } });
  };
  V.paint = paint;
  let raf = 0;
  main.onscroll = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(); }); };
  V.ro?.disconnect();
  V.ro = new ResizeObserver(() => { if (canvas.isConnected) relayout(); });
  V.ro.observe(canvas);
  relayout();
  $('#gsize', main).oninput = e => { lsSet('gsize', e.target.value); V.h = +e.target.value; relayout(); };
  if (G.scrollTo != null) {
    const c = V.layout.cells.find(c => c.i === G.scrollTo);
    if (c) main.scrollTop = canvas.offsetTop + c.y - main.clientHeight / 2 + c.h / 2;
    G.scrollTo = null;
  } else if (keepScroll) main.scrollTop = keepScroll;
  paint();
}

// Selection bar; updated in place so ticking tiles in a big library doesn't re-render the grid.
function selBar() {
  const G = state.gallery, n = G.sel.size;
  if (!n && !G.selecting) return '';
  const paths = [...G.sel], allStar = n && paths.every(isStar);
  return `<div class="selbar" id="selbar"><b>${t('g_selected', fmtN(n))}</b>
    <button class="btn" id="sStar" ${n ? '' : 'disabled'}>${icon('star', 15)} ${allStar ? t('g_unstar_sel') : t('g_star_sel')}</button>
    <button class="btn" id="sCompare" title="${t('cmp_hint')}" ${canCompare() ? '' : 'disabled'}>${t('g_compare')}</button>
    ${n ? rateControls(paths, 's') : ''}
    <button class="btn" id="sTime" ${n && !state.busy ? '' : 'disabled'}>${t('g_time')}</button>
    <button class="btn" id="sReject" ${n && !state.busy ? '' : 'disabled'}>${t('g_reject_sel')}</button>
    ${shareButtons('s', n)}
    <button class="btn" id="sReveal" ${n ? '' : 'disabled'}>${revealLabel()}</button>
    <button class="btn" id="sAll">${t('sel_all')}</button>
    <button class="btn" id="sNone">${t('sel_none')}</button>
    <span class="mut small"><kbd>Shift</kbd> ${t('h_range')} · <kbd>${IS_MAC ? '⌘' : 'Ctrl'}</kbd> ${t('h_one')} · <kbd>${IS_MAC ? '⌘' : 'Ctrl'}A</kbd> ${t('h_all')}</span></div>`;
}
function bindSelBar(main, shown) {
  const G = state.gallery, bar = $('#selbar', main);
  if (!bar) return;
  $('#sStar', bar).onclick = () => { const p = [...G.sel]; setStars(p, !p.every(isStar)); };
  $('#sReject', bar).onclick = () => applyMoves('rejects', [...G.sel])?.then(() => { G.sel.clear(); G.selecting = false; render(); });
  $('#sCompare', bar).onclick = () => { G.compare = [...G.sel]; resetZoom(); render(); };
  $('#sReveal', bar).onclick = () => revealFiles([...G.sel]);
  bindShare(bar, 's', () => [...G.sel]);
  $('#sTime', bar).onclick = () => openShift([...G.sel]);
  bindRate(bar, 's', [...G.sel]);
  $('#sAll', bar).onclick = () => { shown.forEach(x => G.sel.add(x.path)); refreshSel(main, shown); };
  $('#sNone', bar).onclick = () => { G.sel.clear(); G.selecting = false; render(); };
}
function refreshSel(main, shown) {
  const G = state.gallery;
  main.querySelectorAll('.gt').forEach(el => el.classList.toggle('sel', G.sel.has(shown[+el.dataset.i]?.path)));
  main.classList.toggle('selecting', G.selecting || G.sel.size > 0);
  $('#selbar', main)?.remove();
  main.insertAdjacentHTML('beforeend', selBar());
  bindSelBar(main, shown);
}
// ⌘A selects everything shown, Esc clears the selection. Returns true when the key was handled.
function galleryKey(e) {
  const G = state.gallery;
  if ((e.metaKey || e.ctrlKey) && e.code === 'KeyC' && G.sel.size && !getSelection().toString()) {
    e.preventDefault();
    copyFiles([...G.sel]);
    return true;
  }
  if ((e.metaKey || e.ctrlKey) && e.code === 'KeyA') {
    e.preventDefault();
    const shown = galleryShown();
    shown.forEach(x => G.sel.add(x.path));
    refreshSel($('#main'), shown);
    return true;
  }
  if (!e.metaKey && !e.ctrlKey && G.sel.size && !$('.modal-bg') && rateKey(e.key, [...G.sel])) return true;
  if (e.key === 'Escape' && (G.sel.size || G.selecting)) {
    G.sel.clear();
    G.selecting = false;
    render();
    return true;
  }
  return false;
}

// ----- 2–4 chosen shots side by side with one zoom

const canCompare = () => {
  const { sel } = state.gallery;
  return sel.size >= 2 && sel.size <= 4 && state.recs.filter(r => sel.has(r.path)).length === sel.size;
};
function closeCompare() {
  state.gallery.compare = null;
  resetZoom();
  render();
}
function viewCompare(main) {
  const G = state.gallery, items = G.compare.map(p => state.recs.find(r => r.path === p)).filter(Boolean);
  if (items.length < 2) { G.compare = null; return viewGallery(main); }
  if (!items.some(r => r.path === hoverPath)) hoverPath = items[0].path;
  main.classList.add('fill');
  main.innerHTML = `<div class="rv-head"><button class="btn" id="cBack">←</button><b>${t('g_compare')}</b></div>
    <div class="rv-stage">${items.map((r, j) => `<div class="cmp">
      <div class="shot zoom keep" data-j="${j}"><img class="zimg" data-path="${esc(r.path)}" alt=""><span class="zbadge"></span>
        <span class="fname">${esc(r.folder)} · ${esc(r.name)}</span></div>
      <div class="cmp-ctl">${rateControls([r.path], 'c' + j)}
        <button class="btn ${isStar(r.path) ? 'starred' : ''}" data-star="${j}" title="${isStar(r.path) ? t('v_unstar') : t('v_star')}">${icon('star', 15)}</button>
        <button class="btn" data-out="${j}" ${state.busy ? 'disabled' : ''}>${t('g_reject_sel')}</button></div></div>`).join('')}</div>
    <div class="rv-foot"><span><kbd>${t('h_wheel')}</kbd> ${t('h_zoom_sync')}</span><span><kbd>${t('h_click')}</kbd> ${t('h_1to1')}</span>
      <span><kbd>1</kbd>–<kbd>5</kbd> ${t('h_rate')}</span><span><kbd>6</kbd>–<kbd>9</kbd> ${t('h_label')}</span><span><kbd>F</kbd> ${t('h_star')}</span>
      <span>${t('cmp_keys')}</span><span><kbd>Esc</kbd> ${t('h_close')}</span></div>`;
  fillThumbs(main, 1400);
  const boxes = [...main.querySelectorAll('.zoom')], apply = bindZoom(boxes);
  viewerZoom = { box: boxes[0], apply };
  const mark = () => boxes.forEach((b, j) => b.classList.toggle('cur', items[j].path === hoverPath));
  mark();
  boxes.forEach((b, j) => {
    b.onmouseenter = () => { hoverPath = items[j].path; mark(); };
    b.onclick = () => zoom1to1(b, apply);
    bindRate(main, 'c' + j, [items[j].path]);
  });
  $('#cBack', main).onclick = closeCompare;
  main.querySelectorAll('[data-star]').forEach(b => (b.onclick = () => toggleStar(items[+b.dataset.star].path)));
  main.querySelectorAll('[data-out]').forEach(b => (b.onclick = () => {
    const p = items[+b.dataset.out].path;
    applyMoves('rejects', [p], () => { G.compare = G.compare.filter(x => x !== p); G.sel.delete(p); });
  }));
}

let viewerZoom = null;
function openViewer(i) {
  state.gallery.open = i;
  resetZoom();
  render();
}
function closeViewer() {
  state.gallery.scrollTo = state.gallery.open;
  state.gallery.open = null;
  resetZoom();
  render();
}
function stepViewer(d) {
  const shown = galleryShown().filter(i => !i.video);
  const G = state.gallery, all = galleryShown();
  const cur = all[G.open];
  let k = shown.indexOf(cur) + d;
  if (k < 0 || k >= shown.length) return;
  G.open = all.indexOf(shown[k]);
  keepZoom();
  render();
}
function viewViewer(main, shown) {
  const G = state.gallery;
  const it = shown[G.open];
  if (!it || it.video) { G.open = null; return viewGallery(main); }
  const photos = shown.filter(i => !i.video), k = photos.indexOf(it);
  main.classList.add('fill');
  hoverPath = it.path;
  const star = isStar(it.path);
  main.innerHTML = `<div class="viewer">
    <div class="rv-head"><button class="btn" id="vClose" title="${t('v_close')}">←</button>
      <b>${esc(it.name)}</b><span class="mut">${esc(it.folder)} · ${fmtTs(it.ts, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
      <span class="mut">${t('of', k + 1, photos.length)}</span><span class="grow"></span>
      ${rateControls([it.path], 'v')}
      <button class="btn ${star ? 'starred' : ''}" id="vStar" title="${star ? t('v_unstar') : t('v_star')}">${icon('star', 15)}</button>
      <button class="btn" id="vTime" ${state.busy ? 'disabled' : ''}>${t('g_time')}</button>
      ${shareButtons('v', 1, true)}
      <button class="btn" id="vReveal">${revealLabel()}</button>
      <button class="btn" id="vOpen">${t('v_open')}</button>
      <button class="btn" id="vReject" ${state.busy ? 'disabled' : ''}>${t('v_reject')}</button></div>
    <div class="v-stage zoom" id="vbox">
      <img class="zimg" data-path="${esc(it.path)}" alt="">
      <div class="exif" id="exif" ${exifOn() ? '' : 'hidden'}></div><span class="zbadge"></span>
      ${k > 0 ? '<button class="v-nav l" id="vPrev">‹</button>' : ''}${k < photos.length - 1 ? '<button class="v-nav r" id="vNext">›</button>' : ''}
    </div>
    <div class="rv-foot" style="justify-content:center"><span><kbd>←</kbd> <kbd>→</kbd> ${t('h_nav')}</span>
      <span><kbd>${t('h_wheel')}</kbd> ${t('h_zoom')}</span><span><kbd>${t('h_click')}</kbd> / <kbd>${t('h_space')}</kbd> ${t('h_1to1')}</span>
      <span><kbd>1</kbd>–<kbd>5</kbd> ${t('h_rate')}</span><span><kbd>6</kbd>–<kbd>9</kbd> ${t('h_label')}</span>
      <span><kbd>F</kbd> ${t('h_star')}</span><span><kbd>${IS_MAC ? '⌘' : 'Ctrl+'}C</kbd> ${t('copy').toLowerCase()}</span><span><kbd>I</kbd> ${t('h_info')}</span><span><kbd>⌫</kbd> ${t('h_reject')}</span><span><kbd>Esc</kbd> ${t('h_close')}</span></div>
  </div>`;
  const box = $('#vbox', main);
  fillThumbs(box, 1400);
  [photos[k - 1], photos[k + 1]].forEach(n => n && thumb(n.path, 1400));
  const apply = bindZoom([box]);
  viewerZoom = { box, apply };
  fillExif(it.rec || it);
  box.onclick = e => {
    if (e.target.closest('.v-nav')) return;
    const img = box.querySelector('img.zimg'), r = box.getBoundingClientRect();
    const u = clamp((e.clientX - r.left - img.offsetLeft) / img.offsetWidth, 0, 1);
    const v = clamp((e.clientY - r.top - img.offsetTop) / img.offsetHeight, 0, 1);
    zoom1to1(box, apply, Z.s > 1 ? null : u, Z.s > 1 ? null : v);
  };
  $('#vPrev', main)?.addEventListener('click', () => stepViewer(-1));
  $('#vNext', main)?.addEventListener('click', () => stepViewer(1));
  $('#vClose', main).onclick = closeViewer;
  $('#vStar', main).onclick = () => toggleStar(it.path);
  $('#vTime', main).onclick = () => openShift([it.path]);
  bindRate(main, 'v', [it.path]);
  $('#vReveal', main).onclick = () => revealFiles([it.path]);
  bindShare(main, 'v', () => [it.path]);
  $('#vOpen', main).onclick = () => opener.openPath(it.path);
  $('#vReject', main).onclick = () => rejectFromViewer(it);
}
function rejectFromViewer(it) {
  const G = state.gallery;
  const photos = galleryShown().filter(i => !i.video), k = photos.indexOf(it);
  const next = photos[k + 1] || photos[k - 1];
  applyMoves('rejects', [it.path])?.then(() => {
    const all = galleryShown();
    G.open = next ? all.findIndex(i => i.path === next.path) : null;
    if (G.open < 0) G.open = null;
    render();
  });
}

// ---------- map ----------
// A small slippy map over OpenStreetMap tiles (fetched only while this screen is open), with clustered pins.

const TILE = 256;
const project = ([lat, lon], z) => {
  const n = TILE * 2 ** z, s = Math.sin(lat * Math.PI / 180);
  return [(lon + 180) / 360 * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
};
let mapView = null;
function viewMap(main) {
  const title = t('nav_map');
  if (!state.recs) return needAnalysis(main, title, t('map_sub'));
  const pts = galleryItems().filter(it => it.rec?.gps);
  if (!pts.length) {
    main.innerHTML = `<h1>${title}</h1><p class="sub">${t('map_sub')}</p>
      <div class="empty"><div class="big">${icon('map', 54)}</div><h2>${t('map_none')}</h2>${t('map_none_sub')}</div>`;
    return;
  }
  main.classList.add('fill');
  main.innerHTML = `<div class="rv-head"><b>${title}</b><span class="mut">${t('map_count', shots(pts.length))}</span><span class="grow"></span>
      <span class="mut small">${t('map_sub')}</span></div>
    <div class="map" id="map"><div class="map-tiles"></div><div class="map-pins"></div>
      <div class="map-zoom"><button id="zin">+</button><button id="zout">−</button></div>
      <div class="map-attr">© <a href="https://www.openstreetmap.org/copyright" id="osm">OpenStreetMap</a></div></div>`;
  const box = $('#map', main), tiles = $('.map-tiles', box), pins = $('.map-pins', box);
  $('#osm', box).onclick = e => { e.preventDefault(); opener.openUrl?.('https://www.openstreetmap.org/copyright'); };
  const M = (mapView ||= {});
  if (!M.z) {
    const lats = pts.map(p => p.rec.gps[0]), lons = pts.map(p => p.rec.gps[1]);
    const bb = [[Math.max(...lats), Math.min(...lons)], [Math.min(...lats), Math.max(...lons)]];
    const W = box.clientWidth - 80, H = box.clientHeight - 80;
    let z = 16;
    while (z > 1) {
      const [a, b] = [project(bb[0], z), project(bb[1], z)];
      if (b[0] - a[0] <= W && b[1] - a[1] <= H) break;
      z--;
    }
    const [a, b] = [project(bb[0], z), project(bb[1], z)];
    Object.assign(M, { z, cx: (a[0] + b[0]) / 2, cy: (a[1] + b[1]) / 2 });
  }
  const draw = () => {
    const W = box.clientWidth, H = box.clientHeight, n = 2 ** M.z, x0 = M.cx - W / 2, y0 = M.cy - H / 2;
    let html = '';
    for (let tx = Math.floor(x0 / TILE); tx <= Math.floor((x0 + W) / TILE); tx++)
      for (let ty = Math.max(0, Math.floor(y0 / TILE)); ty <= Math.min(n - 1, Math.floor((y0 + H) / TILE)); ty++)
        html += `<img src="https://tile.openstreetmap.org/${M.z}/${((tx % n) + n) % n}/${ty}.png" style="left:${tx * TILE - x0}px;top:${ty * TILE - y0}px" alt="">`;
    tiles.innerHTML = html;
    // Cluster pins on a 56 px grid.
    const cells = new Map();
    pts.forEach(p => {
      const [x, y] = project(p.rec.gps, M.z), sx = x - x0, sy = y - y0;
      if (sx < -60 || sy < -60 || sx > W + 60 || sy > H + 60) return;
      const k = Math.floor(sx / 56) + ':' + Math.floor(sy / 56);
      const c = cells.get(k) || { x: 0, y: 0, items: [] };
      c.x += sx; c.y += sy; c.items.push(p);
      cells.set(k, c);
    });
    const list = [...cells.values()];
    pins.innerHTML = list.map((c, ci) => {
      const x = c.x / c.items.length, y = c.y / c.items.length;
      return `<div class="pin" data-c="${ci}" style="left:${x}px;top:${y}px"><img data-path="${esc(c.items[0].path)}" alt="">
        ${c.items.length > 1 ? `<span>${c.items.length}</span>` : ''}</div>`;
    }).join('');
    fillThumbs(pins, 160);
    pins.querySelectorAll('.pin').forEach(el => (el.onclick = e => {
      e.stopPropagation();
      const c = list[+el.dataset.c];
      if (c.items.length > 1 && M.z < 18) zoomAt(Math.min(18, M.z + 2) - M.z, c.x / c.items.length, c.y / c.items.length);
      else openInGallery(c.items[0].path);
    }));
  };
  const zoomAt = (dz, mx, my) => {
    const z = Math.max(1, Math.min(18, M.z + dz)), f = 2 ** (z - M.z), W = box.clientWidth, H = box.clientHeight;
    M.cx = (M.cx + (mx - W / 2)) * f - (mx - W / 2);
    M.cy = (M.cy + (my - H / 2)) * f - (my - H / 2);
    M.z = z;
    draw();
  };
  let drag = null, acc = 0;
  box.onpointerdown = e => { if (e.target.closest('.pin, .map-zoom, a')) return; drag = [e.clientX, e.clientY]; box.setPointerCapture(e.pointerId); };
  box.onpointermove = e => {
    if (!drag) return;
    M.cx -= e.clientX - drag[0]; M.cy -= e.clientY - drag[1];
    drag = [e.clientX, e.clientY];
    draw();
  };
  box.onpointerup = box.onpointercancel = () => (drag = null);
  box.addEventListener('wheel', e => {
    e.preventDefault();
    acc += e.deltaY;
    if (Math.abs(acc) < 80) return;
    const r = box.getBoundingClientRect();
    zoomAt(acc < 0 ? 1 : -1, e.clientX - r.left, e.clientY - r.top);
    acc = 0;
  }, { passive: false });
  $('#zin', box).onclick = () => zoomAt(1, box.clientWidth / 2, box.clientHeight / 2);
  $('#zout', box).onclick = () => zoomAt(-1, box.clientWidth / 2, box.clientHeight / 2);
  new ResizeObserver(() => box.isConnected && draw()).observe(box);
  draw();
}
// Open one shot in the gallery viewer, clearing filters that might hide it.
function openInGallery(path) {
  const G = state.gallery;
  Object.assign(G, { scope: '*', filter: 'all', rating: 0, label: '' });
  G.expanded ||= new Set();
  const g = stackOf(path);
  if (g) G.expanded.add(g.key);
  const i = galleryShown().findIndex(x => x.path === path);
  G.open = i < 0 ? null : i;
  go('gallery');
}

// ---------- updates ----------

const UPD = window.__TAURI__?.updater, PROC = window.__TAURI__?.process;
const autoUpd = () => ls('autoupd', '1') === '1';
function installUpdate(u) {
  return task('update', t('upd_downloading'), async () => {
    await u.downloadAndInstall();
    await PROC?.relaunch();
  });
}
async function checkUpdate(silent) {
  if (!UPD) { if (silent) return null; throw t('upd_fail'); }
  try {
    const u = await UPD.check();
    if (u && silent) {
      const el = toast(`${t('upd_avail', esc(u.version))} <button class="btn primary" id="tUpd">${t('upd_install')}</button>`, 30000);
      $('#tUpd', el).onclick = () => installUpdate(u);
    }
    return u;
  } catch (e) {
    if (!silent) throw e;
  }
}

// ---------- stats ----------

function bars(rows, hot = () => false) {
  const max = Math.max(1, ...rows.map(r => r[1]));
  return `<div class="bars">${rows.map(([k, v]) => `<div class="bar ${hot(k) ? 'hot' : ''}"><span>${esc(k)}</span>
    <div class="track"><i style="width:${(100 * v / max).toFixed(1)}%"></i></div><span class="v">${v}</span></div>`).join('')}</div>`;
}
function bucket(recs, val, edges, label) {
  const rows = edges.map((e, i) => [label(e, edges[i + 1]), 0]);
  recs.forEach(r => {
    const v = val(r);
    if (v == null) return;
    let i = edges.findIndex((e, j) => v >= e && (j === edges.length - 1 || v < edges[j + 1]));
    if (i < 0) i = 0;
    rows[i][1]++;
  });
  return rows;
}

function viewStats(main) {
  const title = t('stats_title');
  if (!state.recs) return needAnalysis(main, title, t('stats_sub'));
  const recs = scoped(state.scope.stats);
  const n = recs.length || 1;
  const pct = c => Math.round(100 * c / n) + '%';
  const speed = r => (r.t ? 1 / r.t : null);
  const mm = t('mm');

  const isoRows = bucket(recs, r => r.iso, [0, 400, 800, 1600, 3200, 6400, 12800], (a, b) => (b ? `${a || '≤'}–${b}` : `${a}+`));
  isoRows[0][0] = '< 400';
  const fRows = bucket(recs, r => r.f, [0, 2, 2.8, 4, 5.6, 8, 11], (a, b) => (b ? `f/${a}–${b}` : `f/${a}+`));
  fRows[0][0] = '< f/2';
  const tRows = bucket(recs, speed, [0, 30, 60, 125, 250, 1000], (a, b) => (b ? `1/${a}–1/${b}` : `1/${a}+`));
  tRows[0][0] = t('slower');
  const flRows = bucket(recs, r => r.fl, [0, 18, 24, 35, 45, 55, 100], (a, b) => (b ? `${a}–${b} ${mm}` : `${a}+ ${mm}`));

  const issues = [];
  const add = (list, k) => list.length && issues.push({ list, title: t(k), text: t(k + '_t') });
  add(recs.filter(r => r.iso >= 3200 && r.t && r.t <= 1 / 100), 'i_iso');
  add(recs.filter(r => r.fl && r.t && r.t > 1 / (1.5 * r.fl) && r.t > 1 / 60), 'i_motion');
  add(recs.filter(r => r.f >= 11), 'i_f11');
  add(recs.filter(r => r.hi > 0.03), 'i_hi');
  add(recs.filter(r => r.lo > 0.05), 'i_lo');
  const ends = recs.filter(r => r.fl && (Math.round(r.fl) <= 16 || Math.round(r.fl) >= 50)).length;

  main.innerHTML = `<h1>${title}</h1>
    <div class="row" style="margin:6px 0 18px">${scopeSelect('scope', state.scope.stats)}</div>
    <div class="kpis">
      <div class="kpi"><b>${fmtN(recs.length)}</b><span>${t('k_jpg')}</span></div>
      <div class="kpi"><b>${pct(recs.filter(r => r.iso >= 3200).length)}</b><span>${t('k_iso')}</span></div>
      <div class="kpi"><b>${pct(recs.filter(r => r.vertical).length)}</b><span>${t('k_vert')}</span></div>
      <div class="kpi"><b>${pct(ends)}</b><span>${t('k_ends')}</span></div>
    </div>
    <div class="charts">
      <div class="panel"><h3>${t('c_iso')}</h3>${bars(isoRows, k => /^(3200|6400|12800)/.test(k))}</div>
      <div class="panel"><h3>${t('c_shutter')}</h3>${bars(tRows, k => k === t('slower'))}</div>
      <div class="panel"><h3>${t('c_aperture')}</h3>${bars(fRows, k => k.includes('f/11'))}</div>
      <div class="panel"><h3>${t('c_focal')}</h3>${bars(flRows)}</div>
    </div>
    <div class="panel"><h3>${t('issues')}</h3>
      ${issues.length ? issues.map(i => `<div class="issue"><div class="cnt">${i.list.length}</div><div>
        <b>${i.title}</b> <span class="mut">· ${pct(i.list.length)}</span><p>${i.text}</p></div></div>`).join('') : `<div class="mut">${t('no_issues')}</div>`}
    </div>`;
  $('#scope', main).onchange = e => { state.scope.stats = e.target.value; render(); };
}

// ---------- settings ----------

async function viewSettings(main) {
  const undoN = await invoke('undo_count', { library: state.lib }).catch(() => 0);
  if (state.view !== 'settings') return;
  main.innerHTML = `<h1>${t('settings_title')}</h1><p class="sub">${t('settings_sub')}</p>
    <div class="panel"><h3>${t('s_lang')}</h3><div class="mut small" style="margin-bottom:10px">${t('s_lang_sub')}</div>
      ${langSelect()}</div>
    <div class="panel"><h3>${t('s_lib')}</h3>
      <div class="pathrow">${icon('folder', 16)}<span>${esc(state.lib)}</span>
        <button class="btn" id="pick">${t('change')}</button><button class="btn" id="reveal">${revealLabel()}</button></div></div>
    <div class="panel"><h3>${t('s_backup')}</h3><div class="mut small" style="margin-bottom:10px">${t('s_backup_sub')}</div>
      <div class="pathrow">${icon('folder', 16)}<span class="${state.backup ? '' : 'mut'}">${esc(state.backup || t('s_backup_none'))}</span>
        <button class="btn" id="bPick">${t('s_backup_pick')}</button>
        ${state.backup ? `<button class="btn" id="bOff">${t('s_backup_off')}</button>` : ''}</div>
      ${state.backup ? `<div class="row" style="margin-top:10px"><button class="btn" id="bSync" ${state.busy ? 'disabled' : ''}>${t('s_backup_sync')}</button><span class="mut small" id="bState"></span></div>` : ''}</div>
    <div class="panel"><h3>${t('upd_title')}</h3><div class="row"><span class="mut" id="uVer"></span><span class="grow"></span>
      <label class="tgl"><input type="checkbox" id="uAuto" ${autoUpd() ? 'checked' : ''}> ${t('upd_auto')}</label>
      <button class="btn" id="uCheck" ${state.busy ? 'disabled' : ''}>${t('upd_check')}</button></div><div class="small" id="uRes" style="margin-top:8px"></div></div>
    <div class="panel"><h3>${t('s_moves')}</h3>
      <div class="mut" style="margin-bottom:10px">${t('s_moves_sub', t('actions', undoN))}</div>
      <button class="btn" id="undo" ${undoN && !state.busy ? '' : 'disabled'}>${t('s_undo')}</button></div>
    <div class="panel"><h3>${t('s_cache')}</h3><div class="mut" style="margin-bottom:10px">${t('s_cache_sub')}</div>
      <button class="btn" id="reanalyze" ${state.busy ? 'disabled' : ''}>${t('s_reanalyze')}</button></div>`;
  bindLang(main);
  $('#pick', main).onclick = pickLibrary;
  $('#reveal', main).onclick = () => opener.revealItemInDir(state.lib);
  $('#undo', main).onclick = undo;
  $('#reanalyze', main).onclick = () => { state.recs = null; ensureRecs(); };
  const setB = async b => {
    try { state.backup = (await invoke('set_backup', { backup: b })).backup ?? null; } catch (e) { showError(e); }
    render();
  };
  $('#bPick', main).onclick = async () => {
    const dir = await dialog.open({ directory: true, defaultPath: state.backup || undefined });
    if (dir) setB(dir);
  };
  if (state.backup) invoke('backup_state', { library: state.lib }).then(() => 'state_saved', () => 'state_offline')
    .then(k => { const el = $('#bState', main); if (el) el.textContent = t(k); });
  $('#bOff', main)?.addEventListener('click', () => setB(null));
  window.__TAURI__.app?.getVersion?.().then(v => { const el = $('#uVer', main); if (el) el.textContent = t('upd_version', v); }).catch(() => {});
  $('#uAuto', main).onchange = e => lsSet('autoupd', e.target.checked ? '1' : '0');
  $('#uCheck', main).onclick = async () => {
    const res = $('#uRes', main);
    res.innerHTML = '<span class="spin"></span>';
    try {
      const u = await checkUpdate(false);
      res.innerHTML = u ? `${t('upd_avail', esc(u.version))} <button class="btn primary" id="uGo">${t('upd_install')}</button>` : t('upd_none');
      if (u) $('#uGo', res).onclick = () => installUpdate(u);
    } catch (e) { res.textContent = `${t('upd_fail')}: ${msg(e)}`; }
  };
  $('#bSync', main)?.addEventListener('click', () => task('backup', t('task_backup'), async () => {
    const r = await invoke('backup_sync', { library: state.lib });
    toast(t('sync_done', files(r.copied), gb(r.bytes)) + (r.replaced ? ` · ${t('sync_replaced', files(r.replaced))}` : '') + (r.failed.length ? ` · ${t('rep_backup_failed', files(r.failed.length))}` : ''), 9000);
  }));
}

function setLib(lib) {
  if (lib !== state.lib) {
    state.recs = null;
    state.plan = null;
    state.dupes.groups = [];
    state.blurry.stale = true;
    state.review.items = null;
    state.videos = null;
    state.print = null;
    state.gallery.open = null;
    state.gallery.compare = null;
    state.gallery.sel.clear();
  }
  state.lib = lib;
  $('#lib').textContent = lib;
  $('#lib').title = lib;
}

// ---------- nav ----------

const NAV = ['gallery', 'map', 'import', 'mindful', 'dupes', 'blurry', 'print', 'review', 'stats', 'verify'];
function buildNav() {
  const item = v => `<button data-view="${v}">${icon(v)}<span class="lbl">${t('nav_' + v)}</span><span class="badge" id="b-${v}"></span></button>`;
  $('#nav').innerHTML = `<div class="brand" data-tauri-drag-region>${logoMark(20)}<span>Keepframe</span></div>
    ${NAV.map(item).join('')}<div class="spacer" data-tauri-drag-region></div>${item('settings')}<div id="lib" class="lib"></div>`;
  $('#nav').querySelectorAll('button[data-view]').forEach(b => (b.onclick = () => go(b.dataset.view)));
}

// Badge counts are recomputed only when the analysis records change.
let badgeMemo = { recs: null, dupes: 0, blurry: 0 };
function updateNav() {
  if (state.recs !== badgeMemo.recs) {
    const { kept } = state.cull;
    badgeMemo = {
      recs: state.recs,
      dupes: state.recs ? findBursts(state.recs).filter(g => !burstDone(g)).length : 0,
      blurry: state.recs ? findBlurry(state.recs).filter(r => !kept.has(relPath(r.path))).length : 0,
    };
  }
  const M = state.mindful, left = M ? M.items.length - M.i : 0;
  const counts = { dupes: badgeMemo.dupes, blurry: badgeMemo.blurry, review: state.review.items?.length || 0, mindful: left };
  NAV.concat('settings').forEach(v => {
    const b = $(`#nav [data-view="${v}"]`);
    if (!b) return;
    b.classList.toggle('active', state.view === v || (v === 'review' && state.view === 'rswipe'));
    const el = $('#b-' + v);
    el.textContent = counts[v] ? fmtN(counts[v]) : '';
  });
}

// ---------- routing & keys ----------

const views = { welcome: viewWelcome, gallery: viewGallery, map: viewMap, import: viewImport, verify: viewVerify, dupes: viewDupes, blurry: viewBlurry,
  review: viewReview, rswipe: viewRSwipe, mindful: viewMindful, print: viewPrint, stats: viewStats, settings: viewSettings };
function render() {
  const main = $('#main');
  main.classList.remove('fill');
  main.onscroll = null;
  views[state.view](main);
  updateNav();
}
function go(v) {
  state.view = v;
  state.gallery.compare = null;
  const main = $('#main');
  main.scrollTop = 0;
  main.classList.remove('enter');
  void main.offsetWidth;
  main.classList.add('enter');
  resetZoom();
  render();
  if (v === 'import' && state.card && !state.plan) scan();
}

let hoverPath = null;
addEventListener('keydown', e => {
  if (['SELECT', 'INPUT'].includes(e.target.tagName)) return;
  if ($('.modal-bg')) { if (e.key === 'Escape') $('.modal-bg').remove(); return; }
  if (state.view === 'gallery' && state.gallery.compare) {
    if (e.metaKey || e.ctrlKey) return;
    if (e.key === 'Escape') { if (Z.s > 1) { resetZoom(); viewerZoom.apply(); } else closeCompare(); }
    else if (e.key === ' ') { e.preventDefault(); zoom1to1(viewerZoom.box, viewerZoom.apply); }
    else if (e.code === 'KeyF') toggleStar(hoverPath);
    else rateKey(e.key, [hoverPath]);
    return;
  }
  if (state.view === 'gallery' && state.gallery.open == null && galleryKey(e)) return;
  if ((e.metaKey || e.ctrlKey) && e.code === 'KeyC' && state.view === 'gallery' && state.gallery.open != null && !getSelection().toString()) {
    const it = galleryShown()[state.gallery.open];
    if (it) { e.preventDefault(); copyFiles([it.path]); }
    return;
  }
  if (e.metaKey || e.ctrlKey) return;
  // Letter shortcuts go by physical key, so they work in any keyboard layout.
  const code = { KeyZ: 'z', KeyF: 'f', KeyI: 'i', KeyA: 'a' }[e.code];
  const k = code || e.key.toLowerCase();
  if (state.view === 'gallery' && state.gallery.open != null) {
    const it = galleryShown()[state.gallery.open];
    if (!it) return;
    if (k === 'escape') { e.preventDefault(); if (Z.s > 1) { resetZoom(); viewerZoom?.apply(); } else closeViewer(); }
    else if (k === 'arrowright') { e.preventDefault(); stepViewer(1); }
    else if (k === 'arrowleft') { e.preventDefault(); stepViewer(-1); }
    else if (k === ' ') { e.preventDefault(); if (viewerZoom?.box.isConnected) zoom1to1(viewerZoom.box, viewerZoom.apply); }
    else if (k === 'f') toggleStar(it.path);
    else if (rateKey(k, [it.path])) {}
    else if (k === 'i') toggleExif();
    else if (k === 'backspace' || k === 'delete') { e.preventDefault(); if (!state.busy) rejectFromViewer(it); }
    else if (k === '0') { resetZoom(); viewerZoom?.apply(); }
    return;
  }
  const swipe = { blurry: state.blurry, mindful: state.mindful, rswipe: state.rswipe,
    print: state.print?.final ? null : state.print?.swipe }[state.view];
  if (k === 'z' && hoverPath && !e.repeat && ['dupes', 'blurry', 'print', 'review', 'mindful', 'rswipe'].includes(state.view)) {
    const z = $('#zoom');
    z.querySelector('img').src = '';
    thumb(hoverPath, 2400).then(src => (z.querySelector('img').src = src));
    z.hidden = false;
    return;
  }
  if (k === 'escape' || k === '0') {
    if (Z.s > 1) { resetZoom(); (state.view === 'dupes' ? dupesApply : swipeZoom?.apply)?.(); }
    return;
  }
  if (swipe?.items?.length && swipe.i < swipe.items.length) {
    if (k === 'arrowleft') { e.preventDefault(); swipeDecide(swipe, 'out'); }
    else if (k === 'arrowright') { e.preventDefault(); swipeDecide(swipe, 'keep'); }
    else if (k === 'backspace' || k === 'arrowup') { e.preventDefault(); swipeBack(swipe); }
    else if (k === ' ') { e.preventDefault(); if (swipeZoom?.card.isConnected) zoom1to1(swipeZoom.card, swipeZoom.apply); }
    else if (k === 'i') toggleExif();
    else if (swipe.items[swipe.i].shots?.length > 1) { if (/^[1-9]$/.test(k)) toggleSeries(+k - 1); }
    else if (!swipe.noRate && /^[0-9]$/.test(k)) rateKey(k, [swipe.items[swipe.i].path]);
  } else if (swipe?.items?.length && k === 'backspace') {
    e.preventDefault();
    swipeBack(swipe);
  }
  if (state.view === 'dupes' && state.dupes.groups.length) {
    if (k === 'arrowright' || k === ' ') { e.preventDefault(); stepDupes(1); }
    else if (k === 'arrowleft') stepDupes(-1);
    else if (/^[1-9]$/.test(k)) toggleDupe(+k - 1);
  }
});
addEventListener('keyup', e => {
  if (e.code === 'KeyZ' || e.key.toLowerCase() === 'z') $('#zoom').hidden = true;
});

(async () => {
  buildNav();
  const s = await invoke('get_settings');
  setLib(s.library);
  state.backup = s.backup ?? null;
  await loadMeta();
  await loadCull().catch(showError);
  if (state.view === 'welcome') document.body.classList.add('welcome');
  render();
  loadReview().then(updateNav).catch(() => {});
  loadStars();
  backupState(5000);
  if (autoUpd()) setTimeout(() => checkUpdate(true), 4000);
  await pollCards();
  setInterval(pollCards, 2500);
})();
