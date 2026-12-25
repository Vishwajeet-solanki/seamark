import { defaultSchema, type Options as SanitizeSchema } from 'rehype-sanitize';

/**
 * GitHub's HTML allow-list, plus what Seamark's own pipeline needs. Raw HTML
 * in a document can never add scripts, event handlers, iframes or styles.
 *
 * Every `id` and `name` from the document is prefixed with `user-content-`
 * (DOM-clobbering protection). Heading ids are added after sanitising, so
 * they keep their plain slugs; in-page links fall back to the prefixed form.
 *
 * Links may use `wiki:` (a [[wiki link]], resolved by the app against the
 * library), `tag:` (a #tag) and `tel:` as well as the usual web and mail
 * addresses.
 */
const base = defaultSchema;

const linkAttributes = (base.attributes?.a ?? []).filter((attr) => !(Array.isArray(attr) && attr[0] === 'className'));

export const sanitizeSchema: SanitizeSchema = {
  ...base,
  tagNames: [...(base.tagNames ?? []), 'mark', 'u', 'figure', 'figcaption'],
  attributes: {
    ...base.attributes,
    a: [...linkAttributes, ['className', 'data-footnote-backref', 'wiki-link', 'wiki-embed', 'tag-link']],
    code: [['className', /^language-./, 'math-inline', 'math-display'], 'dataTitle'],
  },
  protocols: {
    ...base.protocols,
    href: [...(base.protocols?.href ?? []), 'wiki', 'tag', 'tel'],
  },
};
