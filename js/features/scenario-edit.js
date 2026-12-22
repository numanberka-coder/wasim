import { $ } from '../utils.js';
import { state } from '../state.js';
import { runUndoable } from './history.js';
import { physicalLines, messageReference, normalizeMessageTime, referenceId, resolveMessageTarget } from './script-identity.js';
import { EventType, parseScriptDetailed } from './script-parser.js';

// Telefon, kartlar ve medya ekleme tek senaryo işlemini paylaşır.
export function commitScript(value, message = 'Konuşma güncellendi', ids = null, { times = null, timings = null, preview = false } = {}) {
  const before = state.getScenario();
  if (before.text === value && (!ids || (ids.length === before.ids.length && ids.every((id, i) => id === before.ids[i]))) && (!times || JSON.stringify(times) === JSON.stringify(before.times)) && (!timings || JSON.stringify(timings) === JSON.stringify(before.timings))) return false;
  const target = state.get('conversations.activeId');
  runUndoable({
    message, silent: true,
    capture: () => state.getScenario(),
    restore: snapshot => {
      if (state.get('conversations.activeId') === target) state.setScenario(snapshot.text, snapshot.ids, false, snapshot.times, { preview }, snapshot.timings);
    },
    action: () => state.setScenario(value, ids, false, times, { preview }, timings),
  });
  const status = $('conversationEditStatus');
  if (status) status.textContent = message;
  return true;
}

export function appendScenarioLine(raw, afterIndex = null, options = {}) {
  if (!String(raw || '').trim() || /[\r\n]/.test(raw)) return false;
  const { text, ids } = state.getScenario();
  const lines = physicalLines(text);
  if (afterIndex !== null && afterIndex >= 0 && afterIndex < lines.length) {
    lines.splice(afterIndex + 1, 0, raw);
    ids.splice(afterIndex + 1, 0, null);
  } else if (!text || text.endsWith('\n')) {
    lines[lines.length - 1] = raw;
    ids[lines.length - 1] = null;
  } else {
    lines.push(raw);
    ids.push(null);
  }
  return commitScript(lines.join('\n'), 'Mesaj konuşmaya eklendi', ids, options);
}

export function textMessageLine(who, text) {
  const name = String(who || '').trim(), message = String(text || '').trim();
  if (!name || !message || /[:>\r\n]/.test(name) || name.startsWith('@') || /[\r\n]/.test(message)) return null;
  return name + ': ' + message;
}

export function quoteToken(value) {
  const v = String(value ?? '').trim();
  if (!v) return '';
  return /[\s"]/.test(v) ? quoteForce(v) : v;
}

export function quoteForce(value) {
  return '"' + String(value ?? '').trim().replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
}

export function getScenarioEvents() {
  const { text, ids, times } = state.getScenario();
  return parseScriptDetailed(text, ids, times).events;
}

// Yeni yanıtların hedefi metin veya sıra numarası değil, kalıcı kimliktir.
export function replyMessageLine(who, text, targetId) {
  if (!textMessageLine(who, text) || !targetId) return null;
  return who.trim() + ' > ' + messageReference(targetId) + ': ' + text.trim();
}
export function isScenarioMessage(msg) {
  return Boolean(msg?.scriptLineId && $('composerMode')?.value === 'scenario' &&
    !document.body.classList.contains('recording-view') &&
    getScenarioEvents().some(e => e.type === EventType.MESSAGE && e.scriptLineId === msg.scriptLineId));
}

// Medya satırlarını düzenlerken özel komut, dosya ve süre korunur.
function editedMessageLine(e, speaker, text) {
  if (!speaker || /[\r\n]/.test(speaker) || /[\r\n]/.test(text)) return null;
  const who = quoteToken(speaker), q = quoteForce;
  const caption = text ? ' ' + q(text) : '';
  switch (e.kind) {
    case 'photo': case 'gif': case 'video': return '@' + e.kind + ' ' + who + ' ' + q(e.src) + caption;
    case 'voice': return '@voice ' + who + ' ' + e.durationSec + 's' + caption;
    case 'location': case 'document': return text ? '@' + e.kind + ' ' + who + ' ' + q(text) + (e.src ? ' ' + q(e.src) : '') : null;
    case 'sticker': return '@sticker ' + who + ' ' + q(e.src || text || '🙂');
    case 'viewonce': return '@viewonce ' + who + ' ' + (e.src || 'photo');
    case 'link': return text ? '@link ' + who + ' ' + q(text) + (e.durationSec || e.src ? ' ' + q(e.durationSec || '') : '') + (e.src ? ' ' + q(e.src) : '') : null;
    default: {
      const line = textMessageLine(speaker, text);
      if (!line) return null;
      return e.replyTo ? speaker + ' > ' + e.replyTo + ': ' + text : line;
    }
  }
}


// Legacy references retain their original syntax until their target or reply
// is edited in the phone. Capture their previous meaning before that edit.
function bindLegacyReferences(scenario, focusId) {
  const events = parseScriptDetailed(scenario.text, scenario.ids, scenario.times).events;
  const active = new Set(events.map(e => e.who).filter(Boolean));
  const prior = [], lines = physicalLines(scenario.text);
  for (const e of events) {
    if (e.type === EventType.LEAVE) active.delete(e.who);
    else if (e.type === EventType.ADD) active.add(e.who);
    const isMessage = e.type === EventType.MESSAGE;
    if (isMessage && !state.isSelf(e.who) && !active.has(e.who)) continue;
    const key = e.type === EventType.REACTION ? e.target : e.replyTo;
    if (key && !referenceId(key)) {
      const target = resolveMessageTarget(key, prior);
      if (target?.scriptLineId && (focusId === target.scriptLineId || focusId === e.scriptLineId)) {
        const at = scenario.ids.indexOf(e.scriptLineId), ref = messageReference(target.scriptLineId);
        if (e.type === EventType.REACTION) lines[at] = '@reaction ' + quoteToken(e.who) + ' ' + quoteToken(e.emoji) + ' ' + ref;
        else lines[at] = e.who + ' > ' + ref + ': ' + e.text;
      }
    }
    if (isMessage) prior.push({ id: prior.length, scriptLineId: e.scriptLineId, text: e.text, speaker: e.who });
  }
  return { ...scenario, text: lines.join('\n') };
}

export function editScenarioMessage(id, { text, time, speaker }) {
  const scenario = bindLegacyReferences(state.getScenario(), id), i = scenario.ids.indexOf(id);
  const event = parseScriptDetailed(scenario.text, scenario.ids, scenario.times).events.find(e => e.type === EventType.MESSAGE && e.scriptLineId === id);
  if (i < 0 || !event) return false;
  const normalized = time ? normalizeMessageTime(time) : null;
  if (time && !normalized) return false;
  const line = editedMessageLine(event, speaker.trim(), text.trim());
  if (!line || parseScriptDetailed(line).events[0]?.type !== EventType.MESSAGE) return false;
  const lines = physicalLines(scenario.text);
  lines[i] = line;
  if (time !== undefined) {
    if (normalized) scenario.times[id] = normalized;
    else delete scenario.times[id];
  }
  commitScript(lines.join('\n'), 'Mesaj güncellendi', scenario.ids, { times: scenario.times, preview: true });
  return true;
}

export function deleteScenarioMessage(id) {
  const { text, ids } = bindLegacyReferences(state.getScenario(), id), i = ids.indexOf(id);
  if (i < 0) return false;
  const lines = physicalLines(text);
  lines.splice(i, 1); ids.splice(i, 1);
  return commitScript(lines.join('\n'), 'Mesaj silindi', ids, { preview: true });
}

export function moveScenarioMessage(id, direction) {
  const { text, ids } = bindLegacyReferences(state.getScenario(), id);
  const messages = getScenarioEvents().filter(e => e.type === EventType.MESSAGE);
  const at = messages.findIndex(e => e.scriptLineId === id), next = messages[at + direction];
  if (at < 0 || !next) return false;
  const a = ids.indexOf(id), b = ids.indexOf(next.scriptLineId), lines = physicalLines(text);
  [lines[a], lines[b]] = [lines[b], lines[a]];
  [ids[a], ids[b]] = [ids[b], ids[a]];
  return commitScript(lines.join('\n'), 'Mesaj sırası değiştirildi', ids, { preview: true });
}

export function setScenarioReaction(id, who, emoji) {
  const { text, ids, times } = bindLegacyReferences(state.getScenario(), id), events = parseScriptDetailed(text, ids, times).events;
  const targetIndex = ids.indexOf(id);
  if (targetIndex < 0 || !events.some(e => e.type === EventType.MESSAGE && e.scriptLineId === id) ||
      !who || /[\r\n]/.test(who + emoji)) return false;
  // Aynı kişinin hedefe verdiği tepki tek olay olur; silme de geri alınabilir.
  const matching = events.filter(e => e.type === EventType.REACTION && referenceId(e.target) === id &&
    e.who.toLocaleLowerCase('tr') === who.toLocaleLowerCase('tr')).map(e => e.scriptLineId);
  const lines = physicalLines(text);
  for (let i = ids.length - 1; i >= 0; i--) if (matching.includes(ids[i])) { ids.splice(i, 1); lines.splice(i, 1); }
  if (emoji) {
    const index = ids.indexOf(id) + 1;
    lines.splice(index, 0, '@reaction ' + quoteToken(who) + ' ' + quoteToken(emoji) + ' ' + messageReference(id));
    ids.splice(index, 0, matching[0] || null);
  } else if (!matching.length) return true;
  commitScript(lines.join('\n'), 'Tepki güncellendi', ids, { preview: true });
  return true;
}
