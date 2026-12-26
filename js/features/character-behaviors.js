import { EventType, parseScriptDetailed } from './script-parser.js';
import { normalizeLineTimings } from './script-identity.js';
import { MAX_GENERATED_TIMING_MS, normalizeCharacterBehaviors, normalizeGeneratedTiming } from './character-behavior-schema.js';

const isSelfSpeaker = (who, selfName) => String(who).toLowerCase() === String(selfName).toLowerCase();
const randomInt = (unit, min, max) => min + Math.floor(unit * (max - min + 1));

// A separate stable roll for each stochastic field. Editing a different row
// or profile won't perturb other randomized decisions in the same revision.
function roll(id, revision, purpose) {
  const key = JSON.stringify([id, revision, purpose]);
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
  hash = (hash + 0x6D2B79F5) | 0;
  let x = Math.imul(hash ^ hash >>> 15, hash | 1);
  x ^= x + Math.imul(x ^ x >>> 7, x | 61);
  return ((x ^ x >>> 14) >>> 0) / 4294967296;
}

function messageTiming(event, profile, revision, selfName) {
  const id = event.scriptLineId;
  const seedText = event.text || (event.kind ? '[' + event.kind + ']' : '');
  let count = 0;
  for (const char of String(seedText)) count++;
  const activeMs = Math.min(MAX_GENERATED_TIMING_MS, Math.max(120, Math.round(count * 1000 / profile.typingCps)));
  const gapBeforeMs = profile.readDelayMs + randomInt(roll(id, revision, 'reply'), profile.replyMinMs, profile.replyMaxMs);
  const result = { gapBeforeMs, durationMs: activeMs };
  // Keep enough uninterrupted typing on both sides so a pause is perceptible.
  // Our own messages never show typing; adding an invisible pause is pointless.
  if (!isSelfSpeaker(event.who, selfName) && activeMs >= 600
      && activeMs + profile.pauseMs <= MAX_GENERATED_TIMING_MS
      && roll(id, revision, 'pause') * 100 < profile.pauseChance) {
    result.pauseStartMs = randomInt(roll(id, revision, 'pause-start'), 300, activeMs - 300);
    result.pauseDurationMs = profile.pauseMs;
    result.durationMs += profile.pauseMs;
  }
  return normalizeGeneratedTiming(result);
}

/**
 * Explicitly generate and persist a separate timing layer for configured
 * characters. This operation never rewrites script text, IDs, wall clocks or
 * manual timing values. Membership is primed from the whole scene as in the
 * timeline; @leave suppresses generation until @add.
 */
export function generateCharacterTimings({ scenario, profiles, revision, selfName = 'Ben' } = {}) {
  const config = normalizeCharacterBehaviors({ profiles, revision });
  const ids = Array.isArray(scenario?.ids) ? scenario.ids : [];
  const knownIds = new Set(ids.filter(id => typeof id === 'string' && id.length > 0));
  const text = typeof scenario === 'string' ? scenario : String(scenario?.text || '');
  const parsed = parseScriptDetailed(text, ids, scenario?.times);
  const timings = normalizeLineTimings(ids, scenario?.timings);
  const members = new Set(parsed.events.flatMap(event => event.who && !isSelfSpeaker(event.who, selfName) ? [event.who] : []));

  // Explicit regeneration also removes stale data for unconfigured/departed
  // characters or rows that have ceased to be messages.
  for (const id of Object.keys(timings)) {
    delete timings[id].generated;
    if (!Object.keys(timings[id]).length) delete timings[id];
  }

  let generatedCount = 0, pausedCount = 0;
  const seen = new Set();
  for (const event of parsed.events) {
    const { scriptLineId: id, type, who } = event;
    if (type === EventType.MESSAGE && knownIds.has(id) && !seen.has(id)
        && (isSelfSpeaker(who, selfName) || members.has(who)) && Object.hasOwn(config.profiles, who)) {
      const generated = messageTiming(event, config.profiles[who], config.revision, selfName);
      const manual = Object.hasOwn(timings, id) ? timings[id] : {};
      Object.defineProperty(timings, id, {
        value: { ...manual, generated },
        enumerable: true,
        configurable: true,
        writable: true,
      });
      generatedCount++;
      if (generated.pauseDurationMs !== undefined && !Object.hasOwn(manual, 'durationMs')) pausedCount++;
    }
    if (id) seen.add(id);
    if (who && type === EventType.ADD) members.add(who);
    else if (who && type === EventType.LEAVE) members.delete(who);
  }
  return { timings, generatedCount, pausedCount };
}
