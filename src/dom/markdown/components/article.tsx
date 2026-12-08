import type { Element } from 'hast';
import { toString } from 'hast-util-to-string';
import { useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import Markdown, { defaultUrlTransform, type Components } from 'react-markdown';

import { useReader } from '../context';
import { rehypePlugins, remarkPlugins, remarkRehypeOptions } from '../pipeline';
import { CodeBlock } from './code-block';
import { Diagram } from './diagram';

interface ArticleProps {
  markdown: string;
  foldAnswers: boolean;
}

/**
 * Link addresses kept as written: react-markdown's usual web and mail ones,
 * plus `wiki:` ([[wiki links]], resolved by the app) and `tel:`.
 */
function urlTransform(url: string): string {
  return /^(wiki|tel):/i.test(url) ? url : defaultUrlTransform(url);
}

/** The document body: Markdown → React through Seamark's pipeline and components. */
export function Article({ markdown, foldAnswers }: ArticleProps) {
  const rehype = useMemo(() => rehypePlugins({ foldAnswers }), [foldAnswers]);
  return (
    <Markdown
      remarkPlugins={remarkPlugins}
      rehypePlugins={rehype}
      remarkRehypeOptions={remarkRehypeOptions}
      urlTransform={urlTransform}
      components={COMPONENTS}>
      {markdown}
    </Markdown>
  );
}

type WithNode<T> = T & { node?: Element };

function PreBlock({ node, children, ...rest }: WithNode<ComponentProps<'pre'>>) {
  const code = node?.children.find((c): c is Element => c.type === 'element' && c.tagName === 'code');
  if (!code) return <pre {...rest}>{children}</pre>;
  const classes = Array.isArray(code.properties.className) ? code.properties.className.map(String) : [];
  const lang = classes.find((c) => c.startsWith('language-'))?.slice('language-'.length) ?? null;
  const title = typeof code.properties.dataTitle === 'string' ? code.properties.dataTitle : null;
  const text = toString(code).replace(/\n$/, '');
  if (lang?.toLowerCase() === 'mermaid') return <Diagram source={text} title={title} />;
  return <CodeBlock code={text} lang={lang} title={title} />;
}

/** The heading a table sits under, as its title in the full-screen view. */
function nearestHeading(el: HTMLElement | null): string | null {
  for (let node = el?.previousElementSibling ?? null; node; node = node.previousElementSibling) {
    if (/^H[1-6]$/.test(node.tagName)) return (node.textContent ?? '').trim() || null;
  }
  return null;
}

/**
 * A table in a sideways-scrolling frame. One wider than the column gets an
 * "Expand" button that opens it full screen (pan and pinch-zoom), the way
 * diagrams open.
 */
function Table({ node: _node, ...props }: WithNode<ComponentProps<'table'>>) {
  const { expandTable } = useReader();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || typeof ResizeObserver === 'undefined') return;
    const check = () => setWide(wrap.scrollWidth > wrap.clientWidth + 8);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  const expand = () => {
    const table = wrapRef.current?.querySelector('table');
    if (table) expandTable({ html: table.outerHTML, title: nearestHeading(wrapRef.current?.parentElement ?? null) });
  };

  return (
    <div className="table-block" data-wide={wide ? '' : undefined}>
      {wide ? (
        <button type="button" className="table-expand" onClick={expand} aria-label="Open table full screen">
          Expand
        </button>
      ) : null}
      <div ref={wrapRef} className="table-wrap">
        <table {...props} />
      </div>
    </div>
  );
}

const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

function Img({ node: _node, src, alt, ...rest }: WithNode<ComponentProps<'img'>>) {
  const { assets } = useReader();
  const raw = typeof src === 'string' ? src : '';
  const resolved = assets[raw] ?? (SCHEME.test(raw) || raw.startsWith('//') ? raw : null);
  if (!resolved) {
    return (
      <span className="image-missing" role="img" aria-label={alt ?? 'Image'}>
        {alt || raw || 'Image'}
      </span>
    );
  }
  return <img {...rest} src={resolved} alt={alt ?? ''} loading="lazy" decoding="async" data-src={raw} />;
}

const COMPONENTS: Components = {
  pre: PreBlock,
  table: Table,
  img: Img,
};
