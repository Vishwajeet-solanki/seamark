import { PRIVACY_POLICY_URL } from '@/content/links';

/**
 * Seamark's own help document, opened from the Library's empty state and from
 * Settings. It explains the app and, by rendering, shows what the reader does.
 * (Escapes: \` is a backtick, \${ a literal dollar-brace, \\ a backslash.)
 */
export const GUIDE_MARKDOWN = `---
title: Welcome to Seamark
description: A calm reader for Markdown and Mermaid. How to bring your documents in, and how to get the most out of reading them.
tags: guide
---

Seamark turns folders of Markdown into a library you can read anywhere, with diagrams drawn, code coloured and your place remembered.

## Bring your documents in

Tap **+** in the Library, or inside any folder, to add things right there:

- **New note**: write a document of your own (see *Edit and write*).
- **New folder**: folders hold folders, as deep as you like.
- **Files**: one or more \`.md\`, \`.markdown\`, \`.mdx\` or \`.txt\` files, or ZIP archives.
- **Folder (a copy)**: a whole folder of documents and their images, keeping its structure.
- **Link a phone folder** (Android): see *Linked folders* below.
- **ZIP archive or backup**: a zipped folder, unpacked with every sub-folder exactly where it was. A Seamark backup is restored instead.
- **GitHub repository**: paste \`owner/repo\`, or a link to a folder on GitHub. Seamark downloads its Markdown and images.
- **Link**: the address of a single Markdown file. GitHub and GitLab file pages are turned into raw files for you.
- **Clipboard**: Markdown you have copied.

Single documents added at the top of the Library go into **Unclassified**, so the top level stays a shelf of folders. Archives, folders and repositories always arrive as a folder of their own.

## Keep imports up to date

Seamark remembers where a GitHub folder or a downloaded link came from. Choose **Check for updates** in the folder's **…** menu (or the document's menu) to bring it up to date: new and changed documents come in, removed ones go, and your highlights and reading positions stay. If you edited a document in Seamark and it also changed at the source, Seamark asks which version to keep. **Settings › Imports and linked folders** checks everything at once. Importing the same repository again offers to update the copy you have instead.

## Linked folders

On Android, **Link a phone folder** follows a folder elsewhere on your phone, such as an Obsidian vault or a folder Syncthing or Google Drive keeps in sync. The folder on your phone stays the original. Seamark keeps a copy that is quick to open and search, and picks up changes made there whenever you come back to the app or pull down to refresh. Documents you edit or write in Seamark are saved back to the phone folder. Rename, move and delete things inside a linked folder on the phone itself; **Unlink** keeps the copy as an ordinary folder.

## Back up and move to a new phone

**Settings › Back up the library** (or **…** in the Library) packs every folder into one ZIP, with your highlights, notes, favourites and reading positions. Save it to a folder or share it anywhere. On a new phone, add that ZIP with **+ › ZIP archive or backup** to restore everything. **Export as ZIP** in a folder's menu packs just that folder.

## From other apps

- **Open with Seamark**: tap a \`.md\` file (or a ZIP of them) in Files, Mail, a file manager or a chat, and choose Seamark. A document goes into **Unclassified** and opens; a ZIP becomes a folder.
- **Share to Seamark**: share documents, Markdown text or a link from any app's share sheet. Text becomes a new document, a link to a Markdown file is downloaded, and a GitHub repository link imports the repository.
- On iPhone and iPad the library is also a folder in the **Files** app (*On My iPhone › Seamark*). Drop documents and folders there, then pull down in the Library to refresh. Loose documents dropped at the top move into **Unclassified**.

## Organise

Long-press a document or folder in the Library:

- **Rename** it. A document keeps its extension; its title still comes from its contents.
- **Move to…** any folder, at any depth. A folder moves with everything inside it, and reading positions, favourites and notes come along.
- **New folder inside** a folder, **edit**, **favourite** or **share** a document, or **delete** either.
- **Search in this folder** looks only there, and in the folders inside it.

Inside a folder, **…** does the same for the folder itself.

## Find things

The **Search** tab searches titles, headings, text and code across the library. With nothing typed, it lists your documents' **tags** (from their frontmatter); tap one to see every document carrying it. Tags at the top of a document open that list too.

## Reading

- **Contents** jumps to any section, with the one you are reading highlighted.
- **Aa** sets the theme (Light, Sepia, Dark or Black), typeface, size, line spacing and margins.
- **Find** searches the document and steps through every match.
- Seamark remembers where you stopped in every document. **Continue reading** in the Library takes you back.
- Numbered files and folders read like a book: **Previous** and **Next** at the end of each document follow the folder's order.
- Links between documents open the linked document, even links written for a website. Obsidian-style \`[[wiki links]]\` work too, and the end of each document lists the documents **linked from** it.
- Wide tables have an **Expand** button: open them full screen and pinch to zoom.
- **Read aloud** (in the **…** menu) reads the document with your phone's voice, paragraph by paragraph, from where you are. Skip, pause and change the speed from the bar at the bottom.
- **Export as PDF** prints the document, with every diagram drawn, to a PDF you can share.
- On a tablet or an unfolded foldable, the Library and the document sit side by side.

> [!TIP]
> Long-press Seamark's icon on your home screen for **Continue reading**, **Search** and **Add files** (Android).

## Highlights and notes

Select text in a document from your library, then pick a colour from the bar at the bottom of the screen, or **Note** to write about it. Tap a highlight to change its colour, add a note or delete it. **Notes and highlights** in the **…** menu lists them all in reading order. Tap one to go to it, or share them all as Markdown. Highlights stay in place when the document changes, and come back with a backup.

## Edit and write

**Edit** in a document's **…** menu opens its Markdown, with buttons for headings, bold, italic, lists, checklists, quotes, code and links. **+ › New note** starts a fresh document. Saving updates the library straight away.

## Privacy

**Settings › Lock Seamark** asks for your fingerprint, face or phone PIN when Seamark opens, and again after it has been away for the time you choose. Your phone checks it; Seamark never sees it.

Seamark collects no personal data: no account, no ads, no tracking. The [privacy policy](${PRIVACY_POLICY_URL}) has the details, and it is also in **Settings › About**.

## Diagrams

Mermaid diagrams are drawn as you reach them. A wide diagram scrolls sideways; tap **Expand** to open any diagram full screen, then pinch to zoom, or share it as a PNG image or an SVG.

\`\`\`mermaid title="How a document becomes a page"
flowchart LR
  A[Markdown file] --> B{Seamark}
  B --> C[Text and tables]
  B --> D[Coloured code]
  B --> E[Mermaid diagrams]
\`\`\`

Flowcharts, sequence, class, state, entity-relationship, Gantt, pie, mind-map and timeline diagrams, and the rest of Mermaid's types, are all drawn. When a diagram cannot be drawn, Seamark shows the reason with its source. The layout engine (Classic or ELK) is a setting.

## What Markdown looks like here

Everything in GitHub-flavoured Markdown works: **bold**, *italic*, ~~strikethrough~~, \`inline code\`, [links](#reading), tables, task lists and footnotes.[^1]

| Feature | Supported |
| --- | --- |
| Tables, task lists, footnotes | Yes |
| Syntax highlighting | Over 60 languages |
| Mermaid diagrams | Every type |
| Maths between \`$$\` | Yes |

\`\`\`ts title="greet.ts"
export function greet(name: string): string {
  return \`Hello, \${name}!\`;
}
\`\`\`

$$
e^{i\\pi} + 1 = 0
$$

> **Pause and think:** What happens to a quote that starts with a bold label?
>
> **Answer:** It becomes a callout, and an **Answer:** paragraph folds away until you tap it.

GitHub alerts are callouts too:

> [!NOTE]
> Frontmatter, the \`---\` block some documents open with, becomes the document's title, summary and tags.

- [x] Read this guide
- [ ] Add your first document

[^1]: Footnotes are collected at the end of the document.
`;
