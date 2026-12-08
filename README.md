# Seamark

A calm reader for **Markdown and Mermaid** on iPhone, iPad and Android. Seamark turns folders of `.md` files into a library: diagrams drawn, code coloured, maths typeset, and your place remembered in every document.

> *Seamark*: a beacon that guides sailors. Sea for Mermaid, mark for Markdown.

## What it does

**Library**
- A **+** menu on the library and on every folder: new notes, new (nested) folders, and imports that land in that folder. Single files, whole folders, ZIP archives (unpacked with their nested folders exactly as they are), a public GitHub repository (or one folder of it), a link to a raw Markdown file, or Markdown from the clipboard.
- Single documents added at the top level go into **Unclassified**; loose documents found at the top (e.g. dropped in via the Files app) are moved there too. Folders, archives and repositories arrive as folders of their own.
- Organise with long-press (or a folder's **…** menu): rename, **Move to…** (a folder tree; moves keep reading positions, favourites and notes), new folder inside, edit, favourite, share, delete, search in this folder, export as ZIP.
- **Check for updates** on GitHub folders and documents from a link: Seamark remembers the source and each imported file's fingerprint, so an update brings in what changed and asks before replacing anything edited in Seamark (`src/lib/sources.ts`, `src/shared/sync-plan.ts`). Importing the same repository twice offers the update instead.
- **Linked phone folders** (Android): a folder elsewhere on the phone (an Obsidian vault, a Syncthing or Drive folder) followed through the Storage Access Framework. The phone folder stays the original; Seamark mirrors it on refresh and when the app returns, and writes edits and new notes back (`src/lib/linked.ts`).
- **Backups**: the whole library as one ZIP with `seamark-backup.json` (favourites, positions, highlights, notes, import sources); importing it restores everything, on the same phone or a new one (`src/lib/export.ts`).
- **Tags** from frontmatter are browsable from the Search tab and from a document's header.
- **Open with Seamark** for `.md` / `.markdown` / `.mdx` / text files and ZIP archives (iOS document types; Android `VIEW` filters, including `.md` files labelled `application/octet-stream`).
- **Share to Seamark** from any app (expo-sharing: an iOS share extension and Android `SEND` / `SEND_MULTIPLE`): files, Markdown text (saved as a new document) or links (a Markdown file, or a GitHub repository).
- On iOS the library is also a folder in the Files app (*On My iPhone › Seamark*).
- Folders read like books: README / overview files first, then numbered chapters in order (`2` before `10`). Folder titles come from their overview document.
- Continue reading, favourites, reading progress per document and per folder.
- Full-text search (SQLite FTS5) across titles, headings, text and code, with highlighted snippets. Opening a result jumps to the first match.

**Reader**
- GitHub-flavoured Markdown: tables, task lists, footnotes, strikethrough, autolinks, raw HTML (sanitised: no scripts, handlers or iframes).
- Frontmatter becomes the title, summary, tags and date. Documents without an H1 still get a title.
- **Mermaid 12**: flowchart, sequence, class, state, ER, Gantt, pie, mind-map, timeline, packet and the rest. Diagrams draw lazily as you reach them and are themed to the page. Wide ones scroll sideways rather than shrinking past legibility, and **Expand** opens a full-screen pinch-zoom viewer. Classic (dagre) or ELK layout.
- **Shiki** syntax highlighting for 60+ languages, fence captions (` ```ts title="cache.ts" `), and a copy button.
- **KaTeX** maths for `$$ … $$` and ```` ```math ```` fences (single `$` stays money).
- Callouts: GitHub alerts (`> [!NOTE]` …) and bold-labelled quotes (`> **Pause and think:**`). `**Answer:**` sections fold behind "Show answer".
- Contents sheet with the current section highlighted; find in document (CSS Custom Highlight API); Markdown source view.
- Themes: Light, Sepia, Dark, Black (or follow the system). Sans, serif or mono type; size, line spacing, margins, justification.
- Links between documents work offline, including site-style links such as `/courses/hld/caching`, resolved by path, slug or chapter name, and Obsidian-style `[[wiki links]]` (`![[image.png]]` embeds too). "Linked from" lists the documents linking to the one open. Previous / Next follow the book order.
- **Highlights and notes**: select text, pick a colour or write a note. Anchored by quote and context (`src/shared/annotations.ts`), painted with the CSS Custom Highlight API, kept in place as the document changes; a Notes sheet per document, shareable as Markdown.
- **Edit** documents and write **new notes** in a plain Markdown editor with formatting buttons.
- **Read aloud** (expo-speech) paragraph by paragraph, the current one marked; **Export as PDF** (expo-print) with every diagram drawn in light colours; diagrams share as PNG or SVG; wide tables open full screen.
- Two panes on tablets and unfolded foldables: the library beside the document.
- Reading position restored by section; the screen stays awake while reading (optional).

**App**
- Optional app lock (expo-local-authentication): fingerprint, face or phone PIN on launch and after a chosen time away.
- Android app shortcuts (long-press the icon): Continue reading, Search, Add files (`plugins/with-android-shortcuts.js`).

## Tech

| Area | Choice |
| --- | --- |
| App | Expo SDK 58 · React Native 0.88 · React 19.3 · TypeScript 6 · React Compiler |
| Navigation | Expo Router 58: native tabs, native stack, `Stack.Toolbar`, form sheets |
| Native UI | `@expo/ui` universal components (SwiftUI / Jetpack Compose) for Settings |
| Renderer | A `'use dom'` DOM component (WebView on device, inline on web) |
| Markdown | unified: react-markdown 10, remark-gfm, remark-frontmatter, remark-math, rehype-raw, rehype-sanitize, rehype-slug, rehype-katex |
| Diagrams / code / maths | Mermaid 12.4 · Shiki 4 (JS regex engine, lazy grammars) · KaTeX 0.19 |
| Storage | expo-file-system (`File` / `Directory`) · expo-sqlite with FTS5 |
| State | zustand 5 |
| Archives | fflate |
| Tests | vitest 5 + happy-dom |

## Project layout

```
src/
  app/                    routes (Expo Router)
    (tabs)/(library)/     library home and folder screens
    (tabs)/search/        full-text search
    (tabs)/settings/      settings (@expo/ui)
    read.tsx              the reader screen (src/components/reader/reader-view.tsx does the work)
    reader-toc.tsx        contents sheet
    reader-appearance.tsx "Aa" sheet
    notes.tsx, note.tsx   notes and highlights of a document; one note
    edit.tsx, new-note.tsx  the Markdown editor; "New note"
    tag.tsx               documents with a tag
    sources.tsx           imports and linked folders
    diagram.tsx           full-screen diagram / image / table viewer
    new-folder.tsx        "New folder" sheet
    move.tsx              "Move to…" folder tree
    rename.tsx            rename sheet
    continue.tsx, add.tsx app-icon shortcut targets
    import/               link, GitHub, "Open with" (incoming) and share-sheet (shared) imports
    +native-intent.tsx    routes file://, content:// and share links to the importers
  dom/
    markdown-view.tsx     the renderer (DOM component)
    diagram-view.tsx      pan / zoom viewer (DOM component)
    markdown/             pipeline, plugins (wiki links, callouts), Shiki, Mermaid, find, highlights, export, styles
  lib/                    database, indexer, library model and file operations, importers, sources, linked
                          folders, export/backup, PDF, editing
  shared/                 platform-neutral logic (frontmatter, metadata, book order, links, wiki links,
                          GitHub URLs, library rules, zip layout, highlights, update plans, backups, tags)
  stores/                 zustand stores (library, reader session, settings, speech, two-pane layout)
plugins/                  Expo config plugins (Android app shortcuts)
tests/                    vitest suites (unit + real-document corpus)
scripts/                  icon generation, KaTeX sync
```

## Run it

Requires Node 22.13 or newer (`nvm use`).

```sh
npm install
npx expo start            # scan the QR code with Expo Go (SDK 58) on your phone
npx expo start --web      # the reader in a browser (open a file, or /read?path=url:<raw .md URL>)
```

The EAS project is `@learnwithvishy/seamark`. Signing keys live on Expo's servers, and `versionCode` is kept remotely and goes up with every production build. The project isn't a git repository yet, so prefix EAS commands with `EAS_NO_VCS=1`; EAS then reads `.gitignore` to decide what to upload.

Expo Go runs everything except the OS integrations (Files-app folder, "Open with Seamark", the share-sheet target). Those need a development build. The iOS share extension uses the App Group `group.com.alphadays.seamark`; EAS registers it and the extension's bundle id (`com.alphadays.seamark.expo-sharing-extension`) when it manages your credentials. The app's id is `com.alphadays.seamark` on both platforms (Play package name and iOS bundle id).

```sh
npx expo run:android      # Android Studio / SDK 37 required
npx expo run:ios          # Xcode required
# or in the cloud:
npx eas-cli build -p ios --profile development
npx eas-cli build -p android --profile preview         # an installable APK
npx eas-cli build -p android --profile production      # the Play Store app bundle (.aab)
npx eas-cli build -p android --profile production-apk  # the same release as an installable APK
# (Android builds are for phones only: armeabi-v7a + arm64-v8a)
```

## Test

```sh
npm test                  # unit tests + the real-document corpus
npm run typecheck
npm run lint
```

The file-operation tests (`tests/library-fs.test.ts`, `tests/library-sources.test.ts`) run the library's real folder, move, rename, delete, ZIP, "Open with", backup/restore, update and linked-folder code against `tests/support/fake-file-system.ts`, a disk-backed stand-in for expo-file-system that follows the native modules' move/copy rules (with a folder standing in for the phone's own storage), and `tests/support/fake-db.ts`.

The corpus tests read every `.md` under `../blog_website` (override with `SEAMARK_CORPUS=/path/to/docs`). They render each document, parse every Mermaid diagram with the shipped Mermaid version, and check link resolution. Nothing from the corpus is copied into the app; the tests skip when the folder isn't there.

## Google Play

- `store/` holds the Play listing: the text (`listing.json`), the demo documents, and the studio that renders the screenshots, feature graphic and icon (see `store/README.md`).
- `legal/` holds the privacy policy: Markdown, and the HTML page with its icon. The page is published from the VSS-WEBLABS/App-docs repository (folder `Seamark/`, served by GitHub Pages) at https://vss-weblabs.github.io/App-docs/Seamark/privacy-policy.html. Settings › About and the guide link to that address, which lives in `src/content/links.ts`. When the policy changes, update `legal/` and copy the page to App-docs.
- The `production` EAS profile builds the app bundle Play takes; `production-apk` builds the same release as an installable APK.

## Notes

- `scripts/sync-katex.mjs` (postinstall) writes `src/dom/markdown/katex.css` and `public/fonts/`. Don't edit them by hand.
- `npm run icons` re-renders the icon set from the SVG artwork in `scripts/generate-icons.mjs`.
- iOS deployment target is 17.4 (Mermaid 12 needs Safari 17.4's JavaScript).
