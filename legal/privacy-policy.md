# Seamark Privacy Policy

**Effective date:** 25 December 2026

Seamark is a reader for Markdown documents and Mermaid diagrams on Android and iOS. This policy explains what happens to your information when you use it. In short: **Seamark does not collect, store or share any personal data.** Your documents stay on your device.

## What Seamark stores, and where

Everything Seamark keeps is stored **only on your device**, inside the app's private storage:

- the documents, folders and images you add;
- the library index used for search, the links between documents and their tags;
- your reading positions, favourites, highlights and notes;
- your progress with flashcards: which cards you went over, when, and how it went;
- drafts of changes you have not saved yet;
- your settings (theme, text size and so on), including whether the app lock is on;
- for imported repositories and links, the address they came from, so they can be checked for updates;
- your GitHub access token, if you choose to add one for private repositories, in the device's secure storage (Keychain or Keystore).

The developer of Seamark has no server that receives this information and cannot see it. Seamark has no user accounts, no sign-in, no advertising and no analytics or tracking of any kind, and it does not use the advertising ID.

Uninstalling Seamark deletes all of it. If your device's own backup service (for example, Android's backup to your Google account) is switched on, the operating system may include Seamark's data in your device backup; that backup is handled by your device's provider under its own terms, not by Seamark. The GitHub token is left out of it. On iPhone and iPad, the system can keep a Keychain entry after an app is uninstalled; Seamark deletes a leftover token if it is installed again, and you can remove the token first in **Settings › GitHub**.

## When Seamark uses the internet

Seamark only connects to the internet when **you** ask it to:

- **Import from GitHub**: Seamark asks GitHub (api.github.com, codeload.github.com) for the repository you named and downloads it.
- **Private repositories** (optional): if you add a GitHub access token, Seamark asks GitHub whose it is, so it can show the account name, and sends the token with its requests to GitHub (api.github.com). It is sent nowhere else, and removing it in Seamark deletes it from the device.
- **Add from a link** or open a shared link: Seamark downloads the document from the address you gave.
- **Check for updates** on an imported repository or link: Seamark asks the same address again.
- **Images in documents** that point to the web are loaded from their addresses when you read the document.
- **Links** you tap in a document open in your browser.

These requests go **directly from your device** to the servers you chose. They contain only what any web request contains (such as your IP address and the address requested). Apart from the GitHub token, if you added one, Seamark adds nothing about you to them. Those servers are run by others under their own privacy policies (for example, GitHub's).

## Files from other apps and folders on your phone

When you open a file with Seamark, share something to Seamark, add files, or pick a folder, Seamark reads only what you selected and copies it into its library.

If you **link a folder** on your phone (Android), Seamark keeps reading that folder, through the permission you granted when you picked it, so it can show changes made there. When you edit or create a document in a linked folder, Seamark writes it back to that folder. You can unlink the folder at any time, or remove the permission in Android's settings.

## App lock

If you turn on **Lock Seamark**, the app asks your device to confirm it's you, with your fingerprint, face or screen-lock PIN. Your device checks this itself and only tells Seamark whether it succeeded. Seamark never receives or stores your fingerprint, face data or PIN.

## Exports and backups

When you export a folder, back up your library or export a document as a PDF, Seamark creates the file on your device and hands it to the destination **you choose** (a folder on your phone, or an app in the share sheet). What happens to it next is up to you and that app. A library backup includes your notes and flashcard progress, but never your GitHub token.

## Read aloud

**Read aloud** uses your device's text-to-speech engine. The text being read is passed to that engine on your device. Some speech engines offered by device makers may process speech online under their own policies; you can choose the engine in your device's settings.

## Permissions

- **Internet**: only for the actions you start, listed above.
- **Biometric / fingerprint**: only for the optional app lock.
- **Storage** (older Android versions): to read documents you open from file managers.
- **Vibration**: for small touch feedback.

## Children

Seamark is a general-purpose document reader. It is not directed at children, and it does not knowingly collect personal information from anyone, of any age.

## Changes to this policy

If this policy changes, the new version will be posted at this address with a new effective date. Because Seamark collects no personal data, any change will describe new features rather than new collection.

## Contact

Questions about this policy or about Seamark: **thealphadays@gmail.com**
