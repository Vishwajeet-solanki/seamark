import type { DOMImperativeFactory } from 'expo/dom';

/** A JSON value: what can cross the WebView bridge as a command argument. */
export type BridgeValue = Parameters<DOMImperativeFactory[string]>[number];

/**
 * Commands the native reader sends into the renderer through the DOM
 * component's ref. Arguments arrive as JSON values and are coerced on the
 * web side. Commands that produce something (an export, the text to read
 * aloud) answer through a native action, tagged with the request id.
 */
export interface MarkdownViewRef extends DOMImperativeFactory {
  scrollToId: (id: BridgeValue) => void;
  scrollToFraction: (fraction: BridgeValue) => void;
  find: (query: BridgeValue) => void;
  findStep: (direction: BridgeValue) => void;
  clearFind: () => void;
  /** The document's highlights (HighlightMark[]): anchored, painted, and kept in place as the page changes. */
  setHighlights: (marks: BridgeValue) => void;
  /** Scrolls to a highlight and briefly emphasises it. */
  scrollToHighlight: (id: BridgeValue) => void;
  clearSelection: () => void;
  /** A tick couldn't be saved: checklist boxes go back to what the document says. */
  clearTicks: () => void;
  /** A printable copy of the page → `onExport(requestId, …)`. */
  exportPage: (requestId: BridgeValue) => void;
  /** The paragraphs to read aloud → `onSpeech(requestId, …)`. */
  speechScript: (requestId: BridgeValue) => void;
  /** Marks the paragraph being read aloud (-1 clears). */
  speakAt: (index: BridgeValue) => void;
}
