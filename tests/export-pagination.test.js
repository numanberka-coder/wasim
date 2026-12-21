import { describe, expect, it } from 'vitest';
import { DEFAULT_EXPORT_LIMITS, ExportPlanError, planExportPages } from '../js/features/export-pagination.js';

const base = { width: 360, headerHeight: 80, contentPadding: 20 };
const contiguous = (pages, total) => {
  expect(pages.flatMap(p => Array.from({ length: p.end - p.start }, (_, i) => p.start + i)))
    .toEqual(Array.from({ length: total }, (_, i) => i));
};

function checkCanvasLimits(pages, maxPixels = DEFAULT_EXPORT_LIMITS.maxPixels, maxDimension = DEFAULT_EXPORT_LIMITS.maxDimension) {
  pages.forEach(p => {
    expect(p.pixelWidth).toBeLessThanOrEqual(maxDimension);
    expect(p.pixelHeight).toBeLessThanOrEqual(maxDimension);
    expect(p.pixelWidth * p.pixelHeight).toBeLessThanOrEqual(maxPixels);
  });
}

describe('export pagination', () => {
  it.each([
    ['9:16', 640],
    ['4:5', 450],
  ])('keeps all 100 rows intact and ordered at %s', (format, height) => {
    const rows = Array.from({ length: 100 }, (_, i) => ({ height: 37 + i % 7 * 11 + (i % 9 === 0 ? 18 : 0), index: i }));
    const plan = planExportPages({ ...base, rows, format });
    expect(plan.pages.length).toBeGreaterThan(1);
    expect(plan.fallback).toBe(false);
    contiguous(plan.pages, rows.length);
    plan.pages.forEach((page, i, pages) => {
      const used = rows.slice(page.start, page.end).reduce((sum, row) => sum + row.height, 0);
      expect(page.contentHeight).toBe(used);
      expect(page.height).toBe(height);
      expect(page.pixelHeight / page.pixelWidth).toBe(height / base.width);
      expect(used + base.headerHeight + base.contentPadding).toBeLessThanOrEqual(page.height);
      if (i + 1 < pages.length) {
        // No row could have remained on this page: only greedy leftover space.
        expect(used + rows[page.end].height + base.headerHeight + base.contentPadding).toBeGreaterThan(page.height);
      }
    });
    checkCanvasLimits(plan.pages);
  });

  it('produces a single tightly sized long image if all rows fit', () => {
    const plan = planExportPages({ ...base, rows: [31.25, 20.75, 80.1], format: 'long' });
    expect(plan.fallback).toBe(false);
    expect(plan.pages).toEqual([{ start: 0, end: 3, width: 360, height: 233, pixelWidth: 720, pixelHeight: 466, contentHeight: 132.1 }]);
  });

  it('uses a numbered series of safe long pages past the dimension cap', () => {
    const plan = planExportPages({ width: 100, headerHeight: 12, contentPadding: 8, maxDimension: 400, rows: [90, 90, 90], format: 'long' });
    expect(plan.fallback).toBe(true);
    expect(plan.maxPageHeight).toBe(200);
    expect(plan.pages.map(({ start, end, height }) => [start, end, height])).toEqual([[0, 2, 200], [2, 3, 110]]);
    contiguous(plan.pages, 3);
    checkCanvasLimits(plan.pages, DEFAULT_EXPORT_LIMITS.maxPixels, 400);
  });

  it('caps page height by total canvas pixels, not only dimensions', () => {
    const plan = planExportPages({ width: 100, headerHeight: 20, maxPixels: 50_000, rows: [100, 5, 100], format: 'long' });
    expect(plan.maxPageHeight).toBe(125);
    expect(plan.pages.map(({ start, end, height }) => [start, end, height])).toEqual([[0, 2, 125], [2, 3, 120]]);
    checkCanvasLimits(plan.pages, 50_000);
  });

  it('handles fractional geometry without a phantom page at an exact boundary', () => {
    const plan = planExportPages({ width: 100, headerHeight: 98, maxDimension: 200, rows: Array(20).fill(0.1), scale: 2 });
    expect(plan.pages).toHaveLength(1);
    expect(plan.pages[0]).toMatchObject({ start: 0, end: 20, height: 100, pixelHeight: 200 });
  });

  it('has a valid header-only image for an empty chat', () => {
    expect(planExportPages({ ...base, rows: [] }).pages[0]).toMatchObject({ start: 0, end: 0, height: 100 });
    expect(planExportPages({ ...base, rows: [], format: '4:5' }).pages[0]).toMatchObject({ start: 0, end: 0, height: 450 });
    expect(planExportPages({ width: 360, rows: [] }).pages[0].height).toBe(1);
  });

  it('suggests long PNG rather than slicing a single tall message', () => {
    try {
      planExportPages({ ...base, rows: [20, 600, 20], format: '9:16' });
      throw new Error('expected planner error');
    } catch (error) {
      expect(error).toBeInstanceOf(ExportPlanError);
      expect(error).toMatchObject({ code: 'ROW_TOO_TALL', suggestion: 'long', rowIndex: 1 });
    }
    const plan = planExportPages({ ...base, rows: [20, 600, 20], format: 'long' });
    contiguous(plan.pages, 3);
  });

  it('suggests lower scale for a row that exceeds the long canvas budget', () => {
    expect(() => planExportPages({ width: 100, headerHeight: 20, maxDimension: 400, rows: [181] }))
      .toThrow(ExportPlanError);
    try {
      planExportPages({ width: 100, headerHeight: 20, maxDimension: 400, rows: [181] });
    } catch (error) {
      expect(error).toMatchObject({ code: 'ROW_TOO_TALL', suggestion: 'lower-scale', rowIndex: 0 });
    }
    expect(planExportPages({ width: 100, headerHeight: 20, maxDimension: 400, scale: 1, rows: [181] }).pages).toHaveLength(1);
  });

  it('rejects a width or fixed aspect outside the canvas budget', () => {
    for (const opts of [
      { width: 300, maxDimension: 400 },
      { width: 300, maxDimension: 800, format: '9:16' },
    ]) {
      try {
        planExportPages(opts);
        throw new Error('expected planner error');
      } catch (error) {
        expect(error).toMatchObject({ code: 'CANVAS_LIMIT', suggestion: 'lower-scale' });
      }
    }
  });

  it('rejects formats with too little room for header and padding', () => {
    try {
      planExportPages({ width: 100, headerHeight: 125, contentPadding: 1, format: '4:5', rows: [1] });
      throw new Error('expected planner error');
    } catch (error) {
      expect(error).toMatchObject({ code: 'CANVAS_LIMIT', suggestion: 'long' });
    }
  });

  it.each([
    { width: 0 }, { width: NaN }, { width: Infinity }, { scale: 0 },
    { rows: [-1] }, { rows: [{ height: NaN }] }, { rows: null },
    { headerHeight: -1 }, { contentPadding: Infinity }, { format: '16:9' },
    { maxPixels: 0 }, { maxDimension: 0 },
  ])('rejects invalid geometry %j', override => {
    expect(() => planExportPages({ ...base, ...override })).toThrow(ExportPlanError);
  });
});
