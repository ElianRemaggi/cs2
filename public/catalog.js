const raw = 'https://raw.githubusercontent.com/';
const apiRoot = raw + 'ByMykel/CSGO-API/main/public/api/en/';
const trackerRoot = raw + 'ByMykel/counter-strike-image-tracker/main/static/';
const schemaRoot = raw + 'somespecialone/cs2-items-schema/master/schemas/';
export const categories = {
  skins:'Skins', crates:'Cajas y cápsulas', stickers:'Stickers', agents:'Agentes',
  collections:'Colecciones', keychains:'Llaveros', graffiti:'Grafitis', patches:'Parches',
  collectibles:'Coleccionables', music_kits:'Kits de música', keys:'Llaves', base_weapons:'Objetos base',
  sticker_slabs:'Stickers encapsulados', highlights:'Jugadas destacadas', pets:'Mascotas', tools:'Herramientas',
  skins_not_grouped:'Variantes de skins'
};
export const sources = {
  api:'Catálogo de ítems', tracker:'Rastreador de imágenes', imagenes:'Archivos locales',
  schema:'CS2 Items Schema', parser:'Items Parser', import:'JSON importado'
};
const schemaFiles = ['definitions','items','paints','containers','collections','sticker_kits','musics','charms'];
const cleanPath = path => path.replace(/^\/+/, '').replace(/^(?:panorama\/images|materials\/models\/weapons\/customization)\//, '')
  .replace(/(?:_png)?\.(?:png|webp|svg|avif|jpg|jpeg|gif)$|\.v(?:mat|tex)(?:_c)?$/i, '');
const label = path => path.split('/').pop().replace(/\.[a-z]+$/i, '').replaceAll('_', ' ');
const pathCategory = key => key.split('/').slice(0, 2).join('/') || 'Otros';
const localPath = (source, path) => '/' + source + '/' + path.split('/').map(encodeURIComponent).join('/');

async function json(url) {
  const response = await fetch(url, {signal: AbortSignal.timeout(30000)});
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response.json();
}

function url(value) {
  if (typeof value !== 'string') return '';
  try {
    const parsed = new URL(value.startsWith('//') ? 'https:' + value : value);
    return ['https:', 'http:'].includes(parsed.protocol) ? parsed.href : '';
  } catch { return ''; }
}

export function extract(data, category, lookup = new Map(), maxDepth = Infinity) {
  const rows = [];
  function visit(value, key = '', parentName = '', depth = 0) {
    if (typeof value === 'string') {
      if (key.includes('/') && url(value)) {
        rows.push({name:label(key), id:key, category:pathCategory(key), image:url(value)});
      }
      return;
    }
    if (!value || typeof value !== 'object') return;
    const name = [value.name, value.market_hash_name, value.item_name, value.display_name, value.localized_name]
      .find(text => typeof text === 'string') || parentName;
    const paths = [value.image, value.image_url, value.image_inventory, value.image_path, value.icon_url, value.icon, value.texture, value.image_alt, value.large_image];
    const images = new Set(paths.map(path => typeof path === 'string' && (url(path) || lookup.get(cleanPath(path)))).filter(Boolean));
    for (const image of images) {
      rows.push({
        name:name || label(key), id:String(value.id ?? key), category, image,
        rarity:value.rarity?.name ?? value.rarity, color:value.rarity?.color, description:value.description
      });
    }
    if (depth === maxDepth) return;
    for (const [child, entry] of Object.entries(value)) {
      if (entry && (typeof entry === 'object' || child.includes('/'))) visit(entry, child, name, depth + 1);
    }
  }
  visit(data);
  return [...new Map(rows.map(row => [JSON.stringify([row.id, row.image, row.name]), row])).values()];
}

let manifest;
const getManifest = () => manifest ??= json('/local.json').catch(error => {
  manifest = undefined;
  throw error;
});

async function apiData(files, category) {
  const file = category + '.json';
  return json(files.api.includes(file) ? localPath('api', file) : apiRoot + file);
}

export async function loadGlobal(loadSource) {
  const groups = [
    ...Object.keys(categories).map(category => ['api', category]),
    ...['tracker','imagenes','schema','parser'].map(source => [source])
  ];
  const results = await Promise.allSettled(groups.map(([source, category]) => loadSource(source, category)));
  const unavailable = new Set();
  const rows = results.flatMap((result, index) => {
    const [source, category] = groups[index];
    if (result.status === 'fulfilled') return result.value.map(row => ({...row, source}));
    unavailable.add(category ? categories[category] : sources[source]);
    return [];
  });
  return {rows, unavailable:[...unavailable]};
}

let imageIndex;
function imageSources(files) {
  return imageIndex ??= (async () => {
    const byKey = new Map(files.imagenes.map(file => [cleanPath(file), localPath('imagenes', file)]));
    const byUrl = new Map(files.imagenes.map(file => [trackerRoot + file.split('/').map(encodeURIComponent).join('/'), localPath('imagenes', file)]));
    const index = await json(files.tracker.includes('images.json') ? '/tracker/images.json' : trackerRoot + 'images.json');
    for (const [key, value] of Object.entries(index)) {
      const image = url(value);
      const local = byKey.get(cleanPath(key));
      if (image && local) byUrl.set(image, local);
      if (image && !local) byKey.set(cleanPath(key), image);
    }
    return {index, byKey, byUrl};
  })().catch(error => {
    imageIndex = undefined;
    throw error;
  });
}

function schemaMatches(tables, catalog) {
  const imagesByName = new Map();
  const imagesByItem = new Map();
  const metadataByImage = new Map();
  for (const item of catalog) {
    const image = url(item.image);
    if (!item.name || !image) continue;
    metadataByImage.set(image, item);
    const name = item.name.trim().toLowerCase();
    if (!imagesByName.has(name)) imagesByName.set(name, new Set());
    imagesByName.get(name).add(image);
    if (item.paint_index != null && item.weapon?.weapon_id != null) {
      const key = '[' + item.paint_index + ']' + item.weapon.weapon_id;
      if (!imagesByItem.has(key)) imagesByItem.set(key, new Set());
      imagesByItem.get(key).add(image);
    }
  }
  const rows = [];
  for (const [table, data] of tables) {
    for (const [id, record] of Object.entries(data ?? {})) {
      if (!record || typeof record !== 'object') continue;
      const name = record.name ?? tables.get('definitions.json')?.[id]?.name;
      const fromName = typeof name === 'string' && imagesByName.get(name.trim().toLowerCase());
      const images = table === 'items.json' && imagesByItem.get(id) || (fromName?.size === 1 ? fromName : []);
      for (const image of images) {
        const matched = metadataByImage.get(image);
        rows.push({id, name:name || matched?.name || id, image, category:table, rarity:matched?.rarity?.name});
      }
    }
  }
  return rows;
}

export async function load(source, category) {
  const files = await getManifest();
  const preferLocal = (rows, byUrl) => rows.map(row => ({
    ...row, image:byUrl?.get(row.image) ?? row.image
  }));
  if (source === 'api') {
    const [data, images] = await Promise.all([apiData(files, category), imageSources(files).catch(() => null)]);
    return preferLocal(extract(data, categories[category], new Map(), 1), images?.byUrl);
  }
  if (source === 'imagenes') {
    return files.imagenes.map(file => ({
      id:file, name:label(file), category:pathCategory(cleanPath(file)), image:localPath(source, file)
    }));
  }
  if (source === 'tracker') {
    const images = await imageSources(files);
    return extract(images.index, 'Rastreador').map(row => ({
      ...row, image:images.byKey.get(cleanPath(row.id)) ?? row.image
    }));
  }
  const paths = source === 'schema' && !files.schema.length ? schemaFiles.map(name => name + '.json')
    : source === 'parser' && !files.parser.length ? ['cs2.json','csgo.json'] : files[source];
  if (!paths.length) return [];
  const results = await Promise.allSettled(paths.map(async file => {
    const address = source === 'schema' && !files.schema.length ? schemaRoot + file
      : localPath(source === 'parser' && !files.parser.length ? 'parser-input' : source, file);
    return [file, await json(address)];
  }));
  const tables = new Map(results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []));
  if (!tables.size) throw new Error('No se pudieron leer los archivos JSON');
  const images = await imageSources(files).catch(() => null);
  if (source === 'schema') {
    const catalogs = await Promise.allSettled(['skins','base_weapons','collections','crates','agents','keychains','music_kits','collectibles'].map(group => apiData(files, group)));
    const items = catalogs.flatMap(result => result.status === 'fulfilled' ? Object.values(result.value) : []);
    const rows = schemaMatches(tables, items).concat(Array.from(tables).flatMap(([file, data]) => extract(data, file)));
    return preferLocal(rows, images?.byUrl);
  }
  return Array.from(tables).flatMap(([file, data]) => extract(data, file, images?.byKey));
}
