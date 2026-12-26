import { beforeEach, describe, expect, it } from 'vitest';
import { StateManager, state } from '../js/state.js';
import { clearHistory, redoLast, undoLast, getHistoryStatus } from '../js/features/history.js';
import { interactive } from '../js/features/interactive-engine.js';
import { DEFAULT_CHARACTER_BEHAVIOR as defaults } from '../js/features/character-behavior-schema.js';
import { getCharacterBehaviorContext, prepareCharacterBehaviorPreview, applyCharacterBehaviorPreview } from '../js/features/character-behavior-transaction.js';
import { createSceneTimeline } from '../js/features/timeline.js';

const text = 'Me: Başla\n@wait 1500\nAli: Aynı uzun mesajı yazıyorum.\nBora: Aynı uzun mesajı yazıyorum.\n@typing Ali 650';
const ids = ['self', 'wait', 'ali', 'bora', 'typing'];
const profiles = {
  Ali: { ...defaults, typingCps: 4, pauseChance: 100, pauseMs: 700 },
  Bora: { ...defaults, typingCps: 24, pauseChance: 0 },
};

describe('Faz 75: persisted character behavior transaction', () => {
  beforeEach(() => {
    state.reset();
    state.set('selfName', 'Me', true);
    interactive.enabled = false;
    clearHistory();
    state.setScenario(text, ids, true, { ali: '23:21' }, null, { ali: { gapBeforeMs: 2100 } });
  });

  it('previews without mutation, saves one fixed timing layer, undoes/redoes without touching live messages or manual values', () => {
    const context = getCharacterBehaviorContext();
    expect(context.people).toEqual(['Me', 'Ali', 'Bora']);
    const original = state.getScenario(), baseline = createSceneTimeline();
    const messages = state.get('messages');
    const preview = prepareCharacterBehaviorPreview(profiles, context.signature);
    expect(state.getScenario()).toEqual(original);
    expect(state.getCharacterBehaviors()).toEqual({ profiles: {}, revision: 0 });
    expect(getHistoryStatus().canUndo).toBe(false);
    expect(preview.baseline).toEqual(baseline);
    expect(preview.generatedCount).toBe(2);
    expect(preview.pausedCount).toBe(1);
    expect(preview.proposed.entries[2].durationMs).toBeGreaterThan(preview.proposed.entries[3].durationMs);
    expect(preview.proposed.entries[1].durationMs).toBe(1500);
    expect(preview.proposed.entries[2].gapBeforeMs).toBe(2100);
    expect(preview.proposed.entries[4].durationMs).toBe(650);
    expect(applyCharacterBehaviorPreview(preview)).toBe(true);
    expect(state.get('messages')).toEqual(messages);
    const after = state.getScenario(), config = state.getCharacterBehaviors();
    expect(after).toMatchObject({ text, ids, times: original.times, timings: { ali: { gapBeforeMs: 2100, generated: { pauseDurationMs: 700 } } } });
    expect(createSceneTimeline()).toEqual(preview.proposed);
    expect(undoLast({ silent: true })).toBe(true);
    expect(state.getScenario()).toEqual(original);
    expect(state.getCharacterBehaviors()).toEqual({ profiles: {}, revision: 0 });
    expect(getHistoryStatus().canUndo).toBe(false);
    expect(redoLast({ silent: true })).toBe(true);
    expect(state.getScenario()).toEqual(after);
    expect(state.getCharacterBehaviors()).toEqual(config);
    expect(createSceneTimeline()).toEqual(preview.proposed);
  });

  it('round-trips current and old projects; different conversations retain separate profiles', () => {
    const originalId = state.get('conversations.activeId');
    applyCharacterBehaviorPreview(prepareCharacterBehaviorPreview(profiles));
    const first = state.getScenario();
    const other = state.addConversation({ title: 'Başka', script: 'Ali: Başka sohbet' }, true);
    expect(state.getCharacterBehaviors()).toEqual({ profiles: {}, revision: 0 });
    expect(state.getScenario().timings).toEqual({});
    applyCharacterBehaviorPreview(prepareCharacterBehaviorPreview({ Ali: { ...defaults, typingCps: 32 } }));
    const second = state.getScenario();
    const exported = JSON.parse(JSON.stringify(state.export()));
    const restored = new StateManager();
    restored.import(exported);
    expect(restored.get('conversations.activeId')).toBe(other.id);
    expect(restored.getScenario()).toEqual(second);
    expect(restored.getCharacterBehaviors().profiles.Ali.typingCps).toBe(32);
    restored.selectConversation(originalId, true);
    expect(restored.getScenario()).toEqual(first);
    expect(restored.getCharacterBehaviors().profiles).toEqual(profiles);
    const old = new StateManager();
    old.import({ player: { script: text } });
    expect(old.getCharacterBehaviors()).toEqual({ profiles: {}, revision: 0 });
    expect(old.getScenario().timings).toEqual({});
    expect(old.export().conversations.items[0]).not.toHaveProperty('characterBehaviors');
  });

  it('keeps fixed generated values across additions, reload and speed changes until a confirmed regeneration', () => {
    applyCharacterBehaviorPreview(prepareCharacterBehaviorPreview(profiles));
    const generated = state.getScenario().timings.ali.generated;
    const before = state.getScenario();
    state.setScenario(text + '\nAli: Yeni satır', [...ids, 'new'], true, before.times);
    state.set('player.speed', 200, true);
    expect(state.getScenario().timings.ali.generated).toEqual(generated);
    expect(state.getScenario().timings.new).toBeUndefined();
    const preview = prepareCharacterBehaviorPreview(profiles);
    expect(preview.generatedCount).toBe(3);
    expect(state.getScenario().timings.new).toBeUndefined();
    applyCharacterBehaviorPreview(preview);
    expect(state.getCharacterBehaviors().revision).toBe(2);
    expect(state.getScenario().timings.new.generated).toBeDefined();
    const reset = prepareCharacterBehaviorPreview({});
    expect(reset.generatedCount).toBe(0);
    applyCharacterBehaviorPreview(reset);
    expect(state.getScenario().timings).toEqual({ ali: { gapBeforeMs: 2100 } });
    expect(state.getCharacterBehaviors().profiles).toEqual({});
  });

  it('rejects stale previews and malformed profiles, and refuses to retime interactive playback', () => {
    const ctx = getCharacterBehaviorContext();
    expect(() => prepareCharacterBehaviorPreview({ Other: defaults }, ctx.signature)).toThrow();
    expect(() => prepareCharacterBehaviorPreview({ Ali: { ...defaults, typingCps: 0 } }, ctx.signature)).toThrow();
    const preview = prepareCharacterBehaviorPreview(profiles, ctx.signature);
    state.set('player.jitter', 8, true);
    expect(() => prepareCharacterBehaviorPreview(profiles, ctx.signature)).toThrow(/Sohbet değişti/);
    expect(() => applyCharacterBehaviorPreview(preview)).toThrow(/güncel değil/);
    expect(() => applyCharacterBehaviorPreview({})).toThrow();
    interactive.enabled = true;
    expect(() => prepareCharacterBehaviorPreview(profiles)).toThrow(/interaktif/);
    interactive.enabled = false;
    expect(state.getCharacterBehaviors().revision).toBe(0);
  });
});
