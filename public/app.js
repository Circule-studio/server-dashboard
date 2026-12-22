// Server Dashboard — interface web
// Les textes affichés passent par t() (voir i18n.js).
const $ = (sel) => document.querySelector(sel);

const state = {
  config: null,     // config enregistrée
  draft: null,      // copie modifiée en mode édition
  status: {},       // { appId: { online, code, ms } }
  links: {},        // { appId: { name, running, cpu, mem } } : VM / conteneur lié (#89)
  authed: false,
  loginRequired: false, // REQUIRE_LOGIN côté serveur
  editing: false,
  docker: null,
  search: '',       // texte de la recherche rapide (ignoré en mode édition)
  searchOpen: false, // champ ouvert avec « / » alors que la barre est masquée
  searchItems: [],   // suggestions de la recherche rapide, et celle choisie au clavier
  searchIndex: 0,
  tab: null,         // onglet affiché (#92) ; null : premier onglet
};

// ---------- Utilitaires ----------
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null) el.append(c);
  return el;
}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Object.assign(new Error(data.error || t('common.error', { status: res.status })),
      { status: res.status, code: data.code, params: data.params });
  }
  return data;
}

let toastTimer;
function toast(msg, isError = false) {
  const el = $('#toast');
  el.textContent = msg;
  el.className = 'toast show' + (isError ? ' error' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.className = 'toast'), 2800);
}

const BYTE_UNITS = t('unit.bytes').split(',');

const fmtBytes = (b) => {
  if (!b && b !== 0) return '–';
  let i = 0;
  while (b >= 1024 && i < BYTE_UNITS.length - 1) { b /= 1024; i++; }
  return `${b.toFixed(b >= 10 || i === 0 ? 0 : 1)} ${BYTE_UNITS[i]}`;
};

const fmtUptime = (s) => {
  const d = Math.floor(s / 86400), hh = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d} ${t('unit.day')} ${hh} h` : hh ? `${hh} h ${m} min` : `${m} min`;
};

// Boutons « Modifier » et « Supprimer » d'un élément en mode édition. aria-label : un lecteur d'écran lisait
// « ✎ » et « ✕ » (#165).
const editTools = (onEdit, onDelete, cls = 'tile-tools') => h('div', { class: cls },
  h('button', { class: 'icon-btn', title: t('tool.edit'), 'aria-label': t('tool.edit'), onclick: onEdit }, '✎'),
  h('button', { class: 'icon-btn danger', title: t('tool.delete'), 'aria-label': t('tool.delete'), onclick: onDelete }, '✕'));

const uid = (p) => `${p}-${crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)}`;

function iconUrl(icon) {
  if (!icon) return null;
  if (/^(https?:)?\/\//.test(icon) || icon.startsWith('/') || icon.startsWith('data:')) return icon;
  return `https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/${encodeURIComponent(icon.toLowerCase().trim())}.svg`;
}

function iconEl(app) {
  const box = h('div', { class: 'tile-icon' });
  const letter = (app.name || '?').trim().charAt(0).toUpperCase();
  const src = iconUrl(app.icon);
  if (!src) { box.textContent = letter; return box; }
  const img = h('img', { src, alt: '', loading: 'lazy' });
  img.addEventListener('error', () => {
    // Repli : PNG du même dépôt, puis initiale.
    if (img.src.endsWith('.svg') && !/^(https?:)?\/\//.test(app.icon)) {
      img.src = img.src.replace('/svg/', '/png/').replace(/\.svg$/, '.png');
    } else {
      box.textContent = letter;
    }
  });
  box.append(img);
  return box;
}

// ---------- Rendu du tableau ----------
const current = () => (state.editing ? state.draft : state.config);

// Recherche sans tenir compte des majuscules ni des accents.
const fold = (s) => (s || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const matchesSearch = (app, q) => fold(`${app.name} ${app.description || ''}`).includes(q);

function render() {
  const cfg = current();
  if (!cfg) return;
  const scrollY = window.scrollY; // le tableau se vide un instant : le navigateur remonterait
  document.title = cfg.title;
  $('#title').textContent = cfg.title;
  document.body.classList.toggle('editing', state.editing);
  $('#editBar').hidden = !state.editing;
  $('#editBtn').hidden = !state.authed || state.editing;
  $('#authBtn').textContent = state.authed ? t('btn.logout') : t('btn.login');
  applyAppearance(cfg);
  const display = displayOptions(cfg);
  // Sans bouton de thème, le choix enregistré est ignoré : le CSS suit le système.
  if (display.theme && savedTheme()) document.documentElement.dataset.theme = savedTheme();
  else delete document.documentElement.dataset.theme;
  $('#themeBtn').hidden = !display.theme;
  $('#langBtn').hidden = !display.lang;
  const hasApps = cfg.categories.some((cat) => cat.apps.length);
  // Sans application, la recherche sert encore à chercher sur le web ou ouvrir une adresse.
  state.searchEnabled = !state.editing && (hasApps || !!webSearch('x'));
  $('#search').hidden = !state.searchEnabled || !(display.search || state.searchOpen);
  const q = state.searchEnabled ? fold(state.search.trim()) : '';

  itemObserver.disconnect();
  const board = $('#board');
  keepWidgetCards(board);
  board.replaceChildren();
  board.dataset.tiles = cfg.tileSize || 'normal'; // taille des tuiles : style.css

  $('#pwBanner').hidden = !(state.authed && state.defaultPassword);

  if (!cfg.categories.length && !cfg.widgets?.length && !state.editing) {
    boardMessage(welcomeCard());
  } else if (!cfg.categories.length) {
    boardMessage(h('div', { class: 'empty' }, state.editing ? t('empty.noCategoryEditing') : t('empty.noApps')));
  }

  // En édition, la mise en page complète (éléments manquants ajoutés) devient
  // celle du brouillon : déplacer ou redimensionner modifie directement ses objets.
  const layout = layoutOf(cfg);
  if (state.editing) cfg.layout = layout;
  const tab = activeTab(cfg);
  renderTabs(cfg, tab);
  let found = 0;
  // Index dans la mise en page : le glisser-déposer déplace toujours dans la liste complète.
  const inCategory = (id) => layout.flatMap((item, index) => (item.category === id ? [{ item, index }] : []));
  layout.forEach((item, index) => {
    if (item.category) return; // affiché dans sa catégorie
    // Un élément sans onglet s'affiche dans tous ; la recherche parcourt tous les onglets.
    if (tab && !q && item.tab && item.tab !== tab) return;
    let el;
    if (item.kind === 'widget') {
      el = widgetCardById(item.id);
    } else {
      const ci = cfg.categories.findIndex((c) => c.id === item.id);
      const result = categoryEl(cfg.categories[ci], ci, q, inCategory(item.id));
      found += result.found;
      el = result.el;
    }
    if (el) board.append(boardItem(el, item, index));
  });
  if (tab && !q && !board.querySelector('.board-item') && (cfg.categories.length || cfg.widgets?.length)) {
    boardMessage(h('div', { class: 'empty' }, t(state.editing ? 'tab.emptyEditing' : 'tab.empty')));
  }
  if (q && !found) boardMessage(h('div', { class: 'empty' }, t('search.none', { query: state.search.trim() })));

  layoutBoard();
  restoreWidgetScroll();
  for (const el of board.querySelectorAll('.board-item, .board-full')) itemObserver.observe(el);
  renderStatsOrder();
  updateSaveBar();
  renderSearchMenu();
  if (window.scrollY !== scrollY) window.scrollTo({ top: scrollY, behavior: 'instant' });
}

// Statut et charge des tuiles, sans reconstruire le tableau : les widgets gardent leur défilement
// et ce qui est déplié, les icônes ne clignotent pas, et une tuile sélectionnée le reste.
function updateTiles() {
  const q = state.searchEnabled ? fold(state.search.trim()) : '';
  for (const grid of document.querySelectorAll('#board .grid[data-cat]')) {
    const cat = state.config.categories[Number(grid.dataset.cat)];
    const catMatch = !q || fold(cat?.name).includes(q);
    const apps = (cat?.apps || []).map((app, ai) => ({ app, ai })).filter(({ app }) => catMatch || matchesSearch(app, q));
    if (apps.length !== grid.children.length) return render(); // la config a changé entre-temps
    apps.forEach(({ app, ai }, i) => {
      const [icon] = grid.children[i].children;
      grid.children[i].replaceChildren(icon, ...[...tileEl(app, Number(grid.dataset.cat), ai).children].slice(1));
    });
  }
}

// Une catégorie de tuiles. Les index d'origine (ai) servent à l'édition, où la
// recherche est désactivée ; une catégorie dont le nom correspond s'affiche en entier.
function categoryEl(cat, ci, q, widgets = []) {
  const catMatch = !q || fold(cat.name).includes(q);
  const apps = cat.apps.map((app, ai) => ({ app, ai })).filter(({ app }) => catMatch || matchesSearch(app, q));
  // Pendant une recherche, ses widgets suivent la catégorie : seulement si son nom correspond.
  const shown = catMatch ? widgets : [];
  if (!state.editing && !apps.length && !shown.length) return { el: null, found: 0 };
  // Repliée seulement hors édition et hors recherche : on doit voir ce qu'on modifie ou cherche.
  const collapsed = !state.editing && !q && isCollapsed(cat);
  const icon = cat.icon ? iconEl(cat) : null;
  icon?.classList.add('category-icon');
  const title = state.editing
    ? h('h2', {}, icon, cat.name)
    : h('h2', {}, h('button', {
      class: 'category-toggle', 'aria-expanded': String(!collapsed), onclick: () => toggleCategory(cat),
    }, icon, h('span', {}, cat.name), h('span', { class: 'chevron', 'aria-hidden': 'true' }, '›')));
  const head = h('div', { class: 'category-head' }, title);
  if (state.editing) {
    head.append(editTools(() => openCategoryDialog(ci), () => deleteCategory(ci), 'category-tools'));
  }

  // En édition, la grille accepte une tuile déposée hors des autres tuiles (à la fin).
  const grid = h('div', { class: 'grid', 'data-cat': ci, 'data-drop': state.editing ? 'tile' : null });
  apps.forEach(({ app, ai }) => grid.append(tileEl(app, ci, ai)));
  if (state.editing) grid.append(h('button', { class: 'add-tile', onclick: () => openAppDialog(ci) }, t('tile.add')));
  const board = shown.length
    ? h('div', { class: 'board category-board' }, shown.map(({ item, index }) => boardItem(widgetCardById(item.id), item, index)))
    : null;
  // Sans tuile, pas de grille vide au-dessus des widgets (en édition, elle sert à en ajouter).
  const body = collapsed ? [] : [state.editing || apps.length ? grid : null, board];
  // En édition, les icônes seules gardent leur nom : il faut voir ce qu'on modifie, et placer les outils.
  const style = cat.style === 'icons' && state.editing ? 'links' : cat.style;
  return { el: h('section', { class: `category${collapsed ? ' collapsed' : ''}${style ? ` cat-${style}` : ''}` }, head, body), found: apps.length };
}

// Catégories repliées ou dépliées par ce visiteur (navigateur) ; sinon le réglage de la catégorie.
const COLLAPSED_KEY = 'sd-collapsed';
function collapsedState() {
  try { return JSON.parse(localStorage.getItem(COLLAPSED_KEY)) || {}; } catch { return {}; }
}
const isCollapsed = (cat) => collapsedState()[cat.id] ?? !!cat.collapsed;

function toggleCategory(cat) {
  const saved = collapsedState();
  saved[cat.id] = !isCollapsed(cat);
  try { localStorage.setItem(COLLAPSED_KEY, JSON.stringify(saved)); } catch { /* stockage indisponible */ }
  render();
}

// ---------- Onglets (#92) ----------
// Plusieurs pages dans le même dashboard. Chaque élément de la mise en page a un onglet
// (item.tab) ou aucun : il s'affiche alors dans tous. Sans onglet créé, rien ne change.
const tabsOf = (cfg) => cfg.tabs || [];
const tabSlug = (tab) => fold(tab.name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || tab.id;
const TAB_KEY = 'sd-tab';
const MAX_TABS = 20; // même limite que server.js

function activeTab(cfg) {
  const tabs = tabsOf(cfg);
  if (!tabs.length) return null;
  return tabs.some((tb) => tb.id === state.tab) ? state.tab : tabs[0].id;
}

// Onglet demandé par l'adresse (#medias), sinon le dernier ouvert dans ce navigateur.
function initialTab(cfg) {
  const wanted = decodeURIComponent(location.hash.slice(1));
  const fromHash = wanted && tabsOf(cfg).find((tb) => tabSlug(tb) === wanted || tb.id === wanted);
  if (fromHash) return fromHash.id;
  try { return localStorage.getItem(TAB_KEY); } catch { return null; }
}

function selectTab(id, focus = false) {
  state.tab = id;
  try { localStorage.setItem(TAB_KEY, id); } catch { /* stockage indisponible */ }
  const tab = tabsOf(current()).find((tb) => tb.id === id);
  if (tab) history.replaceState(null, '', `#${tabSlug(tab)}`);
  render();
  if (focus) $('#tabs [aria-selected="true"]')?.focus();
}

function renderTabs(cfg, active) {
  const nav = $('#tabs');
  const tabs = tabsOf(cfg);
  nav.hidden = !tabs.length;
  nav.replaceChildren(...tabs.flatMap((tb, i) => {
    const on = tb.id === active;
    const btn = h('button', {
      class: 'tab', role: 'tab', id: `tab-${tb.id}`, 'aria-selected': String(on), tabindex: on ? '0' : '-1',
      onclick: () => selectTab(tb.id),
    }, tb.name);
    if (!state.editing || !on) return [btn];
    return [btn, h('span', { class: 'tab-tools' },
      h('button', { class: 'icon-btn', title: t('tab.moveLeft'), 'aria-label': t('tab.moveLeft'), disabled: i === 0, onclick: () => moveTab(i, -1) }, '‹'),
      h('button', { class: 'icon-btn', title: t('tab.moveRight'), 'aria-label': t('tab.moveRight'), disabled: i === tabs.length - 1, onclick: () => moveTab(i, 1) }, '›'),
      h('button', { class: 'icon-btn', title: t('tool.rename'), 'aria-label': t('tool.rename'), onclick: () => renameTab(i) }, '✎'),
      h('button', { class: 'icon-btn danger', title: t('tool.delete'), 'aria-label': t('tool.delete'), onclick: () => deleteTab(i) }, '✕'))];
  }));
}

// Flèches gauche / droite, Début / Fin : onglet voisin (motif « tablist » de l'ARIA).
function onTabsKey(e) {
  if (!e.target.matches('.tab')) return;
  const tabs = tabsOf(current());
  const i = tabs.findIndex((tb) => tb.id === activeTab(current()));
  const next = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: tabs.length - 1 }[e.key];
  if (next == null) return;
  e.preventDefault();
  selectTab(tabs[(next + tabs.length) % tabs.length].id, true);
}

async function addTab() {
  const tabs = tabsOf(state.draft);
  if (tabs.length >= MAX_TABS) return toast(t('tab.max', { max: MAX_TABS }), true);
  const name = await askText(t('tab.new'), t('common.name'));
  if (!name) return;
  const id = uid('tab');
  // Le premier onglet reçoit tout ce qui existe déjà : les suivants partent vides.
  if (!tabs.length) state.draft.layout = layoutOf(state.draft).map((it) => ({ ...it, tab: id }));
  state.draft.tabs = [...tabs, { id, name }];
  selectTab(id);
}

async function renameTab(i) {
  const name = await askText(t('tab.rename'), t('common.name'), state.draft.tabs[i].name);
  if (name) { state.draft.tabs[i].name = name; selectTab(state.draft.tabs[i].id); }
}

// Ce qui était dans l'onglet supprimé s'affiche ensuite dans tous les onglets : rien n'est perdu.
function deleteTab(i) {
  const tab = state.draft.tabs[i];
  if (!confirm(t('tab.deleteConfirm', { name: tab.name }))) return;
  state.draft.tabs.splice(i, 1);
  for (const it of state.draft.layout || []) if (it.tab === tab.id) delete it.tab;
  render();
}

function moveTab(i, delta) {
  const tabs = state.draft.tabs;
  [tabs[i], tabs[i + delta]] = [tabs[i + delta], tabs[i]];
  render();
}

// Un élément créé pendant qu'un onglet est affiché va dans cet onglet.
function placeInTab(kind, id) {
  const tab = activeTab(state.draft);
  if (!tab) return;
  state.draft.layout = layoutOf(state.draft);
  const it = state.draft.layout.find((x) => x.kind === kind && x.id === id);
  if (it) it.tab = tab;
}

// ---------- Grille de mise en page ----------
// Widgets et catégories partagent une grille de 12 colonnes. `layout` donne leur
// ordre, leur largeur et parfois une hauteur fixe (`h`, en pixels) ; sans elle, la
// hauteur suit le contenu. En lignes de 2 px, les éléments s'emboîtent sans trou.
const GRID_COLS = 12;
const DEFAULT_WIDTH = { widget: 3, category: 12 };
const ROW_UNIT = 2;   // grid-auto-rows de .board (style.css)
const GRID_GAP = 14;  // espace entre éléments, horizontal (column-gap) et vertical
const MIN_HEIGHT = 60;   // mêmes bornes que server.js
const HEIGHT_STEP = 10;  // la hauteur avance par pas de 10 px
const HEIGHT_SNAP = 16;  // à moins de 16 px de la hauteur du contenu : hauteur automatique

// Mise en page complète : celle de la config, puis les éléments qu'elle ne cite
// pas (config d'avant la grille, nouvel élément) avec leur largeur par défaut.
function layoutOf(cfg) {
  const lists = { widget: cfg.widgets || [], category: cfg.categories };
  const items = [];
  const seen = new Set();
  const tabs = new Set(tabsOf(cfg).map((tb) => tb.id));
  const categories = new Set(cfg.categories.map((c) => c.id));
  const add = (kind, id, w, height, tab, category) => {
    const key = `${kind}:${id}`;
    if (!lists[kind] || seen.has(key) || !lists[kind].some((x) => x.id === id)) return;
    seen.add(key);
    const item = { kind, id, w: Math.min(GRID_COLS, Math.max(1, Math.round(w) || DEFAULT_WIDTH[kind])) };
    if (height > 0) item.h = Math.max(MIN_HEIGHT, Math.round(height));
    if (tabs.has(tab)) item.tab = tab;
    if (kind === 'widget' && categories.has(category)) item.category = category;
    items.push(item);
  };
  for (const it of cfg.layout || []) add(it.kind, it.id, it.w, it.h, it.tab, it.category);
  for (const w of lists.widget) add('widget', w.id, DEFAULT_WIDTH.widget);
  for (const c of lists.category) add('category', c.id, DEFAULT_WIDTH.category);
  return items;
}

// Colonnes affichées selon la place : 12 sur grand écran, 6 sur tablette, 1 sur téléphone.
// La grille principale, ou celle des widgets d'une catégorie : selon la place qu'elle a.
const colsFor = (grid) => (grid.clientWidth >= 1000 ? GRID_COLS : grid.clientWidth >= 600 ? 6 : 1);
const spanOf = (w, cols) => Math.max(1, Math.min(cols, Math.round((w * cols) / GRID_COLS)));

function layoutGrid(grid) {
  const cols = colsFor(grid);
  grid.style.setProperty('--cols', cols);
  grid.dataset.cols = cols;
  const items = [...grid.querySelectorAll(':scope > .board-item')];
  for (const el of items) el.style.gridColumn = `span ${spanOf(Number(el.dataset.w), cols)}`;
  return items;
}

function layoutBoard() {
  const board = $('#board');
  const items = layoutGrid(board);
  // Une largeur qui change change aussi la hauteur. Les widgets d'une catégorie d'abord :
  // leur hauteur fait celle de la catégorie.
  for (const inner of board.querySelectorAll('.category-board')) layoutGrid(inner).forEach(fitRows);
  items.forEach(fitRows);
  board.querySelectorAll(':scope > .board-full').forEach(fitRows);
}

// Chaque élément réserve autant de lignes que sa hauteur (plus l'espace en dessous).
// Calculé tout de suite au rendu, puis à chaque changement de taille (données d'un widget…).
function fitRows(el) {
  el.style.gridRowEnd = `span ${Math.ceil((el.getBoundingClientRect().height + GRID_GAP) / ROW_UNIT)}`;
}
const itemObserver = new ResizeObserver((entries) => entries.forEach((e) => fitRows(e.target)));

// Message sur toute la largeur (accueil, tableau vide, aucun résultat…).
function boardMessage(el) {
  el.classList.add('board-full');
  $('#board').append(el);
  fitRows(el);
  itemObserver.observe(el);
}

function boardItem(el, item, index) {
  el.classList.add('board-item');
  el.dataset.w = item.w;
  setHeight(el, item.h);
  if (!state.editing) return el;

  el.dataset.index = index;
  const tools = el.querySelector('.category-tools, .tile-tools') || el;
  const tabs = tabsOf(state.draft);
  // Dans une catégorie, un widget suit l'onglet de celle-ci.
  if (tabs.length && !item.category) {
    const select = h('select', {
      class: 'item-tab', title: t('tab.move'), 'aria-label': t('tab.move'),
      onchange: (e) => { if (e.target.value) item.tab = e.target.value; else delete item.tab; render(); },
    }, h('option', { value: '' }, t('tab.all')), tabs.map((tb) => h('option', { value: tb.id }, tb.name)));
    select.value = item.tab || '';
    tools.prepend(select);
  }
  if (item.kind === 'widget' && state.draft.categories.length) {
    const select = h('select', {
      class: 'item-tab', title: t('layout.category'), 'aria-label': t('layout.category'),
      onchange: (e) => { setItemCategory(item, e.target.value); render(); },
    }, h('option', { value: '' }, t('layout.noCategory')), state.draft.categories.map((c) => h('option', { value: c.id }, c.name)));
    select.value = item.category || '';
    tools.prepend(select);
  }
  el.append(h('div', {
    class: 'resize-handle', title: t('layout.resize'), 'aria-hidden': 'true',
    onpointerdown: (e) => startResize(e, el, item),
    // Double-clic : retour à la hauteur du contenu.
    ondblclick: () => { if (item.h) { delete item.h; render(); } },
  }));
  // On tire l'en-tête : le reste d'une catégorie contient des tuiles, elles aussi déplaçables.
  makeDraggable(el, {
    handle: el.querySelector('.widget-head, .category-head'),
    group: 'item',
    key: `item:${item.kind}:${item.id}`,
    // Un widget déposé sur une catégorie, ailleurs que sur son titre, y est rangé (à la fin de ses widgets).
    // Sur son titre, il se place avant ou après elle, comme les autres éléments.
    canDropInto: item.kind === 'widget'
      ? (target, ev) => target.matches('.category') && ev.clientY > target.querySelector('.category-head').getBoundingClientRect().bottom
      : null,
    // Un widget déposé à côté d'un autre le rejoint : dans sa catégorie, ou dans la grille.
    onDrop: (target, after, into) => {
      const targetItem = state.draft.layout[Number(target.dataset.index)];
      if (into) return moveIntoCategory(item, index, targetItem.id);
      if (item.kind === 'widget') setItemCategory(item, targetItem?.category || '');
      moveItem(index, Number(target.dataset.index) + (after ? 1 : 0));
    },
    // Au clavier : d'un cran parmi ses voisins visibles, pas dans la liste complète.
    onStep: (delta) => {
      const list = state.draft.layout;
      const neighbours = list.flatMap((x, i) => ((x.category || '') === (item.category || '') ? [i] : []));
      const near = neighbours[neighbours.indexOf(index) + delta];
      if (near !== undefined) moveItem(index, delta < 0 ? near : near + 1);
    },
  });
  return el;
}

// Ranger un widget dans une catégorie (ou '' : dans la grille, sur l'onglet affiché).
function setItemCategory(item, category) {
  if (category === (item.category || '')) return;
  if (category) {
    item.category = category;
    delete item.tab;
  } else {
    delete item.category;
    const tab = activeTab(state.draft);
    if (tab) item.tab = tab;
  }
}

// Range un widget dans une catégorie, après ceux qui y sont déjà.
function moveIntoCategory(item, index, category) {
  const last = state.draft.layout.findLastIndex((x) => x.category === category);
  setItemCategory(item, category);
  if (last >= 0) moveItem(index, last + 1);
  else render();
}

// Déplace l'élément `from` juste avant la position `to` (to = longueur : à la fin).
function moveItem(from, to) {
  const list = state.draft.layout;
  if (to < 0 || to > list.length) return;
  const [it] = list.splice(from, 1);
  if (from < to) to--;
  list.splice(to, 0, it);
  render();
}

// Hauteur fixe : le contenu défile à l'intérieur, l'en-tête reste visible (style.css).
function setHeight(el, height) {
  el.style.height = height ? `${height}px` : '';
  el.classList.toggle('fixed-height', Boolean(height));
}

// Hauteur du contenu, sans hauteur fixe, à la largeur actuelle.
function naturalHeight(el) {
  const fixed = el.style.height;
  el.style.height = '';
  el.classList.remove('fixed-height');
  const height = el.getBoundingClientRect().height;
  setHeight(el, fixed && parseFloat(fixed));
  return height;
}

// Poignée en bas à droite : la largeur suit le pointeur colonne par colonne, la
// hauteur par pas de 10 px (souris, stylet ou doigt grâce aux Pointer Events).
// Près de la hauteur du contenu, l'élément revient en hauteur automatique.
function startResize(e, el, item) {
  e.preventDefault();
  e.stopPropagation();
  const handle = e.currentTarget;
  handle.setPointerCapture?.(e.pointerId);
  const cols = colsFor(el.parentElement); // la grille principale, ou celle de la catégorie
  const colWidth = (el.parentElement.clientWidth + GRID_GAP) / cols;
  const { left, top } = el.getBoundingClientRect();
  // Mesurée à chaque changement de largeur seulement : le contenu se réorganise.
  let natural = naturalHeight(el);
  let span = Math.round(el.getBoundingClientRect().width / colWidth) || 1;
  el.classList.add('resizing');
  const move = (ev) => {
    const newSpan = Math.max(1, Math.min(cols, Math.round((ev.clientX - left + GRID_GAP) / colWidth)));
    if (newSpan !== span) {
      span = newSpan;
      item.w = Math.max(1, Math.min(GRID_COLS, Math.round((span * GRID_COLS) / cols)));
      el.dataset.w = item.w;
      el.style.gridColumn = `span ${span}`;
      natural = naturalHeight(el);
    }
    const height = ev.clientY - top;
    if (Math.abs(height - natural) < HEIGHT_SNAP) delete item.h;
    else item.h = Math.max(MIN_HEIGHT, Math.round(height / HEIGHT_STEP) * HEIGHT_STEP);
    setHeight(el, item.h);
    el.dataset.width = `${item.w} / ${GRID_COLS} · ${item.h ? `${item.h} px` : t('layout.autoHeight')}`;
    fitRows(el);
  };
  const end = () => {
    handle.removeEventListener('pointermove', move);
    el.classList.remove('resizing');
    render();
  };
  move(e);
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', end, { once: true });
  handle.addEventListener('pointercancel', end, { once: true });
}

// Écran d'accueil d'un dashboard encore vide (première installation).
function welcomeCard() {
  const step = (done, text) => h('li', { class: done ? 'done' : '' }, text);
  return h('section', { class: 'welcome' },
    h('h2', {}, t('welcome.title')),
    h('p', { class: 'muted' }, t('welcome.intro')),
    h('ol', {},
      step(state.authed, state.authed ? t('welcome.step1Done') : t('welcome.step1')),
      step(false, t('welcome.step2')),
      step(false, t('welcome.step3'))),
    h('div', { class: 'welcome-actions' },
      state.authed
        ? h('button', { class: 'btn btn-primary', onclick: startEditing }, t('welcome.start'))
        : h('button', { class: 'btn btn-primary', onclick: onAuthClick }, t('welcome.login')),
      h('a', { class: 'btn btn-ghost', href: 'https://github.com/Circule-studio/server-dashboard#readme', target: '_blank', rel: 'noopener' }, t('welcome.docs'))));
}

// Style choisi dans Affichage (#94) : pastille seule, pastille et temps de réponse, ou texte.
function statusDot(app) {
  if (app.check?.mode === 'none') return null; // simple lien : pas vérifié
  const style = displayOptions(state.config).statusStyle;
  const s = state.status[app.id];
  const wrap = (cls, title, label) => (style === 'dot'
    ? h('span', { class: `dot ${cls}`, title })
    : h('span', { class: `tile-status ${cls}`, title }, h('span', { class: `dot ${cls}` }), label));
  if (!s) return wrap('', t('status.checking'), style === 'text' ? t('status.checking') : '');
  if (!s.online) {
    const why = s.errorCode ? errMsg({ code: s.errorCode }) : s.error;
    return wrap('bad', `${t('status.offline')}${why ? ' : ' + why : ''}`, t('status.offline'));
  }
  const slow = s.ms > 1500;
  const how = s.code ? `HTTP ${s.code}` : s.port ? `TCP ${s.port}` : 'ping';
  return wrap(slow ? 'warn' : 'ok', `${t('status.online')} · ${how} · ${s.ms} ms`, style === 'text' ? t('status.online') : `${s.ms} ms`);
}

// VM / LXC Proxmox ou conteneur Docker lié à la tuile (#89) : sa charge sous le nom.
function linkLine(app) {
  const l = app.link && state.links[app.id];
  if (!l) return null;
  if (l.error || l.missing) {
    return h('div', { class: 'tile-link', title: l.error ? errMsg({ code: l.error }) : '' }, t(l.missing ? 'link.missing' : 'link.unavailable'));
  }
  if (!l.running) return h('div', { class: 'tile-link', title: l.name }, t('link.stopped'));
  return h('div', { class: 'tile-link', title: l.name },
    'CPU ', h('b', { class: levelOf(l.cpu) }, pct(l.cpu)), ' · RAM ', h('b', { class: levelOf(l.mem) }, pct(l.mem)));
}

function tileEl(app, ci, ai) {
  // Un favori (#93) : l'icône et le nom. La description reste dans l'infobulle et la recherche.
  const favorite = !!current().categories[ci]?.style;
  const text = h('div', { class: 'tile-text' },
    h('div', { class: 'tile-name' }, app.name),
    app.description && !favorite ? h('div', { class: 'tile-desc' }, app.description) : null,
    state.editing || favorite ? null : linkLine(app));

  if (!state.editing) {
    const title = favorite ? [app.name, app.description].filter(Boolean).join(' · ') : app.url;
    return h('a', { class: 'tile', href: app.url, target: '_blank', rel: 'noopener', title },
      iconEl(app), text, favorite ? null : statusDot(app));
  }

  const tile = h('div', { class: 'tile', 'data-cat': ci, 'data-app': ai },
    iconEl(app), text, editTools(() => openAppDialog(ci, ai), () => deleteApp(ci, ai)));

  makeDraggable(tile, {
    group: 'tile',
    key: `app:${app.id}`,
    // Déposée sur une tuile : avant ou après elle ; sur le fond d'une catégorie : à la fin.
    onDrop: (target, after) => {
      const toCat = Number(target.dataset.cat);
      const toIndex = target.classList.contains('grid')
        ? state.draft.categories[toCat].apps.length
        : Number(target.dataset.app) + (after ? 1 : 0);
      moveApp({ ci, ai }, toCat, toIndex);
    },
    onStep: (delta) => moveApp({ ci, ai }, ci, delta < 0 ? ai - 1 : ai + 2),
  });
  return tile;
}

// ---------- Widgets d'intégration ----------
// Types de widgets et leur rendu (par « kind ») : un fichier par service dans public/widgets/,
// chargé après app.js. keyLabel, keyHelp, userLabel… sont des clés de traduction.
const WIDGET_TYPES = {};
const RENDERERS = {};
const fieldsOf = (type) => WIDGET_TYPES[type].fields || ['url', 'apiKey'];

state.widgetData = {}; // { widgetId: { data } | { error } }
let widgetTimers = [];

const fmtEta = (s) => (s == null || s >= 8640000 ? '∞' : s < 60 ? `${s} s` : fmtUptime(s));
const pct = (p) => `${Math.round(Math.min(1, Math.max(0, p || 0)) * 100)} %`;
// Durée écoulée depuis une date : « < 1 min », « 5 min », « 3 h », « 2 j ».
const fmtAgo = (iso) => {
  const s = Math.max(0, (Date.now() - new Date(iso)) / 1000);
  if (s < 60) return t('unit.lessThanMinute');
  return s < 3600 ? `${Math.round(s / 60)} min` : s < 86400 ? `${Math.round(s / 3600)} h` : `${Math.round(s / 86400)} ${t('unit.day')}`;
};

function progressBar(p, cls = '') {
  return h('div', { class: 'bar bar-thin' }, h('i', { class: cls, style: `width:${Math.min(100, (p || 0) * 100)}%` }));
}

// Couleur d'une jauge selon son remplissage (0 à 1) : orange à 70 %, rouge à 90 %.
const levelOf = (ratio) => (ratio >= 0.9 ? 'bad' : ratio >= 0.7 ? 'warn' : 'ok');

// Ligne « libellé, jauge, valeur » des widgets de supervision (Proxmox, Glances…).
function meterEl(label, ratio, detail, title) {
  return h('div', { class: 'meter', title },
    h('span', { class: 'meter-label' }, label),
    progressBar(ratio, levelOf(ratio)),
    h('span', { class: 'meter-value' }, detail));
}

function widgetCard(w, i) {
  const type = WIDGET_TYPES[w.type];
  // Sans URL (ex. météo sur le service public), le titre n'est pas un lien.
  const href = type.href ? type.href(w) : w.url;
  const head = h('div', { class: 'widget-head' },
    iconEl({ name: w.name, icon: type.icon }),
    href
      ? h('a', { class: 'widget-title', href, target: '_blank', rel: 'noopener', draggable: state.editing ? 'false' : null }, w.name || type.label)
      : h('span', { class: 'widget-title' }, w.name || type.label));
  const card = h('article', { class: `widget widget-${type.kind}`, 'data-widget': w.id }, head, widgetBody(w));
  if (!state.editing) {
    if (type.history) head.append(historyButton(w.name || type.label, widgetHistoryUrl(w), 'widget-history'));
    if (state.authed) head.append(h('button', { class: 'icon-btn widget-refresh', title: t('widget.refresh'), 'aria-label': t('widget.refresh'), onclick: (e) => refreshNow(w, e.currentTarget) }, '⟳'));
    return card;
  }

  head.append(editTools(() => openWidgetDialog(i), () => deleteWidget(i)));
  return card;
}

// Cartes de widgets gardées d'un rendu à l'autre hors édition : taper dans la recherche ou replier une
// catégorie reconstruisait chaque widget (miniatures redemandées, listes revenues en haut, #167). Une carte
// n'est reprise que si son widget n'a pas changé ; ses données sont mises à jour sur place (updateWidget).
let keptCards = new Map(); // id -> { card, key, scroll }
const cardKey = (w) => `${state.authed}|${JSON.stringify(w)}`;

function keepWidgetCards(board) {
  keptCards = new Map(state.editing ? [] : [...board.querySelectorAll('[data-widget]')].map((card) => [card.dataset.widget,
    { card, key: card.dataset.cardKey, scroll: [...card.querySelectorAll('.widget-list')].map((l) => l.scrollTop) }]));
}

// Après le rendu : les listes des cartes reprises retrouvent leur défilement (perdu en quittant le document).
function restoreWidgetScroll() {
  for (const { card, scroll } of keptCards.values()) {
    if (card.isConnected) card.querySelectorAll('.widget-list').forEach((l, i) => { l.scrollTop = scroll[i] || 0; });
  }
}

function widgetCardById(id) {
  const i = current().widgets.findIndex((w) => w.id === id);
  const w = current().widgets[i];
  const kept = keptCards.get(id);
  if (!state.editing && kept && kept.key === cardKey(w)) return kept.card;
  const card = widgetCard(w, i);
  if (!state.editing) card.dataset.cardKey = cardKey(w); // carte d'édition (outils ✎ ✕) : jamais reprise
  return card;
}

function widgetBody(w) {
  const entry = state.widgetData[w.id];
  const saved = state.config.widgets.some((x) => x.id === w.id);
  let content;
  if (!saved) content = h('p', { class: 'muted' }, t('widget.saveToLoad'));
  else if (!entry) content = h('p', { class: 'muted' }, t('common.loading'));
  // Une attente normale (agent pas encore lancé) n'est pas présentée comme une panne.
  else if (entry.error && entry.code === WIDGET_TYPES[w.type].waitingCode) content = h('p', { class: 'muted' }, `⏳ ${entry.error}`);
  else if (entry.error) content = h('p', { class: 'error' }, `⚠ ${entry.error}`);
  else content = RENDERERS[WIDGET_TYPES[w.type].kind](entry.data, w);
  const body = h('div', { class: 'widget-body' }, content);
  applyStatRules(body, w.stats, WIDGET_TYPES[w.type].kind);
  return body;
}

// ---------- Chiffres des widgets (#96) ----------
// Chaque widget rend ses blocs de chiffres (.widget-stats) à sa façon. Ils sont reconnus ici par leur
// libellé, ramené à sa clé de traduction : un réglage reste valable quand la langue change.
const statCells = (root) => [...root.querySelectorAll('.widget-stats > div')].filter((el) => el.querySelector(':scope > b') && el.querySelector(':scope > span'));

// Un même texte peut venir de plusieurs clés (« En ligne » : status.online et kuma.up en français, mais
// « Online » et « Up » en anglais) : la bonne est celle que le rendu du widget utilise (#154).
let statKeys = null; // texte traduit -> [clés de traduction]
const rendererSources = new Map();
function statKey(cell, kind) {
  const label = cell.querySelector(':scope > span').textContent.trim();
  if (!statKeys) {
    statKeys = new Map();
    for (const [key, text] of Object.entries(I18N[LANG])) statKeys.set(text, [...(statKeys.get(text) || []), key]);
  }
  const keys = statKeys.get(label);
  if (!keys) return label; // libellé choisi par l'utilisateur (API personnalisée) : tel quel
  if (keys.length === 1 || !kind) return keys[0];
  if (!rendererSources.has(kind)) rendererSources.set(kind, String(RENDERERS[kind]));
  return keys.find((k) => rendererSources.get(kind).includes(`'${k}'`)) || keys[0];
}

// Clés qui désignent le même chiffre : réglage enregistré avant #154 sous une autre clé de même texte.
const sameStat = (a, b) => a === b || Object.values(I18N).some((texts) => texts[a] !== undefined && texts[a] === texts[b]);
const statRule = (rules, key) => (Object.hasOwn(rules, key) ? rules[key] : rules[Object.keys(rules).find((r) => sameStat(r, key))] || null);

// Le nombre affiché : « 2 904 », « 22 Go », « 3,8 Go », « 30 % ». Rien s'il ne commence pas par un nombre.
function statNumber(cell) {
  const raw = cell.querySelector(':scope > b').textContent.replace(/\s/g, '').match(/^[-+]?[\d.,]+/)?.[0];
  if (!raw) return null;
  const n = Number(LANG === 'fr' ? raw.replace(',', '.') : raw.replaceAll(',', ''));
  return Number.isFinite(n) ? n : null;
}

function applyStatRules(body, rules, kind) {
  if (!rules) return;
  for (const cell of statCells(body)) {
    const rule = statRule(rules, statKey(cell, kind));
    if (!rule) continue;
    if (rule.hide) { cell.remove(); continue; }
    const value = statNumber(cell);
    if (value == null || (rule.warn == null && rule.bad == null)) continue;
    // Un seuil choisi remplace la couleur prévue par le widget.
    cell.className = [...cell.classList].filter((c) => !/^(stat|verdict)-/.test(c)).join(' ');
    if (rule.bad != null && value >= rule.bad) cell.classList.add('stat-bad');
    else if (rule.warn != null && value >= rule.warn) cell.classList.add('stat-warn');
  }
  // Bloc vidé : il disparaît, avec son sous-titre.
  for (const box of body.querySelectorAll('.widget-stats:empty')) {
    if (box.previousElementSibling?.matches('.widget-subhead')) box.previousElementSibling.remove();
    box.remove();
  }
}

// Formulaire du widget : une ligne par chiffre actuellement affiché par le widget.
function fillStatRules(w) {
  const form = $('#widgetForm');
  const entry = state.widgetData[w.id];
  const box = form.querySelector('[data-stats]');
  const seen = new Set();
  // Sans vue 3D : sa maquette est un nœud unique, gardé d'un rendu à l'autre ; le rendre ici l'arrachait
  // de la carte du tableau (#159).
  const cells = entry?.data ? statCells(h('div', {}, RENDERERS[WIDGET_TYPES[w.type].kind](entry.data, { ...w, view3d: false }))) : [];
  const rows = cells.flatMap((cell) => {
    const key = statKey(cell, WIDGET_TYPES[w.type].kind);
    if (seen.has(key)) return [];
    seen.add(key);
    const rule = (w.stats && statRule(w.stats, key)) || {};
    const input = (field, label) => (statNumber(cell) == null ? h('span') : h('input', {
      type: 'number', step: 'any', 'data-stat-field': field, 'aria-label': `${cell.querySelector(':scope > span').textContent} : ${label}`, value: rule[field] ?? '',
    }));
    return [h('div', { class: 'stat-rule', 'data-stat-key': key },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', 'data-stat-show': '', checked: !rule.hide }), cell.querySelector(':scope > span').textContent),
      input('warn', t('widget.statWarn')), input('bad', t('widget.statBad')))];
  });
  box.hidden = !rows.length;
  form.querySelector('[data-stats-list]').replaceChildren(
    h('div', { class: 'stat-rule stat-rule-head muted' }, h('span', {}, t('widget.statShown')), h('span', {}, t('widget.statWarn')), h('span', {}, t('widget.statBad'))),
    ...rows);
}

// Les réglages lus dans le formulaire. Un chiffre absent pour l'instant (ex. téléchargements Immich
// sans module dl-stats) garde les siens.
function readStatRules(form, prev) {
  const rules = { ...prev };
  for (const row of form.querySelectorAll('[data-stat-key]')) {
    const value = (field) => row.querySelector(`[data-stat-field="${field}"]`)?.value ?? '';
    const rule = { hide: !row.querySelector('[data-stat-show]').checked || undefined, warn: value('warn') || undefined, bad: value('bad') || undefined };
    const key = row.dataset.statKey;
    for (const old of Object.keys(rules)) if (old !== key && sameStat(old, key)) delete rules[old]; // ancienne clé (#154)
    if (rule.hide || rule.warn || rule.bad) rules[key] = rule;
    else delete rules[key];
  }
  return Object.keys(rules).length ? rules : undefined;
}

function updateWidget(id) {
  const card = document.querySelector(`[data-widget="${CSS.escape(id)}"]`);
  const w = current().widgets.find((x) => x.id === id);
  if (!card || !w) return;
  // Le contenu est remplacé : une liste qu'on est en train de faire défiler reste où elle est.
  const old = card.querySelector('.widget-body');
  const lists = [...old.querySelectorAll('.widget-list')].map((l) => l.scrollTop);
  const next = widgetBody(w);
  old.replaceWith(next);
  next.querySelectorAll('.widget-list').forEach((l, i) => { l.scrollTop = lists[i] || 0; });
}

// Après une erreur, on réessaie sans attendre l'intervalle normal (10 min pour la météo) :
// 30 s, puis 1 min, 2 min… sans dépasser cet intervalle. Un succès remet le compteur à zéro.
const RETRY_MS = 30_000;
const retries = {}; // id du widget -> { timer, attempt }

async function refreshWidget(id) {
  clearTimeout(retries[id]?.timer);
  try {
    state.widgetData[id] = { data: await api(`/api/widgets/${encodeURIComponent(id)}`) };
    delete retries[id];
  } catch (e) {
    state.widgetData[id] = { error: errMsg(e), code: e.code };
    const w = state.config.widgets.find((x) => x.id === id);
    const every = w && WIDGET_TYPES[w.type]?.refresh;
    if (every > RETRY_MS) {
      const attempt = retries[id]?.attempt ?? 0;
      const delay = Math.min(RETRY_MS * 2 ** attempt, every);
      if (delay < every) retries[id] = { attempt: attempt + 1, timer: setTimeout(() => refreshWidget(id), delay) };
    }
  }
  updateWidget(id);
}

// Bouton ⟳ : les données à l'instant, sans le cache du serveur. Certains résultats arrivent ensuite
// (type.refreshFollowUps : recherche de mises à jour sur chaque machine) : le widget les relit.
async function refreshNow(w, btn) {
  btn.disabled = true;
  btn.classList.add('spinning');
  try {
    const r = await api(`/api/widgets/${encodeURIComponent(w.id)}/refresh`, { method: 'POST' });
    state.widgetData[w.id] = { data: r.data };
    if (r.agentAnswered === false) toast(t('widget.agentNoAnswer'), true);
  } catch (e) {
    state.widgetData[w.id] = { error: errMsg(e), code: e.code };
  }
  updateWidget(w.id);
  for (const delay of WIDGET_TYPES[w.type].refreshFollowUps || []) {
    await new Promise((r) => { setTimeout(r, delay); });
    await refreshWidget(w.id);
  }
  btn.disabled = false;
  btn.classList.remove('spinning');
}

function scheduleWidgets() {
  widgetTimers.forEach(clearInterval);
  widgetTimers = [];
  for (const r of Object.values(retries)) clearTimeout(r.timer);
  for (const id of Object.keys(retries)) delete retries[id];
  state.widgetData = {};
  for (const w of state.config.widgets) {
    refreshWidget(w.id);
    widgetTimers.push(setInterval(() => refreshWidget(w.id), WIDGET_TYPES[w.type].refresh));
  }
}

function deleteWidget(i) {
  const w = state.draft.widgets[i];
  if (!confirm(t('widget.deleteConfirm', { name: w.name }))) return;
  state.draft.widgets.splice(i, 1);
  render();
}

let widgetDialogIndex = null;

function openWidgetDialog(i) {
  widgetDialogIndex = i ?? null;
  const w = i != null ? state.draft.widgets[i] : { type: 'jellyfin' };
  const f = $('#widgetForm').elements;
  $('#widgetDialogTitle').textContent = i != null ? t('widget.edit') : t('widget.new');
  f.type.replaceChildren(...Object.entries(WIDGET_TYPES).map(([k, type]) =>
    h('option', { value: k, selected: k === w.type }, type.label)));
  f.type.disabled = i != null; // changer de type mélangerait les identifiants
  f.name.value = w.name || '';
  f.location.value = w.location || '';
  f.indexerUrl.value = w.indexerUrl || '';
  f.query.value = w.query || '';
  f.view3d.checked = !!w.view3d;
  f.insecureTls.checked = !!w.insecureTls;
  f.repo.value = w.repo || '';
  f.slug.value = w.slug || '';
  f.entities.value = (w.entities || []).join('\n');
  f.feeds.value = (w.feeds || []).join('\n');
  f.mappings.value = (w.mappings || []).map((m) => [m.path, m.label, m.format].join(' | ')).join('\n');
  f.url.value = w.url || '';
  f.username.value = w.username || '';
  f.apiKey.value = '';
  f.password.value = '';
  f.clearApiKey.checked = false;
  f.clearPassword.checked = false;
  f.apiKey.placeholder = w.hasApiKey ? t('widget.keyUnchanged') : '';
  f.password.placeholder = w.hasPassword ? t('widget.passwordUnchanged') : '';
  updateWidgetFields();
  $('#widgetDialog').showModal();
}

function updateWidgetFields() {
  const form = $('#widgetForm');
  const typeId = form.elements.type.value;
  const type = WIDGET_TYPES[typeId];
  const fields = fieldsOf(typeId);
  const w = widgetDialogIndex != null ? state.draft.widgets[widgetDialogIndex] : {};
  form.querySelectorAll('[data-field]').forEach((label) => {
    const on = fields.includes(label.dataset.field);
    label.hidden = !on;
    label.querySelector('input, textarea').disabled = !on;
  });
  // Secret déjà enregistré : un champ vide veut dire « inchangé », d'où une case pour l'effacer.
  for (const field of ['apiKey', 'password']) {
    const saved = w.type === typeId && w[`has${field[0].toUpperCase()}${field.slice(1)}`];
    const box = form.querySelector(`[data-clear="${field}"]`);
    box.hidden = !(fields.includes(field) && saved);
    if (box.hidden) box.querySelector('input').checked = false;
  }
  form.querySelector('[data-url-label]').textContent = t(type.urlLabel || 'widget.url');
  form.querySelector('[data-url-help]').textContent = t(type.urlHelp || 'widget.urlHelp');
  form.querySelector('[data-password-label]').textContent = t(type.passwordLabel || 'widget.password');
  form.querySelector('[data-password-help]').textContent = type.passwordHelp ? t(type.passwordHelp) : '';
  form.elements.url.required = !type.urlOptional;
  form.elements.name.placeholder = t(type.namePlaceholder || 'widget.namePlaceholder');
  form.elements.location.required = fields.includes('location');
  form.elements.repo.required = fields.includes('repo');
  form.elements.entities.required = fields.includes('entities');
  form.elements.feeds.required = fields.includes('feeds');
  form.elements.mappings.required = fields.includes('mappings');
  form.querySelector('[data-key-label]').textContent = t(type.keyLabel || 'key.apiKey');
  form.querySelector('[data-key-help]').textContent = type.keyHelp ? t(type.keyHelp) : '';
  form.elements.apiKey.required = fields.includes('apiKey') && !type.keyOptional && !w.hasApiKey;
  form.elements.username.required = !!type.userRequired;
  form.querySelector('[data-user-label]').textContent = t(type.userLabel || 'widget.username');
  form.elements.username.placeholder = type.userHelp ? t(type.userHelp) : '';
  form.elements.url.placeholder = type.placeholder || `${type.scheme || 'http'}://192.168.1.10:${type.port}`;

  syncClearBoxes();
  agentSetup(type, w.type === typeId ? w : {});

  // « M'alerter » (ex. Proxmox) : décoché par défaut, il passe par les notifications.
  form.querySelector('[data-alert]').hidden = !type.alerts;
  form.elements.alert.checked = w.type === typeId && w.alert === true;
  form.querySelector('[data-alert-help]').textContent = type.alerts ? t(type.alerts) : '';

  // Blocs au choix (ex. Pulse) : une case par bloc, toutes cochées par défaut.
  const box = form.querySelector('[data-sections]');
  box.hidden = !type.sections;
  const chosen = w.type === typeId && w.sections?.length ? w.sections : (type.sections || []);
  form.querySelector('[data-sections-list]').replaceChildren(...(type.sections || []).map((s) =>
    h('label', { class: 'check' },
      h('input', { type: 'checkbox', name: 'section', value: s, checked: chosen.includes(s) }),
      t(`${typeId}.sec.${s}`))));

  // Chiffres affichés et seuils : d'après les données déjà chargées, donc pas avant d'avoir enregistré.
  if (w.type === typeId) fillStatRules(w);
  else form.querySelector('[data-stats]').hidden = true;
}

function regenerateAgentToken(id) {
  if (!confirm(t('agent.regenerateConfirm'))) return;
  const w = state.draft.widgets.find((x) => x.id === id);
  if (w) w.regenerateKey = true;
  $('#widgetDialog').close();
  render();
  toast(t('agent.regenerateSave'));
}

// Copie dans le presse-papiers. En http:// sur le réseau local (contexte non sécurisé),
// navigator.clipboard n'existe pas : le texte est alors sélectionné pour un Ctrl + C.
function copyText(code, el) {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(code).then(() => toast(t('agent.copied')), () => toast(t('agent.selectToCopy')));
    return;
  }
  window.getSelection().selectAllChildren(el);
  toast(t('agent.selectToCopy'));
}

// Widget Agent : commande d'installation, avec le jeton généré par le serveur (admin seulement).
// Un widget pas encore enregistré n'a pas de jeton : il faut d'abord enregistrer.
let agentSetupRun = 0; // une réponse arrivée après un changement de type est ignorée
async function agentSetup(type, w) {
  const run = ++agentSetupRun;
  const box = $('#widgetForm [data-agent-setup]');
  box.hidden = !type.agentSetup && !type.renderSetup;
  if (box.hidden) return;
  const text = box.querySelector('[data-agent-setup-text]');
  const commands = box.querySelector('[data-agent-setup-commands]');
  commands.replaceChildren();
  // Étape propre au type (connexion à un compte Spotify…).
  if (type.renderSetup) return type.renderSetup(text, commands, w, state.config.widgets.some((x) => x.id === w.id && x.type === w.type));
  if (!state.config.widgets.some((x) => x.id === w.id && x.type === w.type)) {
    text.textContent = t('agent.saveFirst');
    return;
  }
  // Les commandes contiendraient l'ancien jeton, qui cessera de marcher à l'enregistrement.
  if (w.regenerateKey) {
    text.textContent = t('agent.regeneratePending');
    return;
  }
  text.textContent = t('common.loading');
  let s;
  try {
    s = await api(`/api/agent/${encodeURIComponent(w.id)}/setup`);
  } catch (e) {
    if (run === agentSetupRun) text.textContent = errMsg(e);
    return;
  }
  if (run !== agentSetupRun) return;
  text.textContent = t(type.setupHelp || 'agent.setupHelp');
  const base = location.origin; // l'adresse utilisée par l'admin, celle que l'agent pourra joindre en général
  const script = `${base}/agent/server-dashboard-agent.js`;
  const block = (label, code) => {
    const el = h('code', {}, code);
    return h('div', { class: 'agent-command' },
      h('div', { class: 'row' }, h('b', {}, label),
        h('button', { type: 'button', class: 'btn btn-sm', onclick: () => copyText(code, el) }, t('agent.copy'))),
      h('pre', {}, el));
  };
  const installer = `curl -fsSL ${base}/agent/install.sh`;
  const vars = `DASHBOARD_URL=${base} AGENT_ID=${s.id} AGENT_TOKEN=${s.token}`;
  // Autre type qui envoie ses données (sauvegardes) : ses propres commandes.
  const own = type.setupCommands?.(base, s);
  if (own) {
    commands.replaceChildren(...own.map(([label, code]) => block(label, code)),
      h('button', { type: 'button', class: 'btn btn-sm', onclick: () => regenerateAgentToken(w.id) }, t('agent.regenerate')));
    return;
  }
  commands.replaceChildren(
    block(t('agent.installLinux'), `${installer} | sudo env ${vars} bash`),
    block(t('agent.installProxmox'), `CT=100; ${installer} | pct exec $CT -- env ${vars} bash`),
    block(t('agent.tryLinux'), `curl -fsSLO ${script}\n${vars} node server-dashboard-agent.js`),
    block('Windows (PowerShell)', `Invoke-WebRequest ${script} -OutFile server-dashboard-agent.js\n$env:DASHBOARD_URL="${base}"; $env:AGENT_ID="${s.id}"; $env:AGENT_TOKEN="${s.token}"; node server-dashboard-agent.js`),
    // Jeton à changer (commande partagée par erreur, historique du terminal…) : effectif à l'enregistrement.
    h('button', { type: 'button', class: 'btn btn-sm', onclick: () => regenerateAgentToken(w.id) }, t('agent.regenerate')));
}

// Case « Effacer » cochée : le champ du secret est vidé et désactivé.
function syncClearBoxes() {
  const f = $('#widgetForm').elements;
  const unchanged = { apiKey: 'widget.keyUnchanged', password: 'widget.passwordUnchanged' };
  for (const [box, input] of [[f.clearApiKey, f.apiKey], [f.clearPassword, f.password]]) {
    if (input.closest('[data-field]').hidden) continue;
    input.disabled = box.checked;
    if (box.checked) input.value = '';
    // « inchangé » n'a plus de sens quand le secret va être effacé.
    if (!box.closest('[data-clear]').hidden) input.placeholder = box.checked ? '' : t(unchanged[input.name]);
  }
}

function submitWidget(e) {
  e.preventDefault();
  const f = e.target.elements;
  const typeId = f.type.value;
  const fields = fieldsOf(typeId);
  const prev = widgetDialogIndex != null ? state.draft.widgets[widgetDialogIndex] : null;
  const type = WIDGET_TYPES[typeId];
  // Nom par défaut : le lieu pour la météo (« Nantes »), le dépôt normalisé par le serveur pour
  // GitHub (serverName), sinon le type.
  const w = {
    id: prev?.id || uid('wid'),
    type: typeId,
    name: f.name.value.trim() || (type.nameFrom && f[type.nameFrom].value.trim()) || (type.serverName ? '' : type.label),
    url: f.url.value.trim(),
    hasApiKey: prev?.hasApiKey,
    hasPassword: prev?.hasPassword,
    // Nouveau jeton demandé, pas encore enregistré : une nouvelle validation du formulaire ne l'annule pas (#148).
    regenerateKey: prev?.regenerateKey === true || undefined,
  };
  if (fields.includes('location')) w.location = f.location.value.trim();
  if (fields.includes('indexerUrl')) w.indexerUrl = f.indexerUrl.value.trim();
  if (fields.includes('query')) w.query = f.query.value.trim();
  if (fields.includes('view3d')) w.view3d = f.view3d.checked;
  if (fields.includes('insecureTls')) w.insecureTls = f.insecureTls.checked;
  if (fields.includes('repo')) w.repo = f.repo.value.trim(); // normalisé par le serveur
  if (fields.includes('slug')) w.slug = f.slug.value.trim(); // ou tiré de l'adresse de la page par le serveur
  if (fields.includes('entities')) w.entities = f.entities.value.split(/[\s,;]+/).filter(Boolean); // vérifiées par le serveur
  if (fields.includes('feeds')) w.feeds = f.feeds.value.split(/\s+/).filter(Boolean); // vérifiés par le serveur
  if (fields.includes('mappings')) w.mappings = f.mappings.value; // lignes « chemin | libellé | format », lues par le serveur
  if (fields.includes('apiKey')) {
    if (f.clearApiKey.checked) Object.assign(w, { clearApiKey: true, hasApiKey: false });
    else w.apiKey = f.apiKey.value.trim();
  }
  if (fields.includes('username')) w.username = f.username.value.trim();
  if (fields.includes('password')) {
    if (f.clearPassword.checked) Object.assign(w, { clearPassword: true, hasPassword: false });
    else w.password = f.password.value;
  }
  if (type.alerts) w.alert = f.alert.checked;
  w.stats = readStatRules(e.target, prev?.type === typeId ? prev.stats : undefined);
  if (type.sections) {
    w.sections = [...e.target.querySelectorAll('input[name=section]:checked')].map((c) => c.value);
    if (!w.sections.length) {
      toast(t('widget.sectionsRequired'), true);
      return;
    }
    // Un seul bloc sans nom choisi : « Pulse · Alertes » plutôt que « Pulse ».
    if (!f.name.value.trim() && !type.serverName && w.sections.length === 1) {
      w.name = `${type.label} · ${t(`${typeId}.sec.${w.sections[0]}.short`)}`;
    }
  }
  if (prev) state.draft.widgets[widgetDialogIndex] = w;
  else {
    state.draft.widgets.push(w);
    placeInTab('widget', w.id);
  }
  $('#widgetDialog').close();
  render();
}

// ---------- Glisser-déposer (souris, stylet et doigt) ----------
// Pointer Events plutôt que le glisser-déposer HTML5, qui ne marche pas au doigt.
// Chaque élément déplaçable a un groupe (tile, item, stat) et ne se dépose que sur
// un élément marqué data-drop du même groupe. Au clavier : flèches sur l'élément
// sélectionné (Tab), pour le reculer ou l'avancer d'un cran.
const DRAG_THRESHOLD = 6; // px parcourus avant qu'un appui devienne un glisser
const EDGE_SCROLL = 60;   // px du bord de la fenêtre où la page défile toute seule
let drag = null;          // glisser en cours

// `canDropInto(cible, événement)` : déposer dans la cible plutôt qu'avant ou après elle ; onDrop(cible, après, dans).
function makeDraggable(el, { handle = el, group, key, onDrop, onStep, canDropInto, enabled = () => state.editing }) {
  el.dataset.drop = group;
  el.dataset.dragKey = key;
  handle.classList.add('drag-handle');
  if (enabled()) {
    handle.title = t('drag.handle');
    el.tabIndex = 0;
  }
  el.addEventListener('keydown', (e) => {
    if (!enabled() || e.target !== el || e.ctrlKey || e.metaKey || e.altKey) return;
    const delta = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (!delta) return;
    e.preventDefault();
    onStep(delta);
    document.querySelector(`[data-drag-key="${CSS.escape(key)}"]`)?.focus();
  });
  handle.addEventListener('pointerdown', (e) => {
    if (!enabled() || drag || e.button !== 0) return;
    if (e.target.closest('button, input, select, textarea, .resize-handle')) return;
    const start = { x: e.clientX, y: e.clientY };
    let started = false;
    const move = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      if (!started) {
        if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < DRAG_THRESHOLD) return;
        started = true;
        beginDrag(el, group, ev, canDropInto);
      }
      ev.preventDefault();
      updateDrag(ev);
    };
    const stop = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      if (started) endDrag(ev.type === 'pointerup' ? onDrop : null);
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  });
}

function beginDrag(el, group, ev, canDropInto) {
  const r = el.getBoundingClientRect();
  // Copie qui suit le pointeur ; l'original reste en place, estompé.
  const ghost = el.cloneNode(true);
  ghost.removeAttribute('id');
  ghost.classList.add('drag-ghost');
  ghost.style.width = `${r.width}px`;
  document.body.append(ghost);
  el.classList.add('dragging');
  document.body.classList.add('is-dragging');
  drag = { el, group, ghost, canDropInto, dx: ev.clientX - r.left, dy: ev.clientY - r.top, target: null, after: false, into: false, y: ev.clientY };
  drag.scroller = setInterval(() => {
    if (drag.y < EDGE_SCROLL) scrollBy(0, -14);
    else if (drag.y > innerHeight - EDGE_SCROLL) scrollBy(0, 14);
  }, 16);
}

function updateDrag(ev) {
  drag.y = ev.clientY;
  drag.ghost.style.transform = `translate(${ev.clientX - drag.dx}px, ${ev.clientY - drag.dy}px)`;
  const hit = document.elementFromPoint(ev.clientX, ev.clientY)?.closest(`[data-drop="${drag.group}"]`);
  const target = hit && hit !== drag.el && !drag.el.contains(hit) ? hit : null;
  if (drag.target && drag.target !== target) drag.target.classList.remove('drop-before', 'drop-after', 'drop-into');
  drag.target = target;
  if (!target) return;
  // Une grille de tuiles reçoit toujours « dedans » ; une catégorie, selon canDropInto.
  drag.into = target.classList.contains('grid') || !!drag.canDropInto?.(target, ev);
  target.classList.toggle('drop-into', drag.into);
  if (drag.into) {
    target.classList.remove('drop-before', 'drop-after');
    return;
  }
  drag.after = dropAfter(ev, target);
  target.classList.toggle('drop-before', !drag.after);
  target.classList.toggle('drop-after', drag.after);
}

function endDrag(onDrop) {
  const { el, ghost, target, after, into, scroller } = drag;
  clearInterval(scroller);
  ghost.remove();
  el.classList.remove('dragging');
  target?.classList.remove('drop-before', 'drop-after', 'drop-into');
  document.body.classList.remove('is-dragging');
  drag = null;
  // Le relâchement ne doit pas aussi « cliquer » (lien du titre d'un widget…).
  const swallow = (e) => { e.preventDefault(); e.stopPropagation(); };
  window.addEventListener('click', swallow, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
  if (onDrop && target) onDrop(target, after, into);
}

// Déposé sur la seconde moitié : après l'élément. Un élément qui occupe presque
// toute la largeur de son conteneur se coupe en haut / bas, les autres en gauche / droite.
function dropAfter(e, el) {
  const r = el.getBoundingClientRect();
  const fullRow = r.width > el.parentElement.clientWidth * 0.75;
  el.dataset.axis = fullRow ? 'y' : 'x';
  return fullRow ? e.clientY > r.top + r.height / 2 : e.clientX > r.left + r.width / 2;
}

function moveApp(from, toCat, toIndex) {
  const cats = state.draft.categories;
  if (toIndex < 0 || toIndex > cats[toCat].apps.length) return;
  const [app] = cats[from.ci].apps.splice(from.ai, 1);
  // Si on déplace vers la droite dans la même catégorie, l'index cible a reculé d'un cran.
  if (from.ci === toCat && from.ai < toIndex) toIndex--;
  cats[toCat].apps.splice(toIndex, 0, app);
  render();
}

// ---------- Ordre des cartes de stats ----------
// Clés : cpu, mem, up et disk:<chemin>. Une carte absente de statsOrder (nouveau
// disque) garde sa place par défaut, après celles dont l'ordre est enregistré.
function renderStatsOrder() {
  const cfg = current();
  if (!cfg) return;
  const order = cfg.statsOrder || [];
  [...$('#stats').children].forEach((card, i) => {
    const pos = order.indexOf(card.dataset.stat);
    card.style.order = pos >= 0 ? pos : order.length + i;
    // Toujours atteignables au clavier : elles ouvrent l'historique hors édition (history.js) et se
    // déplacent aux flèches en édition (#162).
    card.tabIndex = 0;
    if (state.editing) card.title = t('drag.handle');
    else if (card.title === t('drag.handle')) card.title = '';
  });
}

function statsInOrder() {
  return [...$('#stats').children].sort((a, b) => a.style.order - b.style.order).map((c) => c.dataset.stat);
}

function makeStatDraggable(card) {
  const move = (to) => {
    const keys = statsInOrder();
    const from = keys.indexOf(card.dataset.stat);
    if (to < 0 || to > keys.length) return;
    keys.splice(from, 1);
    keys.splice(from < to ? to - 1 : to, 0, card.dataset.stat);
    state.draft.statsOrder = keys;
    renderStatsOrder();
    updateSaveBar();
  };
  makeDraggable(card, {
    group: 'stat',
    key: `stat:${card.dataset.stat}`,
    onDrop: (target, after) => move(statsInOrder().indexOf(target.dataset.stat) + (after ? 1 : 0)),
    onStep: (delta) => {
      const i = statsInOrder().indexOf(card.dataset.stat);
      move(delta < 0 ? i - 1 : i + 2);
    },
  });
}

// ---------- Actions d'édition ----------
let categoryDialogIndex = null;

function openCategoryDialog(ci) {
  categoryDialogIndex = ci;
  const cat = ci != null ? state.draft.categories[ci] : {};
  const f = $('#categoryForm').elements;
  $('#categoryDialogTitle').textContent = ci != null ? t('category.edit') : t('category.new');
  f.name.value = cat.name || '';
  f.icon.value = cat.icon || '';
  f.collapsed.checked = !!cat.collapsed;
  f.style.value = cat.style || '';
  $('#categoryDialog').showModal();
}

function submitCategory(e) {
  e.preventDefault();
  const f = e.target.elements;
  const name = f.name.value.trim();
  if (!name) return;
  let cat = state.draft.categories[categoryDialogIndex];
  if (!cat) {
    cat = { id: uid('cat'), name, apps: [] };
    state.draft.categories.push(cat);
    placeInTab('category', cat.id);
  }
  cat.name = name;
  const icon = f.icon.value.trim();
  if (icon) cat.icon = icon;
  else delete cat.icon;
  if (f.collapsed.checked) cat.collapsed = true;
  else delete cat.collapsed;
  if (f.style.value) cat.style = f.style.value;
  else delete cat.style;
  $('#categoryDialog').close();
  render();
}

function deleteCategory(ci) {
  const cat = state.draft.categories[ci];
  if (cat.apps.length && !confirm(t('category.deleteConfirm', { name: cat.name, count: cat.apps.length }))) return;
  state.draft.categories.splice(ci, 1);
  render();
}

function deleteApp(ci, ai) {
  const app = state.draft.categories[ci].apps[ai];
  if (!confirm(t('app.deleteConfirm', { name: app.name }))) return;
  state.draft.categories[ci].apps.splice(ai, 1);
  render();
}

async function startEditing() {
  // Config fraîche et complète (noms d'utilisateur inclus, réservés aux admins
  // connectés) : on n'édite jamais une copie chargée avant la connexion.
  try {
    // Session expirée (onglet ouvert depuis des jours, mot de passe changé…) : la config reçue serait celle
    // d'un visiteur, sans les noms d'utilisateur, qu'un enregistrement effacerait ensuite (#145).
    if (!(await api('/api/me')).authenticated) {
      state.authed = false;
      render();
      toast(t('login.expired'), true);
      return onAuthClick();
    }
    state.config = await api('/api/config');
  } catch (e) {
    return toast(errMsg(e), true);
  }
  state.draft = structuredClone(state.config);
  state.editing = true;
  render();
  // Après le premier rendu, qui complète la mise en page du brouillon : c'est
  // l'état « sans modification » auquel on compare pour afficher la popup.
  state.cleanDraft = JSON.stringify(state.draft);
  updateSaveBar();
}

function stopEditing() {
  state.editing = false;
  state.draft = null;
  state.cleanDraft = null;
  render();
}

// ---------- Modifications non enregistrées ----------
const isDirty = () => state.editing && JSON.stringify(state.draft) !== state.cleanDraft;

function updateSaveBar() {
  $('#saveBar').hidden = !isDirty();
}

// Abandonner les modifications : confirmation s'il y en a.
const confirmDiscard = () => !isDirty() || confirm(t('save.leaveConfirm'));

// Popup « Annuler » : on revient à l'état du début de l'édition, sans quitter le mode édition.
function discardChanges() {
  state.draft = JSON.parse(state.cleanDraft);
  render();
  renderStatsOrder();
}

async function save() {
  const btn = $('#saveBtn');
  btn.disabled = true;
  try {
    state.config = await api('/api/config', { method: 'PUT', body: state.draft });
    stopEditing();
    toast(t('save.done'));
    refreshSystem();
    refreshStatus();
    refreshLinks();
    scheduleWidgets();
  } catch (e) {
    if (e.code === 'conflict') {
      // Quelqu'un a enregistré ailleurs : on n'écrase pas son travail.
      if (confirm(`${errMsg(e)}\n\n${t('save.conflictReload')}`)) {
        stopEditing();
        state.config = await api('/api/config');
        render();
        scheduleWidgets();
        toast(t('save.reloaded'));
      }
      return;
    }
    toast(errMsg(e), true);
    if (e.status === 401) { state.authed = false; render(); }
  } finally {
    btn.disabled = false;
  }
}

// ---------- Dialogues ----------
function bindCloseButtons(dialog) {
  dialog.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => dialog.close('cancel')));
}

function askText(title, label, value = '') {
  const dlg = $('#textDialog');
  const form = $('#textForm');
  $('#textDialogTitle').textContent = title;
  $('#textDialogLabel').textContent = label;
  form.elements.value.value = value;
  dlg.returnValue = '';
  dlg.showModal();
  return new Promise((resolve) => {
    dlg.addEventListener('close', () => {
      resolve(dlg.returnValue === 'ok' ? form.elements.value.value.trim() : null);
    }, { once: true });
  });
}

let appDialogTarget = null; // { ci, ai? }

function openAppDialog(ci, ai) {
  appDialogTarget = { ci, ai };
  const app = ai != null ? state.draft.categories[ci].apps[ai] : {};
  const form = $('#appForm');
  $('#appDialogTitle').textContent = ai != null ? t('app.edit') : t('app.new');
  form.elements.name.value = app.name || '';
  form.elements.url.value = app.url || '';
  form.elements.icon.value = app.icon || '';
  form.elements.description.value = app.description || '';
  form.elements.category.replaceChildren(...state.draft.categories.map((c, i) =>
    h('option', { value: i, selected: i === ci }, c.name)));
  fillLinkSelect(form.elements.link, app.link);
  form.elements.checkMode.value = app.check?.mode || '';
  form.elements.checkTarget.value = app.check?.target || '';
  syncFavoriteFields();
  // Le catalogue ne sert qu'à créer une application.
  form.querySelector('[data-catalog]').hidden = ai != null;
  form.elements.catalog.value = '';
  $('#appDialog').showModal();
}

// « Lier à » : VM / LXC des widgets Proxmox VE (données déjà chargées) et conteneurs Docker.
const linkKey = (l) => (l?.type === 'proxmox' ? `proxmox:${l.widget}:${l.vmid}` : l?.type === 'docker' ? `docker:${l.container}` : '');

function fillLinkSelect(select, link) {
  const groups = [];
  for (const w of state.draft.widgets.filter((x) => x.type === 'proxmox')) {
    const guests = state.widgetData[w.id]?.data?.guests || [];
    if (guests.length) groups.push(h('optgroup', { label: w.name || WIDGET_TYPES.proxmox.label }, guests.map((g) =>
      h('option', { value: linkKey({ type: 'proxmox', widget: w.id, vmid: g.id }) }, `${g.type} ${g.id} · ${g.name}`))));
  }
  const containers = state.docker?.available ? state.docker.containers : [];
  if (containers.length) {
    groups.push(h('optgroup', { label: 'Docker' }, containers.map((c) => h('option', { value: linkKey({ type: 'docker', container: c.name }) }, c.name))));
  }
  select.replaceChildren(h('option', { value: '' }, t('app.linkNone')), ...groups);
  // Lien enregistré absent des listes (widget en cours de chargement, conteneur supprimé) : gardé.
  const key = linkKey(link);
  if (key && ![...select.options].some((o) => o.value === key)) {
    select.append(h('option', { value: key }, link.type === 'docker' ? `Docker · ${link.container}` : `VM / LXC ${link.vmid}`));
  }
  select.value = key;
}

// Un favori n'a ni statut ni charge : leurs champs disparaissent selon la catégorie choisie.
const isFavoriteTarget = () => !!state.draft.categories[Number($('#appForm').elements.category.value)]?.style;

function syncFavoriteFields() {
  const favorite = isFavoriteTarget();
  $('#appForm').querySelectorAll('[data-tile-only]').forEach((el) => { el.hidden = favorite; });
  syncCheckTarget();
}

// Vérification « autre adresse » ou « ping » : un champ de plus, avec son aide.
function syncCheckTarget() {
  const form = $('#appForm');
  const mode = form.elements.checkMode.value;
  const box = form.querySelector('[data-check-target]');
  box.hidden = isFavoriteTarget() || (mode !== 'url' && mode !== 'ping');
  form.elements.checkTarget.required = !box.hidden;
  form.elements.checkTarget.placeholder = mode === 'ping' ? '192.168.1.10' : 'http://192.168.1.10:8080';
  form.querySelector('[data-check-target-label]').textContent = t(mode === 'ping' ? 'app.checkHost' : 'app.checkAddress');
  form.querySelector('[data-check-target-help]').textContent = t(mode === 'ping' ? 'app.checkHostHelp' : 'app.checkAddressHelp');
}

function linkFromKey(key) {
  const [type, a, b] = key.split(':');
  if (type === 'proxmox') return { type, widget: a, vmid: Number(b) };
  if (type === 'docker') return { type, container: a };
  return undefined;
}

// ---------- Catalogue d'applications connues (catalog.js) ----------
function fillCatalogList() {
  $('#appCatalog').replaceChildren(...APP_CATALOG.map((a) => h('option', { value: a.name, label: a[LANG] || a.fr })));
}

// Une application du catalogue choisie : le formulaire est rempli, et l'adresse de l'URL est
// sélectionnée pour qu'on n'ait qu'à taper celle de la machine.
function applyCatalog() {
  const form = $('#appForm').elements;
  const q = fold(form.catalog.value.trim());
  const app = q && APP_CATALOG.find((a) => fold(a.name) === q);
  if (!app) return;
  // Hôte déjà saisi, sinon celui du dashboard (souvent la même machine).
  let host = location.hostname || '192.168.1.10';
  try { host = new URL(form.url.value).hostname || host; } catch { /* URL vide ou incomplète */ }
  const scheme = app.scheme || 'http';
  const defaultPort = { http: 80, https: 443 }[scheme] === app.port;
  form.name.value = app.name;
  form.icon.value = app.icon;
  form.description.value = app[LANG] || app.fr;
  form.url.value = `${scheme}://${host}${defaultPort ? '' : `:${app.port}`}${app.path || ''}`;
  form.url.focus();
  const start = scheme.length + 3;
  form.url.setSelectionRange(start, start + host.length);
}

function submitApp(e) {
  e.preventDefault();
  const form = e.target;
  const { ci, ai } = appDialogTarget;
  const cats = state.draft.categories;
  const favorite = isFavoriteTarget();
  const app = {
    id: ai != null ? cats[ci].apps[ai].id : uid('app'),
    name: form.elements.name.value.trim(),
    url: form.elements.url.value.trim(),
    icon: form.elements.icon.value.trim(),
    description: form.elements.description.value.trim(),
    link: favorite ? undefined : linkFromKey(form.elements.link.value),
    check: form.elements.checkMode.value && !favorite
      ? { mode: form.elements.checkMode.value, target: form.elements.checkTarget.value.trim() || undefined }
      : undefined,
  };
  const targetCat = Number(form.elements.category.value);
  if (ai != null) {
    if (targetCat === ci) cats[ci].apps[ai] = app;
    else { cats[ci].apps.splice(ai, 1); cats[targetCat].apps.push(app); }
  } else {
    cats[targetCat].apps.push(app);
  }
  $('#appDialog').close();
  render();
}

async function onAuthClick() {
  if (state.authed) {
    if (!confirmDiscard()) return;
    await api('/api/logout', { method: 'POST' });
    if (state.loginRequired) return location.reload();
    state.authed = false;
    stopEditing();
    renderDocker();
    refreshVersion();
    toast(t('login.loggedOut'));
    return;
  }
  $('#loginError').textContent = '';
  $('#loginForm').reset();
  $('#loginDialog').showModal();
}

async function submitLogin(e) {
  e.preventDefault();
  try {
    await api('/api/login', { method: 'POST', body: { password: e.target.password.value } });
    // Écran de connexion obligatoire : rien n'est encore chargé, on recharge tout.
    if (state.loginRequired && !state.config) return location.reload();
    state.authed = true;
    state.config = await api('/api/config'); // inclut maintenant les champs réservés aux admins
    state.defaultPassword = (await api('/api/me')).defaultPassword;
    $('#loginDialog').close();
    render();
    renderDocker();
    refreshVersion();
    toast(t('login.loggedIn'));
  } catch (err) {
    $('#loginError').textContent = errMsg(err);
  }
}

// ---------- Version (#112) ----------
// Montrée à l'admin connecté seulement, avec un lien quand une release plus récente existe.
async function refreshVersion() {
  const el = $('#version');
  el.hidden = true;
  if (!state.authed) return;
  try {
    const v = await api('/api/version');
    el.textContent = v.latest ? `v${v.version} · ${t('version.update', { version: `v${v.latest}` })}` : `v${v.version}`;
    el.classList.toggle('version-update', !!v.latest);
    if (v.url) el.href = v.url;
    else el.removeAttribute('href');
    el.title = v.latest ? t('version.updateHelp') : t('version.installed');
    el.hidden = false;
  } catch { /* ancienne version du serveur ou session expirée : rien à afficher */ }
}

// ---------- Stats système ----------
function setStat(id, value, sub, percent = 0) {
  const el = $(id);
  el.querySelector('b').textContent = value;
  el.querySelector('small').textContent = sub;
  const bar = el.querySelector('.bar i');
  if (bar) {
    bar.style.width = `${Math.min(100, percent)}%`;
    bar.className = levelOf(percent / 100);
  }
}

async function refreshSystem() {
  try {
    const s = await api('/api/system');
    $('#host').textContent = s.hostname;
    setStat('#stat-cpu', `${s.cpu.usage.toFixed(0)} %`,
      t('stat.cpuSub', { cores: s.cpu.cores, load: s.cpu.load.map((l) => l.toFixed(2)).join(' ') }), s.cpu.usage);
    const memPct = (s.memory.used / s.memory.total) * 100;
    setStat('#stat-mem', `${memPct.toFixed(0)} %`, `${fmtBytes(s.memory.used)} / ${fmtBytes(s.memory.total)}`, memPct);
    state.system = s;
    renderDisks(s.disks || [s.disk]);
    setStat('#stat-up', fmtUptime(s.uptime), s.platform);
    refreshSparklines();
  } catch { /* le serveur est peut-être en train de redémarrer */ }
}

// Une carte par disque, insérées avant la carte Uptime. Une carte existante est mise à jour sur place :
// la recréer toutes les 5 s lui faisait perdre le focus clavier (#162).
function renderDisks(disks) {
  const stats = $('#stats');
  const keys = new Set(disks.map((d) => `disk:${d.path}`));
  stats.querySelectorAll('.stat-disk').forEach((el) => { if (!keys.has(el.dataset.stat)) el.remove(); });
  for (const d of disks) {
    const percent = d.total ? (d.used / d.total) * 100 : 0;
    const name = d.label || (disks.length > 1 ? d.path : t('stat.disk'));
    const error = d.errorCode ? errMsg({ code: d.errorCode }) : d.error;
    let card = [...stats.querySelectorAll('.stat-disk')].find((el) => el.dataset.stat === `disk:${d.path}`);
    if (!card) {
      card = h('div', { class: 'stat stat-disk', 'data-stat': `disk:${d.path}` },
        h('div', { class: 'stat-head' }, h('span', { title: d.path }), h('b')),
        h('div', { class: 'bar' }, h('i')),
        h('small', { class: 'muted', title: d.path }));
      makeStatDraggable(card);
      stats.insertBefore(card, $('#stat-up'));
    }
    card.querySelector('.stat-head > span').textContent = name;
    card.querySelector('.stat-head > b').textContent = error ? '–' : `${percent.toFixed(0)} %`;
    const bar = card.querySelector('.bar i');
    bar.className = levelOf(percent / 100);
    bar.style.width = `${Math.min(100, percent)}%`;
    card.querySelector('small').textContent = error ? `${error} · ${d.path}` : `${fmtBytes(d.used)} / ${fmtBytes(d.total)} · ${d.path}`;
  }
  renderStatsOrder();
}

// ---------- Choix des disques (mode édition) ----------
async function openDisksDialog() {
  const list = $('#disksList');
  list.replaceChildren(h('p', { class: 'muted' }, t('disks.searching')));
  $('#disksForm').reset();
  $('#disksDialog').showModal();
  let detected = [];
  try {
    detected = await api('/api/disks');
  } catch (e) {
    list.replaceChildren(h('p', { class: 'error' }, errMsg(e)));
    return;
  }
  // Disques déjà affichés : ceux de la config, sinon le disque par défaut renvoyé par /api/system.
  const chosen = state.draft.disks?.length ? state.draft.disks : (state.system?.disks || []).map((d) => ({ path: d.path, label: '' }));
  const rows = [...chosen.map((c) => ({ ...detected.find((d) => d.path === c.path), ...c, checked: true }))];
  for (const d of detected) if (!rows.some((r) => r.path === d.path)) rows.push({ ...d, label: '', checked: false });
  if (!rows.length) {
    list.replaceChildren(h('p', { class: 'muted' }, t('disks.none')));
    return;
  }
  list.replaceChildren(...rows.map((r) => h('label', { class: 'disk-row', 'data-path': r.path },
    h('input', { type: 'checkbox', checked: r.checked }),
    h('span', { class: 'disk-info' },
      h('b', {}, r.path),
      h('small', { class: 'muted' }, r.total ? `${fmtBytes(r.used)} / ${fmtBytes(r.total)}${r.type ? ' · ' + r.type : ''}` : t('disks.notDetected'))),
    h('input', { class: 'disk-label', placeholder: t('disks.labelPlaceholder'), maxlength: 50, value: r.label || '' }))));
}

function submitDisks(e) {
  e.preventDefault();
  const disks = [...$('#disksList').querySelectorAll('.disk-row')]
    .filter((row) => row.querySelector('input[type=checkbox]').checked)
    .map((row) => ({ path: row.dataset.path, label: row.querySelector('.disk-label').value.trim() }));
  const extra = e.target.elements.extra.value.trim();
  if (extra && !disks.some((d) => d.path === extra)) disks.push({ path: extra, label: '' });
  state.draft.disks = disks;
  $('#disksDialog').close();
  updateSaveBar();
  toast(disks.length ? t('disks.selected', { count: disks.length }) : t('disks.defaultRestored'));
}

// ---------- Notifications (mode édition) ----------
// Le serveur vérifie les apps toutes les minutes et prévient quand l'une tombe ou revient. L'URL et
// le jeton ne sont jamais renvoyés au navigateur : vides = inchangés.
const NOTIFY_TYPES = {
  ntfy: { token: 'optional' },
  gotify: { token: 'required' },
  discord: { token: null },
  webhook: { token: 'optional' },
};

function openNotifyDialog() {
  const f = $('#notifyForm').elements;
  const n = state.draft.notify || { type: '' };
  f.type.replaceChildren(...['', ...Object.keys(NOTIFY_TYPES)].map((k) =>
    h('option', { value: k, selected: k === (n.type || '') }, t(`notify.type.${k || 'none'}`))));
  f.url.value = '';
  f.token.value = '';
  f.clearToken.checked = false;
  updateNotifyFields();
  $('#notifyDialog').showModal();
}

function updateNotifyFields() {
  const form = $('#notifyForm');
  const f = form.elements;
  const type = f.type.value;
  const spec = NOTIFY_TYPES[type];
  const saved = state.draft.notify?.type === type ? state.draft.notify : {};
  form.querySelector('[data-notify-field="url"]').hidden = !spec;
  form.querySelector('[data-notify-field="token"]').hidden = !spec?.token;
  form.querySelector('[data-notify-test]').hidden = !spec;
  // Champ masqué : jamais obligatoire (le navigateur bloquerait l'envoi sur un champ invisible).
  f.url.required = false;
  f.token.required = false;
  if (!spec) return;
  f.url.placeholder = saved.hasUrl ? t('notify.urlUnchanged') : t(`notify.placeholder.${type}`);
  f.url.required = !saved.hasUrl;
  form.querySelector('[data-notify-url-help]').textContent = t(`notify.urlHelp.${type}`);
  form.querySelector('[data-notify-token-label]').textContent = t(spec.token === 'required' ? 'notify.token' : 'notify.tokenOptional');
  form.querySelector('[data-notify-token-help]').textContent = spec.token ? t(`notify.tokenHelp.${type}`) : '';
  f.token.placeholder = saved.hasToken ? t('widget.keyUnchanged') : '';
  f.token.required = spec.token === 'required' && !saved.hasToken;
  form.querySelector('[data-notify-clear]').hidden = !(spec.token === 'optional' && saved.hasToken);
}

// Réglages du formulaire, au format attendu par le serveur.
function notifyFromForm() {
  const f = $('#notifyForm').elements;
  const type = f.type.value;
  if (!type) return { type: '' };
  const out = { type, lang: LANG };
  if (f.url.value.trim()) out.url = f.url.value.trim();
  if (f.token.value.trim()) out.token = f.token.value.trim();
  if (!f.clearToken.closest('[hidden]') && f.clearToken.checked) out.clearToken = true;
  return out;
}

function submitNotify(e) {
  e.preventDefault();
  const n = notifyFromForm();
  const saved = state.draft.notify?.type === n.type ? state.draft.notify : {};
  state.draft.notify = n.type
    ? { ...n, hasUrl: !!n.url || !!saved.hasUrl, hasToken: !n.clearToken && (!!n.token || !!saved.hasToken) }
    : { type: '' };
  $('#notifyDialog').close();
  render();
}

async function testNotify(btn) {
  btn.disabled = true;
  try {
    await api('/api/notify/test', { method: 'POST', body: notifyFromForm() });
    toast(t('notify.testOk'));
  } catch (e) {
    toast(errMsg(e), true);
  } finally {
    btn.disabled = false;
  }
}

// ---------- Sauvegarde : export et import de la config (mode édition) ----------
// L'export télécharge la config enregistrée (route serveur, admin seulement). L'import remplace le
// brouillon : rien n'est écrit avant « Enregistrer », qui passe par les vérifications habituelles.
function openBackupDialog() {
  const form = $('#backupForm');
  form.elements.secrets.checked = false;
  form.querySelector('[data-backup-warning]').hidden = true;
  $('#backupDialog').showModal();
}

function exportConfig() {
  const secrets = $('#backupForm').elements.secrets.checked;
  // Lien de téléchargement : le cookie de session part avec la requête, le serveur nomme le fichier.
  const link = h('a', { href: `/api/config/export${secrets ? '?secrets=1' : ''}`, download: '', hidden: true });
  document.body.append(link);
  link.click();
  link.remove();
}

async function importConfig(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    toast(t('backup.invalid'), true);
    return;
  }
  // Fichier exporté, ou data/config.json copié tel quel.
  const cfg = data?.format === 'server-dashboard-config' ? data.config : data;
  if (!cfg || typeof cfg !== 'object' || !Array.isArray(cfg.categories)) {
    toast(t('backup.invalid'), true);
    return;
  }
  if (isDirty() && !confirm(t('backup.replaceConfirm'))) return;
  // Sans secret dans le fichier, le serveur garde ceux des widgets de même identifiant et de même
  // type : le formulaire doit alors les afficher comme « inchangés ».
  const saved = new Map(state.config.widgets.map((w) => [w.id, w]));
  // Fichier d'une autre version ou écrit à la main : widgets d'un type inconnu ici écartés, catégories
  // sans tuiles complétées. Sans ça, le rendu plantait et laissait le mode édition cassé (#150).
  const listed = (Array.isArray(cfg.widgets) ? cfg.widgets : []).filter((w) => w && typeof w === 'object');
  const known = listed.filter((w) => WIDGET_TYPES[w.type]);
  const categories = cfg.categories.filter((c) => c && typeof c === 'object')
    .map((c) => ({ ...c, apps: (Array.isArray(c.apps) ? c.apps : []).filter((a) => a && typeof a === 'object') }));
  const widgets = known.map((w) => {
    const old = saved.get(w.id);
    const keep = old && old.type === w.type ? old : {};
    return { ...w, hasApiKey: !!w.apiKey || !!keep.hasApiKey, hasPassword: !!w.password || !!keep.hasPassword };
  });
  // Notifications : URL présente dans le fichier (export avec secrets) = appliquées telles quelles.
  // Sinon on garde celles du dashboard si le service est le même, ou on les désactive (une URL
  // manquante empêcherait l'enregistrement) ; absentes du fichier (ancien config.json) = inchangées.
  const ours = state.draft.notify || { type: '' };
  let notify = ours;
  if (cfg.notify && typeof cfg.notify === 'object') {
    if (!cfg.notify.type || cfg.notify.url) notify = cfg.notify;
    else if (ours.type === cfg.notify.type) notify = { ...ours, lang: cfg.notify.lang || ours.lang };
    else notify = { type: '' };
  }
  const before = state.draft;
  state.draft = { ...cfg, categories, widgets, notify, revision: state.draft.revision };
  try {
    render();
  } catch (e) {
    console.error(e);
    state.draft = before;
    render();
    toast(t('backup.invalid'), true);
    return;
  }
  $('#backupDialog').close();
  const skipped = listed.length - known.length;
  toast(t(data.secrets === false ? 'backup.importedNoSecrets' : 'backup.imported')
    + (skipped ? `. ${t('backup.skippedWidgets', { count: skipped })}` : ''), !!skipped);
}

// ---------- Apparence (#95) ----------
// Couleur d'accent : data-accent (style.css), retenue pour l'appliquer dès l'ouverture (theme.js).
function applyAppearance(cfg) {
  const { accent, background, backgroundOpacity = 35, cardBlur = 8 } = cfg.appearance || {};
  const root = document.documentElement;
  if (accent) root.dataset.accent = accent;
  else delete root.dataset.accent;
  try {
    if (accent) localStorage.setItem('sd-accent', accent);
    else localStorage.removeItem('sd-accent');
  } catch { /* stockage indisponible */ }
  root.classList.toggle('has-bg', !!background);
  if (!background) return;
  // Guillemets et espaces encodés : l'adresse ne peut pas sortir de url("…").
  root.style.setProperty('--bg-image', `url("${background.replace(/["\\\s]/g, (c) => encodeURIComponent(c))}")`);
  root.style.setProperty('--bg-opacity', backgroundOpacity / 100);
  root.style.setProperty('--card-blur', `${cardBlur}px`);
}

const BACKGROUND_MAX_BYTES = 8 * 1024 * 1024; // même limite que server.js

async function uploadBackground(file) {
  if (file.size > BACKGROUND_MAX_BYTES) return toast(t('display.backgroundTooBig'), true);
  try {
    const res = await fetch('/api/background', { method: 'POST', body: file, headers: { 'Content-Type': file.type || 'application/octet-stream' } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || t('common.error', { status: res.status })), { code: data.code, params: data.params });
    $('#displayForm').elements.background.value = data.url;
  } catch (e) {
    toast(errMsg(e), true);
  }
}

// ---------- Options d'affichage (mode édition) ----------
function openDisplayDialog() {
  const form = $('#displayForm');
  const display = displayOptions(state.draft);
  for (const key of DISPLAY_TOGGLES) form.elements[key].checked = display[key];
  form.elements.statusStyle.value = display.statusStyle;
  form.elements.tileSize.value = state.draft.tileSize || 'normal';
  const look = state.draft.appearance || {};
  form.elements.accent.value = look.accent || 'blue';
  form.elements.background.value = look.background || '';
  form.elements.backgroundOpacity.value = look.backgroundOpacity ?? 35;
  form.elements.cardBlur.value = look.cardBlur ?? 8;
  // Moteur de recherche : un des moteurs proposés, aucun, ou une adresse personnalisée.
  const engine = state.draft.searchEngine || 'duckduckgo';
  const preset = engine in SEARCH_ENGINES || engine === 'none';
  form.elements.searchEngine.value = preset ? engine : 'custom';
  form.elements.searchUrl.value = preset ? '' : engine;
  syncEngineUrl();
  $('#displayDialog').showModal();
}

function syncEngineUrl() {
  const f = $('#displayForm').elements;
  const custom = f.searchEngine.value === 'custom';
  $('#displayForm [data-engine-url]').hidden = !custom;
  f.searchUrl.disabled = !custom;
  f.searchUrl.required = custom;
}

function submitDisplay(e) {
  e.preventDefault();
  const form = e.target;
  state.draft.display = {
    ...Object.fromEntries(DISPLAY_TOGGLES.map((k) => [k, form.elements[k].checked])),
    statusStyle: form.elements.statusStyle.value || 'dot',
  };
  state.draft.tileSize = form.elements.tileSize.value;
  // Bleu : la couleur par défaut, sans réglage. Sans image, ni visibilité ni flou.
  const background = form.elements.background.value.trim();
  state.draft.appearance = {
    ...(form.elements.accent.value !== 'blue' ? { accent: form.elements.accent.value } : {}),
    ...(background ? { background, backgroundOpacity: Number(form.elements.backgroundOpacity.value), cardBlur: Number(form.elements.cardBlur.value) } : {}),
  };
  const engine = form.elements.searchEngine.value;
  state.draft.searchEngine = engine === 'custom' ? form.elements.searchUrl.value.trim() : engine;
  $('#displayDialog').close();
  render();
}

// ---------- Statut des services ----------
// Charge des VM / conteneurs liés aux tuiles : seulement s'il y en a.
// Données des tuiles (statut, charge liée) : rangées dans state[key], tuiles mises à jour sur place.
async function refreshTileData(key, path) {
  try {
    state[key] = await api(path);
    if (!state.editing) updateTiles();
  } catch { /* serveur momentanément injoignable : prochain tour */ }
}

const refreshStatus = () => refreshTileData('status', '/api/status');
const refreshLinks = () => state.config.categories.some((c) => c.apps.some((a) => a.link)) && refreshTileData('links', '/api/links');

// ---------- Docker ----------
async function refreshDocker() {
  try {
    state.docker = await api('/api/docker/containers');
  } catch (e) {
    state.docker = { available: false, error: e.message };
  }
  renderDocker();
}

function renderDocker() {
  const d = state.docker;
  const body = $('#dockerBody');
  if (!d) return;
  // Pas de socket Docker (installation sans Docker, LXC…) : le panneau n'a rien à montrer.
  const notInstalled = !d.available && /ENOENT|ECONNREFUSED/.test(d.error || '');
  $('#dockerSection').hidden = notInstalled;
  if (notInstalled) return;
  if (!d.available) {
    $('#dockerSummary').textContent = '';
    body.replaceChildren(h('p', { class: 'muted' }, /EACCES/.test(d.error || '')
      ? t('docker.eacces')
      : t('docker.unreachable', { error: d.error })));
    return;
  }
  const running = d.containers.filter((c) => c.state === 'running').length;
  $('#dockerSummary').textContent = t('docker.running', { running, total: d.containers.length });
  if (!d.containers.length) {
    body.replaceChildren(h('p', { class: 'muted' }, t('docker.none')));
    return;
  }
  body.replaceChildren(h('div', { class: 'containers' }, d.containers.map((c) => {
    const dotClass = c.state === 'running' ? 'ok' : c.state === 'restarting' || c.state === 'paused' ? 'warn' : 'bad';
    const actions = h('div', { class: 'actions' });
    if (state.authed) {
      if (c.state === 'running') {
        actions.append(
          h('button', { class: 'btn btn-sm', onclick: (e) => dockerAction(c, 'restart', e.target) }, t('docker.restart')),
          h('button', { class: 'btn btn-sm', onclick: (e) => dockerAction(c, 'stop', e.target) }, t('docker.stop')));
      } else {
        actions.append(h('button', { class: 'btn btn-sm', onclick: (e) => dockerAction(c, 'start', e.target) }, t('docker.start')));
      }
    }
    return h('div', { class: 'container-row' },
      h('span', { class: `dot ${dotClass}`, title: c.state }),
      h('span', { class: 'name', title: c.name }, c.name),
      h('span', { class: 'image', title: c.image }, c.image),
      h('span', { class: 'status' }, c.status),
      actions);
  })));
}

const ACTION_DONE = { start: 'docker.started', stop: 'docker.stopped', restart: 'docker.restarted' };

async function dockerAction(c, action, btn) {
  btn.disabled = true;
  btn.textContent = '…';
  try {
    await api(`/api/docker/containers/${c.id}/${action}`, { method: 'POST' });
    toast(t(ACTION_DONE[action], { name: c.name }));
  } catch (e) {
    toast(errMsg(e), true);
  }
  refreshDocker();
}

// ---------- Horloge ----------
function tickClock() {
  $('#clock').textContent = new Date().toLocaleString(LOCALE, {
    weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
  });
}

// ---------- Thème ----------
// Le bouton montre le thème vers lequel on bascule (☀️ en sombre, 🌙 en clair).
function renderThemeBtn() {
  const toLight = currentTheme() === 'dark';
  const btn = $('#themeBtn');
  btn.textContent = toLight ? '☀️' : '🌙';
  btn.title = t(toLight ? 'theme.toLight' : 'theme.toDark');
  btn.setAttribute('aria-label', btn.title);
}

// Éléments de la barre du haut que l'admin peut masquer (même liste que DISPLAY_OPTIONS dans config.js).
const DISPLAY_TOGGLES = ['search', 'theme', 'lang'];
// Ceux qu'il a choisi d'afficher (tous par défaut).
const displayOptions = (cfg) => ({ search: true, theme: true, lang: true, statusStyle: 'dot', ...cfg.display });

// ---------- Recherche rapide ----------
// Commencer à taper n'importe où (ou « / ») ouvre le champ. Il filtre les tuiles et propose, sous
// le champ, les tuiles trouvées, l'adresse tapée à ouvrir et une recherche web (#91). Flèches pour
// choisir, Entrée pour ouvrir, Échap pour vider.
const SEARCH_ENGINES = {
  duckduckgo: ['DuckDuckGo', 'https://duckduckgo.com/?q=%s'],
  google: ['Google', 'https://www.google.com/search?q=%s'],
  bing: ['Bing', 'https://www.bing.com/search?q=%s'],
  brave: ['Brave', 'https://search.brave.com/search?q=%s'],
  qwant: ['Qwant', 'https://www.qwant.com/?q=%s'],
  ecosia: ['Ecosia', 'https://www.ecosia.org/search?q=%s'],
};

// Recherche web de `q` avec le moteur choisi (une adresse personnalisée : %s, ou les mots à la fin).
function webSearch(q) {
  const engine = current()?.searchEngine || 'duckduckgo';
  const [name, tpl] = SEARCH_ENGINES[engine] || [null, engine];
  if (!/^https?:\/\//i.test(tpl)) return null; // « none »
  const words = encodeURIComponent(q);
  return { name, url: tpl.includes('%s') ? tpl.replaceAll('%s', words) : tpl + words };
}

// Le texte ressemble-t-il à une adresse ? (https://…, nas.maison, 192.168.1.10:8096, localhost:3000)
function typedUrl(q) {
  if (/^https?:\/\/\S+$/i.test(q)) return q;
  const host = /^(localhost|\d{1,3}(\.\d{1,3}){3}|[a-z0-9-]+(\.[a-z0-9-]+)+)(:\d{1,5})?(\/\S*)?$/i;
  return host.test(q) && !/^\d+(\.\d+)?$/.test(q) ? `http://${q}` : null;
}

function searchItems() {
  const q = state.search.trim();
  if (!q) return [];
  // Les tuiles affichées (déjà filtrées), dans l'ordre du tableau.
  const items = [...document.querySelectorAll('#board a.tile')].slice(0, 6).map((a) => ({
    href: a.href, icon: a.querySelector('.tile-icon')?.cloneNode(true),
    label: a.querySelector('.tile-name').textContent, sub: a.querySelector('.tile-desc')?.textContent || a.host,
  }));
  const url = typedUrl(q);
  if (url) items.push({ href: url, glyph: '↗', label: t('search.open', { url: url.replace(/^http:\/\//, '') }) });
  const web = webSearch(q);
  if (web) items.push({ href: web.url, glyph: '⌕', label: web.name ? t('search.web', { query: q, engine: web.name }) : t('search.webCustom', { query: q }) });
  return items;
}

function renderSearchMenu() {
  const input = $('#search');
  const menu = $('#searchMenu');
  state.searchItems = state.searchEnabled && document.activeElement === input ? searchItems() : [];
  state.searchIndex = Math.max(0, Math.min(state.searchIndex, state.searchItems.length - 1));
  menu.hidden = !state.searchItems.length;
  input.setAttribute('aria-expanded', String(!menu.hidden));
  menu.replaceChildren(...state.searchItems.map((it, i) => h('li', {
    id: `search-item-${i}`, role: 'option', 'aria-selected': String(i === state.searchIndex),
    // mousedown : avant que le champ perde le focus (ce qui fermerait la liste).
    onmousedown: (e) => { e.preventDefault(); openSearchItem(it); },
    onmousemove: () => { if (state.searchIndex !== i) { state.searchIndex = i; renderSearchMenu(); } },
  }, it.icon || h('span', { class: 'search-glyph', 'aria-hidden': 'true' }, it.glyph),
  h('span', { class: 'search-text' }, h('b', {}, it.label), it.sub ? h('small', {}, it.sub) : null))));
  if (menu.hidden) input.removeAttribute('aria-activedescendant');
  else input.setAttribute('aria-activedescendant', `search-item-${state.searchIndex}`);
}

// Dans un nouvel onglet, comme les tuiles.
function openSearchItem(it) {
  if (it) window.open(it.href, '_blank', 'noopener');
}

function bindSearch() {
  const input = $('#search');
  const close = () => { state.searchOpen = false; render(); };
  input.addEventListener('input', () => { state.search = input.value; state.searchIndex = 0; render(); });
  input.addEventListener('focus', renderSearchMenu);
  input.addEventListener('blur', () => { if (!input.value) close(); else renderSearchMenu(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      input.value = state.search = '';
      input.blur();
      close();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      openSearchItem(state.searchItems[state.searchIndex]);
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && state.searchItems.length) {
      e.preventDefault();
      const n = state.searchItems.length;
      state.searchIndex = (state.searchIndex + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
      renderSearchMenu();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || !state.searchEnabled) return;
    if (e.target.closest('input, textarea, select, [contenteditable]') || document.querySelector('dialog[open]')) return;
    // Une lettre, un chiffre… ouvre la recherche avec ce caractère ; pas Espace (défilement de la page).
    const typed = e.key.length === 1 && e.key !== ' ' && e.key !== '/';
    if (e.key !== '/' && !typed) return;
    e.preventDefault();
    if (input.hidden) { state.searchOpen = true; render(); }
    input.focus();
    if (typed) {
      input.value += e.key;
      input.dispatchEvent(new Event('input'));
    }
  });
}

// ---------- Démarrage ----------
async function init() {
  applyStaticI18n();
  $('#langBtn').addEventListener('click', () => setLang(LANG === 'fr' ? 'en' : 'fr'));
  renderThemeBtn();
  bindSearch();
  // Nombre de colonnes de la grille selon la largeur disponible.
  new ResizeObserver(layoutBoard).observe($('#board'));
  ['#stat-cpu', '#stat-mem', '#stat-up'].forEach((id) => makeStatDraggable($(id)));
  // En édition, pas de glisser natif (images, liens) : il couperait celui au pointeur.
  document.addEventListener('dragstart', (e) => { if (state.editing) e.preventDefault(); });
  $('#themeBtn').addEventListener('click', () => {
    setTheme(currentTheme() === 'dark' ? 'light' : 'dark');
    renderThemeBtn();
  });
  // Sans choix enregistré, suivre le système quand il change.
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', renderThemeBtn);
  $('#editBtn').addEventListener('click', startEditing);
  $('#cancelBtn').addEventListener('click', () => { if (confirmDiscard()) stopEditing(); });
  $('#saveBtn').addEventListener('click', save);
  $('#discardBtn').addEventListener('click', discardChanges);
  // Ctrl / Cmd + S enregistre en mode édition (au lieu d'enregistrer la page HTML).
  document.addEventListener('keydown', (e) => {
    if (!state.editing || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 's') return;
    e.preventDefault();
    if (isDirty() && !$('#saveBtn').disabled) save();
  });
  // Fermer l'onglet ou recharger avec des modifications : le navigateur demande confirmation.
  window.addEventListener('beforeunload', (e) => { if (isDirty()) e.preventDefault(); });
  $('#authBtn').addEventListener('click', onAuthClick);
  $('#addCatBtn').addEventListener('click', () => openCategoryDialog());
  $('#categoryForm').addEventListener('submit', submitCategory);
  $('#addTabBtn').addEventListener('click', addTab);
  $('#tabs').addEventListener('keydown', onTabsKey);
  window.addEventListener('hashchange', () => {
    const cfg = current();
    if (!cfg) return;
    const id = initialTab(cfg);
    if (id && id !== state.tab) selectTab(id);
  });
  $('#renameBoardBtn').addEventListener('click', async () => {
    const title = await askText(t('board.rename'), t('common.title'), state.draft.title);
    if (title) { state.draft.title = title; render(); }
  });
  $('#addWidgetBtn').addEventListener('click', () => openWidgetDialog());
  fillCatalogList();
  $('#appForm').elements.catalog.addEventListener('input', applyCatalog);
  $('#appForm').elements.category.addEventListener('change', syncFavoriteFields);
  $('#disksBtn').addEventListener('click', openDisksDialog);
  $('#disksForm').addEventListener('submit', submitDisks);
  $('#displayBtn').addEventListener('click', openDisplayDialog);
  const displayForm = $('#displayForm');
  displayForm.querySelector('[data-background-upload]').addEventListener('click', () => displayForm.elements.backgroundFile.click());
  displayForm.elements.backgroundFile.addEventListener('change', (e) => {
    const [file] = e.target.files;
    e.target.value = ''; // le même fichier pourra être rechoisi
    if (file) uploadBackground(file);
  });
  $('#backupBtn').addEventListener('click', openBackupDialog);
  $('#notifyBtn').addEventListener('click', openNotifyDialog);
  $('#notifyForm').elements.type.addEventListener('change', updateNotifyFields);
  $('#notifyForm').addEventListener('submit', submitNotify);
  $('#notifyForm').querySelector('[data-notify-test]').addEventListener('click', (e) => testNotify(e.target));
  const backup = $('#backupForm');
  backup.elements.secrets.addEventListener('change', (e) => { backup.querySelector('[data-backup-warning]').hidden = !e.target.checked; });
  backup.querySelector('[data-backup-export]').addEventListener('click', exportConfig);
  backup.querySelector('[data-backup-import]').addEventListener('click', () => backup.elements.file.click());
  backup.elements.file.addEventListener('change', (e) => {
    const [file] = e.target.files;
    e.target.value = ''; // le même fichier pourra être rechoisi
    if (file) importConfig(file);
  });
  $('#displayForm').addEventListener('submit', submitDisplay);
  $('#displayForm').elements.searchEngine.addEventListener('change', syncEngineUrl);
  $('#widgetForm').addEventListener('submit', submitWidget);
  $('#widgetForm').elements.type.addEventListener('change', updateWidgetFields);
  $('#widgetForm').elements.clearApiKey.addEventListener('change', syncClearBoxes);
  $('#widgetForm').elements.clearPassword.addEventListener('change', syncClearBoxes);
  $('#loginForm').addEventListener('submit', submitLogin);
  $('#appForm').addEventListener('submit', submitApp);
  $('#appForm').elements.checkMode.addEventListener('change', syncCheckTarget);
  $('#textForm').addEventListener('submit', (e) => { e.preventDefault(); $('#textDialog').close('ok'); });
  document.querySelectorAll('dialog').forEach(bindCloseButtons);

  tickClock();
  setInterval(tickClock, 10_000);

  const me = await api('/api/me');
  state.authed = me.authenticated;
  state.defaultPassword = me.defaultPassword;
  state.loginRequired = me.loginRequired;
  if (state.loginRequired && !state.authed) return showLoginGate();

  state.config = await api('/api/config');
  if (!displayOptions(state.config).lang) followBrowserLang();
  state.tab = initialTab(state.config);
  render();
  refreshVersion();

  refreshSystem();
  refreshStatus();
  refreshLinks();
  refreshDocker();
  scheduleWidgets();
  setInterval(refreshSystem, 5_000);
  setInterval(refreshStatus, 30_000);
  setInterval(refreshLinks, 30_000);
  setInterval(refreshDocker, 10_000);
}

// Page vide avec un message à la place du tableau (connexion requise, erreur de chargement…).
function showBlocker(message, action) {
  $('#stats').hidden = true;
  $('#dockerSection').hidden = true;
  itemObserver.disconnect();
  $('#board').replaceChildren();
  boardMessage(h('div', { class: 'empty' }, h('p', {}, message), action));
}

function showLoginGate() {
  $('#authBtn').textContent = t('btn.login');
  showBlocker(t('gate.private'), h('button', { class: 'btn btn-primary', onclick: onAuthClick }, t('login.submit')));
  onAuthClick();
}

// Après le chargement de tous les scripts, dont ceux de public/widgets/.
document.addEventListener('DOMContentLoaded', () => {
  init().catch((e) => showBlocker(t('gate.loadError', { error: errMsg(e) })));
});
