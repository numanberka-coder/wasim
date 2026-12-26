// Persisted per-character settings are optional; no configured names is the
// legacy behavior. Keep this module independent of the parser and state.
export const DEFAULT_CHARACTER_BEHAVIOR = Object.freeze({
  readDelayMs: 400,
  typingCps: 12,
  replyMinMs: 200,
  replyMaxMs: 800,
  pauseChance: 20,
  pauseMs: 600,
});

export const CHARACTER_BEHAVIOR_LIMITS = Object.freeze(Object.fromEntries([
  ['readDelayMs', 0, 30000],
  ['typingCps', 1, 40],
  ['replyMinMs', 0, 30000],
  ['replyMaxMs', 0, 30000],
  ['pauseChance', 0, 100],
  ['pauseMs', 200, 10000],
].map(([key, min, max]) => [key, Object.freeze({ min, max })])));

const fields = Object.keys(CHARACTER_BEHAVIOR_LIMITS);
const reservedNames = new Set([...Object.getOwnPropertyNames(Object.prototype), 'prototype']);
const isRecord = value => value !== null && typeof value === 'object'
  && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
const validInteger = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;

export function isValidCharacterBehavior(profile) {
  return isRecord(profile)
    && Object.keys(profile).length === fields.length
    && fields.every(key => Object.hasOwn(profile, key)
      && validInteger(profile[key], CHARACTER_BEHAVIOR_LIMITS[key].min, CHARACTER_BEHAVIOR_LIMITS[key].max))
    && profile.replyMinMs <= profile.replyMaxMs;
}

// Names are case-sensitive, just like membership. Never accept prototype keys
// or invisible control characters as profile names.
export function isBehaviorPersonName(name) {
  return typeof name === 'string' && name.length > 0 && name === name.trim()
    && !/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/.test(name)
    && !reservedNames.has(name);
}

export function normalizeCharacterBehaviors(value) {
  const result = { revision: 0, profiles: {} };
  if (!isRecord(value)) return result;
  if (Object.hasOwn(value, 'revision') && validInteger(value.revision, 0, Number.MAX_SAFE_INTEGER)) {
    result.revision = value.revision;
  }
  if (!Object.hasOwn(value, 'profiles') || !isRecord(value.profiles)) return result;
  for (const name of Object.keys(value.profiles)) {
    const profile = value.profiles[name];
    if (!isBehaviorPersonName(name) || !isValidCharacterBehavior(profile)) continue;
    Object.defineProperty(result.profiles, name, {
      value: Object.fromEntries(fields.map(key => [key, profile[key]])),
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return result;
}

// An optional generated layer is deliberately separate from the manual gap
// and duration. Malformed pause intervals are dropped as a pair.
export const MAX_GENERATED_TIMING_MS = 3600000;

export function normalizeGeneratedTiming(value) {
  if (!isRecord(value)) return undefined;
  const normalized = {};
  for (const key of ['gapBeforeMs', 'durationMs']) {
    if (Object.hasOwn(value, key) && validInteger(value[key], 0, MAX_GENERATED_TIMING_MS)) {
      normalized[key] = value[key];
    }
  }
  if (Object.hasOwn(value, 'pauseStartMs') && Object.hasOwn(value, 'pauseDurationMs')
      && validInteger(value.pauseStartMs, 1, MAX_GENERATED_TIMING_MS)
      && validInteger(value.pauseDurationMs, 1, MAX_GENERATED_TIMING_MS)
      && value.pauseStartMs + value.pauseDurationMs < normalized.durationMs) {
    normalized.pauseStartMs = value.pauseStartMs;
    normalized.pauseDurationMs = value.pauseDurationMs;
  }
  return Object.keys(normalized).length ? normalized : undefined;
}
