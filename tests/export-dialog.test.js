// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openImageExport } from '../js/ui/export-dialog.js';
import { prepareExport } from '../js/features/export-renderer.js';
import { createImageZip } from '../js/features/export-zip.js';

vi.mock('../js/features/export-snapshot.js', () => ({
  createExportSnapshot: () => ({ messageCount: 100, rows: Array.from({ length: 100 }, () => ({})) }),
}));
vi.mock('../js/features/export-renderer.js', () => ({ prepareExport: vi.fn() }));
vi.mock('../js/features/export-zip.js', () => ({ createImageZip: vi.fn() }));

const get = id => document.getElementById(id);
const change = (id, value) => {
  get(id).value = String(value);
  get(id).dispatchEvent(new Event('change', { bubbles: true }));
};
const submit = () => get('exportGenerate').click();
const png = () => new Blob(['png'], { type: 'image/png' });
let modal;
function mockSession(count = 3, opts = {}) {
  const session = {
    pages: Array.from({ length: count }, (_, i) => ({ start: i, end: i + 1, width: 390, height: 693 })),
    warnings: [], fallback: false, dispose: vi.fn(),
    renderPage: vi.fn(async () => png()),
    ...opts,
  };
  prepareExport.mockResolvedValue(session);
  return session;
}

describe('image output dialog', () => {
  beforeEach(() => {
    document.body.innerHTML = '<button id="trigger">Çıktı Al</button>';
    get('trigger').focus();
    vi.mocked(prepareExport).mockReset();
    vi.mocked(createImageZip).mockReset();
    URL.createObjectURL = vi.fn(() => 'blob:preview-' + Math.random());
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });
  afterEach(() => {
    modal?.close('test');
    modal = null;
    vi.restoreAllMocks();
  });

  it('defaults to current screen, validates inclusive message ranges, and requests exact named formats', async () => {
    const session = mockSession(1);
    modal = openImageExport();
    expect(get('exportScope').value).toBe('screen');
    expect(get('exportFormat').parentElement.hidden).toBe(true);
    expect(get('exportMessageCount').textContent).toContain('ekrandaki');
    change('exportScope', 'range');
    expect(get('exportFormat').parentElement.hidden).toBe(false);
    change('exportRangeStart', 20);
    change('exportRangeEnd', 19);
    submit();
    expect(prepareExport).not.toHaveBeenCalled();
    expect(get('exportError').hidden).toBe(false);
    change('exportRangeEnd', 45);
    expect(get('exportMessageCount').textContent).toContain('26 mesaj');
    change('exportFormat', '4:5');
    change('exportScale', 1);
    submit();
    await vi.waitFor(() => expect(document.querySelector('.export-preview').hidden).toBe(false));
    expect(prepareExport).toHaveBeenCalledWith(
      { scope: 'range', format: '4:5', start: 20, end: 45, scale: 1, snapshot: expect.objectContaining({ messageCount: 100 }) }, { signal: expect.any(AbortSignal) });
    expect(session.renderPage).toHaveBeenCalledTimes(1);
  });

  it('renders pages lazily, updates the count, reports fallback/media problems and revokes replaced URLs', async () => {
    const session = mockSession(3, { fallback: true, warnings: ['2 görsel yüklenemedi.'] });
    const onSuccess = vi.fn();
    modal = openImageExport({ onSuccess });
    change('exportScope', 'all');
    submit();
    await vi.waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(session.renderPage).toHaveBeenCalledTimes(1);
    expect(get('exportPageStatus').textContent).toBe('Sayfa 1 / 3');
    expect(get('exportWarnings').textContent).toContain('numaralı');
    expect(get('exportWarnings').textContent).toContain('2 görsel');
    expect(get('exportDownloadAll').hidden).toBe(false);
    const firstUrl = document.querySelector('.export-preview').src;
    get('exportNext').click();
    await vi.waitFor(() => expect(get('exportPageStatus').textContent).toBe('Sayfa 2 / 3'));
    await vi.waitFor(() => expect(get('exportNext').disabled).toBe(false));
    expect(session.renderPage).toHaveBeenCalledTimes(2);
    expect(session.renderPage.mock.calls.map(x => x[0])).toEqual([0, 1]);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(firstUrl);
    expect(onSuccess).toHaveBeenCalledTimes(1);
    change('exportFormat', '9:16');
    expect(session.dispose).toHaveBeenCalledTimes(1);
    expect(get('exportOutput').hidden).toBe(true);
  });

  it('prepares all pages in order for a numbered ZIP without downloading until explicitly requested', async () => {
    const session = mockSession(3);
    const zip = { add: vi.fn(async () => {}), finish: vi.fn(() => new Blob(['zip'])) };
    vi.mocked(createImageZip).mockReturnValue(zip);
    const usage = vi.fn();
    modal = openImageExport({ onUsage: usage });
    change('exportScope', 'all');
    change('exportFormat', '9:16');
    submit();
    await vi.waitFor(() => expect(get('exportDownloadAll').disabled).toBe(false));
    expect(zip.add).not.toHaveBeenCalled();
    get('exportDownloadAll').click();
    await vi.waitFor(() => expect(usage).toHaveBeenCalledWith('download-series', { pages: 3 }));
    expect(zip.add.mock.calls.map(x => x[0].slice(-7))).toEqual(['-01.png', '-02.png', '-03.png']);
    expect(session.renderPage.mock.calls.map(x => x[0])).toEqual([0, 1, 2]);
  });

  it('leaves an actionable retry for a too-tall message or low-memory error', async () => {
    prepareExport.mockRejectedValue(Object.assign(new Error('Balon bu sayfaya sığmıyor.'), { suggestion: 'long' }));
    modal = openImageExport();
    change('exportScope', 'all');
    change('exportFormat', '9:16');
    submit();
    await vi.waitFor(() => expect(get('exportError').hidden).toBe(false));
    expect(get('exportError').textContent).toContain('Uzun PNG');
    expect(get('exportGenerate').disabled).toBe(false);
    mockSession(1);
    change('exportFormat', 'long');
    submit();
    await vi.waitFor(() => expect(get('exportOutput').hidden).toBe(false));
    expect(get('exportError').hidden).toBe(true);
  });

  it('cancels a pending preparation, disposes late sessions, and restores focus on Escape', async () => {
    let resolve;
    prepareExport.mockImplementation(() => new Promise(r => { resolve = r; }));
    modal = openImageExport();
    submit();
    const signal = prepareExport.mock.calls[0][1].signal;
    expect(get('exportCancel').hidden).toBe(false);
    get('exportCancel').click();
    expect(signal.aborted).toBe(true);
    expect(get('exportGenerate').disabled).toBe(false);
    const late = mockSession();
    resolve(late);
    await vi.waitFor(() => expect(late.dispose).toHaveBeenCalledTimes(1));
    expect(late.renderPage).not.toHaveBeenCalled();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.activeElement).toBe(get('trigger'));
  });

  it('aborts a pending page capture on close and never publishes a late preview', async () => {
    let resolve;
    const session = mockSession(2, { renderPage: vi.fn(() => new Promise(r => { resolve = r; })) });
    const onSuccess = vi.fn();
    modal = openImageExport({ onSuccess });
    submit();
    await vi.waitFor(() => expect(session.renderPage).toHaveBeenCalledTimes(1));
    const signal = session.renderPage.mock.calls[0][1].signal;
    modal.close('escape');
    expect(session.dispose).toHaveBeenCalledTimes(1);
    expect(signal.aborted).toBe(true);
    resolve(png());
    await Promise.resolve();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
  });
});
