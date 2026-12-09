import { categories, extract, load, loadGlobal, sources } from './catalog.js';

const $ = selector => document.querySelector(selector);
const source = $('#source');
const category = $('#category');
const grid = $('#grid');
const status = $('#status');
const detail = $('#detail');
const retry = $('#retry');
const pageSize = 48;
const format = new Intl.NumberFormat('es-AR');
const collator = new Intl.Collator('es', {numeric:true, sensitivity:'base'});
const cache = new Map();
let imported = [];
let page = 1;
let generation = 0;
let rows = [];
let active = false;
let unavailable = [];

function options(values) {
  category.replaceChildren(...values.map(([key, name]) => new Option(name, key)));
}

function picture(row, lazy) {
  const box = document.createElement('div');
  box.className = 'picture';
  if (/^#[0-9a-f]{6}$/i.test(row.color)) box.style.setProperty('--rarity', row.color);
  const image = new Image();
  image.alt = lazy ? '' : row.name;
  image.loading = lazy ? 'lazy' : 'eager';
  image.decoding = 'async';
  image.referrerPolicy = 'no-referrer';
  image.addEventListener('error', () => { box.textContent = 'Imagen no disponible'; }, {once:true});
  image.src = row.image;
  box.append(image);
  return box;
}

function show(row) {
  $('#detail-image').replaceChildren(picture(row, false));
  $('#detail-name').textContent = row.name;
  $('#detail-type').textContent = [sources[row.source], row.category, row.rarity, row.id].filter(Boolean).join(' · ');
  $('#detail-description').textContent = typeof row.description === 'string' ? row.description.replace(/<[^>]*>/g, '') : '';
  $('#original').href = row.image;
  detail.showModal();
}

function card(row) {
  const button = document.createElement('button');
  button.className = 'card';
  const caption = document.createElement('span');
  caption.className = 'caption';
  const name = document.createElement('strong');
  name.textContent = row.name;
  const meta = document.createElement('small');
  meta.textContent = [sources[row.source], row.category, row.rarity].filter(Boolean).join(' · ');
  caption.append(name, meta);
  button.append(picture(row, true), caption);
  button.addEventListener('click', () => show(row));
  return button;
}

const normalize = value => String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const groupKey = row => row.source ? row.source + '|' + row.category : row.category;
function render() {
  if (active) return;
  const query = normalize($('#search').value.trim()).split(/\s+/).filter(Boolean);
  const group = source.value === 'api' ? '' : category.value;
  const found = rows.filter(row => (!group || groupKey(row) === group) &&
    (!query.length || query.every(word => normalize([row.name, row.id, row.rarity, row.category, sources[row.source]].join(' ')).includes(word))));
  const order = $('#sort').value;
  if (order !== 'default') found.sort((a,b) => collator.compare(a.name,b.name) * (order === 'az' ? 1 : -1));
  const pages = Math.max(1, Math.ceil(found.length / pageSize));
  page = Math.min(page, pages);
  const start = (page - 1) * pageSize;
  grid.replaceChildren(...found.slice(start, start + pageSize).map(card));
  status.textContent = found.length
    ? format.format(found.length) + (found.length === 1 ? ' resultado' : ' resultados')
    : rows.length ? 'No hay imágenes que coincidan con los filtros.'
    : source.value === 'parser' ? 'No se encontraron imágenes asociadas a los datos locales de Items Parser.'
    : source.value === 'import' ? 'Elegí un archivo JSON en la sección Fuentes.'
    : 'No se encontraron imágenes en este origen.';
  if (unavailable.length) status.textContent += ' No se pudieron cargar: ' + unavailable.join(', ') + '.';
  $('.pagination').hidden = pages === 1;
  $('#page').textContent = 'Página ' + page + ' de ' + format.format(pages);
  $('#prev').disabled = page === 1;
  $('#next').disabled = page === pages;
}

function cachedLoad(selected, group) {
  const key = selected === 'api' ? group : selected;
  if (!cache.has(key)) {
    cache.set(key, load(selected, group).catch(error => {
      cache.delete(key);
      throw error;
    }));
  }
  return cache.get(key);
}

async function refresh() {
  const current = ++generation;
  const selected = source.value;
  const group = category.value;
  page = 1;
  active = true;
  unavailable = [];
  retry.hidden = true;
  grid.replaceChildren();
  $('.pagination').hidden = true;
  status.textContent = 'Cargando imágenes…';
  try {
    const result = selected === 'global' ? await loadGlobal(cachedLoad) : null;
    const items = result ? result.rows.concat(imported.map(row => ({...row, source:'import'})))
      : selected === 'import' ? imported : await cachedLoad(selected, group);
    if (current !== generation) return;
    rows = items;
    unavailable = result?.unavailable ?? [];
    retry.hidden = !unavailable.length;
    if (selected !== 'api') {
      const groups = new Map(rows.map(row => [groupKey(row), row.source ? sources[row.source] + ' · ' + row.category : row.category]));
      options([['','Todas'], ...Array.from(groups).sort((a,b) => collator.compare(a[1],b[1]))]);
      if (groups.has(group)) category.value = group;
    }
    active = false;
    render();
  } catch {
    if (current !== generation) return;
    active = false;
    rows = [];
    status.textContent = 'No se pudo cargar este origen. Revisá tu conexión o importá un archivo JSON.';
    retry.hidden = false;
  }
}

function changeSource() {
  options(source.value === 'api' ? Object.entries(categories) : [['','Todas']]);
  refresh();
}
source.addEventListener('change', changeSource);
category.addEventListener('change', () => {
  if (source.value === 'api') refresh();
  else { page = 1; render(); }
});
for (const [selector, event] of [['#search','input'], ['#sort','change']]) {
  $(selector).addEventListener(event, () => { page = 1; render(); });
}
for (const [selector, step] of [['#prev',-1], ['#next',1]]) {
  $(selector).addEventListener('click', () => { page += step; render(); status.scrollIntoView({block:'nearest'}); });
}
retry.addEventListener('click', refresh);
$('#files').addEventListener('change', async event => {
  const files = Array.from(event.target.files);
  const results = await Promise.allSettled(files.map(async file => extract(JSON.parse(await file.text()), file.name)));
  imported = results.flatMap(result => result.status === 'fulfilled' ? result.value : []);
  const errors = results.filter(result => result.status === 'rejected').length;
  $('#import-status').textContent = format.format(imported.length) + ' imágenes importadas.' +
    (errors ? ' Archivos con error: ' + errors + '.' : '');
  source.value = 'import';
  $('#search').value = '';
  changeSource();
});
changeSource();
