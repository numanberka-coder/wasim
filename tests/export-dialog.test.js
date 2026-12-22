// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openImageExport } from '../js/ui/export-dialog.js';
import { prepareExport } from '../js/features/export-renderer.js';
import { createImageZip } from '../js/features/export-zip.js';
import { getVideoCapabilities, getVideoExportPlan, recordSceneVideo } from '../js/features/video-experiment.js';
import { createSceneTimeline } from '../js/features/timeline.js';
import { suspendPlaybackForExport } from '../js/features/player.js';

vi.mock('../js/features/export-snapshot.js', () => ({
  createExportSnapshot: () => ({ messageCount: 100, rows: Array.from({ length: 100 }, () => ({})) }),
}));
vi.mock('../js/features/export-renderer.js', () => ({ prepareExport: vi.fn() }));
vi.mock('../js/features/export-zip.js', () => ({ createImageZip: vi.fn() }));
vi.mock('../js/features/video-experiment.js', () => ({
  getVideoCapabilities: vi.fn(),
  getVideoExportPlan: vi.fn(),
  recordSceneVideo: vi.fn(),
  VIDEO_QUALITIES: [
    { id: 'standard', label: 'Standart', width: 360, height: 640 },
    { id: 'high', label: 'Yüksek', width: 540, height: 960 },
  ],
}));

vi.mock('../js/features/timeline.js', () => ({ createSceneTimeline: vi.fn() }));
vi.mock('../js/features/player.js', () => ({ suspendPlaybackForExport: vi.fn() }));

const get = id => document.getElementById(id);
const change = (id, value) => {
  get(id).value = String(value);
  get(id).dispatchEvent(new Event('change', { bubbles: true }));
};
const submit = () => get('exportGenerate').click();
const png = () => new Blob(['png'], { type: 'image/png' });
let modal, releasePlayback;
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
    vi.mocked(getVideoCapabilities).mockReset().mockReturnValue({ supported: false, formats: [], reason: 'Bu tarayıcı video kaydını desteklemiyor.' });
    vi.mocked(recordSceneVideo).mockReset();
    vi.mocked(createSceneTimeline).mockReset().mockReturnValue({ durationMs: 60000, entries: [{}] });
    vi.mocked(getVideoExportPlan).mockReset().mockImplementation((timeline, opts) => {
      if (!Number.isFinite(opts.startMs) || !Number.isFinite(opts.endMs) || opts.startMs < 0 ||
          opts.startMs >= opts.endMs || opts.endMs > timeline.durationMs) throw new Error('Geçerli bir zaman aralığı seçin.');
      const high = opts.quality === 'high';
      return { ...opts, width: high ? 540 : 360, height: high ? 960 : 640,
        sceneDurationMs: opts.endMs - opts.startMs, durationMs: opts.endMs - opts.startMs + 250, fps: 24, frameCount: 4 };
    });
    releasePlayback = vi.fn();
    vi.mocked(suspendPlaybackForExport).mockReset().mockReturnValue(releasePlayback);
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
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
  describe('video output', () => {
    const webm = { mimeType: 'video/webm;codecs=vp9', label: 'WebM (VP9)', extension: 'webm' };
    const mp4 = { mimeType: 'video/mp4;codecs=avc1.42E01E', label: 'MP4 (H.264)', extension: 'mp4' };
    function setup(formats = [webm]) {
      getVideoCapabilities.mockReturnValue({ supported: true, formats });
      modal = openImageExport();
      get('exportModeVideo').click();
    }
    function videoResult(mimeType = webm.mimeType) {
      return {
        blob: new Blob(['recorded-video'], { type: mimeType }),
        mimeType, width: 360, height: 640, durationMs: 15000, elapsedMs: 15023,
        frameCount: 4, estimatedMemoryBytes: 3686400, warnings: ['Son görünüm süreyi tamamladı.'],
      };
    }

    it('shows an actionable explanation if unsupported and keeps image export available', async () => {
      const session = mockSession(1);
      modal = openImageExport();
      expect(get('exportModeImage').getAttribute('aria-pressed')).toBe('true');
      expect(get('videoFormat').closest('form').hidden).toBe(true);
      get('exportModeVideo').click();
      expect(get('videoSupport').textContent).toContain('desteklemiyor');
      expect(get('videoFormat').options).toHaveLength(0);
      expect(get('videoGenerate').disabled).toBe(true);
      get('videoGenerate').click();
      expect(recordSceneVideo).not.toHaveBeenCalled();
      get('exportModeImage').click();
      submit();
      await vi.waitFor(() => expect(session.renderPage).toHaveBeenCalledTimes(1));
    });

    it('starts from timeline selection in video mode, estimates dimensions and milliseconds, and submits the chosen range', async () => {
      getVideoCapabilities.mockReturnValue({ supported: true, formats: [mp4, webm] });
      recordSceneVideo.mockResolvedValueOnce(videoResult(mp4.mimeType));
      modal = openImageExport({ videoRange: { startMs: 5123, endMs: 23250 } });
      expect(get('exportModeVideo').getAttribute('aria-pressed')).toBe('true');
      expect(get('videoScope').value).toBe('range');
      expect(get('videoRangeStart').value).toBe('5.123');
      expect(get('videoRangeEnd').value).toBe('23.25');
      expect(get('videoEstimate').textContent).toContain('18,377 sn');
      expect(get('videoEstimate').textContent).toContain('son kare +0,25 sn');
      expect(get('videoFormat').value).toBe(mp4.mimeType);
      change('videoQuality', 'high');
      expect(get('videoEstimate').textContent).toContain('540 × 960 px');
      get('videoGenerate').click();
      expect(recordSceneVideo).toHaveBeenCalledWith(expect.objectContaining({
        startMs: 5123, endMs: 23250, quality: 'high', mimeType: mp4.mimeType,
      }));
      await vi.waitFor(() => expect(get('videoOutput').hidden).toBe(false));
    });

    it('prevents an invalid or too costly range before freezing playback and supplies alternatives', () => {
      setup();
      expect(get('videoEstimate').textContent).toContain('60,25 sn');
      change('videoScope', 'range');
      change('videoRangeStart', 20);
      change('videoRangeEnd', 10);
      expect(get('videoGenerate').disabled).toBe(true);
      expect(get('videoEstimate').textContent).toContain('Geçerli bir zaman aralığı');
      get('videoGenerate').click();
      expect(recordSceneVideo).not.toHaveBeenCalled();
      expect(suspendPlaybackForExport).not.toHaveBeenCalled();
      change('videoRangeEnd', 30);
      expect(get('videoGenerate').disabled).toBe(false);
      getVideoExportPlan.mockImplementationOnce(() => { throw new Error('Bellek sınırı. Standart çözünürlüğü deneyin.'); });
      change('videoQuality', 'high');
      expect(get('videoEstimate').textContent).toContain('Bellek sınırı');
      expect(get('videoFallback').hidden).toBe(false);
      get('videoFallbackPng').click();
      expect(get('exportScope').value).toBe('all');
      expect(get('exportFormat').value).toBe('9:16');
      expect(get('exportScale').value).toBe('1');
      expect(get('exportModeImage').getAttribute('aria-pressed')).toBe('true');
    });

    it('provides the clean recording fallback on devices without video support', () => {
      const onCleanRecord = vi.fn();
      modal = openImageExport({ onCleanRecord });
      get('exportModeVideo').click();
      expect(get('videoFallback').hidden).toBe(false);
      expect(get('videoFallbackRecord').hidden).toBe(false);
      get('videoFallbackRecord').click();
      expect(onCleanRecord).toHaveBeenCalledTimes(1);
      expect(suspendPlaybackForExport).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(get('trigger'));
    });

    it('only lists native formats, reports progress, previews and downloads the actual video format', async () => {
      let complete;
      recordSceneVideo.mockImplementation(() => new Promise(resolve => { complete = resolve; }));
      setup([webm, mp4]);
      expect(get('exportModeVideo').getAttribute('aria-pressed')).toBe('true');
      expect(get('exportScope').closest('form').hidden).toBe(true);
      expect(Array.from(get('videoFormat').options, item => item.value)).toEqual([webm.mimeType, mp4.mimeType]);
      change('videoFormat', mp4.mimeType);
      get('videoGenerate').click();
      const call = recordSceneVideo.mock.calls[0][0];
      expect(call.mimeType).toBe(mp4.mimeType);
      expect(call.signal).toBeInstanceOf(AbortSignal);
      expect(call.timeline).toBe(createSceneTimeline.mock.results[0].value);
      expect(call).toMatchObject({ startMs: 0, endMs: 60000, quality: 'standard' });
      expect(suspendPlaybackForExport).toHaveBeenCalledTimes(1);
      expect(releasePlayback).not.toHaveBeenCalled();
      expect(get('exportModeImage').disabled).toBe(true);
      expect(get('videoGenerate').disabled).toBe(true);
      expect(get('videoCancel').hidden).toBe(false);
      call.onProgress({ phase: 'recording', current: 5000, total: 60250, elapsedMs: 5000, durationMs: 60250 });
      expect(get('exportProgress').value).toBe(5000);
      expect(get('exportStatus').textContent).toContain('5,0 / 60,25 sn');
      complete(videoResult(mp4.mimeType));
      await vi.waitFor(() => expect(get('videoDownload').disabled).toBe(false));
      expect(get('videoOutput').hidden).toBe(false);
      expect(releasePlayback).toHaveBeenCalledTimes(1);
      expect(get('videoDetails').textContent).toContain('360 × 640 px · MP4');
      expect(get('exportWarnings').textContent).toContain('Son görünüm');
      expect(get('videoPreview').controls).toBe(true);
      expect(get('videoPreview').getAttribute('src')).toMatch(/^blob:/);
      const anchor = vi.mocked(HTMLAnchorElement.prototype.click);
      expect(anchor).not.toHaveBeenCalled();
      get('videoDownload').click();
      expect(anchor.mock.instances[0].download).toMatch(/\.mp4$/);
      expect(prepareExport).not.toHaveBeenCalled();
      const url = get('videoPreview').getAttribute('src');
      get('exportModeImage').click();
      expect(get('videoOutput').hidden).toBe(true);
      expect(get('videoPreview').hasAttribute('src')).toBe(false);
      expect(URL.revokeObjectURL).toHaveBeenCalledWith(url);
    });

    it('aborts on cancel, guards against overlapping jobs, and ignores late results', async () => {
      let complete;
      recordSceneVideo.mockImplementation(() => new Promise(resolve => { complete = resolve; }));
      setup();
      get('videoGenerate').click();
      const call = recordSceneVideo.mock.calls[0][0];
      get('videoCancel').click();
      expect(call.signal.aborted).toBe(true);
      expect(releasePlayback).not.toHaveBeenCalled();
      expect(get('videoOutput').hidden).toBe(true);
      expect(get('videoGenerate').disabled).toBe(true);
      expect(get('exportModeImage').disabled).toBe(true);
      expect(get('exportStatus').textContent).toContain('Projeniz değişmedi');
      get('videoGenerate').click();
      expect(recordSceneVideo).toHaveBeenCalledTimes(1);
      call.onProgress({ phase: 'preparing', current: 1, total: 2 });
      expect(get('exportStatus').textContent).not.toContain('Kareler hazırlanıyor');
      complete(videoResult());
      await vi.waitFor(() => expect(get('videoGenerate').disabled).toBe(false));
      expect(releasePlayback).toHaveBeenCalledTimes(1);
      expect(get('videoOutput').hidden).toBe(true);
      expect(URL.createObjectURL).not.toHaveBeenCalled();
    });

    it('aborts on Escape, restores focus, and never publishes results after close', async () => {
      let complete;
      recordSceneVideo.mockImplementation(() => new Promise(resolve => { complete = resolve; }));
      setup();
      get('videoGenerate').click();
      const { signal } = recordSceneVideo.mock.calls[0][0];
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(signal.aborted).toBe(true);
      expect(releasePlayback).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(get('trigger'));
      complete(videoResult());
      await vi.waitFor(() => expect(releasePlayback).toHaveBeenCalledTimes(1));
      expect(URL.createObjectURL).not.toHaveBeenCalled();
    });

    it('shows recorder errors and lets the user select another native format', async () => {
      recordSceneVideo.mockRejectedValueOnce(new Error('Bu biçim kaydedilemedi.'));
      setup([webm, mp4]);
      get('videoGenerate').click();
      await vi.waitFor(() => expect(get('exportError').hidden).toBe(false));
      expect(get('exportError').textContent).toContain('kaydedilemedi');
      expect(get('videoGenerate').disabled).toBe(false);
      expect(releasePlayback).toHaveBeenCalledTimes(1);
      expect(get('videoFallback').hidden).toBe(false);
      expect(get('videoGenerate').textContent).toContain('Yeniden dene');
      change('videoFormat', mp4.mimeType);
      expect(get('exportError').hidden).toBe(true);
      recordSceneVideo.mockResolvedValueOnce(videoResult(mp4.mimeType));
      get('videoGenerate').click();
      await vi.waitFor(() => expect(get('videoOutput').hidden).toBe(false));
    });
  });

});
