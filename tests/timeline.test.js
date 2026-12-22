import { describe, expect, it, vi } from 'vitest';
import { createSceneTimeline, timelineFrameAt } from '../js/features/timeline.js';
import { EventType, parseScriptDetailed, eventsToScript } from '../js/features/script-parser.js';

const plan = (text, overrides = {}) => createSceneTimeline({
  scenario: { text }, speed: 500, jitter: 250, selfName: 'Me',
  messageTimes: { auto: true, baseTime: '23:59', increment: 3 },
  ...overrides,
});

describe('deterministic timeline', () => {
  it('plans stable event durations and automatic gaps regardless of Math.random or wall time', () => {
    const source = '@typing Ali 1100\nMe: hi\n@read\nAli: hello\n@reaction Ali 👍 hello\n@leave Ali\n@system Done';
    vi.spyOn(Math, 'random').mockReturnValueOnce(0).mockReturnValue(0.99);
    const a = plan(source);
    const b = plan(source);
    expect(a).toEqual(b);
    expect(Math.random).not.toHaveBeenCalled();
    vi.restoreAllMocks();
    expect(a.entries[0]).toMatchObject({ index: 0, startMs: 0, endMs: 1100, durationMs: 1100, typing: 'Ali' });
    expect(a.waits[0].type).toBe('wait');
    expect(a.entries[1].startMs).toBe(a.waits[0].endMs);
    expect(a.entries[1].event.time).toBe('23:59');
    expect(a.entries[3].event.time).toBe('00:02');
    expect(a.durationMs).toBe(a.entries.at(-1).endMs);
  });

  it('preserves authored wait duration when adjusting speed, and does not reseed later events when editing the wait', () => {
    const lines = { text: 'Ali: First\n@wait 1000\nMe: Next\n@typing Ali 800\nAli: Last', ids: ['a','b','c','d','e'] };
    const a = plan('', { scenario: lines });
    const b = plan('', { scenario: { ...lines, text: lines.text.replace('1000', '3000') } });
    expect(a.entries[1].durationMs).toBe(1000);
    expect(b.entries[1].durationMs).toBe(3000);
    expect(b.entries[2].startMs - a.entries[2].startMs).toBe(2000);
    expect(b.entries[4].startMs - a.entries[4].startMs).toBe(2000);
    expect(b.durationMs - a.durationMs).toBe(2000);
    const fast = plan('', { scenario: lines, speed: 150, jitter: 30 });
    expect(fast.entries[1].durationMs).toBe(1000);
    expect(fast.entries[3].durationMs).toBe(800);
    expect(fast.entries[0].durationMs).toBe(a.entries[0].durationMs);
  });

  it('projects completed events at end boundaries, active typing, and members', () => {
    const t = plan('@leave Ali\nAli: skipped\n@add Ali\n@typing Ali 1200\nAli: delivered\n@leave Ali');
    expect(t.entries[1].durationMs).toBe(0);
    const typing = t.entries[3];
    const before = timelineFrameAt(t, typing.startMs - 1);
    expect(before.members).toContain('Ali');
    expect(before.typing).toBeNull();
    expect(timelineFrameAt(t, typing.startMs).typing).toBe('Ali');
    expect(timelineFrameAt(t, typing.endMs).typing).toBeNull();
    expect(timelineFrameAt(t, typing.endMs).completedCount).toBe(4);
    expect(t.entries[4].event.time).toBe('23:59');
    expect(timelineFrameAt(t, t.durationMs).members).not.toContain('Ali');
  });

  it('preserves explicit displayed timestamps, uses previous display clock for manual mode, and handles empty scenes', () => {
    const t = plan('', {
      scenario: { text: 'Me: A\nAli: B', ids: ['a', 'b'], times: { a: '13:03' } },
      messageTimes: { auto: false, baseTime: '08:00', increment: 2 },
    });
    expect(t.events.map(event => event.time)).toEqual(['13:03', '13:05']);
    const empty = plan('');
    expect(timelineFrameAt(empty, 8000)).toEqual({ events: [], typing: null, completedCount: 0, members: [], positionMs: 0 });
  });

  it('round-trips a validated authored wait and rejects invalid durations', () => {
    const parsed = parseScriptDetailed('@wait 1000\n@wait 0\n@wait -1\n@wait 1.25\n@wait 999999999\n@wait xyz\n@wait 1000 foo');
    expect(parsed.events).toEqual([{ type: EventType.WAIT, ms: 1000 }]);
    expect(parsed.summary.errors).toBe(6);
    expect(eventsToScript(parsed.events)).toBe('@wait 1000');
  });
});
