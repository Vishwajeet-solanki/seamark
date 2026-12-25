import { SymbolView, type AndroidSymbol, type SFSymbol } from 'expo-symbols';
import type { ColorValue, StyleProp, ViewStyle } from 'react-native';

/** One name per idea, drawn as an SF Symbol on iOS and a Material Symbol elsewhere. */
export const ICONS = {
  library: { ios: 'books.vertical', android: 'local_library' },
  study: { ios: 'rectangle.on.rectangle.angled', android: 'style' },
  search: { ios: 'magnifyingglass', android: 'search' },
  settings: { ios: 'gearshape', android: 'settings' },
  folder: { ios: 'folder', android: 'folder' },
  doc: { ios: 'doc.text', android: 'description' },
  star: { ios: 'star.fill', android: 'star' },
  starOutline: { ios: 'star', android: 'star' },
  contents: { ios: 'list.bullet.indent', android: 'toc' },
  appearance: { ios: 'textformat.size', android: 'format_size' },
  more: { ios: 'ellipsis.circle', android: 'more_vert' },
  share: { ios: 'square.and.arrow.up', android: 'share' },
  add: { ios: 'plus', android: 'add' },
  chevron: { ios: 'chevron.right', android: 'chevron_right' },
  clipboard: { ios: 'doc.on.clipboard', android: 'content_paste' },
  link: { ios: 'link', android: 'link' },
  download: { ios: 'arrow.down.circle', android: 'download' },
  zip: { ios: 'doc.zipper', android: 'folder_zip' },
  trash: { ios: 'trash', android: 'delete' },
  rename: { ios: 'pencil', android: 'edit' },
  done: { ios: 'checkmark.circle.fill', android: 'check_circle' },
  clock: { ios: 'clock', android: 'schedule' },
  close: { ios: 'xmark', android: 'close' },
  up: { ios: 'chevron.up', android: 'keyboard_arrow_up' },
  down: { ios: 'chevron.down', android: 'keyboard_arrow_down' },
  expand: { ios: 'arrow.up.left.and.arrow.down.right', android: 'open_in_full' },
  source: { ios: 'chevron.left.forwardslash.chevron.right', android: 'code' },
  book: { ios: 'book', android: 'menu_book' },
  undo: { ios: 'arrow.uturn.backward', android: 'undo' },
  flame: { ios: 'flame.fill', android: 'local_fire_department' },
  backup: { ios: 'externaldrive', android: 'backup' },
  hidden: { ios: 'eye.slash', android: 'visibility_off' },
  check: { ios: 'checkmark', android: 'check' },
  key: { ios: 'key', android: 'key' },
  refresh: { ios: 'arrow.clockwise', android: 'refresh' },
  diagram: { ios: 'point.3.connected.trianglepath.dotted', android: 'account_tree' },
  github: { ios: 'chevron.left.forwardslash.chevron.right', android: 'code' },
  newFolder: { ios: 'folder.badge.plus', android: 'create_new_folder' },
  move: { ios: 'folder', android: 'drive_file_move' },
  unclassified: { ios: 'tray.full', android: 'inventory_2' },
  history: { ios: 'clock.arrow.circlepath', android: 'history' },
  info: { ios: 'info.circle', android: 'info' },
  help: { ios: 'questionmark.circle', android: 'help' },
  highlight: { ios: 'highlighter', android: 'ink_highlighter' },
  note: { ios: 'note.text', android: 'sticky_note_2' },
  newNote: { ios: 'square.and.pencil', android: 'note_add' },
  edit: { ios: 'pencil.line', android: 'edit_note' },
  pdf: { ios: 'doc.richtext', android: 'picture_as_pdf' },
  speak: { ios: 'speaker.wave.2', android: 'volume_up' },
  play: { ios: 'play.fill', android: 'play_arrow' },
  pause: { ios: 'pause.fill', android: 'pause' },
  stop: { ios: 'stop.fill', android: 'stop' },
  next: { ios: 'forward.end.fill', android: 'skip_next' },
  previous: { ios: 'backward.end.fill', android: 'skip_previous' },
  tag: { ios: 'tag', android: 'sell' },
  sync: { ios: 'arrow.triangle.2.circlepath', android: 'sync' },
  linked: { ios: 'link.circle', android: 'folder_shared' },
  unlink: { ios: 'link.badge.plus', android: 'link_off' },
  lock: { ios: 'lock', android: 'lock' },
  export: { ios: 'square.and.arrow.up.on.square', android: 'ios_share' },
  update: { ios: 'arrow.down.circle', android: 'update' },
  image: { ios: 'photo', android: 'image' },
  pane: { ios: 'sidebar.left', android: 'view_sidebar' },
  fullscreen: { ios: 'arrow.up.left.and.arrow.down.right', android: 'open_in_full' },
} as const satisfies Record<string, { ios: SFSymbol; android: AndroidSymbol }>;

export type IconName = keyof typeof ICONS;

export function Icon({
  name,
  size = 20,
  color,
  weight = 'regular',
  style,
}: {
  name: IconName;
  size?: number;
  color: ColorValue;
  weight?: 'regular' | 'medium' | 'semibold' | 'bold';
  style?: StyleProp<ViewStyle>;
}) {
  const icon = ICONS[name];
  return (
    <SymbolView
      name={{ ios: icon.ios, android: icon.android, web: icon.android }}
      size={size}
      tintColor={color}
      weight={weight}
      style={[{ width: size, height: size }, style]}
    />
  );
}
