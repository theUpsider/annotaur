import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export type BrowserTarget = 'chrome' | 'firefox';

type IconSet = Record<'16' | '32' | '48' | '128', string>;
type SmallIconSet = Pick<IconSet, '16' | '32'>;

export interface Manifest {
  manifest_version: 3;
  name: string;
  short_name: string;
  version: string;
  description: string;
  author: string;
  homepage_url: string;
  default_locale: string;
  icons: IconSet;
  action: {
    default_title: string;
    default_popup: string;
    default_icon: SmallIconSet;
  };
  options_ui: {
    page: string;
    open_in_tab: boolean;
  };
  permissions: string[];
  host_permissions: string[];
  content_scripts: Array<{
    matches: string[];
    js: string[];
    css: string[];
    run_at: 'document_idle';
    all_frames: boolean;
  }>;
  web_accessible_resources: Array<{
    resources: string[];
    matches: string[];
  }>;
  commands: Record<
    'create-annotation' | 'toggle-sidepanel' | 'undo' | 'redo',
    {
      suggested_key: { default: string };
      description: string;
    }
  >;
  background: { service_worker: string; type: 'module' } | { scripts: string[]; type: 'module' };
  side_panel?: { default_path: string };
  minimum_chrome_version?: string;
  sidebar_action?: {
    default_title: string;
    default_panel: string;
    default_icon: SmallIconSet;
  };
  browser_specific_settings?: {
    gecko: {
      id: string;
      strict_min_version: string;
    };
  };
}

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const packageJsonPath = resolve(packageRoot, 'package.json');

const iconPaths: IconSet = {
  '16': 'icons/icon-16.png',
  '32': 'icons/icon-32.png',
  '48': 'icons/icon-48.png',
  '128': 'icons/icon-128.png',
};

const actionIcons: SmallIconSet = {
  '16': iconPaths['16'],
  '32': iconPaths['32'],
};

export function buildManifest(browser: BrowserTarget): Manifest {
  const version = readPackageVersion();
  const commonManifest = {
    manifest_version: 3 as const,
    name: 'Annotaur',
    short_name: 'Annotaur',
    version,
    description:
      'Annotate any web page with resilient anchoring, offline storage, and WebDAV sync.',
    author: 'David Fischer',
    homepage_url: 'https://github.com/theUpsider/annotaur',
    default_locale: 'en',
    icons: iconPaths,
    action: {
      default_title: 'Annotaur',
      default_popup: 'ui/popup/index.html',
      default_icon: actionIcons,
    },
    options_ui: {
      page: 'ui/options/index.html',
      open_in_tab: true,
    },
    permissions: [
      'storage',
      'activeTab',
      'scripting',
      'contextMenus',
      'tabs',
      'downloads',
      'alarms',
    ],
    host_permissions: ['<all_urls>'],
    content_scripts: [
      {
        matches: ['<all_urls>'],
        js: ['content/index.js'],
        css: ['content/index.css'],
        run_at: 'document_idle' as const,
        all_frames: false,
      },
    ],
    web_accessible_resources: [
      {
        resources: ['ui/shell/*', 'icons/*'],
        matches: ['<all_urls>'],
      },
    ],
    commands: {
      'create-annotation': {
        suggested_key: { default: 'Alt+A' },
        description: 'Create annotation from selection',
      },
      'toggle-sidepanel': {
        suggested_key: { default: 'Alt+S' },
        description: 'Toggle Annotaur side panel',
      },
      undo: {
        suggested_key: { default: 'Alt+Z' },
        description: 'Undo last annotation action',
      },
      redo: {
        suggested_key: { default: 'Alt+Shift+Z' },
        description: 'Redo last annotation action',
      },
    },
  } satisfies Omit<
    Manifest,
    | 'background'
    | 'side_panel'
    | 'minimum_chrome_version'
    | 'sidebar_action'
    | 'browser_specific_settings'
  >;

  if (browser === 'chrome') {
    return {
      ...commonManifest,
      permissions: [...commonManifest.permissions, 'sidePanel'],
      background: {
        service_worker: 'background/index.js',
        type: 'module',
      },
      side_panel: {
        default_path: 'ui/sidepanel/index.html',
      },
      minimum_chrome_version: '116',
    };
  }

  return {
    ...commonManifest,
    background: {
      scripts: ['background/index.js'],
      type: 'module',
    },
    sidebar_action: {
      default_title: 'Annotaur',
      default_panel: 'ui/sidepanel/index.html',
      default_icon: actionIcons,
    },
    browser_specific_settings: {
      gecko: {
        id: 'annotaur@theupsider.dev',
        strict_min_version: '115.0',
      },
    },
  };
}

export default buildManifest;

function readPackageVersion(): string {
  const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf8')) as {
    version?: string;
  };

  return packageJson.version ?? '0.1.0';
}

function parseCliArguments(argv: string[]): { browser: BrowserTarget; out: string } {
  const browserIndex = argv.indexOf('--browser');
  const browser = browserIndex === -1 ? undefined : argv[browserIndex + 1];

  if (browser !== 'chrome' && browser !== 'firefox') {
    throw new Error(
      'Usage: tsx scripts/generate-manifest.ts --browser chrome|firefox [--out <path>]',
    );
  }

  const outIndex = argv.indexOf('--out');
  const out = outIndex === -1 ? `manifest.${browser}.json` : argv[outIndex + 1];

  if (!out) {
    throw new Error('Missing value for --out');
  }

  return { browser, out };
}

async function runCli(): Promise<void> {
  const { browser, out } = parseCliArguments(process.argv.slice(2));
  const manifest = buildManifest(browser);

  const outputPath = resolve(packageRoot, out);
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
