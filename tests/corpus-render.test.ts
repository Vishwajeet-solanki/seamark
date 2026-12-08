import type { Code } from 'mdast';
import remarkFrontmatter from 'remark-frontmatter';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { visit } from 'unist-util-visit';
import { describe, expect, it } from 'vitest';

import { hasLeadingH1, splitFrontmatter } from '@/shared/frontmatter';

import { corpusFiles, hasCorpus, readCorpus, relativeToCorpus } from './corpus';
import { renderDoc } from './render-helpers';

function mermaidFences(body: string): number {
  const tree = unified().use(remarkParse).use(remarkFrontmatter, ['yaml', 'toml']).use(remarkGfm).parse(body);
  let n = 0;
  visit(tree, 'code', (node: Code) => {
    if (node.lang?.toLowerCase() === 'mermaid') n++;
  });
  return n;
}

describe.skipIf(!hasCorpus)('real documents', () => {
  const files = corpusFiles();

  it(`renders all ${files.length} documents with every diagram, unique heading ids and a title`, () => {
    const failures: string[] = [];
    let diagrams = 0;
    let callouts = 0;
    let folded = 0;
    for (const file of files) {
      const name = relativeToCorpus(file);
      const source = readCorpus(file);
      let html: string;
      try {
        html = renderDoc(source);
      } catch (err) {
        failures.push(`${name}: threw ${(err as Error).message}`);
        continue;
      }
      const { frontmatter, body } = splitFrontmatter(source);

      const expected = mermaidFences(body);
      const drawn = html.split('class="diagram"').length - 1;
      diagrams += drawn;
      if (drawn !== expected) failures.push(`${name}: ${drawn} diagram figures for ${expected} mermaid fences`);

      const ids = [...html.matchAll(/<h[1-6] id="([^"]+)"/g)].map((m) => m[1]);
      const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
      if (dupes.length) failures.push(`${name}: duplicate heading ids ${dupes.join(', ')}`);

      if (frontmatter?.title && !hasLeadingH1(body) && !html.includes('class="doc-title"')) {
        failures.push(`${name}: frontmatter title not shown`);
      }
      if (/<script|<iframe|\son[a-z]+=|(?:href|src)="\s*javascript:/i.test(html)) {
        failures.push(`${name}: unsafe markup survived`);
      }

      callouts += html.split('class="callout ').length - 1;
      folded += html.split('class="callout-answer"').length - 1;
    }
    console.info(`[corpus] ${files.length} docs, ${diagrams} diagrams, ${callouts} callouts, ${folded} folded answers`);
    expect(failures).toEqual([]);
  });
});
