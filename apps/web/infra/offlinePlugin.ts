import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

const worker = readFileSync(new URL('./service-worker.js', import.meta.url), 'utf8');
const offlinePages = /\/(Auth|Dashboard|Rabbits|RabbitDetail|Litters|LitterDetail|Tasks|Health|Barn|Home)Page\.tsx$/;

export function offlineShell(): Plugin {
  return {
    name: 'rabbittree-offline-shell',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const selected = new Set<string>();
      const include = (name: string) => {
        if (selected.has(name)) return;
        const file = bundle[name];
        if (!file) return;
        selected.add(name);
        if (file.type === 'chunk') file.imports.forEach(include);
      };
      for (const [name, file] of Object.entries(bundle)) {
        if (file.type === 'asset' && name.endsWith('.css')) include(name);
        if (file.type === 'chunk' && (file.isEntry || offlinePages.test(file.facadeModuleId ?? ''))) include(name);
      }
      const precache = [...selected].sort().map((name) => '/' + name);
      const version = createHash('sha256').update(worker).update(JSON.stringify(precache)).digest('hex').slice(0, 16);
      this.emitFile({
        type: 'asset', fileName: 'service-worker.js',
        source: worker.replace('__RABBITTREE_CACHE__', `rabbittree-shell-${version}`)
          .replace('/* precache */ []', JSON.stringify(precache)),
      });
    },
  };
}
