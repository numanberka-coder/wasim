import { state } from '../state.js';
import { commitScript, quoteForce } from './scenario-edit.js';
import { EventType } from './script-parser.js';
import { physicalLines, referenceId, resolveMessageTarget } from './script-identity.js';
import { createSceneTimeline } from './timeline.js';

const fail = error => ({ ok: false, error });
const within = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const seconds = ms => (ms / 1000).toLocaleString('tr-TR', { maximumFractionDigits: 3 });

// Use the same message ordinals, eligibility and target-resolution semantics as
// the player. The timeline never reorders script lines, so a valid dependency
// remains valid; an existing out-of-order/missing target must not be retimed as
// if it were a valid reaction or reply.
function dependencyError(entry, entries) {
  const { event } = entry;
  const reaction = event.type === EventType.REACTION;
  const key = reaction ? event.target : event.replyTo;
  if (!key) return null;
  const prior = entries.slice(0, entry.index).filter(e => e.event.type === EventType.MESSAGE && e.canEditDuration)
    .map((e, id) => ({ id, scriptLineId: e.event.scriptLineId, text: e.event.text, speaker: e.event.who }));
  if (resolveMessageTarget(key, prior)) return null;
  // Stable references are authoritative. Legacy text/ordinal targets are
  // interpreted only against delivered messages, never rebound to later text.
  return reaction
    ? 'Tepki, hedef mesaj gösterilmeden önceye taşınamaz. Önce hedefi veya olay sırasını düzeltin.'
    : referenceId(key) ? 'Yanıtın hedef mesajı önce gösterilmeli. Önce olay sırasını düzeltin.' : null;
}

/**
 * Edit one event without changing occurrence/identity order. A start edit pins
 * the gap from the previous event's end; a duration edit pins the event's
 * duration. Either change ripples to following events and produces one undo.
 */
export function updateTimelineEvent({ id, startMs, durationMs } = {}) {
  const scenario = state.getScenario();
  const timeline = createSceneTimeline({ scenario });
  const entry = id && timeline.entries.find(e => e.event.scriptLineId === id);
  if (!entry) return fail('Olay bulunamadı.');
  if (startMs === undefined && durationMs === undefined) return { ok: true, changed: false };

  if (startMs !== undefined && !within(startMs, entry.minStartMs, entry.maxStartMs)) {
    return fail('Başlangıç ' + seconds(entry.minStartMs) + '–' + seconds(entry.maxStartMs) + ' sn arasında olmalı; olaylar çakışamaz.');
  }
  if (durationMs !== undefined && (!entry.canEditDuration || !within(durationMs, entry.minDurationMs, entry.maxDurationMs))) {
    return fail(entry.canEditDuration
      ? 'Süre ' + seconds(entry.minDurationMs) + '–' + seconds(entry.maxDurationMs) + ' sn arasında olmalı.'
      : 'Bu olay anlıktır; yalnızca başlangıç zamanı değiştirilebilir.');
  }
  const error = dependencyError(entry, timeline.entries);
  if (error) return fail(error);

  const { timings } = scenario;
  const manual = Object.hasOwn(timings, id) ? { ...timings[id] } : {};
  const { event } = entry;
  let text = scenario.text;
  if (startMs !== undefined) manual.gapBeforeMs = startMs - entry.minStartMs;
  if (durationMs !== undefined) {
    if (event.type === EventType.WAIT || event.type === EventType.TYPING) {
      // Keep explicit script commands authoritative (including their identity
      // and the speaker's exact name), so the text and visual editor agree.
      if (durationMs !== entry.durationMs) {
        const lines = physicalLines(text);
        lines[scenario.ids.indexOf(id)] = event.type === EventType.WAIT
          ? '@wait ' + durationMs : '@typing ' + quoteForce(event.who) + ' ' + durationMs;
        text = lines.join('\n');
      }
      delete manual.durationMs;
    } else {
      manual.durationMs = durationMs;
    }
  }

  if (Object.keys(manual).length) {
    Object.defineProperty(timings, id, { value: manual, enumerable: true, configurable: true, writable: true });
  } else {
    delete timings[id];
  }
  const changed = commitScript(text, 'Olayın zamanı güncellendi', scenario.ids, { timings });
  return { ok: true, changed };
}
