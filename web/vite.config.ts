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

/** Розбір сканів JBIG2 і JPEG 2000 у PDF без wasm: бібліотека шукає ці файли за сталими назвами. */
const decoders = () => ({
  name: 'decoders',
  apply: 'build' as const,
  generateBundle(this: any) {
    for (const f of ['jbig2_nowasm_fallback.js', 'openjpeg_nowasm_fallback.js']) this.emitFile({ type: 'asset', fileName: `pdf/${f}`, source: readFileSync(`node_modules/pdfjs-dist/wasm/${f}`) });
  },
});

export default defineConfig({
  base: './',
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  define: { __BUILD__: JSON.stringify(JSON.parse(readFileSync('public/changes.json', 'utf8'))[0].v) },
  build: { outDir: out, emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0,
    // Не кожен хостинг віддає .mjs як скрипт.
    rolldownOptions: { output: { assetFileNames: (x: any) => (x.names?.[0]?.endsWith('.mjs') ? 'assets/[name]-[hash].js' : 'assets/[name]-[hash][extname]') } } },
  plugins: [decoders(), offline()],
  test: { include: ['test/**/*.test.ts'] },
});
