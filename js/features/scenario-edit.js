import { $ } from '../utils.js';
import { state } from '../state.js';
import { runUndoable } from './history.js';
import { physicalLines } from './script-identity.js';

// Telefon, kartlar ve medya ekleme tek senaryo işlemini paylaşır.
export function commitScript(value, message = 'Konuşma güncellendi', ids = null) {
  const before = state.getScenario();
  if (before.text === value && (!ids || ids.every((id, i) => id === before.ids[i]))) return false;
  const target = state.get('conversations.activeId');
  runUndoable({
    message, silent: true,
    capture: () => state.getScenario(),
    restore: snapshot => {
      if (state.get('conversations.activeId') === target) state.setScenario(snapshot.text, snapshot.ids);
    },
    action: () => state.setScenario(value, ids),
  });
  const status = $('conversationEditStatus');
  if (status) status.textContent = message;
  return true;
}

export function appendScenarioLine(raw, afterIndex = null) {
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
  return commitScript(lines.join('\n'), 'Mesaj konuşmaya eklendi', ids);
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
