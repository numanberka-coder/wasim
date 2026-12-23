// Referans yalnızca yerel bir renk/ölçü kaynağıdır. Metin veya sahne verisi
// okunmaz; profil yaması ham pikselleri, dosyayı ve işaretleri taşımaz.
import { paletteFromPixels } from '../ui/color-tools.js';

const color = (id, label, hint) => Object.freeze({ id, label, hint, kind: 'color' });
const measure = (id, label, hint) => Object.freeze({ id, label, hint, kind: 'measure' });
const glyphHint = 'Tek bir yazı satırının dolu harflerini üst ve alt sınırlarına yakın işaretleyin. Harf yüksekliği yazı boyutunun yaklaşık %75’i varsayılır; yazı tipine göre sonuç değişebilir.';

export const REFERENCE_REGIONS = Object.freeze([
  color('statusBarColor', 'Üst çubuk zemini', 'Saat ve simgelerden uzak, düz renkli bir alanı seçin.'),
  color('statusBarTextColor', 'Üst çubuk yazı rengi', 'Saatin veya simgelerin dolu piksellerine yakın bir alan seçin; zemin de örneğe girerse diğer tonları inceleyin.'),
  color('headerColor', 'Sohbet başlığı zemini', 'Başlıkta yazı, fotoğraf ve simgelerden uzak bir alanı seçin.'),
  color('headerTextColor', 'Başlık yazı rengi', 'Başlıktaki yazının dolu piksellerini seçin.'),
  color('headerIconColor', 'Başlık simge rengi', 'Tek renkli bir simgenin dolu kısmını seçin.'),
  color('bubbleInColor', 'Gelen mesaj balonu', 'Bir gelen balonun yazı, köşe ve gölge içermeyen kısmını seçin.'),
  color('bubbleOutColor', 'Giden mesaj balonu', 'Bir giden balonun yazı, köşe ve gölge içermeyen kısmını seçin.'),
  color('wallpaperColor', 'Sohbet arka planı (düz renk)', 'Mesaj içermeyen bir alanı seçin; desen veya fotoğraf yalnızca renk olarak özetlenir.'),
  measure('statusBarHeight', 'Üst çubuk yüksekliği', 'Üst çubuğun üst ve alt sınırlarını kapsayan alanı işaretleyin. Gerçek ölçek bilgisi gerekir.'),
  measure('chatFontSize', 'Mesaj yazı boyutu', glyphHint),
  measure('statusBarFontSize', 'Üst çubuk yazı boyutu', glyphHint),
]);

const limits = Object.freeze({
  statusBarHeight: [24, 48, 1],
  chatFontSize: [12, 18, 1],
  statusBarFontSize: [10, 16, 0.5],
});
const colorKeys = REFERENCE_REGIONS.filter(region => region.kind === 'color').map(region => region.id);
const isValidMeasure = (id, value) => {
  if (!Object.hasOwn(limits, id) || typeof value !== 'number' || !Number.isFinite(value)) return false;
  const [min, max, step] = limits[id];
  return value >= min && value <= max && Number.isInteger(value / step);
};

/**
 * Reuse the wallpaper palette algorithm. A candidate is uncertain when the
 * selection lacks opaque pixels, is very small or has no clearly dominant ton.
 * Even a uniform sample is not automatically approved by the UI.
 */
export function suggestReferenceColors(rgba) {
  if (!rgba || !Number.isSafeInteger(rgba.length) || rgba.length % 4 || !rgba.length) {
    return { colors: [], ambiguous: true };
  }
  const total = rgba.length / 4;
  // Keep processing predictable on a large area. Spread the samples throughout
  // the region, without copying the original image to a permanent structure.
  const n = Math.min(total, 16384);
  const data = new Uint8ClampedArray(n * 4);
  let opaque = 0, solid = 0;
  for (let i = 0; i < n; i++) {
    const from = Math.floor(i * total / n) * 4;
    for (let c = 0; c < 4; c++) data[i * 4 + c] = rgba[from + c];
    if (data[i * 4 + 3] >= 128) opaque++;
    if (data[i * 4 + 3] >= 240) solid++;
  }
  const colors = paletteFromPixels(data);
  if (!colors.length) return { colors, ambiguous: true };
  const rgb = colors[0].slice(1).match(/../g).map(pair => parseInt(pair, 16));
  let dominant = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] >= 128 && rgb.every((channel, c) => Math.abs(channel - data[i + c]) <= 24)) dominant++;
  }
  return { colors, ambiguous: opaque < 16 || solid / n < 0.85 || dominant / opaque < 0.8 };
}

/** Geometry comes only from the explicitly marked region and a known scale. */
export function estimateReferenceMeasure(id, sourceRegionHeightPx, pixelsPerCssPx) {
  if (!Object.hasOwn(limits, id) || typeof sourceRegionHeightPx !== 'number' ||
      typeof pixelsPerCssPx !== 'number' || !Number.isFinite(sourceRegionHeightPx) ||
      !Number.isFinite(pixelsPerCssPx) || sourceRegionHeightPx <= 0 || pixelsPerCssPx <= 0) return null;
  const cssHeight = sourceRegionHeightPx / pixelsPerCssPx;
  const estimate = id === 'statusBarHeight' ? cssHeight : cssHeight / 0.75;
  const step = limits[id][2];
  const value = Math.round(estimate / step) * step;
  // Do not turn extreme or poorly marked regions into a convincing bound.
  return isValidMeasure(id, value) ? value : null;
}

/** Only explicitly approved, editable appearance values cross this boundary. */
export function sanitizeReferencePatch(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const result = {};
  for (const key of colorKeys) {
    if (Object.hasOwn(input, key) && typeof input[key] === 'string' && /^#[0-9a-f]{6}$/i.test(input[key])) {
      result[key] = input[key].toLowerCase();
    }
  }
  if (Object.hasOwn(input, 'theme') && (input.theme === 'light' || input.theme === 'dark')) result.theme = input.theme;
  for (const key of Object.keys(limits)) {
    if (Object.hasOwn(input, key) && isValidMeasure(key, input[key])) result[key] = input[key];
  }
  // This is part of applying the approved flat wallpaper color, not a copied
  // picture. An unapproved wallpaper mode or image URL cannot pass.
  if (result.wallpaperColor) result.wallpaperPreset = 'custom-color';
  return result;
}

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_SOURCE_PIXELS = 24_000_000;
const MAX_SOURCE_SIDE = 16384;
const MAX_PREVIEW_SIDE = 1600;
const FORMATS = new Set(['image/png', 'image/jpeg', 'image/webp']);
const asText = (bytes, offset, length) => String.fromCharCode(...bytes.subarray(offset, offset + length));
const jpegSOFs = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

function dimensionsFromHeader(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length >= 24 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, i) => bytes[i] === value) &&
      view.getUint32(8) === 13 && asText(bytes, 12, 4) === 'IHDR') {
    return { type: 'image/png', width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    // SOF segments describe dimensions before entropy-coded image data.
    for (let pos = 2; pos < bytes.length;) {
      if (bytes[pos++] !== 0xff) break;
      while (bytes[pos] === 0xff) pos++;
      const marker = bytes[pos++];
      if (marker === 0xda || marker === 0xd9) break;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (pos + 2 > bytes.length) break;
      const length = view.getUint16(pos);
      if (length < 2 || pos + length > bytes.length) break;
      if (jpegSOFs.has(marker) && length >= 8) {
        return { type: 'image/jpeg', width: view.getUint16(pos + 5), height: view.getUint16(pos + 3) };
      }
      pos += length;
    }
  }
  if (bytes.length >= 20 && asText(bytes, 0, 4) === 'RIFF' && asText(bytes, 8, 4) === 'WEBP') {
    // Extended, lossless and lossy WebP each carry dimensions differently.
    const le24 = p => bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16);
    for (let pos = 12; pos + 8 <= bytes.length;) {
      const tag = asText(bytes, pos, 4);
      const size = view.getUint32(pos + 4, true);
      const p = pos + 8;
      if (p + size > bytes.length) break;
      if (tag === 'VP8X' && size >= 10) {
        return { type: 'image/webp', width: le24(p + 4) + 1, height: le24(p + 7) + 1 };
      }
      if (tag === 'VP8L' && size >= 5 && bytes[p] === 0x2f) {
        const bits = view.getUint32(p + 1, true);
        return { type: 'image/webp', width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
      }
      if (tag === 'VP8 ' && size >= 10 && !(bytes[p] & 1) &&
          bytes[p + 3] === 0x9d && bytes[p + 4] === 0x01 && bytes[p + 5] === 0x2a) {
        return { type: 'image/webp', width: view.getUint16(p + 6, true) & 0x3fff, height: view.getUint16(p + 8, true) & 0x3fff };
      }
      pos = p + size + size % 2;
    }
  }
  return null;
}

function withinDimensions(width, height) {
  return Number.isSafeInteger(width) && Number.isSafeInteger(height) && width > 0 && height > 0 &&
    width <= MAX_SOURCE_SIDE && height <= MAX_SOURCE_SIDE && width * height <= MAX_SOURCE_PIXELS;
}

async function checkedImageHeader(file) {
  if (!(file instanceof Blob) || (file.type && !FORMATS.has(file.type)) || file.size <= 0) {
    throw new Error('PNG, JPEG veya WebP biçiminde bir görsel seçin.');
  }
  if (file.size > MAX_FILE_BYTES) throw new Error('Görsel en fazla 20 MB olabilir.');
  let bytes;
  try { bytes = new Uint8Array(await file.arrayBuffer()); }
  catch { throw new Error('Görsel dosyası okunamadı. Başka bir dosya seçin.'); }
  const info = dimensionsFromHeader(bytes);
  if (!info || (file.type && info.type !== file.type)) throw new Error('Görsel biçimi tanınamadı. Geçerli bir PNG, JPEG veya WebP seçin.');
  if (!withinDimensions(info.width, info.height)) throw new Error('Görsel çok büyük. En fazla 24 megapiksellik bir görsel seçin.');
  return info;
}

/**
 * Local file only; validate declared dimensions before browser decode.
 * No FileReader data URL, fetch, storage or network. Preview canvas is bounded;
 * its original dimensions separately allow source-pixel scale conversion.
 */
export async function decodeReferenceImage(file, { signal } = {}) {
  const cancelled = () => new Error('Görsel seçimi iptal edildi.');
  if (signal?.aborted) throw cancelled();
  // Validate first, including the header, to bound normal decoder allocations.
  const header = await checkedImageHeader(file);
  if (signal?.aborted) throw cancelled();
  let url, image, canvas, abort;
  try {
    url = URL.createObjectURL(file);
    image = new Image();
    const aborted = signal && new Promise((_, reject) => {
      abort = () => reject(cancelled());
      signal.addEventListener('abort', abort, { once: true });
    });
    let pending;
    if (typeof image.decode === 'function') {
      image.src = url;
      pending = image.decode();
    } else {
      pending = new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = reject;
        image.src = url;
      });
    }
    await (aborted ? Promise.race([pending, aborted]) : pending);
    if (signal?.aborted) throw cancelled();
    const sourceWidth = image.naturalWidth, sourceHeight = image.naturalHeight;
    if (!withinDimensions(sourceWidth, sourceHeight)) throw new Error('Görselin boyutları desteklenmiyor.');
    // Rotated JPEG/WebP metadata can swap axes. Do not use a different,
    // decoder-resampled size as the source scale silently.
    if (!((sourceWidth === header.width && sourceHeight === header.height) ||
      (sourceWidth === header.height && sourceHeight === header.width))) {
      throw new Error('Görselin çözünürlüğü güvenilir biçimde belirlenemedi.');
    }
    const scale = Math.min(1, MAX_PREVIEW_SIDE / Math.max(sourceWidth, sourceHeight));
    canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(sourceWidth * scale));
    canvas.height = Math.max(1, Math.round(sourceHeight * scale));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Görsel işleme kullanılamıyor.');
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return { canvas, sourceWidth, sourceHeight };
  } catch {
    if (canvas) canvas.width = canvas.height = 0;
    if (signal?.aborted) throw cancelled();
    throw new Error('Görsel açılamadı. Başka bir PNG, JPEG veya WebP deneyin.');
  } finally {
    if (abort) signal.removeEventListener('abort', abort);
    try {
      if (image) {
        image.onload = image.onerror = null;
        image.removeAttribute('src');
      }
    } finally {
      if (url) URL.revokeObjectURL(url);
    }
  }
}
