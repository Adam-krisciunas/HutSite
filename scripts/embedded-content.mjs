import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Build a backup from the same files served over HTTP. Public assets aren't
// JavaScript modules, so read them in Vite instead of importing /public paths.
export function embeddedContent() {
  const name = 'virtual:camp-content';
  return {
    name: 'camp-content',
    resolveId(id) {
      if (id === name) return '\0' + name;
    },
    load(id) {
      if (id !== '\0' + name) return;
      const read = (relative) => {
        const path = fileURLToPath(new URL('../public/content/' + relative, import.meta.url));
        this.addWatchFile(path);
        return readFileSync(path, 'utf8');
      };
      const data = {};
      for (const key of ['site', 'resume', 'projects', 'hikes', 'secrets', 'dice']) {
        data[key] = JSON.parse(read(key + '.json'));
      }
      data.writingsIndex = JSON.parse(read('writings/index.json'));
      data.writingBodies = Object.fromEntries(data.writingsIndex.posts.map(({ slug }) => {
        if (!/^[a-z0-9-]+$/i.test(slug)) throw new Error('Invalid journal slug ' + slug);
        return [slug, read('writings/' + slug + '.md')];
      }));
      return 'export const FALLBACK_DATA = ' + JSON.stringify(data) + ';';
    },
  };
}
