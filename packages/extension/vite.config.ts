import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

type AnnotaurBrowser = 'chrome' | 'firefox';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveBrowser(mode: string): AnnotaurBrowser {
  if (process.env.ANNOTAUR_BROWSER === 'firefox') {
    return 'firefox';
  }

  if (process.env.ANNOTAUR_BROWSER === 'chrome') {
    return 'chrome';
  }

  return mode === 'firefox' ? 'firefox' : 'chrome';
}

function annotaurManifestPlugin(browser: AnnotaurBrowser): Plugin {
  const manifestFileName = `manifest.${browser}.json`;
  const outDir = path.resolve(__dirname, 'dist', browser);

  function runManifestCommand(command: string, args: string[], failureMessage: string): void {
    const result = spawnSync(command, args, {
      cwd: __dirname,
      stdio: 'inherit',
    });

    if (result.error !== undefined) {
      throw result.error;
    }

    if (result.status !== 0) {
      throw new Error(failureMessage);
    }
  }

  return {
    name: 'annotaur-manifest',
    buildStart() {
      runManifestCommand(
        'tsx',
        ['scripts/generate-manifest.ts', '--browser', browser, '--out', manifestFileName],
        `Manifest generation failed for ${browser}.`,
      );
      runManifestCommand(
        'prettier',
        ['--write', manifestFileName],
        `Manifest formatting failed for ${browser}.`,
      );
    },
    closeBundle() {
      const sourceManifestPath = path.resolve(__dirname, manifestFileName);
      const targetManifestPath = path.resolve(outDir, 'manifest.json');

      fs.mkdirSync(outDir, { recursive: true });
      fs.copyFileSync(sourceManifestPath, targetManifestPath);
    },
  };
}

export default defineConfig(({ mode }) => {
  const browser = resolveBrowser(mode);

  return {
    root: 'src',
    publicDir: path.resolve(__dirname, 'public'),
    plugins: [react(), annotaurManifestPlugin(browser)],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
        '@shared': path.resolve(__dirname, '../shared/src'),
      },
    },
    build: {
      emptyOutDir: true,
      outDir: path.resolve(__dirname, 'dist', browser),
      sourcemap: true,
      target: 'es2022',
      rollupOptions: {
        input: {
          popup: path.resolve(__dirname, 'src/ui/popup/index.html'),
          sidepanel: path.resolve(__dirname, 'src/ui/sidepanel/index.html'),
          options: path.resolve(__dirname, 'src/ui/options/index.html'),
          background: path.resolve(__dirname, 'src/background/index.ts'),
        },
        output: {
          entryFileNames: (chunk) =>
            chunk.name === 'background' ? 'background/index.js' : 'ui/[name]/[name].js',
          chunkFileNames: (chunk) =>
            chunk.name.startsWith('options-') ||
            chunk.name === 'pdf-export' ||
            chunk.moduleIds.some((id) => id.includes('/pdf-lib/'))
              ? 'ui/options/[name]-[hash].js'
              : 'ui/shell/[name]-[hash].js',
          assetFileNames: (asset) =>
            asset.names.some((assetName) => assetName.endsWith('.css'))
              ? 'ui/[name]/[name].css'
              : 'assets/[name]-[hash][extname]',
        },
      },
    },
  };
});
