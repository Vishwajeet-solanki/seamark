import AddIcon from '@expo/material-symbols/add.xml';
import CloseIcon from '@expo/material-symbols/close.xml';
import FormatSizeIcon from '@expo/material-symbols/format_size.xml';
import MoreVertIcon from '@expo/material-symbols/more_vert.xml';
import SearchIcon from '@expo/material-symbols/search.xml';
import ShareIcon from '@expo/material-symbols/share.xml';
import TocIcon from '@expo/material-symbols/toc.xml';
import type { SFSymbol } from 'expo-symbols';
import type { ImageSourcePropType } from 'react-native';

/**
 * Header toolbar icons: an SF Symbol name on iOS, a Material Symbol drawable
 * on Android. `process.env.EXPO_OS` is inlined at build time, so each platform
 * bundles only its own set.
 */
const ios = process.env.EXPO_OS === 'ios';

function pick(sf: SFSymbol, drawable: ImageSourcePropType): SFSymbol | ImageSourcePropType {
  return ios ? sf : drawable;
}

export const TOOLBAR_ICONS = {
  add: pick('plus', AddIcon),
  contents: pick('list.bullet.indent', TocIcon),
  appearance: pick('textformat.size', FormatSizeIcon),
  more: pick('ellipsis', MoreVertIcon),
  share: pick('square.and.arrow.up', ShareIcon),
  close: pick('xmark', CloseIcon),
  search: pick('magnifyingglass', SearchIcon),
};
