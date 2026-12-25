<div align="center">

<img src="docs/images/banner.png" alt="Seamark: read Markdown with diagrams drawn and code in colour" width="100%" />

# Seamark

**A calm, offline-first reader for Markdown and Mermaid on iOS, iPadOS and Android.**

Keep Markdown in real folders, as deep as you like, and arrange them on your phone.<br/>
Every document opens with diagrams drawn, code coloured, maths typeset and your place remembered.

![Expo SDK 58](https://img.shields.io/badge/Expo_SDK-58-000020?logo=expo&logoColor=white)
![React Native 0.88](https://img.shields.io/badge/React_Native-0.88-61DAFB?logo=react&logoColor=black)
![TypeScript 6](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)
![Platforms](https://img.shields.io/badge/platforms-iOS%20%7C%20Android%20%7C%20Web-0B5F78)
![Tests](https://img.shields.io/badge/tests-249%20passing%20with%20vitest-6E9F18?logo=vitest&logoColor=white)
![Privacy](https://img.shields.io/badge/no%20account%20·%20no%20ads%20·%20no%20tracking-success)

[Features](#features) · [Screenshots](#screenshots) · [Architecture](#architecture) · [Engineering highlights](#engineering-highlights) · [Getting started](#getting-started) · [Testing](#testing)

</div>

---

> *Seamark*: a beacon that guides sailors. **Sea** for Mermaid, **mark** for Markdown.

## Why Seamark

Developers, students and writers keep what they know in Markdown: course notes, design docs, Obsidian vaults, GitHub repositories. On a phone, most of that shows up as raw text, with diagrams as code blocks and maths as `$$` noise. Seamark renders all of it properly, works fully offline, and treats a folder of notes like a book you can read, search, highlight, annotate and study.

## Screenshots

<div align="center">
<table>
  <tr>
    <td align="center"><img src="docs/images/library.png" width="200" alt="Library" /><br/><sub><b>Library</b></sub></td>
    <td align="center"><img src="docs/images/diagrams.png" width="200" alt="Mermaid diagrams" /><br/><sub><b>Mermaid diagrams</b></sub></td>
    <td align="center"><img src="docs/images/code.png" width="200" alt="Syntax highlighting" /><br/><sub><b>Code in colour</b></sub></td>
    <td align="center"><img src="docs/images/highlights.png" width="200" alt="Highlights and notes" /><br/><sub><b>Highlights &amp; notes</b></sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/images/search.png" width="200" alt="Full-text search" /><br/><sub><b>Full-text search</b></sub></td>
    <td align="center"><img src="docs/images/zoom.png" width="200" alt="Pinch-zoom diagrams" /><br/><sub><b>Pinch-zoom viewer</b></sub></td>
    <td align="center"><img src="docs/images/add.png" width="200" alt="Import from anywhere" /><br/><sub><b>Import from anywhere</b></sub></td>
    <td align="center"><img src="docs/images/settings.png" width="200" alt="Settings" /><br/><sub><b>Native settings</b></sub></td>
  </tr>
</table>
</div>

## Features

### 🗂️ Library and organisation
- Nested folders that read like books: overview first, then chapters in natural order (`2` before `10`).
- **Create, rename, move and delete** at any depth. Highlights, notes, flashcards, favourites and reading positions follow; links and pictures are found again.
- **Full-text search** across titles, headings, prose, code (SQLite FTS5) and notes, with highlighted snippets. Chinese and Japanese are indexed without relying on spaces.
- **Tags** from frontmatter and inline `#tags`, favourites, Continue reading, and progress per document and per folder.
- Offline links between documents, including site-style paths and Obsidian **`[[wiki links]]`** and `![[embedded notes]]`, plus a "Linked from" list of backlinks.

### 📖 Reading
- **GitHub-flavoured Markdown**: tables, task lists, footnotes, autolinks and sanitised raw HTML.
- **Mermaid 12**: flowchart, sequence, class, state, ER, Gantt, mind-map, timeline and more. Diagrams draw lazily as you scroll, match the reading theme, and open in a full-screen pinch-zoom viewer.
- **Shiki** syntax highlighting for 60+ languages, with fence captions and a copy button.
- **KaTeX** maths, GitHub alerts, every **Obsidian callout** (folded ones and custom titles included), and foldable "Show answer" sections for study notes.
- **Tappable checklists**: a tick is saved in the Markdown, and in the linked folder it came from.
- **Four themes** (Light, Sepia, Dark, Black), three typefaces, and adjustable size, spacing and margins.
- Contents sheet, find in document, Markdown source view, and reading position restored by section.
- **Two-pane layout** on tablets and unfolded foldables.

### 🧠 Study
- **Flashcards from what you read**: `**Question:**` / `**Answer:**` blocks, headings that ask a question, Obsidian `[!question]` callouts, and your own highlights.
- **Spaced repetition** (FSRS), entirely offline: due cards, a daily number of new ones, a streak, the week ahead, and undo.
- A deck for every folder, or study a single document from its menu.

### ✍️ Highlights, notes and editing
- Select text to **highlight** in four colours or attach a **note**. Highlights stay anchored when the document changes.
- A per-document Notes sheet, and **All notes** across the library: search, filter by colour and folder, share as Markdown.
- A plain **Markdown editor** with formatting buttons for editing documents and writing new notes. **Drafts** are kept as you type and offered back if the app closes.
- **Read aloud** paragraph by paragraph in the document's language, with a voice you can pick for each language and the speed you last chose, and **export to PDF** with every diagram drawn.

### 📥 Bring documents in from anywhere
- Files, whole folders or **ZIP archives**, with their folder structure kept.
- A **GitHub repository** (or one folder of it), public or, with a read-only token of your own, private, with **Check for updates** that merges upstream changes and asks before overwriting your edits.
- **Linked phone folders** on Android (an Obsidian vault, a Syncthing or Drive folder), mirrored two-way through the Storage Access Framework.
- **Open with Seamark** and **Share to Seamark** from any app, on both platforms.
- On iOS, the library also appears as a folder in the Files app.

### 🔒 Private by design
- No account, no ads, no analytics. Documents never leave the device.
- **One-file backup** (a ZIP with all highlights, notes, study progress, positions and sources) that restores on a new phone, with a reminder when one is due.
- An optional GitHub token lives in the Keychain / Keystore, stays out of backups, and is sent only to GitHub.
- Optional **app lock** with fingerprint, face or device PIN.
- Android app shortcuts: Continue reading, Search and Add files.

## Architecture

```mermaid
flowchart LR
    subgraph Native["React Native shell (Expo Router)"]
        UI["Screens & sheets<br/>native tabs · stack · @expo/ui"]
        Stores["zustand stores<br/>library · reader · settings"]
        Lib["Library engine<br/>import · move · sync · backup"]
    end

    subgraph Storage["On-device storage"]
        FS[("expo-file-system<br/>Markdown files")]
        DB[("expo-sqlite<br/>metadata + FTS5 index")]
    end

    subgraph DOM["'use dom' renderer (WebView)"]
        Pipe["unified pipeline<br/>remark → rehype → sanitize"]
        Mer["Mermaid 12"]
        Shk["Shiki"]
        Ktx["KaTeX"]
        Ann["Highlights<br/>CSS Custom Highlight API"]
    end

    Sources["GitHub · URLs · ZIPs<br/>Share sheet · SAF folders"] --> Lib
    UI <--> Stores
    Stores <--> Lib
    Lib <--> FS
    Lib <--> DB
    UI -- "document + settings" --> Pipe
    Pipe --> Mer & Shk & Ktx & Ann
    Ann -- "selections, scroll, links" --> UI
```

The app is split into three layers:

| Layer | Responsibility | Where |
| --- | --- | --- |
| **Native shell** | Navigation, native UI, OS integrations (share sheet, "Open with", Files app, shortcuts, biometrics) | `src/app`, `src/components`, `plugins/` |
| **Library engine** | File operations, indexing, imports, GitHub sync, linked folders, backup and restore | `src/lib`, `src/stores` |
| **Renderer** | Markdown → HTML, diagrams, code, maths, find, highlights | `src/dom` (a `'use dom'` component: a WebView on device, inline on web) |
| **Shared core** | Pure, platform-neutral logic used by all three and covered by unit tests | `src/shared` |

## Engineering highlights

- **One renderer, every platform.** The reader is an Expo `'use dom'` component: the same React + unified pipeline runs in a WebView on iOS and Android and inline on the web. That gives a full browser engine for Mermaid, KaTeX and the CSS Custom Highlight API without maintaining two renderers.
- **Robust annotation anchoring.** Highlights are stored by quoted text plus surrounding context, not by character offset, so they re-attach after the document is edited or re-synced (`src/shared/annotations.ts`).
- **Safe upstream sync.** GitHub imports record a fingerprint for each file. *Check for updates* compares three states (what was imported, what is in the library now, and what the source has today) and sorts every file into add, update, remove, keep or conflict. Local edits are never overwritten silently; they come back as conflicts for the reader to decide (`src/shared/sync-plan.ts`, `src/lib/sources.ts`).
- **Cards without a card editor.** Flashcards are derived from the documents on every index and identified by their question's words, so progress survives edits to the answer and re-synced files (`src/shared/cards.ts`). Scheduling is a small, pure FSRS implementation (`src/shared/fsrs.ts`).
- **Ticks aren't edits.** A ticked checklist in an imported repository is told apart from a real change, so updates carry the ticks over instead of raising a conflict (`src/shared/tasks.ts`).
- **Two-way linked folders.** On Android, folders outside the app are followed through the Storage Access Framework. The external folder stays the source of truth, and edits are written back (`src/lib/linked.ts`).
- **File management that is tested to break.** Hundreds of random creates, moves, renames and deletes, with awkward names (accents, emoji, `%`, `?`, very long), run against real SQLite and real files. After every few steps the disk, the index and everything kept about each document must agree. Runs for both Android and iOS name handling (`tests/file-management.test.ts`).
- **Fast local search.** An incremental indexer (it re-reads only files whose size or modification time changed) feeds a SQLite FTS5 table covering titles, headings, prose and code. Results are ranked with weighted BM25 and returned with highlighted snippets (`src/lib/indexer.ts`, `src/lib/db.ts`).
- **Performance on mobile.** Mermaid diagrams render lazily as they scroll into view, Shiki loads grammars on demand with its JavaScript regex engine (no WASM), and the React Compiler handles memoisation.
- **Security.** Raw HTML is passed through `rehype-sanitize` with a strict schema (no scripts, event handlers or iframes) before it reaches the WebView.
- **Testable file I/O.** The real library code (move, rename, ZIP, backup/restore, sync, linked folders) runs in tests against a disk-backed fake of `expo-file-system` that follows the native modules' semantics.

## Tech stack

| Area | Choice |
| --- | --- |
| App | Expo SDK 58 · React Native 0.88 · React 19.3 · TypeScript 6 · React Compiler |
| Navigation | Expo Router: native tabs, native stack, toolbars, form sheets |
| Native UI | `@expo/ui` (SwiftUI / Jetpack Compose) for Settings |
| Rendering | unified · react-markdown 10 · remark-gfm · rehype-sanitize · rehype-katex |
| Diagrams · code · maths | Mermaid 12 · Shiki 4 · KaTeX 0.19 |
| Storage | expo-file-system · expo-sqlite (FTS5) |
| State | zustand 5 |
| Archives | fflate |
| Platform APIs | expo-sharing · expo-local-authentication · expo-secure-store · expo-speech · expo-print · Storage Access Framework |
| Quality | vitest 5 + happy-dom · ESLint 9 · strict TypeScript |
| Delivery | EAS Build (development, preview APK, production AAB) |

## Getting started

### Prerequisites
- **Node.js 22.13+** (`nvm use` reads `.nvmrc`)
- **Expo Go** (SDK 58) on a phone, or Android Studio / Xcode for native builds

### Run

```sh
git clone https://github.com/Vishwajeet-solanki/seamark.git
cd seamark
npm install
npx expo start          # scan the QR code with Expo Go
npx expo start --web    # the reader in a browser
```

Expo Go runs everything except the OS integrations (Files-app folder, "Open with", share target). For those, use a development build:

```sh
npx expo run:android    # Android Studio + SDK required
npx expo run:ios        # Xcode required
```

### Cloud builds (EAS)

| Profile | Output |
| --- | --- |
| `development` | Dev client for iOS and Android |
| `preview` | Installable Android APK |
| `production` | Play Store app bundle (`.aab`), with `versionCode` auto-incremented remotely |
| `production-apk` | The production release as an installable APK |

```sh
npx eas-cli build -p android --profile production
```

## Testing

```sh
npm test            # unit tests + real-document corpus
npm run typecheck   # app and test projects
npm run lint
```

- **Unit tests** cover the platform-neutral core: frontmatter, links and wiki links, book ordering, annotations, flashcards and their scheduling, checklists, drafts, sync plans, ZIP layout, Mermaid parsing and the Markdown pipeline.
- **File-system tests** run the real library code against `tests/support/fake-file-system.ts` and `tests/support/fake-db.ts`.
- **Corpus tests** render every document in a real Markdown collection, parse every Mermaid diagram with the shipped Mermaid version, and check link resolution. Point them at your own docs with `SEAMARK_CORPUS=/path/to/docs`. They skip when no corpus is present.

## Project structure

<details>
<summary>Expand</summary>

```
src/
  app/                    routes (Expo Router)
    (tabs)/(library)/     library home and folder screens
    (tabs)/study/         flashcards due, decks and the week ahead
    (tabs)/search/        full-text search
    (tabs)/settings/      settings (@expo/ui)
    read.tsx              reader screen
    reader-toc.tsx        contents sheet
    reader-appearance.tsx "Aa" appearance sheet
    study-session.tsx     going over cards
    notes.tsx, note.tsx   highlights and notes of a document
    all-notes.tsx         highlights and notes of the whole library
    edit.tsx, new-note.tsx  Markdown editor
    diagram.tsx           full-screen diagram / image / table viewer
    github-token.tsx      token for private repositories
    import/               GitHub, URL, "Open with" and share-sheet imports
    +native-intent.tsx    routes file://, content:// and share links to importers
  components/             reader chrome, library lists, sheets, app lock
  dom/                    'use dom' renderer: pipeline, plugins, Shiki, Mermaid, find, highlights
  lib/                    database, indexer, library model, importers, sources, linked folders, export
  shared/                 platform-neutral, unit-tested logic
  stores/                 zustand stores
plugins/                  Expo config plugins (Android app shortcuts, backup rules)
tests/                    vitest suites (unit, file-system, corpus)
scripts/                  icon generation, KaTeX asset sync
store/                    Play Store listing text and screenshot studio
legal/                    privacy policy
```

</details>

## Release and store

- **Bundle ID / package:** `com.alphadays.seamark` on both platforms. The iOS share extension uses the App Group `group.com.alphadays.seamark`.
- **Store listing:** text, demo documents and the screenshot studio live in [`store/`](store/README.md).
- **Privacy policy:** [`legal/privacy-policy.md`](legal/privacy-policy.md), published at <https://www.alphadays.in/Seamark/privacy-policy>.
- **Minimum iOS:** 17.4 (Mermaid 12 needs Safari 17.4's JavaScript). Android builds target `armeabi-v7a` and `arm64-v8a`.

<details>
<summary>Maintenance notes</summary>

- `scripts/sync-katex.mjs` runs on `postinstall` and writes `src/dom/markdown/katex.css` and `public/fonts/`. Don't edit those by hand.
- `npm run icons` re-renders the icon set from the SVG artwork in `scripts/generate-icons.mjs`.
- The README screenshots in `docs/images/` are resized copies of the Play Store images from `store/out/`.
- When the privacy policy changes, update `legal/` and make the same wording changes in the App-docs repository's `Seamark/privacy-policy.html`. That page has the website's own design, so don't copy the file over it.

</details>

## Author

**Vishwajeet Solanki** · [GitHub @Vishwajeet-solanki](https://github.com/Vishwajeet-solanki)

Designed, built and shipped end to end: product, UI, native integrations, rendering pipeline, testing and store release.

## License

© 2026 Vishwajeet Solanki. All rights reserved. The source is public for viewing. Contact the author for any other use.
