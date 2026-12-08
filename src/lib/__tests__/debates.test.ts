import { describe, expect, it } from 'vitest';
import { DEBATE_ENTRIES, pickDebateEntry, weekIndex, type DebateEntry } from '../debates';

const evergreen: DebateEntry[] = [
  { id: 'one', question: 'One?', a: 1, b: 2 },
  { id: 'two', question: 'Two?', a: 3, b: 4 },
  { id: 'three', question: 'Three?', a: 5, b: 6 },
];

describe("this week's debate", () => {
  it('changes week on a Monday and not before', () => {
    // 6 December 2026 is a Sunday, the 7th a Monday.
    const sunday = weekIndex(new Date('2026-12-06T23:00:00Z'));
    const monday = weekIndex(new Date('2026-12-07T00:30:00Z'));
    const nextSunday = weekIndex(new Date('2026-12-13T12:00:00Z'));
    expect(monday).toBe(sunday + 1);
    expect(nextSunday).toBe(monday);
  });

  it('takes the undated entries in turn, one a week', () => {
    const week = (iso: string) => pickDebateEntry(evergreen, new Date(iso))?.id;
    const first = week('2026-12-08T12:00:00Z');
    const second = week('2026-12-15T12:00:00Z');
    const third = week('2026-12-22T12:00:00Z');
    expect(new Set([first, second, third]).size).toBe(3);
    expect(week('2026-12-29T12:00:00Z')).toBe(first);
    expect(week('2026-12-10T12:00:00Z')).toBe(first);
  });

  it('lets a fixture lead while its dates are current', () => {
    const entries: DebateEntry[] = [
      ...evergreen,
      { id: 'derby', question: 'Derby?', a: 7, b: 8, fixture: 'The derby', from: '2026-12-10', to: '2026-12-13' },
    ];
    expect(pickDebateEntry(entries, new Date('2026-12-09T12:00:00Z'))?.id).not.toBe('derby');
    expect(pickDebateEntry(entries, new Date('2026-12-10T00:00:00Z'))?.id).toBe('derby');
    expect(pickDebateEntry(entries, new Date('2026-12-13T23:00:00Z'))?.id).toBe('derby');
    expect(pickDebateEntry(entries, new Date('2026-12-14T00:00:00Z'))?.id).not.toBe('derby');
  });

  it('skips entries the data cannot show', () => {
    const now = new Date('2026-12-08T12:00:00Z');
    const picked = pickDebateEntry(evergreen, now, (e) => e.id === 'two');
    expect(picked?.id).toBe('two');
    expect(pickDebateEntry(evergreen, now, () => false)).toBeNull();
  });

  it('ships a list with distinct ids and two different players each', () => {
    expect(DEBATE_ENTRIES.length).toBeGreaterThan(0);
    expect(new Set(DEBATE_ENTRIES.map((e) => e.id)).size).toBe(DEBATE_ENTRIES.length);
    for (const entry of DEBATE_ENTRIES) {
      expect(entry.a).not.toBe(entry.b);
      expect(entry.question.endsWith('?')).toBe(true);
      // Dates come in pairs, and a fixture needs dates to be shown.
      expect(Boolean(entry.from)).toBe(Boolean(entry.to));
      if (entry.fixture) expect(entry.from).toBeTruthy();
    }
  });
});
