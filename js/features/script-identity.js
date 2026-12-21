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
