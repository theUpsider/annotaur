/**
 * @requirement FR-070 FR-073 FR-074
 */
import { describe, expect, it } from 'vitest';

import { buildManifest } from '../../scripts/generate-manifest';

const commands = ['create-annotation', 'toggle-sidepanel', 'undo', 'redo'] as const;

describe('extension manifests', () => {
  it('builds a Chrome MV3 manifest', () => {
    const manifest = buildManifest('chrome');

    expect(manifest.manifest_version).toBe(3);
    expect(manifest.side_panel).toEqual({
      default_path: 'ui/sidepanel/index.html',
    });
    expect(manifest.background).toHaveProperty('service_worker', 'background/index.js');
    expect(manifest).not.toHaveProperty('sidebar_action');

    for (const command of commands) {
      expect(manifest.commands).toHaveProperty(command);
    }

    expect(manifest.permissions).toContain('storage');
    expect(manifest.permissions).toContain('tabs');
    expect(manifest.permissions).toContain('contextMenus');
    expect(manifest.permissions).toContain('alarms');
    expect(manifest.permissions).toContain('sidePanel');
    expect(manifest.permissions).toContain('scripting');
    expect(manifest.commands['create-annotation'].description).toBe(
      'Create annotation from selection',
    );
  });

  it('builds a Firefox MV3 manifest', () => {
    const manifest = buildManifest('firefox');

    expect(manifest.manifest_version).toBe(3);
    expect(manifest.sidebar_action).toEqual({
      default_title: 'Annotaur',
      default_panel: 'ui/sidepanel/index.html',
      default_icon: {
        '16': 'icons/icon-16.png',
        '32': 'icons/icon-32.png',
      },
    });
    expect(manifest.background).toHaveProperty('scripts', ['background/index.js']);
    expect(manifest.browser_specific_settings?.gecko.id).toBe('annotaur@theupsider.dev');
    expect(manifest).not.toHaveProperty('side_panel');

    for (const command of commands) {
      expect(manifest.commands).toHaveProperty(command);
    }

    expect(manifest.permissions).toContain('storage');
    expect(manifest.permissions).toContain('tabs');
    expect(manifest.permissions).toContain('contextMenus');
    expect(manifest.permissions).toContain('alarms');
    expect(manifest.permissions).toContain('scripting');
    expect(manifest.permissions).not.toContain('sidePanel');
  });
});
