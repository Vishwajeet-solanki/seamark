import { Directory, File, Paths } from 'expo-file-system';
import { useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useEffect, useRef } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { showActions } from '@/components/action-sheet';
import { Icon } from '@/components/icon';
import DiagramView, { type DiagramViewRef } from '@/dom/diagram-view';
import { useEvent } from '@/hooks/use-event';
import { PALETTES } from '@/shared/palettes';
import { safeFileName } from '@/shared/paths';
import { useReaderSession } from '@/stores/reader-session';
import { toast } from '@/stores/toast';
import { useReaderTheme } from '@/theme/chrome';

const DOM_PROPS = { scrollEnabled: false, bounces: false, style: { flex: 1 }, containerStyle: { flex: 1 } } as const;

function exportFile(name: string): File {
  const dir = new Directory(Paths.cache, 'exports');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const file = new File(dir, name);
  if (file.exists) file.delete();
  file.create();
  return file;
}

/** Full-screen viewer for a diagram, image or wide table tapped in the reader. */
export default function DiagramScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const diagram = useReaderSession((s) => s.diagram);
  const image = useReaderSession((s) => s.image);
  const table = useReaderSession((s) => s.table);
  const theme = useReaderTheme();
  const palette = PALETTES[theme];
  const viewRef = useRef<DiagramViewRef>(null);
  const pending = useRef(new Map<string, (url: string | null, error: string | null) => void>());

  useEffect(() => {
    if (!diagram && !image && !table) router.back();
  }, [diagram, image, table, router]);

  const title = diagram?.title ?? table?.title ?? image?.alt ?? '';
  const ink = palette.text;
  const glass = palette.isDark ? 'rgba(40,44,52,0.82)' : 'rgba(255,255,255,0.88)';
  const baseName = safeFileName(title || 'Diagram', 'Diagram');

  const shareSvg = async () => {
    if (!diagram) return;
    try {
      const file = exportFile(`${baseName}.svg`);
      file.writeSync(diagram.svg);
      await Sharing.shareAsync(file.uri, { mimeType: 'image/svg+xml', UTI: 'public.svg-image', dialogTitle: title || 'Diagram' });
    } catch {
      toast('Couldn’t share the diagram.', 'error');
    }
  };

  const onRaster = useEvent(async (id: string, url: string | null, error: string | null) => {
    pending.current.get(id)?.(url, error);
  });

  const sharePng = async () => {
    const id = `${Date.now()}`;
    const result = new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('The drawing took too long.')), 20_000);
      pending.current.set(id, (url, error) => {
        clearTimeout(timer);
        pending.current.delete(id);
        if (url) resolve(url);
        else reject(new Error(error ?? 'The drawing couldn’t be turned into an image.'));
      });
    });
    viewRef.current?.rasterize(id);
    try {
      const url = await result;
      const file = exportFile(`${baseName}.png`);
      file.writeSync(url.slice(url.indexOf(',') + 1), { encoding: 'base64' });
      await Sharing.shareAsync(file.uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: title || 'Diagram' });
    } catch (err) {
      toast(`${(err as Error).message} Sharing it as SVG instead.`, 'error');
      await shareSvg();
    }
  };

  const share = () =>
    showActions({
      title: title || 'Diagram',
      actions: [
        { label: 'Share as image (PNG)', icon: 'image', onPress: () => void sharePng() },
        { label: 'Share as SVG', icon: 'diagram', onPress: () => void shareSvg() },
      ],
    });

  return (
    <View style={[styles.flex, { backgroundColor: palette.bg }]}>
      {diagram || image || table ? (
        <DiagramView
          ref={viewRef}
          svg={diagram?.svg ?? null}
          image={image?.src ?? null}
          html={table?.html ?? null}
          alt={image?.alt}
          theme={theme}
          background={palette.bg}
          onRaster={onRaster}
          dom={DOM_PROPS}
        />
      ) : null}
      <View style={[styles.bar, { top: insets.top + 8 }]} pointerEvents="box-none">
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={8}
          style={[styles.round, { backgroundColor: glass }]}>
          <Icon name="close" size={18} color={ink} weight="semibold" />
        </Pressable>
        <Text numberOfLines={1} style={[styles.title, { color: ink, backgroundColor: title ? glass : 'transparent' }]}>
          {title}
        </Text>
        {diagram && Platform.OS !== 'web' ? (
          <Pressable
            onPress={share}
            accessibilityRole="button"
            accessibilityLabel="Share diagram"
            hitSlop={8}
            style={[styles.round, { backgroundColor: glass }]}>
            <Icon name="share" size={18} color={ink} weight="semibold" />
          </Pressable>
        ) : (
          <View style={styles.round} />
        )}
      </View>
      <Text style={[styles.hint, { bottom: insets.bottom + 14, color: palette.muted }]} pointerEvents="none">
        Pinch to zoom · drag to move · double-tap to fit
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bar: { position: 'absolute', left: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 10 },
  round: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  title: {
    flex: 1,
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '600',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 20,
    overflow: 'hidden',
  },
  hint: { position: 'absolute', alignSelf: 'center', fontSize: 12.5, fontWeight: '500' },
});
