import { useEffect, useState } from 'react';

import { highlightCode } from '../highlight';

/** The raw Markdown, coloured by Shiki's Markdown grammar. */
export function SourceView({ markdown }: { markdown: string }) {
  // Remember which source the colouring belongs to, so a new document never shows stale colours.
  const [coloured, setColoured] = useState<{ source: string; html: string } | null>(null);
  const html = coloured?.source === markdown ? coloured.html : null;

  useEffect(() => {
    let live = true;
    highlightCode(markdown, 'markdown')
      .then((result) => {
        if (live && result) setColoured({ source: markdown, html: result });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [markdown]);

  return (
    <div className="source">
      {html ? (
        <div className="code-body" dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <div className="code-body">
          <pre className="plain">
            <code>{markdown}</code>
          </pre>
        </div>
      )}
    </div>
  );
}
