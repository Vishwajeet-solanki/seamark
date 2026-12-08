import { describe, expect, it } from 'vitest';

import { readProgress, type ScrollHost } from '@/dom/markdown/scroll';

function host(top: number, viewport: number, content: number): ScrollHost {
  return {
    top: () => top,
    viewport: () => viewport,
    max: () => Math.max(0, content - viewport),
    contentHeight: () => content,
    to: () => {},
    offsetOf: () => 0,
    clientTop: () => 0,
    listen: () => () => {},
  };
}

describe('reading progress', () => {
  it('is the scrolled fraction of a long document', () => {
    expect(readProgress(host(0, 800, 8800), []).fraction).toBe(0);
    expect(readProgress(host(4000, 800, 8800), []).fraction).toBe(0.5);
    expect(readProgress(host(8000, 800, 8800), []).fraction).toBe(1);
  });

  it('does not count a page that has not been laid out yet as read', () => {
    expect(readProgress(host(0, 0, 0), []).fraction).toBe(0);
    expect(readProgress(host(0, 800, 0), []).fraction).toBe(0);
  });

  it('counts a short document that fits on the screen as read', () => {
    expect(readProgress(host(0, 800, 600), []).fraction).toBe(1);
  });
});
