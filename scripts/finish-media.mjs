import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const directory = new URL('../src/finishes/assets/', import.meta.url);

export function finishMediaPlugin() {
  const files = new Map();
  let previews = [];
  let anchor;
  return {
    name: 'houseplan-finish-media',
    buildStart() {
      files.clear();
      const manifest = new URL('maps.csv', directory);
      this.addWatchFile(fileURLToPath(manifest));
      const rows = readFileSync(manifest, 'utf8').trim().split(/\r?\n/).slice(1);
      const licensed = new Map(rows.map(row => {
        const [file, width, height, , bytes, hash] = row.split(',');
        if (width !== '512' || height !== '512') this.error('Unexpected finish map dimensions: ' + file);
        return [file, { bytes: Number(bytes), hash }];
      }));
      const maps = readdirSync(directory).filter(name => /-(Color|Diffuse|NormalGL|nor_gl|Roughness|Rough|Displacement|AO)\.webp$/.test(name)).sort();
      if (licensed.size !== rows.length || maps.length !== 70 || maps.length !== licensed.size)
        this.error('The finish asset directory must match the approved 70 entries');
      for (const name of [...maps, 'previews.webp']) {
        const url = new URL(name, directory);
        this.addWatchFile(fileURLToPath(url));
        const source = readFileSync(url);
        const hash = createHash('sha256').update(source).digest('hex');
        const approved = licensed.get(name);
        if (name !== 'previews.webp' && (approved?.hash !== hash || approved.bytes !== source.length))
          this.error('Unapproved finish map bytes: ' + name);
        const fileName = 'houseplan-assets/finish-' + name.slice(0, -5) + '-' + hash.slice(0, 24) + '.webp';
        const reference = this.emitFile({ type: 'asset', source, fileName });
        if (name === 'previews.webp') anchor = reference;
        files.set(name, fileName.split('/').pop());
      }
      previews = maps.filter(name => /-(Color|Diffuse)\.webp$/.test(name))
        .map(name => name.replace(/-(Color|Diffuse)\.webp$/, ''));
    },
    transform(code, id) {
      if (!id.replaceAll('\\', '/').endsWith('/src/finishes/media.ts')) return null;
      return {
        code: code.replace('/* FINISH_MEDIA_FILES */', [...files].map(([name, path]) => JSON.stringify(name) + ': ' + JSON.stringify(path)).join(',\n'))
          .replace('/* FINISH_PREVIEW_ORDER */', previews.map(name => JSON.stringify(name)).join(', '))
          .replace('globalThis.__HOUSEPLAN_FINISH_ANCHOR__', 'import.meta.ROLLUP_FILE_URL_' + anchor),
        map: null,
      };
    },
  };
}
