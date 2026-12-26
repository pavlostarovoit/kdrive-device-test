import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

const out = '../app';

/** Service worker з точним переліком файлів збірки: застосунок цілком відкривається без мережі. */
const offline = () => ({
  name: 'offline',
  apply: 'build' as const,
  closeBundle() {
    const files = readdirSync(out, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile() && f.name !== 'sw.js').map((f) => `${f.parentPath}/${f.name}`.slice(out.length + 1)).sort();
    const hash = createHash('sha256');
    for (const f of files) hash.update(f).update(readFileSync(`${out}/${f}`));
    const code = readFileSync('src/sw.js', 'utf8').replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(files.map((f) => (f === 'index.html' ? './' : `./${f}`))));
    writeFileSync(`${out}/sw.js`, code);
  },
});

export default defineConfig({
  base: './',
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  define: { __BUILD__: JSON.stringify(JSON.parse(readFileSync('public/changes.json', 'utf8'))[0].v) },
  build: { outDir: out, emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0 },
  plugins: [offline()],
  test: { include: ['test/**/*.test.ts'] },
});
