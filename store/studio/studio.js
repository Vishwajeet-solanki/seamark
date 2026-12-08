/* global ICONS, htmlToImage */
/**
 * Seamark store studio.
 *
 * 1. Renders the demo documents with Seamark's real reader (the web build, in
 *    hidden iframes) in the themes the screenshots need, and copies the
 *    finished pages (Mermaid drawn, code coloured) out.
 * 2. Builds each store image: a caption over a phone showing one Seamark
 *    screen. Native screens are rebuilt from the app's own colours, sizes and
 *    copy (src/theme/chrome.ts, src/components/library, the action sheet,
 *    Settings).
 * 3. renderAll() turns every image into a PNG and saves it to store/out.
 */

const SCALE = 1.7205;
const ORIGIN = location.origin;

// App chrome (src/theme/chrome.ts) and reader palettes (src/dom/markdown/styles.css).
const LIGHT = {
  bg: '#FFFFFF',
  grouped: '#F2F3F5',
  card: '#FFFFFF',
  text: '#121518',
  secondary: '#5E6670',
  tertiary: '#8F969F',
  separator: 'rgba(60,64,72,0.16)',
  tint: '#0B6F86',
  tintSoft: 'rgba(11,111,134,0.10)',
  beacon: '#F5A524',
  nav: '#EDF0F3',
  pill: 'rgba(11,111,134,0.16)',
};
const DARK = {
  bg: '#000000',
  grouped: '#000000',
  card: '#16181C',
  text: '#F1F2F4',
  secondary: '#A3A9B2',
  tertiary: '#6E757E',
  separator: 'rgba(120,126,136,0.28)',
  tint: '#5CC6DA',
  tintSoft: 'rgba(92,198,218,0.14)',
  beacon: '#F5A524',
  nav: '#111316',
  pill: 'rgba(92,198,218,0.20)',
};
const READER = {
  light: { bg: '#ffffff', text: '#1c2127', muted: '#5b6570', accent: '#0b6f86', dark: false },
  sepia: { bg: '#f6eedd', text: '#3f3021', muted: '#76634c', accent: '#8a4a12', dark: false },
  dark: { bg: '#15171b', text: '#e4e6e9', muted: '#9aa1aa', accent: '#5cc6da', dark: true },
};

const status = (text) => {
  document.getElementById('status').textContent = text;
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'style') Object.assign(el.style, value);
    else if (key === 'html') el.innerHTML = value;
    else el.setAttribute(key, value);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(typeof kid === 'object' && 'nodeType' in kid ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

function icon(name, size, color) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 960 960');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.style.flex = 'none';
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', ICONS[name] ?? '');
  path.setAttribute('fill', color);
  svg.append(path);
  return svg;
}

// ── the real reader, in hidden iframes ─────────────────────────────────

const cssSeen = new Set();

/** Copies the reader's own styles (rules for .smk, KaTeX, highlights) into this page, once. */
function copyReaderCss(doc) {
  const out = [];
  for (const sheet of Array.from(doc.styleSheets)) {
    let rules;
    try {
      rules = Array.from(sheet.cssRules);
    } catch {
      continue;
    }
    for (const rule of rules) {
      const text = rule.cssText;
      if (!/\.smk|katex|::highlight|smk-shimmer/.test(text) || cssSeen.has(text)) continue;
      cssSeen.add(text);
      out.push(text);
    }
  }
  document.getElementById('reader-css').textContent += `\n${out.join('\n')}`;
}

let captureCount = 0;

/** Renders a demo document in the reader with `theme` and returns a copy of the finished page. */
async function capture(doc, theme) {
  localStorage.setItem('seamark:settings', JSON.stringify({ theme, fontSize: 16, lineHeight: 1.6, margins: 'normal', showInfo: true }));
  const frame = document.createElement('iframe');
  frame.src = `/read?path=${encodeURIComponent(`url:${ORIGIN}/demo/${doc}`)}`;
  document.getElementById('sources').append(frame);
  const deadline = Date.now() + 40_000;
  for (;;) {
    await sleep(400);
    const d = frame.contentDocument;
    const article = d?.querySelector('.smk-article');
    if (article) {
      const waiting = d.querySelectorAll('.diagram:not([data-status="drawn"]):not([data-status="failed"])').length;
      const codes = d.querySelectorAll('figure.code').length;
      const coloured = d.querySelectorAll('figure.code .code-body .shiki').length;
      if (!waiting && coloured >= codes) break;
    }
    if (Date.now() > deadline) throw new Error(`${doc} (${theme}) did not finish rendering`);
  }
  await sleep(600);
  const d = frame.contentDocument;
  copyReaderCss(d);
  // Imported (not just cloned) so the copy belongs to this page's document.
  const clone = document.importNode(d.querySelector('.smk'), true);
  clone.setAttribute('data-host', 'native');
  clone.removeAttribute('tabindex');
  // Mermaid scopes each drawing's styles by its id; ids repeat across iframes, so make them unique.
  captureCount++;
  for (const svg of Array.from(clone.querySelectorAll('svg[id^="smk-diagram-"]'))) {
    const id = svg.id;
    const holder = document.createElement('div');
    holder.innerHTML = svg.outerHTML.split(id).join(`${id}-c${captureCount}`);
    svg.replaceWith(holder.firstElementChild);
  }
  frame.remove();
  return clone;
}

// ── native chrome ──────────────────────────────────────────────────────

function statusBar(color) {
  return h(
    'div',
    { class: 'statusbar', style: { color } },
    h('span', {}, '9:41'),
    h('span', { class: 'sys' }, icon('signal_cellular_alt', 15, color), icon('wifi', 15, color), icon('battery_full', 15, color)),
  );
}

function appBar({ title, sub, back, actions, c, reader }) {
  const bar = h('div', { class: 'appbar', style: { color: c.text } });
  if (back) bar.append(h('div', { class: 'iconbtn' }, icon('arrow_back', 24, c.tint ?? c.accent)));
  if (reader) {
    bar.append(
      h(
        'div',
        { class: 'title reader' },
        h('div', { class: 't', style: { color: c.text } }, title),
        sub ? h('div', { class: 's', style: { color: c.muted ?? c.secondary } }, sub) : null,
      ),
    );
  } else {
    bar.append(h('div', { class: 'title', style: { color: c.text } }, title));
  }
  for (const name of actions ?? []) bar.append(h('div', { class: 'iconbtn' }, icon(name, 24, c.tint ?? c.accent)));
  return bar;
}

function navBar(active, c) {
  const items = [
    ['local_library', 'Library'],
    ['search', 'Search'],
    ['settings', 'Settings'],
  ];
  return h(
    'div',
    { class: 'navbar', style: { background: c.nav, borderTop: `0.5px solid ${c.separator}` } },
    items.map(([name, label]) =>
      h(
        'div',
        { class: 'item', style: { color: label === active ? c.text : c.secondary } },
        h('div', { class: 'pill', style: { background: label === active ? c.pill : 'transparent' } }, icon(name, 24, label === active ? c.tint : c.secondary)),
        label,
      ),
    ),
  );
}

function appShell(bg, textColor, ...content) {
  return h('div', { class: 'app', style: { background: bg, color: textColor } }, h('div', { class: 'camera' }), statusBar(textColor), ...content);
}

// ── library screens ────────────────────────────────────────────────────

function track(value, c, width) {
  return h(
    'div',
    { class: 'track', style: { background: c.separator, flex: width ? 'none' : '1', width: width ? `${width}px` : undefined } },
    h('i', { style: { width: `${Math.round(value * 100)}%`, background: value >= 0.98 ? c.tint : c.beacon } }),
  );
}

function folderRow(c, { badge, iconName, title, desc, meta, progress }) {
  return h(
    'div',
    { class: 'row', style: { background: c.card } },
    h(
      'div',
      { class: 'badge', style: { background: c.tintSoft, color: c.tint } },
      iconName ? icon(iconName, 20, c.tint) : badge,
    ),
    h(
      'div',
      { class: 'rbody' },
      h('div', { class: 'rtitle', style: { color: c.text } }, title),
      desc ? h('div', { class: 'rdesc', style: { color: c.secondary } }, desc) : null,
      h('div', { class: 'rmeta', style: { color: c.tertiary } }, meta, progress ? track(progress, c, 56) : null),
    ),
    icon('chevron_right', 16, c.tertiary),
  );
}

function libraryBody(c) {
  return h(
    'div',
    { class: 'body', style: { background: c.grouped } },
    h('div', { class: 'section', style: { color: c.secondary } }, 'Continue reading'),
    h(
      'div',
      { class: 'strip' },
      h(
        'div',
        { class: 'ccard', style: { background: c.card } },
        h('div', { class: 'where', style: { color: c.tint } }, 'Architecture notes'),
        h('div', { class: 'ctitle', style: { color: c.text } }, 'Caching strategies'),
        h('div', { class: 'foot', style: { color: c.tertiary } }, track(0.42, c), '7 min left'),
      ),
      h(
        'div',
        { class: 'ccard', style: { background: c.card } },
        h('div', { class: 'where', style: { color: c.tint } }, 'Team handbook'),
        h('div', { class: 'ctitle', style: { color: c.text } }, 'How we run retros'),
        h('div', { class: 'foot', style: { color: c.tertiary } }, track(0.7, c), '2 min left'),
      ),
    ),
    h('div', { class: 'section', style: { color: c.secondary } }, 'Favourites'),
    h(
      'div',
      { class: 'group', style: { background: c.card } },
      h('div', { class: 'fav', style: { color: c.text } }, '★  Checkout service'),
      h('div', { class: 'fav', style: { color: c.text } }, '★  Notes on focused work'),
    ),
    h('div', { class: 'section', style: { color: c.secondary } }, 'Documents'),
    h(
      'div',
      { class: 'group' },
      folderRow(c, { iconName: 'code', title: 'Architecture notes', desc: 'How our services fit together', meta: '14 documents · GitHub', progress: 0.35 }),
      folderRow(c, { iconName: 'folder_shared', title: 'My vault', desc: 'Obsidian notes, synced from this phone', meta: '126 documents · linked' }),
      folderRow(c, { badge: '03', title: 'Team handbook', desc: 'Onboarding, rituals and how we ship', meta: '9 documents', progress: 0.7 }),
      folderRow(c, { iconName: 'folder', title: 'Recipes', desc: 'Weeknight dinners and baking', meta: '22 documents' }),
      folderRow(c, { iconName: 'inventory_2', title: 'Unclassified', meta: '3 documents' }),
    ),
  );
}

function libraryScreen(c) {
  return appShell(c.bg, c.text, appBar({ title: 'Library', actions: ['add', 'more_vert'], c }), libraryBody(c), navBar('Library', c));
}

function searchScreen(c) {
  const hits = [
    ['Architecture notes', 'Caching strategies', ['A ', ['cache'], ' trades a little freshness for a lot of speed. The trick is choosing where it sits…']],
    ['Architecture notes › Services', 'Checkout service', ['…retries find the saved key, and the ', ['cache'], ' answers repeats in microseconds…']],
    ['My vault › Databases', 'Redis notes', ['…set an eviction policy before the ', ['cache'], ' fills up: allkeys-lru is a safe default…']],
    ['Team handbook', 'Performance budget', ['…keep the CDN ', ['cache'], ' hit rate above 95% for static assets…']],
  ];
  const snippet = (parts) =>
    h(
      'div',
      { class: 'snip', style: { color: c.secondary } },
      parts.map((p) => (Array.isArray(p) ? h('b', { style: { color: c.text, background: c.tintSoft } }, p[0]) : p)),
    );
  return appShell(
    c.bg,
    c.text,
    h(
      'div',
      { class: 'searchbar', style: { background: c.grouped, color: c.text } },
      icon('search', 22, c.secondary),
      h('span', { style: { flex: '1' } }, 'cache', h('span', { style: { display: 'inline-block', width: '2px', height: '22px', background: c.tint, verticalAlign: '-5px', marginLeft: '1px' } })),
      icon('close', 22, c.secondary),
    ),
    h(
      'div',
      { class: 'body', style: { background: c.grouped } },
      h('div', { class: 'section', style: { color: c.secondary, textTransform: 'none', letterSpacing: '0', fontSize: '13px', padding: '10px 20px 8px' } }, '4 results'),
      h(
        'div',
        { class: 'hits' },
        hits.map(([where, title, parts]) =>
          h(
            'div',
            { class: 'hit', style: { background: c.card } },
            h('div', { class: 'where', style: { color: c.tint } }, where),
            h('div', { class: 'htitle', style: { color: c.text } }, title),
            snippet(parts),
          ),
        ),
      ),
      h('div', { class: 'section', style: { color: c.secondary, paddingTop: '22px' } }, 'Browse by tag'),
      h(
        'div',
        { class: 'chips' },
        [
          ['architecture', 14],
          ['caching', 9],
          ['kotlin', 7],
          ['habits', 5],
        ].map(([tag, n]) =>
          h('div', { class: 'chip', style: { background: c.card, color: c.text } }, `#${tag}`, h('small', { style: { color: c.tertiary } }, String(n))),
        ),
      ),
    ),
    navBar('Search', c),
  );
}

function addSheetScreen(c) {
  const rows = [
    ['note_add', 'New note'],
    ['create_new_folder', 'New folder'],
    ['description', 'Files…'],
    ['folder', 'Folder (a copy)…'],
    ['folder_shared', 'Link a phone folder…'],
    ['folder_zip', 'ZIP archive or backup…'],
    ['code', 'GitHub repository…'],
    ['link', 'From a link…'],
    ['content_paste', 'Paste from clipboard'],
  ];
  const library = libraryScreen(c);
  const body = library.querySelector('.body');
  body.style.overflow = 'visible';
  library.append(
    h('div', { class: 'scrim' }),
    h(
      'div',
      { class: 'sheet', style: { background: c.card } },
      h('div', { class: 'handle', style: { background: c.separator } }),
      h('div', { class: 'stitle', style: { color: c.text } }, 'Add to your library'),
      h('div', { class: 'smsg', style: { color: c.secondary } }, 'Single documents go into Unclassified; folders and archives keep their own folders.'),
      rows.map(([name, label]) => h('div', { class: 'srow', style: { color: c.text } }, icon(name, 22, c.secondary), label)),
    ),
  );
  return library;
}

function settingsScreen(c) {
  const row = (label, value, opts = {}) =>
    h(
      'div',
      { class: 'srow2', style: { background: c.card, color: opts.link ? c.tint : c.text, fontWeight: opts.link ? '600' : '400' } },
      h('span', { class: 'grow' }, label),
      value === 'switch'
        ? h('span', { class: 'switch', style: { background: c.tint } })
        : value
          ? h('span', { class: 'val', style: { color: c.secondary } }, value)
          : null,
    );
  const group = (title, rows, foot) => [
    h('div', { class: 'sgroup-title', style: { color: c.tint } }, title),
    h('div', { class: 'sgroup' }, rows),
    foot ? h('div', { class: 'sfoot', style: { color: c.secondary } }, foot) : null,
  ];
  return appShell(
    c.bg,
    c.text,
    appBar({ title: 'Settings', c }),
    h(
      'div',
      { class: 'body', style: { background: c.grouped } },
      group('Reading', [row('Theme', 'Dark  ▾'), row('Typeface', 'Serif  ▾'), row('Keep screen on while reading', 'switch')]),
      group(
        'Library',
        [
          row('Documents', '151 · 38 diagrams · 24 highlights'),
          row('Back up the library…', null, { link: true }),
          row('Restore a backup…', null, { link: true }),
          row('Imports and linked folders (3)', null, { link: true }),
        ],
        'A backup is one ZIP of every folder, with your highlights, notes and reading positions.',
      ),
      group('Privacy', [row('Lock Seamark', 'switch'), row('Lock again', 'After 1 minute  ▾')]),
    ),
    navBar('Settings', c),
  );
}

// ── reader screens ─────────────────────────────────────────────────────

function readerScreen(page, theme, title, sub) {
  const p = READER[theme];
  const c = { text: p.text, muted: p.muted, accent: p.accent, tint: p.accent };
  const body = h('div', { class: 'body', style: { background: p.bg } }, page);
  return appShell(p.bg, p.text, appBar({ title, sub, back: true, actions: ['toc', 'format_size', 'more_vert'], c, reader: true }), body);
}

/** Scrolls a reader page (after layout) so that `selector` sits `gap` px below the top of the screen. */
function scrollPage(page, selector, gap) {
  const target = page.querySelector(selector);
  const body = page.parentElement;
  const offset = (target.getBoundingClientRect().top - body.getBoundingClientRect().top) / SCALE;
  page.style.marginTop = `${-Math.max(0, Math.round(offset - gap))}px`;
}

/** Wraps the first occurrence of `phrase` (inside one text node) in a span. */
function mark(root, phrase, className) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const at = node.nodeValue.indexOf(phrase);
    if (at < 0) continue;
    const after = node.splitText(at);
    after.splitText(phrase.length);
    const span = h('span', { class: className });
    after.replaceWith(span);
    span.append(after);
    return span;
  }
  throw new Error(`phrase not found: ${phrase}`);
}

/** Selection handles and Android's text menu around a selected span (after layout). */
function decorateSelection(app, span) {
  const box = app.getBoundingClientRect();
  const rects = Array.from(span.getClientRects());
  const first = rects[0];
  const last = rects[rects.length - 1];
  const x = (v) => (v - box.left) / SCALE;
  const y = (v) => (v - box.top) / SCALE;
  app.append(
    h('div', { class: 'handle-l', style: { left: `${x(first.left) - 20}px`, top: `${y(first.bottom)}px` } }),
    h('div', { class: 'handle-r', style: { left: `${x(last.right)}px`, top: `${y(last.bottom)}px` } }),
    h(
      'div',
      { class: 'textmenu', style: { left: `${Math.max(12, x(first.left) - 10)}px`, top: `${y(first.top) - 52}px` } },
      h('span', {}, 'Copy'),
      h('span', {}, 'Share'),
      h('span', {}, 'Select all'),
    ),
  );
}

function selectionBar() {
  return h(
    'div',
    { class: 'smk-selbar', role: 'toolbar' },
    ['yellow', 'green', 'blue', 'pink'].map((color) => h('button', { type: 'button', class: `smk-swatch smk-swatch-${color}` })),
    h('span', { class: 'smk-selbar-gap' }),
    h('button', { type: 'button', class: 'smk-selbar-text' }, 'Note'),
  );
}

function viewerScreen(svgMarkup) {
  const p = READER.light;
  const glass = 'rgba(255,255,255,0.92)';
  const app = h('div', { class: 'app', style: { background: '#f5f7f9', color: p.text } }, h('div', { class: 'camera' }), statusBar(p.text));
  const stage = h('div', { class: 'viewer' });
  const holder = h('div', { html: svgMarkup });
  const svg = holder.querySelector('svg');
  // Fitted to the screen the way the viewer does it: the whole drawing, below the bar and above the hint.
  const box = svg.viewBox.baseVal;
  const fit = Math.min(350 / box.width, 620 / box.height);
  svg.removeAttribute('style');
  svg.setAttribute('width', String(Math.round(box.width * fit)));
  svg.setAttribute('height', String(Math.round(box.height * fit)));
  svg.style.display = 'block';
  holder.style.marginTop = '24px';
  stage.append(
    holder,
    h(
      'div',
      { class: 'bar' },
      h('div', { class: 'round', style: { background: glass, boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } }, icon('close', 18, p.text)),
      h('div', { class: 'vtitle', style: { background: glass, color: p.text, boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } }, 'Cache-aside reads'),
      h('div', { class: 'round', style: { background: glass, boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } }, icon('share', 18, p.text)),
    ),
    h('div', { class: 'hint', style: { color: p.muted } }, 'Pinch to zoom · drag to move · double-tap to fit'),
  );
  app.append(stage);
  return app;
}

// ── frames ─────────────────────────────────────────────────────────────

function waves(variant) {
  const color = variant === 'sea' ? 'rgba(92,198,218,0.35)' : 'rgba(11,111,134,0.16)';
  return h('div', {
    class: 'waves',
    html: `<svg viewBox="0 0 1080 520" width="1080" height="520" preserveAspectRatio="none">
      <path d="M0 300 Q 135 250 270 300 T 540 300 T 810 300 T 1080 300" stroke="${color}" stroke-width="6" fill="none"/>
      <path d="M0 380 Q 135 330 270 380 T 540 380 T 810 380 T 1080 380" stroke="${color}" stroke-width="6" fill="none"/>
      <path d="M0 460 Q 135 410 270 460 T 540 460 T 810 460 T 1080 460" stroke="${color}" stroke-width="6" fill="none"/>
    </svg>`,
  });
}

function frame(name, variant, title, sub, app, screenBg) {
  return h(
    'div',
    { class: `frame ${variant}`, 'data-name': name },
    waves(variant),
    h('div', { class: 'cap' }, h('h2', { html: title }), h('p', {}, sub)),
    h('div', { class: 'phone' }, h('div', { class: 'screen', style: { background: screenBg } }, app)),
  );
}

async function build() {
  const frames = document.getElementById('frames');
  status('Rendering the demo documents with the reader…');
  const caching = await capture('caching-strategies.md', 'light');
  const checkoutDark = await capture('checkout-service.md', 'dark');
  const focus = await capture('deep-work.md', 'sepia');
  status('Building the store images…');

  frames.append(
    frame(
      'screenshot-1-library',
      'sea',
      'Your Markdown,<br><em>beautifully organised</em>',
      'Folders, favourites, and straight back to where you left off.',
      libraryScreen(LIGHT),
      LIGHT.bg,
    ),
  );

  frames.append(
    frame(
      'screenshot-2-diagrams',
      'mist',
      'Diagrams, drawn<br><em>as you read</em>',
      'Mermaid flowcharts, sequences, class and ER diagrams, right in your text.',
      readerScreen(caching, 'light', 'Caching strategies', '7 min left · 42%'),
      READER.light.bg,
    ),
  );

  frames.append(
    frame(
      'screenshot-3-code',
      'sea',
      'Code in colour.<br><em>Dark, sepia or black.</em>',
      'Syntax highlighting for 60+ languages, in the theme you read best in.',
      readerScreen(checkoutDark, 'dark', 'Checkout service', '2 min left · 40%'),
      READER.dark.bg,
    ),
  );
  // Partway down, as when reading: the end of the diagram, then the code.
  scrollPage(checkoutDark, 'figure.code', 230);

  const notesApp = readerScreen(focus, 'sepia', 'Notes on focused work', '4 min left · 18%');
  mark(focus, 'Guard that time like an appointment you can’t move.', 'hl-yellow');
  const noted = mark(focus, 'Plan the night before.', 'hl-green');
  noted.classList.add('hl-note');
  const selected = mark(focus, 'Ninety minutes of unbroken attention beats a whole day of scattered effort.', 'sel');
  focus.append(selectionBar());
  const notesFrame = frame('screenshot-4-highlights', 'mist', 'Highlight it.<br><em>Keep a note.</em>', 'Four colours, notes on anything, and one list of everything you marked.', notesApp, READER.sepia.bg);
  frames.append(notesFrame);
  decorateSelection(notesApp, selected);

  frames.append(
    frame('screenshot-5-search', 'sea', 'Find anything,<br><em>in every document</em>', 'Titles, headings, text and code, or browse by tag.', searchScreen(LIGHT), LIGHT.bg),
  );

  // The zoom viewer shows the flowchart (with ids of its own).
  const flowchart = caching.querySelector('.diagram-canvas svg');
  const viewerSvg = flowchart.outerHTML.split(flowchart.id).join(`${flowchart.id}-v`);
  frames.append(
    frame(
      'screenshot-6-zoom',
      'mist',
      'Pinch to zoom<br><em>any diagram</em>',
      'Open diagrams and wide tables full screen. Share them as images.',
      viewerScreen(viewerSvg),
      '#f5f7f9',
    ),
  );

  frames.append(
    frame('screenshot-7-add', 'sea', 'Bring docs<br><em>from anywhere</em>', 'Files, ZIPs, GitHub, links and shares, or a folder on your phone.', addSheetScreen(LIGHT), LIGHT.bg),
  );

  frames.append(
    frame('screenshot-8-settings', 'mist', 'Back up. Lock.<br><em>Stay in sync.</em>', 'One-file backups, an app lock, and folders that follow your phone.', settingsScreen(DARK), DARK.bg),
  );

  // The feature graphic: the brand, a line, and the reader.
  const featureCopy = caching.cloneNode(true);
  for (const svg of Array.from(featureCopy.querySelectorAll('svg[id^="smk-diagram-"]'))) {
    const id = svg.id;
    const holder = document.createElement('div');
    holder.innerHTML = svg.outerHTML.split(id).join(`${id}-f`);
    svg.replaceWith(holder.firstElementChild);
  }
  frames.append(
    h(
      'div',
      { class: 'feature', 'data-name': 'feature-graphic' },
      h('div', { class: 'fmark' }, h('img', { src: '/studio/icon.png', alt: '' }), h('div', { class: 'name' }, 'Seamark')),
      h('div', { class: 'ftag', html: 'Read Markdown with <em>diagrams drawn</em> and code in colour.' }),
      h('div', { class: 'phone' }, h('div', { class: 'screen', style: { background: READER.light.bg } }, readerScreen(featureCopy, 'light', 'Caching strategies', '7 min left · 42%'))),
    ),
  );

  // The Play listing icon: the app's own icon at 512 × 512.
  frames.append(
    h(
      'div',
      { 'data-name': 'icon-512', style: { width: '512px', height: '512px', flex: 'none' } },
      h('img', { src: '/studio/icon.png', alt: '', style: { width: '512px', height: '512px', display: 'block' } }),
    ),
  );

  status(`Ready: ${frames.children.length} images. Call renderAll() to save PNGs.`);
  window.__built = true;
}

async function renderAll() {
  const items = Array.from(document.querySelectorAll('[data-name]'));
  const saved = [];
  for (const el of items) {
    const name = el.getAttribute('data-name');
    status(`Rendering ${name}…`);
    const blob = await htmlToImage.toBlob(el, {
      width: el.offsetWidth,
      height: el.offsetHeight,
      pixelRatio: 1,
      skipFonts: true,
      cacheBust: true,
    });
    const response = await fetch(`/save?name=${name}.png`, { method: 'POST', body: blob });
    if (!response.ok) throw new Error(`saving ${name} failed: ${response.status}`);
    saved.push(`${name}.png (${Math.round(blob.size / 1024)} KB)`);
  }
  status(`Saved ${saved.length} images.`);
  return saved;
}

window.renderAll = renderAll;
build().catch((err) => {
  status(`Failed: ${err.message}`);
  window.__error = err.message;
});
