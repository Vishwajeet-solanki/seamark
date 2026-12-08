import { useEffect, useMemo, useRef, useState } from 'react';

import { useReader } from '../context';
import { cachedDiagram, diagramConfig, diagramError, diagramKey, fitOrScroll, renderDiagram } from '../mermaid';
import { diagramSources } from '../page-tools';

interface DiagramProps {
  source: string;
  title: string | null;
}

type Status = 'waiting' | 'drawn' | 'failed';

/**
 * A ```mermaid fence. It is drawn when it comes near the screen, redrawn when
 * the theme or layout changes (the old drawing stays up meanwhile), fitted to
 * the column or scrolled sideways when fitting would shrink it past legibility,
 * and can be expanded into the native full-screen viewer.
 *
 * A source that does not parse shows the error and the source, never
 * Mermaid's error graphic.
 */
export function Diagram({ source, title }: DiagramProps) {
  const { theme, diagramLayout, expandDiagram, diagramDrawn } = useReader();
  const figureRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [status, setStatus] = useState<Status>('waiting');
  const [error, setError] = useState<string | null>(null);
  const [scrolls, setScrolls] = useState(false);

  const key = diagramKey(theme, diagramLayout);
  const config = useMemo(() => diagramConfig(theme, diagramLayout), [theme, diagramLayout]);

  // Exports (PDF) redraw every diagram from its source, including ones never scrolled to.
  useEffect(() => {
    const el = figureRef.current;
    if (el) diagramSources.set(el, source);
  }, [source]);

  // Start drawing a screen or two before the diagram scrolls into view.
  useEffect(() => {
    const el = figureRef.current;
    if (!el || near) return;
    const margin = 1600;
    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) setNear(true);
        },
        { rootMargin: `${margin}px 0px` },
      );
      io.observe(el);
    }
    // Observer callbacks ride on paint frames, which some WebViews delay (or skip while the
    // page is not being painted); a slow check makes sure nearby diagrams still draw.
    const poll = setInterval(() => {
      const box = el.getBoundingClientRect();
      if (box.bottom > -margin && box.top < (window.innerHeight || 800) + margin) setNear(true);
    }, 1500);
    return () => {
      io?.disconnect();
      clearInterval(poll);
    };
  }, [near]);

  // Draw (or redraw for a new theme/layout). The previous drawing stays up until the new one is ready.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!near || !canvas) return;
    let live = true;
    const cached = cachedDiagram(source, key);
    (cached ? Promise.resolve(cached) : renderDiagram(source, key, config, canvas)).then(
      (svg) => {
        if (!live) return;
        canvas.innerHTML = svg;
        setScrolls(fitOrScroll(canvas));
        setStatus('drawn');
        setError(null);
        diagramDrawn();
      },
      (err) => {
        if (!live) return;
        canvas.innerHTML = '';
        setError(diagramError(err));
        setStatus('failed');
        diagramDrawn();
      },
    );
    return () => {
      live = false;
    };
  }, [near, source, key, config, diagramDrawn]);

  // Re-decide fit vs. scroll when the column changes width (rotation, split view).
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || status !== 'drawn' || typeof ResizeObserver === 'undefined') return;
    let width = canvas.clientWidth;
    const ro = new ResizeObserver(() => {
      if (canvas.clientWidth !== width) {
        width = canvas.clientWidth;
        setScrolls(fitOrScroll(canvas));
      }
    });
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [status]);

  const onExpand = () => {
    const svg = canvasRef.current?.querySelector('svg');
    if (svg) expandDiagram({ svg: svg.outerHTML, title });
  };

  return (
    <figure ref={figureRef} className="diagram" data-status={status} data-scroll={scrolls ? '' : undefined}>
      {title || status === 'drawn' ? (
        <figcaption className="diagram-head">
          <span className="diagram-title">{title ?? ''}</span>
          {status === 'drawn' ? (
            <button type="button" className="diagram-expand" onClick={onExpand} aria-label="Expand diagram">
              Expand
            </button>
          ) : null}
        </figcaption>
      ) : null}
      {/* A fitted diagram opens the zoom viewer on tap; a sideways-scrolling one must stay pannable. */}
      <div ref={canvasRef} className="diagram-canvas" onClick={status === 'drawn' && !scrolls ? onExpand : undefined} />
      {status === 'failed' ? (
        <div className="diagram-error">
          <p className="diagram-error-title">This diagram couldn’t be drawn</p>
          {error ? <p className="diagram-error-message">{error}</p> : null}
          <pre>
            <code>{source}</code>
          </pre>
        </div>
      ) : null}
    </figure>
  );
}
