// PNG output must not play, pause, rebuild or scroll the real phone. Recreate
// the authored conversation as plain render data, using the player's event
// semantics and the same reference/clock rules as the message renderer.
import { state } from '../state.js';
import { COLOR_POOL, customSpeakerColor } from '../config.js';
import { nowTime, minutesToTime, timeToMinutes } from '../utils.js';
import { EventType, parseScriptDetailed } from './script-parser.js';
import { referenceId, resolveMessageTarget } from './script-identity.js';

function messageTime(messages, settings, fallback) {
  const base = timeToMinutes(settings?.baseTime);
  const increment = Math.max(0, Number(settings?.increment) || 0);
  if (settings?.auto) {
    return minutesToTime((base ?? timeToMinutes(fallback) ?? 0) + messages.length * increment);
  }
  const previous = timeToMinutes(messages.at(-1)?.time);
  if (previous !== null) return minutesToTime(previous + Math.max(1, increment || 1));
  return base !== null ? minutesToTime(base) : fallback;
}

function addReaction(message, who, emoji) {
  const normalized = String(who || '').trim().toLowerCase();
  const previous = message.reactions.find(r => String(r?.who || '').trim().toLowerCase() === normalized);
  if (previous) previous.emoji = emoji;
  else message.reactions.push({ who, emoji });
}

function toMessageRow(message, index) {
  return { kind: 'message', message, messageIndex: index + 1 };
}

function readLiveRows(history, root) {
  // System notices are transient DOM rows, not stored in state. Keep them if
  // and only if this DOM contains the active conversation's exact message
  // sequence; otherwise the state history is authoritative. Typing indicators
  // and editing controls are never output.
  const elements = Array.from(root?.children || []);
  const rendered = elements.filter(el => el.classList.contains('msg-row') && el.hasAttribute('data-msg-id'));
  const matches = rendered.length === history.length &&
    rendered.every((el, i) => el.dataset.msgId === String(history[i].id));
  if (!matches) return history.map(toMessageRow);
  let i = 0;
  const rows = [];
  for (const el of elements) {
    if (el.classList.contains('msg-row') && el.hasAttribute('data-msg-id')) {
      const message = history[i];
      const senderColor = el.querySelector('.msg-name')?.style.color;
      const replyColor = el.querySelector('.msg-reply-name')?.style.color;
      if (senderColor) message.exportSpeakerColor = senderColor;
      if (replyColor) message.exportReplyColor = replyColor;
      rows.push(toMessageRow(message, i++));
    } else if (el.classList.contains('system-msg') && el.textContent.trim()) {
      rows.push({ kind: 'system', text: el.textContent.trim() });
    }
  }
  return rows;
}

/**
 * Build the export-only snapshot from data in the active conversation.
 * A selected live composer with actual history exports that history;
 * otherwise prefer a non-empty authored script, including unplayed messages.
 * The optional overrides allow the pure projection to be tested in isolation.
 */
export function createExportSnapshot({
  scenario = state.getScenario(),
  history = state.get('messages') || [],
  settings = state.get('messageTimes'),
  selfName = state.get('selfName'),
  people = state.get('people'),
  live = typeof document !== 'undefined' && document.getElementById('composerMode')?.value === 'live',
  chatBody = typeof document !== 'undefined' ? document.getElementById('chatBody') : null,
  fallbackTime = nowTime(),
} = {}) {
  const actual = Array.isArray(history) ? history : [];
  if (!scenario?.text?.trim() || (live && actual.length)) {
    const messages = actual.map(message => ({
      ...message,
      reactions: Array.isArray(message.reactions) ? message.reactions.map(reaction => ({ ...reaction })) : [],
    }));
    const rows = readLiveRows(messages, chatBody);
    return {
      source: 'live', rows, messages, messageCount: messages.length,
      omitted: 0, parserIssueCount: 0, errors: 0, warnings: 0,
    };
  }

  const { events, summary } = parseScriptDetailed(scenario.text, scenario.ids, scenario.times);
  return projectExportEvents({ events, summary, selfName, people, settings, fallbackTime });
}

/** Recreate a prefix of a frozen timed scene, without modifying live state.
 * Use the complete scene for initial membership and forward-reaction targets,
 * but only apply events that have actually finished at the requested time.
 * PNG export passes all events; video passes a completed prefix.
 */
export function projectExportEvents({
  events = [],
  fullEvents = events,
  summary = { errors: 0, warnings: 0 },
  selfName = state.get('selfName'),
  people = state.get('people'),
  settings = state.get('messageTimes'),
  fallbackTime = nowTime(),
} = {}) {
  const self = name => String(name).toLowerCase() === String(selfName).toLowerCase();
  const members = new Set(fullEvents.flatMap(event => event.who && !self(event.who) ? [event.who] : []));
  const colorBySpeaker = new Map();
  function updateColors() {
    colorBySpeaker.clear();
    Array.from(members).filter(name => !self(name)).sort((a, b) => a.localeCompare(b, 'tr'))
      .forEach((name, index) => colorBySpeaker.set(name, customSpeakerColor(people, name) || COLOR_POOL[index % COLOR_POOL.length]));
  }
  updateColors();
  const colorOf = speaker => colorBySpeaker.get(speaker) || 'var(--wa-text)';
  const possibleTargets = new Set(fullEvents.flatMap(event => event.type === EventType.MESSAGE && event.scriptLineId ? [event.scriptLineId] : []));
  const waitingReactions = new Map();
  const waitingReplies = new Map();
  const rows = [];
  const messages = [];
  const notice = text => { if (text) rows.push({ kind: 'system', text }); };
  let tickStatus = null;
  let omitted = 0;

  for (const event of events) {
    switch (event.type) {
      case EventType.ADD:
        if (event.who) {
          members.add(event.who);
          updateColors();
          notice(event.who + ' gruba katıldı');
        }
        break;
      case EventType.LEAVE:
        if (event.who) {
          members.delete(event.who);
          updateColors();
          notice(event.who + ' gruptan çıktı');
        }
        break;
      case EventType.SYSTEM:
        notice(event.text);
        break;
      case EventType.TICK_STATUS:
        tickStatus = event.status;
        break;
      case EventType.REACTION: {
        const who = event.who || 'Biri';
        const emoji = event.emoji || '🙂';
        const key = String(event.target || '').trim();
        const target = resolveMessageTarget(key, messages);
        if (target) addReaction(target, who, emoji);
        else {
          const stable = referenceId(key);
          if (stable && event.scriptLineId && possibleTargets.has(stable)) {
            const waiting = waitingReactions.get(stable) || [];
            waiting.push({ who, emoji });
            waitingReactions.set(stable, waiting);
          } else {
            notice(stable ? 'Tepki hedefi silinmiş veya henüz gösterilmemiş.' : 'Tepki hedefi bulunamadı: ' + (key || '(boş)'));
          }
        }
        break;
      }
      case EventType.MESSAGE: {
        const speaker = event.who || '?';
        // The player primes membership with every participant in the script,
        // then applies explicit leave/add commands in order.
        if (!self(speaker) && !members.has(speaker)) {
          omitted++;
          break;
        }
        const id = messages.length;
        const message = {
          id, speaker, ...(event.scriptLineId ? { scriptLineId: event.scriptLineId } : {}),
          text: String(event.text || ''), replyTo: event.replyTo || null,
          time: event.time || messageTime(messages, settings, fallbackTime),
          kind: event.kind || null, src: event.src || null,
          durationSec: event.durationSec ?? null, tickStatus, reactions: [],
          exportSpeakerColor: colorOf(speaker),
        };

        if (message.replyTo) {
          const key = String(message.replyTo).trim();
          const target = resolveMessageTarget(key, messages);
          if (target) message.exportReplyColor = colorOf(target.speaker);
          else {
            const stable = referenceId(key);
            if (stable) {
              const waiting = waitingReplies.get(stable) || [];
              waiting.push(message);
              waitingReplies.set(stable, waiting);
            }
          }
        }
        messages.push(message);
        rows.push(toMessageRow(message, id));

        if (message.scriptLineId) {
          for (const reaction of waitingReactions.get(message.scriptLineId) || []) {
            addReaction(message, reaction.who, reaction.emoji);
          }
          waitingReactions.delete(message.scriptLineId);
          for (const reply of waitingReplies.get(message.scriptLineId) || []) {
            reply.exportSpeakerColor = colorOf(reply.speaker);
            reply.exportReplyColor = colorOf(message.speaker);
          }
          waitingReplies.delete(message.scriptLineId);
        }
        break;
      }
      // Typing is transient and thus has no static row.
      default:
        break;
    }
  }
  return {
    source: 'scenario', rows, messages, messageCount: messages.length, omitted,
    parserIssueCount: summary.errors + summary.warnings,
    errors: summary.errors, warnings: summary.warnings,
  };
}

/** Inclusive, one-based message range, with system notices between endpoints. */
export function selectExportRows(snapshot, { scope = 'all', start = 1, end = snapshot.messageCount } = {}) {
  if (scope === 'all') return snapshot.rows.slice();
  if (scope !== 'range') throw new RangeError('Geçersiz çıktı kapsamı.');
  const first = Number(start);
  const last = Number(end);
  if (!Number.isInteger(first) || !Number.isInteger(last) || first < 1 || last < first || last > snapshot.messageCount) {
    throw new RangeError('Geçerli bir mesaj aralığı seçin.');
  }
  const from = snapshot.rows.findIndex(row => row.kind === 'message' && row.messageIndex === first);
  const through = snapshot.rows.findIndex(row => row.kind === 'message' && row.messageIndex === last);
  return snapshot.rows.slice(from, through + 1);
}
