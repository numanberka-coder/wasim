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

describe('phase 75 generated scene timing', () => {
  const generated = { gapBeforeMs: 250, durationMs: 1200, pauseStartMs: 400, pauseDurationMs: 300 };

  it('uses saved intervals with a deterministic internal typing pause, without changing the authored clock', () => {
    const scenario = {
      text: 'Ali: hello\nMe: hi', ids: ['a', 'b'],
      timings: { a: { generated }, b: { generated } },
    };
    const scene = plan('', { scenario });
    const first = scene.entries[0];
    expect(first).toMatchObject({
      startMs: 250, endMs: 1450, durationMs: 1200, typing: 'Ali',
      generatedStart: true, generatedDuration: true,
      manualStart: false, manualDuration: false,
      typingPause: { startMs: 650, endMs: 950 },
    });
    expect(scene.waits[0]).toMatchObject({ generated: true, durationMs: 250, manual: false });
    expect([249, 250, 649, 650, 949, 950, 1449, 1450].map(ms => timelineFrameAt(scene, ms).typing))
      .toEqual([null, 'Ali', 'Ali', null, null, 'Ali', 'Ali', null]);
    expect(timelineFrameAt(scene, 949).events).toEqual([]);
    expect(timelineFrameAt(scene, 1450).events.map(e => e.text)).toEqual(['hello']);
    expect(scene.entries[1]).toMatchObject({ durationMs: 1200, startMs: 1700, typing: null, typingPause: null });
    expect(scene.events.map(e => e.time)).toEqual(['23:59', '00:02']);
    expect(plan('', { scenario, speed: 2500, jitter: 0 })).toEqual(scene);
  });

  it('prefers independently authored gaps and durations, and ignores generated timing on explicit commands or departed speakers', () => {
    const ids = ['a', 'b', 'w', 't', 'leave', 'departed', 'add', 'back'];
    const scenario = {
      ids, text: 'Ali: one\nAli: two\n@wait 600\n@typing Ali 900\n@leave Ali\nAli: skipped\n@add Ali\nAli: back',
      timings: Object.fromEntries(ids.map(id => [id, { generated }])),
    };
    scenario.timings.a.gapBeforeMs = 0;
    scenario.timings.b.durationMs = 0;
    const scene = plan('', { scenario, speed: 500, jitter: 0 });
    expect(scene.entries[0]).toMatchObject({ startMs: 0, generatedStart: false, manualStart: true, generatedDuration: true, typingPause: { startMs: 400, endMs: 700 } });
    expect(scene.entries[1]).toMatchObject({ durationMs: 0, generatedStart: true, generatedDuration: false, manualDuration: true, typingPause: null });
    expect(scene.entries[2]).toMatchObject({ gapBeforeMs: 500, durationMs: 600, generatedStart: false, generatedDuration: false, typingPause: null });
    expect(scene.entries[3]).toMatchObject({ gapBeforeMs: 500, durationMs: 900, generatedStart: false, generatedDuration: false, typingPause: null, typing: 'Ali' });
    expect(scene.entries[5]).toMatchObject({ gapBeforeMs: 500, durationMs: 0, generatedStart: false, generatedDuration: false, typingPause: null, typing: null });
    expect(scene.entries[7]).toMatchObject({ gapBeforeMs: 250, durationMs: 1200, generatedDuration: true, typing: 'Ali' });
  });
});
