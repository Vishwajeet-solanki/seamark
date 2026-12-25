import rehypeKatex from 'rehype-katex';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import rehypeSlug from 'rehype-slug';
import remarkFrontmatter from 'remark-frontmatter';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import type { Options as RemarkRehypeOptions } from 'remark-rehype';
import type { PluggableList } from 'unified';

import { rehypeCallouts } from './plugins/rehype-callouts';
import { rehypeTaskLines } from './plugins/rehype-task-lines';
import { remarkFenceMeta } from './plugins/remark-fence-meta';
import { remarkTags } from './plugins/remark-tags';
import { remarkWikiLinks } from './plugins/remark-wiki-links';
import { sanitizeSchema } from './sanitize-schema';

/**
 * The Markdown → HTML pipeline, in one place so the reader and the tests run
 * exactly the same thing.
 *
 * Order matters: the author's markup is sanitised FIRST; Seamark's own markup
 * (callouts, heading ids, KaTeX) is added afterwards so the allow-list never
 * has to know about it.
 */
export interface PipelineOptions {
  foldAnswers: boolean;
  /** A note shown inside another: no heading ids (they could clash with the page's) and no ticking. */
  embedded?: boolean;
}

export const remarkPlugins: PluggableList = [
  [remarkFrontmatter, ['yaml', 'toml']],
  remarkGfm,
  // `$5 and $10` is money, not maths: only $$…$$ (and ```math) is maths.
  [remarkMath, { singleDollarTextMath: false }],
  remarkFenceMeta,
  remarkWikiLinks,
  remarkTags,
];

export function rehypePlugins({ foldAnswers, embedded = false }: PipelineOptions): PluggableList {
  return [
    rehypeRaw,
    [rehypeSanitize, sanitizeSchema],
    [rehypeCallouts, { foldAnswers }],
    ...(embedded ? [] : [rehypeSlug, rehypeTaskLines]),
    [rehypeKatex, { throwOnError: false, strict: 'ignore', output: 'htmlAndMathml' }],
  ];
}

/**
 * Footnote ids are left unprefixed here; the sanitiser prefixes every id
 * (user-content-fn-1) and in-page links resolve either form.
 */
export const remarkRehypeOptions: Readonly<RemarkRehypeOptions> = {
  clobberPrefix: '',
};
