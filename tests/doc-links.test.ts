import { describe, expect, it } from 'vitest';

import {
  backlinkKeys,
  extractLinkTargets,
  parseWikiHref,
  parseWikiInner,
  resolveWikiTarget,
  wikiHref,
  wikiKey,
} from '@/shared/doc-links';
import { localImageRefs } from '@/shared/images';

import { renderDoc } from './render-helpers';

const DOCS = [
  { path: 'Vault/Daily/2026-12-08.md', title: 'Monday' },
  { path: 'Vault/Projects/Seamark.md', title: 'Seamark plan' },
  { path: 'Vault/Projects/Ideas.md', title: 'Ideas' },
  { path: 'Vault/Archive/Ideas.md', title: 'Old ideas' },
  { path: 'Courses/HLD/01-caching.md', title: 'Caching' },
];

describe('wiki links', () => {
  it('reads target, heading and shown text', () => {
    expect(parseWikiInner('Seamark')).toEqual({ target: 'Seamark', heading: null, block: null, alias: null });
    expect(parseWikiInner('Seamark#Plan B|the plan')).toEqual({ target: 'Seamark', heading: 'Plan B', block: null, alias: 'the plan' });
    expect(parseWikiInner('Ideas#^block-1')).toEqual({ target: 'Ideas', heading: null, block: 'block-1', alias: null });
    expect(parseWikiInner('#Local heading')).toEqual({ target: '', heading: 'Local heading', block: null, alias: null });
  });

  it('round-trips through a wiki: address', () => {
    const href = wikiHref('Daily/2026 notes', 'plan-b');
    expect(href).toBe('wiki:Daily%2F2026%20notes#plan-b');
    expect(parseWikiHref(href)).toEqual({ target: 'Daily/2026 notes', anchor: 'plan-b' });
    expect(parseWikiHref('https://x')).toBeNull();
    expect(wikiKey(' ./Projects/Seamark.md ')).toBe('projects/seamark');
  });

  it('resolves by file name, path or title, preferring the nearest document', () => {
    expect(resolveWikiTarget('Seamark', 'Vault/Daily/2026-12-08.md', DOCS)).toBe('Vault/Projects/Seamark.md');
    expect(resolveWikiTarget('seamark.md', 'Vault/Daily/2026-12-08.md', DOCS)).toBe('Vault/Projects/Seamark.md');
    // Two "Ideas": the one in the same folder as the link wins.
    expect(resolveWikiTarget('Ideas', 'Vault/Archive/2019.md', DOCS)).toBe('Vault/Archive/Ideas.md');
    expect(resolveWikiTarget('Projects/Ideas', 'Vault/Archive/2019.md', DOCS)).toBe('Vault/Projects/Ideas.md');
    expect(resolveWikiTarget('Seamark plan', 'Vault/Daily/2026-12-08.md', DOCS)).toBe('Vault/Projects/Seamark.md');
    expect(resolveWikiTarget('Nowhere', 'Vault/Daily/2026-12-08.md', DOCS)).toBeNull();
  });

  it('renders as links (and image embeds as images), leaving code alone', () => {
    const html = renderDoc('See [[Seamark#Plan B|the plan]] and [[Ideas]].\n\n![[chart.png|300]]\n\n`[[not a link]]`\n\n[[#Local]]');
    expect(html).toContain('<a href="wiki:Seamark#plan-b" class="wiki-link">the plan</a>');
    expect(html).toContain('<a href="wiki:Ideas" class="wiki-link">Ideas</a>');
    expect(html).toContain('<code>[[not a link]]</code>');
    expect(html).toContain('href="#local"');
    // The image is resolved from the assets map in the app; here it shows as missing, named by its file.
    expect(html).toContain('chart.png');
    expect(localImageRefs('![[chart.png|300]] ![[Note]]')).toEqual(['chart.png']);
  });
});

describe('who links to whom (for “Linked from”)', () => {
  it('records wiki links and relative document links, not images, code or the web', () => {
    const md = [
      'Intro [[Seamark]] and [[Projects/Ideas|ideas]].',
      'Relative [next](../HLD/02-queues.md#top), [bare](./03-sharding), [web](https://example.com/a.md).',
      '![diagram](img/d.png) ![[chart.png]] ![[Embedded note]]',
      '```md',
      '[[In code]]',
      '```',
      'Inline `[[also code]]`.',
    ].join('\n');
    expect(extractLinkTargets(md, 'Courses/LLD/01-intro.md').sort()).toEqual([
      'path:Courses/HLD/02-queues.md',
      'path:Courses/LLD/03-sharding.md',
      'wiki:embedded note',
      'wiki:projects/ideas',
      'wiki:seamark',
    ]);
  });

  it('knows every key a link to a document could have been indexed under', () => {
    expect(backlinkKeys('Vault/Projects/Seamark.md', 'Seamark plan').sort()).toEqual([
      'path:Vault/Projects/Seamark.md',
      'wiki:projects/seamark',
      'wiki:seamark',
      'wiki:seamark plan',
      'wiki:vault/projects/seamark',
    ]);
  });
});
