import { renderToStaticMarkup } from 'react-dom/server';

import { Article } from '@/dom/markdown/components/article';
import { DocHeader } from '@/dom/markdown/components/doc-header';
import { hasLeadingH1, splitFrontmatter } from '@/shared/frontmatter';

/** Renders a document the way MarkdownView lays it out (header + body), to static HTML. */
export function renderDoc(markdown: string, { foldAnswers = true, showInfo = true } = {}): string {
  const { frontmatter, body } = splitFrontmatter(markdown);
  return renderToStaticMarkup(
    <article className="smk-article">
      {frontmatter ? <DocHeader frontmatter={frontmatter} showTitle={!hasLeadingH1(body)} showMeta={showInfo} /> : null}
      <Article markdown={body} foldAnswers={foldAnswers} />
    </article>,
  );
}
