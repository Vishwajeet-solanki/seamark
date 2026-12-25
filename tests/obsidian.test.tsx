// @vitest-environment happy-dom
import { act, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import MarkdownView, { type MarkdownViewProps } from '@/dom/markdown-view';
import { embeddedPart, embedHref, embedTargets, type EmbeddedNote } from '@/shared/embeds';
import type { MarkdownViewRef } from '@/shared/reader-ref';
import { DEFAULT_READER_SETTINGS } from '@/shared/reader-types';
import { setTask } from '@/shared/tasks';

import { renderDoc } from './render-helpers';

vi.mock('expo/dom', async () => {
  const React = await import('react');
  return { IS_DOM: true, useDOMImperativeHandle: React.useImperativeHandle };
});

const parse = (html: string) => {
  const div = document.createElement('div');
  div.innerHTML = html;
  return div;
};

describe('Obsidian callouts', () => {
  it('knows every type, titles them, and falls back to a note', () => {
    const page = parse(renderDoc('> [!info]\n> A\n\n> [!Danger]\n> B\n\n> [!tldr]\n> C\n\n> [!my-type]\n> D'));
    const callouts = [...page.querySelectorAll('.callout')];
    expect(callouts.map((c) => c.getAttribute('data-kind'))).toEqual(['note', 'caution', 'summary', 'note']);
    expect(callouts.map((c) => c.querySelector('.callout-title')!.textContent)).toEqual(['Info', 'Danger', 'TL;DR', 'My type']);
  });

  it('keeps an author’s title, formatting included, apart from the text', () => {
    const page = parse(renderDoc('> [!tip] Use **two** keys\n> One to read.\n>\n> One to write.'));
    const title = page.querySelector('.callout-title')!;
    expect(title.innerHTML).toBe('Use <strong>two</strong> keys');
    expect([...page.querySelectorAll('.callout > p:not(.callout-title)')].map((p) => p.textContent)).toEqual(['One to read.', 'One to write.']);
    // A title is all there is.
    expect(parse(renderDoc('> [!tip] Just this')).querySelector('.callout')!.children).toHaveLength(1);
  });

  it('folds with - and +, but not when there is nothing to fold', () => {
    const page = parse(renderDoc('> [!question]- Why?\n> Because.\n\n> [!note]+ Open\n> Text\n\n> [!note]- Empty'));
    const [closed, open, empty] = [...page.querySelectorAll('.callout')];
    expect([closed!.tagName, closed!.hasAttribute('open')]).toEqual(['DETAILS', false]);
    expect(closed!.querySelector('summary')!.textContent).toBe('Why?');
    expect([open!.tagName, open!.hasAttribute('open')]).toEqual(['DETAILS', true]);
    expect(empty!.tagName).toBe('ASIDE');
  });
});

describe('#tags in the text', () => {
  it('become links, but not numbers, colours, code, addresses or C#', () => {
    const page = parse(renderDoc('#start and (#area/topic), #12, #0b6f86, `#code`, C#sharp, [a #b](x.md), https://a.b/#frag\n\n# A #heading\n'));
    expect([...page.querySelectorAll('a.tag-link')].map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['#start', 'tag:start'],
      ['#area/topic', 'tag:area%2Ftopic'],
      ['#heading', 'tag:heading'],
    ]);
    expect(page.querySelector('h1')!.id).toBe('a-heading');
  });
});

describe('embedded notes', () => {
  const note = ['---', 'tags: x', '---', '# Cache', '', 'Intro.', '', '## Keys', '', 'About keys.', '', '### Deep', '', 'More.', '', '## Next', '', 'A block of text. ^b1'].join('\n');

  it('finds embeds on lines of their own, outside code, and not images or files', () => {
    const found = embedTargets('![[Cache]]\n\n- ![[Cache#Keys]]\n\ntext ![[Inline]]\n\n![[a.png]]\n\n![[b.pdf]]\n\n```\n![[Code]]\n```\n\n![[Cache#^b1]]');
    expect(found.map(embedHref)).toEqual(['wiki:Cache', 'wiki:Cache#keys', 'wiki:Cache#%5Eb1']);
  });

  it('takes a whole note, a section or a block', () => {
    const part = (heading: string | null, block: string | null = null) => embeddedPart(note, 'Cache', { heading, block });
    expect(part(null)).toMatch(/^Intro\./);
    expect(part('keys')).toBe('## Keys\n\nAbout keys.\n\n### Deep\n\nMore.\n');
    expect(part(null, 'b1')).toBe('A block of text.');
    expect(part('Nowhere')).toBeNull();
    expect(part(null, 'nope')).toBeNull();
    expect(embeddedPart('| a |\n|---|\n| 1 |\n\n^t1', 'T', { heading: null, block: 't1' })).toBe('| a |\n|---|\n| 1 |');
  });
});

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const show = (props: Partial<MarkdownViewProps> & { markdown: string }) =>
  act(async () => root.render(<MarkdownView docId="a.md" settings={DEFAULT_READER_SETTINGS} {...props} />));

const click = (selector: string, n = 0) => act(() => (container.querySelectorAll(selector)[n] as HTMLElement).click());

describe('the page', () => {
  it('ticks items at their line in the file, whatever comes before them', async () => {
    const markdown = '---\ntitle: T\n---\n\n- [ ] one\n- [x] two\n\n> 1. [ ] quoted\n\n- [ ] loose\n\n- [ ] loose too\n  - [ ] nested\n';
    const onToggleTask = vi.fn(async () => {});
    const ref = createRef<MarkdownViewRef>();
    await show({ ref, markdown, annotatable: true, onToggleTask });
    const boxes = () => [...container.querySelectorAll<HTMLInputElement>('input.task')].map((b) => b.checked);
    expect(boxes()).toEqual([false, true, false, false, false, false]);

    for (let i = 0; i < 6; i++) click('input.task', i);
    expect(boxes()).toEqual([true, false, true, true, true, true]);
    // Each line the page names is that item's line in the file.
    let text = markdown;
    for (const [line, checked] of onToggleTask.mock.calls as unknown as [number, boolean][]) text = setTask(text, line, checked)!;
    expect(text).toBe('---\ntitle: T\n---\n\n- [x] one\n- [ ] two\n\n> 1. [x] quoted\n\n- [x] loose\n\n- [x] loose too\n  - [x] nested\n');

    act(() => ref.current!.clearTicks());
    expect(boxes()).toEqual([false, true, false, false, false, false]);
    // Documents outside the library only show their boxes.
    await show({ markdown });
    expect(container.querySelectorAll('input.task')).toHaveLength(0);
    expect(container.querySelectorAll('input[disabled]')).toHaveLength(6);
  });

  it('shows embedded notes in place, with their own links, and a link where there is none', async () => {
    const inner: EmbeddedNote = { path: 'n/Inner.md', title: 'Inner', markdown: 'Inside it.', assets: {}, embeds: {} };
    const embeds = {
      'wiki:Cache': {
        path: 'n/Cache.md',
        title: 'Cache',
        markdown: '## Keys\n\n- [ ] not here\n\n[next](next.md) and [up](#keys)\n\n![[Inner]]',
        assets: {},
        embeds: { 'wiki:Inner': inner },
      },
    };
    const onLink = vi.fn(async () => {});
    await show({ markdown: '## Keys\n\n![[Cache]]\n\n![[Missing]]\n\n[[Cache]]', embeds, annotatable: true, onLink });
    expect([...container.querySelectorAll('.embed-title')].map((e) => e.textContent)).toEqual(['Cache', 'Inner']);
    expect(container.querySelector('.embed .embed .embed-body')!.textContent).toBe('Inside it.');
    // Nothing in an embed can be ticked, or takes a heading's id from the page.
    expect(container.querySelectorAll('.embed input.task, .embed [id]')).toHaveLength(0);
    expect(container.querySelector('p > a.wiki-embed')!.textContent).toBe('↪\uFE0E Missing');

    click('.embed-title');
    click('.embed-body a[href="next.md"]');
    click('.embed-body a[href="#keys"]');
    expect(onLink.mock.calls).toEqual([
      ['wiki:Cache', null],
      ['next.md', 'n/Cache.md'],
      ['#keys', 'n/Cache.md'],
    ]);
  });

  it('opens the documents sharing a tag', async () => {
    const onTag = vi.fn(async () => {});
    await show({ markdown: 'About #caching/redis here', onTag });
    click('a.tag-link');
    expect(onTag).toHaveBeenCalledWith('caching/redis');
  });

  it('shows a flashcard’s answer only once it is asked for', async () => {
    const card = { key: '1', prompt: 'Question', front: 'What is **TTL**?', back: 'Time to live', revealed: false };
    await show({ markdown: '', card });
    expect(container.textContent).toBe('QuestionWhat is TTL?');
    await show({ markdown: '', card: { ...card, revealed: true } });
    expect(container.querySelector('.smk-card-answer')!.textContent).toBe('Time to live');
  });
});
