// Valve KeyValues text in the two snapshots bundled with items-parser.
function readKeyValues(text) {
  const tokens = text.matchAll(/\/\/[^\r\n]*|"(?:\\[^\r\n]|[^"\\])*"|[{}]|\[[^\]\r\n]*\]|[^\s{}"\[]+/g);
  const root = Object.create(null);
  const stack = [root];
  let key;
  for (const [token] of tokens) {
    if (token.startsWith('//') || token.startsWith('[')) continue;
    const block = stack.at(-1);
    if (token === '{') {
      const child = key !== undefined && typeof block[key] === 'object' ? block[key] : Object.create(null);
      if (key !== undefined) block[key] = child;
      stack.push(child);
      key = undefined;
    } else if (token === '}') {
      if (stack.length > 1) stack.pop();
      key = undefined;
    } else {
      const value = token.startsWith('"') ? token.slice(1, -1).replace(/\\(["\\])/g, '$1') : token;
      if (key === undefined) key = value;
      else {
        block[key] = value;
        key = undefined;
      }
    }
  }
  return root;
}

export function parserImages(items, language) {
  const game = readKeyValues(items).items_game;
  const tokens = readKeyValues(language).lang.Tokens;
  const names = new Map(Object.entries(tokens).map(([key, value]) => [key.toLowerCase(), value]));
  const rows = [];
  for (const group of ['items','sticker_kits','music_definitions','keychain_definitions','paint_kits','item_sets']) {
    for (const [id, entry] of Object.entries(game[group] ?? {})) {
      if (typeof entry !== 'object') continue;
      const localized = entry.item_name ?? entry.loc_name ?? entry.description_tag ?? entry.name;
      const name = localized && names.get(localized.replace(/^#/, '').toLowerCase()) || entry.name || id;
      const material = typeof entry.sticker_material === 'string' ? 'econ/stickers/' + entry.sticker_material : undefined;
      const image = entry.image_inventory ?? entry.icon_path ?? material ?? entry.image;
      if (typeof image === 'string') rows.push({id:group + '/' + id, name, image});
    }
  }
  return rows;
}
