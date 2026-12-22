import { beforeEach, describe, expect, it } from 'vitest';
import { StateManager, state } from '../js/state.js';
import { clearHistory, getHistoryStatus, redoLast, undoLast } from '../js/features/history.js';
import { createSceneTimeline, timelineFrameAt } from '../js/features/timeline.js';
import { updateTimelineEvent } from '../js/features/timeline-edit.js';
import { deleteScenarioMessage, editScenarioMessage } from '../js/features/scenario-edit.js';
import { normalizeLineTimings } from '../js/features/script-identity.js';

const makeScene = (text, ids) => {
  state.setScenario(text, ids, true);
  return createSceneTimeline();
};
const update = params => {
  expect(updateTimelineEvent(params)).toMatchObject({ ok: true, changed: true });
  return createSceneTimeline();
};
const undo = () => undoLast({ silent: true });
const redo = () => redoLast({ silent: true });
const target = '@msg/a';

describe('Faz 70: persistent timeline editing', () => {
  beforeEach(() => {
    state.reset();
    clearHistory();
    state.set('selfName', 'Me', true);
    state.set('player.speed', 650, true);
    state.set('player.jitter', 300, true);
  });

  it('changes an authored silence from 1 to 3 seconds, shifts all subsequent events by exactly 2 seconds and undoes/redoes once', () => {
    const original = makeScene('Me: Soru\n@wait 1000\nNietzsche > ' + target + ': Yanıt\n@reaction Nietzsche 👍 ' + target + '\n@read', ['a', 'wait', 'b', 'r', 'read']);
    const priorScenario = state.getScenario();
    const edited = update({ id: 'wait', durationMs: 3000 });
    const afterScenario = state.getScenario();
    expect(afterScenario.ids).toEqual(priorScenario.ids);
    expect(afterScenario.text).toContain('@wait 3000');
    expect(edited.entries[1].startMs).toBe(original.entries[1].startMs);
    expect(edited.entries[1].durationMs).toBe(3000);
    for (let i = 2; i < original.entries.length; i++) {
      expect(edited.entries[i].startMs - original.entries[i].startMs).toBe(2000);
      expect(edited.entries[i].endMs - original.entries[i].endMs).toBe(2000);
    }
    expect(edited.entries[2].event.replyTo).toBe(target);
    expect(edited.entries[3].event.target).toBe(target);
    expect(undo()).toBe(true);
    expect(createSceneTimeline()).toEqual(original);
    expect(state.getScenario()).toEqual(priorScenario);
    expect(getHistoryStatus()).toEqual({ canUndo: false, canRedo: true });
    expect(redo()).toBe(true);
    expect(createSceneTimeline()).toEqual(edited);
    expect(state.getScenario()).toEqual(afterScenario);
  });

  it('pins a manual gap and message duration together, independent of changes in speed/jitter', () => {
    const original = makeScene('Ali: İlk\nBob: İkinci\nMe: Son', ['a', 'b', 'c']);
    const startMs = original.entries[0].endMs + 2133;
    const edited = update({ id: 'b', startMs, durationMs: 987 });
    expect(state.getScenario().timings).toEqual({ b: { gapBeforeMs: 2133, durationMs: 987 } });
    expect(edited.entries[1]).toMatchObject({ startMs, durationMs: 987, manualStart: true, manualDuration: true });
    expect(edited.entries[1].endMs).toBe(startMs + 987);
    expect(edited.entries[2].startMs - original.entries[2].startMs).toBe(edited.entries[1].endMs - original.entries[1].endMs);
    expect(edited.events.map(e => e.time)).toEqual(original.events.map(e => e.time));
    expect(undo()).toBe(true);
    expect(createSceneTimeline()).toEqual(original);
    expect(redo()).toBe(true);
    state.set('player.speed', 200, true);
    state.set('player.jitter', 0, true);
    const fast = createSceneTimeline();
    expect(fast.entries[1].startMs - fast.entries[0].endMs).toBe(2133);
    expect(fast.entries[1].durationMs).toBe(987);
    expect(fast.entries[2].startMs - fast.entries[1].endMs).toBe(200);
  });

  it('supports an initial silence, zero manual gaps, and zero-duration messages without overlapping events', () => {
    makeScene('Me: Önce\nAli: Sonra\n@read', ['a', 'b', 'c']);
    const initial = update({ id: 'a', startMs: 1500, durationMs: 0 });
    expect(initial.waits[0]).toMatchObject({ afterIndex: -1, startMs: 0, endMs: 1500, manual: true });
    expect(timelineFrameAt(initial, 1499).completedCount).toBe(0);
    expect(timelineFrameAt(initial, 1500).completedCount).toBe(1);
    const edited = update({ id: 'b', startMs: 1500, durationMs: 0 });
    expect(edited.entries[1]).toMatchObject({ startMs: 1500, endMs: 1500 });
    expect(timelineFrameAt(edited, 1500).completedCount).toBe(2);
    expect(timelineFrameAt(edited, 1500).typing).toBeNull();
  });

  it('keeps explicit typing commands authoritative, including quoted speakers', () => {
    const original = makeScene('@typing "A B" 900\nA B: Mesaj\n@typing Me 900', ['t', 'a', 'mine']);
    expect(original.entries[0]).toMatchObject({ minDurationMs: 120, canEditDuration: true, manualDuration: true });
    expect(original.entries[2].canEditDuration).toBe(false);
    const edited = update({ id: 't', durationMs: 1560 });
    expect(edited.entries[0]).toMatchObject({ durationMs: 1560, typing: 'A B' });
    expect(state.getScenario().text).toContain('@typing "A B" 1560');
    expect(state.getScenario().timings).toEqual({});
    state.set('player.speed', 150, true);
    expect(createSceneTimeline().entries[0].durationMs).toBe(1560);
  });

  it('rejects overlaps, invalid durations and a forward reaction target without creating history entries', () => {
    const scene = makeScene('Me: Soru\n@reaction Ali 👍 ' + target + '\n@reaction Ali 👍 @msg/b\nAli: Yanıt', ['a', 'r', 'forward', 'b']);
    const prior = scene.entries[0].endMs;
    for (const params of [
      { id: 'missing', startMs: 0 },
      { id: 'r', startMs: prior - 1 },
      { id: 'r', durationMs: 1 },
      { id: 'forward', startMs: scene.entries[2].startMs + 20 },
      { id: 'b', durationMs: 3600001 },
      { id: 'a', durationMs: 3.5 },
      { id: 'a', durationMs: Infinity },
      { id: 'a', startMs: null },
      { id: 'a', startMs: 3600001 },
    ]) {
      expect(updateTimelineEvent(params)).toMatchObject({ ok: false, error: expect.any(String) });
    }
    expect(createSceneTimeline()).toEqual(scene);
    expect(getHistoryStatus().canUndo).toBe(false);
    const edited = update({ id: 'r', startMs: prior });
    expect(edited.entries[1].startMs).toBe(prior);
    expect(edited.entries[1].event.target).toBe(target);
    expect(edited.entries[0].endMs).toBeLessThanOrEqual(edited.entries[1].startMs);
  });

  it('resolves legacy targets against the delivered prefix and refuses to retime reactions whose targets have not appeared', () => {
    const original = makeScene('Me: Önce\n@reaction Ali 👍 Önce\n@reaction Ali 👍 Sonra\nAli: Sonra', ['a', 'r', 'bad', 'b']);
    expect(updateTimelineEvent({ id: 'bad', startMs: original.entries[2].startMs + 10 }).ok).toBe(false);
    const edited = update({ id: 'r', startMs: original.entries[0].endMs });
    expect(edited.entries[1].event.target).toBe('Önce');
  });

  it('keeps manual timing on ordinary message edits, includes timing in delete/undo, and round-trips multiple conversations', () => {
    const original = makeScene('Me: Önce\nAli: Sonra', ['a', 'b']);
    update({ id: 'b', startMs: original.entries[0].endMs + 900, durationMs: 300, });
    expect(editScenarioMessage('b', { text: 'Düzenlendi', speaker: 'Ali', time: '09:15' })).toBe(true);
    const edited = state.getScenario();
    expect(edited.timings.b.durationMs).toBe(300);
    expect(deleteScenarioMessage('b')).toBe(true);
    expect(state.getScenario().timings).toEqual({});
    expect(undo()).toBe(true);
    expect(state.getScenario()).toEqual(edited);
    const other = state.addConversation({ title: 'Başka', script: 'Me: başka' });
    expect(state.getScenario().timings).toEqual({});
    const otherId = state.getScenario().ids[0];
    update({ id: otherId, durationMs: 45 });
    const otherScenario = state.getScenario();
    state.selectConversation('default');
    const copy = new StateManager();
    copy.import(JSON.parse(JSON.stringify(state.export())));
    expect(copy.getScenario()).toEqual(edited);
    copy.selectConversation(other.id);
    expect(copy.getScenario()).toEqual(otherScenario);
    copy.selectConversation('default');
    expect(copy.getScenario().timings.b.gapBeforeMs).toBe(900);
    expect(copy.getScenario().times.b).toBe('09:15');
  });

  it('normalizes timing metadata defensively and returns an independent scenario snapshot', () => {
    const metadata = JSON.parse('{"a":{"gapBeforeMs":0,"durationMs":300},"b":{"gapBeforeMs":-1,"durationMs":"200"},"__proto__":{"durationMs":3},"unused":{"durationMs":900}}');
    const clean = normalizeLineTimings(['a', 'b', '__proto__'], metadata);
    expect(Object.keys(clean)).toEqual(['a', '__proto__']);
    expect(clean.a).toEqual({ gapBeforeMs: 0, durationMs: 300 });
    expect(Object.hasOwn(clean, '__proto__')).toBe(true);
    expect(Object.getPrototypeOf(clean)).toBe(Object.prototype);
    makeScene('Ali: Mesaj', ['a']);
    update({ id: 'a', durationMs: 99 });
    const snapshot = state.getScenario();
    snapshot.timings.a.durationMs = 5;
    expect(state.getScenario().timings.a.durationMs).toBe(99);
  });
});
