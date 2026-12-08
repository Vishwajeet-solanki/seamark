// @vitest-environment happy-dom
import type { Code } from 'mdast';
import remarkFrontmatter from 'remark-frontmatter';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { visit } from 'unist-util-visit';
import { describe, expect, it } from 'vitest';

import { splitFrontmatter } from '@/shared/frontmatter';

import { corpusFiles, hasCorpus, readCorpus, relativeToCorpus } from './corpus';

/** Every ```mermaid diagram in the real documents must parse under the Mermaid version Seamark ships. */
describe.skipIf(!hasCorpus)('mermaid sources', () => {
  it('all parse', async () => {
    const mermaid = (await import('mermaid')).default;
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict' });

    const failures: string[] = [];
    const kinds = new Map<string, number>();
    let total = 0;
    for (const file of corpusFiles()) {
      const { body } = splitFrontmatter(readCorpus(file));
      const tree = unified().use(remarkParse).use(remarkFrontmatter, ['yaml', 'toml']).use(remarkGfm).parse(body);
      const sources: string[] = [];
      visit(tree, 'code', (node: Code) => {
        if (node.lang?.toLowerCase() === 'mermaid') sources.push(node.value);
      });
      for (const [i, source] of sources.entries()) {
        total++;
        const kind = source.trim().split(/\s+/)[0] ?? '?';
        kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
        try {
          await mermaid.parse(source);
        } catch (err) {
          failures.push(`${relativeToCorpus(file)} #${i + 1} (${kind}): ${String((err as Error).message).split('\n')[0]}`);
        }
      }
    }
    console.info(`[mermaid] ${total} diagrams: ${[...kinds].map(([k, n]) => `${k} ${n}`).join(', ')}`);
    expect(failures).toEqual([]);
  });
});
