import { describe, expect, it } from 'vitest';
import { decide } from './watch-decide.mjs';

const LIVE = '2026-12-10T21:11:43Z';
const feed = (compId, iso) => ({ compId, lastModified: iso ? new Date(iso).toUTCString() : null });
const run = (id, createdAt, status = 'completed', conclusion = 'success') => ({ id, createdAt, status, conclusion });

describe('decide', () => {
  it('does nothing when no feed changed after the live build', () => {
    const r = decide({ liveAt: LIVE, feeds: [feed(47, '2026-12-09T17:40:15Z'), feed(87, '2026-12-10T21:00:00Z')], runs: [] });
    expect(r.build).toBe(false);
    expect(r.changed).toEqual([]);
  });

  it('builds when a feed changed after the live build and no run covers it', () => {
    const r = decide({
      liveAt: LIVE,
      feeds: [feed(47, '2026-12-09T17:40:15Z'), feed(54, '2026-12-11T21:25:33Z'), feed(53, '2026-12-11T21:35:32Z')],
      runs: [run(1, LIVE)],
    });
    expect(r.build).toBe(true);
    expect(r.changed.map((f) => f.compId)).toEqual([53, 54]); // newest first
  });

  it('waits for a queued or running build that started after the newest change', () => {
    const feeds = [feed(54, '2026-12-11T21:25:33Z')];
    expect(decide({ liveAt: LIVE, feeds, runs: [run(2, '2026-12-11T21:30:00Z', 'in_progress', null)] }).build).toBe(false);
    expect(decide({ liveAt: LIVE, feeds, runs: [run(3, '2026-12-11T21:30:00Z', 'queued', null)] }).build).toBe(false);
  });

  it('starts nothing while any build is queued or running, even if FotMob changed since it started', () => {
    const feeds = [feed(54, '2026-12-11T21:25:33Z'), feed(53, '2026-12-11T21:35:32Z')];
    for (const status of ['in_progress', 'queued', 'waiting', 'pending']) {
      const r = decide({ liveAt: LIVE, feeds, runs: [run(2, '2026-12-11T21:30:00Z', status, null)] });
      expect(r.build).toBe(false);
      expect(r.reason).toMatch(/run 2 is/);
    }
  });

  it('builds again once the running build has finished and FotMob changed after it started', () => {
    const r = decide({
      liveAt: LIVE,
      feeds: [feed(54, '2026-12-11T21:25:33Z'), feed(53, '2026-12-11T21:35:32Z')],
      runs: [run(2, '2026-12-11T21:30:00Z')],
    });
    expect(r.build).toBe(true);
  });

  it('does not retry a failed build until FotMob changes again', () => {
    const failed = run(4, '2026-12-11T21:40:00Z', 'completed', 'failure');
    expect(decide({ liveAt: LIVE, feeds: [feed(53, '2026-12-11T21:35:32Z')], runs: [failed] }).build).toBe(false);
    expect(decide({ liveAt: LIVE, feeds: [feed(53, '2026-12-11T22:10:00Z')], runs: [failed] }).build).toBe(true);
  });

  it('ignores cancelled runs and feeds without Last-Modified', () => {
    const r = decide({
      liveAt: LIVE,
      feeds: [feed(42, null), feed(53, '2026-12-11T21:35:32Z')],
      runs: [run(5, '2026-12-11T21:40:00Z', 'completed', 'cancelled')],
    });
    expect(r.build).toBe(true);
    expect(r.changed.map((f) => f.compId)).toEqual([53]);
  });

  it('rejects a live build time that is not a date', () => {
    expect(() => decide({ liveAt: undefined, feeds: [], runs: [] })).toThrow(/not a date/);
  });
});
