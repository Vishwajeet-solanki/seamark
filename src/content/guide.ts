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
- **GitHub repository**: paste \`owner/repo\`, or a link to a folder on GitHub. Seamark downloads its Markdown and images. For private ones, see *Private repositories* below.
- **Link**: the address of a single Markdown file. GitHub and GitLab file pages are turned into raw files for you.
- **Clipboard**: Markdown you have copied.

Single documents added at the top of the Library go into **Unclassified**, so the top level stays a shelf of folders. Archives, folders and repositories always arrive as a folder of their own.

## Keep imports up to date

Seamark remembers where a GitHub folder or a downloaded link came from. Choose **Check for updates** in the folder's **…** menu (or the document's menu) to bring it up to date: new and changed documents come in, removed ones go, and your highlights and reading positions stay. If you edited a document in Seamark and it also changed at the source, Seamark asks which version to keep. **Settings › Imports and linked folders** checks everything at once. Importing the same repository again offers to update the copy you have instead. Ticking a checklist doesn’t count as an edit: your ticks are carried over to the new version.

## Private repositories

Public repositories need nothing. To bring in a private one, Seamark needs a **token**: a limited key you make on GitHub, which can only read the repositories you pick. You set it up once, and again only if the token expires.

1. Open **Settings › GitHub › Private repositories** and tap **Create a token on GitHub**. Sign in if GitHub asks. The name and “Contents: Read-only” are already filled in.
2. Under **Repository access**, choose **Only select repositories** and pick the ones you want to read. If an organisation owns them, first choose it under **Resource owner**.
3. Tap **Generate token** and copy it straight away: GitHub shows it only once.
4. Paste it into Seamark and tap **Connect**. Now add the repository with **+ › GitHub repository**, like a public one.

If Seamark can’t find a private repository:

- **It isn’t one you picked.** Edit the token on GitHub and add the repository to it.
- **The token has expired.** Make a new one, then choose **Use another token** in **Settings › GitHub**.
- **An organisation owns it.** The token has to be made for that organisation, and someone there may have to approve it first.
- **You were invited to it without joining the organisation.** GitHub then accepts only a *classic* token. That kind can reach everything your account can, so use it only when the steps above can’t work.

The token is kept in your phone’s secure storage, left out of backups, and sent only to GitHub. It also lets Seamark check for updates more often. **Remove the token** in Seamark whenever you like; what you imported stays. To end the token itself, delete it on GitHub.

## Linked folders

On Android, **Link a phone folder** follows a folder elsewhere on your phone, such as an Obsidian vault or a folder Syncthing or Google Drive keeps in sync. The folder on your phone stays the original. Seamark keeps a copy that is quick to open and search, and picks up changes made there whenever you come back to the app or pull down to refresh. Documents you edit or write in Seamark are saved back to the phone folder. Rename, move and delete things inside a linked folder on the phone itself; **Unlink** keeps the copy as an ordinary folder.

## Back up and move to a new phone

**Settings › Back up the library** (or **…** in the Library) packs every folder into one ZIP, with your highlights, notes, flashcards’ progress, favourites and reading positions. Save it to a folder or share it anywhere. On a new phone, add that ZIP with **+ › ZIP archive or backup** to restore everything. **Export as ZIP** in a folder's menu packs just that folder.

Your library is only on this phone, so the Library reminds you when a backup is due. **Settings › Backup** shows when the last one was made and sets how often to be reminded, or never.

## From other apps

- **Open with Seamark**: tap a \`.md\` file (or a ZIP of them) in Files, Mail, a file manager or a chat, and choose Seamark. A document goes into **Unclassified** and opens; a ZIP becomes a folder.
- **Share to Seamark**: share documents, Markdown text or a link from any app's share sheet. Text becomes a new document, a link to a Markdown file is downloaded, and a GitHub repository link imports the repository.
- On iPhone and iPad the library is also a folder in the **Files** app (*On My iPhone › Seamark*). Drop documents and folders there, then pull down in the Library to refresh. Loose documents dropped at the top move into **Unclassified**.

## Organise

Long-press a document or folder in the Library:

- **Rename** it. A document keeps its extension; its title still comes from its contents.
- **Move to…** any folder, at any depth. A folder moves with everything inside it, and highlights, notes, flashcards, favourites and reading positions come along. Links to it still open, and pictures it left behind are found by name.
- **New folder inside** a folder, **edit**, **favourite** or **share** a document, or **delete** either.
- **Search in this folder** looks only there, and in the folders inside it.

Inside a folder, **…** does the same for the folder itself.

## Find things

The **Search** tab searches titles, headings, text and code across the library, and your highlights and notes. It also finds words inside Chinese and Japanese text. With nothing typed, it lists your documents' **tags**; tap one to see every document carrying it. Tags come from a document's frontmatter and from \`#tags\` written in its text, and tapping one in a document opens that list too.

## Reading

- **Contents** jumps to any section, with the one you are reading highlighted.
- **Aa** sets the theme (Light, Sepia, Dark or Black), typeface, size, line spacing and margins.
- **Find** searches the document and steps through every match.
- Seamark remembers where you stopped in every document. **Continue reading** in the Library takes you back.
- Numbered files and folders read like a book: **Previous** and **Next** at the end of each document follow the folder's order.
- Links between documents open the linked document, even links written for a website. Obsidian-style \`[[wiki links]]\` work too, \`![[a note]]\` on a line of its own shows that note in place, and the end of each document lists the documents **linked from** it.
- Tap the box of a **checklist** item to tick it. The tick is saved in the document, and in the phone folder it came from if that is linked.
- Wide tables have an **Expand** button: open them full screen and pinch to zoom.
- **Read aloud** (in the **…** menu) reads the document with your phone's voice, paragraph by paragraph, from where you are, in the document's own language when your phone has a voice for it. Skip, pause and change the speed from the bar at the bottom; Seamark remembers the speed. To change the voice, open **Settings › Read aloud**, where you can listen to each one first.
- **Export as PDF** prints the document, with every diagram drawn, to a PDF you can share.
- On a tablet or an unfolded foldable, the Library and the document sit side by side.

> [!TIP]
> Long-press Seamark's icon on your home screen for **Continue reading**, **Search** and **Add files** (Android).

## Highlights and notes

Select text in a document from your library, then pick a colour from the bar at the bottom of the screen, or **Note** to write about it. Tap a highlight to change its colour, add a note or delete it. **Notes and highlights** in the **…** menu lists them all in reading order. Tap one to go to it, or share them all as Markdown. Highlights stay in place when the document changes, and come back with a backup.

**All notes and highlights**, in the Library's **…** menu and the Study tab, gathers them from every document. Search them, show one colour or one folder, and share what you see as Markdown.

## Study

The **Study** tab turns what you read into flashcards and brings each one back just before you would forget it. Everything happens on your phone. Cards come from:

- **Questions with their answers** in your documents: a **Question:** and an **Answer:** in bold, \`Q:\` and \`A:\`, a heading that asks a question, or an Obsidian \`[!question]\` callout.
- **Your highlights**: a few words become a gap to fill in their sentence, and a highlight with a note asks you the note.

\`\`\`md title="A card in a document"
> **Question:** What does TTL stand for?
>
> **Answer:** Time to live.
\`\`\`

Think of the answer, tap **Show answer**, then say how it went: **Again**, **Hard**, **Good** or **Easy**. Under each button is when the card would come back. A tap on the wrong one can be undone.

Each folder at the top of the Library is a deck. **Study its flashcards** in the **…** menu of a folder or a document goes over just those. The **…** menu of a card opens it in its document or takes it out for good. **Settings › Study** sets how many new cards to learn a day, and whether highlights make cards.

## Edit and write

**Edit** in a document's **…** menu opens its Markdown, with buttons for headings, bold, italic, lists, checklists, quotes, code and links. **+ › New note** starts a fresh document. Saving updates the library straight away.

Seamark keeps a draft while you write. If the app closes before you save, the Library shows what is unsaved, and opening the document in the editor again offers to carry on.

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

GitHub alerts and Obsidian callouts work too, with their own titles, and folded when the type is followed by \`-\`:

> [!NOTE]
> Frontmatter, the \`---\` block some documents open with, becomes the document's title, summary and tags.

> [!tip]- Tap to open this one
> Every type of Obsidian callout has its colour here.

- [x] Read this guide
- [ ] Add your first document

[^1]: Footnotes are collected at the end of the document.
`;
