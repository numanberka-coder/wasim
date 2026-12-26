import { describe, expect, it, vi } from 'vitest';
import {
  CHARACTER_BEHAVIOR_LIMITS, DEFAULT_CHARACTER_BEHAVIOR, isValidCharacterBehavior,
  normalizeCharacterBehaviors, normalizeGeneratedTiming,
} from '../js/features/character-behavior-schema.js';
import { generateCharacterTimings } from '../js/features/character-behaviors.js';
import { parseScriptDetailed } from '../js/features/script-parser.js';

const profile = (overrides = {}) => ({ ...DEFAULT_CHARACTER_BEHAVIOR, ...overrides });
const noPause = (overrides = {}) => profile({ pauseChance: 0, ...overrides });
const fixed = (overrides = {}) => noPause({ readDelayMs: 400, replyMinMs: 200, replyMaxMs: 200, ...overrides });
const scene = (lines, extra = {}) => ({ text: lines.join('\n'), ids: lines.map((_, i) => 'id-' + i), ...extra });

describe('character behavior persistence schema', () => {
  it('is optional for legacy projects and normalizes by exact name without mutating input', () => {
    expect(normalizeCharacterBehaviors()).toEqual({ revision: 0, profiles: {} });
    expect(normalizeCharacterBehaviors({ revision: -1, profiles: [] })).toEqual({ revision: 0, profiles: {} });
    const input = { revision: 12, profiles: { 'Özge': fixed(), 'özge': profile(), 'Bir İsım': profile() } };
    const value = normalizeCharacterBehaviors(input);
    expect(value).toEqual(input);
    expect(value).not.toBe(input);
    expect(value.profiles['Özge']).not.toBe(input.profiles['Özge']);
    expect(normalizeCharacterBehaviors({ revision: Number.MAX_SAFE_INTEGER + 1 }).revision).toBe(0);
    expect(normalizeCharacterBehaviors({ revision: Number.MAX_SAFE_INTEGER }).revision).toBe(Number.MAX_SAFE_INTEGER);
    expect(normalizeCharacterBehaviors({ revision: '2' }).revision).toBe(0);
  });

  it('accepts exact integer limits and rejects missing, invalid and extra fields', () => {
    expect(isValidCharacterBehavior(DEFAULT_CHARACTER_BEHAVIOR)).toBe(true);
    const mins = Object.fromEntries(Object.entries(CHARACTER_BEHAVIOR_LIMITS).map(([key, range]) => [key, range.min]));
    const maxs = Object.fromEntries(Object.entries(CHARACTER_BEHAVIOR_LIMITS).map(([key, range]) => [key, range.max]));
    expect(isValidCharacterBehavior(mins)).toBe(true);
    expect(isValidCharacterBehavior(maxs)).toBe(true);
    for (const key of Object.keys(CHARACTER_BEHAVIOR_LIMITS)) {
      for (const value of [NaN, Infinity, '1', 1.5, CHARACTER_BEHAVIOR_LIMITS[key].min - 1, CHARACTER_BEHAVIOR_LIMITS[key].max + 1]) {
        expect(isValidCharacterBehavior(profile({ [key]: value }))).toBe(false);
      }
    }
    expect(isValidCharacterBehavior(profile({ replyMinMs: 900, replyMaxMs: 200 }))).toBe(false);
    expect(isValidCharacterBehavior({ typingCps: 20 })).toBe(false);
    expect(isValidCharacterBehavior(profile({ enabled: true }))).toBe(false);
    expect(isValidCharacterBehavior(Object.create(DEFAULT_CHARACTER_BEHAVIOR))).toBe(false);
    expect(normalizeCharacterBehaviors({ profiles: { Ali: profile(), Bora: { typingCps: 2 } } }).profiles)
      .toEqual({ Ali: profile() });
  });

  it('rejects prototype and malformed names and inherited configuration', () => {
    const configured = JSON.parse(JSON.stringify({
      profiles: {
        ['__proto__']: profile(), constructor: profile(), prototype: profile(), toString: profile(),
        ' Ali ': profile(), '': profile(), 'Bo\nra': profile(), 'Al\u202ei': profile(), Ali: profile(),
      },
    }));
    expect(normalizeCharacterBehaviors(configured).profiles).toEqual({ Ali: profile() });
    expect(normalizeCharacterBehaviors(Object.create(configured))).toEqual({ revision: 0, profiles: {} });
    expect(normalizeCharacterBehaviors({ profiles: Object.create(configured.profiles) }).profiles).toEqual({});
    expect(Object.hasOwn(Object.prototype, 'typingCps')).toBe(false);
  });

  it('normalizes generated timings and drops incomplete or out-of-bounds pauses', () => {
    const valid = { gapBeforeMs: 200, durationMs: 1800, pauseStartMs: 300, pauseDurationMs: 600 };
    expect(normalizeGeneratedTiming(valid)).toEqual(valid);
    expect(normalizeGeneratedTiming(valid)).not.toBe(valid);
    expect(normalizeGeneratedTiming({ gapBeforeMs: 0 })).toEqual({ gapBeforeMs: 0 });
    expect(normalizeGeneratedTiming({ durationMs: 3600000 })).toEqual({ durationMs: 3600000 });
    expect(normalizeGeneratedTiming({ durationMs: 1800, pauseStartMs: 300 })).toEqual({ durationMs: 1800 });
    expect(normalizeGeneratedTiming({ durationMs: 1800, pauseStartMs: 1200, pauseDurationMs: 600 })).toEqual({ durationMs: 1800 });
    expect(normalizeGeneratedTiming({ ...valid, pauseStartMs: 0 })).toEqual({ gapBeforeMs: 200, durationMs: 1800 });
    expect(normalizeGeneratedTiming({ ...valid, pauseDurationMs: -1 })).toEqual({ gapBeforeMs: 200, durationMs: 1800 });
    expect(normalizeGeneratedTiming({ gapBeforeMs: -1, durationMs: 3600001 })).toBeUndefined();
    expect(normalizeGeneratedTiming({ gapBeforeMs: '400', durationMs: 1.5 })).toBeUndefined();
    expect(normalizeGeneratedTiming({ pauseStartMs: 300, pauseDurationMs: 600 })).toBeUndefined();
    expect(normalizeGeneratedTiming(Object.create(valid))).toBeUndefined();
    expect(normalizeGeneratedTiming(null)).toBeUndefined();
  });
});

describe('explicit character timing generation', () => {
  it('generates different typing durations for the same text without altering clocks or identity', () => {
    const scenario = scene(['Ali: Aynı mesaj', 'Bora: Aynı mesaj'], { times: { 'id-0': '22:13' } });
    const original = structuredClone(scenario);
    const profiles = { Ali: fixed({ typingCps: 5 }), Bora: fixed({ typingCps: 20 }) };
    const result = generateCharacterTimings({ scenario, profiles, revision: 0 });
    expect(result).toEqual({
      timings: {
        'id-0': { generated: { gapBeforeMs: 600, durationMs: 2000 } },
        'id-1': { generated: { gapBeforeMs: 600, durationMs: 500 } },
      }, generatedCount: 2, pausedCount: 0,
    });
    expect(scenario).toEqual(original);
    expect(parseScriptDetailed(scenario.text, scenario.ids, scenario.times).events[0]).toMatchObject({
      scriptLineId: 'id-0', time: '22:13',
    });
  });

  it('is deterministic per stable identity and revision, independent of Math.random and row position', () => {
    const lines = ['Ali: Uzun bir test mesajı', 'Ali: Bir mesaj daha', 'Ali: Üçüncü'];
    const scenario = scene(lines);
    const profiles = { Ali: profile({ replyMinMs: 0, replyMaxMs: 30000, pauseChance: 50 }) };
    const params = { profiles, revision: 8 };
    const mock = vi.spyOn(Math, 'random').mockReturnValue(0.9);
    try {
      const a = generateCharacterTimings({ scenario, ...params });
      expect(generateCharacterTimings({ scenario, ...params })).toEqual(a);
      expect(generateCharacterTimings({ scenario, ...params, revision: 9 }).timings).not.toEqual(a.timings);
      const reordered = { text: ['@system Yeni', lines[2], lines[0], lines[1]].join('\n'), ids: ['new','id-2','id-0','id-1'] };
      expect(generateCharacterTimings({ scenario: reordered, ...params }).timings).toEqual(a.timings);
      expect(mock).not.toHaveBeenCalled();
    } finally {
      mock.mockRestore();
    }
  });

  it('puts a deterministic pause inside long remote messages only, including it in total duration', () => {
    const long = 'Uzun bir yazı yazıyorum';
    const scenario = scene(['Ali: ' + long, 'Ali: x', 'BEN: ' + long, 'Bora: ' + long],
      { timings: { 'id-3': { durationMs: 1500 } } });
    const alwaysPause = profile({ typingCps: 4, pauseChance: 100, pauseMs: 600 });
    const profiles = { Ali: alwaysPause, BEN: alwaysPause, Bora: alwaysPause };
    const { timings, generatedCount, pausedCount } = generateCharacterTimings({ scenario, profiles, revision: 3, selfName: 'Ben' });
    expect(generatedCount).toBe(4);
    expect(pausedCount).toBe(1);
    const activeMs = Math.round([...long].length * 1000 / 4);
    const first = timings['id-0'].generated;
    expect(first.durationMs).toBe(activeMs + 600);
    expect(first.pauseDurationMs).toBe(600);
    expect(first.pauseStartMs).toBeGreaterThanOrEqual(300);
    expect(first.pauseStartMs + first.pauseDurationMs).toBeLessThanOrEqual(first.durationMs - 300);
    expect(timings['id-1'].generated.pauseDurationMs).toBeUndefined();
    expect(timings['id-2'].generated.pauseDurationMs).toBeUndefined();
    expect(timings['id-2'].generated.durationMs).toBe(activeMs);
    expect(timings['id-3'].durationMs).toBe(1500);
    expect(timings['id-3'].generated.pauseDurationMs).toBe(600);
  });

  it('respects membership, exact-name profiles and commands; replaces stale generation only', () => {
    const old = { gapBeforeMs: 100, durationMs: 200 };
    const scenario = scene([
      'Ali: İlk', '@leave Ali', 'Ali: Ayrıldı', '@wait 1000', '@typing Ali 800', '@add Ali',
      'Ali: Geri döndü', 'ali: Başka kişi', 'Bora: Yeni',
    ], { timings: {
      'id-0': { gapBeforeMs: 12, durationMs: 50, generated: old },
      'id-2': { generated: old },
      'id-3': { gapBeforeMs: 23, generated: old },
      'id-4': { durationMs: 800, generated: old },
      'id-7': { generated: old },
      'id-8': { generated: old },
      orphan: { durationMs: 99, generated: old },
    } });
    const original = structuredClone(scenario);
    const result = generateCharacterTimings({ scenario, profiles: { Ali: fixed() } });
    expect(result.generatedCount).toBe(2);
    expect(result.pausedCount).toBe(0);
    expect(result.timings).toEqual({
      'id-0': { gapBeforeMs: 12, durationMs: 50, generated: { gapBeforeMs: 600, durationMs: 250 } },
      'id-3': { gapBeforeMs: 23 },
      'id-4': { durationMs: 800 },
      'id-6': { generated: { gapBeforeMs: 600, durationMs: 833 } },
    });
    expect(scenario).toEqual(original);
    expect(generateCharacterTimings({ scenario }).timings).toEqual({
      'id-0': { gapBeforeMs: 12, durationMs: 50 }, 'id-3': { gapBeforeMs: 23 }, 'id-4': { durationMs: 800 },
    });
  });

  it('handles absent identities, invalid profiles, duplicate IDs and prototype-like line IDs safely', () => {
    expect(generateCharacterTimings({ scenario: 'Ali: hi', profiles: { Ali: fixed() } })).toEqual({
      timings: {}, generatedCount: 0, pausedCount: 0,
    });
    const scenario = scene(['Ali: Hi', 'Ali: Same ID', 'constructor: hello'], {
      ids: ['__proto__', '__proto__', 'id3'],
      timings: JSON.parse('{"__proto__":{"durationMs":50}}'),
    });
    const result = generateCharacterTimings({
      scenario, profiles: { Ali: fixed(), constructor: fixed(), Bora: { typingCps: '10' } },
    });
    expect(result.generatedCount).toBe(1);
    expect(Object.hasOwn(result.timings, '__proto__')).toBe(true);
    expect(result.timings.__proto__).toEqual({ durationMs: 50, generated: { gapBeforeMs: 600, durationMs: 167 } });
    expect(Object.getPrototypeOf(result.timings)).toBe(Object.prototype);
    expect(Object.hasOwn(result.timings, 'id3')).toBe(false);
    expect(Object.hasOwn(Object.prototype, 'generated')).toBe(false);
  });
});
