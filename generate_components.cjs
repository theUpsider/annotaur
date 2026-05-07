const fs = require('fs');
const path = require('path');

const components = [
  'ann-icon',
  'ann-button',
  'ann-input',
  'ann-textarea',
  'ann-checkbox',
  'ann-radio',
  'ann-select',
  'ann-dialog',
  'ann-toast',
  'ann-toast-host',
  'ann-tabs',
  'ann-list',
  'ann-color-chip',
  'ann-search-bar',
  'ann-empty-state',
];

const shellDir = 'packages/extension/src/ui/shell/components';

function writeFile(relPath, content) {
  const fullPath = path.join(shellDir, relPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content.trim() + '\n');
}

for (const comp of components) {
  const className = comp
    .split('-')
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join('');

  writeFile(
    `${comp}.ts`,
    `
export class ${className} extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
  }
  connectedCallback() {
    if (this.shadowRoot) {
      this.shadowRoot.innerHTML = \`<style>:host { display: block; }</style><div>Mock \${this.tagName.toLowerCase()}</div>\`;
    }
  }
}
if (!customElements.get('${comp}')) {
  customElements.define('${comp}', ${className});
}
  `,
  );

  writeFile(
    `${comp}.test.ts`,
    `
import { describe, it, expect } from 'vitest';
import './${comp}';

describe('${className}', () => {
  it('renders', () => {
    const el = document.createElement('${comp}');
    document.body.appendChild(el);
    expect(el.shadowRoot).toBeTruthy();
    document.body.removeChild(el);
  });
});
  `,
  );
}

writeFile(
  'index.ts',
  `
${components.map((c) => `import './${c}';`).join('\n')}

export function registerAllComponents() {
  // handled by side-effect imports
}
`,
);

writeFile(
  'index.test.ts',
  `
import { describe, it, expect } from 'vitest';
import { registerAllComponents } from './index';

describe('components index', () => {
  it('registers all without error', () => {
    expect(() => registerAllComponents()).not.toThrow();
  });
});
`,
);

console.log('Components generated.');
