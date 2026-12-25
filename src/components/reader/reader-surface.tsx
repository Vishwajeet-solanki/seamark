import { memo, type Ref } from 'react';

import MarkdownView from '@/dom/markdown-view';
import type { Embeds } from '@/shared/embeds';
import type { MarkdownViewRef } from '@/shared/reader-ref';
import type {
  AnnotateRequest,
  CardFace,
  DiagramPayload,
  DocNav,
  FindResult,
  ImagePayload,
  NavLink,
  OutlineItem,
  PageExport,
  ProgressInfo,
  ReaderSettings,
  RestorePoint,
  SpeechScript,
  TablePayload,
  ViewMode,
} from '@/shared/reader-types';

export interface ReaderEvents {
  onReady: () => Promise<void>;
  onOutline: (items: OutlineItem[]) => Promise<void>;
  onProgress: (progress: ProgressInfo) => Promise<void>;
  onLink: (href: string, from: string | null) => Promise<void>;
  onToggleTask: (line: number, checked: boolean) => Promise<void>;
  onOpenDiagram: (payload: DiagramPayload) => Promise<void>;
  onOpenImage: (payload: ImagePayload) => Promise<void>;
  onOpenTable: (payload: TablePayload) => Promise<void>;
  onOpenDoc: (path: string) => Promise<void>;
  onTag: (tag: string) => Promise<void>;
  onCopy: (text: string) => Promise<void>;
  onFind: (result: FindResult) => Promise<void>;
  onNavigate: (path: string) => Promise<void>;
  onAnnotate: (request: AnnotateRequest) => Promise<void>;
  onRemoveHighlights: (ids: string[]) => Promise<void>;
  onOpenHighlight: (id: string) => Promise<void>;
  onAnnotations: (state: { missing: string[] }) => Promise<void>;
  onExport: (requestId: string, page: PageExport | null, error: string | null) => Promise<void>;
  onSpeech: (requestId: string, script: SpeechScript | null) => Promise<void>;
  onError: (message: string, fatal: boolean) => Promise<void>;
}

interface Props {
  markdown: string;
  docId: string;
  settings: ReaderSettings;
  assets: Record<string, string> | null;
  embeds?: Embeds | null;
  restore: RestorePoint | null;
  nav: DocNav | null;
  backlinks: NavLink[] | null;
  annotatable: boolean;
  mode: ViewMode;
  card?: CardFace | null;
  viewRef: Ref<MarkdownViewRef>;
  events: ReaderEvents;
}

/** Native WebView options for reading: the page scrolls with native momentum and bounce. */
const DOM_PROPS = {
  scrollEnabled: true,
  bounces: true,
  showsVerticalScrollIndicator: true,
  showsHorizontalScrollIndicator: false,
  style: { flex: 1, backgroundColor: 'transparent' },
  containerStyle: { flex: 1 },
} as const;

/**
 * The renderer, behind a memo boundary. Every prop change re-sends all props
 * (including the document) to the WebView, so this only re-renders when the
 * document, its settings or its view mode actually change. Highlights and
 * read-aloud marks go through the ref instead, for the same reason.
 */
export const ReaderSurface = memo(function ReaderSurface({ viewRef, events, ...props }: Props) {
  return <MarkdownView ref={viewRef} {...props} {...events} dom={DOM_PROPS} />;
});
