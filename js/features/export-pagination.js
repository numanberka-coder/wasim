// Layout in CSS px; limits apply to physical canvas pixels after scaling.
// Conservative defaults avoid allocating an unbounded mobile canvas. Device-
// specific failures can still happen, so callers may retry using a lower scale.
export const DEFAULT_EXPORT_LIMITS = Object.freeze({
  maxPixels: 12_000_000,
  maxDimension: 8192,
});

const RATIOS = Object.freeze({ '9:16': 16 / 9, '4:5': 5 / 4 });

export class ExportPlanError extends Error {
  constructor(code, message, { suggestion = null, rowIndex = null } = {}) {
    super(message);
    this.name = 'ExportPlanError';
    this.code = code;
    this.suggestion = suggestion;
    this.rowIndex = rowIndex;
  }
}

const positive = value => Number.isFinite(value) && value > 0;
const nonnegative = value => Number.isFinite(value) && value >= 0;
// Ignore only floating-point representation noise at an exact boundary.
const tolerance = value => Math.max(1, Math.abs(value)) * Number.EPSILON * 16;
const fits = (value, limit) => value <= limit || value - limit <= tolerance(limit);
const ceilPixels = value => Math.ceil(value - tolerance(value));

/**
 * Plan a long image, a bounded sequence of long pages, or fixed-aspect pages.
 * The caller measures rows at the capture width, including their margins,
 * spacing and reaction extents; headerHeight and contentPadding are repeated
 * on each page. Rows are numbers or objects containing a height in CSS px.
 * Each page has an exclusive end index; the planner never splits or omits rows.
 * Returned pixel dimensions are conservative ceilings for canvas allocation.
 *
 * @throws {ExportPlanError} ROW_TOO_TALL: choose long or lower scale;
 * CANVAS_LIMIT: lower scale/choose long; INVALID_LAYOUT: invalid inputs.
 */
export function planExportPages({
  width,
  headerHeight = 0,
  contentPadding = 0,
  rows = [],
  format = 'long',
  scale = 2,
  maxPixels = DEFAULT_EXPORT_LIMITS.maxPixels,
  maxDimension = DEFAULT_EXPORT_LIMITS.maxDimension,
} = {}) {
  if (!positive(width) || !positive(scale) ||
      !positive(maxPixels) || !positive(maxDimension) ||
      !nonnegative(headerHeight) || !nonnegative(contentPadding) ||
      !Array.isArray(rows) || (format !== 'long' && !Object.hasOwn(RATIOS, format))) {
    throw new ExportPlanError('INVALID_LAYOUT', 'Görsel ölçüleri geçersiz.');
  }
  const rowHeights = rows.map((row, rowIndex) => {
    const height = typeof row === 'number' ? row : row?.height;
    if (!nonnegative(height)) {
      throw new ExportPlanError('INVALID_LAYOUT', 'Mesaj yüksekliği ölçülemedi.', { rowIndex });
    }
    return height;
  });
  const overhead = headerHeight + contentPadding;
  if (!Number.isFinite(overhead)) {
    throw new ExportPlanError('INVALID_LAYOUT', 'Görsel ölçüleri geçersiz.');
  }
  const pixelWidth = Math.max(1, ceilPixels(width * scale));
  if (!Number.isFinite(pixelWidth) || pixelWidth > Math.floor(maxDimension) ||
      pixelWidth > Math.floor(maxPixels)) {
    throw new ExportPlanError('CANVAS_LIMIT', 'Görsel genişliği cihaz sınırını aşıyor. Daha düşük çözünürlük deneyin.', { suggestion: 'lower-scale' });
  }
  const maxHeightPixels = Math.min(Math.floor(maxDimension), Math.floor(maxPixels / pixelWidth));
  const maxPageHeight = Math.floor(maxHeightPixels / scale);
  const fixedHeight = format === 'long' ? null : Math.ceil(width * RATIOS[format]);
  const pageLimit = fixedHeight ?? maxPageHeight;
  if (pageLimit < 1 || pageLimit > maxPageHeight) {
    throw new ExportPlanError('CANVAS_LIMIT', 'Bu boyut cihazın görsel sınırını aşıyor. Daha düşük çözünürlük deneyin.', { suggestion: 'lower-scale' });
  }
  if (!fits(overhead, pageLimit)) {
    const suggestion = format === 'long' ? 'lower-scale' : 'long';
    throw new ExportPlanError('CANVAS_LIMIT',
      suggestion === 'long' ? 'Başlık bu orana sığmıyor. Uzun PNG seçin.' :
        'Başlık cihazın görsel sınırını aşıyor. Daha düşük çözünürlük deneyin.', { suggestion });
  }
  const capacity = Math.max(0, pageLimit - overhead);
  const pages = [];
  let start = 0;
  let used = 0;
  function finish(end) {
    // The measured sum is rounded up, so no text/padding is clipped.
    const height = fixedHeight ?? Math.max(1, Math.min(pageLimit, ceilPixels(overhead + used)));
    pages.push({
      start, end, width, height,
      pixelWidth,
      pixelHeight: Math.max(1, ceilPixels(height * scale)),
      contentHeight: used,
    });
    start = end;
    used = 0;
  }

  for (const [i, rowHeight] of rowHeights.entries()) {
    if (!fits(rowHeight, capacity)) {
      const suggestion = format === 'long' ? 'lower-scale' : 'long';
      throw new ExportPlanError('ROW_TOO_TALL',
        suggestion === 'long' ? 'Bir mesaj bu oranda tek sayfaya sığmıyor. Uzun PNG seçin.' :
          'Bir mesaj cihazın görsel sınırını aşıyor. Daha düşük çözünürlük deneyin.',
        { suggestion, rowIndex: i });
    }
    // Greedy packing in reading order. A new page is created only when adding
    // the next complete row would exceed the current canvas.
    if (i > start && !fits(used + rowHeight, capacity)) finish(i);
    used += rowHeight;
  }
  // An empty chat still has a header and a valid preview.
  if (start < rowHeights.length || !pages.length) finish(rowHeights.length);
  return {
    pages, fallback: format === 'long' && pages.length > 1,
    format, scale, maxPageHeight,
  };
}
