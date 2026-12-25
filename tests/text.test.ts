import { describe, expect, it } from 'vitest';

import { backupReminder, NO_BACKUPS } from '@/shared/backup-reminder';
import { countCjk, ftsQuery, isSearchable, joinCjk, separateCjk } from '@/shared/cjk';
import { draftOffer, timeAgo } from '@/shared/drafts';
import { hashText } from '@/shared/hash';
import { detectLanguage, languageTag } from '@/shared/language';
import { extractMeta } from '@/shared/md-meta';
import { hasTag, inlineTags } from '@/shared/tags';
import { applyTicks, onlyTicked, recordTick, setTask } from '@/shared/tasks';
import { chooseVoice } from '@/shared/voices';

const DAY = 86_400_000;

describe('Chinese and Japanese', () => {
  it('separates characters for the index and puts them back for people', () => {
    const text = '使用Redis缓存策略。';
    expect(separateCjk(text).split('\u001f')).toEqual(['使', '用', 'Redis', '缓', '存', '策', '略。']);
    expect(joinCjk(separateCjk(text))).toBe(text);
    expect(separateCjk('plain words')).toBe('plain words');
  });

  it('searches for a run of characters as a phrase, and words as prefixes', () => {
    expect(ftsQuery('缓存')).toBe('"缓 存"*');
    expect(ftsQuery('Redis缓存 key')).toBe('"redis"* "缓 存"* "key"*');
    expect(ftsQuery('  "- ')).toBeNull();
    expect(isSearchable('存')).toBe(true);
    expect(isSearchable('a')).toBe(false);
  });

  it('counts characters as words, so long documents say so', () => {
    const meta = extractMeta(`# 缓存\n\n${'缓存失效是困难的问题。'.repeat(200)}`, 'a.md');
    expect(meta.words).toBe(2 + 200 * 10);
    expect(meta.minutes).toBe(5);
    expect(countCjk('カタカナとkanji漢字')).toBe(7);
    // Mixed text counts both kinds.
    expect(extractMeta('Redis 缓存 works', 'a.md').words).toBe(4);
  });
});

describe('the document’s language', () => {
  it('is told from its script or its small words', () => {
    expect(detectLanguage('これは日本語の文章です。キャッシュについて説明します。')).toBe('ja');
    expect(detectLanguage('缓存失效是计算机科学中最困难的问题之一，我们来看看原因。')).toBe('zh');
    expect(detectLanguage('यह एक लंबा हिंदी वाक्य है जो भाषा पहचानने के लिए लिखा गया है।')).toBe('hi');
    expect(detectLanguage('The cache is the part of the system that keeps an answer for the next time it is asked.')).toBe('en');
    expect(detectLanguage('Der Cache ist der Teil des Systems, der eine Antwort für das nächste Mal behält, und das ist nicht immer gut.')).toBe('de');
    expect(detectLanguage('El sistema guarda una respuesta para la próxima vez que se pregunta por ella, pero no es lo más seguro.')).toBe('es');
    expect(detectLanguage('Le système garde une réponse pour la prochaine fois que vous posez la question, mais ce n’est pas sûr.')).toBe('fr');
  });

  it('ignores code, and says nothing when unsure', () => {
    expect(detectLanguage('```js\nconst the = and + of;\n```\n\nこれは日本語の文章です。コードの説明をします。')).toBe('ja');
    expect(detectLanguage('OK')).toBeNull();
    expect(detectLanguage('npm npx git ssh curl grep awk sed find tar zip cat ls cd')).toBeNull();
  });

  it('reads frontmatter language tags', () => {
    expect(languageTag('pt_BR')).toBe('pt-BR');
    expect(languageTag('English please')).toBeNull();
    expect(languageTag(5)).toBeNull();
  });

  it('chooses a voice only when the phone speaks another language', () => {
    const voices = [
      { identifier: 'en', language: 'en-US', quality: 'Default' },
      { identifier: 'pt-pt', language: 'pt-PT', quality: 'Enhanced' },
      { identifier: 'pt-br', language: 'pt-BR', quality: 'Default' },
    ];
    expect(chooseVoice('en', 'en-GB', voices)).toBeNull();
    expect(chooseVoice('pt-BR', 'en-US', voices)?.identifier).toBe('pt-br');
    expect(chooseVoice('pt', 'en-US', voices)?.identifier).toBe('pt-pt');
    expect(chooseVoice('ja', 'en-US', voices)).toBeNull();
  });
});

describe('inline tags', () => {
  it('finds tags in text, not in code, links, colours or issue numbers', () => {
    expect(inlineTags('#caching and #area/topic, (#one) but C# page#two #12 #fff #0b6f86')).toEqual(['caching', 'area/topic', 'one']);
    expect(inlineTags('`#code` [[Note#Heading]] [x](a.md#frag) <a href="#x">')).toEqual([]);
    expect(inlineTags('#缓存 #café-au-lait- #2024plan')).toEqual(['缓存', 'café-au-lait', '2024plan']);
  });

  it('joins them to the frontmatter’s, once each', () => {
    const meta = extractMeta('---\ntags: [Redis]\n---\n# Title\n\nAbout #redis and #caching.\n\n```sh\n#comment\n```\n', 'a.md');
    expect(meta.tags).toEqual(['Redis', 'caching']);
  });

  it('counts a nested tag under its parent', () => {
    expect(hasTag(['area/topic'], 'area')).toBe(true);
    expect(hasTag(['areas'], 'area')).toBe(false);
  });
});

describe('checklists', () => {
  const doc = '# List\n\n- [ ] Milk\n- [x] Eggs\n  1. [ ] Nested\n> - [ ] Quoted\n\n```\n- [ ] in code\n```\n';

  it('changes one box and nothing else', () => {
    expect(setTask(doc, 3, true)).toBe(doc.replace('- [ ] Milk', '- [x] Milk'));
    expect(setTask(doc, 4, false)).toBe(doc.replace('[x] Eggs', '[ ] Eggs'));
    expect(setTask(doc, 5, true)).toBe(doc.replace('[ ] Nested', '[x] Nested'));
    expect(setTask(doc, 6, true)).toBe(doc.replace('[ ] Quoted', '[x] Quoted'));
    expect(setTask('- [ ] a\r\n- [ ] b\r\n', 2, true)).toBe('- [ ] a\r\n- [x] b\r\n');
  });

  it('refuses a line that has no box', () => {
    expect(setTask(doc, 1, true)).toBeNull();
    expect(setTask(doc, 99, true)).toBeNull();
    expect(setTask('[ ] not a list', 1, true)).toBeNull();
  });

  it('carries ticks over to a newer version of an imported document', () => {
    const imported = hashText(doc);
    let record = recordTick(undefined, doc, 3, true, imported);
    let text = setTask(doc, 3, true)!;
    record = recordTick(record, text, 4, false, imported);
    text = setTask(text, 4, false)!;
    expect(onlyTicked(text, record)).toBe(true);

    const newer = '# List, revised\n\nNew introduction.\n\n- [x] Eggs\n- [ ] Bread\n- [ ] Milk\n';
    const merged = applyTicks(newer, record!);
    expect(merged.text).toBe('# List, revised\n\nNew introduction.\n\n- [ ] Eggs\n- [ ] Bread\n- [x] Milk\n');
    expect(onlyTicked(merged.text, merged.record)).toBe(true);
  });

  it('forgets a tick that was taken back, and gives up when the words changed too', () => {
    const imported = hashText(doc);
    const record = recordTick(undefined, doc, 3, true, imported)!;
    const ticked = setTask(doc, 3, true)!;
    expect(recordTick(record, ticked, 3, false, imported)!.ticks).toEqual({});
    const edited = `${ticked}\nMy own line.\n`;
    expect(onlyTicked(edited, record)).toBe(false);
    expect(recordTick(record, edited, 4, false, imported)).toBeUndefined();
  });
});

describe('drafts and backups', () => {
  it('offers a draft back only when it says something new', () => {
    const draft = { path: 'a.md', text: 'new', base: hashText('old'), updatedAt: 1 };
    expect(draftOffer(null, 'old', hashText('old'))).toBe('none');
    expect(draftOffer(draft, 'new', hashText('new'))).toBe('none');
    expect(draftOffer(draft, 'old', hashText('old'))).toBe('restore');
    expect(draftOffer(draft, 'other', hashText('other'))).toBe('conflict');
  });

  it('says how long ago', () => {
    const now = 1000 * DAY;
    const ago = (ms: number) => timeAgo(now - ms, now);
    expect([10_000, 60_000, 3 * 3_600_000, DAY, 5 * DAY, 21 * DAY, 90 * DAY, 800 * DAY].map(ago)).toEqual([
      'just now',
      '1 minute ago',
      '3 hours ago',
      'yesterday',
      '5 days ago',
      '3 weeks ago',
      '2 months ago',
      '2 years ago',
    ]);
  });

  it('reminds about backups when it is time, and not before', () => {
    const now = 1000 * DAY;
    const state = (over: Partial<typeof NO_BACKUPS>) => ({ ...NO_BACKUPS, ...over });
    expect(backupReminder(NO_BACKUPS, 30, 5, now)).toBeNull();
    expect(backupReminder(state({ since: now - 2 * DAY }), 30, 5, now)).toBeNull();
    expect(backupReminder(state({ since: now - 8 * DAY }), 30, 5, now)).toMatch(/never been backed up/);
    expect(backupReminder(state({ since: now - 8 * DAY }), 0, 5, now)).toBeNull();
    expect(backupReminder(state({ since: now - 8 * DAY }), 30, 0, now)).toBeNull();
    expect(backupReminder(state({ last: now - 20 * DAY }), 30, 5, now)).toBeNull();
    expect(backupReminder(state({ last: now - 35 * DAY }), 30, 5, now)).toBe('Your last backup was 5 weeks ago.');
    expect(backupReminder(state({ last: now - 35 * DAY, snoozedUntil: now + 1 }), 30, 5, now)).toBeNull();
  });
});
