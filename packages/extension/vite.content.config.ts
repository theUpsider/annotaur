import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

function copyContentCssPlugin(browser: AnnotaurBrowser): Plugin {
  return {
    name: 'annotaur-content-css',
    closeBundle() {
      const sourceCssPath = path.resolve(__dirname, 'src/content/index.css');
      const targetCssPath = path.resolve(__dirname, 'dist', browser, 'content/index.css');

      fs.mkdirSync(path.dirname(targetCssPath), { recursive: true });
      fs.copyFileSync(sourceCssPath, targetCssPath);
    },
  };
}

export default defineConfig(({ mode }) => {
  const browser = resolveBrowser(mode);

  return {
    root: 'src/content',
    plugins: [copyContentCssPlugin(browser)],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
        '@shared': path.resolve(__dirname, '../shared/src'),
      },
    },
    build: {
      lib: {
        entry: path.resolve(__dirname, 'src/content/index.ts'),
        formats: ['iife'],
        name: 'AnnotaurContent',
        fileName: () => 'index.js',
      },
      cssCodeSplit: false,
      emptyOutDir: false,
      outDir: path.resolve(__dirname, 'dist', browser, 'content'),
      sourcemap: true,
      target: 'es2022',
      rollupOptions: {
        output: {
          assetFileNames: 'index.css',
        },
      },
    },
  };
});
