/**
 * How Seamark is opened from outside:
 *
 *   seamark://expo-sharing      something was shared to Seamark (share sheet)
 *   file://… , content://…      a file opened with Seamark ("Open in" / "Open with")
 *
 * Both go to their importer instead of letting the router look for a screen
 * called "expo-sharing" or "file:".
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    if (/^(file|content):\/\//i.test(path)) return `/import/incoming?uri=${encodeURIComponent(path)}`;
    if (/^[a-z][a-z0-9+.-]*:\/\/expo-sharing(?:[/?#]|$)/i.test(path)) return `/import/shared?at=${Date.now()}`;
    return path;
  } catch {
    return '/';
  }
}
