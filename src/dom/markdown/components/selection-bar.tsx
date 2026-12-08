import type { PointerEvent } from 'react';

import { HIGHLIGHT_COLORS, type HighlightColor } from '@/shared/annotations';

const LABELS: Record<HighlightColor, string> = { yellow: 'Yellow', green: 'Green', blue: 'Blue', pink: 'Pink' };

/**
 * Shown at the bottom of the page while text is selected: highlight colours,
 * "Note", and "Remove" over an existing highlight.
 *
 * Buttons act on pointer *down* and cancel its default: a normal tap would
 * first clear the selection it is meant to act on.
 */
export function SelectionBar({
  onColor,
  onNote,
  onRemove,
}: {
  onColor: (color: HighlightColor) => void;
  onNote: () => void;
  onRemove: (() => void) | null;
}) {
  const press = (action: () => void) => (event: PointerEvent) => {
    event.preventDefault();
    event.stopPropagation();
    action();
  };
  return (
    <div className="smk-selbar" role="toolbar" aria-label="Highlight the selection">
      {HIGHLIGHT_COLORS.map((color) => (
        <button
          key={color}
          type="button"
          className={`smk-swatch smk-swatch-${color}`}
          aria-label={`Highlight in ${LABELS[color].toLowerCase()}`}
          onPointerDown={press(() => onColor(color))}
        />
      ))}
      <span className="smk-selbar-gap" />
      <button type="button" className="smk-selbar-text" onPointerDown={press(onNote)}>
        Note
      </button>
      {onRemove ? (
        <button type="button" className="smk-selbar-text" onPointerDown={press(onRemove)}>
          Remove
        </button>
      ) : null}
    </div>
  );
}
