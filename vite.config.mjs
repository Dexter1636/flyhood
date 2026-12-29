import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const cityPath = 'maps/shanghai-city-v2/';
const manifestPath = `${cityPath}download.json`;

function downloadManifest() {
  const directory = new URL(`./public/${cityPath}`, import.meta.url);
  const index = JSON.parse(readFileSync(new URL('index.json', directory), 'utf8'));
  const names = ['index.json', 'overview.json', ...index.tiles.map(({ id }) => `${id}.tile`)];
  const files = names.map(name => {
    const bytes = readFileSync(new URL(name, directory));
    return [name, bytes.length, createHash('sha256').update(bytes).digest('base64')];
  });
  const version = createHash('sha256').update(JSON.stringify(files)).digest('hex');
  return JSON.stringify({ format: 1, version, files });
}

export default defineConfig(({ mode }) => ({
  ...(mode === 'offline' && {
    build: {
      copyPublicDir: false,
      assetsInlineLimit: Infinity,
      cssCodeSplit: false,
      modulePreload: false,
      rolldownOptions: { output: { codeSplitting: false } },
    },
  }),
  plugins: [{
    name: 'flyhood-map-download',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (request.url?.split('?')[0] !== `${server.config.base}${manifestPath}`) return next();
        try {
          const manifest = downloadManifest();
          response.setHeader('Content-Type', 'application/json');
          response.setHeader('Cache-Control', 'no-cache');
          response.end(manifest);
        } catch (error) {
          next(error);
        }
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: manifestPath, source: downloadManifest() });
    },
  }],
}));
