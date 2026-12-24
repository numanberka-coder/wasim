// Düz metin, komutlu senaryodan ayrı bir giriş yoludur. Bu modül yalnızca
// önizleme ve doğrulanmış bir mesaj yaması üretir; proje durumuna dokunmaz.
import { COLOR_POOL } from '../config.js';
import { EventType, parseScriptDetailed } from './script-parser.js';

export const TEXT_IMPORT_LIMITS = Object.freeze({
  maxChars: 100000,
  maxLines: 500,
  maxNameLength: 80,
  maxMessageLength: 8000,
  maxSpeakers: 100,
});
export const NEW_TARGET = 'new';
export const UNRESOLVED_TARGET = '';
export const personTarget = name => 'person:' + name;
const reservedNames = new Set(
  [...Object.getOwnPropertyNames(Object.prototype), 'prototype', 'trigger', 'alias']
    .map(key => key.toLowerCase())
);
const own = (record, key) => record != null && Object.hasOwn(record, key);
const getChoice = (record, key, fallback) => own(record, key) ? record[key] : fallback;
const validColor = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const hasBadNameChars = name => /[:>\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/.test(name);

const canonical = name => String(name ?? '').normalize('NFKC').trim().replace(/\s+/gu, ' ');

export function normalizePersonName(name) {
  return canonical(name).toLocaleLowerCase('tr-TR').normalize('NFC');
}

export function samePersonName(a, b) {
  // Türkçe I/İ'ye ek olarak genel Unicode eşleşmesini de dene. Birden çok
  // aday varsa kullanıcı karar verir; yazı biçimini asla sessizce değiştirme.
  return normalizePersonName(a) === normalizePersonName(b) ||
    canonical(a).toLowerCase().normalize('NFC') === canonical(b).toLowerCase().normalize('NFC');
}

export function isImportPersonName(name) {
  if (typeof name !== 'string' || !name || name !== name.trim() ||
      name.length > TEXT_IMPORT_LIMITS.maxNameLength) return false;
  const normalized = canonical(name);
  if (!normalized || hasBadNameChars(name) || hasBadNameChars(normalized) ||
      /^[@#]/.test(name) || /^[@#]/.test(normalized) ||
      /^(['"]).*\1$/u.test(name) || /^(['"]).*\1$/u.test(normalized)) return false;
  return !reservedNames.has(normalized.toLowerCase());
}

function existingNames(people, selfName) {
  const list = people && typeof people === 'object' && !Array.isArray(people) ? Object.keys(people) : [];
  if (typeof selfName === 'string' && selfName && !list.includes(selfName)) list.push(selfName);
  return list;
}

function availableColor(used, ordinal) {
  const next = COLOR_POOL.find(color => !used.has(color.toLowerCase())) ||
    COLOR_POOL[ordinal % COLOR_POOL.length];
  used.add(next.toLowerCase());
  return next;
}

function commandLine(text) {
  // Komutlar, etkileşim blokları ve yanıt sözdizimi ayrı editörde kalır.
  return /^[@#]/.test(text) || text === '---' ||
    /^(?:trigger|alias)\s*:/i.test(text) || /^[^:]+>[^:]+:/.test(text);
}

function namedMessage(text) {
  // Zaman damgaları ve çıplak web adresleri konuşmacı gibi yorumlanmaz.
  if (/^\d{1,2}:\d{2}(?:\b|$)/.test(text) ||
      /^\[[^\]\r\n]{0,60}\d{1,2}:\d{2}[^\]\r\n]*\]/.test(text) ||
      /^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4},?\s+\d{1,2}:\d{2}/.test(text) ||
      /^[a-z][a-z0-9+.-]*:\/\//i.test(text)) return null;
  const at = text.indexOf(':');
  if (at < 1) return null;
  const name = text.slice(0, at).trim();
  const body = text.slice(at + 1).trim();
  return name && body && name.length <= TEXT_IMPORT_LIMITS.maxNameLength && !hasBadNameChars(name)
    ? { name, body } : null;
}

const failedPreview = error => ({ rows: [], speakers: [], error });

export function parseTextImport(text, { people = {}, selfName = '' } = {}) {
  if (typeof text !== 'string' || !text.trim()) return failedPreview('Aktarılacak metni yazın.');
  if (text.includes('\x00')) return failedPreview('Metin geçersiz bir kontrol karakteri içeriyor.');
  if (text.length > TEXT_IMPORT_LIMITS.maxChars) return failedPreview('Metin en fazla 100.000 karakter olabilir.');
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|[\n\r\u2028\u2029]/);
  if (lines.length > TEXT_IMPORT_LIMITS.maxLines) return failedPreview('Metin en fazla 500 satır olabilir.');

  const candidates = existingNames(people, selfName);
  const speakersByName = new Map();
  const rows = [];
  const usedColors = new Set(candidates.map(name => people?.[name]?.color)
    .filter(validColor).map(color => color.toLowerCase()));
  let lastMessage = false;

  for (const [index, raw] of lines.entries()) {
    const lineNumber = index + 1;
    const text = raw.trim();
    if (!text) { lastMessage = false; continue; }
    const row = { id: 'row-' + lineNumber, lineNumber, text };
    if (commandLine(text)) {
      rows.push({ ...row, kind: 'command', attachable: false, reason: 'Komutlu senaryoda kullanılır.' });
      lastMessage = false;
      continue;
    }
    const msg = namedMessage(text);
    if (msg) {
      if (msg.body.length > TEXT_IMPORT_LIMITS.maxMessageLength) {
        return failedPreview(lineNumber + '. satır: Mesaj en fazla 8.000 karakter olabilir.');
      }
      if (!speakersByName.has(msg.name)) {
        const matches = candidates.filter(name => samePersonName(name, msg.name));
        const safeMatch = matches.length === 1 && isImportPersonName(matches[0]);
        const aliasToSelf = !matches.length && ['ben', 'me'].some(alias => samePersonName(alias, msg.name)) &&
          isImportPersonName(selfName);
        const ambiguous = matches.length > 1;
        const color = availableColor(usedColors, speakersByName.size);
        speakersByName.set(msg.name, {
          id: 'speaker-' + (speakersByName.size + 1),
          name: msg.name,
          matches,
          ambiguous,
          suggestedTarget: ambiguous ? UNRESOLVED_TARGET
            : safeMatch ? personTarget(matches[0])
              : aliasToSelf ? personTarget(selfName)
                : matches.length || !isImportPersonName(msg.name) ? UNRESOLVED_TARGET : NEW_TARGET,
          color,
        });
        if (speakersByName.size > TEXT_IMPORT_LIMITS.maxSpeakers) return failedPreview('Metin en fazla 100 farklı konuşmacı içerebilir.');
      }
      const speaker = speakersByName.get(msg.name);
      rows.push({ ...row, kind: 'message', speakerId: speaker.id, text: msg.body });
      lastMessage = true;
    } else {
      // Girintili veya konuşmacısız satırların hiçbirini kendiliğinden
      // önceki mesaja ekleme. Boş satır/komut mesaj sınırı oluşturur.
      rows.push({
        ...row,
        kind: /^\s/.test(raw) && lastMessage ? 'continuation' : 'unknown',
        attachable: lastMessage,
        reason: lastMessage ? 'Önceki mesajın devamı olabilir.' : 'Konuşmacı ve mesaj ayrıştırılamadı.',
      });
    }
  }

  const speakers = [...speakersByName.values()];
  for (const speaker of speakers) {
    if (speakers.some(other => other !== speaker && samePersonName(other.name, speaker.name))) {
      speaker.ambiguous = true;
      speaker.suggestedTarget = UNRESOLVED_TARGET;
    }
  }
  return { rows, speakers, error: null };
}

const failure = (errors, messageCount = 0, skippedCount = 0) =>
  ({ script: '', newPeople: {}, messageCount, skippedCount, errors });

export function buildTextImport(preview, {
  targets = {}, names = {}, colors = {}, rowActions = {}, people = {}, selfName = '',
} = {}) {
  if (preview?.error) return failure([preview.error]);
  if (!Array.isArray(preview?.rows) || !Array.isArray(preview?.speakers) ||
      preview.rows.length > TEXT_IMPORT_LIMITS.maxLines ||
      preview.speakers.length > TEXT_IMPORT_LIMITS.maxSpeakers) return failure(['Önizleme geçersiz. Metni yeniden ayrıştırın.']);

  const errors = [];
  const candidates = existingNames(people, selfName);
  const destination = new Map();
  const newPeople = {};
  const newNames = [];
  for (const speaker of preview.speakers) {
    if (typeof speaker?.id !== 'string' || typeof speaker?.name !== 'string' || destination.has(speaker.id)) {
      return failure(['Önizleme geçersiz. Metni yeniden ayrıştırın.']);
    }
    const target = getChoice(targets, speaker.id, speaker.suggestedTarget);
    destination.set(speaker.id, null);
    if (target === NEW_TARGET) {
      const candidate = getChoice(names, speaker.id, speaker.name);
      const name = typeof candidate === 'string' ? candidate.trim() : '';
      if (!isImportPersonName(name)) {
        errors.push(speaker.name + ': Yeni kişi için geçerli bir ad girin.');
      } else if (candidates.some(other => samePersonName(name, other)) ||
          newNames.some(other => samePersonName(name, other))) {
        errors.push(speaker.name + ': Bu ad zaten kullanılıyor. Var olan kişiyi eşleyin ya da yeni kişiye farklı bir ad verin.');
      } else {
        const color = getChoice(colors, speaker.id, speaker.color);
        if (!validColor(color)) {
          errors.push(speaker.name + ': Geçerli bir renk seçin.');
        } else {
          newPeople[name] = { avatar: '', color: color.toLowerCase() };
          newNames.push(name);
          destination.set(speaker.id, name);
        }
      }
    } else {
      const name = typeof target === 'string' && target.startsWith('person:') ? target.slice(7) : '';
      if (!isImportPersonName(name) || !candidates.includes(name)) {
        errors.push(speaker.name + ': Bir kişi eşleştirin veya yeni kişi seçin.');
      } else {
        destination.set(speaker.id, name);
      }
    }
  }

  // Satır kararları explicit. Bir komut asla senaryoya dönüştürülmez;
  // yalnızca atlanabilir. Birleştirilen metin tek fiziksel satır olur.
  const messages = [];
  let skippedCount = 0;
  let last = null;
  let priorNumber = 0;
  const seenRows = new Set();
  for (const row of preview.rows) {
    if (typeof row?.id !== 'string' || seenRows.has(row.id) ||
        !Number.isSafeInteger(row.lineNumber) || row.lineNumber <= priorNumber ||
        typeof row.text !== 'string' || !row.text.trim() || /[\r\n\u2028\u2029\x00]/.test(row.text)) {
      return failure(['Önizleme geçersiz. Metni yeniden ayrıştırın.']);
    }
    seenRows.add(row.id);
    if (row.lineNumber > priorNumber + 1) last = null;
    priorNumber = row.lineNumber;
    if (row.kind === 'message') {
      if (!destination.has(row.speakerId)) return failure(['Önizleme geçersiz. Metni yeniden ayrıştırın.']);
      last = { name: destination.get(row.speakerId), text: row.text.trim(), lineNumber: row.lineNumber };
      messages.push(last);
      continue;
    }
    if (!['continuation', 'unknown', 'command'].includes(row.kind)) {
      return failure(['Önizleme geçersiz. Metni yeniden ayrıştırın.']);
    }
    if (row.kind === 'command') last = null;
    const action = getChoice(rowActions, row.id, '');
    if (action === 'skip') { skippedCount++; continue; }
    if (action === 'attach' && row.kind !== 'command' && row.attachable && last) {
      last.text += ' ' + row.text.trim();
    } else {
      errors.push(row.lineNumber + '. satır: ' +
        (row.kind === 'command' ? 'Komutu atlamayı onaylayın.' : 'Satırı atlayın veya önceki mesaja ekleyin.'));
    }
  }

  if (!messages.length) errors.push('Aktarılabilecek mesaj yok.');
  for (const msg of messages) {
    if (msg.text.length > TEXT_IMPORT_LIMITS.maxMessageLength) {
      errors.push(msg.lineNumber + '. satır: Birleştirilmiş mesaj en fazla 8.000 karakter olabilir.');
      continue;
    }
    if (!msg.name) continue; // Yukarıda kişi eşleştirme hatası raporlandı.
    const line = msg.name + ': ' + msg.text;
    const parsed = parseScriptDetailed(line);
    const event = parsed.events[0];
    if (parsed.hasErrors || parsed.events.length !== 1 || event.type !== EventType.MESSAGE ||
        event.kind || event.replyTo || event.who !== msg.name || event.text !== msg.text) {
      errors.push(msg.lineNumber + '. satır: Mesaj güvenli düz metin biçiminde aktarılamıyor.');
    }
  }
  if (errors.length) return failure(errors, messages.length, skippedCount);
  const script = messages.map(msg => msg.name + ': ' + msg.text).join('\n');
  if (script.length > TEXT_IMPORT_LIMITS.maxChars) {
    return failure(['Aktarım en fazla 100.000 karakter olabilir.'], messages.length, skippedCount);
  }
  return { script, newPeople, messageCount: messages.length, skippedCount, errors: [] };
}
