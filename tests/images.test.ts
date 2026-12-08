import { describe, expect, it } from 'vitest';

import { localImageRefs, remoteImageAssets, resolveImagePath } from '@/shared/images';

describe('image references', () => {
  const md = [
    '![Architecture](./img/arch.png "The system")',
    '![Badge](https://img.shields.io/badge/a-b-c)',
    '<img src="../shared/logo.svg" width="80">',
    '![Logo again][logo]',
    '[logo]: /assets/logo.webp',
    '![Not an image](./notes.md)',
    '![Anchor](#top)',
  ].join('\n\n');

  it('finds relative images in Markdown, HTML and reference definitions', () => {
    expect(localImageRefs(md).sort()).toEqual(['../shared/logo.svg', './img/arch.png', '/assets/logo.webp']);
  });

  it('resolves them against the document and its book', () => {
    expect(resolveImagePath('./img/arch.png', 'Docs/guide/intro.md')).toBe('Docs/guide/img/arch.png');
    expect(resolveImagePath('../shared/logo.svg', 'Docs/guide/intro.md')).toBe('Docs/shared/logo.svg');
    expect(resolveImagePath('/assets/logo.webp', 'Docs/guide/intro.md')).toBe('Docs/assets/logo.webp');
    expect(resolveImagePath('img/My%20Diagram.png?raw=1', 'Docs/a.md')).toBe('Docs/img/My Diagram.png');
    expect(resolveImagePath('../../../escape.png', 'Docs/a.md')).toBeNull();
  });

  it('makes them absolute for documents read from the web', () => {
    expect(remoteImageAssets(md, 'https://raw.githubusercontent.com/o/r/main/docs/guide/intro.md')).toEqual({
      './img/arch.png': 'https://raw.githubusercontent.com/o/r/main/docs/guide/img/arch.png',
      '../shared/logo.svg': 'https://raw.githubusercontent.com/o/r/main/docs/shared/logo.svg',
      '/assets/logo.webp': 'https://raw.githubusercontent.com/assets/logo.webp',
    });
  });
});
