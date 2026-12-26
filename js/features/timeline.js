// Deterministic projection of the authored scene. Playback time (milliseconds)
// is deliberately independent from the displayed clock (HH:MM).
import { CONFIG } from '../config.js';
import { state } from '../state.js';
import { minutesToTime, timeToMinutes } from '../utils.js';
import { EventType, parseScriptDetailed } from './script-parser.js';
import { MAX_TIMING_MS, normalizeLineTimings } from './script-identity.js';

const finite = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const isSelfSpeaker = (who, selfName) => String(who).toLowerCase() === String(selfName).toLowerCase();

function seededRandom(text) {
  // FNV-1a seed over stable event identity; use Mulberry32 to spread values.
  // No per-play randomness or persistent global seed is needed.
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return () => {
    hash = (hash + 0x6D2B79F5) | 0;
    let x = Math.imul(hash ^ hash >>> 15, hash | 1);
    x ^= x + Math.imul(x ^ x >>> 7, x | 61);
    return ((x ^ x >>> 14) >>> 0) / 4294967296;
  };
}

function nextClock(messageTimes, fallbackTime, delivered, previousTime) {
  const base = timeToMinutes(messageTimes.baseTime);
  const increment = Math.max(0, finite(messageTimes.increment, 0));
  if (messageTimes.auto) return minutesToTime((base ?? timeToMinutes(fallbackTime) ?? 0) + delivered * increment);
  const previous = timeToMinutes(previousTime);
  if (previous !== null) return minutesToTime(previous + Math.max(1, increment || 1));
  return base !== null ? minutesToTime(base) : fallbackTime;
}

// Members are primed from the entire authored scene, matching player.js.
function applyMembership(event, members) {
  if (!event.who) return;
  if (event.type === EventType.ADD) members.add(event.who);
  else if (event.type === EventType.LEAVE) members.delete(event.who);
}

export function createSceneTimeline({
  scenario = state.getScenario(),
  speed = state.get('player.speed'),
  jitter = state.get('player.jitter'),
  selfName = state.get('selfName'),
  messageTimes = state.get('messageTimes'),
  fallbackTime = null,
} = {}) {
  const text = typeof scenario === 'string' ? scenario : String(scenario?.text || '');
  const parsed = parseScriptDetailed(text, scenario?.ids, scenario?.times);
  const timings = normalizeLineTimings(scenario?.ids, scenario?.timings);
  const clocks = { ...(messageTimes || {}) };
  // Saved scenarios normally already carry a baseTime. A deterministic
  // midnight fallback prevents an old/malformed project changing on replay.
  const fallbackMinutes = timeToMinutes(fallbackTime) ?? timeToMinutes(clocks.baseTime) ?? 0;
  const fallback = minutesToTime(fallbackMinutes);
  const base = Math.min(5000, Math.max(120, finite(speed, CONFIG.DEFAULT_SPEED) || CONFIG.DEFAULT_SPEED));
  const variance = Math.min(1000, Math.max(0, finite(jitter, 0)));
  const initialMembers = [...new Set(parsed.events.flatMap(event => event.who && !isSelfSpeaker(event.who, selfName) ? [event.who] : []))];
  const members = new Set(initialMembers);
  const entries = [];
  const events = [];
  const waits = [];
  let position = 0, delivered = 0, previousTime = null, autoGapBefore = 0;

  parsed.events.forEach((source, index) => {
    const event = { ...source };
    // Editing one authored wait must not reseed unrelated events. Existing
    // projects have permanent line IDs; raw text callers fall back to index.
    const key = source.scriptLineId || String(index);
    const typingRandom = seededRandom(key + '|typing')();
    const gapRandom = seededRandom(key + '|gap')();
    const manual = source.scriptLineId && Object.hasOwn(timings, source.scriptLineId) ? timings[source.scriptLineId] : {};
    const who = event.who || '?';
    const self = isSelfSpeaker(who, selfName);
    const eligible = self || members.has(who);
    // Profile timings only apply to deliverable messages. Explicit commands
    // and departed speakers retain their original timing semantics.
    const generated = event.type === EventType.MESSAGE && eligible ? manual.generated : null;
    const minStartMs = position;
    const manualStart = manual.gapBeforeMs !== undefined;
    const generatedStart = !manualStart && generated?.gapBeforeMs !== undefined;
    const gapBeforeMs = manual.gapBeforeMs ?? generated?.gapBeforeMs ?? autoGapBefore;
    if (index > 0 || gapBeforeMs > 0) {
      waits.push({ afterIndex: index - 1, startMs: position, endMs: position + gapBeforeMs, durationMs: gapBeforeMs, type: 'wait', manual: manualStart, ...(generatedStart ? { generated: true } : {}) });
      position += gapBeforeMs;
    }
    let durationMs = 0;
    let typing = null;
    let canEditDuration = false, manualDuration = false, generatedDuration = false, minDurationMs = 0;
    let typingPause = null;

    if (event.type === EventType.WAIT) {
      durationMs = event.ms;
      canEditDuration = manualDuration = true;
      minDurationMs = 1;
    } else if (event.type === EventType.TYPING && !self && eligible) {
      durationMs = Math.max(120, finite(event.ms, 800) || 800);
      typing = who;
      canEditDuration = manualDuration = true;
      minDurationMs = 120;
    } else if (event.type === EventType.MESSAGE && eligible) {
      if (self) {
        // The sender's own typing indicator is never shown.
        durationMs = 80;
      } else {
        const seedText = event.text || (event.kind ? `[${event.kind}]` : '');
        durationMs = event.kind === 'voice' ? 650 : CONFIG.TYPING_BASE_MS
          + Math.min(2000, String(seedText).length * CONFIG.TYPING_CHAR_MS) + typingRandom * CONFIG.TYPING_RANDOM_MS;
        typing = who;
      }
      canEditDuration = true;
      manualDuration = manual.durationMs !== undefined;
      if (manualDuration) durationMs = manual.durationMs;
      else if (generated?.durationMs !== undefined) {
        generatedDuration = true;
        durationMs = generated.durationMs;
      }
      // The optional pause is inside the generated typing duration (not an
      // extra wait). A manually authored duration replaces that whole span.
      if (typing && generatedDuration && generated.pauseStartMs > 0 && generated.pauseDurationMs > 0
          && generated.pauseStartMs + generated.pauseDurationMs < durationMs) {
        typingPause = {
          startMs: position + generated.pauseStartMs,
          endMs: position + generated.pauseStartMs + generated.pauseDurationMs,
        };
      }
      event.time = event.time || nextClock(clocks, fallback, delivered, previousTime);
      previousTime = event.time;
      delivered++;
    }

    durationMs = Math.round(durationMs);
    const endMs = position + durationMs;
    entries.push({
      event, index, startMs: position, endMs, durationMs, typing,
      gapBeforeMs, manualStart, manualDuration, canEditDuration, generatedStart, generatedDuration, typingPause,
      minStartMs, maxStartMs: minStartMs + MAX_TIMING_MS,
      minDurationMs, maxDurationMs: canEditDuration ? MAX_TIMING_MS : 0,
    });
    events.push(event);
    applyMembership(event, members);
    position = endMs;

    // Derive the automatic gap from the same previous event seed as phase 69;
    // a manual gap belongs to the upcoming event and survives speed changes.
    autoGapBefore = Math.round(Math.max(CONFIG.MIN_DELAY, base + (variance ? gapRandom * 2 * variance - variance : 0)));
  });

  return {
    events, entries, waits, durationMs: position, sourceEvents: parsed.events,
    fallbackTime: fallback, selfName, messageTimes: clocks, initialMembers,
    issues: parsed.issues, summary: parsed.summary,
  };
}

/** Authoritative typing projection for seek, live playback, and video. */
export function typingAtEntry(entry, positionMs) {
  if (!entry?.typing || positionMs < entry.startMs || positionMs >= entry.endMs) return null;
  const pause = entry.typingPause;
  if (pause && positionMs >= pause.startMs && positionMs < pause.endMs) return null;
  return entry.typing;
}

/** Internal typing pause boundaries are also visible video frame boundaries. */
export function entryTypingBoundaries(entry) {
  if (!entry?.typing) return [];
  return entry.typingPause
    ? [entry.startMs, entry.typingPause.startMs, entry.typingPause.endMs, entry.endMs]
    : [entry.startMs, entry.endMs];
}

/** The next scene change that can move the clock (including a silent gap). */
export function nextEntryBoundary(entry, positionMs) {
  if (!entry) return Infinity;
  if (entry.startMs > positionMs) return entry.startMs;
  return entryTypingBoundaries(entry).find(ms => ms > positionMs) ?? entry.endMs;
}

export function timelineFrameAt(timeline, ms) {
  const positionMs = Math.max(0, Math.min(timeline.durationMs, finite(ms, 0)));
  // endMs order is monotonic; one binary search locates completed effects.
  let lo = 0, hi = timeline.entries.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (timeline.entries[mid].endMs <= positionMs) lo = mid + 1;
    else hi = mid;
  }
  const completedCount = lo;
  const events = timeline.events.slice(0, completedCount);
  const members = new Set(timeline.initialMembers);
  events.forEach(event => applyMembership(event, members));
  const next = timeline.entries[completedCount];
  const typing = typingAtEntry(next, positionMs);
  return { events, typing, positionMs, completedCount, members: [...members] };
}
