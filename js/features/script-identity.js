import { normalizeGeneratedTiming } from './character-behavior-schema.js';

// Metin biçimi değişmez; satır kimlikleri sohbetin ayrı metadata alanında saklanır.
let sequence = 0;
function newId() {
  return globalThis.crypto?.randomUUID?.() || 'line-' + Date.now().toString(36) + '-' + (++sequence);
}
export const physicalLines = text => String(text || '').replace(/\r\n?/g, '\n').split('\n');

export function normalizeLineIds(text, ids) {
  const used = new Set();
  return physicalLines(text).map((_, i) => {
    const candidate = ids?.[i];
    let id = typeof candidate === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(candidate) && !used.has(candidate) ? candidate : newId();
    while (used.has(id)) id = newId();
    used.add(id);
    return id;
  });
}

// Ham metinde önce birebir eşleşmeleri, ardından aynı aralıktaki düzenlemeleri
// koru. Kart hareketleri ise kimlikleri açıkça taşır (aynı metinli kartlar dahil).
export function reconcileLineIds(before, after, ids) {
  const oldLines = physicalLines(before), next = physicalLines(after);
  const oldIds = normalizeLineIds(before, ids);
  const result = Array(next.length).fill(null);
  const used = new Set();
  let start = 0, oldEnd = oldLines.length, end = next.length;
  while (start < oldEnd && start < end && oldLines[start] === next[start]) {
    result[start] = oldIds[start]; used.add(start++);
  }
  while (oldEnd > start && end > start && oldLines[oldEnd - 1] === next[end - 1]) {
    result[--end] = oldIds[--oldEnd]; used.add(oldEnd);
  }
  const available = new Map();
  for (let i = start; i < oldEnd; i++) {
    if (!available.has(oldLines[i])) available.set(oldLines[i], []);
    available.get(oldLines[i]).push(i);
  }
  for (let i = start; i < end; i++) {
    const index = available.get(next[i])?.shift();
    if (index !== undefined) { result[i] = oldIds[index]; used.add(index); }
  }
  // Aynı sayıda kalan satır varsa sırayla değişiklik kabul et.
  const missing = [], replaced = [];
  for (let i = start; i < end; i++) if (!result[i]) missing.push(i);
  for (let i = start; i < oldEnd; i++) if (!used.has(i)) replaced.push(i);
  if (missing.length === replaced.length) missing.forEach((i, j) => { result[i] = oldIds[replaced[j]]; });
  return normalizeLineIds(after, result);
}

// Kimlikler metindeki alıntı ve tepki hedeflerinde kullanılabilir.
export const messageReference = id => '@msg/' + id;
export const referenceId = value => String(value || '').match(/^@msg\/([a-zA-Z0-9_-]{1,100})$/)?.[1] || null;
export function normalizeMessageTime(value) {
  const match = String(value || '').trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  return match ? match[1].padStart(2, '0') + ':' + match[2] : null;
}
export function normalizeLineTimes(ids, times) {
  const result = {};
  if (!times || typeof times !== 'object') return result;
  for (const id of ids || []) {
    if (!Object.hasOwn(times, id)) continue;
    const value = normalizeMessageTime(times[id]);
    if (value) Object.defineProperty(result, id, { value, enumerable: true, configurable: true, writable: true });
  }
  return result;
}

// Manual playback offsets/durations are separate from the message wall clock.
// Limit each authored interval to one hour (the @wait/@typing command limit).
export const MAX_TIMING_MS = 3600000;
export const isTimingMs = value => Number.isSafeInteger(value) && value >= 0 && value <= MAX_TIMING_MS;

export function normalizeLineTimings(ids, timings) {
  const result = {};
  if (!timings || typeof timings !== 'object') return result;
  for (const id of ids || []) {
    if (typeof id !== 'string' || !Object.hasOwn(timings, id)) continue;
    const value = timings[id];
    if (!value || typeof value !== 'object') continue;
    const normalized = {};
    for (const key of ['gapBeforeMs', 'durationMs']) {
      if (Object.hasOwn(value, key) && isTimingMs(value[key])) normalized[key] = value[key];
    }
    const generated = Object.hasOwn(value, 'generated') ? normalizeGeneratedTiming(value.generated) : undefined;
    if (generated) normalized.generated = generated;
    if (Object.keys(normalized).length) {
      Object.defineProperty(result, id, { value: normalized, enumerable: true, configurable: true, writable: true });
    }
  }
  return result;
}

export function resolveMessageTarget(key, all, excludeId = null) {
  if (!key) return null;
  const stableId = referenceId(key);
  if (stableId) return all.find(m => m.scriptLineId === stableId && m.id !== excludeId) || null;

  const idMatch = key.match(/^#?(\d+)$/);
  if (idMatch) {
    const idNum = Number(idMatch[1]);
    return all.find(m => Number(m.id) === idNum) || null;
  }

  for (let i = all.length - 1; i >= 0; i--) {
    const m = all[i];
    if (excludeId != null && m?.id === excludeId) continue;
    if (String(m?.text || '').trim() === key) return m;
  }

  for (let i = all.length - 1; i >= 0; i--) {
    const m = all[i];
    if (excludeId != null && m?.id === excludeId) continue;
    if (String(m?.text || '').includes(key)) return m;
  }

  const keyLower = key.toLowerCase();
  for (let i = all.length - 1; i >= 0; i--) {
    const m = all[i];
    if (excludeId != null && m?.id === excludeId) continue;
    if (String(m?.speaker || '').toLowerCase() === keyLower) return m;
  }

  return null;
}
