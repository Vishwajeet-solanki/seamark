import type { Frontmatter } from '@/shared/frontmatter';
import type { DocNav, NavLink } from '@/shared/reader-types';

/**
 * The frontmatter, shown as a document header: its title stands in for the
 * H1 that frontmatter-led documents usually leave out, then the description
 * as a lede, then date and tags (each tag opens the documents sharing it).
 */
export function DocHeader({
  frontmatter,
  showTitle,
  showMeta,
  onTag,
}: {
  frontmatter: Frontmatter;
  /** The body has no H1 of its own, so the frontmatter title is the document's title. */
  showTitle: boolean;
  /** The reader wants the description, date and tags shown. */
  showMeta: boolean;
  onTag?: ((tag: string) => void) | null;
}) {
  const { title, description, tags, date } = frontmatter;
  const lede = showMeta ? description : undefined;
  const hasMeta = showMeta && (tags.length > 0 || !!date);
  if (!(showTitle && title) && !lede && !hasMeta) return null;
  return (
    <header className="doc-header">
      {showTitle && title ? <h1 className="doc-title">{title}</h1> : null}
      {lede ? <p className="doc-lede">{lede}</p> : null}
      {hasMeta ? (
        <div className="doc-meta">
          {date ? <time className="doc-date">{date}</time> : null}
          {tags.map((tag) =>
            onTag ? (
              <button type="button" className="doc-tag" key={tag} onClick={() => onTag(tag)}>
                {tag}
              </button>
            ) : (
              <span className="doc-tag" key={tag}>
                {tag}
              </span>
            ),
          )}
        </div>
      ) : null}
    </header>
  );
}

/** "Linked from": the documents whose links lead here. */
export function DocLinks({ backlinks, onOpen }: { backlinks: NavLink[] | null | undefined; onOpen: (path: string) => void }) {
  if (!backlinks?.length) return null;
  return (
    <section className="doc-links no-find" aria-label="Linked from">
      <h2 className="doc-links-title">Linked from</h2>
      <ul>
        {backlinks.map((link) => (
          <li key={link.path}>
            <button type="button" onClick={() => onOpen(link.path)}>
              {link.title}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Previous / next document in the folder's reading order. */
export function DocFooter({ nav, onNavigate }: { nav: DocNav | null | undefined; onNavigate: (path: string) => void }) {
  if (!nav?.prev && !nav?.next) return null;
  return (
    <nav className="doc-nav" aria-label="Continue reading">
      {nav.prev ? (
        <button type="button" className="doc-nav-link prev" onClick={() => onNavigate(nav.prev!.path)}>
          <span className="doc-nav-dir">Previous</span>
          <span className="doc-nav-title">{nav.prev.title}</span>
        </button>
      ) : (
        <span />
      )}
      {nav.next ? (
        <button type="button" className="doc-nav-link next" onClick={() => onNavigate(nav.next!.path)}>
          <span className="doc-nav-dir">Next</span>
          <span className="doc-nav-title">{nav.next.title}</span>
        </button>
      ) : (
        <span />
      )}
    </nav>
  );
}
