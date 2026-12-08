import { useEffect, useState } from 'react';

import { useReader } from '../context';
import { cachedHighlight, highlightCode, languageLabel } from '../highlight';

interface CodeBlockProps {
  code: string;
  lang: string | null;
  title: string | null;
}

/**
 * A fenced code block: optional caption (the fence's title="…"), the language
 * the author wrote, a copy button, and Shiki colouring once its grammar has
 * loaded. Until then — and for plain-text fences — it is ordinary monospace.
 */
export function CodeBlock({ code, lang, title }: CodeBlockProps) {
  const { copy } = useReader();
  const key = `${lang ?? ''}\n${code}`;
  // Colouring is keyed by the code it belongs to, so changed code never shows stale colours.
  const [coloured, setColoured] = useState<{ key: string; html: string } | null>(() => {
    const hit = cachedHighlight(code, lang);
    return hit ? { key, html: hit } : null;
  });
  const html = coloured?.key === key ? coloured.html : cachedHighlight(code, lang);
  const [copied, setCopied] = useState(false);
  const label = languageLabel(lang);

  useEffect(() => {
    let live = true;
    highlightCode(code, lang)
      .then((result) => {
        if (live && result) setColoured({ key: `${lang ?? ''}\n${code}`, html: result });
      })
      .catch(() => {
        // An unknown or broken grammar leaves the block plain; it is still readable.
      });
    return () => {
      live = false;
    };
  }, [code, lang]);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(t);
  }, [copied]);

  const onCopy = () => {
    copy(code);
    setCopied(true);
  };

  return (
    <figure className="code" data-lang={label ?? undefined}>
      <figcaption className="code-head">
        {title ? <span className="code-title">{title}</span> : null}
        {label ? <span className="code-lang">{label}</span> : null}
        <button type="button" className="code-copy" onClick={onCopy} aria-label="Copy code">
          {copied ? 'Copied' : 'Copy'}
        </button>
      </figcaption>
      {html ? (
        <div className="code-body" dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <div className="code-body">
          <pre className="plain">
            <code>{code}</code>
          </pre>
        </div>
      )}
    </figure>
  );
}
